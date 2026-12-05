-- ============================================================================
-- CSPU Finals — Migration 021: Calendar Pinned Sticky-Note Reminders
-- Safe, non-destructive upgrade for existing Supabase projects.
-- Run this script once in Supabase Dashboard / SQL Editor.
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.calendar_reminders (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  date_key text NOT NULL CHECK (date_key ~ '^\d{4}-\d{2}-\d{2}$'),
  time_label text,
  title text NOT NULL,
  note text,
  color text NOT NULL DEFAULT 'yellow' CHECK (color IN ('yellow', 'mint', 'sky', 'rose')),
  is_done boolean NOT NULL DEFAULT false,
  created_by uuid DEFAULT auth.uid(),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_calendar_reminders_date
  ON public.calendar_reminders (date_key ASC, created_at ASC);

ALTER TABLE public.calendar_reminders ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS admin_all_calendar_reminders ON public.calendar_reminders;
CREATE POLICY admin_all_calendar_reminders ON public.calendar_reminders
  FOR ALL TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

REVOKE ALL ON TABLE public.calendar_reminders FROM anon;
