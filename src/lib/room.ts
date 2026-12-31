export const ROOM_CODE_LENGTH = 4

// Sans I, O, 0 ni 1 : impossibles à confondre quand on recopie le code.
const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'

export function generateRoomCode(random: () => number = Math.random): string {
  return Array.from({ length: ROOM_CODE_LENGTH }, () => CODE_ALPHABET[Math.floor(random() * CODE_ALPHABET.length)]).join('')
}

export function channelName(code: string) {
  return `blind-test-melo:${code}`
}

export function joinUrl(code: string) {
  return `${window.location.origin}/join/${code}`
}

export const MAX_NAME_LENGTH = 20

export function cleanName(name: string) {
  return name.replace(/\s+/g, ' ').trim().slice(0, MAX_NAME_LENGTH)
}

/** Deux pseudos identiques aux majuscules, accents et espaces près (« Mélo » et « melo »). */
export function sameName(a: string, b: string): boolean {
  const key = (name: string) => cleanName(name).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
  return key(a) === key(b)
}

/** Identifiant du joueur, gardé sur son téléphone pour retrouver sa place après une coupure. */
export function playerIdentity(): string {
  const key = 'btm-player-id'
  try {
    const existing = localStorage.getItem(key)
    if (existing) return existing
    const id = crypto.randomUUID()
    localStorage.setItem(key, id)
    return id
  } catch {
    return crypto.randomUUID()
  }
}

export function rememberName(name?: string): string {
  const key = 'btm-player-name'
  try {
    if (name !== undefined) localStorage.setItem(key, name)
    return localStorage.getItem(key) ?? ''
  } catch {
    return name ?? ''
  }
}
