-- ============================================================================
-- CSPU Finals — Migration 007: Expand Live Arena Avatars to 20 (0..19)
-- Safe, non-destructive upgrade for existing Supabase projects.
-- Works whether migration 006 was already run or skipped.
-- Run this script once in Supabase Dashboard / SQL Editor.
-- ============================================================================

-- 1. Update live_players avatar CHECK constraint to 0..19
DO $$
DECLARE
  v_con text;
BEGIN
  FOR v_con IN
    SELECT conname
    FROM pg_constraint
    WHERE conrelid = 'public.live_players'::regclass
      AND contype = 'c'
      AND pg_get_constraintdef(oid) ILIKE '%avatar%'
  LOOP
    EXECUTE format('ALTER TABLE public.live_players DROP CONSTRAINT %I', v_con);
  END LOOP;
END $$;

ALTER TABLE public.live_players
  ADD CONSTRAINT live_players_avatar_check CHECK (avatar BETWEEN 0 AND 19);

-- 2. Update live_join_player to allow avatars 0..19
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
  v_av integer := least(19, greatest(0, coalesce(p_avatar, 0)));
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

GRANT EXECUTE ON FUNCTION public.live_join_player(text, text, integer, text) TO anon, authenticated;
