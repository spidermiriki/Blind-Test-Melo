/* Moteur de partie, côté écran de la salle. C'est lui qui arbitre : il chronomètre
   avec sa propre horloge, note les réponses et décide quand passer à la suite.
   Il ne connaît ni React ni Supabase : il reçoit des réponses, pilote la vidéo
   et prévient quand son état change. */

import {
  ANSWER_MS, buildRounds, gameStats, revealMs, scoreAnswer, shuffleIntoTeams, smallestTeam, teamScores,
  type Mode, type Phase, type PlayedRound, type PlayerScore, type RevealInfo, type Round, type RoundResult, type Snapshot,
} from './game'
import { cleanName, sameName } from './room'
import { FINAL_MULTIPLIER, isFinalRound, streakBonus } from './scoring'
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

/** En réponse libre : essais par manche, et délai minimal entre deux essais. */
export const MAX_TRIES = 6
export const MIN_TRY_INTERVAL_MS = 800

export interface Feedback extends RoundResult {
  playerId: string
  triesLeft?: number                         // en réponse libre
  refused?: 'trop-vite' | 'plus-d-essais'    // essai ignoré, sans être noté
}

/** Ce qu'il faut garder d'une partie en cours pour la reprendre après une interruption. */
export interface GameState {
  players: { id: string; name: string; score: number; streak?: number; team?: number | null }[]
  rounds: { clipId: string; options: string[] | null }[]
  resumeAt: number // indice de la manche à rejouer
  played?: PlayedRound[]
  teamNames?: (string | null)[]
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
  private results = new Map<string, RoundResult & { ms: number }>()
  /** Essais de chaque joueur pendant la manche en cours (réponse libre). */
  private tries = new Map<string, { count: number; last: number }>()
  private questionStart = 0
  private timers: ReturnType<typeof setTimeout>[] = []
  private scoresAtRoundStart = new Map<string, number>()
  /** Bonnes réponses d'affilée de chaque joueur, à la fin de la dernière manche jouée. */
  private streaks = new Map<string, number>()
  /** Manches terminées, pour les statistiques du podium. */
  private played: PlayedRound[] = []
  /** Noms choisis par les équipes (null : nom de leur couleur). */
  private teamNames: (string | null)[] = []

  constructor(
    private readonly clips: Clip[],
    /** `teams` : nombre d'équipes, 0 pour chacun pour soi. */
    private settings: { mode: Mode; rounds: number; teams?: number; history?: PlayHistory },
    private readonly media: Media,
    private readonly onChange: () => void,
    private readonly onFeedback: (feedback: Feedback) => void,
    private readonly now: () => number = () => performance.now(),
  ) {}

  get round(): Round | null {
    return this.rounds[this.index] ?? null
  }

  get teamCount(): number {
    return this.settings.teams ?? 0
  }

  /**
   * Un joueur arrive, ou revient après une coupure : il garde son score et son équipe.
   * En mode équipes, un nouveau venu rejoint l'équipe la moins nombreuse (il peut en changer en salle d'attente).
   */
  /** Joueurs déjà dans la salle (réglages changés) : connus d'avance, ils réapparaissent dès que leur téléphone est vu. */
  welcome(players: { id: string; name: string }[]) {
    for (const { id, name } of players) {
      if (this.players.has(id)) continue
      const team = this.teamCount ? smallestTeam([...this.players.values()], this.teamCount) : null
      this.players.set(id, { id, name, score: 0, online: false, team })
    }
    this.onChange()
  }

  /**
   * Refusé (faux) si un autre joueur de la salle porte déjà ce pseudo, même déconnecté :
   * sa place lui reste réservée.
   */
  join(id: string, name: string): boolean {
    if (this.nameTaken(id, name)) return false
    const existing = this.players.get(id)
    const team = this.teamCount ? existing?.team ?? smallestTeam([...this.players.values()], this.teamCount) : null
    this.players.set(id, { id, name, score: existing?.score ?? 0, online: true, team })
    this.onChange()
    return true
  }

  /** Vrai si un autre joueur que `id` porte déjà ce pseudo. */
  nameTaken(id: string, name: string): boolean {
    return [...this.players.values()].some((p) => p.id !== id && sameName(p.name, name))
  }

  /** Vrai entre deux parties : on peut alors changer d'équipe (pas pendant une partie, même en pause). */
  get teamsOpen(): boolean {
    return this.teamCount > 0 && this.pendingResume === null && (this.phase === 'lobby' || this.phase === 'podium')
  }

  /** Un joueur choisit son équipe. */
  setTeam(id: string, team: number) {
    const player = this.players.get(id)
    if (!player || !this.teamsOpen || !Number.isInteger(team) || team < 0 || team >= this.teamCount) return
    player.team = team
    this.onChange()
  }

  /**
   * Un membre renomme son équipe (vide : retour au nom de sa couleur).
   * Refusé si une autre équipe porte déjà ce nom.
   */
  renameTeam(playerId: string, name: string) {
    const team = this.players.get(playerId)?.team
    if (team == null || !this.teamsOpen) return
    const clean = cleanName(name)
    const taken = teamScores([], this.teamCount, this.teamNames)
      .some((t) => t.id !== team && t.name.toLowerCase() === clean.toLowerCase())
    if (taken) return
    this.teamNames[team] = clean || null
    this.onChange()
  }

  /** Mélange les joueurs connectés en équipes de tailles égales. */
  shuffleTeams() {
    if (!this.teamsOpen) return
    const online = [...this.players.values()].filter((p) => p.online).map((p) => p.id)
    for (const [id, team] of shuffleIntoTeams(online, this.teamCount)) this.players.get(id)!.team = team
    this.onChange()
  }

  setOnline(ids: Set<string>) {
    for (const player of this.players.values()) player.online = ids.has(player.id)
    this.onChange()
  }

  start() {
    this.clearTimers()
    for (const player of this.players.values()) player.score = 0
    this.streaks = new Map()
    this.played = []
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
      players: [...this.players.values()].map(({ id, name, score, team }) => ({
        id, name, score: replaying ? this.scoresAtRoundStart.get(id) ?? 0 : score, streak: this.streaks.get(id) ?? 0, team,
      })),
      rounds: this.rounds.map((r) => ({ clipId: r.clip.id, options: r.options })),
      resumeAt,
      played: this.played,
      teamNames: this.teamNames,
    }
  }

  /** Recharge une partie sauvegardée : elle attend en salle d'attente que l'hôte la relance. */
  restore(state: GameState) {
    const byId = new Map(this.clips.map((c) => [c.id, c]))
    const rounds = state.rounds.map((r) => ({ clip: byId.get(r.clipId), options: r.options }))
    // Un extrait supprimé entre-temps est simplement retiré, sans décaler la reprise.
    const resumeAt = rounds.slice(0, state.resumeAt).filter((r) => r.clip).length
    this.rounds = rounds.filter((r): r is Round => r.clip !== undefined)
    for (const { id, name, score, streak = 0, team = null } of state.players) {
      this.players.set(id, { id, name, score, online: false, team })
      this.streaks.set(id, streak)
    }
    this.played = state.played ?? []
    this.teamNames = state.teamNames ?? []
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

    const ms = this.now() - this.questionStart
    let triesLeft: number | undefined
    if (!round.options) {
      // Anti-triche : sans limite, un script pourrait envoyer tous les titres de la base en une seconde.
      const tries = this.tries.get(playerId) ?? { count: 0, last: -Infinity }
      if (tries.count >= MAX_TRIES) return this.onFeedback({ playerId, correct: false, points: 0, triesLeft: 0, refused: 'plus-d-essais' })
      if (ms - tries.last < MIN_TRY_INTERVAL_MS) return this.onFeedback({ playerId, correct: false, points: 0, triesLeft: MAX_TRIES - tries.count, refused: 'trop-vite' })
      this.tries.set(playerId, { count: tries.count + 1, last: ms })
      triesLeft = MAX_TRIES - tries.count - 1
    }

    const base = scoreAnswer(round, value, ms)
    if (!base.correct && !round.options) {
      // Raté en saisie : on peut retenter, rien n'est retenu.
      this.onFeedback({ playerId, ...base, triesLeft })
      return
    }
    const streak = base.correct ? (this.streaks.get(playerId) ?? 0) + 1 : 0
    const multiplier = this.isFinal() ? FINAL_MULTIPLIER : 1
    const bonus = streakBonus(streak) * multiplier
    const result = { correct: base.correct, points: base.correct ? base.points * multiplier + bonus : 0, bonus, streak, ms }
    this.results.set(playerId, result)
    player.score += result.points
    this.onFeedback({ playerId, correct: result.correct, points: result.points, bonus, streak })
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
            final: this.isFinal(),
          }
        : null,
      stats: this.phase === 'podium' ? gameStats(this.played, [...this.players.values()]) : null,
      teams: this.teamCount ? teamScores([...this.players.values()], this.teamCount, this.teamNames) : null,
      teamsOpen: this.teamsOpen,
    }
  }

  private isFinal(): boolean {
    return isFinalRound(this.index, this.rounds.length)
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
    this.tries = new Map()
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
    // Classement de la manche : seulement ceux qui ont trouvé, du plus rapide au plus lent.
    const foundOrder = [...this.results].filter(([, r]) => r.correct).sort(([, a], [, b]) => a.ms - b.ms).map(([id]) => id)
    this.reveal = {
      index: this.index + 1,
      answer: round.clip.answer,
      results: Object.fromEntries([...this.results].map(([id, { ms: _ms, ...result }]) => [id, { ...result, rank: foundOrder.indexOf(id) + 1 || undefined }])),
    }
    // Une manche sans bonne réponse casse la série.
    for (const id of this.players.keys()) this.streaks.set(id, this.results.get(id)?.correct ? this.results.get(id)!.streak ?? 1 : 0)
    this.played.push({
      answer: round.clip.answer,
      results: Object.fromEntries([...this.results].map(([id, { correct, ms }]) => [id, { correct, ms }])),
    })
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
