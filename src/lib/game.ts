import { isAnswerCorrect, sameWork } from './answers'
import { allAnswers } from './clipForm'
import { optionPicker } from './distractors'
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
  team?: number | null     // en mode équipes : indice dans TEAM_NAMES
}

/** Les équipes possibles, dans l'ordre (chacune a sa couleur à l'écran) : leur nom tant qu'elles n'en ont pas choisi. */
export const TEAM_NAMES = ['Velours', 'Laiton', 'Émeraude', 'Saphir'] as const
export const MIN_TEAMS = 2
export const MAX_TEAMS = TEAM_NAMES.length

export interface TeamScore {
  id: number
  name: string
  score: number            // moyenne des points de ses membres
  members: number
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
  rank?: number            // place parmi ceux qui ont trouvé cette manche, du plus rapide au plus lent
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
  teams: TeamScore[] | null // null en chacun pour soi
  teamsOpen: boolean       // les joueurs peuvent changer d'équipe (entre deux parties)
}

export const MAX_ROUNDS = 500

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
 * Tire les manches au hasard parmi les extraits des catégories choisies.
 * - Les catégories tournent dans un ordre fixe tiré au début (Animé, Film, Musique, Animé, Film…),
 *   pour qu'elles passent autant de fois les unes que les autres.
 * - Dans chaque catégorie, on pioche d'abord les extraits pas encore joués ce soir (`alreadyPlayed`).
 * - Une œuvre ne sort qu'une fois par partie : si Naruto a plusieurs openings, un seul d'entre eux est joué.
 */
export function buildRounds(
  clips: Clip[],
  count: number,
  mode: Mode,
  random: () => number = Math.random,
  alreadyPlayed: Set<string> = new Set(),
): Round[] {
  const queues = new Map<Category, Clip[]>()
  for (const category of shuffle([...new Set(clips.map((c) => c.category))], random)) {
    const inCategory = clips.filter((c) => c.category === category)
    queues.set(category, [
      ...shuffle(inCategory.filter((c) => !alreadyPlayed.has(c.id)), random),
      ...shuffle(inCategory.filter((c) => alreadyPlayed.has(c.id)), random),
    ])
  }

  const total = Math.max(1, Math.min(count, MAX_ROUNDS))
  const picked: Clip[] = []
  // Un tour = un extrait par catégorie, toujours dans le même ordre ; une catégorie épuisée laisse sa place.
  while (picked.length < total && [...queues.values()].some((queue) => queue.length > 0)) {
    for (const queue of queues.values()) {
      if (picked.length === total) break
      let clip = queue.shift()
      while (clip && picked.some((kept) => sameWork(kept, clip!))) clip = queue.shift()
      if (clip) picked.push(clip)
    }
  }

  const pickOptions = mode === 'qcm' ? optionPicker(clips) : null
  return picked.map((clip) => ({
    clip,
    options: pickOptions ? pickOptions(clip, random) : null,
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

/**
 * Score des équipes : la moyenne des points de leurs membres, pour qu'une équipe
 * plus nombreuse ne soit pas avantagée. Classées de la meilleure à la moins bonne,
 * les équipes vides en dernier. `names` : noms choisis par les équipes (sinon celui de leur couleur).
 */
export function teamScores(players: PlayerScore[], teamCount: number, names: (string | null)[] = []): TeamScore[] {
  return TEAM_NAMES.slice(0, teamCount)
    .map((color, id) => {
      const members = players.filter((p) => p.team === id)
      const total = members.reduce((sum, p) => sum + p.score, 0)
      return { id, name: names[id] || color, score: members.length ? Math.round(total / members.length) : 0, members: members.length }
    })
    .sort((a, b) => Number(b.members > 0) - Number(a.members > 0) || b.score - a.score || a.id - b.id)
}

/** L'équipe la moins nombreuse (la première en cas d'égalité), pour placer un nouveau venu. */
export function smallestTeam(players: PlayerScore[], teamCount: number): number {
  const sizes = Array.from({ length: teamCount }, (_, id) => players.filter((p) => p.team === id).length)
  return sizes.indexOf(Math.min(...sizes))
}

/** Répartit les joueurs au hasard en équipes de tailles égales (à un joueur près). */
export function shuffleIntoTeams(ids: string[], teamCount: number, random: () => number = Math.random): Map<string, number> {
  const shuffled = [...ids]
  for (let i = shuffled.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1))
    ;[shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]]
  }
  return new Map(shuffled.map((id, i) => [id, i % teamCount]))
}

/** Classement : meilleur score d'abord, puis par ordre alphabétique. */
export function ranking(players: PlayerScore[]): PlayerScore[] {
  return [...players].sort((a, b) => b.score - a.score || a.name.localeCompare(b.name))
}
