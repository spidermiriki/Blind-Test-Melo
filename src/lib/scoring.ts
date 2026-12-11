export const MAX_POINTS = 1000
export const MIN_POINTS = 300

/**
 * Points d'une bonne réponse : 1000 pour une réponse immédiate, puis de moins
 * en moins jusqu'à 300 à la dernière seconde.
 */
export function pointsFor(elapsedMs: number, durationMs: number): number {
  const ratio = Math.min(Math.max(elapsedMs / durationMs, 0), 1)
  return Math.round(MAX_POINTS - (MAX_POINTS - MIN_POINTS) * ratio)
}

export const STREAK_START = 3
const STREAK_STEP = 100
const MAX_STREAK_BONUS = 300

/** Bonus de série : dès 3 bonnes réponses d'affilée, +100, puis +200, puis +300 au plus. */
export function streakBonus(streak: number): number {
  return streak < STREAK_START ? 0 : Math.min(MAX_STREAK_BONUS, STREAK_STEP * (streak - STREAK_START + 1))
}

export const FINAL_MULTIPLIER = 2

/** La dernière manche compte double, dès qu'une partie en a au moins 3. */
export function isFinalRound(index: number, total: number): boolean {
  return total >= 3 && index === total - 1
}
