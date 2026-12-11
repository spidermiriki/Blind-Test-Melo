import { supabase } from './supabase'
import type { Category, Clip, ClipDraft } from './types'

function db() {
  if (!supabase) throw new Error('Supabase n’est pas configuré : renseigne le fichier .env.')
  return supabase
}

function check<T>({ data, error }: { data: T | null; error: { message: string } | null }): T {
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

/** Ajoute un extrait, ou modifie celui dont l'id est donné. */
export async function saveClip(draft: ClipDraft, id?: string): Promise<void> {
  if (id) check(await db().from('clips').update(draft).eq('id', id))
  else check(await db().from('clips').insert(draft))
}

export async function deleteClip(id: string) {
  check(await db().from('clips').delete().eq('id', id))
}
