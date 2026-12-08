-- ============================================================================
-- CSPU Finals — Migration 027: Official Certificate Registry & QR Verification
-- Safe, non-destructive upgrade for existing Supabase projects.
-- Run this script once in Supabase Dashboard / SQL Editor.
--
-- Features:
-- 1. Stores officially issued certificates in public.issued_certificates keyed
--    by unique serial number (e.g. CSPU-2026-0482, LIVE-425301-01).
-- 2. Strictly locked RLS: anonymous visitors CANNOT list/scrape issued
--    certificates; only verified admins (public.is_admin()) can manage rows.
-- 3. Public single-serial verification RPC public.verify_certificate(p_serial)
--    with automatic IP rate-limiting (30 lookups / min) returning only safe
--    public verification fields (valid / revoked / not found).
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.issued_certificates (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  serial text NOT NULL UNIQUE,
  template text NOT NULL DEFAULT 'academic' CHECK (template IN ('academic', 'arena', 'swiss')),
  lang text NOT NULL DEFAULT 'uz' CHECK (lang IN ('uz', 'en', 'ru')),
  place smallint NOT NULL DEFAULT 1 CHECK (place IN (1, 2, 3)),
  recipient_name text NOT NULL,
  group_name text NOT NULL DEFAULT '',
  subject text NOT NULL DEFAULT '',
  score text NOT NULL DEFAULT '',
  grade text NOT NULL DEFAULT '',
  issue_date text NOT NULL DEFAULT '',
  sig1_name text NOT NULL DEFAULT '',
  sig1_role text NOT NULL DEFAULT '',
  sig2_name text NOT NULL DEFAULT '',
  sig2_role text NOT NULL DEFAULT '',
  source_type text NOT NULL DEFAULT 'manual' CHECK (source_type IN ('session', 'live', 'manual')),
  source_ref text,
  status text NOT NULL DEFAULT 'valid' CHECK (status IN ('valid', 'revoked')),
  revoked_reason text,
  revoked_at timestamptz,
  issued_by_email text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_issued_certificates_serial_upper
  ON public.issued_certificates (upper(serial));

CREATE INDEX IF NOT EXISTS idx_issued_certificates_created
  ON public.issued_certificates (created_at DESC);

ALTER TABLE public.issued_certificates ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS admin_all_issued_certificates ON public.issued_certificates;
CREATE POLICY admin_all_issued_certificates ON public.issued_certificates
  FOR ALL TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

REVOKE ALL ON TABLE public.issued_certificates FROM anon;

-- Public single-serial verification RPC (rate-limited, zero bulk scraping)
CREATE OR REPLACE FUNCTION public.verify_certificate(p_serial text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_serial text := upper(trim(coalesce(p_serial, '')));
  v_row public.issued_certificates%ROWTYPE;
BEGIN
  IF to_regprocedure('public.rate_limit_consume(text,text,integer,integer)') IS NOT NULL
     AND to_regprocedure('public.get_client_ip()') IS NOT NULL
     AND NOT public.is_admin() THEN
    PERFORM public.rate_limit_consume('cert_verify', public.get_client_ip(), 30, 60);
  END IF;

  IF length(v_serial) < 3 OR length(v_serial) > 64 THEN
    RETURN jsonb_build_object('found', false);
  END IF;

  SELECT * INTO v_row
  FROM public.issued_certificates
  WHERE upper(serial) = v_serial
  LIMIT 1;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('found', false);
  END IF;

  RETURN jsonb_build_object(
    'found', true,
    'certificate', jsonb_build_object(
      'serial', v_row.serial,
      'template', v_row.template,
      'lang', v_row.lang,
      'place', v_row.place,
      'recipient_name', v_row.recipient_name,
      'group_name', v_row.group_name,
      'subject', v_row.subject,
      'score', v_row.score,
      'grade', v_row.grade,
      'issue_date', v_row.issue_date,
      'sig1_name', v_row.sig1_name,
      'sig1_role', v_row.sig1_role,
      'sig2_name', v_row.sig2_name,
      'sig2_role', v_row.sig2_role,
      'source_type', v_row.source_type,
      'status', v_row.status,
      'revoked_reason', v_row.revoked_reason,
      'revoked_at', v_row.revoked_at,
      'created_at', v_row.created_at
    )
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.verify_certificate(text) TO anon, authenticated;
