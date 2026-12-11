import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { COUNTDOWN_SECONDS, HostGame, REVEAL_MS, type Feedback, type Media } from './hostGame'
import type { Mode } from './game'
import type { Clip } from './types'

const clip = (id: string, answer: string): Clip => ({
  id, pack_id: 'p', youtube_id: 'dQw4w9WgXcQ', start_seconds: 10, duration_seconds: 20,
  category: 'anime', answer, accepted_answers: [], position: 0,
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

      await vi.advanceTimersByTimeAsync(20000) // personne ne trouve : fin du chrono
      expect(game.snapshot().phase).toBe('reveal')
      expect(game.snapshot().reveal?.answer).toBe(game.round!.clip.answer)
      await vi.advanceTimersByTimeAsync(REVEAL_MS)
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
    expect(feedback.at(-1)).toEqual({ playerId: 'a', correct: false, points: 0 })
    game.answer('a', 1, answer)
    expect(feedback.at(-1)).toMatchObject({ playerId: 'a', correct: true, points: 1000 })

    await vi.advanceTimersByTimeAsync(10000)
    game.answer('b', 1, answer.toLowerCase())
    expect(feedback.at(-1)).toMatchObject({ playerId: 'b', correct: true, points: 650 })

    // Tout le monde a trouvé : révélation immédiate
    expect(game.snapshot().phase).toBe('reveal')
    expect(game.players.get('a')?.score).toBe(1000)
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
