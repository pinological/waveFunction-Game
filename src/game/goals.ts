import type { Village } from '../scene/buildVillage'
import { hash, makeRng } from '../wfc/random'
import { cellCentre, levelY, WATER } from '../wfc/terrain'
import { TILES } from '../wfc/tiles'
import { RADIUS, type Solids } from './physics'

export interface Bell { x: number; y: number; z: number }

/** Lowest lane cell nearest the front, so a run starts at the foot of the town. */
export function startCell({ graph, levels, cells, size }: Village): number {
  let best = -1, score = -Infinity
  graph.forEach((next, c) => {
    const s = Math.floor(c / size) - levels[c] * 3 - Math.abs((c % size) - size / 2) * 0.3
    if (next.length && !TILES[cells[c]].edges.includes('up') && s > score) { best = c; score = s }
  })
  // A hand-drawn town may have no lanes at all: any land will do.
  return best >= 0 ? best : levels.findIndex((l) => l !== WATER)
}

/** A paved spot under open sky with nothing tall behind it, so the first view is a good one. */
export function openCell(v: Village): number {
  const { graph, levels, cells, tops, size } = v
  let best = -1, score = -Infinity
  graph.forEach((next, c) => {
    if (!next.length || !['straight', 'corner', 'tee', 'cross', 'end'].includes(TILES[cells[c]].kind)) return
    const behind = [1, 2].every((d) => c + d * size >= cells.length || tops[c + d * size] <= levels[c])
    const s = (behind ? 40 : 0) + Math.floor(c / size) - levels[c] * 2 - (tops[c - size] > levels[c] ? 4 : 0)
    if (s > score) { best = c; score = s }
  })
  return best >= 0 ? best : startCell(v)
}

/** Highest climb a player can make from standing: a jump, a scramble up the wall and a grab. */
export const CLIMB = 2.65

/** Cells a player can get to from `start` by walking, jumping and climbing, with their surface height. */
export function reachable({ size }: Village, world: Solids, start: number, startY: number): Map<number, number> {
  const surface = (c: number) => world.floor(cellCentre(c % size, size), 90, cellCentre(Math.floor(c / size), size), RADIUS)
  const seen = new Map([[start, startY]]), queue = [start]
  while (queue.length) {
    const c = queue.shift()!, y = seen.get(c)!
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const x = (c % size) + dx, z = Math.floor(c / size) + dz, n = z * size + x
      if (x < 0 || z < 0 || x >= size || z >= size || seen.has(n)) continue
      const top = surface(n)
      if (!Number.isFinite(top) || top < 0.2 || top - y > CLIMB) continue
      seen.set(n, top)
      queue.push(n)
    }
  }
  return seen
}

/** Bells on high, well-spread rooftops that can really be reached. */
export function placeBells(village: Village, world: Solids, start: number, want = 8): Bell[] {
  const { size, levels, seed } = village
  const spots = [...reachable(village, world, start, levelY(levels[start]))].filter(([c]) => c !== start)
  const rng = makeRng(hash(seed, 808, spots.length))
  const scored = spots.map(([c, y]) => ({ c, y, score: y + rng() * 9 })).sort((a, b) => b.score - a.score)
  for (let apart = 5; apart >= 1; apart--) {
    const picked: typeof scored = []
    for (const s of scored)
      if (picked.length < want && picked.every((p) => Math.hypot((p.c % size) - (s.c % size), Math.floor(p.c / size) - Math.floor(s.c / size)) >= apart)) picked.push(s)
    if (picked.length === Math.min(want, scored.length) || apart === 1)
      return picked.map(({ c, y }) => ({ x: cellCentre(c % size, size), y: y + 0.55, z: cellCentre(Math.floor(c / size), size) }))
  }
  return []
}
