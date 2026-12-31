/** Rend une réponse comparable : sans accents, ponctuation ni majuscules. */
export function normalize(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/&/g, ' et ')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .replace(/^(the|le|la|les|l) /, '')
}

/**
 * Nombre minimal de fautes pour passer de a à b : lettre ajoutée, retirée, changée,
 * ou deux lettres voisines inversées (« naurto » → « naruto » ne compte qu'une faute).
 */
export function editDistance(a: string, b: string): number {
  const d: number[][] = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array<number>(b.length).fill(0)])
  for (let j = 1; j <= b.length; j++) d[0][j] = j
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + cost)
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
        d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1)
      }
    }
  }
  return d[a.length][b.length]
}

/**
 * Fautes de frappe tolérées selon la longueur de la réponse attendue (sans les espaces).
 * Prudent sur les réponses courtes, pour ne pas accepter un autre titre (« Boruto » ≠ « Naruto »).
 */
export function allowedTypos(length: number): number {
  if (length <= 3) return 0
  if (length <= 7) return 1
  if (length <= 12) return 2
  return 3
}

type Answers = { answer: string; accepted_answers: string[] }

// Réponses déjà normalisées de chaque extrait : sameWork est appelé très souvent (tirage des manches, QCM).
const keysCache = new WeakMap<Answers, { answer: string; accepted: string[]; keys: string[] }>()

/** Les réponses acceptées d'un extrait, normalisées (calculées une fois par extrait). */
export function answerKeys(clip: Answers): string[] {
  const cached = keysCache.get(clip)
  if (cached && cached.answer === clip.answer && cached.accepted === clip.accepted_answers) return cached.keys
  const keys = [clip.answer, ...clip.accepted_answers].map(normalize).filter(Boolean)
  keysCache.set(clip, { answer: clip.answer, accepted: clip.accepted_answers, keys })
  return keys
}

/**
 * Deux extraits de la même œuvre ont au moins une réponse acceptée en commun :
 * « Jojo partie 2 » et « Jojo partie 4 » acceptent tous les deux « jojo ».
 */
export function sameWork(a: Answers, b: Answers): boolean {
  const keys = answerKeys(a)
  return answerKeys(b).some((key) => keys.includes(key))
}

const withoutSpaces = (text: string) => text.replace(/ /g, '')

/** Vrai si `submitted` correspond à l'une des réponses acceptées, fautes de frappe comprises. */
export function isAnswerCorrect(submitted: string, accepted: string[]): boolean {
  const guess = normalize(submitted)
  if (!guess) return false
  return accepted.some((answer) => {
    const expected = normalize(answer)
    if (!expected) return false
    // Les espaces ne comptent pas : « blackclover » vaut « black clover ».
    const distance = editDistance(withoutSpaces(guess), withoutSpaces(expected))
    return distance <= allowedTypos(withoutSpaces(expected).length)
  })
}
