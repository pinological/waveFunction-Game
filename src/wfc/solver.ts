import { hash, makeRng } from './random'
import { WATER, type Land } from './terrain'
import { EDGE_OF_MAP, fits, isLanding, isLow, SOCKETS, TILES } from './tiles'

export const DIRS = [[0, -1], [1, 0], [0, 1], [-1, 0]] as const

export interface Solution {
  size: number
  /** Index into TILES for each cell. */
  cells: Int16Array
  /** Position of each cell in the collapse sequence. */
  order: Int32Array
  attempts: number
}

const T = TILES.length
const clampDiff = (d: number) => Math.max(-2, Math.min(2, d))
const socketBit = TILES.map((t) => t.edges.map((e) => 1 << SOCKETS.indexOf(e)))

/** partners[diff + 2][socket] = bitmask of the sockets allowed on the other side. */
const partners = [-2, -1, 0, 1, 2].map((diff) =>
  SOCKETS.map((a) => SOCKETS.reduce((m, b, i) => (fits(a, b, diff) ? m | (1 << i) : m), 0)),
)
const edgeMask = EDGE_OF_MAP.reduce((m, s) => m | (1 << SOCKETS.indexOf(s)), 0)

function attempt({ size, levels, landmark, spans }: Land, seed: number, pinned?: Int16Array): Omit<Solution, 'attempts'> | null {
  const rng = makeRng(seed)
  const n = size * size
  const possible = new Uint8Array(n * T).fill(1)
  const count = new Int16Array(n).fill(T)
  const entropy = new Float64Array(n)
  const order = new Int32Array(n).fill(-1)
  const weight = new Float64Array(n * T)
  const jitter = Float64Array.from({ length: n }, () => rng() * 1e-3)

  const neighbour = (c: number, dir: number) => {
    const x = (c % size) + DIRS[dir][0], z = Math.floor(c / size) + DIRS[dir][1]
    return x < 0 || z < 0 || x >= size || z >= size ? -1 : z * size + x
  }

  for (let c = 0; c < n; c++)
    for (let t = 0; t < T; t++) {
      const { kind, rot } = TILES[t]
      let w = TILES[t].weight
      // Houses back onto the storeys above and look out over the lake.
      if (kind === 'house' || kind === 'tower' || kind === 'longL' || kind === 'longR' || kind === 'ell') {
        const back = neighbour(c, rot)
        if (back >= 0 && levels[back] > levels[c]) w *= 2.5
        if (rot === 2) w *= 0.3
      }
      weight[c * T + t] = w
      if ((kind === 'water') !== (levels[c] === WATER) || (kind === 'landmark') !== landmark.includes(c)) {
        possible[c * T + t] = 0
        count[c]--
      }
    }

  const refresh = (c: number) => {
    let sum = 0, log = 0
    for (let t = 0; t < T; t++)
      if (possible[c * T + t]) {
        const w = weight[c * T + t]
        sum += w
        log += w * Math.log(w)
      }
    entropy[c] = Math.log(sum) - log / sum + jitter[c]
  }

  const queued = new Uint8Array(n)
  const queue: number[] = []
  const push = (c: number) => { if (!queued[c]) { queued[c] = 1; queue.push(c) } }

  /** Drop every tile on `c` whose socket facing `dir` is not in `mask`. */
  const restrict = (c: number, dir: number, mask: number): boolean => {
    let changed = false
    for (let t = 0; t < T; t++)
      if (possible[c * T + t] && !(socketBit[t][dir] & mask)) {
        possible[c * T + t] = 0
        count[c]--
        changed = true
      }
    if (count[c] === 0) return false
    if (changed) { refresh(c); push(c) }
    return true
  }

  const propagate = (): boolean => {
    while (queue.length) {
      const c = queue.pop()!
      queued[c] = 0
      for (let dir = 0; dir < 4; dir++) {
        const nb = neighbour(c, dir)
        if (nb < 0) continue
        let present = 0
        for (let t = 0; t < T; t++) if (possible[c * T + t]) present |= socketBit[t][dir]
        const table = partners[clampDiff(levels[nb] - levels[c]) + 2]
        let mask = 0
        for (let i = 0; i < SOCKETS.length; i++) if (present & (1 << i)) mask |= table[i]
        if (!restrict(nb, (dir + 2) % 4, mask)) return false
      }
    }
    return true
  }

  const only = (c: number, allowed: (t: number) => boolean) => {
    for (let t = 0; t < T; t++) if (possible[c * T + t] && !allowed(t)) { possible[c * T + t] = 0; count[c]-- }
  }
  if (pinned) for (let c = 0; c < n; c++) if (pinned[c] >= 0) only(c, (t) => t === pinned[c])
  for (const { a, b } of spans) {
    const along = b - a < size ? 1 : size, dir = along === 1 ? 1 : 2
    only(a, (t) => isLanding(t, dir))
    only(b, (t) => isLanding(t, (dir + 2) % 4))
    for (let c = a + along; c < b; c += along) if (levels[c] !== WATER) only(c, isLow)
  }
  if (count.some((k) => k === 0)) return null

  // The shape of the land rules tiles out before anything is chosen.
  for (let c = 0; c < n; c++) {
    refresh(c)
    push(c)
    for (let dir = 0; dir < 4; dir++)
      if (neighbour(c, dir) < 0 && !restrict(c, dir, edgeMask)) return null
  }
  if (!propagate()) return null

  for (let step = 0; step < n; step++) {
    let best = -1
    for (let c = 0; c < n; c++)
      if (order[c] < 0 && (best < 0 || entropy[c] < entropy[best])) best = c
    let sum = 0
    for (let t = 0; t < T; t++) if (possible[best * T + t]) sum += weight[best * T + t]
    let pick = rng() * sum, chosen = -1
    for (let t = 0; t < T; t++)
      if (possible[best * T + t]) {
        chosen = t
        pick -= weight[best * T + t]
        if (pick <= 0) break
      }
    for (let t = 0; t < T; t++) possible[best * T + t] = t === chosen ? 1 : 0
    count[best] = 1
    order[best] = step
    push(best)
    if (!propagate()) return null
  }

  const cells = new Int16Array(n)
  for (let c = 0; c < n; c++) for (let t = 0; t < T; t++) if (possible[c * T + t]) cells[c] = t
  return { size, cells, order }
}

/** Reject the rare layout that is legal but leaves villagers almost nowhere to walk. */
function lively(levels: Int16Array, cells: Int16Array): boolean {
  const land = levels.filter((l) => l !== WATER).length
  const lanes = cells.filter((t) => TILES[t].kind !== 'chorten' && TILES[t].edges.includes('path')).length
  return lanes >= Math.max(10, land * 0.12)
}

interface Options {
  /** Tiles that must stay as they are; -1 where the solver may choose. */
  pinned?: Int16Array
  tries?: number
}

/** Solve a fresh town. Throws if no layout is found, which the tests show doesn't happen. */
export function solve(land: Land, seed: number): Solution
/** Solve an edited town. Returns null if nothing fits. */
export function solve(land: Land, seed: number, options: Options): Solution | null
export function solve(land: Land, seed: number, options?: Options): Solution | null {
  const tries = options?.tries ?? 200
  for (let i = 0; i < tries; i++) {
    const result = attempt(land, hash(seed, i), options?.pinned)
    if (result && (options || lively(land.levels, result.cells))) return { ...result, attempts: i + 1 }
  }
  if (options) return null
  throw new Error(`No village found for seed ${seed} after ${tries} attempts`)
}
