/* Extraits déjà joués ce soir sur cet écran de salle, pour ne pas les resservir
   tant qu'il en reste d'autres. Gardé dans le navigateur, oublié au bout de 12 heures. */

const KEY = 'btm-played'
export const EVENING_MS = 12 * 60 * 60 * 1000

type Played = Record<string, number> // id de l'extrait → moment où il a été joué

function read(now: number): Played {
  try {
    const all = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Played
    return Object.fromEntries(Object.entries(all).filter(([, at]) => now - at < EVENING_MS))
  } catch {
    return {}
  }
}

function write(played: Played) {
  try {
    localStorage.setItem(KEY, JSON.stringify(played))
  } catch {
    // Stockage indisponible (navigation privée…) : on rejouera peut-être un extrait, rien de grave.
  }
}

export function recentlyPlayed(now = Date.now()): Set<string> {
  return new Set(Object.keys(read(now)))
}

export function markPlayed(clipId: string, now = Date.now()) {
  write({ ...read(now), [clipId]: now })
}

export function forgetPlayed() {
  write({})
}
