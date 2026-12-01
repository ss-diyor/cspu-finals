-- ============================================================================
-- CSPU Finals — Migration 019: Dispatch Desk (/contact) Messages & Admin Inbox
-- Safe, non-destructive upgrade for existing Supabase projects.
-- Run this script once in Supabase Dashboard / SQL Editor.
--
-- Features:
-- 1. Stores incoming /contact Dispatch Desk messages in public.contact_messages
--    with unique tracking slip numbers (e.g. CSPU-2026-4819).
-- 2. Strictly locked RLS: visitors can only submit via SECURITY DEFINER RPC;
--    only verified administrators (public.is_admin()) can read, update, or delete.
-- 3. Automatic server-side rate limiting (6 messages / 10 min per IP) using
--    migration_018 rate_limit_consume when installed.
-- ============================================================================

-- 1. Table
CREATE TABLE IF NOT EXISTS public.contact_messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  slip_code text NOT NULL UNIQUE,
  topic text NOT NULL CHECK (topic IN ('exam', 'tech', 'collab', 'other')),
  sender_name text NOT NULL,
  sender_group text,
  reply_contact text NOT NULL,
  message text NOT NULL,
  status text NOT NULL DEFAULT 'new' CHECK (status IN ('new', 'read', 'resolved')),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_contact_messages_created
  ON public.contact_messages (created_at DESC);

CREATE INDEX IF NOT EXISTS idx_contact_messages_status
  ON public.contact_messages (status, created_at DESC);

-- 2. Row Level Security (strict admin-only access; zero public reads)
ALTER TABLE public.contact_messages ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS admin_all_contact_messages ON public.contact_messages;
CREATE POLICY admin_all_contact_messages ON public.contact_messages
  FOR ALL TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

REVOKE ALL ON TABLE public.contact_messages FROM anon;

-- 3. Public submission RPC (rate-limited + validated)
CREATE OR REPLACE FUNCTION public.submit_contact_message(
  p_topic text,
  p_sender_name text,
  p_sender_group text DEFAULT NULL,
  p_reply_contact text DEFAULT '',
  p_message text DEFAULT ''
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_topic text := lower(trim(coalesce(p_topic, 'exam')));
  v_name text := left(trim(coalesce(p_sender_name, '')), 60);
  v_group text := nullif(left(trim(coalesce(p_sender_group, '')), 60), '');
  v_reply text := left(trim(coalesce(p_reply_contact, '')), 96);
  v_msg text := left(trim(coalesce(p_message, '')), 600);
  v_slip text;
  v_row public.contact_messages%ROWTYPE;
  v_attempt integer := 0;
BEGIN
  IF to_regprocedure('public.rate_limit_consume(text,text,integer,integer)') IS NOT NULL
     AND to_regprocedure('public.get_client_ip()') IS NOT NULL
     AND NOT public.is_admin() THEN
    PERFORM public.rate_limit_consume('contact_send', public.get_client_ip(), 6, 600);
  END IF;

  IF v_topic NOT IN ('exam', 'tech', 'collab', 'other') THEN
    v_topic := 'other';
  END IF;

  IF length(v_name) < 2 OR length(v_reply) < 3 OR length(v_msg) < 8 THEN
    RAISE EXCEPTION 'CONTACT_INVALID_INPUT';
  END IF;

  LOOP
    v_attempt := v_attempt + 1;
    v_slip := 'CSPU-' || to_char(now(), 'YYYY') || '-' || lpad((1000 + floor(random() * 9000)::integer)::text, 4, '0');
    BEGIN
      INSERT INTO public.contact_messages (
        slip_code, topic, sender_name, sender_group, reply_contact, message
      )
      VALUES (
        v_slip, v_topic, v_name, v_group, v_reply, v_msg
      )
      RETURNING * INTO v_row;
      EXIT;
    EXCEPTION WHEN unique_violation THEN
      IF v_attempt >= 8 THEN
        v_slip := 'CSPU-' || to_char(now(), 'YYYY') || '-' || upper(substring(replace(gen_random_uuid()::text, '-', ''), 1, 6));
        INSERT INTO public.contact_messages (
          slip_code, topic, sender_name, sender_group, reply_contact, message
        )
        VALUES (
          v_slip, v_topic, v_name, v_group, v_reply, v_msg
        )
        RETURNING * INTO v_row;
        EXIT;
      END IF;
    END;
  END LOOP;

  RETURN jsonb_build_object(
    'id', v_row.id,
    'slip_code', v_row.slip_code,
    'topic', v_row.topic,
    'created_at', v_row.created_at
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.submit_contact_message(text, text, text, text, text) TO anon, authenticated;
