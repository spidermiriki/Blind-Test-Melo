/* Moteur de partie, côté écran de la salle. C'est lui qui arbitre : il chronomètre
   avec sa propre horloge, note les réponses et décide quand passer à la suite.
   Il ne connaît ni React ni Supabase : il reçoit des réponses, pilote la vidéo
   et prévient quand son état change. */

import { buildRounds, scoreAnswer, type Mode, type Phase, type PlayerScore, type RevealInfo, type Round, type Snapshot } from './game'
import type { Clip } from './types'

export const COUNTDOWN_SECONDS = 3
export const REVEAL_MS = 12000

/** Ce que le moteur attend du lecteur vidéo. */
export interface Media {
  /** Lance l'extrait (caché derrière le rideau) ; se résout quand le son joue vraiment. */
  play(clip: Clip): Promise<boolean>
  /** Rejoue l'extrait depuis son début, rideau ouvert. */
  reveal(clip: Clip): void
  stop(): void
}

export interface Feedback {
  playerId: string
  correct: boolean
  points: number
}

export class HostGame {
  readonly players = new Map<string, PlayerScore>()
  phase: Phase = 'lobby'
  rounds: Round[] = []
  index = -1
  countdown: number | null = null
  reveal: RevealInfo | null = null
  notice = ''
  private results = new Map<string, { correct: boolean; points: number }>()
  private questionStart = 0
  private timers: ReturnType<typeof setTimeout>[] = []

  constructor(
    private readonly clips: Clip[],
    private settings: { mode: Mode; rounds: number },
    private readonly media: Media,
    private readonly onChange: () => void,
    private readonly onFeedback: (feedback: Feedback) => void,
    private readonly now: () => number = () => performance.now(),
  ) {}

  get round(): Round | null {
    return this.rounds[this.index] ?? null
  }

  /** Un joueur arrive, ou revient après une coupure : il garde son score. */
  join(id: string, name: string) {
    const existing = this.players.get(id)
    this.players.set(id, { id, name, score: existing?.score ?? 0, online: true })
    this.onChange()
  }

  setOnline(ids: Set<string>) {
    for (const player of this.players.values()) player.online = ids.has(player.id)
    this.onChange()
    if (this.phase === 'question') this.endIfEveryoneAnswered()
  }

  start() {
    this.clearTimers()
    for (const player of this.players.values()) player.score = 0
    this.rounds = buildRounds(this.clips, this.settings.rounds, this.settings.mode)
    this.index = -1
    this.notice = ''
    this.nextRound()
  }

  /** Retour à la salle d'attente, avec les mêmes joueurs. */
  backToLobby() {
    this.clearTimers()
    this.media.stop()
    this.phase = 'lobby'
    this.reveal = null
    this.countdown = null
    this.onChange()
  }

  answer(playerId: string, index: number, value: string) {
    const round = this.round
    const player = this.players.get(playerId)
    if (this.phase !== 'question' || !round || !player || index !== this.index + 1) return
    const previous = this.results.get(playerId)
    // En QCM, une seule tentative ; en saisie, on peut réessayer jusqu'à trouver.
    if (previous && (round.options || previous.correct)) return

    const result = scoreAnswer(round, value, this.now() - this.questionStart)
    if (round.options || result.correct) this.results.set(playerId, result)
    if (result.correct) player.score += result.points
    this.onFeedback({ playerId, ...result })
    this.onChange()
    this.endIfEveryoneAnswered()
  }

  /** L'hôte passe à la suite sans attendre la fin du chrono ou de la révélation. */
  skip() {
    if (this.phase === 'question') this.endQuestion()
    else if (this.phase === 'reveal') this.nextRound()
  }

  snapshot(): Snapshot {
    const round = this.round
    const answered = [...this.results.entries()]
      .filter(([, r]) => this.settings.mode === 'qcm' || r.correct)
      .map(([id]) => id)
    return {
      phase: this.phase,
      players: [...this.players.values()],
      countdown: this.countdown,
      answered,
      reveal: this.reveal,
      question: round && (this.phase === 'question' || this.phase === 'countdown')
        ? {
            index: this.index + 1,
            total: this.rounds.length,
            mode: this.settings.mode,
            category: round.clip.category,
            options: this.phase === 'question' ? round.options : null,
            durationMs: round.clip.duration_seconds * 1000,
            remainingMs: this.phase === 'question' ? this.remainingMs() : round.clip.duration_seconds * 1000,
          }
        : null,
    }
  }

  remainingMs(): number {
    const round = this.round
    if (!round || this.phase !== 'question') return 0
    return Math.max(0, round.clip.duration_seconds * 1000 - (this.now() - this.questionStart))
  }

  destroy() {
    this.clearTimers()
    this.media.stop()
  }

  private nextRound() {
    this.clearTimers()
    this.media.stop()
    this.results = new Map()
    this.reveal = null
    this.index++
    if (this.index >= this.rounds.length) {
      this.phase = 'podium'
      this.countdown = null
      this.onChange()
      return
    }
    this.phase = 'countdown'
    this.countdown = COUNTDOWN_SECONDS
    this.onChange()
    for (let s = 1; s <= COUNTDOWN_SECONDS; s++) {
      this.later(s * 1000, () => {
        this.countdown = COUNTDOWN_SECONDS - s
        this.onChange()
        if (this.countdown === 0) this.beginQuestion()
      })
    }
  }

  private async beginQuestion() {
    const round = this.round!
    const index = this.index
    const playing = await this.media.play(round.clip)
    if (this.index !== index || this.phase !== 'countdown') return // l'hôte a changé d'avis entre-temps
    if (!playing) {
      // Vidéo indisponible (supprimée, bloquée en intégration…) : on passe à la suivante.
      this.notice = `L’extrait « ${round.clip.answer} » n’a pas pu être lu : manche passée.`
      this.nextRound()
      return
    }
    this.notice = ''
    this.phase = 'question'
    this.countdown = null
    this.questionStart = this.now()
    this.onChange()
    this.later(round.clip.duration_seconds * 1000, () => this.endQuestion())
  }

  private endIfEveryoneAnswered() {
    const online = [...this.players.values()].filter((p) => p.online)
    const done = online.every((p) => {
      const r = this.results.get(p.id)
      return r && (this.settings.mode === 'qcm' || r.correct)
    })
    if (online.length > 0 && done) this.endQuestion()
  }

  private endQuestion() {
    if (this.phase !== 'question') return
    this.clearTimers()
    const round = this.round!
    this.phase = 'reveal'
    this.reveal = {
      index: this.index + 1,
      answer: round.clip.answer,
      results: Object.fromEntries(this.results),
    }
    this.media.reveal(round.clip)
    this.onChange()
    this.later(REVEAL_MS, () => this.nextRound())
  }

  private later(ms: number, action: () => void) {
    this.timers.push(setTimeout(action, ms))
  }

  private clearTimers() {
    this.timers.forEach(clearTimeout)
    this.timers = []
  }
}
