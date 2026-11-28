-- ============================================================================
-- CSPU Finals — Migration 005: Live Kahoot Arena (Buzzin Architecture)
-- Safe, non-destructive upgrade for existing Supabase projects.
-- Adds 6-digit PIN live games, 8-avatar players, projector display,
-- speed + streak + double-points scoring, and Realtime pulse sync.
-- Run this script once in Supabase Dashboard / SQL Editor.
-- ============================================================================

-- 1. TABLES
CREATE TABLE IF NOT EXISTS public.live_games (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  pin text NOT NULL UNIQUE,
  quiz_id uuid NOT NULL REFERENCES public.quizzes(id) ON DELETE CASCADE,
  title text NOT NULL,
  phase text NOT NULL DEFAULT 'lobby' CHECK (phase IN ('lobby', 'question', 'reveal', 'final')),
  question_order uuid[] NOT NULL DEFAULT '{}',
  question_index integer NOT NULL DEFAULT -1,
  question_started_at timestamptz,
  question_ends_at timestamptz,
  question_time_sec integer NOT NULL DEFAULT 20 CHECK (question_time_sec BETWEEN 5 AND 180),
  double_points_every integer NOT NULL DEFAULT 0 CHECK (double_points_every >= 0),
  show_question_on_player boolean NOT NULL DEFAULT false,
  selected_variants text[],
  question_selection_mode text NOT NULL DEFAULT 'random_all' CHECK (question_selection_mode IN ('random_all', 'range_ordered', 'range_shuffled')),
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_live_games_created ON public.live_games (created_at DESC);

CREATE TABLE IF NOT EXISTS public.live_game_pulse (
  pin text PRIMARY KEY REFERENCES public.live_games(pin) ON DELETE CASCADE,
  version bigint NOT NULL DEFAULT 1,
  last_event text NOT NULL DEFAULT 'created',
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.live_players (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  game_id uuid NOT NULL REFERENCES public.live_games(id) ON DELETE CASCADE,
  nickname text NOT NULL,
  avatar integer NOT NULL DEFAULT 0 CHECK (avatar BETWEEN 0 AND 15),
  player_token text NOT NULL UNIQUE,
  score integer NOT NULL DEFAULT 0,
  streak integer NOT NULL DEFAULT 0,
  last_ok boolean,
  last_pts integer NOT NULL DEFAULT 0,
  last_picked text,
  joined_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_live_players_unique_nick
  ON public.live_players (game_id, lower(nickname));

CREATE INDEX IF NOT EXISTS idx_live_players_score
  ON public.live_players (game_id, score DESC, joined_at ASC);

CREATE TABLE IF NOT EXISTS public.live_answers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  game_id uuid NOT NULL REFERENCES public.live_games(id) ON DELETE CASCADE,
  question_id uuid NOT NULL REFERENCES public.questions(id) ON DELETE CASCADE,
  question_index integer NOT NULL,
  player_id uuid NOT NULL REFERENCES public.live_players(id) ON DELETE CASCADE,
  option_id text NOT NULL,
  response_time_ms integer NOT NULL DEFAULT 0,
  is_correct boolean,
  points_earned integer NOT NULL DEFAULT 0,
  answered_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (game_id, question_index, player_id)
);

CREATE INDEX IF NOT EXISTS idx_live_answers_game_q
  ON public.live_answers (game_id, question_index);

-- 2. HELPER: BUMP REALTIME PULSE
CREATE OR REPLACE FUNCTION public.bump_live_game_pulse(p_pin text, p_event text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  INSERT INTO public.live_game_pulse (pin, version, last_event, updated_at)
  VALUES (p_pin, 1, p_event, now())
  ON CONFLICT (pin) DO UPDATE
    SET version = public.live_game_pulse.version + 1,
        last_event = EXCLUDED.last_event,
        updated_at = now();
END;
$$;

-- 3. HELPER: GENERATE UNIQUE 6-DIGIT PIN
CREATE OR REPLACE FUNCTION public.generate_live_pin()
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_pin text;
  v_try integer := 0;
BEGIN
  LOOP
    v_try := v_try + 1;
    v_pin := lpad((100000 + floor(random() * 900000)::integer)::text, 6, '0');
    EXIT WHEN NOT EXISTS (SELECT 1 FROM public.live_games WHERE pin = v_pin);
    IF v_try > 40 THEN
      RAISE EXCEPTION 'UNABLE_TO_ALLOCATE_PIN';
    END IF;
  END LOOP;
  RETURN v_pin;
END;
$$;

-- 4. HELPER: REVEAL QUESTION & COMPUTE BUZZIN SPEED + STREAK + DOUBLE POINTS
CREATE OR REPLACE FUNCTION public.live_reveal_locked(p_game_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_game public.live_games%ROWTYPE;
  v_q public.questions%ROWTYPE;
  v_qid uuid;
  v_total integer;
  v_is_double boolean := false;
  v_p public.live_players%ROWTYPE;
  v_a public.live_answers%ROWTYPE;
  v_ok boolean;
  v_streak integer;
  v_pts integer;
  v_speed_ratio numeric;
  v_base integer;
  v_time_ms numeric;
BEGIN
  SELECT * INTO v_game FROM public.live_games WHERE id = p_game_id FOR UPDATE;
  IF NOT FOUND OR v_game.phase <> 'question' THEN
    RETURN;
  END IF;

  v_total := coalesce(array_length(v_game.question_order, 1), 0);
  IF v_game.question_index < 0 OR v_game.question_index >= v_total THEN
    RETURN;
  END IF;

  v_qid := v_game.question_order[v_game.question_index + 1];
  SELECT * INTO v_q FROM public.questions WHERE id = v_qid;
  IF NOT FOUND THEN
    RETURN;
  END IF;

  v_is_double := (
    v_game.double_points_every > 0
    AND (
      ((v_game.question_index + 1) % v_game.double_points_every = 0)
      OR (v_game.question_index + 1 = v_total)
    )
  );
  v_time_ms := greatest(
    5000.0,
    (CASE WHEN v_q.time_limit_sec BETWEEN 5 AND 180 THEN v_q.time_limit_sec ELSE v_game.question_time_sec END) * 1000.0
  );

  FOR v_p IN
    SELECT * FROM public.live_players WHERE game_id = v_game.id ORDER BY joined_at ASC
  LOOP
    SELECT * INTO v_a
    FROM public.live_answers
    WHERE game_id = v_game.id
      AND question_index = v_game.question_index
      AND player_id = v_p.id;

    IF FOUND THEN
      v_ok := (v_a.option_id = ANY(v_q.correct_option_ids));
      IF v_ok THEN
        v_streak := v_p.streak + 1;
        v_speed_ratio := least(1.0, greatest(0.0, v_a.response_time_ms::numeric / v_time_ms));
        v_base := round(1000.0 * (1.0 - v_speed_ratio / 2.0))::integer;
        v_pts := (v_base * (CASE WHEN v_is_double THEN 2 ELSE 1 END))
                 + (least(v_streak - 1, 5) * 50);
      ELSE
        v_streak := 0;
        v_pts := 0;
      END IF;

      UPDATE public.live_answers
      SET is_correct = v_ok, points_earned = v_pts
      WHERE id = v_a.id;

      UPDATE public.live_players
      SET score = score + v_pts,
          streak = v_streak,
          last_ok = v_ok,
          last_pts = v_pts,
          last_picked = v_a.option_id
      WHERE id = v_p.id;
    ELSE
      UPDATE public.live_players
      SET streak = 0,
          last_ok = false,
          last_pts = 0,
          last_picked = NULL
      WHERE id = v_p.id;
    END IF;
  END LOOP;

  UPDATE public.live_games
  SET phase = 'reveal',
      updated_at = now()
  WHERE id = v_game.id;

  PERFORM public.bump_live_game_pulse(v_game.pin, 'reveal');
END;
$$;

-- 5. RPC: ROLE-SCOPED VIEW (HOST / DISPLAY / PLAYER)
CREATE OR REPLACE FUNCTION public.live_get_view(
  p_pin text,
  p_role text DEFAULT 'display',
  p_player_token text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_clean_pin text := regexp_replace(coalesce(p_pin, ''), '[^0-9]', '', 'g');
  v_game public.live_games%ROWTYPE;
  v_q public.questions%ROWTYPE;
  v_qid uuid;
  v_total integer;
  v_player_count integer;
  v_answered_count integer := 0;
  v_bank_number integer := NULL;
  v_is_double boolean := false;
  v_players jsonb := '[]'::jsonb;
  v_top jsonb := '[]'::jsonb;
  v_question_json jsonb := NULL;
  v_dist jsonb := '[]'::jsonb;
  v_me_json jsonb := NULL;
  v_player public.live_players%ROWTYPE;
  v_my_picked text := NULL;
  v_my_rank integer := NULL;
  v_now timestamptz := now();
BEGIN
  SELECT * INTO v_game FROM public.live_games WHERE pin = v_clean_pin;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'LIVE_GAME_NOT_FOUND';
  END IF;

  -- Auto-reveal when countdown timer expires
  IF v_game.phase = 'question' AND v_game.question_ends_at IS NOT NULL AND v_now >= v_game.question_ends_at THEN
    PERFORM public.live_reveal_locked(v_game.id);
    SELECT * INTO v_game FROM public.live_games WHERE id = v_game.id;
  END IF;

  v_total := coalesce(array_length(v_game.question_order, 1), 0);
  SELECT count(*) INTO v_player_count FROM public.live_players WHERE game_id = v_game.id;

  IF p_role <> 'player' THEN
    SELECT coalesce(
      jsonb_agg(
        jsonb_build_object(
          'id', lp.id,
          'nickname', lp.nickname,
          'avatar', lp.avatar,
          'score', lp.score
        )
        ORDER BY lp.joined_at ASC
      ),
      '[]'::jsonb
    )
    INTO v_players
    FROM public.live_players lp
    WHERE lp.game_id = v_game.id;
  END IF;

  IF p_role = 'player' AND p_player_token IS NOT NULL THEN
    SELECT * INTO v_player
    FROM public.live_players
    WHERE game_id = v_game.id AND player_token = p_player_token;
  END IF;

  IF v_game.phase IN ('question', 'reveal') AND v_game.question_index >= 0 AND v_game.question_index < v_total THEN
    v_qid := v_game.question_order[v_game.question_index + 1];
    SELECT * INTO v_q FROM public.questions WHERE id = v_qid;

    SELECT count(*) INTO v_answered_count
    FROM public.live_answers
    WHERE game_id = v_game.id AND question_index = v_game.question_index;

    SELECT rn INTO v_bank_number
    FROM (
      SELECT id, row_number() OVER (ORDER BY position ASC, created_at ASC) AS rn
      FROM public.questions
      WHERE quiz_id = v_game.quiz_id
    ) b
    WHERE b.id = v_qid;

    v_is_double := (
      v_game.double_points_every > 0
      AND (
        ((v_game.question_index + 1) % v_game.double_points_every = 0)
        OR (v_game.question_index + 1 = v_total)
      )
    );

    IF v_game.phase = 'reveal' THEN
      SELECT coalesce(
        jsonb_agg(
          jsonb_build_object(
            'option_id', opt->>'id',
            'count', (
              SELECT count(*) FROM public.live_answers la
              WHERE la.game_id = v_game.id
                AND la.question_index = v_game.question_index
                AND la.option_id = (opt->>'id')
            )
          )
        ),
        '[]'::jsonb
      )
      INTO v_dist
      FROM jsonb_array_elements(v_q.options) AS opt;
    END IF;

    v_question_json := jsonb_build_object(
      'id', v_q.id,
      'index', v_game.question_index,
      'bank_number', v_bank_number,
      'variant', v_q.variant,
      'text', CASE WHEN p_role <> 'player' OR v_game.show_question_on_player OR v_game.phase = 'reveal' THEN v_q.prompt ELSE NULL END,
      'image_url', CASE WHEN p_role <> 'player' OR v_game.show_question_on_player OR v_game.phase = 'reveal' THEN v_q.image_url ELSE NULL END,
      'options', CASE
        WHEN p_role <> 'player' OR v_game.show_question_on_player OR v_game.phase = 'reveal' THEN v_q.options
        ELSE (
          SELECT coalesce(jsonb_agg(jsonb_build_object('id', opt->>'id', 'text', '')), '[]'::jsonb)
          FROM jsonb_array_elements(v_q.options) AS opt
        )
      END,
      'option_count', jsonb_array_length(v_q.options),
      'answered_count', v_answered_count,
      'time_sec', CASE WHEN v_q.time_limit_sec BETWEEN 5 AND 180 THEN v_q.time_limit_sec ELSE v_game.question_time_sec END,
      'started_at', v_game.question_started_at,
      'ends_at', v_game.question_ends_at,
      'is_double_points', v_is_double,
      'correct_option_ids', CASE WHEN v_game.phase = 'reveal' THEN to_jsonb(v_q.correct_option_ids) ELSE NULL END,
      'explanation', CASE WHEN v_game.phase = 'reveal' THEN v_q.explanation ELSE NULL END,
      'dist', CASE WHEN v_game.phase = 'reveal' THEN v_dist ELSE NULL END
    );
  END IF;

  IF v_game.phase IN ('reveal', 'final') THEN
    SELECT coalesce(
      jsonb_agg(
        jsonb_build_object(
          'id', r.id,
          'nickname', r.nickname,
          'avatar', r.avatar,
          'score', r.score,
          'streak', r.streak,
          'rank', r.rk
        )
        ORDER BY r.rk ASC
      ),
      '[]'::jsonb
    )
    INTO v_top
    FROM (
      SELECT
        lp.id, lp.nickname, lp.avatar, lp.score, lp.streak,
        row_number() OVER (ORDER BY lp.score DESC, lp.joined_at ASC) AS rk
      FROM public.live_players lp
      WHERE lp.game_id = v_game.id
      LIMIT CASE WHEN v_game.phase = 'final' THEN 10 ELSE 5 END
    ) r;
  END IF;

  IF p_role = 'player' AND v_player.id IS NOT NULL THEN
    IF v_game.phase = 'question' THEN
      SELECT option_id INTO v_my_picked
      FROM public.live_answers
      WHERE game_id = v_game.id
        AND question_index = v_game.question_index
        AND player_id = v_player.id;
    ELSE
      v_my_picked := v_player.last_picked;
    END IF;

    SELECT rk INTO v_my_rank
    FROM (
      SELECT id, row_number() OVER (ORDER BY score DESC, joined_at ASC) AS rk
      FROM public.live_players
      WHERE game_id = v_game.id
    ) rr
    WHERE rr.id = v_player.id;

    v_me_json := jsonb_build_object(
      'id', v_player.id,
      'nickname', v_player.nickname,
      'avatar', v_player.avatar,
      'score', v_player.score,
      'streak', v_player.streak,
      'rank', coalesce(v_my_rank, 1),
      'picked_option_id', v_my_picked,
      'last_ok', v_player.last_ok,
      'last_pts', v_player.last_pts
    );
  END IF;

  RETURN jsonb_build_object(
    'server_now', v_now,
    'id', v_game.id,
    'pin', v_game.pin,
    'title', v_game.title,
    'phase', v_game.phase,
    'question_index', v_game.question_index,
    'total_questions', v_total,
    'player_count', v_player_count,
    'show_question_on_player', v_game.show_question_on_player,
    'double_points_every', v_game.double_points_every,
    'question_time_sec', v_game.question_time_sec,
    'players', v_players,
    'question', v_question_json,
    'top', v_top,
    'me', v_me_json
  );
END;
$$;

-- 6. RPC: ADMIN CREATE LIVE GAME
CREATE OR REPLACE FUNCTION public.live_create_game(
  p_quiz_id uuid,
  p_title text DEFAULT NULL,
  p_question_count integer DEFAULT NULL,
  p_selection_mode text DEFAULT 'random_all',
  p_selected_variants text[] DEFAULT NULL,
  p_time_per_question integer DEFAULT 20,
  p_show_question_on_player boolean DEFAULT false,
  p_double_points_every integer DEFAULT 0
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_quiz public.quizzes%ROWTYPE;
  v_clean_variants text[];
  v_order uuid[];
  v_pin text;
  v_game public.live_games%ROWTYPE;
  v_mode text := coalesce(nullif(trim(p_selection_mode), ''), 'random_all');
  v_time integer := least(180, greatest(5, coalesce(p_time_per_question, 20)));
  v_dbl integer := greatest(0, coalesce(p_double_points_every, 0));
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'ADMIN_REQUIRED';
  END IF;

  SELECT * INTO v_quiz FROM public.quizzes WHERE id = p_quiz_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'QUIZ_NOT_FOUND';
  END IF;

  IF p_selected_variants IS NOT NULL THEN
    SELECT array_agg(DISTINCT trim(v)) INTO v_clean_variants
    FROM unnest(p_selected_variants) AS v
    WHERE trim(v) <> '';
  END IF;

  v_order := public.build_question_order(p_quiz_id, p_question_count, v_mode, v_clean_variants);
  IF coalesce(array_length(v_order, 1), 0) = 0 THEN
    RAISE EXCEPTION 'QUIZ_HAS_NO_QUESTIONS';
  END IF;

  v_pin := public.generate_live_pin();

  INSERT INTO public.live_games (
    pin, quiz_id, title, phase, question_order, question_index,
    question_time_sec, double_points_every, show_question_on_player,
    selected_variants, question_selection_mode, created_by
  )
  VALUES (
    v_pin,
    p_quiz_id,
    coalesce(nullif(trim(p_title), ''), v_quiz.title),
    'lobby',
    v_order,
    -1,
    v_time,
    v_dbl,
    coalesce(p_show_question_on_player, false),
    v_clean_variants,
    v_mode,
    auth.uid()
  )
  RETURNING * INTO v_game;

  PERFORM public.bump_live_game_pulse(v_game.pin, 'created');

  RETURN jsonb_build_object(
    'id', v_game.id,
    'pin', v_game.pin,
    'title', v_game.title,
    'total_questions', array_length(v_game.question_order, 1)
  );
END;
$$;

-- 7. RPC: ADMIN HOST NEXT (START -> SHOW ANSWER -> NEXT -> FINAL)
CREATE OR REPLACE FUNCTION public.live_host_next(p_pin text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_clean_pin text := regexp_replace(coalesce(p_pin, ''), '[^0-9]', '', 'g');
  v_game public.live_games%ROWTYPE;
  v_total integer;
  v_next_idx integer;
  v_q_time integer;
  v_q_override integer;
  v_now timestamptz := now();
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'ADMIN_REQUIRED';
  END IF;

  SELECT * INTO v_game FROM public.live_games WHERE pin = v_clean_pin FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'LIVE_GAME_NOT_FOUND';
  END IF;

  v_total := coalesce(array_length(v_game.question_order, 1), 0);

  IF v_game.phase IN ('lobby', 'reveal') THEN
    v_next_idx := v_game.question_index + 1;
    IF v_next_idx < v_total THEN
      SELECT time_limit_sec INTO v_q_override
      FROM public.questions
      WHERE id = v_game.question_order[v_next_idx + 1];

      v_q_time := v_game.question_time_sec;
      IF v_q_override IS NOT NULL AND v_q_override BETWEEN 5 AND 180 THEN
        v_q_time := v_q_override;
      END IF;

      UPDATE public.live_games
      SET phase = 'question',
          question_index = v_next_idx,
          question_started_at = v_now,
          question_ends_at = v_now + make_interval(secs => v_q_time),
          updated_at = v_now
      WHERE id = v_game.id;

      PERFORM public.bump_live_game_pulse(v_game.pin, 'question');
    ELSE
      UPDATE public.live_games
      SET phase = 'final',
          question_ends_at = NULL,
          updated_at = v_now
      WHERE id = v_game.id;

      PERFORM public.bump_live_game_pulse(v_game.pin, 'final');
    END IF;
  ELSIF v_game.phase = 'question' THEN
    PERFORM public.live_reveal_locked(v_game.id);
  END IF;

  RETURN public.live_get_view(v_game.pin, 'host', NULL);
END;
$$;

-- 8. RPC: PLAYER JOIN WITH 6-DIGIT PIN & AVATAR
CREATE OR REPLACE FUNCTION public.live_join_player(
  p_pin text,
  p_nickname text,
  p_avatar integer DEFAULT 0,
  p_existing_token text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_clean_pin text := regexp_replace(coalesce(p_pin, ''), '[^0-9]', '', 'g');
  v_nick text := left(trim(coalesce(p_nickname, '')), 20);
  v_av integer := least(15, greatest(0, coalesce(p_avatar, 0)));
  v_game public.live_games%ROWTYPE;
  v_player public.live_players%ROWTYPE;
  v_token text;
BEGIN
  SELECT * INTO v_game FROM public.live_games WHERE pin = v_clean_pin;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'LIVE_GAME_NOT_FOUND';
  END IF;

  -- Seamless reconnect if token belongs to this game
  IF p_existing_token IS NOT NULL AND trim(p_existing_token) <> '' THEN
    SELECT * INTO v_player
    FROM public.live_players
    WHERE game_id = v_game.id AND player_token = trim(p_existing_token);
    IF FOUND THEN
      RETURN jsonb_build_object(
        'player_id', v_player.id,
        'player_token', v_player.player_token,
        'pin', v_game.pin,
        'nickname', v_player.nickname,
        'avatar', v_player.avatar
      );
    END IF;
  END IF;

  IF v_game.phase <> 'lobby' THEN
    RAISE EXCEPTION 'LIVE_GAME_ALREADY_STARTED';
  END IF;

  IF length(v_nick) < 1 THEN
    RAISE EXCEPTION 'NICKNAME_REQUIRED';
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.live_players
    WHERE game_id = v_game.id AND lower(nickname) = lower(v_nick)
  ) THEN
    RAISE EXCEPTION 'NICKNAME_TAKEN';
  END IF;

  v_token := replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', '');

  INSERT INTO public.live_players (game_id, nickname, avatar, player_token)
  VALUES (v_game.id, v_nick, v_av, v_token)
  RETURNING * INTO v_player;

  PERFORM public.bump_live_game_pulse(v_game.pin, 'player_joined');

  RETURN jsonb_build_object(
    'player_id', v_player.id,
    'player_token', v_player.player_token,
    'pin', v_game.pin,
    'nickname', v_player.nickname,
    'avatar', v_player.avatar
  );
END;
$$;

-- 9. RPC: PLAYER SUBMIT ANSWER (AUTO-REVEALS WHEN ALL PLAYERS ANSWER!)
CREATE OR REPLACE FUNCTION public.live_submit_answer(
  p_player_token text,
  p_option_id text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_player public.live_players%ROWTYPE;
  v_game public.live_games%ROWTYPE;
  v_q public.questions%ROWTYPE;
  v_qid uuid;
  v_now timestamptz := now();
  v_ms integer;
  v_total_players integer;
  v_answered integer;
  v_valid_opt boolean := false;
BEGIN
  SELECT * INTO v_player FROM public.live_players WHERE player_token = p_player_token;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'INVALID_PLAYER_TOKEN';
  END IF;

  SELECT * INTO v_game FROM public.live_games WHERE id = v_player.game_id FOR UPDATE;
  IF NOT FOUND OR v_game.phase <> 'question' THEN
    RETURN public.live_get_view(v_game.pin, 'player', p_player_token);
  END IF;

  IF v_game.question_ends_at IS NOT NULL AND v_now > v_game.question_ends_at + interval '1 second' THEN
    PERFORM public.live_reveal_locked(v_game.id);
    RETURN public.live_get_view(v_game.pin, 'player', p_player_token);
  END IF;

  v_qid := v_game.question_order[v_game.question_index + 1];
  SELECT * INTO v_q FROM public.questions WHERE id = v_qid;

  SELECT EXISTS (
    SELECT 1 FROM jsonb_array_elements(v_q.options) AS opt WHERE (opt->>'id') = p_option_id
  ) INTO v_valid_opt;

  IF NOT v_valid_opt THEN
    RAISE EXCEPTION 'INVALID_OPTION';
  END IF;

  v_ms := greatest(
    0,
    floor(extract(epoch FROM (v_now - coalesce(v_game.question_started_at, v_now))) * 1000)::integer
  );

  INSERT INTO public.live_answers (
    game_id, question_id, question_index, player_id, option_id, response_time_ms
  )
  VALUES (
    v_game.id, v_qid, v_game.question_index, v_player.id, p_option_id, v_ms
  )
  ON CONFLICT (game_id, question_index, player_id) DO NOTHING;

  SELECT count(*) INTO v_total_players FROM public.live_players WHERE game_id = v_game.id;
  SELECT count(*) INTO v_answered
  FROM public.live_answers
  WHERE game_id = v_game.id AND question_index = v_game.question_index;

  IF v_total_players > 0 AND v_answered >= v_total_players THEN
    PERFORM public.live_reveal_locked(v_game.id);
  ELSE
    PERFORM public.bump_live_game_pulse(v_game.pin, 'answer');
  END IF;

  RETURN public.live_get_view(v_game.pin, 'player', p_player_token);
END;
$$;

-- 10. RPC: ADMIN LIST LIVE GAMES
CREATE OR REPLACE FUNCTION public.live_list_games()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_result jsonb;
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'ADMIN_REQUIRED';
  END IF;

  SELECT coalesce(jsonb_agg(item ORDER BY created_at DESC), '[]'::jsonb)
  INTO v_result
  FROM (
    SELECT
      g.created_at,
      jsonb_build_object(
        'id', g.id,
        'pin', g.pin,
        'quiz_id', g.quiz_id,
        'title', g.title,
        'phase', g.phase,
        'question_index', g.question_index,
        'total_questions', coalesce(array_length(g.question_order, 1), 0),
        'player_count', (SELECT count(*) FROM public.live_players lp WHERE lp.game_id = g.id),
        'show_question_on_player', g.show_question_on_player,
        'question_time_sec', g.question_time_sec,
        'double_points_every', g.double_points_every,
        'created_at', g.created_at
      ) AS item
    FROM public.live_games g
    ORDER BY g.created_at DESC
    LIMIT 30
  ) sub;

  RETURN v_result;
END;
$$;

-- 11. RLS, GRANTS, AND REALTIME PUBLICATION
ALTER TABLE public.live_games ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.live_game_pulse ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.live_players ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.live_answers ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS admin_all_live_games ON public.live_games;
CREATE POLICY admin_all_live_games ON public.live_games
  FOR ALL TO authenticated USING (public.is_admin()) WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS admin_all_live_players ON public.live_players;
CREATE POLICY admin_all_live_players ON public.live_players
  FOR ALL TO authenticated USING (public.is_admin()) WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS admin_all_live_answers ON public.live_answers;
CREATE POLICY admin_all_live_answers ON public.live_answers
  FOR ALL TO authenticated USING (public.is_admin()) WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS public_read_live_pulse ON public.live_game_pulse;
CREATE POLICY public_read_live_pulse ON public.live_game_pulse
  FOR SELECT TO anon, authenticated USING (true);

DROP POLICY IF EXISTS admin_write_live_pulse ON public.live_game_pulse;
CREATE POLICY admin_write_live_pulse ON public.live_game_pulse
  FOR ALL TO authenticated USING (public.is_admin()) WITH CHECK (public.is_admin());

GRANT EXECUTE ON FUNCTION public.live_create_game(uuid, text, integer, text, text[], integer, boolean, integer) TO authenticated;
GRANT EXECUTE ON FUNCTION public.live_host_next(text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.live_list_games() TO authenticated;
GRANT EXECUTE ON FUNCTION public.live_join_player(text, text, integer, text) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.live_submit_answer(text, text) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.live_get_view(text, text, text) TO anon, authenticated;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'live_game_pulse'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.live_game_pulse;
  END IF;
END $$;
