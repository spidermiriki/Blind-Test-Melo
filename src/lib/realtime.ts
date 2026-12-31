/* Canal temps réel d'une salle (Supabase Realtime).
   L'écran de la salle diffuse l'état de la partie ; les téléphones envoient leurs réponses.
   La présence permet de savoir qui est connecté (l'écran de la salle a la clé « host »). */

import type { RealtimeChannel } from '@supabase/supabase-js'
import type { Feedback } from './hostGame'
import type { Snapshot } from './game'
import { channelName } from './room'
import { supabase } from './supabase'

export const HOST_KEY = 'host'

export interface HostEvents {
  snapshot: { snapshot: Snapshot; notice: string }
  feedback: Feedback
  /** Pseudo refusé : un autre joueur de la salle le porte déjà. */
  nameTaken: { playerId: string }
}

export interface PlayerEvents {
  hello: { id: string; name: string }
  answer: { id: string; index: number; value: string }
  team: { id: string; team: number }
  teamName: { id: string; name: string }
}

export function openRoomChannel(code: string, presenceKey: string): RealtimeChannel {
  if (!supabase) throw new Error('Supabase n’est pas configuré : renseigne le fichier .env.')
  return supabase.channel(channelName(code), {
    config: { broadcast: { self: false }, presence: { key: presenceKey } },
  })
}

type RoomEvents = HostEvents & PlayerEvents

export function send<K extends keyof RoomEvents>(channel: RealtimeChannel, event: K, payload: RoomEvents[K]) {
  return channel.send({ type: 'broadcast', event, payload })
}

/** Clés de présence des connectés (identifiants des joueurs, et « host » pour l'écran de la salle). */
export function presentKeys(channel: RealtimeChannel): Set<string> {
  return new Set(Object.keys(channel.presenceState()))
}
