-- ============================================================================
-- CSPU Finals — Migration 004: Open Practice (Public Quizzes without OTP)
-- Safe, non-destructive upgrade for existing Supabase projects.
-- Run this script once in Supabase Dashboard / SQL Editor.
-- ============================================================================

-- 1. Add is_public flag to quizzes (existing quizzes default to false until admin publishes them)
ALTER TABLE public.quizzes
  ADD COLUMN IF NOT EXISTS is_public boolean NOT NULL DEFAULT false;

CREATE INDEX IF NOT EXISTS idx_quizzes_public
  ON public.quizzes (is_public, updated_at DESC);

-- 2. RPC: List all published public practice quizzes (safe read-only metadata)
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
      AND EXISTS (SELECT 1 FROM public.questions qq WHERE qq.quiz_id = qz.id)
  ) sub;

  RETURN v_result;
END;
$$;

-- 3. RPC: Load a single public quiz + all its questions for open practice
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
  WHERE id = p_quiz_id AND is_public = true;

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

-- 4. Grants
GRANT EXECUTE ON FUNCTION public.list_public_quizzes() TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_public_quiz_practice(uuid) TO anon, authenticated;
