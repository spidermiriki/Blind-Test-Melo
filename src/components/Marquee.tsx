import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react'

const BULB_SPACING = 24 // px entre deux ampoules
const FRAME_INSET = 11  // les ampoules suivent le milieu du cadre doré

/** Comment se comporte une ampoule : la plupart marchent, certaines ont vécu. */
type BulbState = 'on' | 'dim' | 'dead' | 'buzz' | 'dropout' | 'sag'

interface Bulb {
  x: number
  y: number
  state: BulbState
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

  return Array.from({ length: count }, (_, i) => {
    let d = (i + 0.5) * (perimeter / count)
    let x: number
    let y: number
    if (d < w) { x = d; y = 0 }
    else if ((d -= w) < h) { x = w; y = d }
    else if ((d -= h) < w) { x = w - d; y = h }
    else { d -= w; x = 0; y = h - d }

    const state = forced[i] ?? pickState(random())
    const style: CSSProperties = {
      left: x + FRAME_INSET,
      top: y + FRAME_INSET,
      // Chaque ampoule défaillante a son propre rythme, pour que rien ne paraisse mécanique.
      animationDelay: state === 'on' ? `${-(i % 3) * 0.6}s` : `${-random() * 8}s`,
      animationDuration: state === 'buzz' ? `${2.5 + random() * 2}s`
        : state === 'dropout' ? `${6 + random() * 4}s`
        : state === 'sag' ? `${4 + random() * 3}s`
        : undefined,
    }
    return { x, y, state, style }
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

  return (
    <div className="marquee" ref={ref}>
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
          <span key={i} className={`bulb bulb-${bulb.state}`} style={bulb.style} />
        ))}
      </div>
    </div>
  )
}
