import type { ClipDraft } from './types'

export const MIN_DURATION = 10 // 7 s pour répondre, puis au moins quelques secondes de révélation
export const MAX_DURATION = 60
export const DEFAULT_DURATION = 20
const MAX_ACCEPTED = 10
const MAX_ANSWER_LENGTH = 120

/** « SNK, Shingeki no Kyojin ; L'Attaque des Titans » → liste nettoyée, sans doublons. */
export function parseAccepted(text: string): string[] {
  const seen = new Set<string>()
  const result: string[] = []
  for (const raw of text.split(/[,;\n]/)) {
    const value = raw.trim().slice(0, MAX_ANSWER_LENGTH)
    const key = value.toLowerCase()
    if (value && !seen.has(key)) {
      seen.add(key)
      result.push(value)
    }
  }
  return result.slice(0, MAX_ACCEPTED)
}

/** Renvoie un message d'erreur, ou null si l'extrait peut être enregistré. */
export function validateClip(draft: ClipDraft): string | null {
  if (!/^[A-Za-z0-9_-]{11}$/.test(draft.youtube_id)) return 'Colle un lien YouTube valide.'
  if (!(draft.start_seconds >= 0)) return 'Le début de l’extrait est invalide.'
  if (draft.duration_seconds < MIN_DURATION || draft.duration_seconds > MAX_DURATION) {
    return `La durée doit être comprise entre ${MIN_DURATION} et ${MAX_DURATION} secondes.`
  }
  if (!draft.answer.trim()) return 'Indique la réponse à trouver.'
  if (draft.answer.trim().length > MAX_ANSWER_LENGTH) return `La réponse ne doit pas dépasser ${MAX_ANSWER_LENGTH} caractères.`
  return null
}

/** Toutes les réponses acceptées, la réponse principale en premier. */
export function allAnswers(draft: Pick<ClipDraft, 'answer' | 'accepted_answers'>): string[] {
  return parseAccepted([draft.answer, ...draft.accepted_answers].join(','))
}
