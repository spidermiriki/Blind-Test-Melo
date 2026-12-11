/* Recherches YouTube déjà faites dans ce navigateur : refaire la même ne coûte
   aucun quota. Les résultats sont gardés 30 jours, pour les 100 dernières recherches. */

import type { VideoResult } from './youtubeSearch'

const KEY = 'btm-recherches'
export const CACHE_MS = 30 * 24 * 60 * 60 * 1000
export const MAX_SEARCHES = 100

type Cache = Record<string, { at: number; results: VideoResult[] }>
type Storage = Pick<globalThis.Storage, 'getItem' | 'setItem'>

const defaultStorage = (): Storage | undefined => (typeof localStorage === 'undefined' ? undefined : localStorage)

/** « Opening  Naruto » et « opening naruto » sont la même recherche. */
export function cacheKey(query: string): string {
  return query.trim().toLowerCase().replace(/\s+/g, ' ')
}

function read(storage: Storage | undefined, now: number): Cache {
  try {
    const all = JSON.parse(storage?.getItem(KEY) ?? '{}') as Cache
    return Object.fromEntries(Object.entries(all).filter(([, entry]) => now - entry.at < CACHE_MS))
  } catch {
    return {}
  }
}

export function cachedSearch(query: string, now = Date.now(), storage = defaultStorage()): VideoResult[] | null {
  return read(storage, now)[cacheKey(query)]?.results ?? null
}

export function rememberSearch(query: string, results: VideoResult[], now = Date.now(), storage = defaultStorage()) {
  const entries = Object.entries({ ...read(storage, now), [cacheKey(query)]: { at: now, results } })
  const kept = entries.sort(([, a], [, b]) => b.at - a.at).slice(0, MAX_SEARCHES)
  try {
    storage?.setItem(KEY, JSON.stringify(Object.fromEntries(kept)))
  } catch {
    // Stockage plein ou indisponible : la prochaine recherche identique repassera par YouTube.
  }
}
