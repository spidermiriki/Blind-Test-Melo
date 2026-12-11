/* Partie en cours sur cet écran de salle, gardée dans le navigateur : si la page est
   rechargée ou fermée par erreur, on la reprend dans la même salle, scores compris. */

import type { Mode } from './game'
import type { GameState } from './hostGame'
import type { Clip } from './types'

const KEY = 'btm-partie'
export const SAVED_GAME_MS = 3 * 60 * 60 * 1000 // au-delà, la soirée est sûrement finie

export interface SavedGame extends GameState {
  code: string
  setup: { clips: Clip[]; mode: Mode; rounds: number; teams?: number }
  savedAt: number
}

type Storage = Pick<globalThis.Storage, 'getItem' | 'setItem' | 'removeItem'>
const defaultStorage = (): Storage | undefined => (typeof localStorage === 'undefined' ? undefined : localStorage)

export function loadSavedGame(now = Date.now(), storage = defaultStorage()): SavedGame | null {
  try {
    const saved = JSON.parse(storage?.getItem(KEY) ?? 'null') as SavedGame | null
    return saved && now - saved.savedAt < SAVED_GAME_MS ? saved : null
  } catch {
    return null
  }
}

export function saveGame(game: Omit<SavedGame, 'savedAt'>, now = Date.now(), storage = defaultStorage()) {
  try {
    storage?.setItem(KEY, JSON.stringify({ ...game, savedAt: now }))
  } catch {
    // Stockage indisponible : la partie se joue normalement, sans reprise possible.
  }
}

export function forgetSavedGame(storage = defaultStorage()) {
  try {
    storage?.removeItem(KEY)
  } catch {
    // rien à oublier
  }
}
