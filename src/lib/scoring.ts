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
