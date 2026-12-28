import { DIRS } from './solver'
import { CELL, levelY } from './terrain'
import { isLanding } from './tiles'

export interface Bridge {
  from: number
  to: number
  /** Direction index from `from` to `to`. */
  dir: number
  /** Number of cells between the centres of the two ends. */
  cells: number
  y0: number
  y1: number
  sag: number
}

const LONGEST = 7

/** Hanging bridges between open decks, wherever the gap between them is clear. */
export function findBridges(size: number, levels: Int16Array, cells: Int16Array, clear: number[]): Bridge[] {
  const found: Bridge[] = []
  const landing = (c: number, dir: number) => isLanding(cells[c], dir)
  for (let c = 0; c < cells.length; c++)
    for (const dir of [1, 2]) {
      if (!landing(c, dir)) continue
      const [dx, dz] = DIRS[dir]
      for (let n = 1; n <= LONGEST; n++) {
        const x = (c % size) + dx * n, z = Math.floor(c / size) + dz * n
        if (x >= size || z >= size) break
        const to = z * size + x, rise = Math.abs(levels[to] - levels[c])
        if (n > 1 && landing(to, (dir + 2) % 4) && (rise === 0 || (rise === 1 && n > 3))) {
          const between = Array.from({ length: n - 1 }, (_, i) => c + (dx + dz * size) * (i + 1))
          // The deck hangs a little, so the gap has to be clear below the lower end.
          if (between.every((b) => clear[b] <= Math.min(levels[to], levels[c]) - 1))
            found.push({ from: c, to, dir, cells: n, y0: levelY(levels[c]), y1: levelY(levels[to]), sag: 0.09 * (n - 1) })
          break
        }
        if (clear[to] > levels[c]) break
      }
    }
  // Longest first; no two bridges share a landing or cross.
  const used = new Set<number>()
  return found.sort((a, b) => b.cells - a.cells).filter((b) => {
    const [dx, dz] = DIRS[b.dir]
    const line = Array.from({ length: b.cells + 1 }, (_, i) => b.from + (dx + dz * size) * i)
    if (line.some((c) => used.has(c))) return false
    line.forEach((c) => used.add(c))
    return true
  })
}

/** Height of the walkway at a distance from the centre of the `from` cell. */
export function bridgeHeight(b: Bridge, along: number): number {
  const t = Math.min(1, Math.max(0, (along - CELL / 2) / ((b.cells - 1) * CELL)))
  return b.y0 + (b.y1 - b.y0) * t - b.sag * 4 * t * (1 - t)
}
