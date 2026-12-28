import { describe, expect, it } from 'vitest'
import { link, makeSector, pitchFor, specFor } from './endless'
import { advance, Solids, spawn } from './physics'

const home = { span: 20, theme: 'Sherpa' as const }

describe('endless sky', () => {
  it('always makes the same town in the same place, and different ones elsewhere', () => {
    expect(specFor(2024, home, 1, 0)).toEqual(specFor(2024, home, 1, 0))
    const seeds = new Set<number>()
    for (let j = -5; j <= 5; j++) for (let i = -5; i <= 5; i++) seeds.add(specFor(2024, home, i, j).seed)
    expect(seeds.size).toBeGreaterThan(118)
  })

  it('joins neighbouring towns with a bridge a player can cross on foot, both ways', () => {
    const a = makeSector(specFor(2024, home, 0, 0), 'Sky')
    for (const [i, j] of [[1, 0], [0, 1], [-1, 0], [0, -1]]) {
      const b = makeSector(specFor(2024, home, i, j), 'Sky'), span = link(a.rim, b.rim)!
      expect(span.from.distanceTo(span.to)).toBeLessThan(pitchFor(20))
      const world = new Solids([...a.boxes, ...b.boxes, ...span.boxes], null, Infinity, -20)
      for (const [from, to] of [[span.from, span.to], [span.to, span.from]]) {
        const p = spawn(from.x, from.y + 0.05, from.z)
        for (let t = 0; t < 60 * 25 && Math.hypot(p.x - to.x, p.z - to.z) > 0.4; t++) {
          const d = Math.hypot(to.x - p.x, to.z - p.z)
          advance(p, { x: (to.x - p.x) / d, z: (to.z - p.z) / d, sprint: true, jump: false }, world, 1 / 60 + 1e-9)
        }
        expect(p.splashes).toBe(0)
        expect(Math.hypot(p.x - to.x, p.z - to.z)).toBeLessThan(0.5)
      }
    }
  })

  it('regroups every piece exactly once, so nothing goes missing when a town builds itself', () => {
    const { live } = makeSector(specFor(7, home, 2, 1), 'Sky')
    for (const part of live.parts) {
      expect(part.count.reduce((s, n) => s + n, 0)).toBe(part.delay.length)
      for (let i = 0; i < part.count.length; i++) if (part.count[i]) expect(part.first[i] + part.count[i]).toBeLessThanOrEqual(part.delay.length)
    }
  })
})
