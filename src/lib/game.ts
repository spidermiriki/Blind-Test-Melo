import { isAnswerCorrect, sameWork } from './answers'
import { allAnswers } from './clipForm'
import { pickOptions } from './distractors'
import { pointsFor } from './scoring'
import type { Category, Clip } from './types'

export type Mode = 'qcm' | 'saisie'

/** Une manche : l'extrait joué et, en QCM, les propositions affichées. */
export interface Round {
  clip: Clip
  options: string[] | null
}

/** Ce que l'écran de la salle envoie aux téléphones. Jamais la réponse avant la révélation. */
export type Phase = 'lobby' | 'countdown' | 'question' | 'reveal' | 'podium'

export interface PlayerScore {
  id: string
  name: string
  score: number
  online: boolean
}

export interface QuestionInfo {
  index: number            // numéro de la manche, à partir de 1
  total: number
  mode: Mode
  category: Category
  options: string[] | null
  remainingMs: number      // temps restant au moment de l'envoi
  durationMs: number
  final: boolean           // dernière manche : points doublés
}

/** Résultat d'un joueur sur une manche. `bonus` (série) est compris dans `points`. */
export interface RoundResult {
  correct: boolean
  points: number
  bonus?: number
  streak?: number          // bonnes réponses d'affilée, celle-ci comprise
}

export interface RevealInfo {
  index: number
  answer: string
  results: Record<string, RoundResult>
}

/** Une manche terminée, pour les statistiques de fin de partie. */
export interface PlayedRound {
  answer: string
  results: Record<string, { correct: boolean; ms: number }>
}

export interface GameStats {
  fastest: { name: string; ms: number; answer: string } | null
  bestStreak: { name: string; streak: number } | null
  hardest: { answer: string; found: number; players: number } | null
}

export interface Snapshot {
  phase: Phase
  players: PlayerScore[]
  question: QuestionInfo | null
  reveal: RevealInfo | null
  answered: string[]       // joueurs qui ont déjà répondu (bonne réponse en saisie)
  countdown: number | null
  stats: GameStats | null  // au podium seulement
}

export const MAX_ROUNDS = 30

/** Temps pour répondre : toujours le même, même si tout le monde a déjà répondu. */
export const ANSWER_MS = 10000
const MIN_REVEAL_MS = 5000

/**
 * Durée de la révélation : l'extrait continue sans coupure, rideau ouvert,
 * jusqu'à la fin de sa durée totale (au moins quelques secondes).
 */
export function revealMs(clip: Clip): number {
  return Math.max(MIN_REVEAL_MS, clip.duration_seconds * 1000 - ANSWER_MS)
}

function shuffle<T>(items: T[], random: () => number): T[] {
  const result = [...items]
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1))
    ;[result[i], result[j]] = [result[j], result[i]]
  }
  return result
}

/**
 * Tire les manches au hasard parmi les extraits des catégories choisies, en piochant
 * d'abord dans ceux qui n'ont pas encore été joués ce soir (`alreadyPlayed`).
 * Une œuvre ne sort qu'une fois par partie : si Naruto a plusieurs openings,
 * un seul d'entre eux est joué.
 */
export function buildRounds(
  clips: Clip[],
  count: number,
  mode: Mode,
  random: () => number = Math.random,
  alreadyPlayed: Set<string> = new Set(),
): Round[] {
  const fresh = shuffle(clips.filter((c) => !alreadyPlayed.has(c.id)), random)
  const replays = shuffle(clips.filter((c) => alreadyPlayed.has(c.id)), random)
  const oneByWork: Clip[] = []
  for (const clip of [...fresh, ...replays]) {
    if (!oneByWork.some((kept) => sameWork(kept, clip))) oneByWork.push(clip)
  }
  return oneByWork.slice(0, Math.max(1, Math.min(count, MAX_ROUNDS))).map((clip) => ({
    clip,
    options: mode === 'qcm' ? pickOptions(clip, clips, random) : null,
  }))
}

/** Points gagnés pour une réponse : 0 si elle est fausse. */
export function scoreAnswer(round: Round, value: string, elapsedMs: number): { correct: boolean; points: number } {
  const correct = round.options
    ? value === round.clip.answer
    : isAnswerCorrect(value, allAnswers(round.clip))
  return { correct, points: correct ? pointsFor(elapsedMs, ANSWER_MS) : 0 }
}

/**
 * Les faits marquants de la partie : la réponse la plus rapide, la plus longue série
 * de bonnes réponses et l'extrait le moins trouvé.
 */
export function gameStats(played: PlayedRound[], players: { id: string; name: string }[]): GameStats {
  let fastest: GameStats['fastest'] = null
  let hardest: GameStats['hardest'] = null
  for (const round of played) {
    let found = 0
    for (const player of players) {
      const result = round.results[player.id]
      if (!result?.correct) continue
      found++
      if (!fastest || result.ms < fastest.ms) fastest = { name: player.name, ms: result.ms, answer: round.answer }
    }
    if (!hardest || found < hardest.found) hardest = { answer: round.answer, found, players: players.length }
  }

  let bestStreak: GameStats['bestStreak'] = null
  for (const player of players) {
    let current = 0
    for (const round of played) {
      current = round.results[player.id]?.correct ? current + 1 : 0
      // Une série commence à 2 bonnes réponses d'affilée.
      if (current >= 2 && (!bestStreak || current > bestStreak.streak)) bestStreak = { name: player.name, streak: current }
    }
  }

  // Un seul extrait joué : rien de « plus dur » à comparer.
  return { fastest, bestStreak, hardest: played.length > 1 ? hardest : null }
}

/** Classement : meilleur score d'abord, puis par ordre alphabétique. */
export function ranking(players: PlayerScore[]): PlayerScore[] {
  return [...players].sort((a, b) => b.score - a.score || a.name.localeCompare(b.name))
}
