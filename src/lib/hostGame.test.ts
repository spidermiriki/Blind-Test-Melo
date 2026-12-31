import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { COUNTDOWN_SECONDS, HostGame, MAX_TRIES, MIN_TRY_INTERVAL_MS, type Feedback, type Media } from './hostGame'
import { ANSWER_MS, revealMs, teamScores, type Mode } from './game'
import type { Clip } from './types'

const clip = (id: string, answer: string): Clip => ({
  id, youtube_id: 'dQw4w9WgXcQ', start_seconds: 10, duration_seconds: 20,
  category: 'anime', answer, accepted_answers: [],
})

const CLIPS = [clip('1', 'Naruto'), clip('2', 'One Piece')]

function setup(mode: Mode, playable = true) {
  const media: Media & { revealed: string[] } = {
    revealed: [],
    play: vi.fn(async () => playable),
    reveal(c) { this.revealed.push(c.answer) },
    stop: vi.fn(),
  }
  const feedback: Feedback[] = []
  const game = new HostGame(CLIPS, { mode, rounds: 2 }, media, () => {}, (f) => feedback.push(f), () => Date.now())
  game.join('a', 'Alice')
  game.join('b', 'Bob')
  return { game, media, feedback }
}

/** Avance jusqu'au début de la manche en cours (après le compte à rebours). */
async function toQuestion() {
  await vi.advanceTimersByTimeAsync(COUNTDOWN_SECONDS * 1000)
}

describe('pseudos', () => {
  it('refuse un pseudo déjà pris, aux majuscules, accents et espaces près', () => {
    const { game } = setup('qcm')
    expect(game.join('c', 'alice')).toBe(false)
    expect(game.join('c', '  ALICE ')).toBe(false)
    expect(game.join('c', 'Bób')).toBe(false)
    expect(game.players.has('c')).toBe(false)
    expect(game.join('c', 'Alicia')).toBe(true)
  })

  it('laisse un joueur revenir avec son propre pseudo, et garde celui d’un absent', () => {
    const { game } = setup('qcm')
    expect(game.join('a', 'Alice')).toBe(true)
    game.setOnline(new Set(['b']))           // Alice est partie : son pseudo lui reste réservé
    expect(game.join('c', 'Alice')).toBe(false)
    expect(game.join('a', 'Alice')).toBe(true)
  })
})

describe('déroulement d’une partie', () => {
  beforeEach(() => vi.useFakeTimers())
  afterEach(() => vi.useRealTimers())

  it('joue toutes les manches jusqu’au podium', async () => {
    const { game, media } = setup('saisie')
    game.start()
    expect(game.snapshot().phase).toBe('countdown')

    for (let round = 1; round <= 2; round++) {
      await toQuestion()
      const snap = game.snapshot()
      expect(snap.phase).toBe('question')
      expect(snap.question?.index).toBe(round)
      expect(snap.question?.options).toBeNull()
      expect(JSON.stringify(snap)).not.toContain(game.round!.clip.answer) // la réponse ne fuite jamais

      await vi.advanceTimersByTimeAsync(ANSWER_MS) // personne ne trouve : fin du chrono
      expect(game.snapshot().phase).toBe('reveal')
      expect(game.snapshot().reveal?.answer).toBe(game.round!.clip.answer)
      await vi.advanceTimersByTimeAsync(revealMs(game.round!.clip)) // le reste de l'extrait : 20 − 10 = 10 s
    }
    expect(game.snapshot().phase).toBe('podium')
    expect(media.revealed).toHaveLength(2)
  })

  it('en saisie, on peut réessayer jusqu’à trouver, et les plus rapides gagnent plus', async () => {
    const { game, feedback } = setup('saisie')
    game.start()
    await toQuestion()
    const answer = game.round!.clip.answer

    game.answer('a', 1, 'pas du tout')
    expect(feedback.at(-1)).toEqual({ playerId: 'a', correct: false, points: 0, triesLeft: 5 })
    await vi.advanceTimersByTimeAsync(MIN_TRY_INTERVAL_MS) // un essai à la fois
    game.answer('a', 1, answer)
    expect(feedback.at(-1)).toMatchObject({ playerId: 'a', correct: true, points: 944 }) // trouvé en 0,8 s

    await vi.advanceTimersByTimeAsync(ANSWER_MS / 2 - MIN_TRY_INTERVAL_MS)
    game.answer('b', 1, answer.toLowerCase())
    expect(feedback.at(-1)).toMatchObject({ playerId: 'b', correct: true, points: 650 })
    expect(game.players.get('a')?.score).toBe(944)

    // Tout le monde a trouvé, mais le chrono va jusqu'au bout pour le suspense.
    expect(game.snapshot().phase).toBe('question')
    await vi.advanceTimersByTimeAsync(ANSWER_MS / 2)
    expect(game.snapshot().phase).toBe('reveal')
  })

  it('laisse toujours 10 secondes pour répondre et reprend l’extrait sans coupure', async () => {
    const { game, media } = setup('qcm')
    game.start()
    await toQuestion()
    expect(game.snapshot().question?.durationMs).toBe(10000)
    await vi.advanceTimersByTimeAsync(9900)
    expect(game.snapshot().phase).toBe('question')
    await vi.advanceTimersByTimeAsync(100)
    expect(game.snapshot().phase).toBe('reveal')
    expect(media.play).toHaveBeenCalledTimes(1) // la vidéo n'est pas relancée à la révélation
    expect(media.revealed).toHaveLength(1)
  })

  it('en QCM, une seule tentative par manche', async () => {
    const { game } = setup('qcm')
    game.start()
    await toQuestion()
    const { options } = game.snapshot().question!
    expect(options).toHaveLength(4)
    const wrong = options!.find((o) => o !== game.round!.clip.answer)!

    game.answer('a', 1, wrong)
    game.answer('a', 1, game.round!.clip.answer) // ignorée
    expect(game.players.get('a')?.score).toBe(0)
    expect(game.snapshot().answered).toEqual(['a'])
  })

  it('ignore les réponses hors délai ou pour une autre manche', async () => {
    const { game } = setup('saisie')
    game.start()
    game.answer('a', 1, CLIPS[0].answer) // pendant le compte à rebours
    await toQuestion()
    game.answer('a', 2, game.round!.clip.answer) // mauvaise manche
    expect(game.players.get('a')?.score).toBe(0)
  })

  it('un joueur qui se reconnecte garde son score', async () => {
    const { game } = setup('saisie')
    game.start()
    await toQuestion()
    game.answer('a', 1, game.round!.clip.answer)
    game.setOnline(new Set(['b']))
    game.join('a', 'Alice')
    expect(game.players.get('a')).toMatchObject({ score: 1000, online: true })
  })

  it('passe la manche si la vidéo ne peut pas être lue', async () => {
    const { game } = setup('saisie', false)
    game.start()
    await toQuestion()
    expect(game.notice).toMatch(/n’a pas pu être lu/)
    expect(game.snapshot().phase).toBe('countdown')
    expect(game.index).toBe(1)
  })

  it('reprend une partie interrompue en rejouant la manche en cours, scores d’avant compris', async () => {
    const { game } = setup('saisie')
    game.start()
    await toQuestion()
    game.answer('a', 1, game.round!.clip.answer)
    expect(game.players.get('a')?.score).toBe(1000)

    // L'écran de la salle se recharge en pleine manche 1.
    const state = game.exportState()!
    expect(state.resumeAt).toBe(0)
    expect(state.players.find((p) => p.id === 'a')?.score).toBe(0) // ses points de la manche rejouée ne comptent pas

    const { game: reloaded } = setup('saisie')
    reloaded.restore(state)
    expect(reloaded.snapshot().phase).toBe('lobby')
    expect(reloaded.pendingResume).toBe(0)
    expect(reloaded.exportState()).toEqual(state) // tant qu'on n'a pas repris, la sauvegarde reste la même
    reloaded.resume()
    await toQuestion()
    expect(reloaded.snapshot().question?.index).toBe(1)
    expect(reloaded.round!.clip.id).toBe(game.round!.clip.id)
  })

  it('après une révélation, reprend à la manche suivante en gardant les points', async () => {
    const { game } = setup('saisie')
    game.start()
    await toQuestion()
    game.answer('a', 1, game.round!.clip.answer)
    game.skip()
    expect(game.exportState()).toMatchObject({ resumeAt: 1 })
    expect(game.exportState()!.players.find((p) => p.id === 'a')?.score).toBe(1000)
  })

  it('se met en pause quand l’écran de la salle est quitté', async () => {
    const { game, media } = setup('saisie')
    game.start()
    await toQuestion()
    game.suspend()
    expect(game.snapshot().phase).toBe('lobby')
    expect(game.pendingResume).toBe(0)
    expect(media.stop).toHaveBeenCalled()
    await vi.advanceTimersByTimeAsync(60000) // plus rien ne bouge pendant la pause
    expect(game.snapshot().phase).toBe('lobby')
    game.resume()
    expect(game.snapshot().phase).toBe('countdown')
    expect(game.index).toBe(0)
  })

  it('rien à sauvegarder avant le début ni après le podium', async () => {
    const { game } = setup('saisie')
    expect(game.exportState()).toBeNull()
    game.start()
    game.skip()
    await toQuestion(); game.skip(); game.skip()
    await toQuestion(); game.skip(); game.skip()
    expect(game.snapshot().phase).toBe('podium')
    expect(game.exportState()).toBeNull()
  })

  it('récompense les séries et double la manche finale', async () => {
    const clips = ['Naruto', 'One Piece', 'Bleach', 'Death Note'].map((a, i) => clip(String(i + 10), a))
    const feedback: Feedback[] = []
    const media: Media = { play: async () => true, reveal() {}, stop() {} }
    const game = new HostGame(clips, { mode: 'saisie', rounds: 4 }, media, () => {}, (f) => feedback.push(f), () => Date.now())
    game.join('a', 'Alice')
    game.join('b', 'Bob')
    game.start()

    const points: number[] = []
    for (let round = 1; round <= 4; round++) {
      await toQuestion()
      expect(game.snapshot().question?.final).toBe(round === 4)
      game.answer('a', round, game.round!.clip.answer) // Alice répond tout de suite, à chaque fois
      if (round === 1) game.answer('b', round, game.round!.clip.answer) // Bob seulement à la première
      points.push(feedback.filter((f) => f.playerId === 'a').at(-1)!.points)
      game.skip()
      game.skip()
    }
    // 1000, 1000, puis +100 de série à la 3e, et la 4e double tout : (1000 + 200) × 2
    expect(points).toEqual([1000, 1000, 1100, 2400])
    expect(feedback.at(-1)).toMatchObject({ streak: 4, bonus: 400 })

    expect(game.snapshot().phase).toBe('podium')
    expect(game.snapshot().stats).toMatchObject({
      fastest: { name: 'Alice', ms: 0 },
      bestStreak: { name: 'Alice', streak: 4 },
      hardest: { found: 1, players: 2 },
    })
  })

  it('une mauvaise réponse casse la série', async () => {
    const { game, feedback } = setup('qcm')
    game.start()
    await toQuestion()
    game.answer('a', 1, game.round!.clip.answer)
    game.skip(); game.skip()
    await toQuestion()
    game.answer('a', 2, game.round!.options!.find((o) => o !== game.round!.clip.answer)!)
    expect(feedback.at(-1)).toMatchObject({ correct: false, points: 0, streak: 0 })
  })

  it('en équipes, chacun rejoint la moins nombreuse, peut en changer entre deux parties, et l’équipe a la moyenne', async () => {
    const media: Media = { play: async () => true, reveal() {}, stop() {} }
    const game = new HostGame(CLIPS, { mode: 'saisie', rounds: 2, teams: 2 }, media, () => {}, () => {}, () => Date.now())
    game.join('a', 'Alice')
    game.join('b', 'Bob')
    game.join('c', 'Chloé')
    expect([...game.players.values()].map((p) => p.team)).toEqual([0, 1, 0])

    game.setTeam('c', 1)
    expect(game.players.get('c')?.team).toBe(1)
    game.setTeam('c', 7) // équipe qui n'existe pas : ignoré
    expect(game.players.get('c')?.team).toBe(1)

    game.start()
    game.setTeam('a', 1) // en pleine partie : ignoré
    expect(game.players.get('a')?.team).toBe(0)

    await toQuestion()
    game.answer('a', 1, game.round!.clip.answer) // 1000 pour Velours (seule)
    game.answer('b', 1, game.round!.clip.answer) // 1000 pour Bob, 0 pour Chloé : Laiton fait 500 de moyenne
    expect(game.snapshot().teams).toEqual([
      { id: 0, name: 'Velours', score: 1000, members: 1 },
      { id: 1, name: 'Laiton', score: 500, members: 2 },
    ])
  })

  it('chaque équipe peut choisir son nom, différent des autres', () => {
    const media: Media = { play: async () => true, reveal() {}, stop() {} }
    const game = new HostGame(CLIPS, { mode: 'saisie', rounds: 2, teams: 2 }, media, () => {}, () => {}, () => Date.now())
    game.join('a', 'Alice') // Velours
    game.join('b', 'Bob')   // Laiton
    const names = () => [...game.snapshot().teams!].sort((x, y) => x.id - y.id).map((t) => t.name)

    game.renameTeam('a', '  Les   Otakus ')
    expect(names()).toEqual(['Les Otakus', 'Laiton'])
    game.renameTeam('b', 'les otakus') // déjà pris par l'autre équipe : refusé
    expect(names()).toEqual(['Les Otakus', 'Laiton'])
    game.renameTeam('b', 'Velours') // le nom de couleur libéré peut être repris
    expect(names()).toEqual(['Les Otakus', 'Velours'])

    game.start()
    game.renameTeam('a', 'Pendant la partie') // en pleine partie : refusé
    expect(names()).toEqual(['Les Otakus', 'Velours'])
    game.renameTeam('a', '') // vide : retour au nom de la couleur (entre deux parties seulement)
    expect(names()[0]).toBe('Les Otakus')
  })

  it('classe les équipes vides en dernier', () => {
    const players = [
      { id: 'a', name: 'A', score: 0, online: true, team: 1 },
      { id: 'b', name: 'B', score: 400, online: true, team: 2 },
    ]
    expect(teamScores(players, 3).map((t) => t.name)).toEqual(['Émeraude', 'Laiton', 'Velours'])
  })

  it('mélange les équipes en parts égales', () => {
    const media: Media = { play: async () => true, reveal() {}, stop() {} }
    const game = new HostGame(CLIPS, { mode: 'qcm', rounds: 2, teams: 3 }, media, () => {}, () => {}, () => Date.now())
    for (const id of 'abcdefg') game.join(id, id)
    game.shuffleTeams()
    const sizes = [0, 1, 2].map((t) => [...game.players.values()].filter((p) => p.team === t).length).sort()
    expect(sizes).toEqual([2, 2, 3])
  })

  it('en saisie, limite les essais : un à la fois et 6 par manche', async () => {
    const { game, feedback } = setup('saisie')
    game.start()
    await toQuestion()
    const answer = game.round!.clip.answer

    game.answer('a', 1, 'raté 1')
    expect(feedback.at(-1)).toMatchObject({ correct: false, triesLeft: 5 })
    game.answer('a', 1, answer) // aussitôt après : ignoré, même juste
    expect(feedback.at(-1)).toMatchObject({ correct: false, points: 0, refused: 'trop-vite' })

    for (let i = 2; i <= MAX_TRIES; i++) {
      await vi.advanceTimersByTimeAsync(MIN_TRY_INTERVAL_MS)
      game.answer('a', 1, `raté ${i}`)
    }
    expect(feedback.at(-1)).toMatchObject({ correct: false, triesLeft: 0 })
    await vi.advanceTimersByTimeAsync(MIN_TRY_INTERVAL_MS)
    game.answer('a', 1, answer) // 7e essai : refusé
    expect(feedback.at(-1)).toMatchObject({ refused: 'plus-d-essais' })
    expect(game.players.get('a')?.score).toBe(0)

    // Les autres joueurs ne sont pas concernés, et tout repart à zéro à la manche suivante.
    game.answer('b', 1, answer)
    expect(feedback.at(-1)).toMatchObject({ playerId: 'b', correct: true })
    game.skip(); game.skip()
    await toQuestion()
    game.answer('a', 2, game.round!.clip.answer)
    expect(feedback.at(-1)).toMatchObject({ playerId: 'a', correct: true })
  })

  it('après un changement de réglages, retrouve les joueurs de la salle', () => {
    const media: Media = { play: async () => true, reveal() {}, stop() {} }
    const game = new HostGame(CLIPS, { mode: 'qcm', rounds: 2 }, media, () => {}, () => {}, () => Date.now())
    game.welcome([{ id: 'a', name: 'Alice' }, { id: 'b', name: 'Bob' }])
    expect(game.snapshot().players.map((p) => [p.name, p.score, p.online])).toEqual([['Alice', 0, false], ['Bob', 0, false]])
    game.setOnline(new Set(['a', 'b'])) // les téléphones, restés connectés, sont vus aussitôt
    expect(game.snapshot().players.every((p) => p.online)).toBe(true)
  })

  it('classe chaque manche parmi ceux qui ont trouvé seulement, du plus rapide au plus lent', async () => {
    const media: Media = { play: async () => true, reveal() {}, stop() {} }
    const game = new HostGame(CLIPS, { mode: 'saisie', rounds: 2 }, media, () => {}, () => {}, () => Date.now())
    for (const [id, name] of [['a', 'Alice'], ['b', 'Bob'], ['c', 'Chloé']]) game.join(id, name)
    game.start()
    await toQuestion()
    const answer = game.round!.clip.answer
    game.answer('c', 1, 'faux') // Chloé répond en premier, mais faux
    await vi.advanceTimersByTimeAsync(1000)
    game.answer('b', 1, answer)
    await vi.advanceTimersByTimeAsync(1000)
    game.answer('a', 1, answer)
    game.skip()
    const results = game.snapshot().reveal!.results
    expect(results.b.rank).toBe(1)
    expect(results.a.rank).toBe(2)
    expect(results.c?.rank).toBeUndefined() // pas de place pour une mauvaise réponse
  })

  it('l’hôte peut passer à la suite à tout moment', async () => {
    const { game } = setup('saisie')
    game.start()
    await toQuestion()
    game.skip()
    expect(game.snapshot().phase).toBe('reveal')
    game.skip()
    expect(game.snapshot().phase).toBe('countdown')
  })
})
