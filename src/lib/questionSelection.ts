import type { QuestionSelectionMode } from '../types/quiz';

function fisherYates<T>(items: T[], rng: () => number): T[] {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

/**
 * Selects question IDs from an ordered question bank (sorted by position ASC)
 * using one of the 3 academic examination selection modes:
 *  - 'random_all': N random questions drawn from the entire bank (1..bankSize)
 *  - 'range_ordered': questions 1..N preserving exact bank order (#10 stays #10)
 *  - 'range_shuffled': questions 1..N shuffled randomly
 */
export function selectQuestionIds(
  orderedBankIds: readonly string[],
  count: number | null | undefined,
  mode: QuestionSelectionMode,
  rng: () => number = Math.random
): string[] {
  const total = orderedBankIds.length;
  if (total === 0) return [];
  const limit =
    count == null || !Number.isFinite(count) || count <= 0
      ? total
      : Math.max(1, Math.min(total, Math.round(count)));

  if (mode === 'random_all') {
    return fisherYates([...orderedBankIds], rng).slice(0, limit);
  }
  const slice = orderedBankIds.slice(0, limit);
  if (mode === 'range_shuffled') {
    return fisherYates(slice, rng);
  }
  return slice;
}
