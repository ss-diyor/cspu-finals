-- ============================================================================
-- CSPU Finals — Migration 026: Secure Discord Webhook Integration (D1, D2, D4)
-- Safe, non-destructive upgrade for existing Supabase projects.
-- Run this script once in Supabase Dashboard / SQL Editor.
--
-- Features:
-- 1. Stores Discord Webhook URLs in a strictly admin-only table
--    public.admin_integrations (ZERO anonymous/student reads via RLS).
-- 2. Uses Supabase pg_net (async non-blocking HTTP inside Postgres) with strict
--    Discord-only URL validation (SSRF protection).
-- 3. D1 Trigger: Automatically sends a rich Embed to Admin Webhook whenever a
--    student submits a new Dispatch Desk (/contact) message.
-- 4. D2 Trigger: Automatically sends a Security / Critical Audit Embed whenever
--    failed admin logins, MFA failures, destructive actions, or maintenance
--    mode changes are recorded in public.admin_audit_logs.
-- 5. D4 RPC: Admin-only public.send_discord_notification(...) for publishing
--    Studio Announcement Banners, Official Notice Modals, and Test pings.
-- ============================================================================

-- 1. Enable Supabase built-in async HTTP extension (pg_net)
CREATE EXTENSION IF NOT EXISTS pg_net;

-- 2. Strictly Admin-Only Integrations Configuration Table
CREATE TABLE IF NOT EXISTS public.admin_integrations (
  key text PRIMARY KEY,
  config jsonb NOT NULL DEFAULT '{}'::jsonb,
  updated_at timestamptz NOT NULL DEFAULT now()
);

INSERT INTO public.admin_integrations (key, config)
VALUES (
  'discord',
  '{
    "enabled": false,
    "admin_webhook_url": "",
    "announcements_webhook_url": "",
    "notify_contact": true,
    "notify_security_auth": true,
    "notify_security_critical": true,
    "sync_banner_default": false,
    "sync_notice_modal_default": false,
    "portal_base_url": ""
  }'::jsonb
)
ON CONFLICT (key) DO NOTHING;

ALTER TABLE public.admin_integrations ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS admin_all_integrations ON public.admin_integrations;
CREATE POLICY admin_all_integrations ON public.admin_integrations
  FOR ALL TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

REVOKE ALL ON TABLE public.admin_integrations FROM anon;

-- 3. Strict Discord Webhook URL Validator (SSRF Guard)
CREATE OR REPLACE FUNCTION public.is_valid_discord_webhook(p_url text)
RETURNS boolean
LANGUAGE sql
IMMUTABLE
AS $$
  SELECT coalesce(trim(p_url), '') ~ '^https://(canary\.|ptb\.)?discord(app)?\.com/api/webhooks/[0-9]{15,25}/[A-Za-z0-9_-]{20,120}(\?.*)?$';
$$;

-- 4. Internal Async Webhook Dispatcher (never directly callable by clients)
CREATE OR REPLACE FUNCTION public._dispatch_discord_webhook(
  p_url text,
  p_payload jsonb
)
RETURNS bigint
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, net, extensions
AS $$
DECLARE
  v_clean_url text := trim(coalesce(p_url, ''));
  v_req_id bigint;
BEGIN
  IF NOT public.is_valid_discord_webhook(v_clean_url) THEN
    RAISE EXCEPTION 'DISCORD_INVALID_WEBHOOK_URL';
  END IF;

  IF to_regnamespace('net') IS NULL THEN
    RAISE EXCEPTION 'PG_NET_NOT_ENABLED';
  END IF;

  SELECT net.http_post(
    url := v_clean_url,
    body := p_payload,
    headers := jsonb_build_object('Content-Type', 'application/json')
  )
  INTO v_req_id;

  RETURN v_req_id;
END;
$$;

REVOKE ALL ON FUNCTION public._dispatch_discord_webhook(text, jsonb) FROM PUBLIC, anon, authenticated;

-- 5. D1 Trigger: Dispatch Desk (/contact) -> Discord Admin Alerts Channel
CREATE OR REPLACE FUNCTION public.trg_discord_notify_contact()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, net, extensions
AS $$
DECLARE
  v_cfg jsonb;
  v_url text;
  v_topic_label text;
  v_color integer;
  v_embed jsonb;
  v_payload jsonb;
BEGIN
  SELECT config INTO v_cfg
  FROM public.admin_integrations
  WHERE key = 'discord';

  IF v_cfg IS NULL THEN
    RETURN NEW;
  END IF;

  IF coalesce((v_cfg ->> 'enabled')::boolean, false) IS NOT TRUE THEN
    RETURN NEW;
  END IF;

  IF coalesce((v_cfg ->> 'notify_contact')::boolean, true) IS NOT TRUE THEN
    RETURN NEW;
  END IF;

  v_url := trim(coalesce(v_cfg ->> 'admin_webhook_url', ''));
  IF NOT public.is_valid_discord_webhook(v_url) THEN
    RETURN NEW;
  END IF;

  CASE NEW.topic
    WHEN 'exam' THEN
      v_topic_label := 'Imtihon va OTP';
      v_color := 1914199;  -- #1D3557 CSPU Navy
    WHEN 'tech' THEN
      v_topic_label := 'Texnik muammo';
      v_color := 10117910; -- #9A6316 Warm Amber
    WHEN 'collab' THEN
      v_topic_label := 'Hamkorlik / Taklif';
      v_color := 2059080;  -- #1F6B48 Academic Emerald
    ELSE
      v_topic_label := 'Boshqa murojaat';
      v_color := 4937059;  -- #4B5563 Slate
  END CASE;

  v_embed := jsonb_build_object(
    'author', jsonb_build_object('name', 'CSPU Finals · Murojaatlar markazi (D1)'),
    'title', 'Yangi murojaat · ' || NEW.slip_code,
    'description', left(coalesce(NEW.message, ''), 1500),
    'color', v_color,
    'fields', jsonb_build_array(
      jsonb_build_object('name', 'Mavzu', 'value', v_topic_label, 'inline', true),
      jsonb_build_object('name', 'Yuboruvchi', 'value', left(coalesce(NEW.sender_name, '—'), 100), 'inline', true),
      jsonb_build_object('name', 'Guruh', 'value', coalesce(nullif(trim(NEW.sender_group), ''), 'Koʻrsatilmagan'), 'inline', true),
      jsonb_build_object('name', 'Aloqa manzili', 'value', left(coalesce(NEW.reply_contact, '—'), 120), 'inline', false)
    ),
    'footer', jsonb_build_object('text', 'CSPU Finals · Dispatch Desk (/contact)'),
    'timestamp', to_char(NEW.created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"')
  );

  v_payload := jsonb_build_object(
    'username', 'CSPU Finals',
    'embeds', jsonb_build_array(v_embed)
  );

  BEGIN
    PERFORM public._dispatch_discord_webhook(v_url, v_payload);
  EXCEPTION WHEN OTHERS THEN
    -- Never fail student contact submissions if Discord or pg_net is unreachable
    NULL;
  END;

  RETURN NEW;
END;
$$;

DO $$
BEGIN
  IF to_regclass('public.contact_messages') IS NOT NULL THEN
    DROP TRIGGER IF EXISTS trg_discord_on_contact_message ON public.contact_messages;
    CREATE TRIGGER trg_discord_on_contact_message
      AFTER INSERT ON public.contact_messages
      FOR EACH ROW
      EXECUTE FUNCTION public.trg_discord_notify_contact();
  END IF;
END $$;

-- 6. D2 Trigger: Security & Critical Audit Alerts -> Discord Admin Alerts Channel
CREATE OR REPLACE FUNCTION public.trg_discord_notify_audit()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, net, extensions
AS $$
DECLARE
  v_cfg jsonb;
  v_url text;
  v_is_auth_alert boolean := false;
  v_is_critical_alert boolean := false;
  v_color integer := 1914199;
  v_title text;
  v_fields jsonb := '[]'::jsonb;
  v_embed jsonb;
  v_payload jsonb;
BEGIN
  SELECT config INTO v_cfg
  FROM public.admin_integrations
  WHERE key = 'discord';

  IF v_cfg IS NULL THEN
    RETURN NEW;
  END IF;

  IF coalesce((v_cfg ->> 'enabled')::boolean, false) IS NOT TRUE THEN
    RETURN NEW;
  END IF;

  v_url := trim(coalesce(v_cfg ->> 'admin_webhook_url', ''));
  IF NOT public.is_valid_discord_webhook(v_url) THEN
    RETURN NEW;
  END IF;

  -- Classify authentication & security alerts
  IF (NEW.category = 'auth' AND (
        NEW.outcome IN ('failed', 'blocked')
        OR NEW.action IN ('signin_failed', 'signin_denied', 'signin_rate_limited', 'mfa_failed', 'signout_global')
      ))
     OR (NEW.category = 'security' AND NEW.action IN ('mfa_unenroll', 'mfa_disabled', 'mfa_failed')) THEN
    v_is_auth_alert := true;
  ELSIF NEW.action LIKE '%delete%'
     OR NEW.action LIKE '%clear%'
     OR NEW.action LIKE '%restore%'
     OR NEW.action LIKE '%maintenance%'
     OR NEW.category = 'security' THEN
    v_is_critical_alert := true;
  END IF;

  IF v_is_auth_alert AND coalesce((v_cfg ->> 'notify_security_auth')::boolean, true) IS NOT TRUE THEN
    RETURN NEW;
  END IF;

  IF v_is_critical_alert AND coalesce((v_cfg ->> 'notify_security_critical')::boolean, true) IS NOT TRUE THEN
    RETURN NEW;
  END IF;

  IF NOT v_is_auth_alert AND NOT v_is_critical_alert THEN
    RETURN NEW;
  END IF;

  IF v_is_auth_alert THEN
    v_color := 10365483; -- #9E2A2B Crimson
    v_title := 'Xavfsizlik ogohlantirishi · ' || NEW.action;
  ELSIF NEW.action LIKE '%disabled%' OR NEW.action LIKE '%verified%' OR NEW.action LIKE '%enrolled%' THEN
    v_color := 2059080;  -- #1F6B48 Emerald
    v_title := 'Tizim amali · ' || NEW.action;
  ELSE
    v_color := 10117910; -- #9A6316 Amber
    v_title := 'Muhim admin amali · ' || NEW.action;
  END IF;

  v_fields := v_fields || jsonb_build_array(
    jsonb_build_object('name', 'Kategoriya', 'value', upper(NEW.category), 'inline', true),
    jsonb_build_object('name', 'Holat', 'value', upper(NEW.outcome), 'inline', true),
    jsonb_build_object('name', 'Administrator', 'value', coalesce(nullif(trim(NEW.actor_email), ''), 'Nomaʻlum'), 'inline', true)
  );

  IF nullif(trim(coalesce(NEW.target_label, '')), '') IS NOT NULL THEN
    v_fields := v_fields || jsonb_build_array(
      jsonb_build_object('name', 'Obyekt', 'value', left(trim(NEW.target_label), 200), 'inline', false)
    );
  END IF;

  IF nullif(trim(coalesce(NEW.reason, '')), '') IS NOT NULL THEN
    v_fields := v_fields || jsonb_build_array(
      jsonb_build_object('name', 'Sabab', 'value', left(trim(NEW.reason), 200), 'inline', false)
    );
  END IF;

  IF nullif(trim(coalesce(NEW.ip_address, '')), '') IS NOT NULL THEN
    v_fields := v_fields || jsonb_build_array(
      jsonb_build_object('name', 'IP manzil', 'value', '`' || left(trim(NEW.ip_address), 80) || '`', 'inline', true)
    );
  END IF;

  v_embed := jsonb_build_object(
    'author', jsonb_build_object('name', 'CSPU Finals · Xavfsizlik va Audit (D2)'),
    'title', left(v_title, 200),
    'color', v_color,
    'fields', v_fields,
    'footer', jsonb_build_object('text', 'CSPU Finals · Admin Security Trail'),
    'timestamp', to_char(NEW.created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"')
  );

  v_payload := jsonb_build_object(
    'username', 'CSPU Security',
    'embeds', jsonb_build_array(v_embed)
  );

  BEGIN
    PERFORM public._dispatch_discord_webhook(v_url, v_payload);
  EXCEPTION WHEN OTHERS THEN
    -- Never interrupt audit logging or sign-in flow if Discord is unreachable
    NULL;
  END;

  RETURN NEW;
END;
$$;

DO $$
BEGIN
  IF to_regclass('public.admin_audit_logs') IS NOT NULL THEN
    DROP TRIGGER IF EXISTS trg_discord_on_audit_log ON public.admin_audit_logs;
    CREATE TRIGGER trg_discord_on_audit_log
      AFTER INSERT ON public.admin_audit_logs
      FOR EACH ROW
      EXECUTE FUNCTION public.trg_discord_notify_audit();
  END IF;
END $$;

-- 7. D4 & Test Admin RPC: Publish Studio Announcements / Notice Modals / Test Pings
CREATE OR REPLACE FUNCTION public.send_discord_notification(
  p_channel text DEFAULT 'announcements',
  p_title text DEFAULT '',
  p_description text DEFAULT '',
  p_tone text DEFAULT 'info',
  p_badge text DEFAULT NULL,
  p_link_label text DEFAULT NULL,
  p_link_url text DEFAULT NULL,
  p_footer text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, net, extensions
AS $$
DECLARE
  v_cfg jsonb;
  v_channel text := lower(trim(coalesce(p_channel, 'announcements')));
  v_url text;
  v_tone text := lower(trim(coalesce(p_tone, 'info')));
  v_color integer := 1914199;
  v_title text := left(trim(coalesce(p_title, '')), 240);
  v_desc text := left(trim(coalesce(p_description, '')), 3500);
  v_badge text := nullif(left(trim(coalesce(p_badge, '')), 120), '');
  v_link_label text := nullif(left(trim(coalesce(p_link_label, '')), 80), '');
  v_link_url text := nullif(left(trim(coalesce(p_link_url, '')), 350), '');
  v_base_url text;
  v_full_url text := NULL;
  v_embed jsonb;
  v_fields jsonb := '[]'::jsonb;
  v_payload jsonb;
  v_req_id bigint;
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'ADMIN_ACCESS_DENIED';
  END IF;

  SELECT config INTO v_cfg
  FROM public.admin_integrations
  WHERE key = 'discord';

  IF v_cfg IS NULL THEN
    RAISE EXCEPTION 'DISCORD_NOT_CONFIGURED';
  END IF;

  IF v_channel = 'admin' THEN
    v_url := trim(coalesce(v_cfg ->> 'admin_webhook_url', ''));
  ELSE
    v_url := trim(coalesce(v_cfg ->> 'announcements_webhook_url', ''));
  END IF;

  IF NOT public.is_valid_discord_webhook(v_url) THEN
    RAISE EXCEPTION 'DISCORD_WEBHOOK_MISSING';
  END IF;

  IF v_title = '' AND v_desc = '' THEN
    RAISE EXCEPTION 'DISCORD_EMPTY_MESSAGE';
  END IF;

  CASE v_tone
    WHEN 'success' THEN v_color := 2059080;  -- #1F6B48
    WHEN 'warning' THEN v_color := 10117910; -- #9A6316
    WHEN 'urgent'  THEN v_color := 10365483; -- #9E2A2B
    ELSE v_color := 1914199;                 -- #1D3557
  END CASE;

  IF v_link_url IS NOT NULL THEN
    IF v_link_url ~ '^https?://' THEN
      v_full_url := v_link_url;
    ELSIF left(v_link_url, 1) = '/' THEN
      v_base_url := rtrim(trim(coalesce(v_cfg ->> 'portal_base_url', '')), '/');
      IF v_base_url ~ '^https?://' THEN
        v_full_url := v_base_url || v_link_url;
      END IF;
    END IF;
  END IF;

  IF v_full_url IS NOT NULL THEN
    v_fields := jsonb_build_array(
      jsonb_build_object(
        'name', coalesce(v_link_label, 'Havola'),
        'value', '[' || coalesce(v_link_label, v_full_url) || '](' || v_full_url || ')',
        'inline', false
      )
    );
  END IF;

  v_embed := jsonb_build_object(
    'author', jsonb_build_object('name', coalesce(v_badge, 'CSPU Finals')),
    'title', coalesce(nullif(v_title, ''), coalesce(v_badge, 'CSPU Finals')),
    'description', v_desc,
    'color', v_color,
    'footer', jsonb_build_object('text', coalesce(nullif(trim(coalesce(p_footer, '')), ''), 'Chirchiq davlat pedagogika universiteti · CSPU Finals')),
    'timestamp', to_char(now() AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"')
  );

  IF jsonb_array_length(v_fields) > 0 THEN
    v_embed := v_embed || jsonb_build_object('fields', v_fields);
  END IF;

  IF v_full_url IS NOT NULL THEN
    v_embed := v_embed || jsonb_build_object('url', v_full_url);
  END IF;

  v_payload := jsonb_build_object(
    'username', 'CSPU Finals',
    'embeds', jsonb_build_array(v_embed)
  );

  v_req_id := public._dispatch_discord_webhook(v_url, v_payload);

  RETURN jsonb_build_object(
    'ok', true,
    'request_id', v_req_id
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.send_discord_notification(text, text, text, text, text, text, text, text) TO authenticated;
