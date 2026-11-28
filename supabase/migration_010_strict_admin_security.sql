-- ============================================================================
-- Migration 010: Strict Admin Whitelist & Security Hardening
-- Run once in Supabase Dashboard (SQL Editor).
--
-- What this migration does:
-- 1. Safely bootstraps existing auth.users into public.admin_profiles ONLY if
--    admin_profiles is currently empty (prevents accidental lockout).
-- 2. Tightens public.is_admin() to FAIL CLOSED: removes the fallback that
--    allowed any authenticated user when admin_profiles was empty.
-- 3. Locks RLS on public.admin_profiles so no client can insert/update/delete
--    admin rows (only SQL Editor / service_role can manage admins).
-- 4. Exposes public.get_admin_security_status() for the Admin Security tab.
-- ============================================================================

-- 1. Ensure admin_profiles exists and bootstrap existing admin user(s) once
DO $$
DECLARE
  v_existing_admins integer;
  v_bootstrapped integer := 0;
BEGIN
  SELECT count(*) INTO v_existing_admins FROM public.admin_profiles;

  IF v_existing_admins = 0 THEN
    INSERT INTO public.admin_profiles (user_id, full_name, role)
    SELECT
      u.id,
      coalesce(nullif(u.raw_user_meta_data->>'full_name', ''), split_part(coalesce(u.email, 'Administrator'), '@', 1)),
      'super_admin'
    FROM auth.users u
    ORDER BY u.created_at ASC
    ON CONFLICT (user_id) DO NOTHING;

    GET DIAGNOSTICS v_bootstrapped = ROW_COUNT;
    RAISE NOTICE 'Bootstrapped % existing account(s) into public.admin_profiles.', v_bootstrapped;
  ELSE
    RAISE NOTICE 'public.admin_profiles already has % row(s); keeping existing whitelist unchanged.', v_existing_admins;
  END IF;
END;
$$;

-- 2. Strictly enforce admin_profiles whitelist (FAIL CLOSED)
CREATE OR REPLACE FUNCTION public.is_admin()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT auth.role() = 'authenticated'
    AND EXISTS (
      SELECT 1
      FROM public.admin_profiles
      WHERE user_id = auth.uid()
    );
$$;

REVOKE ALL ON FUNCTION public.is_admin() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.is_admin() TO authenticated, anon;

-- 3. Lock down RLS on public.admin_profiles (read own row only; no client writes)
ALTER TABLE public.admin_profiles ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS admin_profiles_read_own ON public.admin_profiles;
DROP POLICY IF EXISTS admin_all_admin_profiles ON public.admin_profiles;

CREATE POLICY admin_profiles_read_own ON public.admin_profiles
  FOR SELECT TO authenticated
  USING (user_id = auth.uid());

REVOKE INSERT, UPDATE, DELETE ON public.admin_profiles FROM anon, authenticated;

-- 4. Read-only security status helper for the Admin Security tab
CREATE OR REPLACE FUNCTION public.get_admin_security_status()
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_profile public.admin_profiles;
  v_total_admins integer;
  v_aal text;
BEGIN
  IF NOT public.is_admin() THEN
    RETURN jsonb_build_object(
      'is_admin', false,
      'role', null,
      'aal', null,
      'total_admins', 0
    );
  END IF;

  SELECT * INTO v_profile FROM public.admin_profiles WHERE user_id = auth.uid();
  SELECT count(*) INTO v_total_admins FROM public.admin_profiles;
  v_aal := coalesce(auth.jwt()->>'aal', 'aal1');

  RETURN jsonb_build_object(
    'is_admin', true,
    'role', v_profile.role,
    'aal', v_aal,
    'total_admins', v_total_admins
  );
END;
$$;

REVOKE ALL ON FUNCTION public.get_admin_security_status() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_admin_security_status() TO authenticated;

-- Optional: Verify which accounts currently have admin access after running:
-- SELECT p.user_id, u.email, p.role, p.created_at
-- FROM public.admin_profiles p
-- JOIN auth.users u ON u.id = p.user_id;
