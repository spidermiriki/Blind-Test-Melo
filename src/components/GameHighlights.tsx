import type { GameStats, RoundResult } from '../lib/game'

const seconds = (ms: number) => `${(ms / 1000).toFixed(1).replace('.', ',')} s`

/** Annonce de la dernière manche, qui compte double. */
export function FinalBadge() {
  return <p className="final-badge">Manche finale · points doublés</p>
}

/** Série en cours d'un joueur (bonnes réponses d'affilée, celle-ci comprise), à afficher dès 2. */
export function streakOf(result: RoundResult | undefined): number {
  return result?.correct && (result.streak ?? 0) >= 2 ? result.streak! : 0
}

/** Badge doré de série : une petite flamme et le nombre de bonnes réponses d'affilée. */
export function StreakFlame({ streak, big = false }: { streak: number; big?: boolean }) {
  if (streak < 2) return null
  return (
    <span className={`streak-badge${big ? ' streak-badge-big' : ''}`} title={`${streak} bonnes réponses d’affilée`}>
      <svg viewBox="0 0 24 28" aria-hidden="true">
        <path d="M12 1c1.2 4.6 7.5 7.4 7.5 15.2A7.5 7.5 0 0 1 4.5 16.2c0-3.4 1.9-5.8 3.3-7.6.2 2.2 1.1 3.5 2.3 3.9C10 8.6 10.6 4.6 12 1z" />
      </svg>
      <b>{streak}</b>
      <span className="visually-hidden">bonnes réponses d’affilée</span>
    </span>
  )
}

/** Les faits marquants de la partie, affichés au podium. */
export function GameHighlights({ stats, compact = false }: { stats: GameStats | null; compact?: boolean }) {
  if (!stats) return null
  const { fastest, bestStreak, hardest } = stats
  if (!fastest && !bestStreak && !hardest) return null
  return (
    <ul className={`highlights${compact ? ' highlights-compact' : ''}`}>
      {fastest && (
        <li>
          <span>Le plus rapide</span>
          <strong>{fastest.name}</strong>
          <em>{seconds(fastest.ms)} sur « {fastest.answer} »</em>
        </li>
      )}
      {bestStreak && (
        <li>
          <span>Plus longue série</span>
          <strong>{bestStreak.name}</strong>
          <em>{bestStreak.streak} bonnes réponses d’affilée</em>
        </li>
      )}
      {hardest && (
        <li>
          <span>Le plus dur</span>
          <strong>« {hardest.answer} »</strong>
          <em>{hardest.found === 0 ? 'trouvé par personne' : `trouvé par ${hardest.found} sur ${hardest.players}`}</em>
        </li>
      )}
    </ul>
  )
}
