import { supabase } from './supabase'
import type { Clip, ClipDraft, Pack, PackSummary } from './types'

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

export async function listPacks(): Promise<PackSummary[]> {
  const rows = check(await db()
    .from('packs')
    .select('*, clips(count)')
    .order('created_at', { ascending: false }))
  return (rows as (Pack & { clips: { count: number }[] })[]).map(({ clips, ...pack }) => ({
    ...pack,
    clip_count: clips[0]?.count ?? 0,
  }))
}

export async function getPack(id: string): Promise<Pack> {
  return check(await db().from('packs').select('*').eq('id', id).single())
}

export async function createPack(title: string, description = ''): Promise<Pack> {
  return check(await db().from('packs').insert({ title: title.trim(), description: description.trim() }).select().single())
}

export async function updatePack(id: string, patch: Partial<Pick<Pack, 'title' | 'description' | 'is_published'>>) {
  check(await db().from('packs').update(patch).eq('id', id))
}

export async function deletePack(id: string) {
  check(await db().from('packs').delete().eq('id', id))
}

export async function listClips(packId: string): Promise<Clip[]> {
  return check(await db().from('clips').select('*').eq('pack_id', packId).order('position').order('created_at'))
}

/** Ajoute un extrait en fin de pack, ou modifie celui dont l'id est donné. */
export async function saveClip(packId: string, draft: ClipDraft, existing: Clip[], id?: string): Promise<void> {
  if (id) {
    check(await db().from('clips').update(draft).eq('id', id))
  } else {
    const position = existing.reduce((max, c) => Math.max(max, c.position + 1), 0)
    check(await db().from('clips').insert({ ...draft, pack_id: packId, position }))
  }
}

export async function deleteClip(id: string) {
  check(await db().from('clips').delete().eq('id', id))
}

/** Enregistre l'ordre des extraits : la position de chacun devient son rang dans `ordered`. */
export async function reorderClips(ordered: Clip[]) {
  const changed = ordered.filter((clip, index) => clip.position !== index)
  await Promise.all(changed.map(async (clip) => {
    check(await db().from('clips').update({ position: ordered.indexOf(clip) }).eq('id', clip.id))
  }))
}
