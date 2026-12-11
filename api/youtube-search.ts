/* Recherche YouTube pour l'éditeur d'extraits (fonction serveur Vercel).
   La clé d'API reste ici, côté serveur : elle n'est jamais envoyée au navigateur.
   Seuls les admins connectés peuvent chercher, pour protéger le quota quotidien. */

// Extension .js obligatoire : en production, Node charge les modules ES sans les deviner.
import { decodeEntities, parseIsoDuration } from '../src/lib/youtube.js'

const SEARCH_URL = 'https://www.googleapis.com/youtube/v3/search'
const VIDEOS_URL = 'https://www.googleapis.com/youtube/v3/videos'
const MAX_RESULTS = 8
const MAX_QUERY_LENGTH = 100

export interface SearchResult {
  id: string
  title: string
  channel: string
  thumbnail: string
  durationSeconds: number
}

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })
}

/** Message lisible pour un refus de YouTube, d'après la raison qu'il renvoie. */
function searchError(status: number, reason: string, message: string): string {
  // Le plafond quotidien de recherches arrive en 429 « … Search Queries per day », pas en 403.
  if (reason === 'quotaExceeded' || reason === 'dailyLimitExceeded' || /per day/i.test(message)) return 'Quota YouTube du jour atteint, réessaie demain (remise à zéro vers 9 h).'
  if (reason === 'rateLimitExceeded' || reason === 'userRateLimitExceeded' || status === 429) return 'Trop de recherches d’un coup, patiente une minute.'
  if (reason === 'keyInvalid' || (reason === 'badRequest' && status === 400)) return 'La clé YouTube est refusée : vérifie YOUTUBE_API_KEY dans Vercel.'
  if (reason === 'accessNotConfigured' || reason === 'forbidden') return 'La clé YouTube n’a pas accès à YouTube Data API v3 : vérifie ses restrictions dans Google Cloud.'
  return `La recherche YouTube a échoué (${status}, ${reason}).`
}

/** Vérifie auprès de Supabase que le jeton appartient bien à un admin. */
async function isAdmin(token: string): Promise<boolean> {
  const url = process.env.VITE_SUPABASE_URL
  const key = process.env.VITE_SUPABASE_ANON_KEY
  if (!url || !key) return false
  const response = await fetch(`${url}/rest/v1/rpc/is_admin`, {
    method: 'POST',
    headers: { apikey: key, authorization: `Bearer ${token}`, 'content-type': 'application/json' },
    body: '{}',
  })
  return response.ok && (await response.json()) === true
}

export async function GET(request: Request): Promise<Response> {
  const apiKey = process.env.YOUTUBE_API_KEY
  if (!apiKey) return json({ error: 'La recherche YouTube n’est pas configurée (clé YOUTUBE_API_KEY manquante).' }, 503)

  const query = new URL(request.url).searchParams.get('q')?.trim().slice(0, MAX_QUERY_LENGTH)
  if (!query) return json({ error: 'Recherche vide.' }, 400)

  const token = request.headers.get('authorization')?.replace(/^Bearer /i, '')
  if (!token || !(await isAdmin(token))) return json({ error: 'Réservé aux admins connectés.' }, 403)

  // Uniquement des vidéos autorisées à être intégrées : les autres planteraient en partie.
  const search = new URLSearchParams({
    part: 'snippet', type: 'video', videoEmbeddable: 'true', maxResults: String(MAX_RESULTS), q: query, key: apiKey,
  })
  const found = await fetch(`${SEARCH_URL}?${search}`)
  if (!found.ok) {
    // YouTube précise la cause dans error.errors[0].reason : on la garde dans les logs et le message.
    const failure = (await found.json().catch(() => ({}))) as { error?: { errors?: { reason?: string }[]; message?: string } }
    const reason = failure.error?.errors?.[0]?.reason ?? 'inconnue'
    console.error(`Recherche YouTube refusée (${found.status}, ${reason}) : ${failure.error?.message ?? ''}`)
    return json({ error: searchError(found.status, reason, failure.error?.message ?? '') }, 502)
  }
  const items = ((await found.json()).items ?? []) as {
    id: { videoId: string }
    snippet: { title: string; channelTitle: string; thumbnails: { medium?: { url: string } } }
  }[]
  if (items.length === 0) return json({ results: [] })

  // Durées des vidéos trouvées (1 unité de quota, contre 100 pour la recherche).
  const ids = items.map((item) => item.id.videoId)
  const details = await fetch(`${VIDEOS_URL}?${new URLSearchParams({ part: 'contentDetails', id: ids.join(','), key: apiKey })}`)
  const durations = new Map<string, number>()
  const ageRestricted = new Set<string>()
  if (details.ok) {
    const videos = ((await details.json()).items ?? []) as {
      id: string
      contentDetails: { duration: string; contentRating?: { ytRating?: string } }
    }[]
    for (const video of videos) {
      durations.set(video.id, parseIsoDuration(video.contentDetails.duration))
      // Limitée par l'âge : YouTube refuse de la lire dans un lecteur intégré.
      if (video.contentDetails.contentRating?.ytRating === 'ytAgeRestricted') ageRestricted.add(video.id)
    }
  }

  const results: SearchResult[] = items.filter((item) => !ageRestricted.has(item.id.videoId)).map((item) => ({
    id: item.id.videoId,
    title: decodeEntities(item.snippet.title),
    channel: decodeEntities(item.snippet.channelTitle),
    thumbnail: item.snippet.thumbnails.medium?.url ?? `https://i.ytimg.com/vi/${item.id.videoId}/mqdefault.jpg`,
    durationSeconds: durations.get(item.id.videoId) ?? 0,
  }))
  return json({ results })
}
