/* Bips du compte à rebours, générés par le navigateur (aucun fichier audio). */

let context: AudioContext | null = null

/** À appeler lors d'un clic : les navigateurs n'autorisent le son qu'après une action de l'utilisateur. */
export function unlockAudio() {
  try {
    context ??= new AudioContext()
    if (context.state === 'suspended') void context.resume()
  } catch {
    context = null
  }
}

/** Un bip court ; plus aigu et plus long pour le dernier. */
export function beep(last = false) {
  if (!context) return
  try {
    const duration = last ? 0.35 : 0.12
    const oscillator = context.createOscillator()
    const gain = context.createGain()
    oscillator.type = 'square'
    oscillator.frequency.value = last ? 1320 : 880
    gain.gain.setValueAtTime(0.12, context.currentTime)
    gain.gain.exponentialRampToValueAtTime(0.0001, context.currentTime + duration)
    oscillator.connect(gain).connect(context.destination)
    oscillator.start()
    oscillator.stop(context.currentTime + duration)
  } catch {
    // Pas de son : le jeu continue sans bip.
  }
}
