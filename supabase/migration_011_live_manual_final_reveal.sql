-- ============================================================================
-- CSPU Finals — Migration 011: Manual Final Podium on Last Live Arena Question
-- Safe, non-destructive upgrade for existing Supabase projects.
-- Auto-advance (default 4s) still runs between questions 1..(N-1), but on the
-- LAST question the game stays on 'reveal' with reveal_ends_at = NULL until
-- the admin manually clicks "Yakuniy natijalar" (live_host_next).
-- Run this script once in Supabase Dashboard / SQL Editor.
-- ============================================================================

-- 1. Update live_reveal_locked: set reveal_ends_at ONLY when another question remains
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
      updated_at = v_now
  WHERE id = v_game.id;

  PERFORM public.bump_live_game_pulse(v_game.pin, 'reveal');
END;
$$;

-- 2. Update live_advance_from_reveal_locked: NEVER auto-advance to 'final'
-- On the final question, keep phase = 'reveal' and clear reveal_ends_at so the
-- admin explicitly triggers the podium via live_host_next.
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
    -- Last question: do NOT auto-open final podium; wait for admin manual click
    UPDATE public.live_games
    SET reveal_ends_at = NULL,
        updated_at = v_now
    WHERE id = v_game.id;
  END IF;
END;
$$;
