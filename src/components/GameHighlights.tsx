import type { GameStats, RoundResult } from '../lib/game'
import { STREAK_START } from '../lib/scoring'

const seconds = (ms: number) => `${(ms / 1000).toFixed(1).replace('.', ',')} s`

/** Annonce de la dernière manche, qui compte double. */
export function FinalBadge() {
  return <p className="final-badge">Manche finale · points doublés</p>
}

/** « Série de 4 · +200 » quand une bonne réponse prolonge une série. */
export function streakText(result: RoundResult | undefined): string {
  if (!result?.correct || (result.streak ?? 0) < STREAK_START) return ''
  return `Série de ${result.streak}${result.bonus ? ` · +${result.bonus} de bonus` : ''}`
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
