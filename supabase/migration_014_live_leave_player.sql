-- ============================================================================
-- CSPU Finals — Migration 014: Live Arena Lobby Leave & Host Player Removal
-- Safe, non-destructive upgrade for existing Supabase projects.
--
-- Fixes:
-- 1. Adds live_leave_player(p_player_token) so clicking "Leave Game" while in
--    the waiting lobby immediately deletes the player from live_players,
--    frees up their nickname, and updates Host & Projector in real time.
--    (No-op once the quiz has started so scores/answers are never lost.)
-- 2. Adds admin-only live_remove_player(p_pin, p_player_id) so the teacher can
--    remove ghost or closed-tab players from the waiting lobby in one click.
-- Run this script once in Supabase Dashboard / SQL Editor.
-- ============================================================================

-- 1. Player self-leave during waiting lobby
CREATE OR REPLACE FUNCTION public.live_leave_player(
  p_player_token text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_token text := trim(coalesce(p_player_token, ''));
  v_player public.live_players%ROWTYPE;
  v_game public.live_games%ROWTYPE;
BEGIN
  IF v_token = '' THEN
    RETURN jsonb_build_object('removed', false);
  END IF;

  SELECT * INTO v_player
  FROM public.live_players
  WHERE player_token = v_token;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('removed', false);
  END IF;

  SELECT * INTO v_game
  FROM public.live_games
  WHERE id = v_player.game_id;

  IF NOT FOUND OR v_game.phase <> 'lobby' THEN
    RETURN jsonb_build_object('removed', false);
  END IF;

  DELETE FROM public.live_players
  WHERE id = v_player.id;

  PERFORM public.bump_live_game_pulse(v_game.pin, 'player_left');

  RETURN jsonb_build_object('removed', true);
END;
$$;

-- 2. Admin-only: remove a ghost/unwanted player from the waiting lobby
CREATE OR REPLACE FUNCTION public.live_remove_player(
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

  SELECT * INTO v_game
  FROM public.live_games
  WHERE pin = v_clean_pin;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'LIVE_GAME_NOT_FOUND';
  END IF;

  IF v_game.phase <> 'lobby' THEN
    RETURN;
  END IF;

  DELETE FROM public.live_players
  WHERE id = p_player_id AND game_id = v_game.id;

  PERFORM public.bump_live_game_pulse(v_game.pin, 'player_removed');
END;
$$;

GRANT EXECUTE ON FUNCTION public.live_leave_player(text) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.live_remove_player(text, uuid) TO authenticated;
