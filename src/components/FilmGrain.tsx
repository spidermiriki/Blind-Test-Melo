import { useMemo } from 'react'

const DUST_COUNT = 26

/** Ambiance de salle : faisceau du projecteur avec ses poussières, grain de pellicule et vignettage. */
export function FilmGrain() {
  // Positions fixes, réparties dans le faisceau.
  const dust = useMemo(() => Array.from({ length: DUST_COUNT }, (_, i) => {
    const a = Math.sin(i * 12.9898) * 43758.5453
    const r = a - Math.floor(a)
    const b = Math.sin(i * 78.233) * 12345.678
    const s = b - Math.floor(b)
    return {
      left: `${42 + (r - 0.5) * 26 + (s - 0.5) * 10}%`,
      top: `${10 + s * 80}%`,
      animationDelay: `${-r * 14}s`,
      animationDuration: `${10 + s * 10}s`,
      width: 1.5 + r * 2.5,
      height: 1.5 + r * 2.5,
    }
  }), [])

  return (
    <div className="ambience" aria-hidden="true">
      <div className="beam">
        {dust.map((style, i) => <span key={i} className="dust" style={style} />)}
      </div>
      <div className="vignette" />
      <div className="grain" />
    </div>
  )
}
