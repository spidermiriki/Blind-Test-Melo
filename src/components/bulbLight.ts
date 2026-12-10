/* Luminosité des ampoules de l'enseigne au fil du temps.
   Calculée en JavaScript (et non en CSS) pour que la lumière émise par les
   ampoules puisse aussi éclairer le cadre, le titre et la scène. */

export type BulbState = 'on' | 'dim' | 'dead' | 'buzz' | 'dropout' | 'sag'

export interface BulbTiming {
  state: BulbState
  index: number
  period: number // secondes, pour les ampoules défaillantes
  offset: number // décalage dans la période, pour que chacune ait son rythme
}

const CHASE_STEP = 0.6 // secondes par pas de la vague d'allumage
const POWER_PERIOD = 11 // secondes entre deux baisses de tension de toute l'enseigne
const GLOW_SENSITIVITY = 5 // les pannes pèsent plus que leur part réelle, pour que l'ombre réagisse à l'œil

/** Bruit déterministe : même entrée, même sortie. */
function hash(n: number): number {
  const x = Math.sin(n * 127.1 + 311.7) * 43758.5453
  return x - Math.floor(x)
}

/** Baisse de tension : de temps en temps, toute l'enseigne vacille un court instant. */
export function powerLevel(t: number): number {
  const phase = t % POWER_PERIOD
  if (phase < 7 || phase > 7.6) return 1
  return 0.45 + 0.55 * hash(Math.floor(t * 18))
}

/**
 * Lueur de l'enseigne (cadre, titre, lumière sur la scène) à partir de la luminosité
 * moyenne des ampoules rapportée à leur luminosité habituelle : 1 en temps normal.
 */
export function glowFor(averageRatio: number): number {
  return Math.max(0, Math.min(1.2, 1 - (1 - averageRatio) * GLOW_SENSITIVITY))
}

/** Luminosité d'une ampoule à l'instant `t` (secondes) : 0 éteinte, ~1 normale, >1 surtension. */
export function bulbBrightness(bulb: BulbTiming, t: number): number {
  const phase = ((t + bulb.offset) / bulb.period) % 1

  switch (bulb.state) {
    case 'dead':
      return 0

    case 'dim':
      return 0.42 + 0.06 * Math.sin(t * 7 + bulb.index)

    case 'on':
      // Vague d'allumage, trois ampoules par trois
      return (Math.floor(t / CHASE_STEP) + bulb.index) % 3 === 0 ? 1.15 : 0.78

    case 'buzz': {
      // Longues périodes normales, puis une rafale de clignotements rapides
      if (phase < 0.6) return 1
      const tick = Math.floor(t * 22)
      return hash(tick + bulb.index * 13) > 0.45 ? 1.25 : 0.1
    }

    case 'dropout': {
      // S'éteint plusieurs secondes, puis se rallume en hésitant
      if (phase < 0.68) return 1
      if (phase < 0.84) return 0.05
      if (phase < 0.92) {
        const tick = Math.floor(t * 14)
        return hash(tick + bulb.index * 7) > 0.5 ? 0.95 : 0.08
      }
      return 1.05
    }

    case 'sag': {
      // Faiblit par à-coups, comme une tension instable
      const wobble = Math.sin(phase * Math.PI * 2) * 0.5 + Math.sin(phase * Math.PI * 6 + 1) * 0.2
      return Math.max(0.25, 0.8 + wobble * 0.6)
    }
  }
}
