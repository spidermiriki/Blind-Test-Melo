/* Vérifie que des vidéos pourront être lues en partie (fonction serveur Vercel).
   Coûte 1 unité de quota pour 50 vidéos, et ne compte pas dans le plafond de recherches. */

// Extension .js obligatoire : en production, Node charge les modules ES sans les deviner.
import { playabilityProblem, type VideoStatus } from '../src/lib/youtube.js'
import { VIDEOS_URL, failure, guard, json } from './_youtube.js'

const MAX_IDS = 50 // limite de YouTube par appel

export async function GET(request: Request): Promise<Response> {
  const ids = [...new Set((new URL(request.url).searchParams.get('ids') ?? '').split(','))]
    .filter((id) => /^[A-Za-z0-9_-]{11}$/.test(id))
  if (ids.length === 0 || ids.length > MAX_IDS) return json({ error: `Entre 1 et ${MAX_IDS} vidéos à vérifier.` }, 400)

  const apiKey = await guard(request)
  if (apiKey instanceof Response) return apiKey

  const response = await fetch(`${VIDEOS_URL}?${new URLSearchParams({ part: 'status,contentDetails', id: ids.join(','), key: apiKey })}`)
  if (!response.ok) return failure(response, 'Vérification')
  const videos = ((await response.json()).items ?? []) as (VideoStatus & { id: string })[]
  const byId = new Map(videos.map((video) => [video.id, video]))

  // Une vidéo absente de la réponse a été supprimée ou rendue privée.
  return json({ problems: Object.fromEntries(ids.map((id) => [id, playabilityProblem(byId.get(id))])) })
}
