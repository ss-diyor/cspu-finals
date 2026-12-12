-- ============================================================================
-- CSPU Finals — Migration 029: Student Profiles & Unified Results Cabinet
-- Safe, non-destructive upgrade for existing Supabase projects.
-- Run this script once in Supabase Dashboard / SQL Editor.
--
-- Architecture:
-- - Dedicated Student Passport (Student ID + 4-6 digit salted SHA-256 PIN),
--   completely isolated from auth.users (admin-only) and zero SMTP/email limits.
-- - Hybrid Option C: Supports both Admin Roster activation AND Student
--   self-registration with full admin visibility, verification, PIN reset,
--   and suspension controls.
-- - Links OTP Exams (session_participants), Open Practice (open_practice_runs),
--   Live Arena (live_players), and QR Certificates (issued_certificates) into
--   a single personal dashboard at /profile.
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- 1. Student Profiles Table (zero direct anon access; admin manages all rows)
CREATE TABLE IF NOT EXISTS public.student_profiles (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  student_code text NOT NULL UNIQUE,
  full_name text NOT NULL,
  group_id uuid REFERENCES public.groups(id) ON DELETE SET NULL,
  group_name_snapshot text NOT NULL DEFAULT '',
  roster_student_id uuid UNIQUE REFERENCES public.group_roster_students(id) ON DELETE SET NULL,
  source text NOT NULL DEFAULT 'self' CHECK (source IN ('roster', 'self')),
  pin_salt text,
  pin_hash text,
  is_active boolean NOT NULL DEFAULT true,
  last_login_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_student_profiles_group
  ON public.student_profiles (group_id, full_name);

CREATE INDEX IF NOT EXISTS idx_student_profiles_source_created
  ON public.student_profiles (source, created_at DESC);

ALTER TABLE public.student_profiles ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS student_profiles_admin_all ON public.student_profiles;
CREATE POLICY student_profiles_admin_all ON public.student_profiles
  FOR ALL TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

REVOKE ALL ON TABLE public.student_profiles FROM anon;

-- 2. Hashed 90-Day Student Sessions (zero direct client table access)
CREATE TABLE IF NOT EXISTS public.student_sessions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  student_id uuid NOT NULL REFERENCES public.student_profiles(id) ON DELETE CASCADE,
  token_hash text NOT NULL UNIQUE,
  device_label text NOT NULL DEFAULT 'Browser',
  expires_at timestamptz NOT NULL,
  last_used_at timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_student_sessions_student
  ON public.student_sessions (student_id, expires_at DESC);

ALTER TABLE public.student_sessions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.student_sessions FROM anon, authenticated;

-- 3. Non-Destructive Student Foreign Keys on OTP, Open Practice & Live Arena
ALTER TABLE public.session_participants
  ADD COLUMN IF NOT EXISTS student_profile_id uuid REFERENCES public.student_profiles(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_session_participants_student_profile
  ON public.session_participants (student_profile_id, joined_at DESC)
  WHERE student_profile_id IS NOT NULL;

ALTER TABLE public.open_practice_runs
  ADD COLUMN IF NOT EXISTS student_profile_id uuid REFERENCES public.student_profiles(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_open_practice_runs_student_profile
  ON public.open_practice_runs (student_profile_id, created_at DESC)
  WHERE student_profile_id IS NOT NULL;

ALTER TABLE public.live_players
  ADD COLUMN IF NOT EXISTS student_profile_id uuid REFERENCES public.student_profiles(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_live_players_student_profile
  ON public.live_players (student_profile_id, joined_at DESC)
  WHERE student_profile_id IS NOT NULL;

-- ============================================================================
-- Helper: Normalize Student Code (uppercase, compact alphanumeric + - / _)
-- ============================================================================
CREATE OR REPLACE FUNCTION public.normalize_student_code(p_raw text)
RETURNS text
LANGUAGE sql
IMMUTABLE
AS $$
  SELECT upper(regexp_replace(trim(coalesce(p_raw, '')), '\s+', '', 'g'));
$$;

-- Helper: Resolve active student_profile row from raw session token (internal)
CREATE OR REPLACE FUNCTION public._resolve_student_from_token(p_session_token text)
RETURNS public.student_profiles
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_clean text := trim(coalesce(p_session_token, ''));
  v_hash text;
  v_sess public.student_sessions%ROWTYPE;
  v_student public.student_profiles%ROWTYPE;
BEGIN
  IF length(v_clean) < 32 OR length(v_clean) > 128 THEN
    RETURN NULL;
  END IF;

  v_hash := encode(digest(v_clean, 'sha256'), 'hex');

  SELECT * INTO v_sess
  FROM public.student_sessions
  WHERE token_hash = v_hash
    AND expires_at > now()
  LIMIT 1;

  IF NOT FOUND THEN
    RETURN NULL;
  END IF;

  SELECT * INTO v_student
  FROM public.student_profiles
  WHERE id = v_sess.student_id
    AND is_active IS TRUE
  LIMIT 1;

  IF NOT FOUND THEN
    RETURN NULL;
  END IF;

  UPDATE public.student_sessions
  SET last_used_at = now()
  WHERE id = v_sess.id;

  RETURN v_student;
END;
$$;

REVOKE ALL ON FUNCTION public._resolve_student_from_token(text) FROM PUBLIC, anon, authenticated;

-- ============================================================================
-- Public RPC: Active non-archived groups for student registration dropdown
-- ============================================================================
CREATE OR REPLACE FUNCTION public.list_public_groups_for_student()
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT coalesce(
    jsonb_agg(
      jsonb_build_object(
        'id', g.id,
        'name', g.name,
        'code', g.code,
        'subject', g.subject
      )
      ORDER BY g.name ASC
    ),
    '[]'::jsonb
  )
  FROM public.groups g
  WHERE g.is_archived IS FALSE;
$$;

GRANT EXECUTE ON FUNCTION public.list_public_groups_for_student() TO anon, authenticated;

-- ============================================================================
-- Public RPC: Lookup Student Code before Login / Activation / Registration
-- ============================================================================
CREATE OR REPLACE FUNCTION public.student_lookup_code(p_student_code text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_code text := public.normalize_student_code(p_student_code);
  v_prof public.student_profiles%ROWTYPE;
  v_roster public.group_roster_students%ROWTYPE;
  v_group_name text := '';
BEGIN
  IF to_regprocedure('public.rate_limit_consume(text,text,integer,integer)') IS NOT NULL
     AND to_regprocedure('public.get_client_ip()') IS NOT NULL THEN
    PERFORM public.rate_limit_consume('student_lookup', public.get_client_ip(), 35, 300);
  END IF;

  IF length(v_code) < 3 OR length(v_code) > 32 THEN
    RAISE EXCEPTION 'INVALID_STUDENT_CODE';
  END IF;

  SELECT * INTO v_prof
  FROM public.student_profiles
  WHERE student_code = v_code
  LIMIT 1;

  IF FOUND THEN
    SELECT coalesce(g.name, v_prof.group_name_snapshot, '')
    INTO v_group_name
    FROM public.groups g
    WHERE g.id = v_prof.group_id;

    IF v_prof.is_active IS NOT TRUE THEN
      RETURN jsonb_build_object(
        'status', 'suspended',
        'student_code', v_prof.student_code
      );
    END IF;

    IF v_prof.pin_hash IS NULL THEN
      RETURN jsonb_build_object(
        'status', 'needs_pin',
        'student_code', v_prof.student_code,
        'full_name', v_prof.full_name,
        'group_id', v_prof.group_id,
        'group_name', coalesce(v_group_name, v_prof.group_name_snapshot, ''),
        'source', v_prof.source
      );
    END IF;

    RETURN jsonb_build_object(
      'status', 'login_ready',
      'student_code', v_prof.student_code,
      'full_name', v_prof.full_name,
      'group_name', coalesce(v_group_name, v_prof.group_name_snapshot, ''),
      'source', v_prof.source
    );
  END IF;

  -- Check if code exists in admin's permanent group_roster_students
  SELECT * INTO v_roster
  FROM public.group_roster_students r
  WHERE public.normalize_student_code(r.student_identifier) = v_code
  LIMIT 1;

  IF FOUND THEN
    SELECT coalesce(g.name, '') INTO v_group_name
    FROM public.groups g
    WHERE g.id = v_roster.group_id;

    RETURN jsonb_build_object(
      'status', 'roster_ready',
      'student_code', v_code,
      'full_name', v_roster.full_name,
      'group_id', v_roster.group_id,
      'group_name', coalesce(v_group_name, ''),
      'source', 'roster'
    );
  END IF;

  RETURN jsonb_build_object(
    'status', 'available',
    'student_code', v_code
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.student_lookup_code(text) TO anon, authenticated;

-- ============================================================================
-- Public RPC: Register Self-Service Profile OR Activate Roster Profile with PIN
-- ============================================================================
CREATE OR REPLACE FUNCTION public.student_register_or_activate(
  p_student_code text,
  p_pin text,
  p_full_name text DEFAULT NULL,
  p_group_id uuid DEFAULT NULL,
  p_device_label text DEFAULT 'Browser'
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_code text := public.normalize_student_code(p_student_code);
  v_pin text := trim(coalesce(p_pin, ''));
  v_name text := left(trim(coalesce(p_full_name, '')), 120);
  v_label text := left(coalesce(nullif(trim(p_device_label), ''), 'Browser'), 120);
  v_salt text;
  v_hash text;
  v_token text;
  v_token_hash text;
  v_prof public.student_profiles%ROWTYPE;
  v_roster public.group_roster_students%ROWTYPE;
  v_group public.groups%ROWTYPE;
  v_group_id uuid := NULL;
  v_group_name text := '';
BEGIN
  IF to_regprocedure('public.rate_limit_consume(text,text,integer,integer)') IS NOT NULL
     AND to_regprocedure('public.get_client_ip()') IS NOT NULL THEN
    PERFORM public.rate_limit_consume('student_register', public.get_client_ip(), 14, 600);
  END IF;

  IF length(v_code) < 3 OR length(v_code) > 32 OR v_code !~ '^[A-Z0-9._-]+$' THEN
    RAISE EXCEPTION 'INVALID_STUDENT_CODE';
  END IF;

  IF v_pin !~ '^[0-9]{4,6}$' THEN
    RAISE EXCEPTION 'INVALID_STUDENT_PIN';
  END IF;

  v_salt := encode(gen_random_bytes(16), 'hex');
  v_hash := encode(digest(v_salt || ':' || v_pin, 'sha256'), 'hex');

  SELECT * INTO v_prof
  FROM public.student_profiles
  WHERE student_code = v_code
  LIMIT 1;

  IF FOUND THEN
    IF v_prof.is_active IS NOT TRUE THEN
      RAISE EXCEPTION 'STUDENT_SUSPENDED';
    END IF;
    IF v_prof.pin_hash IS NOT NULL THEN
      RAISE EXCEPTION 'STUDENT_CODE_TAKEN';
    END IF;

    UPDATE public.student_profiles
    SET pin_salt = v_salt,
        pin_hash = v_hash,
        full_name = CASE WHEN length(v_name) >= 2 THEN v_name ELSE full_name END,
        last_login_at = now(),
        updated_at = now()
    WHERE id = v_prof.id
    RETURNING * INTO v_prof;
  ELSE
    -- Check permanent roster first (activates as 'roster' automatically)
    SELECT * INTO v_roster
    FROM public.group_roster_students r
    WHERE public.normalize_student_code(r.student_identifier) = v_code
    LIMIT 1;

    IF FOUND THEN
      SELECT * INTO v_group FROM public.groups WHERE id = v_roster.group_id;
      v_group_id := v_roster.group_id;
      v_group_name := coalesce(v_group.name, '');

      INSERT INTO public.student_profiles (
        student_code, full_name, group_id, group_name_snapshot,
        roster_student_id, source, pin_salt, pin_hash, is_active, last_login_at
      )
      VALUES (
        v_code,
        CASE WHEN length(v_name) >= 2 THEN v_name ELSE v_roster.full_name END,
        v_group_id,
        v_group_name,
        v_roster.id,
        'roster',
        v_salt,
        v_hash,
        true,
        now()
      )
      RETURNING * INTO v_prof;
    ELSE
      -- Self-registration (Option C)
      IF length(v_name) < 2 THEN
        RAISE EXCEPTION 'INVALID_STUDENT_NAME';
      END IF;

      IF p_group_id IS NOT NULL THEN
        SELECT * INTO v_group FROM public.groups WHERE id = p_group_id AND is_archived IS FALSE;
        IF FOUND THEN
          v_group_id := v_group.id;
          v_group_name := v_group.name;
        END IF;
      END IF;

      INSERT INTO public.student_profiles (
        student_code, full_name, group_id, group_name_snapshot,
        roster_student_id, source, pin_salt, pin_hash, is_active, last_login_at
      )
      VALUES (
        v_code, v_name, v_group_id, v_group_name,
        NULL, 'self', v_salt, v_hash, true, now()
      )
      RETURNING * INTO v_prof;
    END IF;
  END IF;

  -- Create 90-day hashed student session
  v_token := encode(gen_random_bytes(32), 'hex');
  v_token_hash := encode(digest(v_token, 'sha256'), 'hex');

  INSERT INTO public.student_sessions (student_id, token_hash, device_label, expires_at)
  VALUES (v_prof.id, v_token_hash, v_label, now() + interval '90 days');

  SELECT coalesce(g.name, v_prof.group_name_snapshot, '')
  INTO v_group_name
  FROM public.groups g
  WHERE g.id = v_prof.group_id;

  RETURN jsonb_build_object(
    'token', v_token,
    'profile', jsonb_build_object(
      'id', v_prof.id,
      'student_code', v_prof.student_code,
      'full_name', v_prof.full_name,
      'group_id', v_prof.group_id,
      'group_name', coalesce(v_group_name, v_prof.group_name_snapshot, ''),
      'source', v_prof.source,
      'created_at', v_prof.created_at,
      'last_login_at', v_prof.last_login_at
    )
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.student_register_or_activate(text, text, text, uuid, text) TO anon, authenticated;

-- ============================================================================
-- Public RPC: Sign In with Student Code + PIN
-- ============================================================================
CREATE OR REPLACE FUNCTION public.student_login_with_pin(
  p_student_code text,
  p_pin text,
  p_device_label text DEFAULT 'Browser'
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_code text := public.normalize_student_code(p_student_code);
  v_pin text := trim(coalesce(p_pin, ''));
  v_label text := left(coalesce(nullif(trim(p_device_label), ''), 'Browser'), 120);
  v_prof public.student_profiles%ROWTYPE;
  v_token text;
  v_token_hash text;
  v_group_name text := '';
BEGIN
  IF to_regprocedure('public.rate_limit_consume(text,text,integer,integer)') IS NOT NULL
     AND to_regprocedure('public.get_client_ip()') IS NOT NULL THEN
    PERFORM public.rate_limit_consume('student_login', public.get_client_ip(), 18, 300);
  END IF;

  SELECT * INTO v_prof
  FROM public.student_profiles
  WHERE student_code = v_code
  LIMIT 1;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'STUDENT_NOT_FOUND';
  END IF;

  IF v_prof.is_active IS NOT TRUE THEN
    RAISE EXCEPTION 'STUDENT_SUSPENDED';
  END IF;

  IF v_prof.pin_hash IS NULL THEN
    RAISE EXCEPTION 'STUDENT_PIN_NOT_SET';
  END IF;

  IF encode(digest(coalesce(v_prof.pin_salt, '') || ':' || v_pin, 'sha256'), 'hex') <> v_prof.pin_hash THEN
    RAISE EXCEPTION 'STUDENT_INVALID_PIN';
  END IF;

  UPDATE public.student_profiles
  SET last_login_at = now(), updated_at = now()
  WHERE id = v_prof.id
  RETURNING * INTO v_prof;

  DELETE FROM public.student_sessions
  WHERE student_id = v_prof.id AND expires_at <= now();

  v_token := encode(gen_random_bytes(32), 'hex');
  v_token_hash := encode(digest(v_token, 'sha256'), 'hex');

  INSERT INTO public.student_sessions (student_id, token_hash, device_label, expires_at)
  VALUES (v_prof.id, v_token_hash, v_label, now() + interval '90 days');

  SELECT coalesce(g.name, v_prof.group_name_snapshot, '')
  INTO v_group_name
  FROM public.groups g
  WHERE g.id = v_prof.group_id;

  RETURN jsonb_build_object(
    'token', v_token,
    'profile', jsonb_build_object(
      'id', v_prof.id,
      'student_code', v_prof.student_code,
      'full_name', v_prof.full_name,
      'group_id', v_prof.group_id,
      'group_name', coalesce(v_group_name, v_prof.group_name_snapshot, ''),
      'source', v_prof.source,
      'created_at', v_prof.created_at,
      'last_login_at', v_prof.last_login_at
    )
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.student_login_with_pin(text, text, text) TO anon, authenticated;

-- ============================================================================
-- Public RPC: Sign Out & Change PIN
-- ============================================================================
CREATE OR REPLACE FUNCTION public.student_logout(p_session_token text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_clean text := trim(coalesce(p_session_token, ''));
BEGIN
  IF length(v_clean) < 32 THEN
    RETURN;
  END IF;
  DELETE FROM public.student_sessions
  WHERE token_hash = encode(digest(v_clean, 'sha256'), 'hex');
END;
$$;

GRANT EXECUTE ON FUNCTION public.student_logout(text) TO anon, authenticated;

CREATE OR REPLACE FUNCTION public.student_change_pin(
  p_session_token text,
  p_current_pin text,
  p_new_pin text
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_student public.student_profiles%ROWTYPE;
  v_curr text := trim(coalesce(p_current_pin, ''));
  v_next text := trim(coalesce(p_new_pin, ''));
  v_salt text;
  v_hash text;
BEGIN
  v_student := public._resolve_student_from_token(p_session_token);
  IF v_student.id IS NULL THEN
    RAISE EXCEPTION 'STUDENT_SESSION_EXPIRED';
  END IF;

  IF v_next !~ '^[0-9]{4,6}$' THEN
    RAISE EXCEPTION 'INVALID_STUDENT_PIN';
  END IF;

  IF v_student.pin_hash IS NOT NULL
     AND encode(digest(coalesce(v_student.pin_salt, '') || ':' || v_curr, 'sha256'), 'hex') <> v_student.pin_hash THEN
    RAISE EXCEPTION 'STUDENT_INVALID_PIN';
  END IF;

  v_salt := encode(gen_random_bytes(16), 'hex');
  v_hash := encode(digest(v_salt || ':' || v_next, 'sha256'), 'hex');

  UPDATE public.student_profiles
  SET pin_salt = v_salt, pin_hash = v_hash, updated_at = now()
  WHERE id = v_student.id;
END;
$$;

GRANT EXECUTE ON FUNCTION public.student_change_pin(text, text, text) TO anon, authenticated;

-- ============================================================================
-- Public RPC: Cryptographically Verified Link of OTP / Live Arena Activity
-- ============================================================================
CREATE OR REPLACE FUNCTION public.attach_student_activity(
  p_session_token text,
  p_kind text,
  p_target_id uuid,
  p_access_token text
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_student public.student_profiles%ROWTYPE;
  v_kind text := lower(trim(coalesce(p_kind, '')));
  v_tok text := trim(coalesce(p_access_token, ''));
  v_updated integer := 0;
BEGIN
  v_student := public._resolve_student_from_token(p_session_token);
  IF v_student.id IS NULL OR p_target_id IS NULL OR v_tok = '' THEN
    RETURN false;
  END IF;

  IF v_kind = 'otp' THEN
    UPDATE public.session_participants
    SET student_profile_id = v_student.id
    WHERE id = p_target_id
      AND access_token = v_tok;
    GET DIAGNOSTICS v_updated = ROW_COUNT;
    RETURN v_updated > 0;
  ELSIF v_kind = 'live' THEN
    UPDATE public.live_players
    SET student_profile_id = v_student.id
    WHERE id = p_target_id
      AND player_token = v_tok;
    GET DIAGNOSTICS v_updated = ROW_COUNT;
    RETURN v_updated > 0;
  END IF;

  RETURN false;
END;
$$;

GRANT EXECUTE ON FUNCTION public.attach_student_activity(text, text, uuid, text) TO anon, authenticated;

-- ============================================================================
-- Public RPC: Record Open Practice Run (with optional Student Profile link)
-- ============================================================================
CREATE OR REPLACE FUNCTION public.record_open_practice_run_v2(
  p_quiz_id uuid,
  p_quiz_title text,
  p_quiz_subject text DEFAULT '',
  p_total_questions integer DEFAULT 1,
  p_answered_count integer DEFAULT 0,
  p_correct_count integer DEFAULT 0,
  p_elapsed_sec integer DEFAULT 0,
  p_timed boolean DEFAULT false,
  p_is_retry_wrong boolean DEFAULT false,
  p_selected_variants text[] DEFAULT NULL,
  p_student_session_token text DEFAULT NULL
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_total integer;
  v_answered integer;
  v_correct integer;
  v_elapsed integer;
  v_acc integer;
  v_title text;
  v_subject text;
  v_valid_quiz uuid;
  v_student public.student_profiles%ROWTYPE;
  v_student_id uuid := NULL;
BEGIN
  v_total := greatest(1, least(coalesce(p_total_questions, 1), 5000));
  v_answered := greatest(0, least(coalesce(p_answered_count, 0), v_total));
  v_correct := greatest(0, least(coalesce(p_correct_count, 0), v_answered));
  v_elapsed := greatest(0, least(coalesce(p_elapsed_sec, 0), 86400));
  v_acc := CASE WHEN v_total > 0 THEN round((v_correct::numeric / v_total::numeric) * 100)::integer ELSE 0 END;

  v_title := left(coalesce(nullif(trim(p_quiz_title), ''), 'Untitled Quiz'), 240);
  v_subject := left(coalesce(trim(p_quiz_subject), ''), 160);
  v_valid_quiz := NULL;

  IF p_quiz_id IS NOT NULL THEN
    SELECT q.id, left(q.title, 240), left(coalesce(q.subject, ''), 160)
    INTO v_valid_quiz, v_title, v_subject
    FROM public.quizzes q
    WHERE q.id = p_quiz_id AND q.is_public = true
    LIMIT 1;
  END IF;

  IF v_answered = 0 THEN
    RETURN;
  END IF;

  IF p_student_session_token IS NOT NULL AND length(trim(p_student_session_token)) >= 32 THEN
    v_student := public._resolve_student_from_token(p_student_session_token);
    v_student_id := v_student.id;
  END IF;

  INSERT INTO public.open_practice_runs (
    quiz_id, quiz_title, quiz_subject,
    total_questions, answered_count, correct_count, accuracy_pct,
    elapsed_sec, timed, is_retry_wrong, selected_variants, student_profile_id
  )
  VALUES (
    v_valid_quiz, v_title, v_subject,
    v_total, v_answered, v_correct, v_acc,
    v_elapsed, coalesce(p_timed, false), coalesce(p_is_retry_wrong, false),
    p_selected_variants, v_student_id
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.record_open_practice_run_v2(
  uuid, text, text, integer, integer, integer, integer, boolean, boolean, text[], text
) TO anon, authenticated;

-- ============================================================================
-- Public RPC: Unified Student Dashboard (OTP + Open Practice + Live + Certs)
-- ============================================================================
CREATE OR REPLACE FUNCTION public.get_student_dashboard(p_session_token text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_student public.student_profiles%ROWTYPE;
  v_group_name text := '';
  v_otp jsonb := '[]'::jsonb;
  v_practice jsonb := '[]'::jsonb;
  v_live jsonb := '[]'::jsonb;
  v_certs jsonb := '[]'::jsonb;
  v_otp_count integer := 0;
  v_otp_avg integer := 0;
  v_prac_count integer := 0;
  v_prac_q integer := 0;
  v_prac_avg integer := 0;
  v_live_count integer := 0;
  v_live_podiums integer := 0;
  v_live_best integer := 0;
  v_certs_count integer := 0;
BEGIN
  v_student := public._resolve_student_from_token(p_session_token);
  IF v_student.id IS NULL THEN
    RETURN jsonb_build_object('authenticated', false);
  END IF;

  SELECT coalesce(g.name, v_student.group_name_snapshot, '')
  INTO v_group_name
  FROM public.groups g
  WHERE g.id = v_student.group_id;

  -- 1. OTP Exam History (direct profile link + retroactive unlinked Student ID match)
  WITH otp_rows AS (
    SELECT
      sp.id AS participant_id,
      sp.session_id,
      qs.title AS session_title,
      coalesce(q.title, qs.title) AS quiz_title,
      coalesce(q.subject, '') AS quiz_subject,
      coalesce(g.name, '') AS group_name,
      qs.mode,
      qs.status,
      greatest(
        coalesce(array_length(sp.question_order, 1), 0),
        coalesce(array_length(qs.question_order, 1), 0),
        count(a.id)::integer
      ) AS total_questions,
      count(a.id)::integer AS answered_count,
      count(a.id) FILTER (WHERE a.is_correct IS TRUE)::integer AS correct_count,
      coalesce(sum(a.points_earned), 0)::integer AS total_points,
      sp.joined_at
    FROM public.session_participants sp
    JOIN public.quiz_sessions qs ON qs.id = sp.session_id
    LEFT JOIN public.quizzes q ON q.id = qs.quiz_id
    LEFT JOIN public.groups g ON g.id = sp.group_id
    LEFT JOIN public.answers a ON a.participant_id = sp.id AND a.session_id = sp.session_id
    WHERE sp.student_profile_id = v_student.id
       OR (
         sp.student_profile_id IS NULL
         AND public.normalize_student_code(sp.student_identifier) = v_student.student_code
       )
    GROUP BY sp.id, sp.session_id, qs.title, q.title, q.subject, g.name, qs.mode, qs.status, sp.question_order, qs.question_order, sp.joined_at
    ORDER BY sp.joined_at DESC
    LIMIT 40
  ),
  otp_scored AS (
    SELECT
      *,
      CASE
        WHEN total_questions > 0 THEN round((correct_count::numeric / total_questions::numeric) * 100)::integer
        ELSE 0
      END AS accuracy_pct
    FROM otp_rows
  )
  SELECT
    coalesce(jsonb_agg(to_jsonb(o) ORDER BY o.joined_at DESC), '[]'::jsonb),
    count(*)::integer,
    coalesce(round(avg(o.accuracy_pct))::integer, 0)
  INTO v_otp, v_otp_count, v_otp_avg
  FROM otp_scored o;

  -- 2. Open Practice History
  WITH prac_rows AS (
    SELECT
      r.id,
      r.quiz_id,
      r.quiz_title,
      r.quiz_subject,
      r.total_questions,
      r.answered_count,
      r.correct_count,
      r.accuracy_pct,
      r.elapsed_sec,
      r.timed,
      r.is_retry_wrong,
      r.created_at
    FROM public.open_practice_runs r
    WHERE r.student_profile_id = v_student.id
    ORDER BY r.created_at DESC
    LIMIT 60
  )
  SELECT
    coalesce(jsonb_agg(to_jsonb(p) ORDER BY p.created_at DESC), '[]'::jsonb),
    count(*)::integer,
    coalesce(sum(p.answered_count), 0)::integer,
    coalesce(round(avg(p.accuracy_pct))::integer, 0)
  INTO v_practice, v_prac_count, v_prac_q, v_prac_avg
  FROM prac_rows p;

  -- 3. Live Arena (Kahoot) History with real per-game rank
  WITH live_ranked AS (
    SELECT
      lp.id AS player_id,
      lp.game_id,
      lg.title AS game_title,
      coalesce(q.subject, '') AS quiz_subject,
      lp.nickname,
      lp.score,
      lg.phase,
      lp.joined_at,
      (
        SELECT count(*)::integer + 1
        FROM public.live_players other
        WHERE other.game_id = lp.game_id
          AND (other.score > lp.score OR (other.score = lp.score AND other.joined_at < lp.joined_at))
      ) AS rank,
      (
        SELECT count(*)::integer
        FROM public.live_players allp
        WHERE allp.game_id = lp.game_id
      ) AS total_players,
      (
        SELECT count(*)::integer
        FROM public.live_answers la
        WHERE la.player_id = lp.id AND la.game_id = lp.game_id
      ) AS answered_count,
      (
        SELECT count(*)::integer
        FROM public.live_answers la
        WHERE la.player_id = lp.id AND la.game_id = lp.game_id AND la.is_correct IS TRUE
      ) AS correct_count
    FROM public.live_players lp
    JOIN public.live_games lg ON lg.id = lp.game_id
    LEFT JOIN public.quizzes q ON q.id = lg.quiz_id
    WHERE lp.student_profile_id = v_student.id
    ORDER BY lp.joined_at DESC
    LIMIT 40
  ),
  live_scored AS (
    SELECT
      *,
      CASE
        WHEN answered_count > 0 THEN round((correct_count::numeric / answered_count::numeric) * 100)::integer
        ELSE 0
      END AS accuracy_pct
    FROM live_ranked
  )
  SELECT
    coalesce(jsonb_agg(to_jsonb(l) ORDER BY l.joined_at DESC), '[]'::jsonb),
    count(*)::integer,
    count(*) FILTER (WHERE l.rank <= 3 AND l.score > 0)::integer,
    coalesce(max(l.score), 0)::integer
  INTO v_live, v_live_count, v_live_podiums, v_live_best
  FROM live_scored l;

  -- 4. Valid Certificates matching student name (if migration_027 is installed)
  IF to_regclass('public.issued_certificates') IS NOT NULL THEN
    WITH cert_rows AS (
      SELECT
        c.serial,
        c.template,
        c.place,
        c.subject,
        c.score,
        c.grade,
        c.issue_date,
        c.group_name,
        c.created_at
      FROM public.issued_certificates c
      WHERE c.status = 'valid'
        AND lower(trim(c.recipient_name)) = lower(trim(v_student.full_name))
      ORDER BY c.created_at DESC
      LIMIT 25
    )
    SELECT
      coalesce(jsonb_agg(to_jsonb(cr) ORDER BY cr.created_at DESC), '[]'::jsonb),
      count(*)::integer
    INTO v_certs, v_certs_count
    FROM cert_rows cr;
  END IF;

  RETURN jsonb_build_object(
    'authenticated', true,
    'profile', jsonb_build_object(
      'id', v_student.id,
      'student_code', v_student.student_code,
      'full_name', v_student.full_name,
      'group_id', v_student.group_id,
      'group_name', coalesce(v_group_name, v_student.group_name_snapshot, ''),
      'source', v_student.source,
      'created_at', v_student.created_at,
      'last_login_at', v_student.last_login_at
    ),
    'summary', jsonb_build_object(
      'otp_count', v_otp_count,
      'otp_avg_accuracy', v_otp_avg,
      'practice_count', v_prac_count,
      'practice_questions', v_prac_q,
      'practice_avg_accuracy', v_prac_avg,
      'live_count', v_live_count,
      'live_podiums', v_live_podiums,
      'live_best_score', v_live_best,
      'certificates_count', v_certs_count
    ),
    'otp_history', v_otp,
    'practice_history', v_practice,
    'live_history', v_live,
    'certificates', v_certs
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.get_student_dashboard(text) TO anon, authenticated;

-- ============================================================================
-- Admin RPCs: Full Visibility & Control over ALL Roster + Self-Registered Students
-- ============================================================================
CREATE OR REPLACE FUNCTION public.admin_list_student_profiles()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'ADMIN_ACCESS_DENIED';
  END IF;

  RETURN (
    SELECT coalesce(
      jsonb_agg(
        jsonb_build_object(
          'id', sp.id,
          'student_code', sp.student_code,
          'full_name', sp.full_name,
          'group_id', sp.group_id,
          'group_name', coalesce(g.name, sp.group_name_snapshot, ''),
          'group_code', coalesce(g.code, ''),
          'source', sp.source,
          'has_pin', (sp.pin_hash IS NOT NULL),
          'is_active', sp.is_active,
          'last_login_at', sp.last_login_at,
          'created_at', sp.created_at,
          'otp_count', (
            SELECT count(*)::integer FROM public.session_participants p
            WHERE p.student_profile_id = sp.id
               OR (p.student_profile_id IS NULL AND public.normalize_student_code(p.student_identifier) = sp.student_code)
          ),
          'practice_count', (
            SELECT count(*)::integer FROM public.open_practice_runs pr
            WHERE pr.student_profile_id = sp.id
          ),
          'live_count', (
            SELECT count(*)::integer FROM public.live_players lp
            WHERE lp.student_profile_id = sp.id
          )
        )
        ORDER BY sp.created_at DESC
      ),
      '[]'::jsonb
    )
    FROM public.student_profiles sp
    LEFT JOIN public.groups g ON g.id = sp.group_id
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.admin_list_student_profiles() TO authenticated;

CREATE OR REPLACE FUNCTION public.admin_sync_roster_to_student_profiles(
  p_group_id uuid DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_row record;
  v_code text;
  v_seq integer;
  v_created integer := 0;
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'ADMIN_ACCESS_DENIED';
  END IF;

  FOR v_row IN
    SELECT r.id AS roster_id, r.group_id, r.full_name, r.student_identifier, g.name AS group_name, g.code AS group_code
    FROM public.group_roster_students r
    JOIN public.groups g ON g.id = r.group_id
    WHERE (p_group_id IS NULL OR r.group_id = p_group_id)
      AND NOT EXISTS (
        SELECT 1 FROM public.student_profiles sp WHERE sp.roster_student_id = r.id
      )
    ORDER BY g.code ASC, r.full_name ASC
  LOOP
    v_code := public.normalize_student_code(v_row.student_identifier);
    IF length(v_code) < 3 OR v_code !~ '^[A-Z0-9._-]+$' THEN
      v_seq := 1;
      LOOP
        v_code := public.normalize_student_code(
          coalesce(nullif(regexp_replace(v_row.group_code, '[^A-Za-z0-9]', '', 'g'), ''), 'ST')
          || '-' || lpad(v_seq::text, 2, '0')
        );
        EXIT WHEN NOT EXISTS (SELECT 1 FROM public.student_profiles WHERE student_code = v_code);
        v_seq := v_seq + 1;
      END LOOP;

      UPDATE public.group_roster_students
      SET student_identifier = v_code
      WHERE id = v_row.roster_id;
    END IF;

    IF NOT EXISTS (SELECT 1 FROM public.student_profiles WHERE student_code = v_code) THEN
      INSERT INTO public.student_profiles (
        student_code, full_name, group_id, group_name_snapshot,
        roster_student_id, source, is_active
      )
      VALUES (
        v_code, v_row.full_name, v_row.group_id, coalesce(v_row.group_name, ''),
        v_row.roster_id, 'roster', true
      );
      v_created := v_created + 1;
    END IF;
  END LOOP;

  RETURN jsonb_build_object('created_count', v_created);
END;
$$;

GRANT EXECUTE ON FUNCTION public.admin_sync_roster_to_student_profiles(uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.admin_reset_student_pin(
  p_student_id uuid,
  p_new_pin text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_pin text := trim(coalesce(p_new_pin, ''));
  v_salt text;
  v_hash text;
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'ADMIN_ACCESS_DENIED';
  END IF;

  IF v_pin = '' THEN
    UPDATE public.student_profiles
    SET pin_salt = NULL, pin_hash = NULL, updated_at = now()
    WHERE id = p_student_id;

    DELETE FROM public.student_sessions WHERE student_id = p_student_id;
    RETURN jsonb_build_object('has_pin', false);
  END IF;

  IF v_pin !~ '^[0-9]{4,6}$' THEN
    RAISE EXCEPTION 'INVALID_STUDENT_PIN';
  END IF;

  v_salt := encode(gen_random_bytes(16), 'hex');
  v_hash := encode(digest(v_salt || ':' || v_pin, 'sha256'), 'hex');

  UPDATE public.student_profiles
  SET pin_salt = v_salt, pin_hash = v_hash, updated_at = now()
  WHERE id = p_student_id;

  DELETE FROM public.student_sessions WHERE student_id = p_student_id;
  RETURN jsonb_build_object('has_pin', true);
END;
$$;

GRANT EXECUTE ON FUNCTION public.admin_reset_student_pin(uuid, text) TO authenticated;

CREATE OR REPLACE FUNCTION public.admin_update_student_profile(
  p_student_id uuid,
  p_full_name text DEFAULT NULL,
  p_group_id uuid DEFAULT NULL,
  p_clear_group boolean DEFAULT false,
  p_is_active boolean DEFAULT NULL,
  p_source text DEFAULT NULL
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_gname text := NULL;
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'ADMIN_ACCESS_DENIED';
  END IF;

  IF p_group_id IS NOT NULL THEN
    SELECT name INTO v_gname FROM public.groups WHERE id = p_group_id;
  END IF;

  UPDATE public.student_profiles
  SET
    full_name = CASE WHEN p_full_name IS NOT NULL AND length(trim(p_full_name)) >= 2 THEN left(trim(p_full_name), 120) ELSE full_name END,
    group_id = CASE WHEN p_clear_group THEN NULL WHEN p_group_id IS NOT NULL THEN p_group_id ELSE group_id END,
    group_name_snapshot = CASE WHEN p_clear_group THEN '' WHEN p_group_id IS NOT NULL THEN coalesce(v_gname, '') ELSE group_name_snapshot END,
    is_active = CASE WHEN p_is_active IS NOT NULL THEN p_is_active ELSE is_active END,
    source = CASE WHEN p_source IN ('roster', 'self') THEN p_source ELSE source END,
    updated_at = now()
  WHERE id = p_student_id;

  IF p_is_active IS FALSE THEN
    DELETE FROM public.student_sessions WHERE student_id = p_student_id;
  END IF;
END;
$$;

GRANT EXECUTE ON FUNCTION public.admin_update_student_profile(uuid, text, uuid, boolean, boolean, text) TO authenticated;

CREATE OR REPLACE FUNCTION public.admin_create_student_profile(
  p_student_code text,
  p_full_name text,
  p_group_id uuid DEFAULT NULL,
  p_pin text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_code text := public.normalize_student_code(p_student_code);
  v_name text := left(trim(coalesce(p_full_name, '')), 120);
  v_pin text := trim(coalesce(p_pin, ''));
  v_salt text := NULL;
  v_hash text := NULL;
  v_gname text := '';
  v_gid uuid := NULL;
  v_row public.student_profiles%ROWTYPE;
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'ADMIN_ACCESS_DENIED';
  END IF;

  IF length(v_code) < 3 OR length(v_code) > 32 OR v_code !~ '^[A-Z0-9._-]+$' THEN
    RAISE EXCEPTION 'INVALID_STUDENT_CODE';
  END IF;

  IF length(v_name) < 2 THEN
    RAISE EXCEPTION 'INVALID_STUDENT_NAME';
  END IF;

  IF EXISTS (SELECT 1 FROM public.student_profiles WHERE student_code = v_code) THEN
    RAISE EXCEPTION 'STUDENT_CODE_TAKEN';
  END IF;

  IF v_pin <> '' THEN
    IF v_pin !~ '^[0-9]{4,6}$' THEN
      RAISE EXCEPTION 'INVALID_STUDENT_PIN';
    END IF;
    v_salt := encode(gen_random_bytes(16), 'hex');
    v_hash := encode(digest(v_salt || ':' || v_pin, 'sha256'), 'hex');
  END IF;

  IF p_group_id IS NOT NULL THEN
    SELECT id, name INTO v_gid, v_gname FROM public.groups WHERE id = p_group_id;
  END IF;

  INSERT INTO public.student_profiles (
    student_code, full_name, group_id, group_name_snapshot,
    source, pin_salt, pin_hash, is_active
  )
  VALUES (
    v_code, v_name, v_gid, coalesce(v_gname, ''),
    'roster', v_salt, v_hash, true
  )
  RETURNING * INTO v_row;

  RETURN jsonb_build_object(
    'id', v_row.id,
    'student_code', v_row.student_code,
    'full_name', v_row.full_name
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.admin_create_student_profile(text, text, uuid, text) TO authenticated;

CREATE OR REPLACE FUNCTION public.admin_delete_student_profile(p_student_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'ADMIN_ACCESS_DENIED';
  END IF;

  DELETE FROM public.student_profiles WHERE id = p_student_id;
END;
$$;

GRANT EXECUTE ON FUNCTION public.admin_delete_student_profile(uuid) TO authenticated;
