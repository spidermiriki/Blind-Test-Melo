import { supabase } from './supabase'
import type { Category, Clip, ClipDraft } from './types'

function db() {
  if (!supabase) throw new Error('Supabase n’est pas configuré : renseigne le fichier .env.')
  return supabase
}

function check<T>({ data, error }: { data: T | null; error: { message: string; code?: string } | null }): T {
  // 23514 : la base refuse la catégorie (sa migration n'a pas été lancée dans Supabase).
  if (error?.code === '23514' && error.message.includes('clips_category_check')) {
    throw new Error('La base n’accepte pas encore cette catégorie : lance sa migration (dossier supabase/migrations) dans le SQL Editor de Supabase.')
  }
  if (error) throw new Error(error.message)
  return data as T
}

export async function isAdmin(): Promise<boolean> {
  return check(await db().rpc('is_admin')) === true
}

/** Nombre d'extraits dans chaque catégorie. */
export async function countByCategory(): Promise<Partial<Record<Category, number>>> {
  const rows = check(await db().from('clips').select('category')) as { category: Category }[]
  const counts: Partial<Record<Category, number>> = {}
  for (const { category } of rows) counts[category] = (counts[category] ?? 0) + 1
  return counts
}

/** Extraits d'une ou plusieurs catégories, les plus récents d'abord. */
export async function listClips(categories: Category[]): Promise<Clip[]> {
  return check(await db().from('clips').select('*').in('category', categories).order('created_at', { ascending: false }))
}

export type ClipSummary = Pick<Clip, 'id' | 'youtube_id' | 'start_seconds' | 'category' | 'answer'>

/** Tous les extraits, en version légère : de quoi repérer les doublons dans l'éditeur. */
export async function listAllClipSummaries(): Promise<ClipSummary[]> {
  return check(await db().from('clips').select('id, youtube_id, start_seconds, category, answer'))
}

/** Ajoute un extrait, ou modifie celui dont l'id est donné. */
export async function saveClip(draft: ClipDraft, id?: string): Promise<void> {
  if (id) check(await db().from('clips').update(draft).eq('id', id))
  else check(await db().from('clips').insert(draft))
}

export async function deleteClip(id: string) {
  check(await db().from('clips').delete().eq('id', id))
}
