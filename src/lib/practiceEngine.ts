import type { Question, QuestionSelectionMode } from '../types/quiz';

export interface PracticeItem {
  question: Question;
  bankNumber: number; // 1-based position in full quiz bank
  variantNumber: number | null; // 1-based position inside its variant
}

export interface PracticeSelectionConfig {
  selectedVariants: string[] | null; // null or empty = all variants
  rangeStart?: number | null; // 1-based inclusive start within eligible pool
  rangeEnd?: number | null; // 1-based inclusive end within eligible pool
  questionCount: number | null; // null = all eligible in range
  selectionMode: QuestionSelectionMode;
}

function fisherYates<T>(items: readonly T[]): T[] {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

/**
 * Annotates questions with 1-based full-bank numbers and per-variant numbers,
 * filters by selected variants, and applies one of the 3 academic selection modes:
 * - random_all: random K from full eligible pool (1..N)
 * - range_ordered: first K (1..K) preserving exact original order
 * - range_shuffled: first K (1..K) randomly shuffled
 */
export function selectPracticeQuestions(
  allQuestions: readonly Question[],
  config: PracticeSelectionConfig
): PracticeItem[] {
  const ordered = [...allQuestions].sort((a, b) => a.position - b.position);
  const variantCounters = new Map<string, number>();

  const annotated: PracticeItem[] = ordered.map((q, idx) => {
    const v = q.variant?.trim() || null;
    let vNum: number | null = null;
    if (v) {
      vNum = (variantCounters.get(v) ?? 0) + 1;
      variantCounters.set(v, vNum);
    }
    return {
      question: q,
      bankNumber: idx + 1,
      variantNumber: vNum,
    };
  });

  const cleanVariants =
    config.selectedVariants && config.selectedVariants.length > 0
      ? new Set(config.selectedVariants.map((v) => v.trim()).filter(Boolean))
      : null;

  const eligible = cleanVariants
    ? annotated.filter((item) => {
        const v = item.question.variant?.trim();
        return Boolean(v && cleanVariants.has(v));
      })
    : annotated;

  if (eligible.length === 0) return [];

  const start =
    config.rangeStart != null && Number.isFinite(config.rangeStart)
      ? Math.max(1, Math.min(eligible.length, Math.round(config.rangeStart)))
      : 1;
  const end =
    config.rangeEnd != null && Number.isFinite(config.rangeEnd)
      ? Math.max(start, Math.min(eligible.length, Math.round(config.rangeEnd)))
      : eligible.length;

  const scoped = eligible.slice(start - 1, end);
  if (scoped.length === 0) return [];

  const limit =
    config.questionCount && config.questionCount > 0
      ? Math.min(scoped.length, Math.max(1, Math.round(config.questionCount)))
      : scoped.length;

  if (config.selectionMode === 'random_all') {
    return fisherYates(scoped).slice(0, limit);
  }
  if (config.selectionMode === 'range_shuffled') {
    return fisherYates(scoped.slice(0, limit));
  }
  return scoped.slice(0, limit);
}

/**
 * Grades an open-practice answer using the exact same rules as Supabase submit_answer:
 * - Multi-select (allowMultiple = true): exact set match (AND rule).
 * - Single-choice (allowMultiple = false): accepted if the single chosen option
 *   is included in correct_option_ids (OR rule for alternative valid answers).
 */
export function gradePracticeAnswer(
  question: Pick<Question, 'correct_option_ids' | 'allow_multiple_override' | 'points'>,
  quizDefaultAllowMultiple: boolean,
  selectedIds: readonly string[]
): { isCorrect: boolean; pointsEarned: number; allowMultiple: boolean } {
  const allowMultiple = question.allow_multiple_override ?? quizDefaultAllowMultiple;
  const cleanSelected = Array.from(new Set(selectedIds));
  const cleanCorrect = Array.from(new Set(question.correct_option_ids));

  let isCorrect = false;
  if (allowMultiple) {
    isCorrect =
      cleanSelected.length === cleanCorrect.length &&
      cleanSelected.every((id) => cleanCorrect.includes(id));
  } else {
    isCorrect = cleanSelected.length === 1 && cleanCorrect.includes(cleanSelected[0]);
  }

  return {
    isCorrect,
    pointsEarned: isCorrect ? question.points || 1 : 0,
    allowMultiple,
  };
}
