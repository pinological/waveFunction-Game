import { DIRS } from './solver'
import { STEP, WATER } from './terrain'
import { TILES } from './tiles'

/** For every cell, the neighbouring cells a villager can step to. */
export function walkGraph(size: number, levels: Int16Array, cells: Int16Array): number[][] {
  return Array.from(cells, (t, c) => {
    // A chorten fills its cell, so lanes stop in front of it.
    if (levels[c] === WATER || TILES[t].kind === 'chorten') return []
    return DIRS.flatMap(([dx, dz], dir) => {
      const socket = TILES[t].edges[dir]
      const next = c + dx + dz * size
      return (socket === 'path' || socket === 'up') && TILES[cells[next]].kind !== 'chorten' ? [next] : []
    })
  })
}

/** Height above the cell's own floor at an offset (-1..1) from its centre. */
export function floorRise(tile: number, x: number, z: number): number {
  const up = TILES[tile].edges.indexOf('up')
  if (up < 0) return 0
  return Math.min(1, Math.max(0, x * DIRS[up][0] + z * DIRS[up][1])) * STEP
}
