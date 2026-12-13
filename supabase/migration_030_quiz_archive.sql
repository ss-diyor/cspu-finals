-- ============================================================================
-- CSPU Finals — Migration 030: Quiz Bank Archiving & Fresh Replacement Workflow
-- Safe, non-destructive upgrade for existing Supabase projects.
-- Run this script once in Supabase Dashboard / SQL Editor.
--
-- Features:
-- 1. Adds is_archived, archived_at, and archive_note columns to public.quizzes
--    so outdated subject question banks can be archived cleanly without
--    deleting historical questions, OTP exam results, or analytics.
-- 2. Trigger ensures archived quizzes are automatically unlisted from Open
--    Practice (is_public = false) and never appear to students.
-- 3. Updates list_public_quizzes() and get_public_quiz_practice() to strictly
--    exclude archived quizzes.
-- 4. Atomic admin RPC archive_quiz_and_create_replacement() archives an old
--    quiz bank and optionally creates an empty fresh replacement bank with the
--    exact same title, subject, description, and exam settings.
-- ============================================================================

ALTER TABLE public.quizzes
  ADD COLUMN IF NOT EXISTS is_archived boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS archived_at timestamptz,
  ADD COLUMN IF NOT EXISTS archive_note text;

CREATE INDEX IF NOT EXISTS idx_quizzes_archived_updated
  ON public.quizzes (is_archived, updated_at DESC);

-- Guarantee archived quizzes cannot remain public
CREATE OR REPLACE FUNCTION public._enforce_quiz_archive_state()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF NEW.is_archived IS TRUE THEN
    NEW.is_public := false;
    IF NEW.archived_at IS NULL THEN
      NEW.archived_at := now();
    END IF;
  ELSE
    NEW.archived_at := NULL;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_quizzes_archive_state ON public.quizzes;
CREATE TRIGGER trg_quizzes_archive_state
  BEFORE INSERT OR UPDATE OF is_archived, is_public
  ON public.quizzes
  FOR EACH ROW
  EXECUTE FUNCTION public._enforce_quiz_archive_state();

-- Update public Open Practice list RPC to strictly exclude archived quizzes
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
      AND qz.is_archived = false
      AND EXISTS (SELECT 1 FROM public.questions qq WHERE qq.quiz_id = qz.id)
  ) sub;

  RETURN v_result;
END;
$$;

-- Update single public Open Practice loader RPC to strictly exclude archived quizzes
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
  WHERE id = p_quiz_id
    AND is_public = true
    AND is_archived = false;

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

-- ============================================================================
-- Admin RPC: Archive Quiz (and optionally create a clean empty replacement)
-- ============================================================================
CREATE OR REPLACE FUNCTION public.archive_quiz_and_create_replacement(
  p_quiz_id uuid,
  p_archive_note text DEFAULT NULL,
  p_create_replacement boolean DEFAULT false,
  p_keep_public_on_new boolean DEFAULT false
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_old public.quizzes%ROWTYPE;
  v_note text := left(nullif(trim(coalesce(p_archive_note, '')), ''), 240);
  v_new_id uuid := NULL;
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'ADMIN_ACCESS_DENIED';
  END IF;

  SELECT * INTO v_old
  FROM public.quizzes
  WHERE id = p_quiz_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'QUIZ_NOT_FOUND';
  END IF;

  UPDATE public.quizzes
  SET is_archived = true,
      is_public = false,
      archived_at = now(),
      archive_note = coalesce(v_note, archive_note),
      updated_at = now()
  WHERE id = v_old.id;

  IF p_create_replacement IS TRUE THEN
    INSERT INTO public.quizzes (
      title,
      description,
      subject,
      is_public,
      is_archived,
      show_who_voted,
      allow_multiple_answers,
      allow_revoting,
      shuffle_options,
      shuffle_questions,
      default_time_limit_sec,
      reveal_delay_sec,
      show_explanation_mode,
      auto_advance_when_all_voted,
      created_by
    )
    VALUES (
      v_old.title,
      v_old.description,
      v_old.subject,
      coalesce(p_keep_public_on_new, false),
      false,
      v_old.show_who_voted,
      v_old.allow_multiple_answers,
      v_old.allow_revoting,
      v_old.shuffle_options,
      v_old.shuffle_questions,
      v_old.default_time_limit_sec,
      v_old.reveal_delay_sec,
      v_old.show_explanation_mode,
      v_old.auto_advance_when_all_voted,
      auth.uid()
    )
    RETURNING id INTO v_new_id;
  END IF;

  IF to_regprocedure('public.log_admin_action(text,text,text,text,text,text,text,text,jsonb)') IS NOT NULL THEN
    PERFORM public.log_admin_action(
      'quiz',
      'quiz_archived',
      'success',
      'quiz',
      v_old.id::text,
      v_old.title,
      v_note,
      NULL,
      jsonb_build_object(
        'created_replacement', coalesce(p_create_replacement, false),
        'replacement_quiz_id', v_new_id
      )
    );
  END IF;

  RETURN jsonb_build_object(
    'archived_quiz_id', v_old.id,
    'replacement_quiz_id', v_new_id
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.archive_quiz_and_create_replacement(uuid, text, boolean, boolean) TO authenticated;

-- ============================================================================
-- Admin RPC: Restore Quiz from Archive
-- ============================================================================
CREATE OR REPLACE FUNCTION public.restore_archived_quiz(p_quiz_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_title text;
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'ADMIN_ACCESS_DENIED';
  END IF;

  UPDATE public.quizzes
  SET is_archived = false,
      archived_at = NULL,
      updated_at = now()
  WHERE id = p_quiz_id
  RETURNING title INTO v_title;

  IF v_title IS NOT NULL
     AND to_regprocedure('public.log_admin_action(text,text,text,text,text,text,text,text,jsonb)') IS NOT NULL THEN
    PERFORM public.log_admin_action(
      'quiz',
      'quiz_restored',
      'success',
      'quiz',
      p_quiz_id::text,
      v_title,
      NULL,
      NULL,
      '{}'::jsonb
    );
  END IF;
END;
$$;

GRANT EXECUTE ON FUNCTION public.restore_archived_quiz(uuid) TO authenticated;
