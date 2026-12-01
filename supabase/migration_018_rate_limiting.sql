-- ============================================================================
-- CSPU Finals — Migration 018: Classroom-Safe Server-Side Rate Limiting
-- Safe, non-destructive upgrade for existing Supabase projects.
-- Run this script once in Supabase Dashboard / SQL Editor.
--
-- Protects all public (anon-callable) RPC endpoints against:
-- 1. 6-digit Live PIN brute-force / enumeration (30 misses / 5 min per IP)
-- 2. Exam OTP brute-force (25 misses / 5 min per IP)
-- 3. Live Arena lobby bot flooding (120 joins / min per IP + 500 players/game cap)
-- 4. Answer submission spam (15-20 calls / 10 sec per student token, zero cross-student lock contention)
-- 5. Polling / public quiz scraping floods (classroom NAT burst friendly; admins exempt)
--
-- Note on PostgreSQL transaction semantics:
-- Failed PIN/OTP/token attempts record their rate-limit hit and return a
-- structured JSON error payload ({ "ok": false, "error": "..." }) so the
-- bucket increment commits instead of rolling back. Once the threshold is
-- reached, subsequent calls raise 'RATE_LIMITED:<retry_seconds>'.
-- ============================================================================

-- 1. Fast unlogged rate-limit bucket table (zero WAL overhead, zero client access)
CREATE UNLOGGED TABLE IF NOT EXISTS public.rate_limit_buckets (
  scope text NOT NULL,
  bucket_key text NOT NULL,
  hits integer NOT NULL DEFAULT 1,
  window_ends_at timestamptz NOT NULL,
  PRIMARY KEY (scope, bucket_key)
);

CREATE INDEX IF NOT EXISTS idx_rate_limit_buckets_expires
  ON public.rate_limit_buckets (window_ends_at);

ALTER TABLE public.rate_limit_buckets ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.rate_limit_buckets FROM PUBLIC, anon, authenticated;

-- 2. Internal helper: extract client IP from PostgREST request headers safely
CREATE OR REPLACE FUNCTION public.get_client_ip()
RETURNS text
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_headers jsonb;
  v_ip text;
BEGIN
  BEGIN
    v_headers := nullif(current_setting('request.headers', true), '')::jsonb;
  EXCEPTION WHEN OTHERS THEN
    v_headers := NULL;
  END;

  IF v_headers IS NOT NULL THEN
    v_ip := nullif(trim(coalesce(v_headers->>'cf-connecting-ip', '')), '');
    IF v_ip IS NULL THEN
      v_ip := nullif(trim(coalesce(v_headers->>'x-real-ip', '')), '');
    END IF;
    IF v_ip IS NULL THEN
      v_ip := nullif(trim(split_part(coalesce(v_headers->>'x-forwarded-for', ''), ',', 1)), '');
    END IF;
  END IF;

  IF v_ip IS NULL THEN
    v_ip := coalesce(host(inet_client_addr()), 'unknown');
  END IF;

  RETURN left(v_ip, 64);
END;
$$;

-- 3. Internal helper: check if a scope+key bucket is already at/above its limit
CREATE OR REPLACE FUNCTION public.rate_limit_assert_not_blocked(
  p_scope text,
  p_key text,
  p_max_hits integer
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_now timestamptz := now();
  v_hits integer;
  v_ends timestamptz;
  v_retry integer;
BEGIN
  SELECT hits, window_ends_at
  INTO v_hits, v_ends
  FROM public.rate_limit_buckets
  WHERE scope = p_scope AND bucket_key = left(coalesce(p_key, 'unknown'), 96);

  IF FOUND AND v_ends > v_now AND v_hits >= p_max_hits THEN
    v_retry := greatest(1, ceil(extract(epoch FROM (v_ends - v_now)))::integer);
    RAISE EXCEPTION 'RATE_LIMITED:%', v_retry;
  END IF;
END;
$$;

-- 4. Internal helper: record a failure/probe hit without raising (so caller can commit)
CREATE OR REPLACE FUNCTION public.rate_limit_record_hit(
  p_scope text,
  p_key text,
  p_window_sec integer
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_now timestamptz := now();
  v_clean_key text := left(coalesce(p_key, 'unknown'), 96);
  v_new_ends timestamptz := v_now + make_interval(secs => greatest(1, p_window_sec));
BEGIN
  INSERT INTO public.rate_limit_buckets (scope, bucket_key, hits, window_ends_at)
  VALUES (p_scope, v_clean_key, 1, v_new_ends)
  ON CONFLICT (scope, bucket_key) DO UPDATE
    SET hits = CASE
          WHEN public.rate_limit_buckets.window_ends_at <= v_now THEN 1
          ELSE public.rate_limit_buckets.hits + 1
        END,
        window_ends_at = CASE
          WHEN public.rate_limit_buckets.window_ends_at <= v_now THEN v_new_ends
          ELSE public.rate_limit_buckets.window_ends_at
        END;

  IF random() < 0.01 THEN
    DELETE FROM public.rate_limit_buckets
    WHERE window_ends_at < v_now - interval '10 minutes';
  END IF;
END;
$$;

-- 5. Internal helper: atomic consume-and-enforce for normal burst-limited calls
CREATE OR REPLACE FUNCTION public.rate_limit_consume(
  p_scope text,
  p_key text,
  p_max_hits integer,
  p_window_sec integer
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_now timestamptz := now();
  v_clean_key text := left(coalesce(p_key, 'unknown'), 96);
  v_new_ends timestamptz := v_now + make_interval(secs => greatest(1, p_window_sec));
  v_hits integer;
  v_ends timestamptz;
  v_retry integer;
BEGIN
  INSERT INTO public.rate_limit_buckets (scope, bucket_key, hits, window_ends_at)
  VALUES (p_scope, v_clean_key, 1, v_new_ends)
  ON CONFLICT (scope, bucket_key) DO UPDATE
    SET hits = CASE
          WHEN public.rate_limit_buckets.window_ends_at <= v_now THEN 1
          ELSE public.rate_limit_buckets.hits + 1
        END,
        window_ends_at = CASE
          WHEN public.rate_limit_buckets.window_ends_at <= v_now THEN v_new_ends
          ELSE public.rate_limit_buckets.window_ends_at
        END
  RETURNING hits, window_ends_at INTO v_hits, v_ends;

  IF v_hits > p_max_hits THEN
    v_retry := greatest(1, ceil(extract(epoch FROM (v_ends - v_now)))::integer);
    RAISE EXCEPTION 'RATE_LIMITED:%', v_retry;
  END IF;

  IF random() < 0.01 THEN
    DELETE FROM public.rate_limit_buckets
    WHERE window_ends_at < v_now - interval '10 minutes';
  END IF;
END;
$$;

REVOKE ALL ON FUNCTION public.get_client_ip() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.rate_limit_assert_not_blocked(text, text, integer) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.rate_limit_record_hit(text, text, integer) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.rate_limit_consume(text, text, integer, integer) FROM PUBLIC, anon, authenticated;

-- ============================================================================
-- 6. Protected Live Arena RPCs (preserving 100% of migration_014..017 behavior)
-- ============================================================================

-- 6a. live_check_game_settings: stops 6-digit PIN enumeration
CREATE OR REPLACE FUNCTION public.live_check_game_settings(p_pin text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_clean_pin text := regexp_replace(coalesce(p_pin, ''), '[^0-9]', '', 'g');
  v_ip text := public.get_client_ip();
  v_game public.live_games%ROWTYPE;
BEGIN
  IF NOT public.is_admin() THEN
    PERFORM public.rate_limit_assert_not_blocked('pin_fail', v_ip, 30);
    PERFORM public.rate_limit_consume('pin_check', v_ip, 180, 60);
  END IF;

  SELECT * INTO v_game FROM public.live_games WHERE pin = v_clean_pin;
  IF NOT FOUND THEN
    IF NOT public.is_admin() THEN
      PERFORM public.rate_limit_record_hit('pin_fail', v_ip, 300);
    END IF;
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

-- 6b. live_join_player: PIN brute-force guard + classroom burst guard + 500-player cap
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
  v_ip text := public.get_client_ip();
  v_game public.live_games%ROWTYPE;
  v_player public.live_players%ROWTYPE;
  v_player_count integer := 0;
  v_token text;
BEGIN
  PERFORM public.rate_limit_assert_not_blocked('pin_fail', v_ip, 30);

  SELECT * INTO v_game FROM public.live_games WHERE pin = v_clean_pin;
  IF NOT FOUND THEN
    PERFORM public.rate_limit_record_hit('pin_fail', v_ip, 300);
    RETURN jsonb_build_object('ok', false, 'error', 'LIVE_GAME_NOT_FOUND');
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

  -- Classroom-safe burst ceiling for new joins (fits 60-100+ students on shared Wi-Fi)
  PERFORM public.rate_limit_consume('live_join', v_ip, 120, 60);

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

  SELECT count(*) INTO v_player_count FROM public.live_players WHERE game_id = v_game.id;
  IF v_player_count >= 500 THEN
    RAISE EXCEPTION 'LIVE_GAME_FULL';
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

-- 6c. live_submit_answer: per-player-token spam guard (zero lock contention across students)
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
  v_ip text := public.get_client_ip();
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
  PERFORM public.rate_limit_assert_not_blocked('token_fail', v_ip, 40);

  SELECT * INTO v_player FROM public.live_players WHERE player_token = p_player_token;
  IF NOT FOUND THEN
    PERFORM public.rate_limit_record_hit('token_fail', v_ip, 300);
    RETURN jsonb_build_object('ok', false, 'error', 'INVALID_PLAYER_TOKEN');
  END IF;

  PERFORM public.rate_limit_consume('live_ans', v_player.id::text, 15, 10);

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

-- 6d. live_get_view: PIN probe guard + per-token / per-display flood guard (admins exempt)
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
  v_ip text := public.get_client_ip();
  v_is_admin boolean := public.is_admin();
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
  IF NOT v_is_admin THEN
    PERFORM public.rate_limit_assert_not_blocked('pin_fail', v_ip, 30);
    IF p_role = 'player' AND p_player_token IS NOT NULL AND trim(p_player_token) <> '' THEN
      PERFORM public.rate_limit_consume('live_view_player', left(trim(p_player_token), 64), 90, 60);
    ELSE
      PERFORM public.rate_limit_consume('live_view_display', v_ip || ':' || v_clean_pin, 150, 60);
    END IF;
  END IF;

  SELECT * INTO v_game FROM public.live_games WHERE pin = v_clean_pin;
  IF NOT FOUND THEN
    IF NOT v_is_admin THEN
      PERFORM public.rate_limit_record_hit('pin_fail', v_ip, 300);
    END IF;
    RETURN jsonb_build_object('ok', false, 'error', 'LIVE_GAME_NOT_FOUND');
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

-- 6e. live_leave_player: rate limit lobby leave flood
CREATE OR REPLACE FUNCTION public.live_leave_player(
  p_player_token text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_ip text := public.get_client_ip();
  v_token text := trim(coalesce(p_player_token, ''));
  v_player public.live_players%ROWTYPE;
  v_game public.live_games%ROWTYPE;
BEGIN
  PERFORM public.rate_limit_consume('live_leave', v_ip, 30, 60);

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

-- ============================================================================
-- 7. Protected Group Exam (OTP) RPCs (preserving 100% of migration_003..009)
-- ============================================================================

-- 7a. join_session_with_otp: OTP brute-force guard + classroom burst guard
CREATE OR REPLACE FUNCTION public.join_session_with_otp(
  p_code text,
  p_display_name text,
  p_student_identifier text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_ip text := public.get_client_ip();
  v_norm text := public.normalize_otp_code(p_code);
  v_otp public.otp_codes;
  v_session public.quiz_sessions;
  v_group public.groups;
  v_quiz public.quizzes;
  v_final_name text;
  v_final_id text;
  v_token text;
  v_assigned_var text := NULL;
  v_part_order uuid[] := NULL;
  v_participant public.session_participants;
  v_now timestamptz := now();
BEGIN
  PERFORM public.rate_limit_assert_not_blocked('otp_fail', v_ip, 25);

  IF length(v_norm) < 4 THEN
    PERFORM public.rate_limit_record_hit('otp_fail', v_ip, 300);
    RETURN jsonb_build_object('ok', false, 'error', 'INVALID_OTP');
  END IF;

  SELECT * INTO v_otp
  FROM public.otp_codes
  WHERE public.normalize_otp_code(code) = v_norm
  FOR UPDATE;

  IF NOT FOUND THEN
    PERFORM public.rate_limit_record_hit('otp_fail', v_ip, 300);
    RETURN jsonb_build_object('ok', false, 'error', 'INVALID_OTP');
  END IF;

  IF NOT v_otp.is_active THEN
    PERFORM public.rate_limit_record_hit('otp_fail', v_ip, 300);
    RETURN jsonb_build_object('ok', false, 'error', 'OTP_INACTIVE');
  END IF;

  IF v_otp.expires_at IS NOT NULL AND v_otp.expires_at <= v_now THEN
    PERFORM public.rate_limit_record_hit('otp_fail', v_ip, 300);
    RETURN jsonb_build_object('ok', false, 'error', 'OTP_EXPIRED');
  END IF;

  IF v_otp.max_uses IS NOT NULL AND v_otp.used_count >= v_otp.max_uses THEN
    PERFORM public.rate_limit_record_hit('otp_fail', v_ip, 300);
    RETURN jsonb_build_object('ok', false, 'error', 'OTP_EXHAUSTED');
  END IF;

  -- Classroom-safe burst limit for valid OTP joins
  PERFORM public.rate_limit_consume('otp_join', v_ip, 120, 60);

  IF v_otp.session_id IS NOT NULL THEN
    SELECT * INTO v_session FROM public.quiz_sessions WHERE id = v_otp.session_id FOR UPDATE;
  ELSE
    SELECT * INTO v_session
    FROM public.quiz_sessions
    WHERE group_id = v_otp.group_id
      AND status <> 'finished'
      AND (closes_at IS NULL OR closes_at > v_now)
    ORDER BY created_at DESC
    LIMIT 1
    FOR UPDATE;
  END IF;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'NO_ACTIVE_SESSION';
  END IF;

  IF v_session.status = 'finished' OR (v_session.closes_at IS NOT NULL AND v_session.closes_at <= v_now) THEN
    RAISE EXCEPTION 'SESSION_CLOSED';
  END IF;

  v_final_name := trim(coalesce(nullif(trim(p_display_name), ''), v_otp.assigned_student_name, ''));
  v_final_id := nullif(trim(coalesce(nullif(trim(p_student_identifier), ''), v_otp.assigned_student_id, '')), '');

  IF length(v_final_name) < 2 THEN
    RAISE EXCEPTION 'DISPLAY_NAME_REQUIRED';
  END IF;

  SELECT * INTO v_group FROM public.groups WHERE id = v_session.group_id;
  SELECT * INTO v_quiz FROM public.quizzes WHERE id = v_session.quiz_id;

  IF v_session.mode = 'self_paced' AND v_session.status = 'lobby' THEN
    UPDATE public.quiz_sessions
    SET status = 'active', started_at = coalesce(started_at, v_now)
    WHERE id = v_session.id
    RETURNING * INTO v_session;
  END IF;

  IF v_session.mode = 'self_paced' AND v_session.assign_variant_per_participant THEN
    v_assigned_var := public.pick_balanced_variant(v_session.id, v_session.quiz_id, v_session.selected_variants);
    IF v_assigned_var IS NOT NULL THEN
      v_part_order := public.build_question_order(
        v_session.quiz_id,
        coalesce(v_session.question_count, array_length(v_session.question_order, 1)),
        v_session.question_selection_mode,
        ARRAY[v_assigned_var],
        v_session.question_range_start,
        v_session.question_range_end
      );
    END IF;
  ELSIF v_session.mode = 'self_paced' AND v_session.randomize_per_participant THEN
    v_part_order := public.build_question_order(
      v_session.quiz_id,
      coalesce(v_session.question_count, array_length(v_session.question_order, 1)),
      v_session.question_selection_mode,
      v_session.selected_variants,
      v_session.question_range_start,
      v_session.question_range_end
    );
  END IF;

  UPDATE public.otp_codes
  SET used_count = used_count + 1,
      is_active = CASE
        WHEN otp_type = 'single_use' THEN false
        WHEN max_uses IS NOT NULL AND used_count + 1 >= max_uses THEN false
        ELSE is_active
      END
  WHERE id = v_otp.id;

  v_token := replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', '');

  INSERT INTO public.session_participants (
    session_id,
    group_id,
    otp_code_id,
    display_name,
    student_identifier,
    access_token,
    is_ready,
    assigned_variant,
    question_order,
    self_paced_question_index,
    self_paced_question_started_at
  ) VALUES (
    v_session.id,
    v_session.group_id,
    v_otp.id,
    v_final_name,
    v_final_id,
    v_token,
    false,
    v_assigned_var,
    v_part_order,
    0,
    CASE WHEN v_session.mode = 'self_paced' THEN v_now ELSE NULL END
  )
  RETURNING * INTO v_participant;

  PERFORM public.bump_session_pulse(v_session.id, 'participant_joined');

  RETURN jsonb_build_object(
    'participant_id', v_participant.id,
    'access_token', v_participant.access_token,
    'session_id', v_session.id,
    'group_id', v_group.id,
    'group_name', v_group.name,
    'session_title', v_session.title,
    'mode', v_session.mode,
    'display_name', v_participant.display_name,
    'student_identifier', v_participant.student_identifier,
    'assigned_variant', v_participant.assigned_variant
  );
END;
$$;

-- 7b. get_student_session_state: token probe guard + per-token poll guard
CREATE OR REPLACE FUNCTION public.get_student_session_state(p_access_token text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_ip text := public.get_client_ip();
  v_p public.session_participants;
  v_session public.quiz_sessions;
  v_group public.groups;
  v_quiz public.quizzes;
  v_q public.questions;
  v_my_answer public.answers;
  v_active_order uuid[];
  v_total_q integer;
  v_q_idx integer;
  v_q_id uuid;
  v_q_limit integer;
  v_allow_multi boolean;
  v_q_started_at timestamptz;
  v_q_ends_at timestamptz;
  v_is_revealed boolean := false;
  v_show_explanation boolean := false;
  v_now timestamptz := now();
  v_participants jsonb;
  v_vote_summary jsonb := NULL;
  v_answered_count integer := 0;
  v_total_participants integer := 0;
  v_question_payload jsonb := NULL;
  v_self_paced_done boolean := false;
BEGIN
  PERFORM public.rate_limit_assert_not_blocked('token_fail', v_ip, 40);

  SELECT * INTO v_p FROM public.session_participants WHERE access_token = p_access_token FOR UPDATE;
  IF NOT FOUND THEN
    PERFORM public.rate_limit_record_hit('token_fail', v_ip, 300);
    RETURN jsonb_build_object('ok', false, 'error', 'INVALID_TOKEN');
  END IF;

  PERFORM public.rate_limit_consume('exam_state', v_p.id::text, 90, 60);

  UPDATE public.session_participants SET last_seen_at = v_now WHERE id = v_p.id;

  v_session := public.advance_sync_state_locked(v_p.session_id);
  SELECT * INTO v_group FROM public.groups WHERE id = v_session.group_id;
  SELECT * INTO v_quiz FROM public.quizzes WHERE id = v_session.quiz_id;

  v_active_order := CASE
    WHEN v_session.mode = 'self_paced' AND v_p.question_order IS NOT NULL
      THEN v_p.question_order
    ELSE v_session.question_order
  END;
  v_total_q := coalesce(array_length(v_active_order, 1), 0);

  SELECT count(*) INTO v_total_participants
  FROM public.session_participants
  WHERE session_id = v_session.id;

  SELECT coalesce(jsonb_agg(
    jsonb_build_object(
      'id', sp.id,
      'display_name', sp.display_name,
      'student_identifier', sp.student_identifier,
      'is_ready', sp.is_ready,
      'is_me', (sp.id = v_p.id),
      'finished', (sp.self_paced_finished_at IS NOT NULL),
      'assigned_variant', sp.assigned_variant
    ) ORDER BY sp.joined_at ASC
  ), '[]'::jsonb)
  INTO v_participants
  FROM public.session_participants sp
  WHERE sp.session_id = v_session.id;

  IF v_session.mode = 'sync' THEN
    IF v_session.status IN ('active', 'revealing', 'paused') AND v_total_q > 0 THEN
      v_q_idx := v_session.current_question_index;
      v_q_id := v_active_order[v_q_idx + 1];
      v_q_started_at := v_session.question_started_at;
      v_q_ends_at := v_session.question_ends_at;
    END IF;
  ELSE
    IF v_session.status = 'finished' OR v_p.self_paced_finished_at IS NOT NULL OR v_p.self_paced_question_index >= v_total_q THEN
      v_self_paced_done := true;
    ELSE
      v_q_idx := v_p.self_paced_question_index;
      v_q_id := v_active_order[v_q_idx + 1];
      IF v_p.self_paced_question_started_at IS NULL THEN
        UPDATE public.session_participants
        SET self_paced_question_started_at = v_now
        WHERE id = v_p.id
        RETURNING * INTO v_p;
      END IF;
      SELECT * INTO v_q FROM public.questions WHERE id = v_q_id;
      v_q_limit := coalesce(v_q.time_limit_sec, v_quiz.default_time_limit_sec);
      v_q_started_at := v_p.self_paced_question_started_at;
      v_q_ends_at := v_q_started_at + make_interval(secs => v_q_limit);

      IF v_p.self_paced_revealed_at IS NULL AND v_now >= v_q_ends_at THEN
        UPDATE public.session_participants
        SET self_paced_revealed_at = v_now
        WHERE id = v_p.id
        RETURNING * INTO v_p;
      END IF;
    END IF;
  END IF;

  IF v_q_id IS NOT NULL THEN
    IF v_q.id IS NULL THEN
      SELECT * INTO v_q FROM public.questions WHERE id = v_q_id;
    END IF;

    v_q_limit := coalesce(v_q.time_limit_sec, v_quiz.default_time_limit_sec);
    v_allow_multi := coalesce(v_q.allow_multiple_override, v_quiz.allow_multiple_answers);

    SELECT * INTO v_my_answer
    FROM public.answers
    WHERE session_id = v_session.id
      AND question_id = v_q.id
      AND participant_id = v_p.id;

    SELECT count(*) INTO v_answered_count
    FROM public.answers
    WHERE session_id = v_session.id
      AND question_id = v_q.id;

    IF v_session.mode = 'sync' THEN
      IF v_session.status = 'revealing' THEN
        v_is_revealed := true;
      ELSIF v_session.status = 'active' AND v_my_answer.id IS NOT NULL AND NOT v_quiz.allow_revoting THEN
        v_is_revealed := true;
      END IF;
    ELSE
      IF v_p.self_paced_revealed_at IS NOT NULL THEN
        v_is_revealed := true;
      ELSIF v_my_answer.id IS NOT NULL AND NOT v_quiz.allow_revoting THEN
        v_is_revealed := true;
      END IF;
    END IF;

    IF v_is_revealed AND (nullif(trim(coalesce(v_q.explanation, '')), '') IS NOT NULL OR v_q.explanation_attachment_url IS NOT NULL) THEN
      IF v_quiz.show_explanation_mode = 'always' THEN
        v_show_explanation := true;
      ELSIF v_quiz.show_explanation_mode = 'on_wrong' THEN
        IF v_my_answer.id IS NULL OR NOT v_my_answer.is_correct THEN
          v_show_explanation := true;
        END IF;
      ELSIF v_quiz.show_explanation_mode = 'after_close' THEN
        IF (v_session.mode = 'sync' AND v_session.status = 'revealing')
           OR (v_session.mode = 'self_paced' AND v_p.self_paced_revealed_at IS NOT NULL) THEN
          v_show_explanation := true;
        END IF;
      END IF;
    END IF;

    IF v_is_revealed THEN
      SELECT coalesce(jsonb_agg(
        jsonb_build_object(
          'option_id', opt->>'id',
          'count', (
            SELECT count(*)
            FROM public.answers a
            WHERE a.session_id = v_session.id
              AND a.question_id = v_q.id
              AND (opt->>'id') = ANY(a.selected_option_ids)
          ),
          'voters', CASE
            WHEN v_quiz.show_who_voted THEN (
              SELECT coalesce(jsonb_agg(sp.display_name ORDER BY a.answered_at ASC), '[]'::jsonb)
              FROM public.answers a
              JOIN public.session_participants sp ON sp.id = a.participant_id
              WHERE a.session_id = v_session.id
                AND a.question_id = v_q.id
                AND (opt->>'id') = ANY(a.selected_option_ids)
            )
            ELSE '[]'::jsonb
          END
        )
      ), '[]'::jsonb)
      INTO v_vote_summary
      FROM jsonb_array_elements(v_q.options) AS opt;
    END IF;

    v_question_payload := jsonb_build_object(
      'id', v_q.id,
      'index', v_q_idx,
      'bank_number', v_q.position + 1,
      'variant', v_q.variant,
      'total', v_total_q,
      'prompt', v_q.prompt,
      'image_url', v_q.image_url,
      'options', v_q.options,
      'allow_multiple', v_allow_multi,
      'time_limit_sec', v_q_limit,
      'points', v_q.points,
      'started_at', v_q_started_at,
      'ends_at', v_q_ends_at,
      'is_revealed', v_is_revealed,
      'answered_count', v_answered_count,
      'my_answer', CASE
        WHEN v_my_answer.id IS NOT NULL THEN jsonb_build_object(
          'selected_option_ids', v_my_answer.selected_option_ids,
          'is_correct', CASE WHEN v_is_revealed THEN v_my_answer.is_correct ELSE NULL END,
          'points_earned', CASE WHEN v_is_revealed THEN v_my_answer.points_earned ELSE NULL END,
          'response_time_ms', v_my_answer.response_time_ms,
          'revision_count', v_my_answer.revision_count
        )
        ELSE NULL
      END,
      'correct_option_ids', CASE WHEN v_is_revealed THEN to_jsonb(v_q.correct_option_ids) ELSE NULL END,
      'explanation', CASE WHEN v_show_explanation THEN v_q.explanation ELSE NULL END,
      'explanation_attachment_url', CASE WHEN v_show_explanation THEN v_q.explanation_attachment_url ELSE NULL END,
      'explanation_attachment_name', CASE WHEN v_show_explanation THEN v_q.explanation_attachment_name ELSE NULL END,
      'vote_summary', v_vote_summary
    );
  END IF;

  RETURN jsonb_build_object(
    'server_now', v_now,
    'session', jsonb_build_object(
      'id', v_session.id,
      'title', v_session.title,
      'group_id', v_group.id,
      'group_name', v_group.name,
      'group_code', v_group.code,
      'quiz_title', v_quiz.title,
      'quiz_subject', v_quiz.subject,
      'mode', v_session.mode,
      'status', v_session.status,
      'total_questions', v_total_q,
      'question_selection_mode', v_session.question_selection_mode,
      'randomize_per_participant', v_session.randomize_per_participant,
      'selected_variants', v_session.selected_variants,
      'assign_variant_per_participant', v_session.assign_variant_per_participant,
      'current_question_index', v_session.current_question_index,
      'reveal_ends_at', v_session.reveal_ends_at,
      'paused_remaining_ms', v_session.paused_remaining_ms,
      'closes_at', v_session.closes_at,
      'allow_student_start', v_session.allow_student_start,
      'min_ready_to_start', v_session.min_ready_to_start,
      'settings', jsonb_build_object(
        'show_who_voted', v_quiz.show_who_voted,
        'allow_multiple_answers', v_quiz.allow_multiple_answers,
        'allow_revoting', v_quiz.allow_revoting,
        'shuffle_options', v_quiz.shuffle_options,
        'default_time_limit_sec', v_quiz.default_time_limit_sec,
        'reveal_delay_sec', v_quiz.reveal_delay_sec,
        'show_explanation_mode', v_quiz.show_explanation_mode
      )
    ),
    'participant', jsonb_build_object(
      'id', v_p.id,
      'display_name', v_p.display_name,
      'student_identifier', v_p.student_identifier,
      'assigned_variant', v_p.assigned_variant,
      'is_ready', v_p.is_ready,
      'self_paced_done', v_self_paced_done,
      'self_paced_revealed', (v_p.self_paced_revealed_at IS NOT NULL)
    ),
    'participants', v_participants,
    'participant_count', v_total_participants,
    'current_question', v_question_payload
  );
END;
$$;

-- 7c. submit_answer: token probe guard + per-participant submission spam guard
CREATE OR REPLACE FUNCTION public.submit_answer(
  p_access_token text,
  p_question_id uuid,
  p_selected_option_ids text[]
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_ip text := public.get_client_ip();
  v_p public.session_participants;
  v_session public.quiz_sessions;
  v_quiz public.quizzes;
  v_q public.questions;
  v_existing public.answers;
  v_active_order uuid[];
  v_now timestamptz := now();
  v_allow_multi boolean;
  v_q_limit integer;
  v_q_started_at timestamptz;
  v_q_ends_at timestamptz;
  v_clean_selected text[];
  v_clean_correct text[];
  v_is_correct boolean;
  v_elapsed_ms integer;
  v_answered_count integer;
  v_total_participants integer;
BEGIN
  PERFORM public.rate_limit_assert_not_blocked('token_fail', v_ip, 40);

  SELECT * INTO v_p FROM public.session_participants WHERE access_token = p_access_token FOR UPDATE;
  IF NOT FOUND THEN
    PERFORM public.rate_limit_record_hit('token_fail', v_ip, 300);
    RETURN jsonb_build_object('ok', false, 'error', 'INVALID_TOKEN');
  END IF;

  PERFORM public.rate_limit_consume('exam_ans', v_p.id::text, 20, 10);

  v_session := public.advance_sync_state_locked(v_p.session_id);
  SELECT * INTO v_quiz FROM public.quizzes WHERE id = v_session.quiz_id;
  SELECT * INTO v_q FROM public.questions WHERE id = p_question_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'QUESTION_NOT_FOUND';
  END IF;

  v_active_order := CASE
    WHEN v_session.mode = 'self_paced' AND v_p.question_order IS NOT NULL
      THEN v_p.question_order
    ELSE v_session.question_order
  END;

  IF v_session.mode = 'sync' THEN
    IF v_session.status <> 'active' THEN
      RAISE EXCEPTION 'QUESTION_CLOSED';
    END IF;
    IF v_active_order[v_session.current_question_index + 1] <> p_question_id THEN
      RAISE EXCEPTION 'WRONG_QUESTION';
    END IF;
    v_q_started_at := v_session.question_started_at;
    v_q_ends_at := v_session.question_ends_at;
  ELSE
    IF v_session.status = 'finished' OR v_p.self_paced_finished_at IS NOT NULL THEN
      RAISE EXCEPTION 'SESSION_CLOSED';
    END IF;
    IF v_active_order[v_p.self_paced_question_index + 1] <> p_question_id THEN
      RAISE EXCEPTION 'WRONG_QUESTION';
    END IF;
    IF v_p.self_paced_revealed_at IS NOT NULL THEN
      RAISE EXCEPTION 'QUESTION_CLOSED';
    END IF;
    v_q_limit := coalesce(v_q.time_limit_sec, v_quiz.default_time_limit_sec);
    v_q_started_at := coalesce(v_p.self_paced_question_started_at, v_now);
    v_q_ends_at := v_q_started_at + make_interval(secs => v_q_limit);
  END IF;

  IF v_q_ends_at IS NOT NULL AND v_now > (v_q_ends_at + interval '1500 milliseconds') THEN
    RAISE EXCEPTION 'TIME_EXPIRED';
  END IF;

  v_allow_multi := coalesce(v_q.allow_multiple_override, v_quiz.allow_multiple_answers);

  SELECT coalesce(array_agg(x ORDER BY x), '{}'::text[])
  INTO v_clean_selected
  FROM (SELECT DISTINCT unnest(coalesce(p_selected_option_ids, '{}'::text[])) AS x) s
  WHERE x IS NOT NULL AND x <> '';

  IF array_length(v_clean_selected, 1) IS NULL THEN
    RAISE EXCEPTION 'NO_OPTION_SELECTED';
  END IF;

  IF NOT v_allow_multi AND array_length(v_clean_selected, 1) > 1 THEN
    RAISE EXCEPTION 'MULTIPLE_NOT_ALLOWED';
  END IF;

  SELECT * INTO v_existing
  FROM public.answers
  WHERE session_id = v_session.id
    AND question_id = v_q.id
    AND participant_id = v_p.id;

  IF FOUND AND NOT v_quiz.allow_revoting THEN
    RAISE EXCEPTION 'REVOTING_NOT_ALLOWED';
  END IF;

  SELECT coalesce(array_agg(y ORDER BY y), '{}'::text[])
  INTO v_clean_correct
  FROM (SELECT DISTINCT unnest(v_q.correct_option_ids) AS y) c;

  IF v_allow_multi THEN
    v_is_correct := (v_clean_selected = v_clean_correct);
  ELSE
    v_is_correct := (array_length(v_clean_selected, 1) = 1 AND v_clean_selected[1] = ANY(v_clean_correct));
  END IF;

  v_q_limit := coalesce(v_q.time_limit_sec, v_quiz.default_time_limit_sec);
  v_elapsed_ms := greatest(
    0,
    least(
      v_q_limit * 1000,
      floor(extract(epoch FROM (v_now - coalesce(v_q_started_at, v_now))) * 1000)::integer
    )
  );

  INSERT INTO public.answers (
    session_id,
    question_id,
    participant_id,
    selected_option_ids,
    is_correct,
    points_earned,
    response_time_ms,
    revision_count,
    answered_at
  ) VALUES (
    v_session.id,
    v_q.id,
    v_p.id,
    v_clean_selected,
    v_is_correct,
    CASE WHEN v_is_correct THEN v_q.points ELSE 0 END,
    v_elapsed_ms,
    1,
    v_now
  )
  ON CONFLICT (session_id, question_id, participant_id) DO UPDATE
    SET selected_option_ids = EXCLUDED.selected_option_ids,
        is_correct = EXCLUDED.is_correct,
        points_earned = EXCLUDED.points_earned,
        response_time_ms = EXCLUDED.response_time_ms,
        revision_count = public.answers.revision_count + 1,
        answered_at = v_now;

  IF v_session.mode = 'self_paced' AND NOT v_quiz.allow_revoting THEN
    UPDATE public.session_participants
    SET self_paced_revealed_at = v_now, last_seen_at = v_now
    WHERE id = v_p.id;
  END IF;

  IF v_session.mode = 'sync' AND v_quiz.auto_advance_when_all_voted AND NOT v_quiz.allow_revoting THEN
    SELECT count(*) INTO v_total_participants
    FROM public.session_participants
    WHERE session_id = v_session.id;

    SELECT count(*) INTO v_answered_count
    FROM public.answers
    WHERE session_id = v_session.id
      AND question_id = v_q.id;

    IF v_total_participants > 0 AND v_answered_count >= v_total_participants THEN
      UPDATE public.quiz_sessions
      SET status = 'revealing',
          reveal_ends_at = v_now + make_interval(secs => v_quiz.reveal_delay_sec)
      WHERE id = v_session.id AND status = 'active';
    END IF;
  END IF;

  PERFORM public.bump_session_pulse(v_session.id, 'answer_submitted');

  RETURN jsonb_build_object(
    'ok', true,
    'response_time_ms', v_elapsed_ms,
    'revealed', (NOT v_quiz.allow_revoting)
  );
END;
$$;

-- ============================================================================
-- 8. Protected Open Practice RPCs (classroom NAT burst friendly; admins exempt)
-- ============================================================================

CREATE OR REPLACE FUNCTION public.list_public_quizzes()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_result jsonb;
BEGIN
  IF NOT public.is_admin() THEN
    PERFORM public.rate_limit_consume('pub_list', public.get_client_ip(), 180, 60);
  END IF;

  SELECT coalesce(jsonb_agg(item ORDER BY updated_at DESC), '[]'::jsonb)
  INTO v_result
  FROM (
    SELECT
      qz.updated_at,
      jsonb_build_object(
        'id', qz.id,
        'title', qz.title,
        'description', qz.description,
        'subject', qz.subject,
        'is_public', qz.is_public,
        'allow_multiple_answers', qz.allow_multiple_answers,
        'shuffle_options', qz.shuffle_options,
        'default_time_limit_sec', qz.default_time_limit_sec,
        'show_explanation_mode', qz.show_explanation_mode,
        'question_count', (
          SELECT count(*) FROM public.questions qq WHERE qq.quiz_id = qz.id
        ),
        'variant_counts', coalesce(
          (
            SELECT jsonb_object_agg(v_name, v_cnt)
            FROM (
              SELECT
                trim(qq.variant) AS v_name,
                count(*) AS v_cnt
              FROM public.questions qq
              WHERE qq.quiz_id = qz.id
                AND qq.variant IS NOT NULL
                AND trim(qq.variant) <> ''
              GROUP BY trim(qq.variant)
              ORDER BY min(qq.position) ASC
            ) vc
          ),
          '{}'::jsonb
        ),
        'updated_at', qz.updated_at
      ) AS item
    FROM public.quizzes qz
    WHERE qz.is_public = true
      AND EXISTS (SELECT 1 FROM public.questions qq WHERE qq.quiz_id = qz.id)
  ) sub;

  RETURN v_result;
END;
$$;

CREATE OR REPLACE FUNCTION public.get_public_quiz_practice(p_quiz_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_quiz public.quizzes%ROWTYPE;
  v_questions jsonb;
BEGIN
  IF NOT public.is_admin() THEN
    PERFORM public.rate_limit_consume('pub_quiz', public.get_client_ip(), 120, 60);
  END IF;

  SELECT * INTO v_quiz
  FROM public.quizzes
  WHERE id = p_quiz_id AND is_public = true;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'QUIZ_NOT_PUBLIC';
  END IF;

  SELECT coalesce(
    jsonb_agg(
      jsonb_build_object(
        'id', q.id,
        'quiz_id', q.quiz_id,
        'position', q.position,
        'variant', q.variant,
        'prompt', q.prompt,
        'image_url', q.image_url,
        'options', q.options,
        'correct_option_ids', q.correct_option_ids,
        'allow_multiple_override', q.allow_multiple_override,
        'time_limit_sec', q.time_limit_sec,
        'explanation', q.explanation,
        'explanation_attachment_url', q.explanation_attachment_url,
        'explanation_attachment_name', q.explanation_attachment_name,
        'points', q.points
      )
      ORDER BY q.position ASC, q.created_at ASC
    ),
    '[]'::jsonb
  )
  INTO v_questions
  FROM public.questions q
  WHERE q.quiz_id = v_quiz.id;

  RETURN jsonb_build_object(
    'quiz', jsonb_build_object(
      'id', v_quiz.id,
      'title', v_quiz.title,
      'description', v_quiz.description,
      'subject', v_quiz.subject,
      'is_public', v_quiz.is_public,
      'show_who_voted', v_quiz.show_who_voted,
      'allow_multiple_answers', v_quiz.allow_multiple_answers,
      'allow_revoting', v_quiz.allow_revoting,
      'shuffle_options', v_quiz.shuffle_options,
      'shuffle_questions', v_quiz.shuffle_questions,
      'default_time_limit_sec', v_quiz.default_time_limit_sec,
      'reveal_delay_sec', v_quiz.reveal_delay_sec,
      'show_explanation_mode', v_quiz.show_explanation_mode,
      'auto_advance_when_all_voted', v_quiz.auto_advance_when_all_voted,
      'created_at', v_quiz.created_at,
      'updated_at', v_quiz.updated_at
    ),
    'questions', v_questions
  );
END;
$$;

-- 9. Re-confirm execute grants on all protected public RPCs
GRANT EXECUTE ON FUNCTION public.live_check_game_settings(text) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.live_join_player(text, text, integer, text, text) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.live_submit_answer(text, text) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.live_get_view(text, text, text) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.live_leave_player(text) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.join_session_with_otp(text, text, text) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_student_session_state(text) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.submit_answer(text, uuid, text[]) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.list_public_quizzes() TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_public_quiz_practice(uuid) TO anon, authenticated;
