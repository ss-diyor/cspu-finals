-- ============================================================================
-- CSPU Finals — Migration 009: Question Range (From-To) Across All 3 Modes
-- Safe, non-destructive upgrade for existing Supabase projects.
-- Allows restricting all 3 question selection modes (random_all, range_ordered,
-- range_shuffled) to a studied question range (e.g., 1..90 out of 200) in both
-- OTP Group Sessions and Live Kahoot Arena games.
-- Run this script once in Supabase Dashboard / SQL Editor.
-- ============================================================================

-- 1. Add nullable question_range_start / question_range_end columns
ALTER TABLE public.quiz_sessions
  ADD COLUMN IF NOT EXISTS question_range_start integer CHECK (question_range_start IS NULL OR question_range_start >= 1),
  ADD COLUMN IF NOT EXISTS question_range_end integer CHECK (question_range_end IS NULL OR question_range_end >= 1);

ALTER TABLE public.live_games
  ADD COLUMN IF NOT EXISTS question_range_start integer CHECK (question_range_start IS NULL OR question_range_start >= 1),
  ADD COLUMN IF NOT EXISTS question_range_end integer CHECK (question_range_end IS NULL OR question_range_end >= 1);

-- 2. Drop old 4-arg build_question_order before replacing with 6-arg version
DROP FUNCTION IF EXISTS public.build_question_order(uuid, integer, text, text[]);

CREATE OR REPLACE FUNCTION public.build_question_order(
  p_quiz_id uuid,
  p_count integer,
  p_selection_mode text,
  p_variants text[] DEFAULT NULL,
  p_range_start integer DEFAULT NULL,
  p_range_end integer DEFAULT NULL
)
RETURNS uuid[]
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_mode text := coalesce(nullif(trim(p_selection_mode), ''), 'range_ordered');
  v_has_filter boolean := (p_variants IS NOT NULL AND coalesce(array_length(p_variants, 1), 0) > 0);
  v_full_total integer;
  v_start integer;
  v_end integer;
  v_pool_total integer;
  v_limit integer;
  v_order uuid[];
BEGIN
  SELECT count(*) INTO v_full_total
  FROM public.questions
  WHERE quiz_id = p_quiz_id
    AND (NOT v_has_filter OR variant = ANY(p_variants));

  IF v_full_total = 0 THEN
    RETURN '{}'::uuid[];
  END IF;

  v_start := greatest(1, least(v_full_total, coalesce(p_range_start, 1)));
  v_end := greatest(v_start, least(v_full_total, coalesce(p_range_end, v_full_total)));
  v_pool_total := v_end - v_start + 1;

  v_limit := CASE
    WHEN p_count IS NULL OR p_count <= 0 THEN v_pool_total
    ELSE least(v_pool_total, greatest(1, p_count))
  END;

  IF v_mode = 'random_all' THEN
    SELECT array_agg(id) INTO v_order
    FROM (
      SELECT id
      FROM (
        SELECT id, row_number() OVER (ORDER BY position ASC, created_at ASC) AS rn
        FROM public.questions
        WHERE quiz_id = p_quiz_id
          AND (NOT v_has_filter OR variant = ANY(p_variants))
      ) ranked
      WHERE rn BETWEEN v_start AND v_end
      ORDER BY random()
      LIMIT v_limit
    ) sub;
  ELSIF v_mode = 'range_shuffled' THEN
    SELECT array_agg(id ORDER BY random()) INTO v_order
    FROM (
      SELECT id
      FROM (
        SELECT id, row_number() OVER (ORDER BY position ASC, created_at ASC) AS rn
        FROM public.questions
        WHERE quiz_id = p_quiz_id
          AND (NOT v_has_filter OR variant = ANY(p_variants))
      ) ranked
      WHERE rn BETWEEN v_start AND v_end
      ORDER BY rn ASC
      LIMIT v_limit
    ) sub;
  ELSE
    SELECT array_agg(id ORDER BY rn ASC) INTO v_order
    FROM (
      SELECT id, rn
      FROM (
        SELECT id, row_number() OVER (ORDER BY position ASC, created_at ASC) AS rn
        FROM public.questions
        WHERE quiz_id = p_quiz_id
          AND (NOT v_has_filter OR variant = ANY(p_variants))
      ) ranked
      WHERE rn BETWEEN v_start AND v_end
      ORDER BY rn ASC
      LIMIT v_limit
    ) sub;
  END IF;

  RETURN coalesce(v_order, '{}'::uuid[]);
END;
$$;

-- 3. Drop previous 12-arg admin_create_session before replacing with 14-arg version
DROP FUNCTION IF EXISTS public.admin_create_session(uuid, uuid, text, text, timestamptz, boolean, integer, integer, text, boolean, text[], boolean);

CREATE OR REPLACE FUNCTION public.admin_create_session(
  p_group_id uuid,
  p_quiz_id uuid,
  p_title text,
  p_mode text,
  p_closes_at timestamptz DEFAULT NULL,
  p_allow_student_start boolean DEFAULT false,
  p_min_ready_to_start integer DEFAULT 2,
  p_question_count integer DEFAULT NULL,
  p_question_selection_mode text DEFAULT 'range_ordered',
  p_randomize_per_participant boolean DEFAULT false,
  p_selected_variants text[] DEFAULT NULL,
  p_assign_variant_per_participant boolean DEFAULT false,
  p_range_start integer DEFAULT NULL,
  p_range_end integer DEFAULT NULL
)
RETURNS public.quiz_sessions
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_quiz public.quizzes;
  v_sel_mode text;
  v_clean_variants text[];
  v_distinct_variants integer := 0;
  v_assign_ticket boolean;
  v_per_part boolean;
  v_r_start integer := CASE WHEN p_range_start IS NOT NULL AND p_range_start >= 1 THEN p_range_start ELSE NULL END;
  v_r_end integer := CASE WHEN p_range_end IS NOT NULL AND p_range_end >= 1 THEN p_range_end ELSE NULL END;
  v_order uuid[];
  v_count integer;
  v_sample_variant text;
  v_session public.quiz_sessions;
  v_now timestamptz := now();
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'FORBIDDEN';
  END IF;

  SELECT * INTO v_quiz FROM public.quizzes WHERE id = p_quiz_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'QUIZ_NOT_FOUND';
  END IF;

  IF v_r_start IS NOT NULL AND v_r_end IS NOT NULL AND v_r_end < v_r_start THEN
    v_r_end := v_r_start;
  END IF;

  SELECT array_agg(v) INTO v_clean_variants
  FROM (
    SELECT DISTINCT trim(x) AS v
    FROM unnest(coalesce(p_selected_variants, '{}'::text[])) AS x
    WHERE trim(coalesce(x, '')) <> ''
  ) s;

  SELECT count(DISTINCT variant) INTO v_distinct_variants
  FROM public.questions
  WHERE quiz_id = p_quiz_id
    AND variant IS NOT NULL
    AND trim(variant) <> ''
    AND (v_clean_variants IS NULL OR variant = ANY(v_clean_variants));

  v_sel_mode := CASE
    WHEN p_question_selection_mode IN ('random_all', 'range_ordered', 'range_shuffled')
      THEN p_question_selection_mode
    WHEN v_quiz.shuffle_questions THEN 'random_all'
    ELSE 'range_ordered'
  END;

  v_assign_ticket := (p_mode = 'self_paced')
    AND coalesce(p_assign_variant_per_participant, false)
    AND (v_distinct_variants >= 2);

  v_per_part := (p_mode = 'self_paced')
    AND coalesce(p_randomize_per_participant, false)
    AND (v_sel_mode <> 'range_ordered');

  IF v_assign_ticket THEN
    SELECT variant INTO v_sample_variant
    FROM public.questions
    WHERE quiz_id = p_quiz_id
      AND variant IS NOT NULL
      AND (v_clean_variants IS NULL OR variant = ANY(v_clean_variants))
    ORDER BY position ASC
    LIMIT 1;
    v_order := public.build_question_order(
      p_quiz_id, p_question_count, v_sel_mode, ARRAY[v_sample_variant], v_r_start, v_r_end
    );
  ELSE
    v_order := public.build_question_order(
      p_quiz_id, p_question_count, v_sel_mode, v_clean_variants, v_r_start, v_r_end
    );
  END IF;

  v_count := coalesce(array_length(v_order, 1), 0);
  IF v_count = 0 THEN
    RAISE EXCEPTION 'QUIZ_HAS_NO_QUESTIONS';
  END IF;

  INSERT INTO public.quiz_sessions (
    group_id,
    quiz_id,
    title,
    mode,
    status,
    question_order,
    question_count,
    question_selection_mode,
    randomize_per_participant,
    selected_variants,
    assign_variant_per_participant,
    question_range_start,
    question_range_end,
    closes_at,
    allow_student_start,
    min_ready_to_start,
    started_at,
    created_by
  ) VALUES (
    p_group_id,
    p_quiz_id,
    trim(p_title),
    p_mode,
    CASE WHEN p_mode = 'self_paced' THEN 'active' ELSE 'lobby' END,
    v_order,
    v_count,
    v_sel_mode,
    v_per_part,
    v_clean_variants,
    v_assign_ticket,
    v_r_start,
    v_r_end,
    p_closes_at,
    p_allow_student_start,
    greatest(1, coalesce(p_min_ready_to_start, 2)),
    CASE WHEN p_mode = 'self_paced' THEN v_now ELSE NULL END,
    auth.uid()
  )
  RETURNING * INTO v_session;

  RETURN v_session;
END;
$$;

-- 4. Update join_session_with_otp so per-participant random & ticket draws respect range_start..range_end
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
  IF length(v_norm) < 4 THEN
    RAISE EXCEPTION 'INVALID_OTP';
  END IF;

  SELECT * INTO v_otp
  FROM public.otp_codes
  WHERE public.normalize_otp_code(code) = v_norm
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'INVALID_OTP';
  END IF;

  IF NOT v_otp.is_active THEN
    RAISE EXCEPTION 'OTP_INACTIVE';
  END IF;

  IF v_otp.expires_at IS NOT NULL AND v_otp.expires_at <= v_now THEN
    RAISE EXCEPTION 'OTP_EXPIRED';
  END IF;

  IF v_otp.max_uses IS NOT NULL AND v_otp.used_count >= v_otp.max_uses THEN
    RAISE EXCEPTION 'OTP_EXHAUSTED';
  END IF;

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

-- 5. Update admin_control_session('restart') to preserve question_range_start / question_range_end
CREATE OR REPLACE FUNCTION public.admin_control_session(
  p_session_id uuid,
  p_action text
)
RETURNS public.quiz_sessions
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_session public.quiz_sessions;
  v_quiz public.quizzes;
  v_q public.questions;
  v_total integer;
  v_next_idx integer;
  v_time_limit integer;
  v_new_order uuid[];
  v_now timestamptz := now();
  v_rem_ms integer;
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'FORBIDDEN';
  END IF;

  IF p_action = 'tick' THEN
    RETURN public.advance_sync_state_locked(p_session_id);
  END IF;

  SELECT * INTO v_session FROM public.quiz_sessions WHERE id = p_session_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'SESSION_NOT_FOUND';
  END IF;

  SELECT * INTO v_quiz FROM public.quizzes WHERE id = v_session.quiz_id;
  v_total := coalesce(array_length(v_session.question_order, 1), 0);

  IF p_action = 'start' THEN
    IF v_total = 0 THEN
      RAISE EXCEPTION 'QUIZ_HAS_NO_QUESTIONS';
    END IF;
    SELECT * INTO v_q FROM public.questions WHERE id = v_session.question_order[1];
    v_time_limit := coalesce(v_q.time_limit_sec, v_quiz.default_time_limit_sec);

    UPDATE public.quiz_sessions
    SET status = 'active',
        current_question_index = 0,
        started_at = coalesce(started_at, v_now),
        finished_at = NULL,
        question_started_at = CASE WHEN mode = 'sync' THEN v_now ELSE NULL END,
        question_ends_at = CASE WHEN mode = 'sync' THEN v_now + make_interval(secs => v_time_limit) ELSE NULL END,
        reveal_ends_at = NULL,
        paused_remaining_ms = NULL,
        paused_from_status = NULL
    WHERE id = v_session.id
    RETURNING * INTO v_session;

  ELSIF p_action = 'reveal' THEN
    UPDATE public.quiz_sessions
    SET status = 'revealing',
        reveal_ends_at = v_now + make_interval(secs => v_quiz.reveal_delay_sec),
        paused_remaining_ms = NULL,
        paused_from_status = NULL
    WHERE id = v_session.id
    RETURNING * INTO v_session;

  ELSIF p_action = 'next' THEN
    v_next_idx := v_session.current_question_index + 1;
    IF v_next_idx >= v_total THEN
      UPDATE public.quiz_sessions
      SET status = 'finished',
          finished_at = v_now,
          question_ends_at = NULL,
          reveal_ends_at = NULL,
          paused_remaining_ms = NULL,
          paused_from_status = NULL
      WHERE id = v_session.id
      RETURNING * INTO v_session;
    ELSE
      SELECT * INTO v_q FROM public.questions WHERE id = v_session.question_order[v_next_idx + 1];
      v_time_limit := coalesce(v_q.time_limit_sec, v_quiz.default_time_limit_sec);
      UPDATE public.quiz_sessions
      SET status = 'active',
          current_question_index = v_next_idx,
          question_started_at = v_now,
          question_ends_at = v_now + make_interval(secs => v_time_limit),
          reveal_ends_at = NULL,
          paused_remaining_ms = NULL,
          paused_from_status = NULL
      WHERE id = v_session.id
      RETURNING * INTO v_session;
    END IF;

  ELSIF p_action = 'pause' THEN
    IF v_session.status = 'active' THEN
      v_rem_ms := greatest(1000, floor(extract(epoch FROM (coalesce(v_session.question_ends_at, v_now) - v_now)) * 1000)::integer);
      UPDATE public.quiz_sessions
      SET status = 'paused',
          paused_from_status = 'active',
          paused_remaining_ms = v_rem_ms,
          question_ends_at = NULL
      WHERE id = v_session.id
      RETURNING * INTO v_session;
    ELSIF v_session.status = 'revealing' THEN
      v_rem_ms := greatest(1000, floor(extract(epoch FROM (coalesce(v_session.reveal_ends_at, v_now) - v_now)) * 1000)::integer);
      UPDATE public.quiz_sessions
      SET status = 'paused',
          paused_from_status = 'revealing',
          paused_remaining_ms = v_rem_ms,
          reveal_ends_at = NULL
      WHERE id = v_session.id
      RETURNING * INTO v_session;
    END IF;

  ELSIF p_action = 'resume' THEN
    IF v_session.status = 'paused' THEN
      v_rem_ms := greatest(1000, coalesce(v_session.paused_remaining_ms, 10000));
      IF coalesce(v_session.paused_from_status, 'active') = 'revealing' THEN
        UPDATE public.quiz_sessions
        SET status = 'revealing',
            reveal_ends_at = v_now + (v_rem_ms || ' milliseconds')::interval,
            paused_remaining_ms = NULL,
            paused_from_status = NULL
        WHERE id = v_session.id
        RETURNING * INTO v_session;
      ELSE
        UPDATE public.quiz_sessions
        SET status = 'active',
            question_ends_at = v_now + (v_rem_ms || ' milliseconds')::interval,
            paused_remaining_ms = NULL,
            paused_from_status = NULL
        WHERE id = v_session.id
        RETURNING * INTO v_session;
      END IF;
    END IF;

  ELSIF p_action = 'finish' THEN
    UPDATE public.quiz_sessions
    SET status = 'finished',
        finished_at = v_now,
        question_ends_at = NULL,
        reveal_ends_at = NULL,
        paused_remaining_ms = NULL,
        paused_from_status = NULL
    WHERE id = v_session.id
    RETURNING * INTO v_session;

  ELSIF p_action = 'restart' THEN
    DELETE FROM public.answers WHERE session_id = v_session.id;

    v_new_order := public.build_question_order(
      v_session.quiz_id,
      coalesce(v_session.question_count, v_total),
      v_session.question_selection_mode,
      v_session.selected_variants,
      v_session.question_range_start,
      v_session.question_range_end
    );

    UPDATE public.session_participants
    SET is_ready = false,
        question_order = CASE
          WHEN v_session.mode = 'self_paced' AND v_session.assign_variant_per_participant AND assigned_variant IS NOT NULL
            THEN public.build_question_order(
              v_session.quiz_id,
              coalesce(v_session.question_count, v_total),
              v_session.question_selection_mode,
              ARRAY[assigned_variant],
              v_session.question_range_start,
              v_session.question_range_end
            )
          WHEN v_session.mode = 'self_paced' AND v_session.randomize_per_participant
            THEN public.build_question_order(
              v_session.quiz_id,
              coalesce(v_session.question_count, v_total),
              v_session.question_selection_mode,
              v_session.selected_variants,
              v_session.question_range_start,
              v_session.question_range_end
            )
          ELSE NULL
        END,
        self_paced_question_index = 0,
        self_paced_question_started_at = CASE WHEN v_session.mode = 'self_paced' THEN v_now ELSE NULL END,
        self_paced_revealed_at = NULL,
        self_paced_finished_at = NULL
    WHERE session_id = v_session.id;

    UPDATE public.quiz_sessions
    SET status = CASE WHEN mode = 'self_paced' THEN 'active' ELSE 'lobby' END,
        question_order = CASE WHEN array_length(v_new_order, 1) > 0 THEN v_new_order ELSE question_order END,
        current_question_index = 0,
        started_at = CASE WHEN mode = 'self_paced' THEN v_now ELSE NULL END,
        finished_at = NULL,
        question_started_at = NULL,
        question_ends_at = NULL,
        reveal_ends_at = NULL,
        paused_remaining_ms = NULL,
        paused_from_status = NULL
    WHERE id = v_session.id
    RETURNING * INTO v_session;
  END IF;

  PERFORM public.bump_session_pulse(v_session.id, 'admin_' || p_action);
  RETURN v_session;
END;
$$;

-- 6. Drop old 9-arg live_create_game before replacing with 11-arg version (adds p_range_start, p_range_end)
DROP FUNCTION IF EXISTS public.live_create_game(uuid, text, integer, text, text[], integer, boolean, integer, integer);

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
  p_range_end integer DEFAULT NULL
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
    question_range_start, question_range_end, created_by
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

-- 7. Grants
GRANT EXECUTE ON FUNCTION public.admin_create_session(uuid, uuid, text, text, timestamptz, boolean, integer, integer, text, boolean, text[], boolean, integer, integer) TO authenticated;
GRANT EXECUTE ON FUNCTION public.join_session_with_otp(text, text, text) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_control_session(uuid, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.live_create_game(uuid, text, integer, text, text[], integer, boolean, integer, integer, integer, integer) TO authenticated;
