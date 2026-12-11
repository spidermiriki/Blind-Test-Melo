export const CATEGORIES = {
  anime: 'Animé',
  musique: 'Musique',
  disney: 'Disney',
  film: 'Film',
  replique: 'Réplique de film',
  serie: 'Série',
  jeu: 'Jeu vidéo',
  autre: 'Autre',
} as const

export type Category = keyof typeof CATEGORIES

export interface Pack {
  id: string
  title: string
  description: string
  is_published: boolean
  created_at: string
}

export interface PackSummary extends Pack {
  clip_count: number
}

/** Un extrait : un moment d'une vidéo YouTube, avec la réponse à trouver. */
export interface Clip {
  id: string
  pack_id: string
  youtube_id: string
  start_seconds: number
  duration_seconds: number
  category: Category
  answer: string
  accepted_answers: string[]
  position: number
}

/** Ce que l'admin remplit dans l'éditeur. */
export type ClipDraft = Pick<Clip, 'youtube_id' | 'start_seconds' | 'duration_seconds' | 'category' | 'answer' | 'accepted_answers'>
