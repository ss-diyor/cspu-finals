-- ============================================================================
-- CSPU Finals — Migration 028: Fast Admin Security Gates (S1, S2, S4, S5)
-- Safe, non-destructive upgrade for existing Supabase projects.
-- Run this script once in Supabase Dashboard / SQL Editor.
--
-- Features:
-- 1. S1 Trusted Devices (public.admin_trusted_devices): SHA-256 hashed 30-day
--    device tokens so personal devices bypass 2FA / push approval cleanly.
-- 2. S2 Quick Lock PIN & S4 Pre-Login Access Gate (public.admin_security_prefs):
--    Salted SHA-256 hashes never exposed to clients; verified strictly via RPC.
-- 3. S5 Discord 1-Click Push Approval (public.admin_login_approvals):
--    Sends a real-time Approve / Deny Discord Embed via migration_026 pg_net
--    for sign-ins from untrusted devices.
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- 1. S1: Trusted Devices Table
CREATE TABLE IF NOT EXISTS public.admin_trusted_devices (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  token_hash text NOT NULL UNIQUE,
  device_label text NOT NULL DEFAULT 'Unknown device',
  ip_address text,
  created_at timestamptz NOT NULL DEFAULT now(),
  last_used_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_admin_trusted_devices_user
  ON public.admin_trusted_devices (user_id, expires_at DESC);

ALTER TABLE public.admin_trusted_devices ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS admin_own_trusted_devices ON public.admin_trusted_devices;
CREATE POLICY admin_own_trusted_devices ON public.admin_trusted_devices
  FOR ALL TO authenticated
  USING (public.is_admin() AND user_id = auth.uid())
  WITH CHECK (public.is_admin() AND user_id = auth.uid());

REVOKE ALL ON TABLE public.admin_trusted_devices FROM anon;

-- 2. S2 + S4 + S5: Per-Admin Security Gate Preferences (zero direct client read of hashes)
CREATE TABLE IF NOT EXISTS public.admin_security_prefs (
  user_id uuid PRIMARY KEY,
  pin_salt text,
  pin_hash text,
  pin_enabled boolean NOT NULL DEFAULT false,
  idle_lock_minutes integer NOT NULL DEFAULT 10,
  discord_approval_required boolean NOT NULL DEFAULT false,
  gate_salt text,
  gate_hash text,
  gate_enabled boolean NOT NULL DEFAULT false,
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.admin_security_prefs ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.admin_security_prefs FROM anon, authenticated;

-- 3. S5: Pending Discord 1-Click Login Approvals (zero direct client access)
CREATE TABLE IF NOT EXISTS public.admin_login_approvals (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  email text NOT NULL,
  approve_token text NOT NULL UNIQUE,
  deny_token text NOT NULL UNIQUE,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'denied', 'expired')),
  device_label text,
  ip_address text,
  expires_at timestamptz NOT NULL,
  decided_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_admin_login_approvals_user
  ON public.admin_login_approvals (user_id, created_at DESC);

ALTER TABLE public.admin_login_approvals ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.admin_login_approvals FROM anon, authenticated;

-- ============================================================================
-- RPC: Get current admin's security gate settings + trusted device count
-- ============================================================================
CREATE OR REPLACE FUNCTION public.get_admin_security_gates()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_prefs public.admin_security_prefs%ROWTYPE;
  v_devices jsonb := '[]'::jsonb;
  v_discord_cfg jsonb;
  v_discord_admin_ready boolean := false;
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'ADMIN_ACCESS_DENIED';
  END IF;

  SELECT * INTO v_prefs
  FROM public.admin_security_prefs
  WHERE user_id = auth.uid();

  SELECT coalesce(
    jsonb_agg(
      jsonb_build_object(
        'id', d.id,
        'device_label', d.device_label,
        'ip_address', d.ip_address,
        'created_at', d.created_at,
        'last_used_at', d.last_used_at,
        'expires_at', d.expires_at
      )
      ORDER BY d.last_used_at DESC
    ),
    '[]'::jsonb
  )
  INTO v_devices
  FROM public.admin_trusted_devices d
  WHERE d.user_id = auth.uid()
    AND d.expires_at > now();

  IF to_regclass('public.admin_integrations') IS NOT NULL THEN
    SELECT config INTO v_discord_cfg
    FROM public.admin_integrations
    WHERE key = 'discord';

    IF v_discord_cfg IS NOT NULL
       AND coalesce((v_discord_cfg ->> 'enabled')::boolean, false) IS TRUE
       AND to_regprocedure('public.is_valid_discord_webhook(text)') IS NOT NULL
       AND public.is_valid_discord_webhook(coalesce(v_discord_cfg ->> 'admin_webhook_url', '')) THEN
      v_discord_admin_ready := true;
    END IF;
  END IF;

  RETURN jsonb_build_object(
    'pin_enabled', coalesce(v_prefs.pin_enabled, false),
    'idle_lock_minutes', coalesce(v_prefs.idle_lock_minutes, 10),
    'gate_enabled', coalesce(v_prefs.gate_enabled, false),
    'discord_approval_required', coalesce(v_prefs.discord_approval_required, false),
    'discord_admin_ready', v_discord_admin_ready,
    'trusted_devices', v_devices
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.get_admin_security_gates() TO authenticated;

-- ============================================================================
-- S1 RPCs: Register, Verify, and Revoke Trusted Devices
-- ============================================================================
CREATE OR REPLACE FUNCTION public.register_trusted_device(
  p_device_label text DEFAULT 'Browser',
  p_ttl_days integer DEFAULT 30
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_days integer := least(90, greatest(1, coalesce(p_ttl_days, 30)));
  v_token text := encode(gen_random_bytes(32), 'hex');
  v_hash text := encode(digest(v_token, 'sha256'), 'hex');
  v_label text := left(coalesce(nullif(trim(p_device_label), ''), 'Browser'), 120);
  v_ip text := NULL;
  v_row public.admin_trusted_devices%ROWTYPE;
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'ADMIN_ACCESS_DENIED';
  END IF;

  IF to_regprocedure('public.get_client_ip()') IS NOT NULL THEN
    v_ip := left(coalesce(public.get_client_ip(), ''), 96);
  END IF;

  -- Clean up expired rows for this admin
  DELETE FROM public.admin_trusted_devices
  WHERE user_id = auth.uid() AND expires_at <= now();

  INSERT INTO public.admin_trusted_devices (
    user_id, token_hash, device_label, ip_address, expires_at
  )
  VALUES (
    auth.uid(), v_hash, v_label, nullif(v_ip, ''), now() + make_interval(days => v_days)
  )
  RETURNING * INTO v_row;

  IF to_regprocedure('public.log_admin_action(text,text,text,text,text,text,text,text,jsonb)') IS NOT NULL THEN
    PERFORM public.log_admin_action(
      'security', 'trusted_device_added', 'success', 'device', v_row.id::text, v_label, NULL, NULL,
      jsonb_build_object('ttl_days', v_days)
    );
  END IF;

  RETURN jsonb_build_object(
    'id', v_row.id,
    'token', v_token,
    'device_label', v_row.device_label,
    'expires_at', v_row.expires_at
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.register_trusted_device(text, integer) TO authenticated;

CREATE OR REPLACE FUNCTION public.verify_trusted_device(p_token text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_clean text := trim(coalesce(p_token, ''));
  v_hash text;
  v_ip text := NULL;
  v_row public.admin_trusted_devices%ROWTYPE;
BEGIN
  IF NOT public.is_admin() THEN
    RETURN jsonb_build_object('trusted', false);
  END IF;

  IF length(v_clean) < 32 OR length(v_clean) > 128 THEN
    RETURN jsonb_build_object('trusted', false);
  END IF;

  v_hash := encode(digest(v_clean, 'sha256'), 'hex');

  SELECT * INTO v_row
  FROM public.admin_trusted_devices
  WHERE user_id = auth.uid()
    AND token_hash = v_hash
    AND expires_at > now()
  LIMIT 1;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('trusted', false);
  END IF;

  IF to_regprocedure('public.get_client_ip()') IS NOT NULL THEN
    v_ip := left(coalesce(public.get_client_ip(), ''), 96);
  END IF;

  UPDATE public.admin_trusted_devices
  SET last_used_at = now(),
      ip_address = coalesce(nullif(v_ip, ''), ip_address)
  WHERE id = v_row.id;

  RETURN jsonb_build_object(
    'trusted', true,
    'id', v_row.id,
    'device_label', v_row.device_label,
    'expires_at', v_row.expires_at
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.verify_trusted_device(text) TO authenticated;

CREATE OR REPLACE FUNCTION public.revoke_trusted_device(p_device_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_label text;
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'ADMIN_ACCESS_DENIED';
  END IF;

  DELETE FROM public.admin_trusted_devices
  WHERE id = p_device_id AND user_id = auth.uid()
  RETURNING device_label INTO v_label;

  IF v_label IS NOT NULL
     AND to_regprocedure('public.log_admin_action(text,text,text,text,text,text,text,text,jsonb)') IS NOT NULL THEN
    PERFORM public.log_admin_action(
      'security', 'trusted_device_revoked', 'success', 'device', p_device_id::text, v_label, NULL, NULL, '{}'::jsonb
    );
  END IF;
END;
$$;

GRANT EXECUTE ON FUNCTION public.revoke_trusted_device(uuid) TO authenticated;

-- ============================================================================
-- S2 RPCs: Quick Lock Screen 4-6 Digit PIN
-- ============================================================================
CREATE OR REPLACE FUNCTION public.set_admin_quick_pin(
  p_pin text DEFAULT NULL,
  p_idle_lock_minutes integer DEFAULT 10
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_pin text := trim(coalesce(p_pin, ''));
  v_idle integer := least(120, greatest(0, coalesce(p_idle_lock_minutes, 10)));
  v_salt text;
  v_hash text;
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'ADMIN_ACCESS_DENIED';
  END IF;

  IF v_pin = '' THEN
    INSERT INTO public.admin_security_prefs (user_id, pin_salt, pin_hash, pin_enabled, idle_lock_minutes, updated_at)
    VALUES (auth.uid(), NULL, NULL, false, v_idle, now())
    ON CONFLICT (user_id) DO UPDATE
      SET pin_salt = NULL,
          pin_hash = NULL,
          pin_enabled = false,
          idle_lock_minutes = v_idle,
          updated_at = now();

    IF to_regprocedure('public.log_admin_action(text,text,text,text,text,text,text,text,jsonb)') IS NOT NULL THEN
      PERFORM public.log_admin_action('security', 'quick_pin_disabled', 'success', 'admin_portal', NULL, 'Quick Lock PIN', NULL, NULL, '{}'::jsonb);
    END IF;

    RETURN jsonb_build_object('pin_enabled', false, 'idle_lock_minutes', v_idle);
  END IF;

  IF v_pin !~ '^[0-9]{4,6}$' THEN
    RAISE EXCEPTION 'INVALID_QUICK_PIN';
  END IF;

  v_salt := encode(gen_random_bytes(16), 'hex');
  v_hash := encode(digest(v_salt || ':' || v_pin, 'sha256'), 'hex');

  INSERT INTO public.admin_security_prefs (user_id, pin_salt, pin_hash, pin_enabled, idle_lock_minutes, updated_at)
  VALUES (auth.uid(), v_salt, v_hash, true, v_idle, now())
  ON CONFLICT (user_id) DO UPDATE
    SET pin_salt = EXCLUDED.pin_salt,
        pin_hash = EXCLUDED.pin_hash,
        pin_enabled = true,
        idle_lock_minutes = v_idle,
        updated_at = now();

  IF to_regprocedure('public.log_admin_action(text,text,text,text,text,text,text,text,jsonb)') IS NOT NULL THEN
    PERFORM public.log_admin_action('security', 'quick_pin_enabled', 'success', 'admin_portal', NULL, 'Quick Lock PIN', NULL, NULL, jsonb_build_object('idle_lock_minutes', v_idle));
  END IF;

  RETURN jsonb_build_object('pin_enabled', true, 'idle_lock_minutes', v_idle);
END;
$$;

GRANT EXECUTE ON FUNCTION public.set_admin_quick_pin(text, integer) TO authenticated;

CREATE OR REPLACE FUNCTION public.verify_admin_quick_pin(p_pin text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_pin text := trim(coalesce(p_pin, ''));
  v_prefs public.admin_security_prefs%ROWTYPE;
  v_ok boolean := false;
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'ADMIN_ACCESS_DENIED';
  END IF;

  IF to_regprocedure('public.rate_limit_consume(text,text,integer,integer)') IS NOT NULL
     AND to_regprocedure('public.get_client_ip()') IS NOT NULL THEN
    PERFORM public.rate_limit_consume('admin_quick_pin', coalesce(auth.uid()::text, public.get_client_ip()), 12, 300);
  END IF;

  SELECT * INTO v_prefs
  FROM public.admin_security_prefs
  WHERE user_id = auth.uid();

  IF NOT FOUND OR v_prefs.pin_enabled IS NOT TRUE OR v_prefs.pin_hash IS NULL THEN
    RETURN jsonb_build_object('ok', true);
  END IF;

  v_ok := encode(digest(coalesce(v_prefs.pin_salt, '') || ':' || v_pin, 'sha256'), 'hex') = v_prefs.pin_hash;

  IF NOT v_ok AND to_regprocedure('public.log_admin_action(text,text,text,text,text,text,text,text,jsonb)') IS NOT NULL THEN
    PERFORM public.log_admin_action('auth', 'quick_pin_failed', 'failed', 'admin_portal', NULL, 'Quick Lock Screen', 'WRONG_PIN', NULL, '{}'::jsonb);
  END IF;

  RETURN jsonb_build_object('ok', v_ok);
END;
$$;

GRANT EXECUTE ON FUNCTION public.verify_admin_quick_pin(text) TO authenticated;

-- ============================================================================
-- S4 RPCs: Pre-Login Secret Access Key / Bookmark Gate
-- ============================================================================
CREATE OR REPLACE FUNCTION public.get_admin_gate_status()
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT jsonb_build_object(
    'required', EXISTS (
      SELECT 1
      FROM public.admin_security_prefs
      WHERE gate_enabled IS TRUE AND gate_hash IS NOT NULL
    )
  );
$$;

GRANT EXECUTE ON FUNCTION public.get_admin_gate_status() TO anon, authenticated;

CREATE OR REPLACE FUNCTION public.verify_admin_gate_key(p_key text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_key text := trim(coalesce(p_key, ''));
  v_ip text := NULL;
  v_match boolean := false;
BEGIN
  IF to_regprocedure('public.get_client_ip()') IS NOT NULL THEN
    v_ip := left(coalesce(public.get_client_ip(), ''), 96);
  END IF;

  IF to_regprocedure('public.rate_limit_consume(text,text,integer,integer)') IS NOT NULL
     AND v_ip IS NOT NULL
     AND NOT public.is_admin() THEN
    PERFORM public.rate_limit_consume('admin_gate_key', v_ip, 12, 600);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.admin_security_prefs WHERE gate_enabled IS TRUE AND gate_hash IS NOT NULL
  ) THEN
    RETURN jsonb_build_object('ok', true);
  END IF;

  IF length(v_key) < 4 OR length(v_key) > 120 THEN
    RETURN jsonb_build_object('ok', false);
  END IF;

  SELECT EXISTS (
    SELECT 1
    FROM public.admin_security_prefs
    WHERE gate_enabled IS TRUE
      AND gate_hash IS NOT NULL
      AND encode(digest(coalesce(gate_salt, '') || ':' || v_key, 'sha256'), 'hex') = gate_hash
  )
  INTO v_match;

  IF NOT v_match AND to_regclass('public.admin_audit_logs') IS NOT NULL THEN
    INSERT INTO public.admin_audit_logs (
      category, action, outcome, target_type, reason, ip_address, details
    )
    VALUES (
      'auth', 'signin_denied', 'failed', 'access_gate', 'INVALID_ACCESS_GATE_KEY', nullif(v_ip, ''), '{}'::jsonb
    );
  END IF;

  RETURN jsonb_build_object('ok', v_match);
END;
$$;

GRANT EXECUTE ON FUNCTION public.verify_admin_gate_key(text) TO anon, authenticated;

CREATE OR REPLACE FUNCTION public.set_admin_gate_key(
  p_enabled boolean,
  p_key text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_key text := trim(coalesce(p_key, ''));
  v_salt text;
  v_hash text;
  v_existing public.admin_security_prefs%ROWTYPE;
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'ADMIN_ACCESS_DENIED';
  END IF;

  SELECT * INTO v_existing
  FROM public.admin_security_prefs
  WHERE user_id = auth.uid();

  IF p_enabled IS NOT TRUE THEN
    INSERT INTO public.admin_security_prefs (user_id, gate_enabled, gate_salt, gate_hash, updated_at)
    VALUES (auth.uid(), false, NULL, NULL, now())
    ON CONFLICT (user_id) DO UPDATE
      SET gate_enabled = false,
          gate_salt = NULL,
          gate_hash = NULL,
          updated_at = now();

    IF to_regprocedure('public.log_admin_action(text,text,text,text,text,text,text,text,jsonb)') IS NOT NULL THEN
      PERFORM public.log_admin_action('security', 'access_gate_disabled', 'success', 'admin_portal', NULL, 'Pre-Login Access Gate', NULL, NULL, '{}'::jsonb);
    END IF;

    RETURN jsonb_build_object('gate_enabled', false);
  END IF;

  IF v_key = '' THEN
    IF v_existing.gate_hash IS NOT NULL THEN
      UPDATE public.admin_security_prefs
      SET gate_enabled = true, updated_at = now()
      WHERE user_id = auth.uid();
      RETURN jsonb_build_object('gate_enabled', true);
    END IF;
    RAISE EXCEPTION 'INVALID_GATE_KEY';
  END IF;

  IF length(v_key) < 4 OR length(v_key) > 80 THEN
    RAISE EXCEPTION 'INVALID_GATE_KEY';
  END IF;

  v_salt := encode(gen_random_bytes(16), 'hex');
  v_hash := encode(digest(v_salt || ':' || v_key, 'sha256'), 'hex');

  INSERT INTO public.admin_security_prefs (user_id, gate_salt, gate_hash, gate_enabled, updated_at)
  VALUES (auth.uid(), v_salt, v_hash, true, now())
  ON CONFLICT (user_id) DO UPDATE
    SET gate_salt = EXCLUDED.gate_salt,
        gate_hash = EXCLUDED.gate_hash,
        gate_enabled = true,
        updated_at = now();

  IF to_regprocedure('public.log_admin_action(text,text,text,text,text,text,text,text,jsonb)') IS NOT NULL THEN
    PERFORM public.log_admin_action('security', 'access_gate_enabled', 'success', 'admin_portal', NULL, 'Pre-Login Access Gate', NULL, NULL, '{}'::jsonb);
  END IF;

  RETURN jsonb_build_object('gate_enabled', true);
END;
$$;

GRANT EXECUTE ON FUNCTION public.set_admin_gate_key(boolean, text) TO authenticated;

-- ============================================================================
-- S5 RPCs: Discord 1-Click Push Login Approval
-- ============================================================================
CREATE OR REPLACE FUNCTION public.set_admin_discord_approval(p_enabled boolean)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_discord_cfg jsonb;
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'ADMIN_ACCESS_DENIED';
  END IF;

  IF p_enabled IS TRUE THEN
    IF to_regclass('public.admin_integrations') IS NULL THEN
      RAISE EXCEPTION 'DISCORD_MIGRATION_REQUIRED';
    END IF;
    SELECT config INTO v_discord_cfg FROM public.admin_integrations WHERE key = 'discord';
    IF v_discord_cfg IS NULL
       OR coalesce((v_discord_cfg ->> 'enabled')::boolean, false) IS NOT TRUE
       OR NOT public.is_valid_discord_webhook(coalesce(v_discord_cfg ->> 'admin_webhook_url', '')) THEN
      RAISE EXCEPTION 'DISCORD_WEBHOOK_MISSING';
    END IF;
  END IF;

  INSERT INTO public.admin_security_prefs (user_id, discord_approval_required, updated_at)
  VALUES (auth.uid(), coalesce(p_enabled, false), now())
  ON CONFLICT (user_id) DO UPDATE
    SET discord_approval_required = coalesce(p_enabled, false),
        updated_at = now();

  IF to_regprocedure('public.log_admin_action(text,text,text,text,text,text,text,text,jsonb)') IS NOT NULL THEN
    PERFORM public.log_admin_action(
      'security',
      CASE WHEN p_enabled THEN 'discord_approval_enabled' ELSE 'discord_approval_disabled' END,
      'success', 'admin_portal', NULL, 'Discord 1-Click Approval', NULL, NULL, '{}'::jsonb
    );
  END IF;

  RETURN jsonb_build_object('discord_approval_required', coalesce(p_enabled, false));
END;
$$;

GRANT EXECUTE ON FUNCTION public.set_admin_discord_approval(boolean) TO authenticated;

CREATE OR REPLACE FUNCTION public.request_discord_login_approval(
  p_device_label text DEFAULT 'Unknown browser',
  p_portal_base_url text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions, net
AS $$
DECLARE
  v_discord_cfg jsonb;
  v_url text;
  v_base_url text;
  v_approve_token text := encode(gen_random_bytes(24), 'hex');
  v_deny_token text := encode(gen_random_bytes(24), 'hex');
  v_label text := left(coalesce(nullif(trim(p_device_label), ''), 'Unknown browser'), 120);
  v_ip text := NULL;
  v_email text := coalesce(nullif(auth.jwt() ->> 'email', ''), 'Administrator');
  v_row public.admin_login_approvals%ROWTYPE;
  v_approve_url text;
  v_deny_url text;
  v_embed jsonb;
  v_payload jsonb;
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'ADMIN_ACCESS_DENIED';
  END IF;

  IF to_regclass('public.admin_integrations') IS NULL THEN
    RAISE EXCEPTION 'DISCORD_MIGRATION_REQUIRED';
  END IF;

  SELECT config INTO v_discord_cfg
  FROM public.admin_integrations
  WHERE key = 'discord';

  v_url := trim(coalesce(v_discord_cfg ->> 'admin_webhook_url', ''));
  IF coalesce((v_discord_cfg ->> 'enabled')::boolean, false) IS NOT TRUE
     OR NOT public.is_valid_discord_webhook(v_url) THEN
    RAISE EXCEPTION 'DISCORD_WEBHOOK_MISSING';
  END IF;

  v_base_url := rtrim(
    coalesce(
      nullif(trim(coalesce(p_portal_base_url, '')), ''),
      nullif(trim(coalesce(v_discord_cfg ->> 'portal_base_url', '')), '')
    ),
    '/'
  );
  IF v_base_url !~ '^https?://' THEN
    v_base_url := 'https://cspu-finals.vercel.app';
  END IF;

  IF to_regprocedure('public.get_client_ip()') IS NOT NULL THEN
    v_ip := left(coalesce(public.get_client_ip(), ''), 96);
  END IF;

  -- Expire stale pending requests for this admin
  UPDATE public.admin_login_approvals
  SET status = 'expired'
  WHERE user_id = auth.uid() AND status = 'pending' AND expires_at <= now();

  INSERT INTO public.admin_login_approvals (
    user_id, email, approve_token, deny_token, device_label, ip_address, expires_at
  )
  VALUES (
    auth.uid(), v_email, v_approve_token, v_deny_token, v_label, nullif(v_ip, ''), now() + interval '5 minutes'
  )
  RETURNING * INTO v_row;

  v_approve_url := v_base_url || '/approve-login?t=' || v_approve_token || '&a=approve';
  v_deny_url := v_base_url || '/approve-login?t=' || v_deny_token || '&a=deny';

  v_embed := jsonb_build_object(
    'author', jsonb_build_object('name', 'CSPU Finals · Kirish tasdigʻi (S5)'),
    'title', 'Yangi qurilmadan admin kirish soʻrovi',
    'description', 'Agar ushbu kirishni siz boshlagan boʻlsangiz, bir bosishda tasdiqlang. Begona urinish boʻlsa darhol rad eting:' || E'\n\n'
      || '**[RUXSAT BERISH (Approve)](' || v_approve_url || ')**' || E'\n'
      || '**[RAD ETISH (Deny)](' || v_deny_url || ')**',
    'color', 10117910,
    'fields', jsonb_build_array(
      jsonb_build_object('name', 'Administrator', 'value', v_email, 'inline', true),
      jsonb_build_object('name', 'Qurilma', 'value', v_label, 'inline', true),
      jsonb_build_object('name', 'IP manzil', 'value', coalesce('`' || nullif(v_ip, '') || '`', 'Nomaʻlum'), 'inline', true)
    ),
    'footer', jsonb_build_object('text', 'Havola 5 daqiqa amal qiladi · CSPU Finals Security'),
    'timestamp', to_char(now() AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"')
  );

  v_payload := jsonb_build_object(
    'username', 'CSPU Security',
    'embeds', jsonb_build_array(v_embed)
  );

  PERFORM public._dispatch_discord_webhook(v_url, v_payload);

  RETURN jsonb_build_object(
    'approval_id', v_row.id,
    'expires_at', v_row.expires_at,
    'status', v_row.status
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.request_discord_login_approval(text, text) TO authenticated;

CREATE OR REPLACE FUNCTION public.check_discord_login_approval(p_approval_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_row public.admin_login_approvals%ROWTYPE;
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'ADMIN_ACCESS_DENIED';
  END IF;

  SELECT * INTO v_row
  FROM public.admin_login_approvals
  WHERE id = p_approval_id AND user_id = auth.uid();

  IF NOT FOUND THEN
    RETURN jsonb_build_object('status', 'expired');
  END IF;

  IF v_row.status = 'pending' AND v_row.expires_at <= now() THEN
    UPDATE public.admin_login_approvals SET status = 'expired' WHERE id = v_row.id;
    RETURN jsonb_build_object('status', 'expired');
  END IF;

  RETURN jsonb_build_object(
    'status', v_row.status,
    'expires_at', v_row.expires_at,
    'decided_at', v_row.decided_at
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.check_discord_login_approval(uuid) TO authenticated;

-- Public one-time token decision RPC (called when professor taps Approve or Deny in Discord)
CREATE OR REPLACE FUNCTION public.decide_discord_login_approval(
  p_token text,
  p_action text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_token text := trim(coalesce(p_token, ''));
  v_action text := lower(trim(coalesce(p_action, '')));
  v_row public.admin_login_approvals%ROWTYPE;
  v_next_status text;
BEGIN
  IF to_regprocedure('public.rate_limit_consume(text,text,integer,integer)') IS NOT NULL
     AND to_regprocedure('public.get_client_ip()') IS NOT NULL THEN
    PERFORM public.rate_limit_consume('discord_approve_decide', public.get_client_ip(), 20, 300);
  END IF;

  IF length(v_token) < 24 OR v_action NOT IN ('approve', 'deny') THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'INVALID_TOKEN');
  END IF;

  IF v_action = 'approve' THEN
    SELECT * INTO v_row FROM public.admin_login_approvals WHERE approve_token = v_token LIMIT 1;
    v_next_status := 'approved';
  ELSE
    SELECT * INTO v_row FROM public.admin_login_approvals WHERE deny_token = v_token LIMIT 1;
    v_next_status := 'denied';
  END IF;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'NOT_FOUND');
  END IF;

  IF v_row.status <> 'pending' THEN
    RETURN jsonb_build_object(
      'ok', true,
      'status', v_row.status,
      'already_decided', true,
      'email', v_row.email,
      'device_label', v_row.device_label
    );
  END IF;

  IF v_row.expires_at <= now() THEN
    UPDATE public.admin_login_approvals SET status = 'expired' WHERE id = v_row.id;
    RETURN jsonb_build_object('ok', false, 'reason', 'EXPIRED');
  END IF;

  UPDATE public.admin_login_approvals
  SET status = v_next_status,
      decided_at = now()
  WHERE id = v_row.id;

  IF to_regclass('public.admin_audit_logs') IS NOT NULL THEN
    INSERT INTO public.admin_audit_logs (
      category, action, outcome, actor_email, actor_user_id, target_type, target_label, ip_address, details
    )
    VALUES (
      'auth',
      CASE WHEN v_next_status = 'approved' THEN 'discord_approval_approved' ELSE 'discord_approval_denied' END,
      CASE WHEN v_next_status = 'approved' THEN 'success' ELSE 'blocked' END,
      v_row.email,
      v_row.user_id,
      'admin_portal',
      v_row.device_label,
      v_row.ip_address,
      '{}'::jsonb
    );
  END IF;

  RETURN jsonb_build_object(
    'ok', true,
    'status', v_next_status,
    'already_decided', false,
    'email', v_row.email,
    'device_label', v_row.device_label
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.decide_discord_login_approval(text, text) TO anon, authenticated;
