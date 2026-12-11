/* Moteur de partie, côté écran de la salle. C'est lui qui arbitre : il chronomètre
   avec sa propre horloge, note les réponses et décide quand passer à la suite.
   Il ne connaît ni React ni Supabase : il reçoit des réponses, pilote la vidéo
   et prévient quand son état change. */

import { ANSWER_MS, buildRounds, revealMs, scoreAnswer, type Mode, type Phase, type PlayerScore, type RevealInfo, type Round, type Snapshot } from './game'
import type { Clip } from './types'

export const COUNTDOWN_SECONDS = 3

/** Ce que le moteur attend du lecteur vidéo. */
export interface Media {
  /** Lance l'extrait (caché derrière le rideau) ; se résout quand le son joue vraiment. */
  play(clip: Clip): Promise<boolean>
  /** Rideau ouvert : l'extrait continue là où il en est, sans coupure. */
  reveal(clip: Clip): void
  stop(): void
}

/** Extraits déjà joués ce soir (voir history.ts), pour ne pas les resservir trop vite. */
export interface PlayHistory {
  played(): Set<string>
  add(clipId: string): void
}

export interface Feedback {
  playerId: string
  correct: boolean
  points: number
}

/** Ce qu'il faut garder d'une partie en cours pour la reprendre après une interruption. */
export interface GameState {
  players: { id: string; name: string; score: number }[]
  rounds: { clipId: string; options: string[] | null }[]
  resumeAt: number // indice de la manche à rejouer
}

export class HostGame {
  readonly players = new Map<string, PlayerScore>()
  phase: Phase = 'lobby'
  rounds: Round[] = []
  index = -1
  countdown: number | null = null
  reveal: RevealInfo | null = null
  notice = ''
  /** Partie interrompue (rechargement, onglet caché) : manche où elle reprendra. */
  pendingResume: number | null = null
  private results = new Map<string, { correct: boolean; points: number }>()
  private questionStart = 0
  private timers: ReturnType<typeof setTimeout>[] = []
  private scoresAtRoundStart = new Map<string, number>()

  constructor(
    private readonly clips: Clip[],
    private settings: { mode: Mode; rounds: number; history?: PlayHistory },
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
  }

  start() {
    this.clearTimers()
    for (const player of this.players.values()) player.score = 0
    this.rounds = buildRounds(this.clips, this.settings.rounds, this.settings.mode, Math.random, this.settings.history?.played())
    this.index = -1
    this.notice = ''
    this.pendingResume = null
    this.nextRound()
  }

  /** Retour à la salle d'attente, avec les mêmes joueurs. */
  backToLobby() {
    this.pendingResume = null
    this.toLobby()
    this.onChange()
  }

  /**
   * Ce qu'il faut sauvegarder pour reprendre la partie, ou null s'il n'y a rien à reprendre.
   * Une manche interrompue avant sa révélation sera rejouée, avec les scores d'avant cette manche.
   */
  exportState(): GameState | null {
    let resumeAt: number
    if (this.pendingResume !== null) resumeAt = this.pendingResume
    else if (this.phase === 'countdown' || this.phase === 'question') resumeAt = this.index
    else if (this.phase === 'reveal') resumeAt = this.index + 1
    else return null
    if (resumeAt >= this.rounds.length) return null

    const replaying = this.pendingResume === null && resumeAt === this.index
    return {
      players: [...this.players.values()].map(({ id, name, score }) => ({
        id, name, score: replaying ? this.scoresAtRoundStart.get(id) ?? 0 : score,
      })),
      rounds: this.rounds.map((r) => ({ clipId: r.clip.id, options: r.options })),
      resumeAt,
    }
  }

  /** Recharge une partie sauvegardée : elle attend en salle d'attente que l'hôte la relance. */
  restore(state: GameState) {
    const byId = new Map(this.clips.map((c) => [c.id, c]))
    const rounds = state.rounds.map((r) => ({ clip: byId.get(r.clipId), options: r.options }))
    // Un extrait supprimé entre-temps est simplement retiré, sans décaler la reprise.
    const resumeAt = rounds.slice(0, state.resumeAt).filter((r) => r.clip).length
    this.rounds = rounds.filter((r): r is Round => r.clip !== undefined)
    for (const p of state.players) this.players.set(p.id, { ...p, online: false })
    this.pendingResume = resumeAt < this.rounds.length ? resumeAt : null
    this.onChange()
  }

  /** Met la partie en attente (l'écran de la salle n'est plus visible) : la manche en cours sera rejouée. */
  suspend() {
    const state = this.exportState()
    if (!state || this.pendingResume !== null) return
    for (const p of state.players) this.players.get(p.id)!.score = p.score
    this.pendingResume = state.resumeAt
    this.toLobby()
    this.notice = 'Séance en pause : l’écran de la salle a été quitté.'
    this.onChange()
  }

  /** Relance une partie interrompue, à la manche prévue. */
  resume() {
    if (this.pendingResume === null) return
    this.index = this.pendingResume - 1
    this.pendingResume = null
    this.notice = ''
    this.nextRound()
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
    // Pas de révélation anticipée : le chrono va toujours jusqu'au bout, pour le suspense.
    this.onChange()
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
            durationMs: ANSWER_MS,
            remainingMs: this.phase === 'question' ? this.remainingMs() : ANSWER_MS,
          }
        : null,
    }
  }

  remainingMs(): number {
    if (!this.round || this.phase !== 'question') return 0
    return Math.max(0, ANSWER_MS - (this.now() - this.questionStart))
  }

  destroy() {
    this.clearTimers()
    this.media.stop()
  }

  private toLobby() {
    this.clearTimers()
    this.media.stop()
    this.phase = 'lobby'
    this.reveal = null
    this.countdown = null
  }

  private nextRound() {
    this.clearTimers()
    this.media.stop()
    this.results = new Map()
    this.reveal = null
    this.index++
    this.scoresAtRoundStart = new Map([...this.players.values()].map((p) => [p.id, p.score]))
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
    this.settings.history?.add(round.clip.id)
    this.onChange()
    this.later(ANSWER_MS, () => this.endQuestion())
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
    this.later(revealMs(round.clip), () => this.nextRound())
  }

  private later(ms: number, action: () => void) {
    this.timers.push(setTimeout(action, ms))
  }

  private clearTimers() {
    this.timers.forEach(clearTimeout)
    this.timers = []
  }
}
