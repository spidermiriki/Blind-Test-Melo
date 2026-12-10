import { describe, expect, it } from 'vitest'
import { bulbBrightness, glowFor, powerLevel, type BulbState } from './bulbLight'

const bulb = (state: BulbState, period = 4) => ({ state, index: 3, period, offset: 0 })

/** Luminosités d'une ampoule échantillonnées sur une plage de temps. */
function sample(state: BulbState, from: number, to: number, period = 4) {
  const values: number[] = []
  for (let t = from; t < to; t += 0.01) values.push(bulbBrightness(bulb(state, period), t))
  return values
}

describe('ampoules', () => {
  it('une ampoule grillée reste éteinte', () => {
    expect(sample('dead', 0, 10).every((b) => b === 0)).toBe(true)
  })

  it('les ampoules normales s’allument en vague', () => {
    const values = new Set(sample('on', 0, 3).map((b) => b.toFixed(2)))
    expect(values).toEqual(new Set(['1.15', '0.78']))
  })

  it('une ampoule qui grésille est stable, puis clignote vraiment pendant la rafale', () => {
    expect(sample('buzz', 0, 2.3).every((b) => b === 1)).toBe(true) // 60 % d'une période de 4 s
    const burst = sample('buzz', 2.5, 4)
    expect(Math.min(...burst)).toBeLessThan(0.2)
    expect(Math.max(...burst)).toBeGreaterThan(1.2)
  })

  it('une ampoule qui lâche s’éteint plusieurs secondes puis revient', () => {
    const period = 10
    expect(sample('dropout', 7, 8.3, period).every((b) => b < 0.1)).toBe(true)
    expect(bulbBrightness(bulb('dropout', period), 9.5)).toBeGreaterThan(1)
  })

  it('l’enseigne entière vacille pendant une baisse de tension, puis revient', () => {
    expect(powerLevel(3)).toBe(1)
    const dip: number[] = []
    for (let t = 7; t < 7.6; t += 0.02) dip.push(powerLevel(t))
    expect(Math.min(...dip)).toBeLessThan(0.6)
    expect(powerLevel(8)).toBe(1)
  })

  it('la lueur de l’enseigne suit les pannes, en les accentuant', () => {
    expect(glowFor(1)).toBe(1)
    expect(glowFor(0.95)).toBeCloseTo(0.75) // 5 % de lumière en moins → l'ombre se voit nettement
    expect(glowFor(0.5)).toBe(0)
    expect(glowFor(1.1)).toBe(1.2)
  })

  it('une ampoule qui faiblit varie sans jamais s’éteindre', () => {
    const values = sample('sag', 0, 4)
    expect(Math.min(...values)).toBeGreaterThanOrEqual(0.25)
    expect(Math.max(...values) - Math.min(...values)).toBeGreaterThan(0.4)
  })
})
