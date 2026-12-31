import { describe, expect, it } from 'vitest'
import { normalize } from './answers'
import { OPTION_COUNT, pickOptions } from './distractors'
import { MAX_ROUNDS, buildRounds, ranking, scoreAnswer } from './game'
import { cleanName, generateRoomCode, sameName } from './room'
import type { Category, Clip } from './types'

let nextId = 0
const clip = (answer: string, category: Category = 'anime', accepted: string[] = []): Clip => ({
  id: String(++nextId),
  youtube_id: 'dQw4w9WgXcQ',
  start_seconds: 0,
  duration_seconds: 20,
  category,
  answer,
  accepted_answers: accepted,
})

describe('QCM', () => {
  it('propose 4 réponses distinctes, dont la bonne, même avec une toute petite catégorie', () => {
    const jojo = clip('JoJo’s Bizarre Adventure', 'anime', ['Jojo'])
    const options = pickOptions(jojo, [jojo, clip('Naruto')])
    expect(options).toHaveLength(OPTION_COUNT)
    expect(options).toContain(jojo.answer)
    expect(new Set(options.map(normalize)).size).toBe(OPTION_COUNT)
    expect(options).toContain('Naruto') // d'abord les réponses de la même catégorie
  })

  it('en multi-catégorie, les pièges viennent de la même catégorie que l’extrait', () => {
    // Le même morceau peut être une chanson (Musique) ou la bande-son d'un film (Film).
    const taxi = clip('Taxi', 'film')
    const pool = [taxi, clip('Pump It', 'musique'), clip('Titanic', 'film'), clip('Matrix', 'film'), clip('Gladiator', 'film')]
    for (let i = 0; i < 20; i++) {
      expect(pickOptions(taxi, pool)).not.toContain('Pump It')
    }
  })

  it('donne la même chance à chaque œuvre, même celles qui ont beaucoup d’extraits', () => {
    const target = clip('Naruto')
    const pool = [target, ...Array.from({ length: 10 }, () => clip('Jojo')), clip('Bleach'), clip('Death Note'), clip('One Piece'), clip('Gintama')]
    let jojo = 0
    for (let i = 0; i < 2000; i++) if (pickOptions(target, pool).includes('Jojo')) jojo++
    // 5 œuvres possibles pour 3 places : chacune sort environ 60 % du temps, pas presque toujours.
    expect(jojo / 2000).toBeGreaterThan(0.5)
    expect(jojo / 2000).toBeLessThan(0.7)
  })

  it('pour une réplique, propose d’autres titres de films', () => {
    const quote = clip('Les Visiteurs', 'replique', ['Les visiteurs 1'])
    const options = pickOptions(quote, [quote])
    expect(options).toHaveLength(OPTION_COUNT)
    expect(options.filter((o) => normalize(o) === 'visiteurs')).toHaveLength(1)
  })

  it('ne propose jamais une variante de la bonne réponse comme mauvaise réponse', () => {
    const snk = clip('L’Attaque des Titans', 'anime', ['Shingeki no Kyojin'])
    const pool = [snk, clip('Shingeki no Kyojin'), clip('l’attaque des titans')]
    for (let i = 0; i < 20; i++) {
      const options = pickOptions(snk, pool)
      expect(options.filter((o) => normalize(o).includes('titans') || normalize(o).includes('shingeki'))).toEqual([snk.answer])
    }
  })
})

describe('partie', () => {
  const clips = [clip('A'), clip('B'), clip('C')]

  it('tire autant de manches que demandé, dans la limite des extraits', () => {
    expect(buildRounds(clips, 2, 'saisie')).toHaveLength(2)
    expect(buildRounds(clips, 10, 'saisie')).toHaveLength(3)
    expect(buildRounds(clips, 3, 'qcm').every((r) => r.options?.length === OPTION_COUNT)).toBe(true)
    expect(buildRounds(clips, 3, 'saisie').every((r) => r.options === null)).toBe(true)
  })

  it('va jusqu’à 500 manches, pas au-delà', () => {
    const many = Array.from({ length: 600 }, (_, i) => clip(`Oeuvre ${i}`))
    expect(buildRounds(many, 500, 'saisie')).toHaveLength(500)
    expect(buildRounds(many, 600, 'saisie')).toHaveLength(MAX_ROUNDS)
    expect(MAX_ROUNDS).toBe(500)
  })

  it('se lance vite même avec une grosse base et 500 manches en QCM', () => {
    const categories: Category[] = ['anime', 'film', 'serie', 'dessin', 'jeu', 'disney', 'marvel', 'replique', 'emission', 'autre']
    const big = Array.from({ length: 800 }, (_, i) => clip(`Oeuvre numero ${i % 700}`, categories[i % categories.length], [`alias ${i % 700}`]))
    const started = performance.now()
    const rounds = buildRounds(big, 500, 'qcm')
    expect(performance.now() - started).toBeLessThan(2000)
    expect(rounds).toHaveLength(500)
    expect(rounds.every((r) => new Set(r.options).size === OPTION_COUNT && r.options!.includes(r.clip.answer))).toBe(true)
  })

  it('pioche d’abord dans les extraits pas encore joués ce soir', () => {
    const played = new Set([clips[0].id, clips[1].id])
    for (let i = 0; i < 20; i++) {
      const rounds = buildRounds(clips, 2, 'saisie', Math.random, played)
      expect(rounds[0].clip.id).toBe(clips[2].id) // le seul pas encore joué passe en premier
      expect(rounds).toHaveLength(2)              // puis on reprend un déjà joué, faute de mieux
    }
  })

  it('ne joue qu’un seul extrait par œuvre dans une partie', () => {
    const openings = [clip('Naruto'), clip('naruto'), clip('Naruto', 'musique'), clip('Bleach')]
    for (let i = 0; i < 20; i++) {
      const rounds = buildRounds(openings, 10, 'saisie')
      expect(rounds.map((r) => normalize(r.clip.answer)).sort()).toEqual(['bleach', 'naruto'])
    }
  })

  it('reconnaît une même œuvre par une réponse acceptée commune', () => {
    const jojo = [
      clip('Jojo partie 4 chase', 'anime', ['jojo', 'crazy diamond']),
      clip('Jojo partie 5 Steel Ball Run', 'anime', ['jojo', 'sbr']),
      clip('Jojo partie 2', 'anime', ['jojo']),
    ]
    const pool = [...jojo, clip('Naruto'), clip('Bleach'), clip('Death Note')]
    for (let i = 0; i < 20; i++) {
      expect(buildRounds(pool, 10, 'saisie').filter((r) => r.clip.answer.startsWith('Jojo'))).toHaveLength(1)
      expect(pickOptions(clip('Naruto'), pool).filter((o) => o.startsWith('Jojo')).length).toBeLessThanOrEqual(1)
      expect(pickOptions(jojo[0], pool).filter((o) => o.startsWith('Jojo'))).toEqual([jojo[0].answer])
    }
  })

  it('équilibre les catégories et les fait tourner toujours dans le même ordre', () => {
    const pool = [
      ...['A1', 'A2', 'A3', 'A4', 'A5', 'A6'].map((a) => clip(a, 'anime')),
      ...['F1', 'F2', 'F3', 'F4', 'F5', 'F6'].map((a) => clip(a, 'film')),
      ...['M1', 'M2'].map((a) => clip(a, 'musique')),
    ]
    for (let i = 0; i < 20; i++) {
      const categories = buildRounds(pool, 9, 'saisie').map((r) => r.clip.category)
      const count = (c: Category) => categories.filter((x) => x === c).length
      // Musique n'a que 2 extraits : les autres se partagent le reste à parts égales.
      expect(count('anime') + count('film')).toBe(7)
      expect(Math.abs(count('anime') - count('film'))).toBeLessThanOrEqual(1)
      expect(count('musique')).toBe(2)
      // Les trois premières manches donnent l'ordre, et les trois suivantes le répètent.
      expect(categories.slice(3, 6)).toEqual(categories.slice(0, 3))
    }
  })

  it('note les réponses selon le mode et la rapidité', () => {
    const round = { clip: clip('One Piece', 'anime', ['OP']), options: null }
    expect(scoreAnswer(round, 'one pice', 0)).toEqual({ correct: true, points: 1000 })
    expect(scoreAnswer(round, 'op', 20000)).toEqual({ correct: true, points: 300 })
    expect(scoreAnswer(round, 'naruto', 0)).toEqual({ correct: false, points: 0 })

    const qcm = { clip: clip('Naruto'), options: ['Naruto', 'Bleach', 'Pokémon', 'Death Note'] }
    expect(scoreAnswer(qcm, 'Naruto', 10000).correct).toBe(true)
    expect(scoreAnswer(qcm, 'Bleach', 10000).correct).toBe(false)
  })

  it('classe les joueurs par score', () => {
    const players = [
      { id: '1', name: 'Zoé', score: 500, online: true },
      { id: '2', name: 'Alex', score: 900, online: true },
      { id: '3', name: 'Bob', score: 500, online: false },
    ]
    expect(ranking(players).map((p) => p.name)).toEqual(['Alex', 'Bob', 'Zoé'])
  })
})

describe('salle', () => {
  it('génère des codes de 4 caractères sans lettres ambiguës', () => {
    for (let i = 0; i < 100; i++) expect(generateRoomCode()).toMatch(/^[A-HJ-NP-Z2-9]{4}$/)
  })

  it('nettoie les pseudos', () => {
    expect(cleanName('   Super   Joueur  ')).toBe('Super Joueur')
    expect(cleanName('x'.repeat(50))).toHaveLength(20)
    expect(sameName('Mélo', ' melo ')).toBe(true)
    expect(sameName('Melo', 'Melo2')).toBe(false)
  })
})
