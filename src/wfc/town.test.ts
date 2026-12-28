import { describe, expect, it } from 'vitest'
import { rewrite, type Grid } from './markov'
import { makeRng } from './random'
import { DIRS } from './solver'
import { WATER } from './terrain'
import { fits, EDGE_OF_MAP, TILES } from './tiles'
import { editTown, islands, makeTown, type Town } from './town'

const grid = (rows: string[]): Grid => ({ w: rows[0].length, h: rows.length, cells: [...rows.join('')], written: [] })

describe('rewrite rules', () => {
  it('grow a maze with MarkovJunior\'s one-line maze rule', () => {
    const g = grid(Array.from({ length: 15 }, (_, y) => Array.from({ length: 15 }, (_, x) => (x === 7 && y === 7 ? 'W' : 'B')).join('')))
    rewrite(g, { one: ['WBB=WAW'] }, makeRng(1))
    // A perfect maze: every room reached, and one fewer passage than rooms
    const rooms = g.cells.filter((c) => c === 'W').length, doors = g.cells.filter((c) => c === 'A').length
    expect(rooms).toBe(49)
    expect(doors).toBe(48)
  })
  it('run the first matching rule first, as a Markov algorithm does', () => {
    const g = grid(['RBBBBB'])
    rewrite(g, { markov: [{ one: ['RBB=GGR'] }, { one: ['RGG=WWR'] }] }, makeRng(2))
    expect(g.cells.join('')).toBe('RWWWWB')
  })
})

function illegal({ land: { size, levels }, cells }: Town): number {
  let bad = 0
  for (let c = 0; c < cells.length; c++) DIRS.forEach(([dx, dz], dir) => {
    const x = (c % size) + dx, z = Math.floor(c / size) + dz, edge = TILES[cells[c]].edges[dir]
    if (x < 0 || z < 0 || x >= size || z >= size) { if (!EDGE_OF_MAP.includes(edge)) bad++; return }
    if (!fits(edge, TILES[cells[z * size + x]].edges[(dir + 2) % 4], levels[z * size + x] - levels[c])) bad++
  })
  return bad
}
const disc = (size: number, x: number, z: number, r: number) =>
  Array.from({ length: size * size }, (_, c) => c).filter((c) => Math.hypot((c % size) - x, Math.floor(c / size) - z) <= r)

describe('drawing', () => {
  it('stays legal through long random sessions of drawing and erasing', () => {
    let unsolved = 0
    for (let session = 0; session < 6; session++) {
      const rng = makeRng(session + 50)
      let town = makeTown(20, session * 31 + 5)
      const { size } = town.land
      for (let i = 0; i < 14; i++) {
        const mode = rng() < 0.65 ? 'draw' : 'erase'
        const cells = disc(size, rng() * size, rng() * size, 0.5 + rng() * 3)
        const next = editTown(town, { cells, mode, height: 1 + Math.floor(rng() * 9) })
        if (mode === 'erase') {
          if (cells.some((c) => town.land.levels[c] !== WATER) && next === town) unsolved++
          else for (const c of cells) expect(next.land.levels[c]).toBe(WATER)
        }
        expect(illegal(next)).toBe(0)
        town = next
      }
    }
    expect(unsolved).toBe(0)
  })

  it('leaves the rest of the town alone', () => {
    const town = makeTown(20, 2024), { size } = town.land
    const next = editTown(town, { cells: disc(size, 3, 3, 2), mode: 'draw', height: 5 })
    const moved = [...town.cells.keys()].filter((c) => town.cells[c] !== next.cells[c])
    expect(moved.length).toBeGreaterThan(8)
    expect(moved.length).toBeLessThan(45)
    expect(next.fresh!.length).toBe(moved.length)
  })

  it('reaches the chosen height and steps down towards the edge', () => {
    const town = makeTown(20, 2024), { size } = town.land
    const cells = disc(size, 4, 4, 3), next = editTown(town, { cells, mode: 'draw', height: 6 })
    const got = cells.map((c) => next.land.levels[c]).filter((l) => l !== WATER)
    expect(Math.max(...got)).toBe(6)
    expect(Math.min(...got)).toBeLessThan(4)
  })

  it('bridges a new island to its neighbour', () => {
    let linked = 0
    for (let seed = 0; seed < 12; seed++) {
      const town = makeTown(20, seed), { size } = town.land
      const next = editTown(town, { cells: disc(size, 3, 14, 1.5), mode: 'draw', height: 3 })
      if (next.land.spans.length > town.land.spans.length || Math.max(...islands(size, next.land.levels)) === Math.max(...islands(size, town.land.levels))) linked++
    }
    expect(linked).toBeGreaterThan(9)
  })

  it('can clear everything and start again', () => {
    const town = makeTown(14, 3), { size } = town.land
    const empty = editTown(town, { cells: disc(size, 12, 12, 30), mode: 'erase', height: 1 })
    expect(empty.land.levels.every((l) => l === WATER)).toBe(true)
    expect(editTown(empty, { cells: disc(size, 12, 12, 2), mode: 'draw', height: 4 }).fresh!.length).toBeGreaterThan(8)
  })
})
