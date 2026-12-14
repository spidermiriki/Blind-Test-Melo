export const CATEGORIES = {
  anime: 'Animé',
  musique: 'Musique',
  disney: 'Disney',
  dessin: 'Dessin animé',
  film: 'Film',
  marvel: 'Marvel',
  replique: 'Réplique de film',
  serie: 'Série',
  emission: 'Émission télé',
  jeu: 'Jeu vidéo',
  autre: 'Autre',
} as const

export type Category = keyof typeof CATEGORIES

/**
 * La question posée pendant l'écoute : elle annonce la catégorie, pour lever les doutes
 * quand un même morceau existe dans plusieurs catégories (une chanson reprise dans un film…).
 */
export const CATEGORY_QUESTIONS: Record<Category, string> = {
  anime: 'Quel animé ?',
  musique: 'Quelle chanson ?',
  disney: 'Quel Disney ?',
  dessin: 'Quel dessin animé ?',
  film: 'Quel film ?',
  marvel: 'Quel Marvel ?',
  replique: 'De quel film vient cette réplique ?',
  serie: 'Quelle série ?',
  emission: 'Quelle émission ?',
  jeu: 'Quel jeu vidéo ?',
  autre: 'Qu’est-ce que c’est ?',
}

export const ALL_CATEGORIES = Object.keys(CATEGORIES) as Category[]

/** Un extrait : un moment d'une vidéo YouTube, avec la réponse à trouver, rangé dans une catégorie. */
export interface Clip {
  id: string
  youtube_id: string
  start_seconds: number
  duration_seconds: number
  category: Category
  answer: string
  accepted_answers: string[]
}

/** Ce que l'admin remplit dans l'éditeur. */
export type ClipDraft = Pick<Clip, 'youtube_id' | 'start_seconds' | 'duration_seconds' | 'category' | 'answer' | 'accepted_answers'>
