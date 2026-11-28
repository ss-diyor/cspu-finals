-- ============================================================================
-- CSPU Finals — Migration 012: Live Arena High-Concurrency Optimization (60-150+ players)
-- Safe, non-destructive upgrade for existing Supabase projects (incl. Free Tier).
--
-- Optimizations:
-- 1. Removes exclusive FOR UPDATE row lock on live_games during normal answer
--    submission so 60+ simultaneous student clicks insert concurrently in parallel.
-- 2. Throttles bursty 'answer' and 'player_joined' Realtime pulses to ~1 per 350ms
--    using FOR UPDATE SKIP LOCKED (prevents row-lock queues & Realtime message storms),
--    while keeping phase changes ('created','question','reveal','final') instant (0ms).
-- 3. Slims down live_get_view for p_role = 'player' (skips unnecessary bank_number,
--    answered_count, lobby/question ranking, and reveal top-5 computation).
-- 4. Adds covering indexes for fast distribution counts and question lookups.
-- Run this script once in Supabase Dashboard / SQL Editor.
-- ============================================================================

-- 1. Covering indexes for high-concurrency answer counting and distribution
CREATE INDEX IF NOT EXISTS idx_live_answers_game_q_opt
  ON public.live_answers (game_id, question_index, option_id);

CREATE INDEX IF NOT EXISTS idx_questions_quiz_pos_created
  ON public.questions (quiz_id, position ASC, created_at ASC);

-- 2. Non-blocking throttled Realtime pulse helper
CREATE OR REPLACE FUNCTION public.bump_live_game_pulse(p_pin text, p_event text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  -- High-frequency counter events ('answer', 'player_joined'):
  -- Throttle to at most 1 pulse every 350ms via SKIP LOCKED so bursts of 60+
  -- simultaneous students NEVER block each other or flood Supabase Realtime.
  IF p_event IN ('answer', 'player_joined') THEN
    UPDATE public.live_game_pulse
    SET version = version + 1,
        last_event = p_event,
        updated_at = now()
    WHERE pin = (
      SELECT pin
      FROM public.live_game_pulse
      WHERE pin = p_pin
        AND updated_at <= now() - interval '350 milliseconds'
      FOR UPDATE SKIP LOCKED
    );
    RETURN;
  END IF;

  -- Phase-critical events ('created', 'question', 'reveal', 'final'): always emit immediately
  INSERT INTO public.live_game_pulse (pin, version, last_event, updated_at)
  VALUES (p_pin, 1, p_event, now())
  ON CONFLICT (pin) DO UPDATE
    SET version = public.live_game_pulse.version + 1,
        last_event = EXCLUDED.last_event,
        updated_at = now();
END;
$$;

-- 3. Lock-free concurrent live_submit_answer (no FOR UPDATE on normal answer inserts)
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

  -- Non-blocking read: allows 60+ students to submit answers concurrently without row-lock queuing
  SELECT * INTO v_game FROM public.live_games WHERE id = v_player.game_id;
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

  -- Only acquire FOR UPDATE (inside live_reveal_locked) once every player has answered
  IF v_total_players > 0 AND v_answered >= v_total_players THEN
    PERFORM public.live_reveal_locked(v_game.id);
  ELSE
    PERFORM public.bump_live_game_pulse(v_game.pin, 'answer');
  END IF;

  RETURN public.live_get_view(v_game.pin, 'player', p_player_token);
END;
$$;

-- 4. Lean live_get_view for high-concurrency student phones (preserves manual final podium from 011)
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

    -- Only compute player rank on reveal/final (O(1) fast count query using idx_live_players_score)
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

GRANT EXECUTE ON FUNCTION public.live_submit_answer(text, text) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.live_get_view(text, text, text) TO anon, authenticated;
