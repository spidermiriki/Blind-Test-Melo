/** Extrait l'identifiant d'une vidéo YouTube depuis n'importe quel format de lien. */
export function extractYouTubeId(input: string): string | null {
  const text = input.trim()
  if (/^[A-Za-z0-9_-]{11}$/.test(text)) return text
  const match = text.match(
    /(?:youtube\.com\/(?:watch\?(?:.*&)?v=|embed\/|shorts\/|live\/)|youtu\.be\/)([A-Za-z0-9_-]{11})/,
  )
  return match ? match[1] : null
}

/**
 * Vrai si le texte est un lien YouTube (ou un identifiant de vidéo brut) plutôt qu'une recherche.
 * Un mot de 11 lettres tout en minuscules (« onepiecefan ») est traité comme une recherche.
 */
export function looksLikeVideoLink(input: string): boolean {
  const text = input.trim()
  if (/youtu\.?be/i.test(text)) return extractYouTubeId(text) !== null
  return /^[A-Za-z0-9_-]{11}$/.test(text) && /[A-Z0-9_-]/.test(text)
}

/** Durée YouTube au format ISO 8601 (« PT1H3M25S ») → secondes. */
export function parseIsoDuration(iso: string): number {
  const match = iso.match(/^P(?:(\d+)D)?T?(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/)
  if (!match) return 0
  const [, d = '0', h = '0', m = '0', s = '0'] = match
  return Number(d) * 86400 + Number(h) * 3600 + Number(m) * 60 + Number(s)
}

/** Les titres renvoyés par YouTube contiennent des entités HTML (« Don&#39;t »). */
export function decodeEntities(text: string): string {
  const named: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" }
  return text.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (entity, code: string) => {
    if (code[0] === '#') {
      const value = code[1].toLowerCase() === 'x' ? parseInt(code.slice(2), 16) : parseInt(code.slice(1), 10)
      return Number.isFinite(value) ? String.fromCodePoint(value) : entity
    }
    return named[code.toLowerCase()] ?? entity
  })
}

/** Ce que YouTube Data API renvoie d'utile sur une vidéo (parties status et contentDetails). */
export interface VideoStatus {
  status?: { embeddable?: boolean }
  contentDetails?: {
    contentRating?: { ytRating?: string }
    regionRestriction?: { allowed?: string[]; blocked?: string[] }
  }
}

/** Pourquoi une vidéo ne pourra pas être lue en partie, ou null si elle le sera. */
export function playabilityProblem(video: VideoStatus | undefined, country = 'FR'): string | null {
  if (!video) return 'Vidéo introuvable : supprimée ou privée.'
  if (video.status?.embeddable === false) return 'Son propriétaire interdit de la lire sur un autre site.'
  if (video.contentDetails?.contentRating?.ytRating === 'ytAgeRestricted') return 'Limitée par l’âge : YouTube refuse de la lire en dehors de son site.'
  const region = video.contentDetails?.regionRestriction
  if (region?.blocked?.includes(country) || (region?.allowed && !region.allowed.includes(country))) return 'Bloquée en France.'
  return null
}

/** 83.5 → « 1:23 » */
export function formatTime(seconds: number): string {
  const total = Math.max(0, Math.floor(seconds))
  const minutes = Math.floor(total / 60)
  return `${minutes}:${String(total % 60).padStart(2, '0')}`
}
