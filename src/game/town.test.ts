import { describe, expect, it } from 'vitest'
import { makeRng } from '../wfc/random'
import { makeTown } from '../wfc/town'
import { CLIMB, placeBells, reachable } from './goals'
import { cellCentre, levelY } from '../wfc/terrain'
import { buildVillage } from '../scene/buildVillage'
import type { SettingName, ThemeName } from '../scene/themes'
import { advance, Solids, spawn } from './physics'

const TOWNS: [ThemeName, SettingName, number][] = [['Sherpa', 'Sky', 2024], ['Kathmandu', 'Sky', 7], ['Sherpa', 'Ground', 31], ['Kathmandu', 'Ground', 90]]

describe.each(TOWNS)('%s, %s, seed %i', (theme, setting, seed) => {
  const v = buildVillage(makeTown(20, seed), theme, setting)
  const world = new Solids(v.solids, v.ground, v.edge, v.drop)
  const lanes = v.graph.flatMap((next, c) => (next.length ? [c] : []))

  it('survives twelve minutes of random parkour without getting stuck or falling through', () => {
    const rng = makeRng(seed)
    let highest = 0, inside = 0, frozen = 0
    const moves = new Set<string>()
    for (let run = 0; run < 12; run++) {
      const c = lanes[Math.floor(rng() * lanes.length)]
      const p = spawn(cellCentre(c % v.size, v.size), levelY(v.levels[c]) + 0.05, cellCentre(Math.floor(c / v.size), v.size))
      let a = 0, jump = false, sprint = true
      for (let block = 0; block < 60; block++) {
        const x = p.x, y = p.y, z = p.z, falls = p.splashes
        for (let t = 0; t < 10; t++) {
          if (rng() < 0.3) a = rng() * Math.PI * 2
          jump = rng() < 0.45
          sprint = rng() < 0.8
          for (let f = 0; f < 6; f++) advance(p, { x: Math.sin(a), z: Math.cos(a), sprint, jump: jump && f < 3 }, world, 1 / 60 + 1e-9)
          moves.add(p.move)
          if (!p.climb && !world.free(p.x, p.y + 1e-4, p.z)) inside++
        }
        // Leaning into a corner for a second is fine, so long as some direction leads out of it.
        if (falls === p.splashes && Math.hypot(p.x - x, p.y - y, p.z - z) < 1e-3 && ![0, 1, 2, 3].some((d) => {
          const q = { ...p, news: [] }
          for (let f = 0; f < 30; f++) advance(q, { x: Math.sin(d * 1.571), z: Math.cos(d * 1.571), sprint: false, jump: false }, world, 1 / 60 + 1e-9)
          return Math.hypot(q.x - p.x, q.z - p.z) > 0.2
        })) frozen++
        expect(Number.isFinite(p.x + p.y + p.z)).toBe(true)
        expect(p.y).toBeGreaterThan(v.drop - 1)
        highest = Math.max(highest, p.y)
      }
    }
    expect(inside).toBe(0)
    expect(frozen).toBe(0)
    expect(highest).toBeGreaterThan(levelY(5))
    for (const m of ['run', 'jump', 'climb', 'wallrun']) expect(moves).toContain(m)
  })

  it('lets a player stand on every lane and bridge', () => {
    for (const c of lanes) {
      const x = cellCentre(c % v.size, v.size), z = cellCentre(Math.floor(c / v.size), v.size), p = spawn(x, levelY(v.levels[c]) + 0.05, z)
      advance(p, { x: 0, z: 0, sprint: false, jump: false }, world, 0.5)
      expect(Math.abs(p.y - levelY(v.levels[c]))).toBeLessThan(0.45)
    }
    for (const b of v.bridges) {
      const from = [cellCentre(b.from % v.size, v.size), cellCentre(Math.floor(b.from / v.size), v.size)]
      const to = [cellCentre(b.to % v.size, v.size), cellCentre(Math.floor(b.to / v.size), v.size)]
      const p = spawn(from[0], b.y0 + 0.05, from[1])
      for (let t = 0; t < 60 * b.cells * 1.5 && Math.hypot(p.x - to[0], p.z - to[1]) > 0.3; t++)
        advance(p, { x: Math.sign(to[0] - p.x) * (Math.abs(to[0] - p.x) > 0.1 ? 1 : 0), z: Math.sign(to[1] - p.z) * (Math.abs(to[1] - p.z) > 0.1 ? 1 : 0), sprint: false, jump: false }, world, 1 / 60 + 1e-9)
      expect(Math.hypot(p.x - to[0], p.z - to[1])).toBeLessThan(0.35)
      expect(p.y).toBeCloseTo(b.y1, 0)
    }
  })

  it('hides bells only where a player can climb to', () => {
    const start = lanes[0], bells = placeBells(v, world, start), spots = reachable(v, world, start, levelY(v.levels[start]))
    expect(bells.length).toBe(8)
    expect(Math.max(...bells.map((b) => b.y))).toBeGreaterThan(levelY(5))
    // Every reachable cell has a neighbour that is at most one climb below it.
    let stranded = 0
    for (const [c, y] of spots)
      if (c !== start && ![1, -1, v.size, -v.size].some((d) => spots.has(c + d) && y - spots.get(c + d)! <= CLIMB)) stranded++
    expect(stranded).toBe(0)
  })
})
