-- ============================================================================
-- CSPU Finals — Migration 017: Live Arena Classroom Pack
--   1. Optional Late Join (allow_late_join) so students arriving after start
--      can still join cleanly from the current question with 0 points.
--   2. Server-authoritative Pause / Resume (is_paused, paused_remaining_ms,
--      live_toggle_pause) during 'question' or 'reveal' without penalizing
--      student response-speed points while paused.
--   3. Live Arena Analytics RPC (live_get_analytics) powering Excel/CSV export
--      and "Hardest Questions" classroom review after any game.
-- Safe, non-destructive upgrade preserving all migrations 011-016.
-- Run this script once in Supabase Dashboard / SQL Editor.
-- ============================================================================

-- 1. Add columns safely
ALTER TABLE public.live_games
  ADD COLUMN IF NOT EXISTS allow_late_join boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS is_paused boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS paused_remaining_ms integer;

-- 2. Drop old 12-arg live_create_game before replacing with 13-arg version
DROP FUNCTION IF EXISTS public.live_create_game(uuid, text, integer, text, text[], integer, boolean, integer, integer, integer, integer, boolean);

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
  p_allow_custom_avatar boolean DEFAULT true,
  p_allow_late_join boolean DEFAULT true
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
    question_range_start, question_range_end, allow_custom_avatar,
    allow_late_join, is_paused, paused_remaining_ms, created_by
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
    coalesce(p_allow_late_join, true),
    false,
    NULL,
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

-- 3. Update live_check_game_settings to expose allow_late_join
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
      'allow_custom_avatar', true,
      'allow_late_join', true
    );
  END IF;

  RETURN jsonb_build_object(
    'exists', true,
    'phase', v_game.phase,
    'allow_custom_avatar', coalesce(v_game.allow_custom_avatar, true),
    'allow_late_join', coalesce(v_game.allow_late_join, true)
  );
END;
$$;

-- 4. Update live_join_player to support optional Late Join during 'question' and 'reveal'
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

  -- Block joining finished games; allow joining active games only when allow_late_join is enabled
  IF v_game.phase = 'final' THEN
    RAISE EXCEPTION 'LIVE_GAME_ALREADY_STARTED';
  END IF;
  IF v_game.phase <> 'lobby' AND NOT coalesce(v_game.allow_late_join, true) THEN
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

-- 5. Update live_reveal_locked to always clear pause state cleanly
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
  v_has_next boolean := false;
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

  v_has_next := (v_game.question_index + 1) < v_total;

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
        WHEN v_has_next AND coalesce(v_game.auto_advance_sec, 4) > 0
          THEN v_now + make_interval(secs => coalesce(v_game.auto_advance_sec, 4))
        ELSE NULL
      END,
      is_paused = false,
      paused_remaining_ms = NULL,
      updated_at = v_now
  WHERE id = v_game.id;

  PERFORM public.bump_live_game_pulse(v_game.pin, 'reveal');
END;
$$;

-- 6. Update live_advance_from_reveal_locked to respect is_paused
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
  IF NOT FOUND OR v_game.phase <> 'reveal' OR coalesce(v_game.is_paused, false) THEN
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
        is_paused = false,
        paused_remaining_ms = NULL,
        updated_at = v_now
    WHERE id = v_game.id;

    PERFORM public.bump_live_game_pulse(v_game.pin, 'question');
  ELSE
    UPDATE public.live_games
    SET reveal_ends_at = NULL,
        is_paused = false,
        paused_remaining_ms = NULL,
        updated_at = v_now
    WHERE id = v_game.id;
  END IF;
END;
$$;

-- 7. Update live_host_next & live_finish_early to clear pause state cleanly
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
          is_paused = false,
          paused_remaining_ms = NULL,
          updated_at = v_now
      WHERE id = v_game.id;

      PERFORM public.bump_live_game_pulse(v_game.pin, 'question');
    ELSE
      UPDATE public.live_games
      SET phase = 'final',
          question_ends_at = NULL,
          reveal_ends_at = NULL,
          is_paused = false,
          paused_remaining_ms = NULL,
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

CREATE OR REPLACE FUNCTION public.live_finish_early(p_pin text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_clean_pin text := regexp_replace(coalesce(p_pin, ''), '[^0-9]', '', 'g');
  v_game public.live_games%ROWTYPE;
  v_now timestamptz := now();
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'ADMIN_REQUIRED';
  END IF;

  SELECT * INTO v_game FROM public.live_games WHERE pin = v_clean_pin FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'LIVE_GAME_NOT_FOUND';
  END IF;

  IF v_game.phase = 'question' THEN
    PERFORM public.live_reveal_locked(v_game.id);
    SELECT * INTO v_game FROM public.live_games WHERE id = v_game.id FOR UPDATE;
  END IF;

  IF v_game.phase <> 'final' THEN
    UPDATE public.live_games
    SET phase = 'final',
        question_ends_at = NULL,
        reveal_ends_at = NULL,
        is_paused = false,
        paused_remaining_ms = NULL,
        updated_at = v_now
    WHERE id = v_game.id;

    PERFORM public.bump_live_game_pulse(v_game.pin, 'final');
  END IF;

  RETURN public.live_get_view(v_game.pin, 'host', NULL);
END;
$$;

-- 8. Admin-only Pause / Resume toggle (preserves fair speed scoring on resume)
CREATE OR REPLACE FUNCTION public.live_toggle_pause(p_pin text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_clean_pin text := regexp_replace(coalesce(p_pin, ''), '[^0-9]', '', 'g');
  v_game public.live_games%ROWTYPE;
  v_now timestamptz := now();
  v_rem_ms integer := 0;
  v_q_time integer := 20;
  v_q_override integer;
  v_total integer := 0;
  v_has_next boolean := false;
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'ADMIN_REQUIRED';
  END IF;

  SELECT * INTO v_game FROM public.live_games WHERE pin = v_clean_pin FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'LIVE_GAME_NOT_FOUND';
  END IF;

  IF v_game.phase NOT IN ('question', 'reveal') THEN
    RETURN public.live_get_view(v_game.pin, 'host', NULL);
  END IF;

  v_total := coalesce(array_length(v_game.question_order, 1), 0);
  v_has_next := (v_game.question_index + 1) < v_total;

  IF NOT coalesce(v_game.is_paused, false) THEN
    -- PAUSE
    IF v_game.phase = 'question' THEN
      v_rem_ms := greatest(
        1000,
        floor(extract(epoch FROM (coalesce(v_game.question_ends_at, v_now) - v_now)) * 1000)::integer
      );
      UPDATE public.live_games
      SET is_paused = true,
          paused_remaining_ms = v_rem_ms,
          question_ends_at = NULL,
          updated_at = v_now
      WHERE id = v_game.id;
    ELSE
      IF v_game.reveal_ends_at IS NOT NULL THEN
        v_rem_ms := greatest(
          1000,
          floor(extract(epoch FROM (v_game.reveal_ends_at - v_now)) * 1000)::integer
        );
      ELSE
        v_rem_ms := 0;
      END IF;
      UPDATE public.live_games
      SET is_paused = true,
          paused_remaining_ms = v_rem_ms,
          reveal_ends_at = NULL,
          updated_at = v_now
      WHERE id = v_game.id;
    END IF;

    PERFORM public.bump_live_game_pulse(v_game.pin, 'paused');
  ELSE
    -- RESUME
    v_rem_ms := greatest(0, coalesce(v_game.paused_remaining_ms, 0));
    IF v_game.phase = 'question' THEN
      IF v_game.question_index >= 0 AND v_game.question_index < v_total THEN
        SELECT time_limit_sec INTO v_q_override
        FROM public.questions
        WHERE id = v_game.question_order[v_game.question_index + 1];
      END IF;
      v_q_time := CASE WHEN v_q_override IS NOT NULL AND v_q_override BETWEEN 5 AND 180 THEN v_q_override ELSE v_game.question_time_sec END;
      v_rem_ms := greatest(1000, least(v_q_time * 1000, v_rem_ms));

      -- Shift question_started_at forward by pause duration so student speed points remain fair
      UPDATE public.live_games
      SET is_paused = false,
          paused_remaining_ms = NULL,
          question_started_at = v_now - make_interval(secs => greatest(0.0, v_q_time::numeric - (v_rem_ms::numeric / 1000.0))),
          question_ends_at = v_now + make_interval(secs => v_rem_ms::numeric / 1000.0),
          updated_at = v_now
      WHERE id = v_game.id;
    ELSE
      UPDATE public.live_games
      SET is_paused = false,
          paused_remaining_ms = NULL,
          reveal_ends_at = CASE
            WHEN v_has_next AND v_rem_ms > 0
              THEN v_now + make_interval(secs => greatest(1.0, v_rem_ms::numeric / 1000.0))
            ELSE NULL
          END,
          updated_at = v_now
      WHERE id = v_game.id;
    END IF;

    PERFORM public.bump_live_game_pulse(v_game.pin, 'resumed');
  END IF;

  RETURN public.live_get_view(v_game.pin, 'host', NULL);
END;
$$;

-- 9. Update lock-free live_submit_answer to ignore submissions while paused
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

  SELECT * INTO v_game FROM public.live_games WHERE id = v_player.game_id;
  IF NOT FOUND OR v_game.phase <> 'question' OR coalesce(v_game.is_paused, false) THEN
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

-- 10. Update live_get_view to expose allow_late_join, is_paused, paused_remaining_ms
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

  -- Never auto-reveal or auto-advance while paused
  IF NOT coalesce(v_game.is_paused, false) THEN
    IF v_game.phase = 'question' AND v_game.question_ends_at IS NOT NULL AND v_now >= v_game.question_ends_at THEN
      PERFORM public.live_reveal_locked(v_game.id);
      SELECT * INTO v_game FROM public.live_games WHERE id = v_game.id;
    END IF;

    IF v_game.phase = 'reveal' AND v_game.reveal_ends_at IS NOT NULL AND v_now >= v_game.reveal_ends_at THEN
      PERFORM public.live_advance_from_reveal_locked(v_game.id);
      SELECT * INTO v_game FROM public.live_games WHERE id = v_game.id;
    END IF;
  END IF;

  v_total := coalesce(array_length(v_game.question_order, 1), 0);

  IF p_role <> 'player' THEN
    SELECT count(*) INTO v_player_count FROM public.live_players WHERE game_id = v_game.id;

    IF v_game.phase = 'lobby' THEN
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

  IF v_game.phase = 'final' OR (v_game.phase = 'reveal' AND p_role <> 'player') THEN
    SELECT coalesce(
      jsonb_agg(
        jsonb_build_object(
          'id', r.id,
          'nickname', r.nickname,
          'avatar', r.avatar,
          'avatar_url', CASE
            WHEN p_role <> 'player' OR r.rk <= 30 OR (v_player.id IS NOT NULL AND r.id = v_player.id)
              THEN r.avatar_url
            ELSE NULL
          END,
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
      LIMIT CASE WHEN v_game.phase = 'final' THEN 500 ELSE 5 END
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
    'allow_late_join', coalesce(v_game.allow_late_join, true),
    'is_paused', coalesce(v_game.is_paused, false),
    'paused_remaining_ms', v_game.paused_remaining_ms,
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

-- 11. Admin-only Live Arena Analytics RPC (Leaderboard CSV + Hardest Questions Review)
CREATE OR REPLACE FUNCTION public.live_get_analytics(p_pin text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_clean_pin text := regexp_replace(coalesce(p_pin, ''), '[^0-9]', '', 'g');
  v_game public.live_games%ROWTYPE;
  v_total integer := 0;
  v_played integer := 0;
  v_player_count integer := 0;
  v_leaderboard jsonb := '[]'::jsonb;
  v_questions jsonb := '[]'::jsonb;
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'ADMIN_REQUIRED';
  END IF;

  SELECT * INTO v_game FROM public.live_games WHERE pin = v_clean_pin;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'LIVE_GAME_NOT_FOUND';
  END IF;

  v_total := coalesce(array_length(v_game.question_order, 1), 0);
  SELECT count(*) INTO v_player_count FROM public.live_players WHERE game_id = v_game.id;

  SELECT greatest(
    CASE WHEN v_game.question_index >= 0 THEN least(v_total, v_game.question_index + 1) ELSE 0 END,
    coalesce((SELECT max(question_index) + 1 FROM public.live_answers WHERE game_id = v_game.id), 0)
  ) INTO v_played;

  -- Full ranked participant breakdown
  SELECT coalesce(
    jsonb_agg(
      jsonb_build_object(
        'rank', r.rk,
        'id', r.id,
        'nickname', r.nickname,
        'score', r.score,
        'streak', r.streak,
        'correct_count', r.correct_cnt,
        'incorrect_count', r.incorrect_cnt,
        'unanswered_count', greatest(0, v_played - (r.correct_cnt + r.incorrect_cnt)),
        'accuracy_pct', CASE
          WHEN v_played > 0 THEN round((r.correct_cnt::numeric / v_played::numeric) * 100.0, 1)
          ELSE 0
        END,
        'avg_time_ms', coalesce(r.avg_ms, 0)
      )
      ORDER BY r.rk ASC
    ),
    '[]'::jsonb
  )
  INTO v_leaderboard
  FROM (
    SELECT
      lp.id,
      lp.nickname,
      lp.score,
      lp.streak,
      row_number() OVER (ORDER BY lp.score DESC, lp.joined_at ASC) AS rk,
      coalesce(a.correct_cnt, 0) AS correct_cnt,
      coalesce(a.incorrect_cnt, 0) AS incorrect_cnt,
      coalesce(a.avg_ms, 0) AS avg_ms
    FROM public.live_players lp
    LEFT JOIN (
      SELECT
        player_id,
        count(*) FILTER (WHERE is_correct = true)::integer AS correct_cnt,
        count(*) FILTER (WHERE is_correct = false)::integer AS incorrect_cnt,
        round(avg(response_time_ms))::integer AS avg_ms
      FROM public.live_answers
      WHERE game_id = v_game.id
      GROUP BY player_id
    ) a ON a.player_id = lp.id
    WHERE lp.game_id = v_game.id
  ) r;

  -- Per-question analytics across all played questions
  IF v_played > 0 THEN
    WITH bank_nums AS (
      SELECT id, row_number() OVER (ORDER BY position ASC, created_at ASC)::integer AS rn
      FROM public.questions
      WHERE quiz_id = v_game.quiz_id
    ),
    played_qs AS (
      SELECT
        (ord - 1)::integer AS q_idx,
        qid
      FROM unnest(v_game.question_order) WITH ORDINALITY AS u(qid, ord)
      WHERE ord <= v_played
    )
    SELECT coalesce(
      jsonb_agg(
        jsonb_build_object(
          'index', pq.q_idx,
          'bank_number', bn.rn,
          'variant', q.variant,
          'prompt', q.prompt,
          'answered_count', coalesce(qs.answered_cnt, 0),
          'correct_count', coalesce(qs.correct_cnt, 0),
          'incorrect_count', coalesce(qs.incorrect_cnt, 0),
          'unanswered_count', greatest(0, v_player_count - coalesce(qs.answered_cnt, 0)),
          'accuracy_pct', CASE
            WHEN coalesce(qs.answered_cnt, 0) > 0
              THEN round((coalesce(qs.correct_cnt, 0)::numeric / qs.answered_cnt::numeric) * 100.0, 1)
            ELSE 0
          END,
          'avg_time_ms', coalesce(qs.avg_ms, 0),
          'options', (
            SELECT coalesce(
              jsonb_agg(
                jsonb_build_object(
                  'id', opt->>'id',
                  'text', coalesce(opt->>'text', ''),
                  'is_correct', (opt->>'id') = ANY(q.correct_option_ids),
                  'vote_count', (
                    SELECT count(*)::integer
                    FROM public.live_answers la2
                    WHERE la2.game_id = v_game.id
                      AND la2.question_index = pq.q_idx
                      AND la2.option_id = (opt->>'id')
                  )
                )
              ),
              '[]'::jsonb
            )
            FROM jsonb_array_elements(q.options) AS opt
          )
        )
        ORDER BY pq.q_idx ASC
      ),
      '[]'::jsonb
    )
    INTO v_questions
    FROM played_qs pq
    JOIN public.questions q ON q.id = pq.qid
    LEFT JOIN bank_nums bn ON bn.id = q.id
    LEFT JOIN (
      SELECT
        question_index,
        count(*)::integer AS answered_cnt,
        count(*) FILTER (WHERE is_correct = true)::integer AS correct_cnt,
        count(*) FILTER (WHERE is_correct = false)::integer AS incorrect_cnt,
        round(avg(response_time_ms))::integer AS avg_ms
      FROM public.live_answers
      WHERE game_id = v_game.id
      GROUP BY question_index
    ) qs ON qs.question_index = pq.q_idx;
  END IF;

  RETURN jsonb_build_object(
    'pin', v_game.pin,
    'title', v_game.title,
    'total_questions', v_total,
    'questions_played', v_played,
    'player_count', v_player_count,
    'leaderboard', v_leaderboard,
    'questions', v_questions
  );
END;
$$;

-- 12. Grants
GRANT EXECUTE ON FUNCTION public.live_create_game(uuid, text, integer, text, text[], integer, boolean, integer, integer, integer, integer, boolean, boolean) TO authenticated;
GRANT EXECUTE ON FUNCTION public.live_check_game_settings(text) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.live_join_player(text, text, integer, text, text) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.live_host_next(text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.live_finish_early(text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.live_toggle_pause(text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.live_submit_answer(text, text) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.live_get_view(text, text, text) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.live_get_analytics(text) TO authenticated;
