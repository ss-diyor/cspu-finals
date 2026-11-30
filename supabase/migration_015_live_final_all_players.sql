-- ============================================================================
-- CSPU Finals — Migration 015: Show All Participants in Final Results
-- Safe, non-destructive upgrade for existing Supabase projects.
--
-- Fixes & Optimizations:
-- 1. Removes the 10-player cap on final results (v_game.phase = 'final') so
--    ALL participants (30, 60, 150+) appear ranked from #1 to #N on Host,
--    Projector, and Student screens (keeps Top 5 on mid-game 'reveal').
-- 2. Only populates v_players during 'lobby' (not needed in question/reveal/
--    final), cutting payload size in half on games with custom photo avatars.
-- 3. Keeps student phone payloads fast at 100+ players by sending custom photo
--    data URIs for all players to Host/Projector, and for Top 30 + self on
--    student phones.
-- Preserves all migration_011, 012, 013 optimizations & fields.
-- Run this script once in Supabase Dashboard / SQL Editor.
-- ============================================================================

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

    -- Only fetch full player cards in 'lobby' (saves substantial bandwidth during question/reveal/final)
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

  -- Leaderboard: ALL participants on 'final' (up to 500), Top 5 on mid-game 'reveal'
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

GRANT EXECUTE ON FUNCTION public.live_get_view(text, text, text) TO anon, authenticated;
