-- ============================================================================
-- CSPU Finals — Migration 013: Custom Player Photo Avatars + Host Moderation
-- Safe, non-destructive upgrade for existing Supabase projects.
--
-- Features:
-- 1. Adds live_games.allow_custom_avatar (default true) so teachers can enable
--    or disable custom photo uploads per Live Arena game.
-- 2. Adds live_players.avatar_url with strict raster data-URI + size CHECK
--    (<= 24 KB base64 WebP/JPEG/PNG only; blocks SVG/JS/external URLs).
-- 3. Updates live_create_game, live_join_player, and live_get_view (preserving
--    all migration_011 & migration_012 high-concurrency optimizations).
-- 4. Adds live_check_game_settings(p_pin) for the pre-join screen and
--    admin-only live_clear_player_avatar(p_pin, p_player_id) for instant
--    classroom moderation in the Lobby.
-- Run this script once in Supabase Dashboard / SQL Editor.
-- ============================================================================

-- 1. Add columns safely
ALTER TABLE public.live_games
  ADD COLUMN IF NOT EXISTS allow_custom_avatar boolean NOT NULL DEFAULT true;

ALTER TABLE public.live_players
  ADD COLUMN IF NOT EXISTS avatar_url text;

-- 2. Enforce strict safe raster data-URI & size constraint on avatar_url
DO $$
DECLARE
  v_con text;
BEGIN
  FOR v_con IN
    SELECT conname
    FROM pg_constraint
    WHERE conrelid = 'public.live_players'::regclass
      AND contype = 'c'
      AND pg_get_constraintdef(oid) ILIKE '%avatar_url%'
  LOOP
    EXECUTE format('ALTER TABLE public.live_players DROP CONSTRAINT %I', v_con);
  END LOOP;
END $$;

ALTER TABLE public.live_players
  ADD CONSTRAINT live_players_avatar_url_check CHECK (
    avatar_url IS NULL
    OR (
      length(avatar_url) <= 24000
      AND avatar_url ~ '^data:image/(webp|jpeg|png);base64,[A-Za-z0-9+/=]+$'
    )
  );

-- 3. Drop old 11-arg live_create_game before replacing with 12-arg version
DROP FUNCTION IF EXISTS public.live_create_game(uuid, text, integer, text, text[], integer, boolean, integer, integer, integer, integer);

CREATE OR REPLACE FUNCTION public.live_create_game(
  p_quiz_id uuid,
  p_title text DEFAULT NULL,
  p_question_count integer DEFAULT NULL,
  p_selection_mode text DEFAULT 'random_all',
  p_selected_variants text[] DEFAULT NULL,
  p_time_per_question integer DEFAULT 20,
  p_show_question_on_player boolean DEFAULT false,
  p_double_points_every integer DEFAULT 0,
  p_auto_advance_sec integer DEFAULT 4,
  p_range_start integer DEFAULT NULL,
  p_range_end integer DEFAULT NULL,
  p_allow_custom_avatar boolean DEFAULT true
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_quiz public.quizzes%ROWTYPE;
  v_clean_variants text[];
  v_r_start integer := CASE WHEN p_range_start IS NOT NULL AND p_range_start >= 1 THEN p_range_start ELSE NULL END;
  v_r_end integer := CASE WHEN p_range_end IS NOT NULL AND p_range_end >= 1 THEN p_range_end ELSE NULL END;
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

  IF v_r_start IS NOT NULL AND v_r_end IS NOT NULL AND v_r_end < v_r_start THEN
    v_r_end := v_r_start;
  END IF;

  IF p_selected_variants IS NOT NULL THEN
    SELECT array_agg(DISTINCT trim(v)) INTO v_clean_variants
    FROM unnest(p_selected_variants) AS v
    WHERE trim(v) <> '';
  END IF;

  v_order := public.build_question_order(
    p_quiz_id, p_question_count, v_mode, v_clean_variants, v_r_start, v_r_end
  );
  IF coalesce(array_length(v_order, 1), 0) = 0 THEN
    RAISE EXCEPTION 'QUIZ_HAS_NO_QUESTIONS';
  END IF;

  v_pin := public.generate_live_pin();

  INSERT INTO public.live_games (
    pin, quiz_id, title, phase, question_order, question_index,
    question_time_sec, double_points_every, show_question_on_player,
    auto_advance_sec, selected_variants, question_selection_mode,
    question_range_start, question_range_end, allow_custom_avatar, created_by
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
    v_r_start,
    v_r_end,
    coalesce(p_allow_custom_avatar, true),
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

-- 4. Lightweight pre-join settings lookup by PIN
CREATE OR REPLACE FUNCTION public.live_check_game_settings(p_pin text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_clean_pin text := regexp_replace(coalesce(p_pin, ''), '[^0-9]', '', 'g');
  v_game public.live_games%ROWTYPE;
BEGIN
  SELECT * INTO v_game FROM public.live_games WHERE pin = v_clean_pin;
  IF NOT FOUND THEN
    RETURN jsonb_build_object(
      'exists', false,
      'phase', NULL,
      'allow_custom_avatar', true
    );
  END IF;

  RETURN jsonb_build_object(
    'exists', true,
    'phase', v_game.phase,
    'allow_custom_avatar', coalesce(v_game.allow_custom_avatar, true)
  );
END;
$$;

-- 5. Drop old 4-arg live_join_player before replacing with 5-arg version
DROP FUNCTION IF EXISTS public.live_join_player(text, text, integer, text);

CREATE OR REPLACE FUNCTION public.live_join_player(
  p_pin text,
  p_nickname text,
  p_avatar integer DEFAULT 0,
  p_existing_token text DEFAULT NULL,
  p_avatar_url text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_clean_pin text := regexp_replace(coalesce(p_pin, ''), '[^0-9]', '', 'g');
  v_nick text := left(trim(coalesce(p_nickname, '')), 20);
  v_av integer := least(19, greatest(0, coalesce(p_avatar, 0)));
  v_raw_url text := nullif(trim(coalesce(p_avatar_url, '')), '');
  v_avatar_url text := NULL;
  v_game public.live_games%ROWTYPE;
  v_player public.live_players%ROWTYPE;
  v_token text;
BEGIN
  SELECT * INTO v_game FROM public.live_games WHERE pin = v_clean_pin;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'LIVE_GAME_NOT_FOUND';
  END IF;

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
        'avatar', v_player.avatar,
        'avatar_url', v_player.avatar_url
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

  -- Only accept custom photo when enabled for this game AND strictly valid raster data-URI <= 24KB
  IF coalesce(v_game.allow_custom_avatar, true)
    AND v_raw_url IS NOT NULL
    AND length(v_raw_url) <= 24000
    AND v_raw_url ~ '^data:image/(webp|jpeg|png);base64,[A-Za-z0-9+/=]+$'
  THEN
    v_avatar_url := v_raw_url;
  END IF;

  v_token := replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', '');

  INSERT INTO public.live_players (game_id, nickname, avatar, avatar_url, player_token)
  VALUES (v_game.id, v_nick, v_av, v_avatar_url, v_token)
  RETURNING * INTO v_player;

  PERFORM public.bump_live_game_pulse(v_game.pin, 'player_joined');

  RETURN jsonb_build_object(
    'player_id', v_player.id,
    'player_token', v_player.player_token,
    'pin', v_game.pin,
    'nickname', v_player.nickname,
    'avatar', v_player.avatar,
    'avatar_url', v_player.avatar_url
  );
END;
$$;

-- 6. Admin-only moderation helper: reset a player's custom photo back to character avatar
CREATE OR REPLACE FUNCTION public.live_clear_player_avatar(
  p_pin text,
  p_player_id uuid
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_clean_pin text := regexp_replace(coalesce(p_pin, ''), '[^0-9]', '', 'g');
  v_game public.live_games%ROWTYPE;
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'ADMIN_REQUIRED';
  END IF;

  SELECT * INTO v_game FROM public.live_games WHERE pin = v_clean_pin;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'LIVE_GAME_NOT_FOUND';
  END IF;

  UPDATE public.live_players
  SET avatar_url = NULL
  WHERE id = p_player_id AND game_id = v_game.id;

  PERFORM public.bump_live_game_pulse(v_game.pin, 'avatar_cleared');
END;
$$;

-- 7. Update lean live_get_view to include allow_custom_avatar and avatar_url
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
  v_player_count integer := 0;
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
  v_my_rank integer := 1;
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

  -- Auto-advance from reveal to next question once reveal_ends_at expires (never auto-opens final podium)
  IF v_game.phase = 'reveal' AND v_game.reveal_ends_at IS NOT NULL AND v_now >= v_game.reveal_ends_at THEN
    PERFORM public.live_advance_from_reveal_locked(v_game.id);
    SELECT * INTO v_game FROM public.live_games WHERE id = v_game.id;
  END IF;

  v_total := coalesce(array_length(v_game.question_order, 1), 0);

  IF p_role <> 'player' THEN
    SELECT count(*) INTO v_player_count FROM public.live_players WHERE game_id = v_game.id;

    SELECT coalesce(
      jsonb_agg(
        jsonb_build_object(
          'id', lp.id,
          'nickname', lp.nickname,
          'avatar', lp.avatar,
          'avatar_url', lp.avatar_url,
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

    IF p_role <> 'player' THEN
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
    END IF;

    v_is_double := (
      v_game.double_points_every > 0
      AND (
        ((v_game.question_index + 1) % v_game.double_points_every = 0)
        OR (v_game.question_index + 1 = v_total)
      )
    );

    IF v_game.phase = 'reveal' AND p_role <> 'player' THEN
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
      'dist', CASE WHEN v_game.phase = 'reveal' AND p_role <> 'player' THEN v_dist ELSE NULL END
    );
  END IF;

  -- Top leaderboard: always on 'final', and on 'reveal' for host/projector
  IF v_game.phase = 'final' OR (v_game.phase = 'reveal' AND p_role <> 'player') THEN
    SELECT coalesce(
      jsonb_agg(
        jsonb_build_object(
          'id', r.id,
          'nickname', r.nickname,
          'avatar', r.avatar,
          'avatar_url', r.avatar_url,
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
        lp.id, lp.nickname, lp.avatar, lp.avatar_url, lp.score, lp.streak,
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

    IF v_game.phase IN ('reveal', 'final') THEN
      SELECT count(*) + 1 INTO v_my_rank
      FROM public.live_players lp
      WHERE lp.game_id = v_game.id
        AND (
          lp.score > v_player.score
          OR (lp.score = v_player.score AND lp.joined_at < v_player.joined_at)
        );
    END IF;

    v_me_json := jsonb_build_object(
      'id', v_player.id,
      'nickname', v_player.nickname,
      'avatar', v_player.avatar,
      'avatar_url', v_player.avatar_url,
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
    'allow_custom_avatar', coalesce(v_game.allow_custom_avatar, true),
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

-- 8. Grants
GRANT EXECUTE ON FUNCTION public.live_create_game(uuid, text, integer, text, text[], integer, boolean, integer, integer, integer, integer, boolean) TO authenticated;
GRANT EXECUTE ON FUNCTION public.live_check_game_settings(text) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.live_join_player(text, text, integer, text, text) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.live_clear_player_avatar(text, uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.live_get_view(text, text, text) TO anon, authenticated;
