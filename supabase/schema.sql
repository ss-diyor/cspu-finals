-- ============================================================================
-- CSPU Finals — Academic Group Examination Platform
-- Complete Supabase Postgres Schema, RLS Policies, Realtime, Storage & RPCs
-- Run this entire script once in Supabase Dashboard -> SQL Editor.
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- ----------------------------------------------------------------------------
-- 1. TABLES
-- ----------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.admin_profiles (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  full_name text NOT NULL DEFAULT 'Administrator',
  role text NOT NULL DEFAULT 'admin' CHECK (role IN ('super_admin', 'admin')),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.groups (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  code text NOT NULL UNIQUE,
  subject text NOT NULL DEFAULT '',
  description text NOT NULL DEFAULT '',
  is_archived boolean NOT NULL DEFAULT false,
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.quizzes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  title text NOT NULL,
  description text NOT NULL DEFAULT '',
  subject text NOT NULL DEFAULT '',
  is_public boolean NOT NULL DEFAULT false,
  show_who_voted boolean NOT NULL DEFAULT true,
  allow_multiple_answers boolean NOT NULL DEFAULT false,
  allow_revoting boolean NOT NULL DEFAULT false,
  shuffle_options boolean NOT NULL DEFAULT true,
  shuffle_questions boolean NOT NULL DEFAULT false,
  default_time_limit_sec integer NOT NULL DEFAULT 30 CHECK (default_time_limit_sec BETWEEN 5 AND 600),
  reveal_delay_sec integer NOT NULL DEFAULT 6 CHECK (reveal_delay_sec BETWEEN 2 AND 120),
  show_explanation_mode text NOT NULL DEFAULT 'always' CHECK (show_explanation_mode IN ('always', 'on_wrong', 'after_close')),
  auto_advance_when_all_voted boolean NOT NULL DEFAULT true,
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.questions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  quiz_id uuid NOT NULL REFERENCES public.quizzes(id) ON DELETE CASCADE,
  position integer NOT NULL DEFAULT 0,
  variant text,
  prompt text NOT NULL,
  image_url text,
  options jsonb NOT NULL,
  correct_option_ids text[] NOT NULL,
  allow_multiple_override boolean,
  time_limit_sec integer CHECK (time_limit_sec IS NULL OR time_limit_sec BETWEEN 5 AND 600),
  explanation text,
  explanation_attachment_url text,
  explanation_attachment_name text,
  points integer NOT NULL DEFAULT 1 CHECK (points >= 1),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_questions_quiz_pos ON public.questions (quiz_id, position);
CREATE INDEX IF NOT EXISTS idx_questions_quiz_variant ON public.questions (quiz_id, variant, position);
CREATE INDEX IF NOT EXISTS idx_quizzes_public ON public.quizzes (is_public, updated_at DESC);

CREATE TABLE IF NOT EXISTS public.quiz_sessions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  group_id uuid NOT NULL REFERENCES public.groups(id) ON DELETE CASCADE,
  quiz_id uuid NOT NULL REFERENCES public.quizzes(id) ON DELETE CASCADE,
  title text NOT NULL,
  mode text NOT NULL CHECK (mode IN ('sync', 'self_paced')),
  status text NOT NULL DEFAULT 'lobby' CHECK (status IN ('lobby', 'active', 'revealing', 'paused', 'finished')),
  question_order uuid[] NOT NULL DEFAULT '{}',
  question_count integer,
  question_selection_mode text NOT NULL DEFAULT 'range_ordered' CHECK (question_selection_mode IN ('random_all', 'range_ordered', 'range_shuffled')),
  randomize_per_participant boolean NOT NULL DEFAULT false,
  selected_variants text[],
  assign_variant_per_participant boolean NOT NULL DEFAULT false,
  current_question_index integer NOT NULL DEFAULT 0,
  question_started_at timestamptz,
  question_ends_at timestamptz,
  reveal_ends_at timestamptz,
  paused_remaining_ms integer,
  paused_from_status text CHECK (paused_from_status IS NULL OR paused_from_status IN ('active', 'revealing')),
  closes_at timestamptz,
  allow_student_start boolean NOT NULL DEFAULT false,
  min_ready_to_start integer NOT NULL DEFAULT 2 CHECK (min_ready_to_start >= 1),
  started_at timestamptz,
  finished_at timestamptz,
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_sessions_group ON public.quiz_sessions (group_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_sessions_quiz ON public.quiz_sessions (quiz_id);

-- Public pulse table containing ZERO private data; powers instant Supabase Realtime sync.
CREATE TABLE IF NOT EXISTS public.session_pulse (
  session_id uuid PRIMARY KEY REFERENCES public.quiz_sessions(id) ON DELETE CASCADE,
  version bigint NOT NULL DEFAULT 1,
  last_event text NOT NULL DEFAULT 'created',
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.otp_codes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  group_id uuid NOT NULL REFERENCES public.groups(id) ON DELETE CASCADE,
  session_id uuid REFERENCES public.quiz_sessions(id) ON DELETE CASCADE,
  code text NOT NULL UNIQUE,
  otp_type text NOT NULL CHECK (otp_type IN ('shared', 'single_use')),
  label text,
  assigned_student_name text,
  assigned_student_id text,
  max_uses integer CHECK (max_uses IS NULL OR max_uses >= 1),
  used_count integer NOT NULL DEFAULT 0 CHECK (used_count >= 0),
  expires_at timestamptz,
  is_active boolean NOT NULL DEFAULT true,
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_otp_group ON public.otp_codes (group_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_otp_session ON public.otp_codes (session_id);

CREATE TABLE IF NOT EXISTS public.session_participants (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id uuid NOT NULL REFERENCES public.quiz_sessions(id) ON DELETE CASCADE,
  group_id uuid NOT NULL REFERENCES public.groups(id) ON DELETE CASCADE,
  otp_code_id uuid REFERENCES public.otp_codes(id) ON DELETE SET NULL,
  display_name text NOT NULL,
  student_identifier text,
  access_token text NOT NULL UNIQUE,
  is_ready boolean NOT NULL DEFAULT false,
  assigned_variant text,
  question_order uuid[],
  self_paced_question_index integer NOT NULL DEFAULT 0,
  self_paced_question_started_at timestamptz,
  self_paced_revealed_at timestamptz,
  self_paced_finished_at timestamptz,
  joined_at timestamptz NOT NULL DEFAULT now(),
  last_seen_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_participants_session ON public.session_participants (session_id, joined_at);

CREATE TABLE IF NOT EXISTS public.answers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id uuid NOT NULL REFERENCES public.quiz_sessions(id) ON DELETE CASCADE,
  question_id uuid NOT NULL REFERENCES public.questions(id) ON DELETE CASCADE,
  participant_id uuid NOT NULL REFERENCES public.session_participants(id) ON DELETE CASCADE,
  selected_option_ids text[] NOT NULL,
  is_correct boolean NOT NULL,
  points_earned integer NOT NULL DEFAULT 0,
  response_time_ms integer NOT NULL DEFAULT 0,
  revision_count integer NOT NULL DEFAULT 1,
  answered_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (session_id, question_id, participant_id)
);

CREATE INDEX IF NOT EXISTS idx_answers_session_q ON public.answers (session_id, question_id);
CREATE INDEX IF NOT EXISTS idx_answers_participant ON public.answers (participant_id);

-- ----------------------------------------------------------------------------
-- 2. HELPER FUNCTIONS & TRIGGERS
-- ----------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.is_admin()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT auth.role() = 'authenticated'
    AND (
      NOT EXISTS (SELECT 1 FROM public.admin_profiles)
      OR EXISTS (SELECT 1 FROM public.admin_profiles WHERE user_id = auth.uid())
    );
$$;

CREATE OR REPLACE FUNCTION public.touch_updated_at()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at := now();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_groups_updated ON public.groups;
CREATE TRIGGER trg_groups_updated BEFORE UPDATE ON public.groups
FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();

DROP TRIGGER IF EXISTS trg_quizzes_updated ON public.quizzes;
CREATE TRIGGER trg_quizzes_updated BEFORE UPDATE ON public.quizzes
FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();

DROP TRIGGER IF EXISTS trg_questions_updated ON public.questions;
CREATE TRIGGER trg_questions_updated BEFORE UPDATE ON public.questions
FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();

CREATE OR REPLACE FUNCTION public.bump_session_pulse(p_session_id uuid, p_event text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  INSERT INTO public.session_pulse (session_id, version, last_event, updated_at)
  VALUES (p_session_id, 1, p_event, now())
  ON CONFLICT (session_id) DO UPDATE
    SET version = public.session_pulse.version + 1,
        last_event = EXCLUDED.last_event,
        updated_at = now();
END;
$$;

CREATE OR REPLACE FUNCTION public.init_session_pulse()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  INSERT INTO public.session_pulse (session_id, version, last_event, updated_at)
  VALUES (NEW.id, 1, 'created', now())
  ON CONFLICT (session_id) DO NOTHING;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_init_session_pulse ON public.quiz_sessions;
CREATE TRIGGER trg_init_session_pulse AFTER INSERT ON public.quiz_sessions
FOR EACH ROW EXECUTE FUNCTION public.init_session_pulse();

CREATE OR REPLACE FUNCTION public.normalize_otp_code(p_raw text)
RETURNS text
LANGUAGE sql
IMMUTABLE
AS $$
  SELECT upper(regexp_replace(coalesce(p_raw, ''), '[^A-Za-z0-9]', '', 'g'));
$$;

CREATE OR REPLACE FUNCTION public.generate_random_otp_code(p_len integer DEFAULT 8)
RETURNS text
LANGUAGE plpgsql
SET search_path = public, extensions
AS $$
DECLARE
  alphabet constant text := '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
  bytes bytea := gen_random_bytes(p_len);
  result text := '';
  i integer;
BEGIN
  FOR i IN 0..(p_len - 1) LOOP
    result := result || substr(alphabet, (get_byte(bytes, i) % length(alphabet)) + 1, 1);
  END LOOP;
  IF p_len = 8 THEN
    RETURN substr(result, 1, 4) || '-' || substr(result, 5, 4);
  END IF;
  RETURN result;
END;
$$;

-- ----------------------------------------------------------------------------
-- 3. INTERNAL SESSION STATE MACHINE (SYNC TIMER & AUTO-ADVANCE)
-- ----------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.advance_sync_state_locked(p_session_id uuid)
RETURNS public.quiz_sessions
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_session public.quiz_sessions;
  v_quiz public.quizzes;
  v_q public.questions;
  v_next_idx integer;
  v_total integer;
  v_time_limit integer;
  v_now timestamptz := now();
  v_changed boolean := false;
BEGIN
  SELECT * INTO v_session FROM public.quiz_sessions WHERE id = p_session_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'SESSION_NOT_FOUND';
  END IF;

  -- Check global session deadline ("Limit Duration")
  IF v_session.status <> 'finished' AND v_session.closes_at IS NOT NULL AND v_now >= v_session.closes_at THEN
    UPDATE public.quiz_sessions
    SET status = 'finished', finished_at = v_now, question_ends_at = NULL, reveal_ends_at = NULL
    WHERE id = v_session.id
    RETURNING * INTO v_session;
    PERFORM public.bump_session_pulse(v_session.id, 'session_closed');
    RETURN v_session;
  END IF;

  IF v_session.mode <> 'sync' OR v_session.status IN ('lobby', 'paused', 'finished') THEN
    RETURN v_session;
  END IF;

  SELECT * INTO v_quiz FROM public.quizzes WHERE id = v_session.quiz_id;
  v_total := coalesce(array_length(v_session.question_order, 1), 0);

  IF v_total = 0 THEN
    UPDATE public.quiz_sessions
    SET status = 'finished', finished_at = v_now
    WHERE id = v_session.id
    RETURNING * INTO v_session;
    PERFORM public.bump_session_pulse(v_session.id, 'finished');
    RETURN v_session;
  END IF;

  -- Transition: active -> revealing when question timer finishes
  IF v_session.status = 'active' AND v_session.question_ends_at IS NOT NULL AND v_now >= v_session.question_ends_at THEN
    UPDATE public.quiz_sessions
    SET status = 'revealing',
        reveal_ends_at = v_now + make_interval(secs => v_quiz.reveal_delay_sec)
    WHERE id = v_session.id
    RETURNING * INTO v_session;
    v_changed := true;
  END IF;

  -- Transition: revealing -> next active question OR finished
  IF v_session.status = 'revealing' AND v_session.reveal_ends_at IS NOT NULL AND v_now >= v_session.reveal_ends_at THEN
    v_next_idx := v_session.current_question_index + 1;
    IF v_next_idx >= v_total THEN
      UPDATE public.quiz_sessions
      SET status = 'finished',
          finished_at = v_now,
          question_ends_at = NULL,
          reveal_ends_at = NULL
      WHERE id = v_session.id
      RETURNING * INTO v_session;
      v_changed := true;
    ELSE
      SELECT * INTO v_q FROM public.questions WHERE id = v_session.question_order[v_next_idx + 1];
      v_time_limit := coalesce(v_q.time_limit_sec, v_quiz.default_time_limit_sec);
      UPDATE public.quiz_sessions
      SET status = 'active',
          current_question_index = v_next_idx,
          question_started_at = v_now,
          question_ends_at = v_now + make_interval(secs => v_time_limit),
          reveal_ends_at = NULL
      WHERE id = v_session.id
      RETURNING * INTO v_session;
      v_changed := true;
    END IF;
  END IF;

  IF v_changed THEN
    PERFORM public.bump_session_pulse(v_session.id, 'state_change');
  END IF;

  RETURN v_session;
END;
$$;

-- ----------------------------------------------------------------------------
-- 4. STUDENT / PUBLIC SECURITY DEFINER RPCs
-- ----------------------------------------------------------------------------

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

  -- Activate self-paced session automatically on first join if still in lobby
  IF v_session.mode = 'self_paced' AND v_session.status = 'lobby' THEN
    UPDATE public.quiz_sessions
    SET status = 'active', started_at = coalesce(started_at, v_now)
    WHERE id = v_session.id
    RETURNING * INTO v_session;
  END IF;

  -- Redeem OTP atomically
  UPDATE public.otp_codes
  SET used_count = used_count + 1,
      is_active = CASE
        WHEN otp_type = 'single_use' THEN false
        WHEN max_uses IS NOT NULL AND used_count + 1 >= max_uses THEN false
        ELSE is_active
      END
  WHERE id = v_otp.id;

  v_token := encode(gen_random_bytes(24), 'hex');

  INSERT INTO public.session_participants (
    session_id,
    group_id,
    otp_code_id,
    display_name,
    student_identifier,
    access_token,
    is_ready,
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
    0,
    CASE WHEN v_session.mode = 'self_paced' THEN v_now ELSE NULL END
  )
  RETURNING * INTO v_participant;

  PERFORM public.bump_session_pulse(v_session.id, 'participant_joined');

  RETURN jsonb_build_object(
    'participant_id', v_participant.id,
    'access_token', v_token,
    'session_id', v_session.id,
    'group_id', v_group.id,
    'group_name', v_group.name,
    'session_title', v_session.title,
    'mode', v_session.mode,
    'display_name', v_participant.display_name,
    'student_identifier', v_participant.student_identifier
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.set_participant_ready(
  p_access_token text,
  p_ready boolean
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_p public.session_participants;
  v_session public.quiz_sessions;
  v_quiz public.quizzes;
  v_q public.questions;
  v_ready_count integer;
  v_time_limit integer;
  v_now timestamptz := now();
BEGIN
  SELECT * INTO v_p FROM public.session_participants WHERE access_token = p_access_token;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'INVALID_TOKEN';
  END IF;

  UPDATE public.session_participants
  SET is_ready = p_ready, last_seen_at = v_now
  WHERE id = v_p.id;

  SELECT * INTO v_session FROM public.quiz_sessions WHERE id = v_p.session_id FOR UPDATE;
  IF v_session.mode = 'sync' AND v_session.status = 'lobby' AND v_session.allow_student_start THEN
    SELECT count(*) INTO v_ready_count
    FROM public.session_participants
    WHERE session_id = v_session.id AND is_ready = true;

    IF v_ready_count >= v_session.min_ready_to_start AND coalesce(array_length(v_session.question_order, 1), 0) > 0 THEN
      SELECT * INTO v_quiz FROM public.quizzes WHERE id = v_session.quiz_id;
      SELECT * INTO v_q FROM public.questions WHERE id = v_session.question_order[1];
      v_time_limit := coalesce(v_q.time_limit_sec, v_quiz.default_time_limit_sec);

      UPDATE public.quiz_sessions
      SET status = 'active',
          current_question_index = 0,
          started_at = coalesce(started_at, v_now),
          question_started_at = v_now,
          question_ends_at = v_now + make_interval(secs => v_time_limit),
          reveal_ends_at = NULL
      WHERE id = v_session.id;
    END IF;
  END IF;

  PERFORM public.bump_session_pulse(v_p.session_id, 'ready_changed');
  RETURN jsonb_build_object('ok', true, 'is_ready', p_ready);
END;
$$;

CREATE OR REPLACE FUNCTION public.get_student_session_state(p_access_token text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_p public.session_participants;
  v_session public.quiz_sessions;
  v_group public.groups;
  v_quiz public.quizzes;
  v_q public.questions;
  v_my_answer public.answers;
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
  SELECT * INTO v_p FROM public.session_participants WHERE access_token = p_access_token FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'INVALID_TOKEN';
  END IF;

  UPDATE public.session_participants SET last_seen_at = v_now WHERE id = v_p.id;

  v_session := public.advance_sync_state_locked(v_p.session_id);
  SELECT * INTO v_group FROM public.groups WHERE id = v_session.group_id;
  SELECT * INTO v_quiz FROM public.quizzes WHERE id = v_session.quiz_id;
  v_total_q := coalesce(array_length(v_session.question_order, 1), 0);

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
      'finished', (sp.self_paced_finished_at IS NOT NULL)
    ) ORDER BY sp.joined_at ASC
  ), '[]'::jsonb)
  INTO v_participants
  FROM public.session_participants sp
  WHERE sp.session_id = v_session.id;

  -- Determine active question depending on mode
  IF v_session.mode = 'sync' THEN
    IF v_session.status IN ('active', 'revealing', 'paused') AND v_total_q > 0 THEN
      v_q_idx := v_session.current_question_index;
      v_q_id := v_session.question_order[v_q_idx + 1];
      v_q_started_at := v_session.question_started_at;
      v_q_ends_at := v_session.question_ends_at;
    END IF;
  ELSE
    -- self_paced mode
    IF v_session.status = 'finished' OR v_p.self_paced_finished_at IS NOT NULL OR v_p.self_paced_question_index >= v_total_q THEN
      v_self_paced_done := true;
    ELSE
      v_q_idx := v_p.self_paced_question_index;
      v_q_id := v_session.question_order[v_q_idx + 1];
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

      -- Auto-reveal self-paced question once personal timer expires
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

    -- Determine whether correct answer can safely be revealed to this student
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

    -- Determine explanation visibility per quiz.show_explanation_mode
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

    -- Build per-option tally & voters when revealed (or when student already voted and revoting is off)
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
  v_p public.session_participants;
  v_session public.quiz_sessions;
  v_quiz public.quizzes;
  v_q public.questions;
  v_existing public.answers;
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
  SELECT * INTO v_p FROM public.session_participants WHERE access_token = p_access_token FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'INVALID_TOKEN';
  END IF;

  v_session := public.advance_sync_state_locked(v_p.session_id);
  SELECT * INTO v_quiz FROM public.quizzes WHERE id = v_session.quiz_id;
  SELECT * INTO v_q FROM public.questions WHERE id = p_question_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'QUESTION_NOT_FOUND';
  END IF;

  -- Validate current question and timing window
  IF v_session.mode = 'sync' THEN
    IF v_session.status <> 'active' THEN
      RAISE EXCEPTION 'QUESTION_CLOSED';
    END IF;
    IF v_session.question_order[v_session.current_question_index + 1] <> p_question_id THEN
      RAISE EXCEPTION 'WRONG_QUESTION';
    END IF;
    v_q_started_at := v_session.question_started_at;
    v_q_ends_at := v_session.question_ends_at;
  ELSE
    IF v_session.status = 'finished' OR v_p.self_paced_finished_at IS NOT NULL THEN
      RAISE EXCEPTION 'SESSION_CLOSED';
    END IF;
    IF v_session.question_order[v_p.self_paced_question_index + 1] <> p_question_id THEN
      RAISE EXCEPTION 'WRONG_QUESTION';
    END IF;
    IF v_p.self_paced_revealed_at IS NOT NULL THEN
      RAISE EXCEPTION 'QUESTION_CLOSED';
    END IF;
    v_q_limit := coalesce(v_q.time_limit_sec, v_quiz.default_time_limit_sec);
    v_q_started_at := coalesce(v_p.self_paced_question_started_at, v_now);
    v_q_ends_at := v_q_started_at + make_interval(secs => v_q_limit);
  END IF;

  -- 1500ms network grace window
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

  v_is_correct := (v_clean_selected = v_clean_correct);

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

  -- In self-paced mode with revoting disabled, immediately reveal the question feedback
  IF v_session.mode = 'self_paced' AND NOT v_quiz.allow_revoting THEN
    UPDATE public.session_participants
    SET self_paced_revealed_at = v_now, last_seen_at = v_now
    WHERE id = v_p.id;
  END IF;

  -- In sync mode, auto-reveal early if all participants have voted and revoting is off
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

CREATE OR REPLACE FUNCTION public.advance_self_paced_question(
  p_access_token text,
  p_action text DEFAULT 'next' -- 'reveal' | 'next'
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_p public.session_participants;
  v_session public.quiz_sessions;
  v_total_q integer;
  v_next_idx integer;
  v_now timestamptz := now();
BEGIN
  SELECT * INTO v_p FROM public.session_participants WHERE access_token = p_access_token FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'INVALID_TOKEN';
  END IF;

  SELECT * INTO v_session FROM public.quiz_sessions WHERE id = v_p.session_id;
  IF v_session.mode <> 'self_paced' THEN
    RAISE EXCEPTION 'NOT_SELF_PACED';
  END IF;

  IF p_action = 'reveal' THEN
    UPDATE public.session_participants
    SET self_paced_revealed_at = coalesce(self_paced_revealed_at, v_now), last_seen_at = v_now
    WHERE id = v_p.id;
    RETURN jsonb_build_object('ok', true, 'action', 'revealed');
  END IF;

  v_total_q := coalesce(array_length(v_session.question_order, 1), 0);
  v_next_idx := v_p.self_paced_question_index + 1;

  IF v_next_idx >= v_total_q THEN
    UPDATE public.session_participants
    SET self_paced_question_index = v_total_q,
        self_paced_revealed_at = NULL,
        self_paced_finished_at = coalesce(self_paced_finished_at, v_now),
        last_seen_at = v_now
    WHERE id = v_p.id;
    PERFORM public.bump_session_pulse(v_session.id, 'participant_finished');
    RETURN jsonb_build_object('ok', true, 'finished', true);
  ELSE
    UPDATE public.session_participants
    SET self_paced_question_index = v_next_idx,
        self_paced_question_started_at = v_now,
        self_paced_revealed_at = NULL,
        last_seen_at = v_now
    WHERE id = v_p.id;
    RETURN jsonb_build_object('ok', true, 'finished', false, 'next_index', v_next_idx);
  END IF;
END;
$$;

CREATE OR REPLACE FUNCTION public.get_session_statistics(
  p_session_id uuid,
  p_access_token text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_is_admin boolean := public.is_admin();
  v_p public.session_participants;
  v_session public.quiz_sessions;
  v_group public.groups;
  v_quiz public.quizzes;
  v_total_q integer;
  v_show_voters boolean;
  v_leaderboard jsonb;
  v_questions jsonb;
  v_summary jsonb;
BEGIN
  SELECT * INTO v_session FROM public.quiz_sessions WHERE id = p_session_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'SESSION_NOT_FOUND';
  END IF;

  IF NOT v_is_admin THEN
    IF p_access_token IS NULL THEN
      RAISE EXCEPTION 'UNAUTHORIZED';
    END IF;
    SELECT * INTO v_p
    FROM public.session_participants
    WHERE access_token = p_access_token AND session_id = p_session_id;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'UNAUTHORIZED';
    END IF;
    IF v_session.mode = 'sync' AND v_session.status <> 'finished' THEN
      RAISE EXCEPTION 'STATISTICS_NOT_READY';
    END IF;
    IF v_session.mode = 'self_paced' AND v_session.status <> 'finished' AND v_p.self_paced_finished_at IS NULL THEN
      RAISE EXCEPTION 'STATISTICS_NOT_READY';
    END IF;
  END IF;

  SELECT * INTO v_group FROM public.groups WHERE id = v_session.group_id;
  SELECT * INTO v_quiz FROM public.quizzes WHERE id = v_session.quiz_id;
  v_total_q := coalesce(array_length(v_session.question_order, 1), 0);
  v_show_voters := v_is_admin OR v_quiz.show_who_voted;

  -- Leaderboard ranked @QuizBot style:
  -- 1. correct_count DESC, 2. total_points DESC, 3. total_time_ms ASC, 4. joined_at ASC
  WITH stats AS (
    SELECT
      sp.id AS participant_id,
      sp.display_name,
      sp.student_identifier,
      sp.joined_at,
      sp.self_paced_finished_at,
      coalesce(count(a.id), 0)::integer AS answered_count,
      coalesce(sum(CASE WHEN a.is_correct THEN 1 ELSE 0 END), 0)::integer AS correct_count,
      coalesce(sum(a.points_earned), 0)::integer AS total_points,
      coalesce(sum(a.response_time_ms), 0)::bigint AS total_time_ms,
      coalesce(round(avg(a.response_time_ms))::integer, 0) AS avg_time_ms
    FROM public.session_participants sp
    LEFT JOIN public.answers a
      ON a.participant_id = sp.id AND a.session_id = v_session.id
    WHERE sp.session_id = v_session.id
    GROUP BY sp.id
  ),
  ranked AS (
    SELECT
      row_number() OVER (
        ORDER BY correct_count DESC, total_points DESC, total_time_ms ASC, joined_at ASC
      )::integer AS rank,
      *
    FROM stats
  )
  SELECT coalesce(jsonb_agg(
    jsonb_build_object(
      'rank', r.rank,
      'participant_id', r.participant_id,
      'display_name', r.display_name,
      'student_identifier', r.student_identifier,
      'answered_count', r.answered_count,
      'correct_count', r.correct_count,
      'incorrect_count', greatest(0, r.answered_count - r.correct_count),
      'unanswered_count', greatest(0, v_total_q - r.answered_count),
      'total_questions', v_total_q,
      'accuracy_pct', CASE WHEN v_total_q > 0 THEN round((r.correct_count::numeric / v_total_q) * 100, 1) ELSE 0 END,
      'total_points', r.total_points,
      'total_time_ms', r.total_time_ms,
      'avg_time_ms', r.avg_time_ms,
      'is_me', (v_p.id IS NOT NULL AND r.participant_id = v_p.id)
    ) ORDER BY r.rank ASC
  ), '[]'::jsonb)
  INTO v_leaderboard
  FROM ranked r;

  -- Per-question statistics preserving session question_order
  WITH ordered_q AS (
    SELECT q.*, ord.idx - 1 AS q_index
    FROM unnest(v_session.question_order) WITH ORDINALITY AS ord(q_id, idx)
    JOIN public.questions q ON q.id = ord.q_id
  ),
  p_total AS (
    SELECT count(*)::integer AS cnt FROM public.session_participants WHERE session_id = v_session.id
  )
  SELECT coalesce(jsonb_agg(
    jsonb_build_object(
      'question_id', oq.id,
      'index', oq.q_index,
      'prompt', oq.prompt,
      'correct_option_ids', oq.correct_option_ids,
      'explanation', oq.explanation,
      'answered_count', (SELECT count(*) FROM public.answers a WHERE a.session_id = v_session.id AND a.question_id = oq.id),
      'correct_count', (SELECT count(*) FROM public.answers a WHERE a.session_id = v_session.id AND a.question_id = oq.id AND a.is_correct),
      'unanswered_count', greatest(0, (SELECT cnt FROM p_total) - (SELECT count(*) FROM public.answers a WHERE a.session_id = v_session.id AND a.question_id = oq.id)),
      'accuracy_pct', CASE
        WHEN (SELECT cnt FROM p_total) > 0 THEN
          round(((SELECT count(*) FROM public.answers a WHERE a.session_id = v_session.id AND a.question_id = oq.id AND a.is_correct)::numeric / (SELECT cnt FROM p_total)) * 100, 1)
        ELSE 0
      END,
      'avg_time_ms', coalesce((SELECT round(avg(a.response_time_ms))::integer FROM public.answers a WHERE a.session_id = v_session.id AND a.question_id = oq.id), 0),
      'options', (
        SELECT coalesce(jsonb_agg(
          jsonb_build_object(
            'id', opt->>'id',
            'text', opt->>'text',
            'is_correct', ((opt->>'id') = ANY(oq.correct_option_ids)),
            'vote_count', (
              SELECT count(*)
              FROM public.answers a
              WHERE a.session_id = v_session.id
                AND a.question_id = oq.id
                AND (opt->>'id') = ANY(a.selected_option_ids)
            ),
            'voters', CASE
              WHEN v_show_voters THEN (
                SELECT coalesce(jsonb_agg(sp.display_name ORDER BY a.answered_at ASC), '[]'::jsonb)
                FROM public.answers a
                JOIN public.session_participants sp ON sp.id = a.participant_id
                WHERE a.session_id = v_session.id
                  AND a.question_id = oq.id
                  AND (opt->>'id') = ANY(a.selected_option_ids)
              )
              ELSE '[]'::jsonb
            END
          )
        ), '[]'::jsonb)
        FROM jsonb_array_elements(oq.options) AS opt
      )
    ) ORDER BY oq.q_index ASC
  ), '[]'::jsonb)
  INTO v_questions
  FROM ordered_q oq;

  -- Overall Summary KPIs
  WITH p_scores AS (
    SELECT
      sp.id,
      coalesce(sum(CASE WHEN a.is_correct THEN 1 ELSE 0 END), 0)::numeric AS correct_cnt,
      coalesce(sum(a.response_time_ms), 0)::numeric AS total_ms,
      coalesce(avg(a.response_time_ms), 0)::numeric AS avg_ms
    FROM public.session_participants sp
    LEFT JOIN public.answers a ON a.participant_id = sp.id AND a.session_id = v_session.id
    WHERE sp.session_id = v_session.id
    GROUP BY sp.id
  )
  SELECT jsonb_build_object(
    'participant_count', (SELECT count(*) FROM public.session_participants WHERE session_id = v_session.id),
    'completed_count', CASE
      WHEN v_session.mode = 'self_paced' THEN (SELECT count(*) FROM public.session_participants WHERE session_id = v_session.id AND self_paced_finished_at IS NOT NULL)
      ELSE (SELECT count(*) FROM public.session_participants WHERE session_id = v_session.id)
    END,
    'total_questions', v_total_q,
    'avg_correct', coalesce((SELECT round(avg(correct_cnt), 2) FROM p_scores), 0),
    'avg_accuracy_pct', CASE
      WHEN v_total_q > 0 THEN coalesce((SELECT round(avg(correct_cnt / v_total_q) * 100, 1) FROM p_scores), 0)
      ELSE 0
    END,
    'avg_response_time_ms', coalesce((SELECT round(avg(response_time_ms))::integer FROM public.answers WHERE session_id = v_session.id), 0),
    'highest_correct', coalesce((SELECT max(correct_cnt)::integer FROM p_scores), 0)
  ) INTO v_summary;

  RETURN jsonb_build_object(
    'session_id', v_session.id,
    'session_title', v_session.title,
    'group_name', v_group.name,
    'group_code', v_group.code,
    'quiz_title', v_quiz.title,
    'mode', v_session.mode,
    'status', v_session.status,
    'started_at', v_session.started_at,
    'finished_at', v_session.finished_at,
    'show_who_voted', v_show_voters,
    'summary', v_summary,
    'leaderboard', v_leaderboard,
    'questions', v_questions
  );
END;
$$;

-- ----------------------------------------------------------------------------
-- 5. ADMIN SECURITY DEFINER RPCs
-- ----------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.admin_create_session(
  p_group_id uuid,
  p_quiz_id uuid,
  p_title text,
  p_mode text,
  p_closes_at timestamptz DEFAULT NULL,
  p_allow_student_start boolean DEFAULT false,
  p_min_ready_to_start integer DEFAULT 2
)
RETURNS public.quiz_sessions
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_quiz public.quizzes;
  v_order uuid[];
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

  IF v_quiz.shuffle_questions THEN
    SELECT array_agg(id ORDER BY random()) INTO v_order
    FROM public.questions WHERE quiz_id = p_quiz_id;
  ELSE
    SELECT array_agg(id ORDER BY position ASC, created_at ASC) INTO v_order
    FROM public.questions WHERE quiz_id = p_quiz_id;
  END IF;

  IF v_order IS NULL OR array_length(v_order, 1) IS NULL THEN
    RAISE EXCEPTION 'QUIZ_HAS_NO_QUESTIONS';
  END IF;

  INSERT INTO public.quiz_sessions (
    group_id,
    quiz_id,
    title,
    mode,
    status,
    question_order,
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

CREATE OR REPLACE FUNCTION public.admin_control_session(
  p_session_id uuid,
  p_action text -- 'tick' | 'start' | 'reveal' | 'next' | 'pause' | 'resume' | 'finish' | 'restart'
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
    UPDATE public.session_participants
    SET is_ready = false,
        self_paced_question_index = 0,
        self_paced_question_started_at = CASE WHEN v_session.mode = 'self_paced' THEN v_now ELSE NULL END,
        self_paced_revealed_at = NULL,
        self_paced_finished_at = NULL
    WHERE session_id = v_session.id;

    UPDATE public.quiz_sessions
    SET status = CASE WHEN mode = 'self_paced' THEN 'active' ELSE 'lobby' END,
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

CREATE OR REPLACE FUNCTION public.admin_generate_otps(
  p_group_id uuid,
  p_session_id uuid DEFAULT NULL,
  p_otp_type text DEFAULT 'shared',
  p_count integer DEFAULT 1,
  p_max_uses integer DEFAULT NULL,
  p_expires_at timestamptz DEFAULT NULL,
  p_label text DEFAULT NULL,
  p_entries jsonb DEFAULT NULL -- optional array of {"name": "...", "student_id": "..."} for single_use batch
)
RETURNS SETOF public.otp_codes
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_total integer;
  v_i integer;
  v_code text;
  v_entry jsonb;
  v_inserted public.otp_codes;
  v_attempts integer;
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'FORBIDDEN';
  END IF;

  IF p_otp_type = 'single_use' AND p_entries IS NOT NULL AND jsonb_typeof(p_entries) = 'array' AND jsonb_array_length(p_entries) > 0 THEN
    v_total := least(500, jsonb_array_length(p_entries));
  ELSE
    v_total := greatest(1, least(500, coalesce(p_count, 1)));
  END IF;

  FOR v_i IN 0..(v_total - 1) LOOP
    v_entry := CASE
      WHEN p_otp_type = 'single_use' AND p_entries IS NOT NULL AND jsonb_typeof(p_entries) = 'array'
        THEN p_entries->v_i
      ELSE NULL
    END;

    v_attempts := 0;
    LOOP
      v_attempts := v_attempts + 1;
      v_code := public.generate_random_otp_code(8);
      EXIT WHEN NOT EXISTS (SELECT 1 FROM public.otp_codes WHERE code = v_code) OR v_attempts > 15;
    END LOOP;

    INSERT INTO public.otp_codes (
      group_id,
      session_id,
      code,
      otp_type,
      label,
      assigned_student_name,
      assigned_student_id,
      max_uses,
      expires_at,
      is_active,
      created_by
    ) VALUES (
      p_group_id,
      p_session_id,
      v_code,
      p_otp_type,
      nullif(trim(coalesce(p_label, '')), ''),
      nullif(trim(coalesce(v_entry->>'name', '')), ''),
      nullif(trim(coalesce(v_entry->>'student_id', '')), ''),
      CASE WHEN p_otp_type = 'single_use' THEN 1 ELSE p_max_uses END,
      p_expires_at,
      true,
      auth.uid()
    )
    RETURNING * INTO v_inserted;

    RETURN NEXT v_inserted;
  END LOOP;
END;
$$;

-- 2. Reusable helper to build question_order according to count + selection mode
CREATE OR REPLACE FUNCTION public.build_question_order(
  p_quiz_id uuid,
  p_count integer,
  p_selection_mode text
)
RETURNS uuid[]
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_mode text := coalesce(nullif(trim(p_selection_mode), ''), 'range_ordered');
  v_total integer;
  v_limit integer;
  v_order uuid[];
BEGIN
  SELECT count(*) INTO v_total FROM public.questions WHERE quiz_id = p_quiz_id;
  IF v_total = 0 THEN
    RETURN '{}'::uuid[];
  END IF;

  v_limit := CASE
    WHEN p_count IS NULL OR p_count <= 0 THEN v_total
    ELSE least(v_total, greatest(1, p_count))
  END;

  IF v_mode = 'random_all' THEN
    SELECT array_agg(id) INTO v_order
    FROM (
      SELECT id
      FROM public.questions
      WHERE quiz_id = p_quiz_id
      ORDER BY random()
      LIMIT v_limit
    ) sub;
  ELSIF v_mode = 'range_shuffled' THEN
    SELECT array_agg(id ORDER BY random()) INTO v_order
    FROM (
      SELECT id
      FROM public.questions
      WHERE quiz_id = p_quiz_id
      ORDER BY position ASC, created_at ASC
      LIMIT v_limit
    ) sub;
  ELSE
    -- range_ordered: 1..N preserving exact bank order
    SELECT array_agg(id ORDER BY ord_idx ASC) INTO v_order
    FROM (
      SELECT id, row_number() OVER (ORDER BY position ASC, created_at ASC) AS ord_idx
      FROM public.questions
      WHERE quiz_id = p_quiz_id
      ORDER BY position ASC, created_at ASC
      LIMIT v_limit
    ) sub;
  END IF;

  RETURN coalesce(v_order, '{}'::uuid[]);
END;
$$;

-- 3. Drop previous 7-argument overload so PostgREST RPC resolution is unambiguous
DROP FUNCTION IF EXISTS public.admin_create_session(uuid, uuid, text, text, timestamptz, boolean, integer);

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
  p_randomize_per_participant boolean DEFAULT false
)
RETURNS public.quiz_sessions
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_quiz public.quizzes;
  v_sel_mode text;
  v_order uuid[];
  v_count integer;
  v_per_part boolean;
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

  v_sel_mode := CASE
    WHEN p_question_selection_mode IN ('random_all', 'range_ordered', 'range_shuffled')
      THEN p_question_selection_mode
    WHEN v_quiz.shuffle_questions THEN 'random_all'
    ELSE 'range_ordered'
  END;

  v_order := public.build_question_order(p_quiz_id, p_question_count, v_sel_mode);
  v_count := coalesce(array_length(v_order, 1), 0);

  IF v_count = 0 THEN
    RAISE EXCEPTION 'QUIZ_HAS_NO_QUESTIONS';
  END IF;

  v_per_part := (p_mode = 'self_paced')
    AND coalesce(p_randomize_per_participant, false)
    AND (v_sel_mode <> 'range_ordered');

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

-- 4. Update join_session_with_otp to generate individual random order when enabled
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

  IF v_session.mode = 'self_paced' AND v_session.randomize_per_participant THEN
    v_part_order := public.build_question_order(
      v_session.quiz_id,
      coalesce(v_session.question_count, array_length(v_session.question_order, 1)),
      v_session.question_selection_mode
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

  v_token := encode(gen_random_bytes(24), 'hex');

  INSERT INTO public.session_participants (
    session_id,
    group_id,
    otp_code_id,
    display_name,
    student_identifier,
    access_token,
    is_ready,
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
    v_part_order,
    0,
    CASE WHEN v_session.mode = 'self_paced' THEN v_now ELSE NULL END
  )
  RETURNING * INTO v_participant;

  PERFORM public.bump_session_pulse(v_session.id, 'participant_joined');

  RETURN jsonb_build_object(
    'participant_id', v_participant.id,
    'access_token', v_token,
    'session_id', v_session.id,
    'group_id', v_group.id,
    'group_name', v_group.name,
    'session_title', v_session.title,
    'mode', v_session.mode,
    'display_name', v_participant.display_name,
    'student_identifier', v_participant.student_identifier
  );
END;
$$;

-- 5. Update get_student_session_state to support per-participant order & bank_number
CREATE OR REPLACE FUNCTION public.get_student_session_state(p_access_token text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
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
  SELECT * INTO v_p FROM public.session_participants WHERE access_token = p_access_token FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'INVALID_TOKEN';
  END IF;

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
      'finished', (sp.self_paced_finished_at IS NOT NULL)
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

-- 6. Update submit_answer to respect per-participant order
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
  SELECT * INTO v_p FROM public.session_participants WHERE access_token = p_access_token FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'INVALID_TOKEN';
  END IF;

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

  v_is_correct := (v_clean_selected = v_clean_correct);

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

-- 7. Update advance_self_paced_question to respect per-participant order
CREATE OR REPLACE FUNCTION public.advance_self_paced_question(
  p_access_token text,
  p_action text DEFAULT 'next'
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_p public.session_participants;
  v_session public.quiz_sessions;
  v_total_q integer;
  v_next_idx integer;
  v_now timestamptz := now();
BEGIN
  SELECT * INTO v_p FROM public.session_participants WHERE access_token = p_access_token FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'INVALID_TOKEN';
  END IF;

  SELECT * INTO v_session FROM public.quiz_sessions WHERE id = v_p.session_id;
  IF v_session.mode <> 'self_paced' THEN
    RAISE EXCEPTION 'NOT_SELF_PACED';
  END IF;

  IF p_action = 'reveal' THEN
    UPDATE public.session_participants
    SET self_paced_revealed_at = coalesce(self_paced_revealed_at, v_now), last_seen_at = v_now
    WHERE id = v_p.id;
    RETURN jsonb_build_object('ok', true, 'action', 'revealed');
  END IF;

  v_total_q := coalesce(array_length(coalesce(v_p.question_order, v_session.question_order), 1), 0);
  v_next_idx := v_p.self_paced_question_index + 1;

  IF v_next_idx >= v_total_q THEN
    UPDATE public.session_participants
    SET self_paced_question_index = v_total_q,
        self_paced_revealed_at = NULL,
        self_paced_finished_at = coalesce(self_paced_finished_at, v_now),
        last_seen_at = v_now
    WHERE id = v_p.id;
    PERFORM public.bump_session_pulse(v_session.id, 'participant_finished');
    RETURN jsonb_build_object('ok', true, 'finished', true);
  ELSE
    UPDATE public.session_participants
    SET self_paced_question_index = v_next_idx,
        self_paced_question_started_at = v_now,
        self_paced_revealed_at = NULL,
        last_seen_at = v_now
    WHERE id = v_p.id;
    RETURN jsonb_build_object('ok', true, 'finished', false, 'next_index', v_next_idx);
  END IF;
END;
$$;

-- 8. Update get_session_statistics for bank_number & accurate per-participant random sets
CREATE OR REPLACE FUNCTION public.get_session_statistics(
  p_session_id uuid,
  p_access_token text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_is_admin boolean := public.is_admin();
  v_p public.session_participants;
  v_session public.quiz_sessions;
  v_group public.groups;
  v_quiz public.quizzes;
  v_total_q integer;
  v_show_voters boolean;
  v_leaderboard jsonb;
  v_questions jsonb;
  v_summary jsonb;
BEGIN
  SELECT * INTO v_session FROM public.quiz_sessions WHERE id = p_session_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'SESSION_NOT_FOUND';
  END IF;

  IF NOT v_is_admin THEN
    IF p_access_token IS NULL THEN
      RAISE EXCEPTION 'UNAUTHORIZED';
    END IF;
    SELECT * INTO v_p
    FROM public.session_participants
    WHERE access_token = p_access_token AND session_id = p_session_id;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'UNAUTHORIZED';
    END IF;
    IF v_session.mode = 'sync' AND v_session.status <> 'finished' THEN
      RAISE EXCEPTION 'STATISTICS_NOT_READY';
    END IF;
    IF v_session.mode = 'self_paced' AND v_session.status <> 'finished' AND v_p.self_paced_finished_at IS NULL THEN
      RAISE EXCEPTION 'STATISTICS_NOT_READY';
    END IF;
  END IF;

  SELECT * INTO v_group FROM public.groups WHERE id = v_session.group_id;
  SELECT * INTO v_quiz FROM public.quizzes WHERE id = v_session.quiz_id;
  v_total_q := coalesce(v_session.question_count, array_length(v_session.question_order, 1), 0);
  v_show_voters := v_is_admin OR v_quiz.show_who_voted;

  WITH stats AS (
    SELECT
      sp.id AS participant_id,
      sp.display_name,
      sp.student_identifier,
      sp.joined_at,
      sp.self_paced_finished_at,
      coalesce(array_length(sp.question_order, 1), v_total_q)::integer AS p_total_q,
      coalesce(count(a.id), 0)::integer AS answered_count,
      coalesce(sum(CASE WHEN a.is_correct THEN 1 ELSE 0 END), 0)::integer AS correct_count,
      coalesce(sum(a.points_earned), 0)::integer AS total_points,
      coalesce(sum(a.response_time_ms), 0)::bigint AS total_time_ms,
      coalesce(round(avg(a.response_time_ms))::integer, 0) AS avg_time_ms
    FROM public.session_participants sp
    LEFT JOIN public.answers a
      ON a.participant_id = sp.id AND a.session_id = v_session.id
    WHERE sp.session_id = v_session.id
    GROUP BY sp.id
  ),
  ranked AS (
    SELECT
      row_number() OVER (
        ORDER BY correct_count DESC, total_points DESC, total_time_ms ASC, joined_at ASC
      )::integer AS rank,
      *
    FROM stats
  )
  SELECT coalesce(jsonb_agg(
    jsonb_build_object(
      'rank', r.rank,
      'participant_id', r.participant_id,
      'display_name', r.display_name,
      'student_identifier', r.student_identifier,
      'answered_count', r.answered_count,
      'correct_count', r.correct_count,
      'incorrect_count', greatest(0, r.answered_count - r.correct_count),
      'unanswered_count', greatest(0, r.p_total_q - r.answered_count),
      'total_questions', r.p_total_q,
      'accuracy_pct', CASE WHEN r.p_total_q > 0 THEN round((r.correct_count::numeric / r.p_total_q) * 100, 1) ELSE 0 END,
      'total_points', r.total_points,
      'total_time_ms', r.total_time_ms,
      'avg_time_ms', r.avg_time_ms,
      'is_me', (v_p.id IS NOT NULL AND r.participant_id = v_p.id)
    ) ORDER BY r.rank ASC
  ), '[]'::jsonb)
  INTO v_leaderboard
  FROM ranked r;

  -- Per-question stats: shared question_order or union of all assigned/answered questions in per-student random mode
  WITH ordered_q AS (
    SELECT q.*, ord.idx - 1 AS q_index,
      (SELECT count(*)::integer FROM public.session_participants WHERE session_id = v_session.id) AS assigned_cnt
    FROM unnest(v_session.question_order) WITH ORDINALITY AS ord(q_id, idx)
    JOIN public.questions q ON q.id = ord.q_id
    WHERE NOT v_session.randomize_per_participant

    UNION ALL

    SELECT q.*, (row_number() OVER (ORDER BY q.position ASC, q.created_at ASC) - 1)::integer AS q_index,
      (
        SELECT count(*)::integer
        FROM public.session_participants sp
        WHERE sp.session_id = v_session.id
          AND q.id = ANY(coalesce(sp.question_order, v_session.question_order))
      ) AS assigned_cnt
    FROM public.questions q
    WHERE v_session.randomize_per_participant
      AND q.id IN (
        SELECT DISTINCT qid
        FROM public.session_participants sp,
             unnest(coalesce(sp.question_order, v_session.question_order)) AS qid
        WHERE sp.session_id = v_session.id
        UNION
        SELECT DISTINCT a.question_id
        FROM public.answers a
        WHERE a.session_id = v_session.id
      )
  )
  SELECT coalesce(jsonb_agg(
    jsonb_build_object(
      'question_id', oq.id,
      'index', oq.q_index,
      'bank_number', oq.position + 1,
      'prompt', oq.prompt,
      'correct_option_ids', oq.correct_option_ids,
      'explanation', oq.explanation,
      'assigned_count', oq.assigned_cnt,
      'answered_count', (SELECT count(*) FROM public.answers a WHERE a.session_id = v_session.id AND a.question_id = oq.id),
      'correct_count', (SELECT count(*) FROM public.answers a WHERE a.session_id = v_session.id AND a.question_id = oq.id AND a.is_correct),
      'unanswered_count', greatest(0, oq.assigned_cnt - (SELECT count(*) FROM public.answers a WHERE a.session_id = v_session.id AND a.question_id = oq.id)),
      'accuracy_pct', CASE
        WHEN oq.assigned_cnt > 0 THEN
          round(((SELECT count(*) FROM public.answers a WHERE a.session_id = v_session.id AND a.question_id = oq.id AND a.is_correct)::numeric / oq.assigned_cnt) * 100, 1)
        ELSE 0
      END,
      'avg_time_ms', coalesce((SELECT round(avg(a.response_time_ms))::integer FROM public.answers a WHERE a.session_id = v_session.id AND a.question_id = oq.id), 0),
      'options', (
        SELECT coalesce(jsonb_agg(
          jsonb_build_object(
            'id', opt->>'id',
            'text', opt->>'text',
            'is_correct', ((opt->>'id') = ANY(oq.correct_option_ids)),
            'vote_count', (
              SELECT count(*)
              FROM public.answers a
              WHERE a.session_id = v_session.id
                AND a.question_id = oq.id
                AND (opt->>'id') = ANY(a.selected_option_ids)
            ),
            'voters', CASE
              WHEN v_show_voters THEN (
                SELECT coalesce(jsonb_agg(sp.display_name ORDER BY a.answered_at ASC), '[]'::jsonb)
                FROM public.answers a
                JOIN public.session_participants sp ON sp.id = a.participant_id
                WHERE a.session_id = v_session.id
                  AND a.question_id = oq.id
                  AND (opt->>'id') = ANY(a.selected_option_ids)
              )
              ELSE '[]'::jsonb
            END
          )
        ), '[]'::jsonb)
        FROM jsonb_array_elements(oq.options) AS opt
      )
    ) ORDER BY oq.q_index ASC
  ), '[]'::jsonb)
  INTO v_questions
  FROM ordered_q oq;

  WITH p_scores AS (
    SELECT
      sp.id,
      coalesce(array_length(sp.question_order, 1), v_total_q)::numeric AS p_tot,
      coalesce(sum(CASE WHEN a.is_correct THEN 1 ELSE 0 END), 0)::numeric AS correct_cnt
    FROM public.session_participants sp
    LEFT JOIN public.answers a ON a.participant_id = sp.id AND a.session_id = v_session.id
    WHERE sp.session_id = v_session.id
    GROUP BY sp.id
  )
  SELECT jsonb_build_object(
    'participant_count', (SELECT count(*) FROM public.session_participants WHERE session_id = v_session.id),
    'completed_count', CASE
      WHEN v_session.mode = 'self_paced' THEN (SELECT count(*) FROM public.session_participants WHERE session_id = v_session.id AND self_paced_finished_at IS NOT NULL)
      ELSE (SELECT count(*) FROM public.session_participants WHERE session_id = v_session.id)
    END,
    'total_questions', v_total_q,
    'avg_correct', coalesce((SELECT round(avg(correct_cnt), 2) FROM p_scores), 0),
    'avg_accuracy_pct', coalesce((SELECT round(avg(CASE WHEN p_tot > 0 THEN correct_cnt / p_tot ELSE 0 END) * 100, 1) FROM p_scores), 0),
    'avg_response_time_ms', coalesce((SELECT round(avg(response_time_ms))::integer FROM public.answers WHERE session_id = v_session.id), 0),
    'highest_correct', coalesce((SELECT max(correct_cnt)::integer FROM p_scores), 0)
  ) INTO v_summary;

  RETURN jsonb_build_object(
    'session_id', v_session.id,
    'session_title', v_session.title,
    'group_name', v_group.name,
    'group_code', v_group.code,
    'quiz_title', v_quiz.title,
    'mode', v_session.mode,
    'status', v_session.status,
    'question_selection_mode', v_session.question_selection_mode,
    'randomize_per_participant', v_session.randomize_per_participant,
    'started_at', v_session.started_at,
    'finished_at', v_session.finished_at,
    'show_who_voted', v_show_voters,
    'summary', v_summary,
    'leaderboard', v_leaderboard,
    'questions', v_questions
  );
END;
$$;

-- 9. Update admin_control_session restart branch to rebuild random orders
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
      v_session.question_selection_mode
    );

    UPDATE public.session_participants
    SET is_ready = false,
        question_order = CASE
          WHEN v_session.mode = 'self_paced' AND v_session.randomize_per_participant
            THEN public.build_question_order(
              v_session.quiz_id,
              coalesce(v_session.question_count, v_total),
              v_session.question_selection_mode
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
        question_order = v_new_order,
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

-- 2. Drop old 3-arg build_question_order before replacing with 4-arg version
DROP FUNCTION IF EXISTS public.build_question_order(uuid, integer, text);

CREATE OR REPLACE FUNCTION public.build_question_order(
  p_quiz_id uuid,
  p_count integer,
  p_selection_mode text,
  p_variants text[] DEFAULT NULL
)
RETURNS uuid[]
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_mode text := coalesce(nullif(trim(p_selection_mode), ''), 'range_ordered');
  v_has_filter boolean := (p_variants IS NOT NULL AND coalesce(array_length(p_variants, 1), 0) > 0);
  v_total integer;
  v_limit integer;
  v_order uuid[];
BEGIN
  SELECT count(*) INTO v_total
  FROM public.questions
  WHERE quiz_id = p_quiz_id
    AND (NOT v_has_filter OR variant = ANY(p_variants));

  IF v_total = 0 THEN
    RETURN '{}'::uuid[];
  END IF;

  v_limit := CASE
    WHEN p_count IS NULL OR p_count <= 0 THEN v_total
    ELSE least(v_total, greatest(1, p_count))
  END;

  IF v_mode = 'random_all' THEN
    SELECT array_agg(id) INTO v_order
    FROM (
      SELECT id
      FROM public.questions
      WHERE quiz_id = p_quiz_id
        AND (NOT v_has_filter OR variant = ANY(p_variants))
      ORDER BY random()
      LIMIT v_limit
    ) sub;
  ELSIF v_mode = 'range_shuffled' THEN
    SELECT array_agg(id ORDER BY random()) INTO v_order
    FROM (
      SELECT id
      FROM public.questions
      WHERE quiz_id = p_quiz_id
        AND (NOT v_has_filter OR variant = ANY(p_variants))
      ORDER BY position ASC, created_at ASC
      LIMIT v_limit
    ) sub;
  ELSE
    SELECT array_agg(id ORDER BY ord_idx ASC) INTO v_order
    FROM (
      SELECT id, row_number() OVER (ORDER BY position ASC, created_at ASC) AS ord_idx
      FROM public.questions
      WHERE quiz_id = p_quiz_id
        AND (NOT v_has_filter OR variant = ANY(p_variants))
      ORDER BY position ASC, created_at ASC
      LIMIT v_limit
    ) sub;
  END IF;

  RETURN coalesce(v_order, '{}'::uuid[]);
END;
$$;

-- 3. Helper to assign a balanced variant ticket in self-paced mode
CREATE OR REPLACE FUNCTION public.pick_balanced_variant(
  p_session_id uuid,
  p_quiz_id uuid,
  p_selected_variants text[] DEFAULT NULL
)
RETURNS text
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  WITH eligible AS (
    SELECT DISTINCT q.variant
    FROM public.questions q
    WHERE q.quiz_id = p_quiz_id
      AND q.variant IS NOT NULL
      AND trim(q.variant) <> ''
      AND (
        p_selected_variants IS NULL
        OR coalesce(array_length(p_selected_variants, 1), 0) = 0
        OR q.variant = ANY(p_selected_variants)
      )
  ),
  counts AS (
    SELECT
      e.variant,
      count(sp.id) AS assigned_cnt
    FROM eligible e
    LEFT JOIN public.session_participants sp
      ON sp.session_id = p_session_id AND sp.assigned_variant = e.variant
    GROUP BY e.variant
  )
  SELECT variant
  FROM counts
  ORDER BY assigned_cnt ASC, random()
  LIMIT 1;
$$;

-- 4. Drop previous 10-arg admin_create_session overload and replace with 12-arg version
DROP FUNCTION IF EXISTS public.admin_create_session(uuid, uuid, text, text, timestamptz, boolean, integer, integer, text, boolean);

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
  p_assign_variant_per_participant boolean DEFAULT false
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
    -- Snapshot default order from first eligible variant so session has a valid baseline
    SELECT variant INTO v_sample_variant
    FROM public.questions
    WHERE quiz_id = p_quiz_id
      AND variant IS NOT NULL
      AND (v_clean_variants IS NULL OR variant = ANY(v_clean_variants))
    ORDER BY position ASC
    LIMIT 1;
    v_order := public.build_question_order(p_quiz_id, p_question_count, v_sel_mode, ARRAY[v_sample_variant]);
  ELSE
    v_order := public.build_question_order(p_quiz_id, p_question_count, v_sel_mode, v_clean_variants);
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

-- 5. Update join_session_with_otp for ticket variant assignment & per-participant random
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
        ARRAY[v_assigned_var]
      );
    END IF;
  ELSIF v_session.mode = 'self_paced' AND v_session.randomize_per_participant THEN
    v_part_order := public.build_question_order(
      v_session.quiz_id,
      coalesce(v_session.question_count, array_length(v_session.question_order, 1)),
      v_session.question_selection_mode,
      v_session.selected_variants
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

  v_token := encode(gen_random_bytes(24), 'hex');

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
    'access_token', v_token,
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

-- 6. Update get_student_session_state to include question variant & participant assigned_variant
CREATE OR REPLACE FUNCTION public.get_student_session_state(p_access_token text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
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
  SELECT * INTO v_p FROM public.session_participants WHERE access_token = p_access_token FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'INVALID_TOKEN';
  END IF;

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

-- 7. Update submit_answer: Single-choice accepts ANY listed correct option (OR rule); Multi-choice requires ALL (AND rule)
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
  SELECT * INTO v_p FROM public.session_participants WHERE access_token = p_access_token FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'INVALID_TOKEN';
  END IF;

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

-- 8. Update get_session_statistics to expose assigned_variant, question variant & ticket-accurate counts
CREATE OR REPLACE FUNCTION public.get_session_statistics(
  p_session_id uuid,
  p_access_token text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_is_admin boolean := public.is_admin();
  v_p public.session_participants;
  v_session public.quiz_sessions;
  v_group public.groups;
  v_quiz public.quizzes;
  v_total_q integer;
  v_per_student_sets boolean;
  v_show_voters boolean;
  v_leaderboard jsonb;
  v_questions jsonb;
  v_summary jsonb;
BEGIN
  SELECT * INTO v_session FROM public.quiz_sessions WHERE id = p_session_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'SESSION_NOT_FOUND';
  END IF;

  IF NOT v_is_admin THEN
    IF p_access_token IS NULL THEN
      RAISE EXCEPTION 'UNAUTHORIZED';
    END IF;
    SELECT * INTO v_p
    FROM public.session_participants
    WHERE access_token = p_access_token AND session_id = p_session_id;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'UNAUTHORIZED';
    END IF;
    IF v_session.mode = 'sync' AND v_session.status <> 'finished' THEN
      RAISE EXCEPTION 'STATISTICS_NOT_READY';
    END IF;
    IF v_session.mode = 'self_paced' AND v_session.status <> 'finished' AND v_p.self_paced_finished_at IS NULL THEN
      RAISE EXCEPTION 'STATISTICS_NOT_READY';
    END IF;
  END IF;

  SELECT * INTO v_group FROM public.groups WHERE id = v_session.group_id;
  SELECT * INTO v_quiz FROM public.quizzes WHERE id = v_session.quiz_id;
  v_total_q := coalesce(v_session.question_count, array_length(v_session.question_order, 1), 0);
  v_per_student_sets := v_session.randomize_per_participant OR v_session.assign_variant_per_participant;
  v_show_voters := v_is_admin OR v_quiz.show_who_voted;

  WITH stats AS (
    SELECT
      sp.id AS participant_id,
      sp.display_name,
      sp.student_identifier,
      sp.assigned_variant,
      sp.joined_at,
      sp.self_paced_finished_at,
      coalesce(array_length(sp.question_order, 1), v_total_q)::integer AS p_total_q,
      coalesce(count(a.id), 0)::integer AS answered_count,
      coalesce(sum(CASE WHEN a.is_correct THEN 1 ELSE 0 END), 0)::integer AS correct_count,
      coalesce(sum(a.points_earned), 0)::integer AS total_points,
      coalesce(sum(a.response_time_ms), 0)::bigint AS total_time_ms,
      coalesce(round(avg(a.response_time_ms))::integer, 0) AS avg_time_ms
    FROM public.session_participants sp
    LEFT JOIN public.answers a
      ON a.participant_id = sp.id AND a.session_id = v_session.id
    WHERE sp.session_id = v_session.id
    GROUP BY sp.id
  ),
  ranked AS (
    SELECT
      row_number() OVER (
        ORDER BY correct_count DESC, total_points DESC, total_time_ms ASC, joined_at ASC
      )::integer AS rank,
      *
    FROM stats
  )
  SELECT coalesce(jsonb_agg(
    jsonb_build_object(
      'rank', r.rank,
      'participant_id', r.participant_id,
      'display_name', r.display_name,
      'student_identifier', r.student_identifier,
      'assigned_variant', r.assigned_variant,
      'answered_count', r.answered_count,
      'correct_count', r.correct_count,
      'incorrect_count', greatest(0, r.answered_count - r.correct_count),
      'unanswered_count', greatest(0, r.p_total_q - r.answered_count),
      'total_questions', r.p_total_q,
      'accuracy_pct', CASE WHEN r.p_total_q > 0 THEN round((r.correct_count::numeric / r.p_total_q) * 100, 1) ELSE 0 END,
      'total_points', r.total_points,
      'total_time_ms', r.total_time_ms,
      'avg_time_ms', r.avg_time_ms,
      'is_me', (v_p.id IS NOT NULL AND r.participant_id = v_p.id)
    ) ORDER BY r.rank ASC
  ), '[]'::jsonb)
  INTO v_leaderboard
  FROM ranked r;

  WITH ordered_q AS (
    SELECT q.*, ord.idx - 1 AS q_index,
      (SELECT count(*)::integer FROM public.session_participants WHERE session_id = v_session.id) AS assigned_cnt
    FROM unnest(v_session.question_order) WITH ORDINALITY AS ord(q_id, idx)
    JOIN public.questions q ON q.id = ord.q_id
    WHERE NOT v_per_student_sets

    UNION ALL

    SELECT q.*, (row_number() OVER (ORDER BY q.position ASC, q.created_at ASC) - 1)::integer AS q_index,
      (
        SELECT count(*)::integer
        FROM public.session_participants sp
        WHERE sp.session_id = v_session.id
          AND q.id = ANY(coalesce(sp.question_order, v_session.question_order))
      ) AS assigned_cnt
    FROM public.questions q
    WHERE v_per_student_sets
      AND q.id IN (
        SELECT DISTINCT qid
        FROM public.session_participants sp,
             unnest(coalesce(sp.question_order, v_session.question_order)) AS qid
        WHERE sp.session_id = v_session.id
        UNION
        SELECT DISTINCT a.question_id
        FROM public.answers a
        WHERE a.session_id = v_session.id
      )
  )
  SELECT coalesce(jsonb_agg(
    jsonb_build_object(
      'question_id', oq.id,
      'index', oq.q_index,
      'bank_number', oq.position + 1,
      'variant', oq.variant,
      'prompt', oq.prompt,
      'correct_option_ids', oq.correct_option_ids,
      'explanation', oq.explanation,
      'assigned_count', oq.assigned_cnt,
      'answered_count', (SELECT count(*) FROM public.answers a WHERE a.session_id = v_session.id AND a.question_id = oq.id),
      'correct_count', (SELECT count(*) FROM public.answers a WHERE a.session_id = v_session.id AND a.question_id = oq.id AND a.is_correct),
      'unanswered_count', greatest(0, oq.assigned_cnt - (SELECT count(*) FROM public.answers a WHERE a.session_id = v_session.id AND a.question_id = oq.id)),
      'accuracy_pct', CASE
        WHEN oq.assigned_cnt > 0 THEN
          round(((SELECT count(*) FROM public.answers a WHERE a.session_id = v_session.id AND a.question_id = oq.id AND a.is_correct)::numeric / oq.assigned_cnt) * 100, 1)
        ELSE 0
      END,
      'avg_time_ms', coalesce((SELECT round(avg(a.response_time_ms))::integer FROM public.answers a WHERE a.session_id = v_session.id AND a.question_id = oq.id), 0),
      'options', (
        SELECT coalesce(jsonb_agg(
          jsonb_build_object(
            'id', opt->>'id',
            'text', opt->>'text',
            'is_correct', ((opt->>'id') = ANY(oq.correct_option_ids)),
            'vote_count', (
              SELECT count(*)
              FROM public.answers a
              WHERE a.session_id = v_session.id
                AND a.question_id = oq.id
                AND (opt->>'id') = ANY(a.selected_option_ids)
            ),
            'voters', CASE
              WHEN v_show_voters THEN (
                SELECT coalesce(jsonb_agg(sp.display_name ORDER BY a.answered_at ASC), '[]'::jsonb)
                FROM public.answers a
                JOIN public.session_participants sp ON sp.id = a.participant_id
                WHERE a.session_id = v_session.id
                  AND a.question_id = oq.id
                  AND (opt->>'id') = ANY(a.selected_option_ids)
              )
              ELSE '[]'::jsonb
            END
          )
        ), '[]'::jsonb)
        FROM jsonb_array_elements(oq.options) AS opt
      )
    ) ORDER BY oq.q_index ASC
  ), '[]'::jsonb)
  INTO v_questions
  FROM ordered_q oq;

  WITH p_scores AS (
    SELECT
      sp.id,
      coalesce(array_length(sp.question_order, 1), v_total_q)::numeric AS p_tot,
      coalesce(sum(CASE WHEN a.is_correct THEN 1 ELSE 0 END), 0)::numeric AS correct_cnt
    FROM public.session_participants sp
    LEFT JOIN public.answers a ON a.participant_id = sp.id AND a.session_id = v_session.id
    WHERE sp.session_id = v_session.id
    GROUP BY sp.id
  )
  SELECT jsonb_build_object(
    'participant_count', (SELECT count(*) FROM public.session_participants WHERE session_id = v_session.id),
    'completed_count', CASE
      WHEN v_session.mode = 'self_paced' THEN (SELECT count(*) FROM public.session_participants WHERE session_id = v_session.id AND self_paced_finished_at IS NOT NULL)
      ELSE (SELECT count(*) FROM public.session_participants WHERE session_id = v_session.id)
    END,
    'total_questions', v_total_q,
    'avg_correct', coalesce((SELECT round(avg(correct_cnt), 2) FROM p_scores), 0),
    'avg_accuracy_pct', coalesce((SELECT round(avg(CASE WHEN p_tot > 0 THEN correct_cnt / p_tot ELSE 0 END) * 100, 1) FROM p_scores), 0),
    'avg_response_time_ms', coalesce((SELECT round(avg(response_time_ms))::integer FROM public.answers WHERE session_id = v_session.id), 0),
    'highest_correct', coalesce((SELECT max(correct_cnt)::integer FROM p_scores), 0)
  ) INTO v_summary;

  RETURN jsonb_build_object(
    'session_id', v_session.id,
    'session_title', v_session.title,
    'group_name', v_group.name,
    'group_code', v_group.code,
    'quiz_title', v_quiz.title,
    'mode', v_session.mode,
    'status', v_session.status,
    'question_selection_mode', v_session.question_selection_mode,
    'randomize_per_participant', v_session.randomize_per_participant,
    'selected_variants', v_session.selected_variants,
    'assign_variant_per_participant', v_session.assign_variant_per_participant,
    'started_at', v_session.started_at,
    'finished_at', v_session.finished_at,
    'show_who_voted', v_show_voters,
    'summary', v_summary,
    'leaderboard', v_leaderboard,
    'questions', v_questions
  );
END;
$$;

-- 9. Update admin_control_session restart branch to respect selected_variants & ticket mode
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
      v_session.selected_variants
    );

    UPDATE public.session_participants
    SET is_ready = false,
        question_order = CASE
          WHEN v_session.mode = 'self_paced' AND v_session.assign_variant_per_participant AND assigned_variant IS NOT NULL
            THEN public.build_question_order(
              v_session.quiz_id,
              coalesce(v_session.question_count, v_total),
              v_session.question_selection_mode,
              ARRAY[assigned_variant]
            )
          WHEN v_session.mode = 'self_paced' AND v_session.randomize_per_participant
            THEN public.build_question_order(
              v_session.quiz_id,
              coalesce(v_session.question_count, v_total),
              v_session.question_selection_mode,
              v_session.selected_variants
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

-- ----------------------------------------------------------------------------
-- 5B. OPEN PRACTICE (PUBLIC QUIZZES WITHOUT OTP)
-- ----------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.list_public_quizzes()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_result jsonb;
BEGIN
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

-- ----------------------------------------------------------------------------
-- 6. ROW LEVEL SECURITY (RLS)
-- ----------------------------------------------------------------------------

ALTER TABLE public.admin_profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.groups ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.quizzes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.questions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.quiz_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.session_pulse ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.otp_codes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.session_participants ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.answers ENABLE ROW LEVEL SECURITY;

-- Admin full access policies
DROP POLICY IF EXISTS admin_all_admin_profiles ON public.admin_profiles;
CREATE POLICY admin_all_admin_profiles ON public.admin_profiles
  FOR ALL TO authenticated USING (public.is_admin()) WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS admin_all_groups ON public.groups;
CREATE POLICY admin_all_groups ON public.groups
  FOR ALL TO authenticated USING (public.is_admin()) WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS admin_all_quizzes ON public.quizzes;
CREATE POLICY admin_all_quizzes ON public.quizzes
  FOR ALL TO authenticated USING (public.is_admin()) WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS admin_all_questions ON public.questions;
CREATE POLICY admin_all_questions ON public.questions
  FOR ALL TO authenticated USING (public.is_admin()) WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS admin_all_sessions ON public.quiz_sessions;
CREATE POLICY admin_all_sessions ON public.quiz_sessions
  FOR ALL TO authenticated USING (public.is_admin()) WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS admin_all_otps ON public.otp_codes;
CREATE POLICY admin_all_otps ON public.otp_codes
  FOR ALL TO authenticated USING (public.is_admin()) WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS admin_all_participants ON public.session_participants;
CREATE POLICY admin_all_participants ON public.session_participants
  FOR ALL TO authenticated USING (public.is_admin()) WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS admin_all_answers ON public.answers;
CREATE POLICY admin_all_answers ON public.answers
  FOR ALL TO authenticated USING (public.is_admin()) WITH CHECK (public.is_admin());

-- Public read-only access ONLY to session_pulse (contains no private info; enables Realtime)
DROP POLICY IF EXISTS public_read_pulse ON public.session_pulse;
CREATE POLICY public_read_pulse ON public.session_pulse
  FOR SELECT TO anon, authenticated USING (true);

DROP POLICY IF EXISTS admin_write_pulse ON public.session_pulse;
CREATE POLICY admin_write_pulse ON public.session_pulse
  FOR ALL TO authenticated USING (public.is_admin()) WITH CHECK (public.is_admin());

-- Explicit EXECUTE grants for RPC functions
GRANT EXECUTE ON FUNCTION public.join_session_with_otp(text, text, text) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.set_participant_ready(text, boolean) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_student_session_state(text) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.submit_answer(text, uuid, text[]) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.advance_self_paced_question(text, text) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_session_statistics(uuid, text) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_create_session(uuid, uuid, text, text, timestamptz, boolean, integer, integer, text, boolean, text[], boolean) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_control_session(uuid, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_generate_otps(uuid, uuid, text, integer, integer, timestamptz, text, jsonb) TO authenticated;
GRANT EXECUTE ON FUNCTION public.list_public_quizzes() TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_public_quiz_practice(uuid) TO anon, authenticated;

-- ----------------------------------------------------------------------------
-- 7. REALTIME PUBLICATION
-- ----------------------------------------------------------------------------

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'session_pulse'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.session_pulse;
  END IF;
END $$;

-- ----------------------------------------------------------------------------
-- 8. STORAGE BUCKET FOR QUESTION & EXPLANATION ATTACHMENTS
-- ----------------------------------------------------------------------------

INSERT INTO storage.buckets (id, name, public)
VALUES ('quiz-assets', 'quiz-assets', true)
ON CONFLICT (id) DO NOTHING;

DROP POLICY IF EXISTS quiz_assets_public_read ON storage.objects;
CREATE POLICY quiz_assets_public_read ON storage.objects
  FOR SELECT TO public USING (bucket_id = 'quiz-assets');

DROP POLICY IF EXISTS quiz_assets_admin_write ON storage.objects;
CREATE POLICY quiz_assets_admin_write ON storage.objects
  FOR INSERT TO authenticated WITH CHECK (bucket_id = 'quiz-assets' AND public.is_admin());

DROP POLICY IF EXISTS quiz_assets_admin_delete ON storage.objects;
CREATE POLICY quiz_assets_admin_delete ON storage.objects
  FOR DELETE TO authenticated USING (bucket_id = 'quiz-assets' AND public.is_admin());

-- ============================================================================
-- CSPU Finals — Migration 005: Live Kahoot Arena (Buzzin Architecture)
-- Safe, non-destructive upgrade for existing Supabase projects.
-- Adds 6-digit PIN live games, 8-avatar players, projector display,
-- speed + streak + double-points scoring, and Realtime pulse sync.
-- Run this script once in Supabase Dashboard / SQL Editor.
-- ============================================================================

-- 1. TABLES
CREATE TABLE IF NOT EXISTS public.live_games (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  pin text NOT NULL UNIQUE,
  quiz_id uuid NOT NULL REFERENCES public.quizzes(id) ON DELETE CASCADE,
  title text NOT NULL,
  phase text NOT NULL DEFAULT 'lobby' CHECK (phase IN ('lobby', 'question', 'reveal', 'final')),
  question_order uuid[] NOT NULL DEFAULT '{}',
  question_index integer NOT NULL DEFAULT -1,
  question_started_at timestamptz,
  question_ends_at timestamptz,
  question_time_sec integer NOT NULL DEFAULT 20 CHECK (question_time_sec BETWEEN 5 AND 180),
  double_points_every integer NOT NULL DEFAULT 0 CHECK (double_points_every >= 0),
  show_question_on_player boolean NOT NULL DEFAULT false,
  selected_variants text[],
  question_selection_mode text NOT NULL DEFAULT 'random_all' CHECK (question_selection_mode IN ('random_all', 'range_ordered', 'range_shuffled')),
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_live_games_created ON public.live_games (created_at DESC);

CREATE TABLE IF NOT EXISTS public.live_game_pulse (
  pin text PRIMARY KEY REFERENCES public.live_games(pin) ON DELETE CASCADE,
  version bigint NOT NULL DEFAULT 1,
  last_event text NOT NULL DEFAULT 'created',
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.live_players (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  game_id uuid NOT NULL REFERENCES public.live_games(id) ON DELETE CASCADE,
  nickname text NOT NULL,
  avatar integer NOT NULL DEFAULT 0 CHECK (avatar BETWEEN 0 AND 19),
  player_token text NOT NULL UNIQUE,
  score integer NOT NULL DEFAULT 0,
  streak integer NOT NULL DEFAULT 0,
  last_ok boolean,
  last_pts integer NOT NULL DEFAULT 0,
  last_picked text,
  joined_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_live_players_unique_nick
  ON public.live_players (game_id, lower(nickname));

CREATE INDEX IF NOT EXISTS idx_live_players_score
  ON public.live_players (game_id, score DESC, joined_at ASC);

CREATE TABLE IF NOT EXISTS public.live_answers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  game_id uuid NOT NULL REFERENCES public.live_games(id) ON DELETE CASCADE,
  question_id uuid NOT NULL REFERENCES public.questions(id) ON DELETE CASCADE,
  question_index integer NOT NULL,
  player_id uuid NOT NULL REFERENCES public.live_players(id) ON DELETE CASCADE,
  option_id text NOT NULL,
  response_time_ms integer NOT NULL DEFAULT 0,
  is_correct boolean,
  points_earned integer NOT NULL DEFAULT 0,
  answered_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (game_id, question_index, player_id)
);

CREATE INDEX IF NOT EXISTS idx_live_answers_game_q
  ON public.live_answers (game_id, question_index);

-- 2. HELPER: BUMP REALTIME PULSE
CREATE OR REPLACE FUNCTION public.bump_live_game_pulse(p_pin text, p_event text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  INSERT INTO public.live_game_pulse (pin, version, last_event, updated_at)
  VALUES (p_pin, 1, p_event, now())
  ON CONFLICT (pin) DO UPDATE
    SET version = public.live_game_pulse.version + 1,
        last_event = EXCLUDED.last_event,
        updated_at = now();
END;
$$;

-- 3. HELPER: GENERATE UNIQUE 6-DIGIT PIN
CREATE OR REPLACE FUNCTION public.generate_live_pin()
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_pin text;
  v_try integer := 0;
BEGIN
  LOOP
    v_try := v_try + 1;
    v_pin := lpad((100000 + floor(random() * 900000)::integer)::text, 6, '0');
    EXIT WHEN NOT EXISTS (SELECT 1 FROM public.live_games WHERE pin = v_pin);
    IF v_try > 40 THEN
      RAISE EXCEPTION 'UNABLE_TO_ALLOCATE_PIN';
    END IF;
  END LOOP;
  RETURN v_pin;
END;
$$;

-- 4. HELPER: REVEAL QUESTION & COMPUTE BUZZIN SPEED + STREAK + DOUBLE POINTS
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
  v_is_double boolean := false;
  v_p public.live_players%ROWTYPE;
  v_a public.live_answers%ROWTYPE;
  v_ok boolean;
  v_streak integer;
  v_pts integer;
  v_speed_ratio numeric;
  v_base integer;
  v_time_ms numeric;
BEGIN
  SELECT * INTO v_game FROM public.live_games WHERE id = p_game_id FOR UPDATE;
  IF NOT FOUND OR v_game.phase <> 'question' THEN
    RETURN;
  END IF;

  v_total := coalesce(array_length(v_game.question_order, 1), 0);
  IF v_game.question_index < 0 OR v_game.question_index >= v_total THEN
    RETURN;
  END IF;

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
      updated_at = now()
  WHERE id = v_game.id;

  PERFORM public.bump_live_game_pulse(v_game.pin, 'reveal');
END;
$$;

-- 5. RPC: ROLE-SCOPED VIEW (HOST / DISPLAY / PLAYER)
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
  v_player_count integer;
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
  v_my_rank integer := NULL;
  v_now timestamptz := now();
BEGIN
  SELECT * INTO v_game FROM public.live_games WHERE pin = v_clean_pin;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'LIVE_GAME_NOT_FOUND';
  END IF;

  -- Auto-reveal when countdown timer expires
  IF v_game.phase = 'question' AND v_game.question_ends_at IS NOT NULL AND v_now >= v_game.question_ends_at THEN
    PERFORM public.live_reveal_locked(v_game.id);
    SELECT * INTO v_game FROM public.live_games WHERE id = v_game.id;
  END IF;

  v_total := coalesce(array_length(v_game.question_order, 1), 0);
  SELECT count(*) INTO v_player_count FROM public.live_players WHERE game_id = v_game.id;

  IF p_role <> 'player' THEN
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

    v_is_double := (
      v_game.double_points_every > 0
      AND (
        ((v_game.question_index + 1) % v_game.double_points_every = 0)
        OR (v_game.question_index + 1 = v_total)
      )
    );

    IF v_game.phase = 'reveal' THEN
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
      'dist', CASE WHEN v_game.phase = 'reveal' THEN v_dist ELSE NULL END
    );
  END IF;

  IF v_game.phase IN ('reveal', 'final') THEN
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

    SELECT rk INTO v_my_rank
    FROM (
      SELECT id, row_number() OVER (ORDER BY score DESC, joined_at ASC) AS rk
      FROM public.live_players
      WHERE game_id = v_game.id
    ) rr
    WHERE rr.id = v_player.id;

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
    'players', v_players,
    'question', v_question_json,
    'top', v_top,
    'me', v_me_json
  );
END;
$$;

-- 6. RPC: ADMIN CREATE LIVE GAME
CREATE OR REPLACE FUNCTION public.live_create_game(
  p_quiz_id uuid,
  p_title text DEFAULT NULL,
  p_question_count integer DEFAULT NULL,
  p_selection_mode text DEFAULT 'random_all',
  p_selected_variants text[] DEFAULT NULL,
  p_time_per_question integer DEFAULT 20,
  p_show_question_on_player boolean DEFAULT false,
  p_double_points_every integer DEFAULT 0
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_quiz public.quizzes%ROWTYPE;
  v_clean_variants text[];
  v_order uuid[];
  v_pin text;
  v_game public.live_games%ROWTYPE;
  v_mode text := coalesce(nullif(trim(p_selection_mode), ''), 'random_all');
  v_time integer := least(180, greatest(5, coalesce(p_time_per_question, 20)));
  v_dbl integer := greatest(0, coalesce(p_double_points_every, 0));
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'ADMIN_REQUIRED';
  END IF;

  SELECT * INTO v_quiz FROM public.quizzes WHERE id = p_quiz_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'QUIZ_NOT_FOUND';
  END IF;

  IF p_selected_variants IS NOT NULL THEN
    SELECT array_agg(DISTINCT trim(v)) INTO v_clean_variants
    FROM unnest(p_selected_variants) AS v
    WHERE trim(v) <> '';
  END IF;

  v_order := public.build_question_order(p_quiz_id, p_question_count, v_mode, v_clean_variants);
  IF coalesce(array_length(v_order, 1), 0) = 0 THEN
    RAISE EXCEPTION 'QUIZ_HAS_NO_QUESTIONS';
  END IF;

  v_pin := public.generate_live_pin();

  INSERT INTO public.live_games (
    pin, quiz_id, title, phase, question_order, question_index,
    question_time_sec, double_points_every, show_question_on_player,
    selected_variants, question_selection_mode, created_by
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
    v_clean_variants,
    v_mode,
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

-- 7. RPC: ADMIN HOST NEXT (START -> SHOW ANSWER -> NEXT -> FINAL)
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
          updated_at = v_now
      WHERE id = v_game.id;

      PERFORM public.bump_live_game_pulse(v_game.pin, 'question');
    ELSE
      UPDATE public.live_games
      SET phase = 'final',
          question_ends_at = NULL,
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

-- 8. RPC: PLAYER JOIN WITH 6-DIGIT PIN & AVATAR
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

  -- Seamless reconnect if token belongs to this game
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

-- 9. RPC: PLAYER SUBMIT ANSWER (AUTO-REVEALS WHEN ALL PLAYERS ANSWER!)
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

  SELECT * INTO v_game FROM public.live_games WHERE id = v_player.game_id FOR UPDATE;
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

  IF v_total_players > 0 AND v_answered >= v_total_players THEN
    PERFORM public.live_reveal_locked(v_game.id);
  ELSE
    PERFORM public.bump_live_game_pulse(v_game.pin, 'answer');
  END IF;

  RETURN public.live_get_view(v_game.pin, 'player', p_player_token);
END;
$$;

-- 10. RPC: ADMIN LIST LIVE GAMES
CREATE OR REPLACE FUNCTION public.live_list_games()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_result jsonb;
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'ADMIN_REQUIRED';
  END IF;

  SELECT coalesce(jsonb_agg(item ORDER BY created_at DESC), '[]'::jsonb)
  INTO v_result
  FROM (
    SELECT
      g.created_at,
      jsonb_build_object(
        'id', g.id,
        'pin', g.pin,
        'quiz_id', g.quiz_id,
        'title', g.title,
        'phase', g.phase,
        'question_index', g.question_index,
        'total_questions', coalesce(array_length(g.question_order, 1), 0),
        'player_count', (SELECT count(*) FROM public.live_players lp WHERE lp.game_id = g.id),
        'show_question_on_player', g.show_question_on_player,
        'question_time_sec', g.question_time_sec,
        'double_points_every', g.double_points_every,
        'created_at', g.created_at
      ) AS item
    FROM public.live_games g
    ORDER BY g.created_at DESC
    LIMIT 30
  ) sub;

  RETURN v_result;
END;
$$;

-- 11. RLS, GRANTS, AND REALTIME PUBLICATION
ALTER TABLE public.live_games ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.live_game_pulse ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.live_players ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.live_answers ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS admin_all_live_games ON public.live_games;
CREATE POLICY admin_all_live_games ON public.live_games
  FOR ALL TO authenticated USING (public.is_admin()) WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS admin_all_live_players ON public.live_players;
CREATE POLICY admin_all_live_players ON public.live_players
  FOR ALL TO authenticated USING (public.is_admin()) WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS admin_all_live_answers ON public.live_answers;
CREATE POLICY admin_all_live_answers ON public.live_answers
  FOR ALL TO authenticated USING (public.is_admin()) WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS public_read_live_pulse ON public.live_game_pulse;
CREATE POLICY public_read_live_pulse ON public.live_game_pulse
  FOR SELECT TO anon, authenticated USING (true);

DROP POLICY IF EXISTS admin_write_live_pulse ON public.live_game_pulse;
CREATE POLICY admin_write_live_pulse ON public.live_game_pulse
  FOR ALL TO authenticated USING (public.is_admin()) WITH CHECK (public.is_admin());

GRANT EXECUTE ON FUNCTION public.live_create_game(uuid, text, integer, text, text[], integer, boolean, integer) TO authenticated;
GRANT EXECUTE ON FUNCTION public.live_host_next(text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.live_list_games() TO authenticated;
GRANT EXECUTE ON FUNCTION public.live_join_player(text, text, integer, text) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.live_submit_answer(text, text) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.live_get_view(text, text, text) TO anon, authenticated;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'live_game_pulse'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.live_game_pulse;
  END IF;
END $$;

-- ============================================================================
-- CSPU Finals — Migration 008: Live Kahoot Arena 4-Second Auto-Advance
-- Safe, non-destructive upgrade for existing Supabase projects.
-- Automatically advances from reveal to the next question (or final podium)
-- after auto_advance_sec (default 4s) once all players answer or timer ends.
-- Run this script once in Supabase Dashboard / SQL Editor.
-- ============================================================================

-- 1. Add auto_advance_sec (default 4s) and reveal_ends_at to live_games
ALTER TABLE public.live_games
  ADD COLUMN IF NOT EXISTS auto_advance_sec integer NOT NULL DEFAULT 4 CHECK (auto_advance_sec BETWEEN 0 AND 30),
  ADD COLUMN IF NOT EXISTS reveal_ends_at timestamptz;

-- 2. Update live_reveal_locked to schedule reveal_ends_at = now() + auto_advance_sec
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
        WHEN coalesce(v_game.auto_advance_sec, 4) > 0
          THEN v_now + make_interval(secs => coalesce(v_game.auto_advance_sec, 4))
        ELSE NULL
      END,
      updated_at = v_now
  WHERE id = v_game.id;

  PERFORM public.bump_live_game_pulse(v_game.pin, 'reveal');
END;
$$;

-- 3. Atomic helper: advance from reveal -> next question (or final podium) once reveal_ends_at expires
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
    UPDATE public.live_games
    SET phase = 'final',
        question_ends_at = NULL,
        reveal_ends_at = NULL,
        updated_at = v_now
    WHERE id = v_game.id;

    PERFORM public.bump_live_game_pulse(v_game.pin, 'final');
  END IF;
END;
$$;

-- 4. Update live_host_next to clear reveal_ends_at when advancing manually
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
          updated_at = v_now
      WHERE id = v_game.id;

      PERFORM public.bump_live_game_pulse(v_game.pin, 'question');
    ELSE
      UPDATE public.live_games
      SET phase = 'final',
          question_ends_at = NULL,
          reveal_ends_at = NULL,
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

-- 5. Update live_get_view to auto-advance expired reveals AND return reveal_ends_at / auto_advance_sec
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
  v_player_count integer;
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
  v_my_rank integer := NULL;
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

  -- Auto-advance from reveal -> next question (or final podium) once reveal_ends_at expires
  IF v_game.phase = 'reveal' AND v_game.reveal_ends_at IS NOT NULL AND v_now >= v_game.reveal_ends_at THEN
    PERFORM public.live_advance_from_reveal_locked(v_game.id);
    SELECT * INTO v_game FROM public.live_games WHERE id = v_game.id;
  END IF;

  v_total := coalesce(array_length(v_game.question_order, 1), 0);
  SELECT count(*) INTO v_player_count FROM public.live_players WHERE game_id = v_game.id;

  IF p_role <> 'player' THEN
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

    v_is_double := (
      v_game.double_points_every > 0
      AND (
        ((v_game.question_index + 1) % v_game.double_points_every = 0)
        OR (v_game.question_index + 1 = v_total)
      )
    );

    IF v_game.phase = 'reveal' THEN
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
      'dist', CASE WHEN v_game.phase = 'reveal' THEN v_dist ELSE NULL END
    );
  END IF;

  IF v_game.phase IN ('reveal', 'final') THEN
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

    SELECT rk INTO v_my_rank
    FROM (
      SELECT id, row_number() OVER (ORDER BY score DESC, joined_at ASC) AS rk
      FROM public.live_players
      WHERE game_id = v_game.id
    ) rr
    WHERE rr.id = v_player.id;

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

-- 6. Drop old 8-arg live_create_game before replacing with 9-arg version (adds p_auto_advance_sec DEFAULT 4)
DROP FUNCTION IF EXISTS public.live_create_game(uuid, text, integer, text, text[], integer, boolean, integer);

CREATE OR REPLACE FUNCTION public.live_create_game(
  p_quiz_id uuid,
  p_title text DEFAULT NULL,
  p_question_count integer DEFAULT NULL,
  p_selection_mode text DEFAULT 'random_all',
  p_selected_variants text[] DEFAULT NULL,
  p_time_per_question integer DEFAULT 20,
  p_show_question_on_player boolean DEFAULT false,
  p_double_points_every integer DEFAULT 0,
  p_auto_advance_sec integer DEFAULT 4
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_quiz public.quizzes%ROWTYPE;
  v_clean_variants text[];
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

  IF p_selected_variants IS NOT NULL THEN
    SELECT array_agg(DISTINCT trim(v)) INTO v_clean_variants
    FROM unnest(p_selected_variants) AS v
    WHERE trim(v) <> '';
  END IF;

  v_order := public.build_question_order(p_quiz_id, p_question_count, v_mode, v_clean_variants);
  IF coalesce(array_length(v_order, 1), 0) = 0 THEN
    RAISE EXCEPTION 'QUIZ_HAS_NO_QUESTIONS';
  END IF;

  v_pin := public.generate_live_pin();

  INSERT INTO public.live_games (
    pin, quiz_id, title, phase, question_order, question_index,
    question_time_sec, double_points_every, show_question_on_player,
    auto_advance_sec, selected_variants, question_selection_mode, created_by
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

-- 7. Update live_list_games to include auto_advance_sec
CREATE OR REPLACE FUNCTION public.live_list_games()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_result jsonb;
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'ADMIN_REQUIRED';
  END IF;

  SELECT coalesce(jsonb_agg(item ORDER BY created_at DESC), '[]'::jsonb)
  INTO v_result
  FROM (
    SELECT
      g.created_at,
      jsonb_build_object(
        'id', g.id,
        'pin', g.pin,
        'quiz_id', g.quiz_id,
        'title', g.title,
        'phase', g.phase,
        'question_index', g.question_index,
        'total_questions', coalesce(array_length(g.question_order, 1), 0),
        'player_count', (SELECT count(*) FROM public.live_players lp WHERE lp.game_id = g.id),
        'show_question_on_player', g.show_question_on_player,
        'question_time_sec', g.question_time_sec,
        'double_points_every', g.double_points_every,
        'auto_advance_sec', coalesce(g.auto_advance_sec, 4),
        'created_at', g.created_at
      ) AS item
    FROM public.live_games g
    ORDER BY g.created_at DESC
    LIMIT 30
  ) sub;

  RETURN v_result;
END;
$$;

-- 8. Grants
GRANT EXECUTE ON FUNCTION public.live_create_game(uuid, text, integer, text, text[], integer, boolean, integer, integer) TO authenticated;
GRANT EXECUTE ON FUNCTION public.live_host_next(text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.live_list_games() TO authenticated;
GRANT EXECUTE ON FUNCTION public.live_get_view(text, text, text) TO anon, authenticated;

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
