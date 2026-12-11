import { describe, expect, it } from 'vitest'
import { editDistance, isAnswerCorrect, normalize } from './answers'
import { MAX_POINTS, MIN_POINTS, isFinalRound, pointsFor, streakBonus } from './scoring'
import { CACHE_MS, MAX_SEARCHES, cachedSearch, rememberSearch } from './searchCache'
import { decodeEntities, extractYouTubeId, formatTime, looksLikeVideoLink, parseIsoDuration, playabilityProblem } from './youtube'

describe('réponses', () => {
  it('ignore accents, majuscules, ponctuation et article de tête', () => {
    expect(normalize("  L'Attaque des Titans !! ")).toBe('attaque des titans')
    expect(normalize('The Lion King')).toBe('lion king')
    expect(normalize('Tom & Jerry')).toBe('tom et jerry')
  })

  it('accepte les variantes et les petites fautes de frappe', () => {
    const accepted = ["L'Attaque des Titans", 'Shingeki no Kyojin', 'SNK']
    expect(isAnswerCorrect('attaque des titans', accepted)).toBe(true)
    expect(isAnswerCorrect('shingeki no kyojn', accepted)).toBe(true)
    expect(isAnswerCorrect('snk', accepted)).toBe(true)
  })

  it('refuse les réponses fausses ou vides', () => {
    expect(isAnswerCorrect('naruto', ['One Piece'])).toBe(false)
    expect(isAnswerCorrect('   ', ['One Piece'])).toBe(false)
    expect(isAnswerCorrect('snl', ['SNK'])).toBe(false) // pas de faute tolérée sur une réponse courte
  })

  it('calcule la distance entre deux mots, inversion de lettres comprise', () => {
    expect(editDistance('chat', 'chats')).toBe(1)
    expect(editDistance('', 'abc')).toBe(3)
    expect(editDistance('naurto', 'naruto')).toBe(1)
  })

  it('tolère les fautes de frappe courantes en réponse libre', () => {
    expect(isAnswerCorrect('naurto', ['Naruto'])).toBe(true)            // lettres inversées
    expect(isAnswerCorrect('narut', ['Naruto'])).toBe(true)             // lettre oubliée
    expect(isAnswerCorrect('blackclover', ['Black Clover'])).toBe(true) // espaces
    expect(isAnswerCorrect('blak clovr', ['Black Clover'])).toBe(true)  // 2 fautes sur 11 lettres
    expect(isAnswerCorrect('one pice', ['One Piece'])).toBe(true)
    expect(isAnswerCorrect('nanatsu no taizi', ['Nanatsu no Taizai'])).toBe(true)
    expect(isAnswerCorrect('jojo partie 4 chaze', ['Jojo partie 4 chase'])).toBe(true)
    expect(isAnswerCorrect('POKEMON', ['Pokémon'])).toBe(true)
  })

  it('ne confond pas deux titres proches', () => {
    expect(isAnswerCorrect('boruto', ['Naruto'])).toBe(false)
    expect(isAnswerCorrect('bleach', ['Black Clover'])).toBe(false)
    expect(isAnswerCorrect('one punch man', ['One Piece'])).toBe(false)
    expect(isAnswerCorrect('frozen', ['Toy Story'])).toBe(false)
  })
})

describe('bonus', () => {
  it('donne un bonus de série à partir de 3 bonnes réponses d’affilée', () => {
    expect([1, 2, 3, 4, 5, 9].map(streakBonus)).toEqual([0, 0, 100, 200, 300, 300])
  })

  it('double la dernière manche, dès 3 manches', () => {
    expect(isFinalRound(9, 10)).toBe(true)
    expect(isFinalRound(8, 10)).toBe(false)
    expect(isFinalRound(1, 2)).toBe(false)
  })
})

describe('points', () => {
  it('va de 1000 à 300 selon la rapidité', () => {
    expect(pointsFor(0, 20000)).toBe(MAX_POINTS)
    expect(pointsFor(10000, 20000)).toBe(650)
    expect(pointsFor(20000, 20000)).toBe(MIN_POINTS)
    expect(pointsFor(99999, 20000)).toBe(MIN_POINTS)
  })
})

describe('YouTube', () => {
  it('reconnaît les différents formats de lien', () => {
    const id = 'dQw4w9WgXcQ'
    expect(extractYouTubeId(`https://www.youtube.com/watch?v=${id}`)).toBe(id)
    expect(extractYouTubeId(`https://youtube.com/watch?list=x&v=${id}&t=42`)).toBe(id)
    expect(extractYouTubeId(`https://youtu.be/${id}?t=10`)).toBe(id)
    expect(extractYouTubeId(`https://www.youtube.com/shorts/${id}`)).toBe(id)
    expect(extractYouTubeId(id)).toBe(id)
    expect(extractYouTubeId('https://example.com')).toBeNull()
  })

  it('distingue un lien d’une recherche', () => {
    expect(looksLikeVideoLink('https://youtu.be/dQw4w9WgXcQ')).toBe(true)
    expect(looksLikeVideoLink('dQw4w9WgXcQ')).toBe(true)
    expect(looksLikeVideoLink('opening naruto')).toBe(false)
    expect(looksLikeVideoLink('onepiecefan')).toBe(false) // 11 lettres, mais une recherche
    expect(looksLikeVideoLink('https://youtube.com/pas-une-video')).toBe(false)
  })

  it('lit les durées et les titres renvoyés par YouTube', () => {
    expect(parseIsoDuration('PT3M25S')).toBe(205)
    expect(parseIsoDuration('PT1H2M3S')).toBe(3723)
    expect(parseIsoDuration('PT45S')).toBe(45)
    expect(parseIsoDuration('n’importe quoi')).toBe(0)
    expect(decodeEntities('Don&#39;t Stop &amp; &quot;Go&quot; &#x2764;')).toBe('Don\'t Stop & "Go" ❤')
  })

  it('repère les vidéos qui ne pourront pas être lues en partie', () => {
    expect(playabilityProblem({ status: { embeddable: true }, contentDetails: {} })).toBeNull()
    expect(playabilityProblem(undefined)).toMatch(/introuvable/)
    expect(playabilityProblem({ status: { embeddable: false } })).toMatch(/interdit/)
    expect(playabilityProblem({ contentDetails: { contentRating: { ytRating: 'ytAgeRestricted' } } })).toMatch(/âge/)
    expect(playabilityProblem({ contentDetails: { regionRestriction: { blocked: ['DE', 'FR'] } } })).toMatch(/France/)
    expect(playabilityProblem({ contentDetails: { regionRestriction: { allowed: ['US'] } } })).toMatch(/France/)
    expect(playabilityProblem({ contentDetails: { regionRestriction: { blocked: ['DE'] } } })).toBeNull()
  })

  it('resservit une recherche déjà faite sans repasser par YouTube', () => {
    const store = new Map<string, string>()
    const storage = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v) }
    const naruto = [{ id: 'abc', title: 'Naruto OP 1', channel: 'Anime', thumbnail: '', durationSeconds: 90 }]

    expect(cachedSearch('opening naruto', 0, storage)).toBeNull()
    rememberSearch('Opening  Naruto ', naruto, 0, storage)
    expect(cachedSearch('opening naruto', 1000, storage)).toEqual(naruto)
    expect(cachedSearch('opening naruto', CACHE_MS + 1, storage)).toBeNull() // trop vieille

    for (let i = 0; i < MAX_SEARCHES + 5; i++) rememberSearch(`recherche ${i}`, [], i + 1, storage)
    expect(cachedSearch('recherche 0', 200, storage)).toBeNull()             // la plus ancienne est oubliée
    expect(cachedSearch(`recherche ${MAX_SEARCHES + 4}`, 200, storage)).toEqual([])
  })

  it('formate un temps en minutes:secondes', () => {
    expect(formatTime(83.5)).toBe('1:23')
    expect(formatTime(5)).toBe('0:05')
  })
})
