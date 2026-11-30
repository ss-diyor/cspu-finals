-- ============================================================================
-- CSPU Finals — Migration 016: Early Finish for Live Arena Games
-- Safe, non-destructive upgrade for existing Supabase projects.
--
-- Allows an admin to end an active Live Arena quiz immediately at any
-- question (during 'question' or 'reveal'):
-- 1. If currently in 'question', grades and awards points for all answers
--    already submitted on the current question first via live_reveal_locked.
-- 2. Transitions immediately to phase = 'final', clears countdown timers,
--    and broadcasts 'final' to Host, Projector, and all student phones so
--    everyone sees the full podium ranked by scores up to that point.
-- Run this script once in Supabase Dashboard / SQL Editor.
-- ============================================================================

CREATE OR REPLACE FUNCTION public.live_finish_early(
  p_pin text
)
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

  SELECT * INTO v_game
  FROM public.live_games
  WHERE pin = v_clean_pin
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'LIVE_GAME_NOT_FOUND';
  END IF;

  -- If ending mid-question, score any answers already submitted on this question first
  IF v_game.phase = 'question' THEN
    PERFORM public.live_reveal_locked(v_game.id);
    SELECT * INTO v_game FROM public.live_games WHERE id = v_game.id FOR UPDATE;
  END IF;

  -- Transition from reveal (or lobby/question) cleanly to final podium
  IF v_game.phase <> 'final' THEN
    UPDATE public.live_games
    SET phase = 'final',
        question_ends_at = NULL,
        reveal_ends_at = NULL,
        updated_at = v_now
    WHERE id = v_game.id;

    PERFORM public.bump_live_game_pulse(v_game.pin, 'final');
  END IF;

  RETURN public.live_get_view(v_game.pin, 'host', NULL);
END;
$$;

GRANT EXECUTE ON FUNCTION public.live_finish_early(text) TO authenticated;
