import { hillProgram, rewrite, type Grid } from './markov'
import { hash, makeRng } from './random'
import { DIRS, solve } from './solver'
import { makeLand, WATER, type Land } from './terrain'

/** A solved town: enough to draw it, play in it or edit it. */
export interface Town {
  seed: number
  land: Land
  cells: Int16Array
  order: Int32Array
  /** After an edit, the cells that changed, in the order they should appear. */
  fresh: number[] | null
}

export interface Stroke { cells: number[]; mode: 'draw' | 'erase'; height: number }

export function makeTown(size: number, seed: number): Town {
  const land = makeLand(size, seed)
  const { cells, order } = solve(land, seed)
  return { seed, land, cells, order, fresh: null }
}

/** Cells in a straight line from a to b, ends included. */
export function lineCells(size: number, a: number, b: number): number[] {
  const step = Math.abs(b - a) < size ? Math.sign(b - a) : Math.sign(b - a) * size
  return Array.from({ length: Math.abs((b - a) / step) + 1 }, (_, i) => a + step * i)
}

/** Label each separate piece of land. */
export function islands(size: number, levels: Int16Array): Int16Array {
  const label = new Int16Array(levels.length).fill(-1)
  let next = 0
  for (let c = 0; c < levels.length; c++) {
    if (levels[c] === WATER || label[c] >= 0) continue
    const queue = [c]
    label[c] = next
    while (queue.length) {
      const at = queue.pop()!
      for (const [dx, dz] of DIRS) {
        const x = (at % size) + dx, z = Math.floor(at / size) + dz, n = z * size + x
        if (x < 0 || z < 0 || x >= size || z >= size || levels[n] === WATER || label[n] >= 0) continue
        label[n] = next
        queue.push(n)
      }
    }
    next++
  }
  return label
}

/** Hang a bridge from newly painted islands to the nearest land they face. */
function linkIslands(land: Land, painted: Set<number>) {
  const { size, levels, spans, landmark } = land
  const label = islands(size, levels), count = Math.max(-1, ...label) + 1
  for (let id = 0; id < count; id++) {
    const own = [...label.keys()].filter((c) => label[c] === id)
    if (!own.some((c) => painted.has(c)) || spans.some((s) => (label[s.a] === id) !== (label[s.b] === id))) continue
    let best: { a: number; b: number; gap: number } | null = null
    for (const c of own) {
      if (!painted.has(c)) continue
      for (const [dx, dz] of DIRS)
        for (let n = 1; n <= 7; n++) {
          const x = (c % size) + dx * n, z = Math.floor(c / size) + dz * n, to = z * size + x
          if (x < 0 || z < 0 || x >= size || z >= size) break
          if (levels[to] === WATER) continue
          const busy = landmark.includes(to) || spans.some((s) => [s.a, s.b].includes(to))
          if (n > 1 && label[to] !== id && !busy && (!best || n < best.gap)) best = { a: Math.min(c, to), b: Math.max(c, to), gap: n }
          break
        }
    }
    if (!best) continue
    const mine = painted.has(best.a) && label[best.a] === id ? best.a : best.b
    levels[mine] = levels[mine === best.a ? best.b : best.a]
    spans.push({ a: best.a, b: best.b })
  }
}

/** Apply a brush stroke, changing as little of the town as possible. */
export function editTown(town: Town, stroke: Stroke): Town {
  const { size } = town.land, before = town.land.levels, levels = before.slice()
  const salt = hash(town.seed, stroke.cells.length, stroke.cells[0] ?? 0, stroke.height, levels.reduce((a, b) => (a * 31 + b) | 0, 7))
  const rim = (c: number) => c % size === 0 || c % size === size - 1 || c < size || c >= size * (size - 1)
  let grown: number[] = []

  if (stroke.mode === 'erase') for (const c of stroke.cells) levels[c] = WATER
  else {
    const patch = stroke.cells.filter((c) => !rim(c) && !town.land.landmark.includes(c) && levels[c] < stroke.height)
    const grid: Grid = { w: size, h: size, cells: new Array(size * size).fill('.'), written: [] }
    for (const c of patch) grid.cells[c] = 'P'
    rewrite(grid, hillProgram(stroke.height, patch.length), makeRng(salt))
    // Drawing over buildings only ever makes them taller.
    for (const c of patch) levels[c] = Math.max(levels[c], Number(grid.cells[c]))
    grown = grid.written
  }

  const touched = new Set([...levels.keys()].filter((c) => levels[c] !== before[c]))
  if (!touched.size) return town
  const land: Land = {
    size, span: town.land.span, levels,
    landmark: town.land.landmark.some((c) => touched.has(c)) ? [] : town.land.landmark,
    spans: town.land.spans.filter((s) => !lineCells(size, s.a, s.b).some((c) => touched.has(c))),
  }
  if (stroke.mode === 'draw') linkIslands(land, touched)
  for (let c = 0; c < levels.length; c++) if (levels[c] !== before[c]) touched.add(c)
  for (const { a, b } of land.spans) if (touched.has(a) || touched.has(b)) touched.add(a).add(b)
  if (!land.landmark.length) town.land.landmark.forEach((c) => touched.add(c))

  // Re-solve the changed cells and a thin border, widening only if they can't be made to fit.
  let free = new Set(touched)
  let solved: ReturnType<typeof solve> | null = null
  for (let margin = 1; margin <= 5 && !solved; margin++) {
    const wider = new Set(free)
    for (const c of free) for (const [dx, dz] of DIRS) {
      const x = (c % size) + dx, z = Math.floor(c / size) + dz
      if (x >= 0 && z >= 0 && x < size && z < size) wider.add(z * size + x)
    }
    free = wider
    solved = solve(land, hash(salt, margin), { pinned: Int16Array.from(town.cells, (t, c) => (free.has(c) ? -1 : t)), tries: 30 })
  }
  solved ??= solve(land, salt, { tries: 200 })
  if (!solved) return town

  const { cells, order } = solved
  const changed = [...cells.keys()].filter((c) => levels[c] !== WATER && (cells[c] !== town.cells[c] || levels[c] !== before[c]))
  const place = new Map(grown.map((c, i) => [c, i]))
  changed.sort((a, b) => (place.get(a) ?? 1e6 + a) - (place.get(b) ?? 1e6 + b))
  return { seed: town.seed, land, cells, order, fresh: changed }
}
