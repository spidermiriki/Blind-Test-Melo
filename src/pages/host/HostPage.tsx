import { useState } from 'react'
import { forgetSavedGame, loadSavedGame, type SavedGame } from '../../lib/savedGame'
import { HostRoom, type KeptRoom } from './HostRoom'
import { HostSetup, type GameSetup } from './HostSetup'

/** Écran de la salle : réglages (ou reprise d'une partie interrompue), puis la partie. */
export function HostPage() {
  const [session, setSession] = useState<{ setup: GameSetup; resume?: SavedGame } | null>(null)
  const [saved, setSaved] = useState(() => loadSavedGame())
  // Salle gardée quand on revient aux réglages : les joueurs restent connectés, même code.
  const [room, setRoom] = useState<KeptRoom | null>(null)

  if (session) {
    return (
      <HostRoom
        setup={session.setup}
        resume={session.resume}
        room={room}
        onExit={(kept) => { setRoom(kept); setSaved(loadSavedGame()); setSession(null) }}
      />
    )
  }
  return (
    <HostSetup
      saved={saved}
      room={room}
      onResume={() => saved && setSession({ setup: saved.setup, resume: saved })}
      onForget={() => { forgetSavedGame(); setSaved(null) }}
      onReady={(setup) => setSession({ setup })}
    />
  )
}
