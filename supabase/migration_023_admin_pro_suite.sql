-- ============================================================================
-- CSPU Finals — Migration 023: Admin Pro Suite
-- Safe, idempotent, non-destructive upgrade for existing Supabase projects.
-- Run this script once in Supabase Dashboard / SQL Editor.
--
-- Includes:
-- 1. Site-wide Announcement Banner support in public.site_settings (value_json)
-- 2. Anonymous Open Practice Analytics table + SECURITY DEFINER RPC recorder
-- 3. Permanent Group Student Roster table (public.group_roster_students)
-- ============================================================================

-- 1. Extend public.site_settings for structured JSON settings (Announcement Banner)
CREATE TABLE IF NOT EXISTS public.site_settings (
  key TEXT PRIMARY KEY,
  value_bool BOOLEAN NOT NULL DEFAULT true,
  value_json JSONB,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.site_settings
  ADD COLUMN IF NOT EXISTS value_json JSONB;

INSERT INTO public.site_settings (key, value_bool, value_json)
VALUES (
  'announcement_banner',
  false,
  jsonb_build_object(
    'enabled', false,
    'title', '',
    'message', '',
    'tone', 'info',
    'link_label', '',
    'link_url', '',
    'dismissible', true,
    'expires_at', null,
    'updated_at', to_char(now() AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"')
  )
)
ON CONFLICT (key) DO NOTHING;

ALTER TABLE public.site_settings ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "site_settings_public_read" ON public.site_settings;
CREATE POLICY "site_settings_public_read"
  ON public.site_settings
  FOR SELECT
  TO anon, authenticated
  USING (true);

DROP POLICY IF EXISTS "site_settings_admin_insert" ON public.site_settings;
CREATE POLICY "site_settings_admin_insert"
  ON public.site_settings
  FOR INSERT
  TO authenticated
  WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS "site_settings_admin_update" ON public.site_settings;
CREATE POLICY "site_settings_admin_update"
  ON public.site_settings
  FOR UPDATE
  TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS "site_settings_admin_delete" ON public.site_settings;
CREATE POLICY "site_settings_admin_delete"
  ON public.site_settings
  FOR DELETE
  TO authenticated
  USING (public.is_admin());

DO $$
BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE public.site_settings;
EXCEPTION
  WHEN duplicate_object THEN NULL;
  WHEN undefined_object THEN NULL;
  WHEN OTHERS THEN NULL;
END $$;

-- 2. Anonymous Open Practice Analytics
CREATE TABLE IF NOT EXISTS public.open_practice_runs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  quiz_id UUID REFERENCES public.quizzes(id) ON DELETE SET NULL,
  quiz_title TEXT NOT NULL,
  quiz_subject TEXT NOT NULL DEFAULT '',
  total_questions INTEGER NOT NULL CHECK (total_questions >= 1 AND total_questions <= 5000),
  answered_count INTEGER NOT NULL CHECK (answered_count >= 0 AND answered_count <= 5000),
  correct_count INTEGER NOT NULL CHECK (correct_count >= 0 AND correct_count <= 5000),
  accuracy_pct INTEGER NOT NULL CHECK (accuracy_pct >= 0 AND accuracy_pct <= 100),
  elapsed_sec INTEGER NOT NULL DEFAULT 0 CHECK (elapsed_sec >= 0 AND elapsed_sec <= 86400),
  timed BOOLEAN NOT NULL DEFAULT false,
  is_retry_wrong BOOLEAN NOT NULL DEFAULT false,
  selected_variants TEXT[],
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_open_practice_runs_created
  ON public.open_practice_runs (created_at DESC);

CREATE INDEX IF NOT EXISTS idx_open_practice_runs_quiz_created
  ON public.open_practice_runs (quiz_id, created_at DESC);

ALTER TABLE public.open_practice_runs ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "open_practice_runs_admin_select" ON public.open_practice_runs;
CREATE POLICY "open_practice_runs_admin_select"
  ON public.open_practice_runs
  FOR SELECT
  TO authenticated
  USING (public.is_admin());

DROP POLICY IF EXISTS "open_practice_runs_admin_delete" ON public.open_practice_runs;
CREATE POLICY "open_practice_runs_admin_delete"
  ON public.open_practice_runs
  FOR DELETE
  TO authenticated
  USING (public.is_admin());

CREATE OR REPLACE FUNCTION public.record_open_practice_run(
  p_quiz_id UUID,
  p_quiz_title TEXT,
  p_quiz_subject TEXT DEFAULT '',
  p_total_questions INTEGER DEFAULT 1,
  p_answered_count INTEGER DEFAULT 0,
  p_correct_count INTEGER DEFAULT 0,
  p_elapsed_sec INTEGER DEFAULT 0,
  p_timed BOOLEAN DEFAULT false,
  p_is_retry_wrong BOOLEAN DEFAULT false,
  p_selected_variants TEXT[] DEFAULT NULL
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_total INTEGER;
  v_answered INTEGER;
  v_correct INTEGER;
  v_elapsed INTEGER;
  v_acc INTEGER;
  v_title TEXT;
  v_subject TEXT;
  v_valid_quiz UUID;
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

  INSERT INTO public.open_practice_runs (
    quiz_id,
    quiz_title,
    quiz_subject,
    total_questions,
    answered_count,
    correct_count,
    accuracy_pct,
    elapsed_sec,
    timed,
    is_retry_wrong,
    selected_variants
  )
  VALUES (
    v_valid_quiz,
    v_title,
    v_subject,
    v_total,
    v_answered,
    v_correct,
    v_acc,
    v_elapsed,
    coalesce(p_timed, false),
    coalesce(p_is_retry_wrong, false),
    p_selected_variants
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.record_open_practice_run(
  UUID, TEXT, TEXT, INTEGER, INTEGER, INTEGER, INTEGER, BOOLEAN, BOOLEAN, TEXT[]
) TO anon, authenticated;

-- 3. Permanent Group Student Roster
CREATE TABLE IF NOT EXISTS public.group_roster_students (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  group_id UUID NOT NULL REFERENCES public.groups(id) ON DELETE CASCADE,
  full_name TEXT NOT NULL,
  student_identifier TEXT,
  note TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_group_roster_students_group
  ON public.group_roster_students (group_id, full_name);

ALTER TABLE public.group_roster_students ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "group_roster_admin_select" ON public.group_roster_students;
CREATE POLICY "group_roster_admin_select"
  ON public.group_roster_students
  FOR SELECT
  TO authenticated
  USING (public.is_admin());

DROP POLICY IF EXISTS "group_roster_admin_insert" ON public.group_roster_students;
CREATE POLICY "group_roster_admin_insert"
  ON public.group_roster_students
  FOR INSERT
  TO authenticated
  WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS "group_roster_admin_update" ON public.group_roster_students;
CREATE POLICY "group_roster_admin_update"
  ON public.group_roster_students
  FOR UPDATE
  TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS "group_roster_admin_delete" ON public.group_roster_students;
CREATE POLICY "group_roster_admin_delete"
  ON public.group_roster_students
  FOR DELETE
  TO authenticated
  USING (public.is_admin());
