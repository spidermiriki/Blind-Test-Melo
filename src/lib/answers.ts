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

/** Nombre minimal de lettres à ajouter, retirer ou changer pour passer de a à b. */
export function editDistance(a: string, b: string): number {
  let previous = Array.from({ length: b.length + 1 }, (_, j) => j)
  for (let i = 1; i <= a.length; i++) {
    const current = [i]
    for (let j = 1; j <= b.length; j++) {
      current.push(Math.min(
        previous[j] + 1,
        current[j - 1] + 1,
        previous[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1),
      ))
    }
    previous = current
  }
  return previous[b.length]
}

/** Fautes de frappe tolérées selon la longueur de la réponse attendue. */
function allowedTypos(length: number): number {
  if (length < 5) return 0
  if (length < 12) return 1
  return 2
}

/** Vrai si `submitted` correspond à l'une des réponses acceptées, fautes de frappe comprises. */
export function isAnswerCorrect(submitted: string, accepted: string[]): boolean {
  const guess = normalize(submitted)
  if (!guess) return false
  return accepted.some((answer) => {
    const expected = normalize(answer)
    return expected !== '' && editDistance(guess, expected) <= allowedTypos(expected.length)
  })
}
