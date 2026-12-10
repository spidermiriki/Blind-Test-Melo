import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import { bulbBrightness, glowFor, powerLevel, type BulbState, type BulbTiming } from './bulbLight'

const BULB_SPACING = 24 // px entre deux ampoules
const FRAME_INSET = 11  // les ampoules suivent le milieu du cadre doré
const FRAME_MS = 1000 / 30 // la lumière est recalculée 30 fois par seconde

interface Bulb extends BulbTiming {
  style: CSSProperties
}

/** Générateur pseudo-aléatoire à graine fixe : les mêmes ampoules sont toujours en panne. */
function seededRandom(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

function pickState(r: number): BulbState {
  if (r < 0.05) return 'dead'
  if (r < 0.13) return 'dim'
  if (r < 0.18) return 'buzz'
  if (r < 0.22) return 'dropout'
  if (r < 0.27) return 'sag'
  return 'on'
}

function layoutBulbs(width: number, height: number): Bulb[] {
  const w = width - FRAME_INSET * 2
  const h = height - FRAME_INSET * 2
  if (w <= 0 || h <= 0) return []
  const perimeter = 2 * (w + h)
  const count = Math.floor(perimeter / BULB_SPACING)
  const random = seededRandom(7)

  // Quelques pannes garanties, bien réparties, pour qu'on les remarque toujours.
  const forced: Record<number, BulbState> = {
    [Math.floor(count * 0.16)]: 'dead',
    [Math.floor(count * 0.41)]: 'buzz',
    [Math.floor(count * 0.63)]: 'dropout',
    [Math.floor(count * 0.86)]: 'sag',
  }

  return Array.from({ length: count }, (_, index) => {
    let d = (index + 0.5) * (perimeter / count)
    let x: number
    let y: number
    if (d < w) { x = d; y = 0 }
    else if ((d -= w) < h) { x = w; y = d }
    else if ((d -= h) < w) { x = w - d; y = h }
    else { d -= w; x = 0; y = h - d }

    const state = forced[index] ?? pickState(random())
    const period = state === 'buzz' ? 2.5 + random() * 2
      : state === 'dropout' ? 6 + random() * 4
      : 4 + random() * 3
    return {
      index,
      state,
      period,
      offset: random() * period,
      style: { left: x + FRAME_INSET, top: y + FRAME_INSET },
    }
  })
}

/** Enseigne lumineuse de cinéma, avec ses ampoules usées et une lettre capricieuse. */
export function Marquee({ title, subtitle, flickerLetter = title.length - 3 }: {
  title: string
  subtitle?: string
  /** Index de la lettre qui clignote par moments, comme sur une vieille enseigne. */
  flickerLetter?: number
}) {
  const ref = useRef<HTMLDivElement>(null)
  const bulbRefs = useRef<(HTMLSpanElement | null)[]>([])
  const [size, setSize] = useState({ width: 0, height: 0 })

  useEffect(() => {
    const element = ref.current!
    const observer = new ResizeObserver(([entry]) => {
      const { width, height } = entry.target.getBoundingClientRect()
      setSize({ width, height })
    })
    observer.observe(element)
    return () => observer.disconnect()
  }, [])

  const bulbs = useMemo(() => layoutBulbs(size.width, size.height), [size.width, size.height])

  // La lumière de chaque ampoule, et celle qu'elles projettent ensemble sur l'enseigne et la scène.
  useEffect(() => {
    const root = ref.current!
    const lit = bulbs.filter((b) => b.state !== 'dead').length || 1
    const averageAt = (t: number) => bulbs.reduce((sum, bulb) => sum + bulbBrightness(bulb, t), 0) / lit
    // Luminosité habituelle de l'enseigne, mesurée sur une minute : la lueur ne baisse que pendant les pannes.
    let baseline = 0
    for (let s = 0; s < 240; s++) baseline += averageAt(s * 0.25) / 240
    baseline = baseline || 1
    let frame = 0
    let last = 0
    const render = (now: number) => {
      frame = requestAnimationFrame(render)
      if (now - last < FRAME_MS) return
      last = now
      const t = now / 1000
      const power = powerLevel(t)
      let total = 0
      bulbs.forEach((bulb, i) => {
        const b = bulbBrightness(bulb, t) * power
        total += b
        bulbRefs.current[i]?.style.setProperty('--b', b.toFixed(3))
      })
      root.style.setProperty('--glow', glowFor(total / lit / baseline).toFixed(3))
    }
    frame = requestAnimationFrame(render)
    return () => cancelAnimationFrame(frame)
  }, [bulbs])

  return (
    <div className="marquee" ref={ref}>
      <div className="marquee-spill" aria-hidden="true" />
      <div className="marquee-panel">
        <h1 className="marquee-title" aria-label={title}>
          {[...title].map((char, i) => (
            <span key={i} aria-hidden="true" className={i === flickerLetter ? 'letter-flicker' : undefined}>
              {char}
            </span>
          ))}
        </h1>
        {subtitle && <p className="marquee-sub">{subtitle}</p>}
      </div>
      <div className="bulbs" aria-hidden="true">
        {bulbs.map((bulb, i) => (
          <span
            key={i}
            ref={(el) => { bulbRefs.current[i] = el }}
            className={`bulb${bulb.state === 'dead' ? ' bulb-dead' : ''}`}
            style={bulb.style}
          />
        ))}
      </div>
    </div>
  )
}
