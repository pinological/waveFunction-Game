import { hash, makeRng } from './random'
import { DIRS } from './solver'
import { WATER } from './terrain'
import { TILES, type Kind } from './tiles'

/** Kinds with walls standing on their cell. */
export const HOUSES: Kind[] = ['house', 'tower', 'longL', 'longR', 'ell', 'arch']

export interface Massing {
  /** Cell whose style a cell shares: the wings of a joined house follow its main part. */
  styleOf(c: number): number
  storeys(c: number): number
  /** Level at which each cell's full-width walls stop. */
  tops: number[]
  /** Level that is clear of everything on the cell, roofs and poles included. */
  clear: number[]
}

export function massing(size: number, seed: number, levels: Int16Array, cells: Int16Array): Massing {
  const kind = (c: number) => TILES[cells[c]].kind
  const styleOf = (c: number) => {
    if (kind(c) !== 'longR') return c
    const [dx, dz] = DIRS[(3 + TILES[cells[c]].rot) % 4]
    return c + dx + dz * size
  }
  const storeys = (c: number) => {
    const k = kind(c), r = makeRng(hash(seed, styleOf(c), 21))()
    if (k === 'tower') return 2 + Math.floor(r * 2.4)
    if (k === 'arch') return 2
    return HOUSES.includes(k) ? (r < 0.5 ? 1 : r < 0.86 ? 2 : 3) : 0
  }
  const tops = Array.from(cells, (_, c) => (levels[c] === WATER ? 0 : levels[c] + (kind(c) === 'tower' ? 0 : storeys(c))))
  const extra: Partial<Record<Kind, number>> = { cap: 1, house: 1, longL: 1, longR: 1, ell: 1, arch: 1, flagpole: 3, chorten: 2, landmark: 12 }
  const clear = tops.map((t, c) => (levels[c] === WATER ? 0 : kind(c) === 'tower' ? t + storeys(c) + 2 : t + (extra[kind(c)] ?? 1)))
  return { styleOf, storeys, tops, clear }
}
