import { useState } from 'react'
import { HostRoom } from './HostRoom'
import { HostSetup, type GameSetup } from './HostSetup'

/** Écran de la salle : réglages, puis la partie. */
export function HostPage() {
  const [setup, setSetup] = useState<GameSetup | null>(null)
  return setup ? <HostRoom setup={setup} onExit={() => setSetup(null)} /> : <HostSetup onReady={setSetup} />
}
