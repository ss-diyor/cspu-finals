-- ============================================================================
-- CSPU Finals — Migration 008: Live Kahoot Arena 4-Second Auto-Advance
-- Safe, non-destructive upgrade for existing Supabase projects.
-- Automatically advances from reveal to the next question (or final podium)
-- after auto_advance_sec (default 4s) once all players answer or timer ends.
-- Run this script once in Supabase Dashboard / SQL Editor.
-- ============================================================================

-- 1. Add auto_advance_sec (default 4s) and reveal_ends_at to live_games
ALTER TABLE public.live_games
  ADD COLUMN IF NOT EXISTS auto_advance_sec integer NOT NULL DEFAULT 4 CHECK (auto_advance_sec BETWEEN 0 AND 30),
  ADD COLUMN IF NOT EXISTS reveal_ends_at timestamptz;

-- 2. Update live_reveal_locked to schedule reveal_ends_at = now() + auto_advance_sec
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
  v_now timestamptz := now();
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
      question_ends_at = NULL,
      reveal_ends_at = CASE
        WHEN coalesce(v_game.auto_advance_sec, 4) > 0
          THEN v_now + make_interval(secs => coalesce(v_game.auto_advance_sec, 4))
        ELSE NULL
      END,
      updated_at = v_now
  WHERE id = v_game.id;

  PERFORM public.bump_live_game_pulse(v_game.pin, 'reveal');
END;
$$;

-- 3. Atomic helper: advance from reveal -> next question (or final podium) once reveal_ends_at expires
CREATE OR REPLACE FUNCTION public.live_advance_from_reveal_locked(p_game_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_game public.live_games%ROWTYPE;
  v_total integer;
  v_next_idx integer;
  v_q_time integer;
  v_q_override integer;
  v_now timestamptz := now();
BEGIN
  SELECT * INTO v_game FROM public.live_games WHERE id = p_game_id FOR UPDATE;
  IF NOT FOUND OR v_game.phase <> 'reveal' THEN
    RETURN;
  END IF;
  IF v_game.reveal_ends_at IS NULL OR v_now < v_game.reveal_ends_at THEN
    RETURN;
  END IF;

  v_total := coalesce(array_length(v_game.question_order, 1), 0);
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
        reveal_ends_at = NULL,
        updated_at = v_now
    WHERE id = v_game.id;

    PERFORM public.bump_live_game_pulse(v_game.pin, 'question');
  ELSE
    UPDATE public.live_games
    SET phase = 'final',
        question_ends_at = NULL,
        reveal_ends_at = NULL,
        updated_at = v_now
    WHERE id = v_game.id;

    PERFORM public.bump_live_game_pulse(v_game.pin, 'final');
  END IF;
END;
$$;

-- 4. Update live_host_next to clear reveal_ends_at when advancing manually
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
          reveal_ends_at = NULL,
          updated_at = v_now
      WHERE id = v_game.id;

      PERFORM public.bump_live_game_pulse(v_game.pin, 'question');
    ELSE
      UPDATE public.live_games
      SET phase = 'final',
          question_ends_at = NULL,
          reveal_ends_at = NULL,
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

-- 5. Update live_get_view to auto-advance expired reveals AND return reveal_ends_at / auto_advance_sec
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

  -- Auto-reveal when question countdown expires
  IF v_game.phase = 'question' AND v_game.question_ends_at IS NOT NULL AND v_now >= v_game.question_ends_at THEN
    PERFORM public.live_reveal_locked(v_game.id);
    SELECT * INTO v_game FROM public.live_games WHERE id = v_game.id;
  END IF;

  -- Auto-advance from reveal -> next question (or final podium) once reveal_ends_at expires
  IF v_game.phase = 'reveal' AND v_game.reveal_ends_at IS NOT NULL AND v_now >= v_game.reveal_ends_at THEN
    PERFORM public.live_advance_from_reveal_locked(v_game.id);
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
    'auto_advance_sec', coalesce(v_game.auto_advance_sec, 4),
    'reveal_ends_at', v_game.reveal_ends_at,
    'players', v_players,
    'question', v_question_json,
    'top', v_top,
    'me', v_me_json
  );
END;
$$;

-- 6. Drop old 8-arg live_create_game before replacing with 9-arg version (adds p_auto_advance_sec DEFAULT 4)
DROP FUNCTION IF EXISTS public.live_create_game(uuid, text, integer, text, text[], integer, boolean, integer);

CREATE OR REPLACE FUNCTION public.live_create_game(
  p_quiz_id uuid,
  p_title text DEFAULT NULL,
  p_question_count integer DEFAULT NULL,
  p_selection_mode text DEFAULT 'random_all',
  p_selected_variants text[] DEFAULT NULL,
  p_time_per_question integer DEFAULT 20,
  p_show_question_on_player boolean DEFAULT false,
  p_double_points_every integer DEFAULT 0,
  p_auto_advance_sec integer DEFAULT 4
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
  v_auto integer := least(30, greatest(0, coalesce(p_auto_advance_sec, 4)));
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
    auto_advance_sec, selected_variants, question_selection_mode, created_by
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
    v_auto,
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

-- 7. Update live_list_games to include auto_advance_sec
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
        'auto_advance_sec', coalesce(g.auto_advance_sec, 4),
        'created_at', g.created_at
      ) AS item
    FROM public.live_games g
    ORDER BY g.created_at DESC
    LIMIT 30
  ) sub;

  RETURN v_result;
END;
$$;

-- 8. Grants
GRANT EXECUTE ON FUNCTION public.live_create_game(uuid, text, integer, text, text[], integer, boolean, integer, integer) TO authenticated;
GRANT EXECUTE ON FUNCTION public.live_host_next(text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.live_list_games() TO authenticated;
GRANT EXECUTE ON FUNCTION public.live_get_view(text, text, text) TO anon, authenticated;
