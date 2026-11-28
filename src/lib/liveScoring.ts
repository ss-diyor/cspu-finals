/**
 * Exact Buzzin Kahoot scoring formula:
 * - Speed factor: 1000 * (1 - min(1, responseMs / timeLimitMs) / 2) => 500..1000 pts
 * - Double points multiplier: 2x when doublePointsEvery matches current 1-based question or final question
 * - Streak bonus: +50 per consecutive correct answer after the first, capped at +250 (streak >= 6)
 */
export function isLiveDoublePointsQuestion(
  questionIndexZeroBased: number,
  totalQuestions: number,
  doublePointsEvery: number
): boolean {
  if (doublePointsEvery <= 0 || totalQuestions <= 0) return false;
  const oneBased = questionIndexZeroBased + 1;
  return oneBased % doublePointsEvery === 0 || oneBased === totalQuestions;
}

export function computeLivePoints(params: {
  isCorrect: boolean;
  responseTimeMs: number;
  timeLimitSec: number;
  previousStreak: number;
  isDoublePoints: boolean;
}): { points: number; nextStreak: number } {
  if (!params.isCorrect) {
    return { points: 0, nextStreak: 0 };
  }
  const nextStreak = params.previousStreak + 1;
  const timeMs = Math.max(5000, params.timeLimitSec * 1000);
  const ratio = Math.min(1, Math.max(0, params.responseTimeMs / timeMs));
  const base = Math.round(1000 * (1 - ratio / 2));
  const streakBonus = Math.min(nextStreak - 1, 5) * 50;
  const points = base * (params.isDoublePoints ? 2 : 1) + streakBonus;
  return { points, nextStreak };
}
