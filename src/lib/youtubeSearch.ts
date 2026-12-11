import { cachedSearch, rememberSearch } from './searchCache'
import { supabase } from './supabase'

export interface VideoResult {
  id: string
  title: string
  channel: string
  thumbnail: string
  durationSeconds: number
}

/** Appelle une fonction serveur YouTube (qui garde la clé d'API secrète). Réservé aux admins. */
async function callApi<T>(path: string): Promise<T> {
  const { data } = (await supabase?.auth.getSession()) ?? { data: { session: null } }
  const token = data.session?.access_token
  if (!token) throw new Error('Connecte-toi pour utiliser la recherche.')

  const response = await fetch(path, { headers: { authorization: `Bearer ${token}` } })
  const body = (await response.json().catch(() => ({}))) as T & { error?: string }
  if (!response.ok) throw new Error(body.error ?? 'La demande à YouTube a échoué.')
  return body
}

/**
 * Recherche YouTube. Une recherche déjà faite est resservie depuis le navigateur,
 * sans toucher au quota.
 */
export async function searchYouTube(query: string): Promise<VideoResult[]> {
  const cached = cachedSearch(query)
  if (cached) return cached

  const { results = [] } = await callApi<{ results?: VideoResult[] }>(`/api/youtube-search?q=${encodeURIComponent(query)}`)
  rememberSearch(query, results)
  return results
}

const CHECK_BATCH = 50

/**
 * Pour chaque vidéo, la raison pour laquelle elle ne pourra pas être lue en partie (null si elle le sera).
 * 1 unité de quota par lot de 50.
 */
export async function checkVideos(ids: string[]): Promise<Record<string, string | null>> {
  const unique = [...new Set(ids)]
  const problems: Record<string, string | null> = {}
  for (let i = 0; i < unique.length; i += CHECK_BATCH) {
    const batch = unique.slice(i, i + CHECK_BATCH)
    const body = await callApi<{ problems: Record<string, string | null> }>(`/api/youtube-check?ids=${batch.join(',')}`)
    Object.assign(problems, body.problems)
  }
  return problems
}
