/* Outils communs aux fonctions YouTube. Le « _ » du nom empêche Vercel d'en faire une route. */

export const VIDEOS_URL = 'https://www.googleapis.com/youtube/v3/videos'

export function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })
}

/** Vérifie auprès de Supabase que le jeton appartient bien à un admin. */
export async function isAdmin(token: string): Promise<boolean> {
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

/**
 * Contrôles communs : clé configurée et admin connecté.
 * Renvoie la clé d'API, ou la réponse d'erreur à renvoyer telle quelle.
 */
export async function guard(request: Request): Promise<string | Response> {
  const apiKey = process.env.YOUTUBE_API_KEY
  if (!apiKey) return json({ error: 'La recherche YouTube n’est pas configurée (clé YOUTUBE_API_KEY manquante).' }, 503)
  const token = request.headers.get('authorization')?.replace(/^Bearer /i, '')
  if (!token || !(await isAdmin(token))) return json({ error: 'Réservé aux admins connectés.' }, 403)
  return apiKey
}

/** Message lisible pour un refus de YouTube, d'après la raison qu'il renvoie. */
export function youtubeError(status: number, reason: string, message: string): string {
  // Le plafond quotidien de recherches arrive en 429 « … Search Queries per day », pas en 403.
  if (reason === 'quotaExceeded' || reason === 'dailyLimitExceeded' || /per day/i.test(message)) return 'Quota YouTube du jour atteint, réessaie demain (remise à zéro vers 9 h).'
  if (reason === 'rateLimitExceeded' || reason === 'userRateLimitExceeded' || status === 429) return 'Trop de recherches d’un coup, patiente une minute.'
  if (reason === 'keyInvalid' || (reason === 'badRequest' && status === 400)) return 'La clé YouTube est refusée : vérifie YOUTUBE_API_KEY dans Vercel.'
  if (reason === 'accessNotConfigured' || reason === 'forbidden') return 'La clé YouTube n’a pas accès à YouTube Data API v3 : vérifie ses restrictions dans Google Cloud.'
  return `YouTube a refusé la demande (${status}, ${reason}).`
}

/** Lit la raison d'un refus de YouTube, la garde dans les logs et en fait une réponse d'erreur. */
export async function failure(response: Response, what: string): Promise<Response> {
  const body = (await response.json().catch(() => ({}))) as { error?: { errors?: { reason?: string }[]; message?: string } }
  const reason = body.error?.errors?.[0]?.reason ?? 'inconnue'
  console.error(`${what} refusée par YouTube (${response.status}, ${reason}) : ${body.error?.message ?? ''}`)
  return json({ error: youtubeError(response.status, reason, body.error?.message ?? '') }, 502)
}
