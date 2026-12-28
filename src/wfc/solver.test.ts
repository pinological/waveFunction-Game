import { describe, expect, it } from 'vitest'
import { DIRS, solve } from './solver'
import { levelY, makeLand, WATER } from './terrain'
import { floorRise, walkGraph } from './walk'
import { bridgeHeight, findBridges } from './bridges'
import { massing } from './massing'
import { EDGE_OF_MAP, fits, SOCKETS, TILES } from './tiles'
import { SIZES } from './sizes'

const SEEDS = Array.from({ length: 100 }, (_, i) => i * 7919 + 1)

describe('tile rules', () => {
  it('are symmetric', () => {
    for (const a of SOCKETS) for (const b of SOCKETS) for (const d of [-2, -1, 0, 1, 2])
      expect(fits(a, b, d)).toBe(fits(b, a, -d))
  })
})

describe.each(Object.entries(SIZES))('%s village', (_name, span) => {
  const size = makeLand(span, 1).size
  const runs = SEEDS.map((seed) => {
    const land = makeLand(span, seed)
    return { seed, land, levels: land.levels, sol: solve(land, seed) }
  })

  it('every neighbouring pair is legal, including doors, stairs and map edges', () => {
    let bad = 0, stairs = 0
    for (const { levels, sol } of runs)
      for (let c = 0; c < size * size; c++) {
        const tile = TILES[sol.cells[c]]
        DIRS.forEach(([dx, dz], dir) => {
          const x = (c % size) + dx, z = Math.floor(c / size) + dz
          if (x < 0 || z < 0 || x >= size || z >= size) {
            if (!EDGE_OF_MAP.includes(tile.edges[dir])) bad++
            return
          }
          const n = z * size + x
          const other = TILES[sol.cells[n]]
          const diff = levels[n] - levels[c]
          if (!fits(tile.edges[dir], other.edges[(dir + 2) % 4], diff)) bad++
          if (tile.edges[dir] === 'up') { stairs++; if (diff !== 1) bad++ }
          if (tile.edges[dir] === 'door' && (diff !== 0 || other.edges[(dir + 2) % 4] !== 'side')) bad++
        })
      }
    expect(bad).toBe(0)
    expect(stairs).toBeGreaterThan(0)
  })

  it('collapses each cell exactly once', () => {
    for (const { sol } of runs)
      expect(new Set(sol.order).size).toBe(size * size)
  })

  it('gives the same village for the same seed', () => {
    const { seed, land, sol } = runs[3]
    expect(solve(land, seed)).toEqual(sol)
  })

  it('keeps water off the land and land out of the water', () => {
    for (const { levels, sol } of runs)
      sol.cells.forEach((t, c) => expect(TILES[t].kind === 'water').toBe(levels[c] === WATER))
  })

  it('is mostly buildings, with lanes for villagers', () => {
    for (const { levels, sol } of runs) {
      const land = levels.filter((l) => l !== WATER).length
      const built = [...sol.cells].filter((t) => ['cap', 'house', 'tower', 'longL', 'longR', 'ell', 'arch', 'landmark'].includes(TILES[t].kind)).length
      expect(built / land).toBeGreaterThan(0.3)
      expect(walkGraph(size, levels, sol.cells).filter((n) => n.length).length).toBeGreaterThan(5)
    }
  })

  it('lets villagers walk both ways without any jump in height', () => {
    for (const { levels, sol } of runs) {
      const graph = walkGraph(size, levels, sol.cells)
      graph.forEach((next, c) => next.forEach((n) => {
        expect(graph[n]).toContain(c)
        const dx = (n % size) - (c % size), dz = Math.floor(n / size) - Math.floor(c / size)
        const leave = levelY(levels[c]) + floorRise(sol.cells[c], dx, dz)
        const arrive = levelY(levels[n]) + floorRise(sol.cells[n], -dx, -dz)
        expect(Math.abs(leave - arrive)).toBeLessThan(1e-6)
      }))
    }
  })

  it('keeps the summit for one landmark', () => {
    for (const { land, sol } of runs)
      sol.cells.forEach((t, c) => expect(TILES[t].kind === 'landmark').toBe(land.landmark.includes(c)))
  })

  it('hangs bridges only between open decks, over clear gaps', () => {
    let total = 0
    for (const { seed, levels, sol } of runs) {
      const { clear } = massing(size, seed, levels, sol.cells)
      for (const b of findBridges(size, levels, sol.cells, clear)) {
        total++
        const step = (b.to - b.from) / b.cells
        for (let i = 1; i < b.cells; i++) {
          const y = Math.min(bridgeHeight(b, i * 2 - 1), bridgeHeight(b, i * 2), bridgeHeight(b, i * 2 + 1))
          expect(y).toBeGreaterThan(levelY(clear[b.from + step * i]))
        }
        expect(bridgeHeight(b, 0)).toBeCloseTo(levelY(levels[b.from]))
        expect(bridgeHeight(b, b.cells * 2)).toBeCloseTo(levelY(levels[b.to]))
      }
    }
    expect(total / runs.length).toBeGreaterThan(1)
  })

  it('uses arches and L-shaped houses', () => {
    const count = (k: string) => runs.reduce((n, { sol }) => n + sol.cells.filter((t) => TILES[t].kind === k).length, 0) / runs.length
    expect(count('arch')).toBeGreaterThan(0.5)
    expect(count('ell')).toBeGreaterThan(0.5)
  })
})
