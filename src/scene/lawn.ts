import { makeRng } from '../wfc/random'

/** Most blades one town may have. */
const LIMIT = 110000, TILE = 12
export interface Lawn { x: number; y: number; z: number; r: number; count: number; root: Float32Array; look: Float32Array }

/**
 * Work out every blade of grass, in tiles that can be skipped when out of view.
 * Each tile's blades are spread evenly from first to last, so drawing fewer just thins it.
 */
export function plant(spots: { x: number; y: number; z: number }[], seed: number): Lawn[] {
  const tiles = new Map<string, typeof spots>()
  for (const s of spots) {
    const key = `${Math.floor(s.x / TILE)},${Math.floor(s.z / TILE)}`, list = tiles.get(key)
    if (list) list.push(s)
    else tiles.set(key, [s])
  }
  const rng = makeRng(seed + 3), per = Math.min(90, Math.floor(LIMIT / Math.max(1, spots.length)))
  return [...tiles.values()].map((list) => {
    const n = per * list.length, root = new Float32Array(n * 4), look = new Float32Array(n * 4)
    const mean = (k: 'x' | 'y' | 'z') => list.reduce((s, p) => s + p[k], 0) / list.length
    const x = mean('x'), y = mean('y'), z = mean('z')
    const kinds = list.map(() => ({ lush: 0.7 + rng() * 0.6, dry: rng(), bloom: rng() < 0.3 ? 1 + Math.floor(rng() * 3) : 0 }))
    let k = 0
    for (let i = 0; i < per; i++) list.forEach((s, j) => {
      const { lush, dry, bloom } = kinds[j], flower = bloom && rng() < 0.07 ? bloom : 0
      root[k] = s.x + (rng() - 0.5) * 0.56; root[k + 1] = s.y - 0.04; root[k + 2] = s.z + (rng() - 0.5) * 0.56; root[k + 3] = rng() * Math.PI
      look[k] = (0.11 + rng() * 0.15) * lush + (flower ? 0.1 : 0); look[k + 1] = rng(); look[k + 2] = dry * 0.7 + rng() * 0.3; look[k + 3] = flower
      k += 4
    })
    return { x, y, z, r: Math.max(...list.map((s) => Math.hypot(s.x - x, s.y - y, s.z - z))) + 0.8, count: n, root, look }
  })
}
