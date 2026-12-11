/* Sons du jeu, générés par le navigateur (aucun fichier audio) :
   bips des dernières secondes et cliquetis du projecteur avant chaque extrait. */

let context: AudioContext | null = null
let noise: AudioBuffer | null = null

const FRAMES_PER_SECOND = 24 // cadence d'un projecteur de cinéma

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

/** Une seconde de bruit blanc, réutilisée pour les claquements de la pellicule. */
function noiseBuffer(ctx: AudioContext): AudioBuffer {
  if (!noise) {
    noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate)
    const data = noise.getChannelData(0)
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1
  }
  return noise
}

/** Un claquement bref : un éclat de bruit filtré, comme la griffe qui entraîne la pellicule. */
function clack(ctx: AudioContext, output: AudioNode, at: number, volume: number, tone: number) {
  const source = ctx.createBufferSource()
  source.buffer = noiseBuffer(ctx)
  const filter = ctx.createBiquadFilter()
  filter.type = 'bandpass'
  filter.frequency.value = tone
  filter.Q.value = 1.2
  const gain = ctx.createGain()
  gain.gain.setValueAtTime(volume, at)
  gain.gain.exponentialRampToValueAtTime(0.0001, at + 0.03)
  source.connect(filter).connect(gain).connect(output)
  source.start(at, Math.random() * 0.9, 0.04)
}

/**
 * Cliquetis d'un projecteur de cinéma pendant `seconds` secondes : claquements à 24 images
 * par seconde, ronronnement du moteur, et un « tic » plus marqué à chaque seconde.
 * Renvoie une fonction pour l'arrêter plus tôt (si l'hôte passe la manche).
 */
export function projector(seconds: number): () => void {
  if (!context) return () => {}
  const ctx = context
  try {
    const start = ctx.currentTime + 0.02
    const end = start + seconds
    const master = ctx.createGain()
    master.connect(ctx.destination)

    // Ronronnement grave du moteur, qui monte puis s'éteint doucement
    const motor = ctx.createOscillator()
    motor.type = 'triangle'
    motor.frequency.value = 55
    const motorGain = ctx.createGain()
    motorGain.gain.setValueAtTime(0.0001, start)
    motorGain.gain.exponentialRampToValueAtTime(0.05, start + 0.3)
    motorGain.gain.setValueAtTime(0.05, end - 0.2)
    motorGain.gain.exponentialRampToValueAtTime(0.0001, end)
    motor.connect(motorGain).connect(master)
    motor.start(start)
    motor.stop(end)

    // Claquements de la pellicule, légèrement irréguliers comme une vraie mécanique
    for (let frame = 0; frame < seconds * FRAMES_PER_SECOND; frame++) {
      const at = start + frame / FRAMES_PER_SECOND + (Math.random() - 0.5) * 0.004
      const onSecond = frame % FRAMES_PER_SECOND === 0
      clack(ctx, master, at, onSecond ? 0.35 : 0.06 + Math.random() * 0.04, onSecond ? 1800 : 2600 + Math.random() * 800)
    }

    return () => {
      master.gain.cancelScheduledValues(ctx.currentTime)
      master.gain.setValueAtTime(0, ctx.currentTime)
    }
  } catch {
    return () => {}
  }
}
