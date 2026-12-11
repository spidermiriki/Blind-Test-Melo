import { cachedSearch, rememberSearch } from './searchCache'
import { supabase } from './supabase'

export interface VideoResult {
  id: string
  title: string
  channel: string
  thumbnail: string
  durationSeconds: number
}

/**
 * Recherche YouTube via la fonction serveur (qui garde la clé d'API secrète). Réservé aux admins.
 * Une recherche déjà faite est resservie depuis le navigateur, sans toucher au quota.
 */
export async function searchYouTube(query: string): Promise<VideoResult[]> {
  const cached = cachedSearch(query)
  if (cached) return cached

  const { data } = (await supabase?.auth.getSession()) ?? { data: { session: null } }
  const token = data.session?.access_token
  if (!token) throw new Error('Connecte-toi pour utiliser la recherche.')

  const response = await fetch(`/api/youtube-search?q=${encodeURIComponent(query)}`, {
    headers: { authorization: `Bearer ${token}` },
  })
  const body = (await response.json().catch(() => ({}))) as { results?: VideoResult[]; error?: string }
  if (!response.ok) throw new Error(body.error ?? 'La recherche YouTube a échoué.')
  const results = body.results ?? []
  rememberSearch(query, results)
  return results
}
