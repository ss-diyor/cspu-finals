-- ============================================================================
-- CSPU Finals — Migration 020: Admin Audit Log & Detailed Sign-In Attempt Trail
-- Safe, non-destructive upgrade for existing Supabase projects.
-- Run this script once in Supabase Dashboard / SQL Editor.
--
-- Features:
-- 1. Persists all admin sign-in attempts (success, failed credentials,
--    whitelist denial, rate-limit block, MFA success/failure, local/global/idle
--    sign-out) with server-resolved client IP, user-agent, and context JSON.
-- 2. Persists admin operational actions (groups, quizzes, sessions, OTPs,
--    Live Arena games, inbox moderation, MFA & backup exports).
-- 3. Strict RLS: only verified admins (public.is_admin()) can read audit logs;
--    append-only RPCs with rate-limit protection for unauthenticated sign-in logs.
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.admin_audit_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  category text NOT NULL CHECK (
    category IN ('auth', 'group', 'quiz', 'session', 'otp', 'live', 'message', 'security', 'system')
  ),
  action text NOT NULL,
  outcome text NOT NULL DEFAULT 'success' CHECK (
    outcome IN ('success', 'failed', 'blocked', 'info')
  ),
  actor_email text,
  actor_user_id uuid,
  target_type text,
  target_id text,
  target_label text,
  reason text,
  ip_address text,
  user_agent text,
  details jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_admin_audit_logs_created
  ON public.admin_audit_logs (created_at DESC);

CREATE INDEX IF NOT EXISTS idx_admin_audit_logs_category_created
  ON public.admin_audit_logs (category, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_admin_audit_logs_outcome_created
  ON public.admin_audit_logs (outcome, created_at DESC);

ALTER TABLE public.admin_audit_logs ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS admin_select_audit_logs ON public.admin_audit_logs;
CREATE POLICY admin_select_audit_logs ON public.admin_audit_logs
  FOR SELECT TO authenticated
  USING (public.is_admin());

REVOKE ALL ON TABLE public.admin_audit_logs FROM anon;
REVOKE INSERT, UPDATE, DELETE ON TABLE public.admin_audit_logs FROM authenticated;

-- 1. Detailed Sign-In Attempt Logger (callable before auth succeeds, strictly scoped)
CREATE OR REPLACE FUNCTION public.log_admin_signin_attempt(
  p_email text DEFAULT NULL,
  p_action text DEFAULT 'signin_failed',
  p_outcome text DEFAULT 'failed',
  p_reason text DEFAULT NULL,
  p_user_agent text DEFAULT NULL,
  p_details jsonb DEFAULT '{}'::jsonb
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_action text := lower(trim(coalesce(p_action, 'signin_failed')));
  v_outcome text := lower(trim(coalesce(p_outcome, 'failed')));
  v_email text := nullif(left(lower(trim(coalesce(p_email, ''))), 160), '');
  v_ip text := NULL;
BEGIN
  IF v_action NOT IN (
    'signin_success',
    'signin_failed',
    'signin_denied',
    'signin_rate_limited',
    'signin_mfa_required',
    'mfa_verified',
    'mfa_failed',
    'signout_local',
    'signout_global',
    'signout_idle'
  ) THEN
    RETURN;
  END IF;

  IF v_outcome NOT IN ('success', 'failed', 'blocked', 'info') THEN
    v_outcome := 'info';
  END IF;

  IF to_regprocedure('public.get_client_ip()') IS NOT NULL THEN
    v_ip := left(coalesce(public.get_client_ip(), ''), 96);
  END IF;

  -- Prevent unauthenticated log flooding when rate_limit_consume is installed
  IF to_regprocedure('public.rate_limit_consume(text,text,integer,integer)') IS NOT NULL
     AND v_ip IS NOT NULL
     AND NOT public.is_admin() THEN
    BEGIN
      PERFORM public.rate_limit_consume('admin_audit_auth', v_ip, 40, 600);
    EXCEPTION WHEN OTHERS THEN
      RETURN;
    END;
  END IF;

  INSERT INTO public.admin_audit_logs (
    category,
    action,
    outcome,
    actor_email,
    actor_user_id,
    target_type,
    reason,
    ip_address,
    user_agent,
    details
  )
  VALUES (
    'auth',
    v_action,
    v_outcome,
    coalesce(v_email, nullif(auth.jwt() ->> 'email', '')),
    auth.uid(),
    'admin_portal',
    nullif(left(trim(coalesce(p_reason, '')), 120), ''),
    nullif(v_ip, ''),
    nullif(left(trim(coalesce(p_user_agent, '')), 240), ''),
    coalesce(p_details, '{}'::jsonb)
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.log_admin_signin_attempt(text, text, text, text, text, jsonb) TO anon, authenticated;

-- 2. Authenticated Admin Operational Action Logger
CREATE OR REPLACE FUNCTION public.log_admin_action(
  p_category text,
  p_action text,
  p_outcome text DEFAULT 'success',
  p_target_type text DEFAULT NULL,
  p_target_id text DEFAULT NULL,
  p_target_label text DEFAULT NULL,
  p_reason text DEFAULT NULL,
  p_user_agent text DEFAULT NULL,
  p_details jsonb DEFAULT '{}'::jsonb
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_cat text := lower(trim(coalesce(p_category, 'system')));
  v_outcome text := lower(trim(coalesce(p_outcome, 'success')));
  v_ip text := NULL;
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'ADMIN_ACCESS_DENIED';
  END IF;

  IF v_cat NOT IN ('auth', 'group', 'quiz', 'session', 'otp', 'live', 'message', 'security', 'system') THEN
    v_cat := 'system';
  END IF;

  IF v_outcome NOT IN ('success', 'failed', 'blocked', 'info') THEN
    v_outcome := 'info';
  END IF;

  IF to_regprocedure('public.get_client_ip()') IS NOT NULL THEN
    v_ip := left(coalesce(public.get_client_ip(), ''), 96);
  END IF;

  INSERT INTO public.admin_audit_logs (
    category,
    action,
    outcome,
    actor_email,
    actor_user_id,
    target_type,
    target_id,
    target_label,
    reason,
    ip_address,
    user_agent,
    details
  )
  VALUES (
    v_cat,
    left(lower(trim(coalesce(p_action, 'action'))), 64),
    v_outcome,
    nullif(auth.jwt() ->> 'email', ''),
    auth.uid(),
    nullif(left(trim(coalesce(p_target_type, '')), 48), ''),
    nullif(left(trim(coalesce(p_target_id, '')), 80), ''),
    nullif(left(trim(coalesce(p_target_label, '')), 140), ''),
    nullif(left(trim(coalesce(p_reason, '')), 120), ''),
    nullif(v_ip, ''),
    nullif(left(trim(coalesce(p_user_agent, '')), 240), ''),
    coalesce(p_details, '{}'::jsonb)
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.log_admin_action(text, text, text, text, text, text, text, text, jsonb) TO authenticated;
