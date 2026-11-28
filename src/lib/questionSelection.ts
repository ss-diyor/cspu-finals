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
 * Selects question IDs from an ordered question bank (sorted by position ASC),
 * optionally scoped to a 1-based inclusive range [rangeStart..rangeEnd] (e.g., 1..90),
 * using one of the 3 academic examination selection modes:
 *  - 'random_all': K random questions drawn from the active range [start..end]
 *  - 'range_ordered': first K questions inside [start..end] preserving exact bank order
 *  - 'range_shuffled': first K questions inside [start..end] shuffled randomly
 */
export function selectQuestionIds(
  orderedBankIds: readonly string[],
  count: number | null | undefined,
  mode: QuestionSelectionMode,
  rng: () => number = Math.random,
  rangeStart?: number | null,
  rangeEnd?: number | null
): string[] {
  const fullTotal = orderedBankIds.length;
  if (fullTotal === 0) return [];

  const start =
    rangeStart != null && Number.isFinite(rangeStart)
      ? Math.max(1, Math.min(fullTotal, Math.round(rangeStart)))
      : 1;
  const end =
    rangeEnd != null && Number.isFinite(rangeEnd)
      ? Math.max(start, Math.min(fullTotal, Math.round(rangeEnd)))
      : fullTotal;

  const pool = orderedBankIds.slice(start - 1, end);
  const poolTotal = pool.length;
  if (poolTotal === 0) return [];

  const limit =
    count == null || !Number.isFinite(count) || count <= 0
      ? poolTotal
      : Math.max(1, Math.min(poolTotal, Math.round(count)));

  if (mode === 'random_all') {
    return fisherYates([...pool], rng).slice(0, limit);
  }
  const slice = pool.slice(0, limit);
  if (mode === 'range_shuffled') {
    return fisherYates(slice, rng);
  }
  return slice;
}
