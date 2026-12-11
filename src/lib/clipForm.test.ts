import { describe, expect, it } from 'vitest'
import { allAnswers, parseAccepted, validateClip } from './clipForm'
import type { ClipDraft } from './types'

const draft = (patch: Partial<ClipDraft> = {}): ClipDraft => ({
  youtube_id: 'dQw4w9WgXcQ',
  start_seconds: 42.5,
  duration_seconds: 20,
  category: 'anime',
  answer: "L'Attaque des Titans",
  accepted_answers: [],
  ...patch,
})

describe('formulaire d’extrait', () => {
  it('découpe les variantes et retire les doublons', () => {
    expect(parseAccepted('SNK, Shingeki no Kyojin ;snk\n  ,  ')).toEqual(['SNK', 'Shingeki no Kyojin'])
  })

  it('met la réponse principale en premier', () => {
    expect(allAnswers({ answer: 'One Piece', accepted_answers: ['OP', 'one piece'] })).toEqual(['One Piece', 'OP'])
  })

  it('accepte un extrait complet', () => {
    expect(validateClip(draft())).toBeNull()
  })

  it('refuse les extraits incomplets ou invalides', () => {
    expect(validateClip(draft({ youtube_id: 'pas-un-id' }))).toMatch(/lien YouTube/)
    expect(validateClip(draft({ answer: '  ' }))).toMatch(/réponse/)
    expect(validateClip(draft({ duration_seconds: 2 }))).toMatch(/durée/)
    expect(validateClip(draft({ start_seconds: -1 }))).toMatch(/début/)
  })
})
