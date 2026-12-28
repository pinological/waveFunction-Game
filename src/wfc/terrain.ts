import { hash, noise2 } from './random'

/** World size of one grid cell, and height of one terrace step. */
export const CELL = 2
export const STEP = 1.3
/** Marks a cell with no land in it. */
export const WATER = -99
/** World height of the walking surface at a level. Level 1 is the quay; the lake is at 0. */
export const levelY = (level: number) => level * STEP - 0.5

const smooth = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)))
  return t * t * (3 - 2 * t)
}

/** Peaks placed by bearing (0 = straight behind the village), distance, height and width. */
const PEAKS = [
  [-0.62, 300, 122, 78], [-0.24, 390, 178, 98], [0.13, 330, 128, 62],
  [0.42, 410, 188, 104], [0.86, 310, 128, 84], [-1.1, 340, 142, 90],
  [1.35, 330, 126, 90], [-1.75, 330, 110, 100], [2.1, 350, 116, 110],
  [-2.5, 380, 100, 120], [2.9, 390, 105, 120],
].map(([a, d, h, w]) => ({ x: Math.sin(a) * d, z: -Math.cos(a) * d, h, w }))

function ridged(x: number, z: number): number {
  let sum = 0, amp = 0.55, f = 1, prev = 1
  for (let i = 0; i < 5; i++) {
    const n = 1 - Math.abs(noise2(x * f + i * 17.3, z * f - i * 9.1, 91 + i))
    const r = n * n * prev
    sum += r * amp
    prev = r
    amp *= 0.47
    f *= 2.07
  }
  return sum
}

/** Lake bed, shores and mountains. */
export function groundHeight(x: number, z: number): number {
  const r = Math.hypot(x, z)
  const wx = x + noise2(x / 60, z / 60, 7) * 9, wz = z + noise2(x / 60, z / 60, 8) * 9
  const rg = ridged(wx / 88, wz / 88)
  let peak = 0
  PEAKS.forEach((p, i) => {
    const dx = wx - p.x, dz = wz - p.z, dist = Math.hypot(dx, dz), d = dist / p.w
    if (d > 3) return
    // Sharp ridges run down from each summit, with faces cut between them.
    const cx = dx / (dist + 1e-3), cz = dz / (dist + 1e-3)
    const ridge = 1 - Math.abs(noise2(cx * 1.9 + i * 9.7, cz * 1.9 + d * 0.5, 41)) * 1.5
    const spur = 1 - Math.abs(noise2(cx * 5 + i * 4.1, cz * 5 + d * 1.3, 43)) * 1.4
    const away = smooth(0, 0.7, d)
    const h = p.h * Math.exp(-d * 1.3) * (0.86 + away * (0.42 * ridge + 0.16 * spur - 0.34) + (rg - 0.5) * 0.4 * away)
    peak = Math.max(peak, h)
  })
  const shore = smooth(78, 170, r)
  return -9 + shore * (17 + 18 * rg) + peak * 0.72 * smooth(70, 190, r)
}

export const cellCentre = (i: number, size: number) => (i - (size - 1) / 2) * CELL

export interface Land {
  /** Cells along one side of the whole grid, including the empty margin for drawing. */
  size: number
  /** Cells along one side of the part the generated town fills. */
  span: number
  levels: Int16Array
  /** Square block of cells at the summit kept for one big building, corner first. */
  landmark: number[]
  /** Reserved bridges between two cells in one row or column. Both ends stay open decks. */
  spans: { a: number; b: number }[]
}

/** Empty cells around a generated town. */
export const MARGIN = 5

/** How many storeys the town is stacked at every cell: one big mound and a small islet. */
function shapeLand(size: number, seed: number): Land {
  const levels = new Int16Array(size * size)
  const half = size / 2
  const side = noise2(seed * 0.37 + 0.5, 0.5, 3) > 0 ? 1 : -1
  const main = { x: -side * half * 0.16, z: -half * 0.06, r: half * 0.74, top: size * 0.6 - 3 }
  const islet = { x: side * half * 0.74, z: half * 0.52, r: 2.6, top: 4.2 }
  for (let z = 0; z < size; z++)
    for (let x = 0; x < size; x++) {
      // Some 2x2 blocks are levelled, leaving room for courtyards and L-shaped houses.
      const level2 = hash(seed, x >> 1, z >> 1, 8) % 100 < 45
      const px = (level2 ? (x >> 1) * 2 + 0.5 : x) - (size - 1) / 2, pz = (level2 ? (z >> 1) * 2 + 0.5 : z) - (size - 1) / 2
      const wobble = noise2(px / 4 + 50, pz / 4 + 50, seed)
      let level = WATER
      for (const land of [main, islet]) {
        const d = Math.hypot(px - land.x, pz - land.z) / land.r + wobble * 0.16
        if (d >= 1) continue
        const rise = Math.pow(1 - Math.max(0, d), 1.3) * land.top
        level = Math.max(level, 1 + Math.max(0, Math.round(rise + noise2(px / 2.6, pz / 2.6, seed + 9) * 1.1)))
      }
      levels[z * size + x] = level
    }
  const block = size >= 20 ? 3 : 2
  const cx = Math.round(main.x + (size - block) / 2), cz = Math.round(main.z + (size - block) / 2)
  const landmark = Array.from({ length: block * block }, (_, i) => (cz + Math.floor(i / block)) * size + cx + (i % block))
  const flat = Math.max(...landmark.map((c) => levels[c])) - 1
  for (const c of landmark) levels[c] = Math.max(1, flat)

  const spans: Land['spans'] = []
  const at = (x: number, z: number) => (x < 0 || z < 0 || x >= size || z >= size ? WATER : levels[z * size + x])
  /** Reserve a bridge along a row between two columns, both ends at one level. */
  const span = (z: number, x0: number, x1: number, level: number) => {
    levels[z * size + x0] = levels[z * size + x1] = level
    spans.push({ a: z * size + x0, b: z * size + x1 })
  }

  // A narrow canyon cuts the mound from front to back, crossed by hanging bridges.
  const wide = size >= 20 ? 2 : 1
  const cut = side > 0 ? cx + block + 1 : cx - 1 - wide
  for (let z = 0; z < size; z++) for (let i = 0; i < wide; i++) if (at(cut + i, z) !== WATER) levels[z * size + cut + i] = 1
  let lastRow = -1
  for (let z = size - 1; z >= 0; z--) {
    const l = at(cut - 1, z), r = at(cut + wide, z), level = Math.min(l, r)
    if (level < 3 || (lastRow >= 0 && lastRow - z < 3) || landmark.includes(z * size + cut - 1) || landmark.includes(z * size + cut + wide)) continue
    span(z, cut - 1, cut + wide, level)
    lastRow = z
  }

  // One long bridge over the water to the islet, on the row with the shortest crossing.
  let best: [number, number, number] | null = null
  for (let z = 1; z < size - 1; z++)
    for (let x = 0; x < size; x++) {
      if (at(x, z) === WATER || at(x + 1, z) !== WATER) continue
      let to = x + 1
      while (to < size && at(to, z) === WATER) to++
      if (to < size && to - x <= 7 && (!best || to - x < best[2] - best[1])) best = [z, x, to]
    }
  if (best && !spans.some(({ a }) => Math.floor(a / size) === best[0])) span(best[0], best[1], best[2], Math.max(2, Math.min(at(best[1], best[0]), at(best[2], best[0]))))
  return { size, span: size, levels, landmark, spans }
}

/** A generated island town, centred in a larger grid that leaves room to draw. */
export function makeLand(span: number, seed: number): Land {
  const inner = shapeLand(span, seed), size = span + MARGIN * 2
  const move = (c: number) => (Math.floor(c / span) + MARGIN) * size + (c % span) + MARGIN
  const levels = new Int16Array(size * size).fill(WATER)
  inner.levels.forEach((l, c) => { levels[move(c)] = l })
  return { size, span, levels, landmark: inner.landmark.map(move), spans: inner.spans.map(({ a, b }) => ({ a: move(a), b: move(b) })) }
}
