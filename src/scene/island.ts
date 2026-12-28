import * as THREE from 'three'
import type { Box } from '../game/physics'
import { noise2 } from '../wfc/random'
import { CELL, WATER } from '../wfc/terrain'

const FINE = 0.5
/** Height of the grass around the foot of the town. */
const TURF = 0.5

export interface Island {
  geometry: { position: Float32Array; color: Float32Array; index: Uint32Array }
  solids: Box[]
  /** Spots on the grassy rim, clear of the buildings, for plants and boulders. */
  rim: { x: number; y: number; z: number }[]
  /** Everywhere grass can grow, right up to walls and edges. */
  turf: { x: number; y: number; z: number }[]
}

/**
 * One solid mass of rock per piece of land: a grassy top a little wider than the town, and
 * an underside that deepens towards the middle in broken ledges.
 */
export function buildIsland(size: number, levels: Int16Array, seed: number): Island {
  const n = Math.round((size * CELL + 4) / FINE) + 1, start = -((n - 1) * FINE) / 2
  const world = (i: number) => start + i * FINE
  const isLand = (x: number, z: number) => x >= 0 && z >= 0 && x < size && z < size && levels[z * size + x] !== WATER

  // Distance from each point to the nearest built cell (0 when inside one)
  const away = new Float32Array(n * n), edge = new Float32Array(n * n)
  for (let k = 0; k < n * n; k++) {
    const x = world(k % n), z = world(Math.floor(k / n))
    const cx = Math.floor(x / CELL + size / 2), cz = Math.floor(z / CELL + size / 2)
    let best = 9
    for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
      if (!isLand(cx + dx, cz + dz)) continue
      const x0 = (cx + dx - size / 2) * CELL, z0 = (cz + dz - size / 2) * CELL
      best = Math.min(best, Math.hypot(Math.max(x0 - x, 0, x - x0 - CELL), Math.max(z0 - z, 0, z - z0 - CELL)))
    }
    away[k] = best
    edge[k] = 1.05 + noise2(x / 3.1, z / 3.1, seed + 70) * 0.55 + noise2(x / 1.1, z / 1.1, seed + 71) * 0.18 - best
  }

  // Distance inwards from the rim (two-pass chamfer transform)
  const deep = Float32Array.from(edge, (e) => (e > 0 ? 1e3 : 0))
  const relax = (k: number, x: number, z: number, cost: number) => { if (x >= 0 && z >= 0 && x < n && z < n) deep[k] = Math.min(deep[k], deep[z * n + x] + cost) }
  const D = FINE * Math.SQRT2
  for (let z = 0; z < n; z++) for (let x = 0; x < n; x++) { const k = z * n + x; relax(k, x - 1, z, FINE); relax(k, x, z - 1, FINE); relax(k, x - 1, z - 1, D); relax(k, x + 1, z - 1, D) }
  for (let z = n - 1; z >= 0; z--) for (let x = n - 1; x >= 0; x--) { const k = z * n + x; relax(k, x + 1, z, FINE); relax(k, x, z + 1, FINE); relax(k, x + 1, z + 1, D); relax(k, x - 1, z + 1, D) }

  const position: number[] = [], color: number[] = [], index: number[] = []
  const top = new Int32Array(n * n).fill(-1), under = new Int32Array(n * n).fill(-1)
  const grass = new THREE.Color('#7f9a4c'), dry = new THREE.Color('#a9a45c'), soil = new THREE.Color('#7d5a45')
  const rocks = ['#c79f86', '#b0866f', '#d6b195', '#a37a68'].map((c) => new THREE.Color(c)), mix = new THREE.Color()
  const push = (x: number, y: number, z: number, c: THREE.Color) => { position.push(x, y, z); color.push(c.r, c.g, c.b); return position.length / 3 - 1 }
  const vertex = (k: number) => {
    if (top[k] >= 0) return
    const i = k % n, j = Math.floor(k / n)
    let x = world(i), z = world(j)
    if (edge[k] < 0) {
      // Pull points just outside back onto the outline, so the rim is a smooth curve.
      const gx = ((edge[j * n + Math.min(n - 1, i + 1)] - edge[j * n + Math.max(0, i - 1)]) / (2 * FINE))
      const gz = ((edge[Math.min(n - 1, j + 1) * n + i] - edge[Math.max(0, j - 1) * n + i]) / (2 * FINE))
      const g = Math.max(0.35, gx * gx + gz * gz), pull = Math.min(FINE, -edge[k] / g)
      x += gx * pull
      z += gz * pull
    }
    const t = Math.max(0, edge[k] > 0 ? deep[k] : 0)
    const lip = Math.min(1, t / 0.7)
    top[k] = push(x, TURF - 0.3 * (1 - lip) ** 2 + (away[k] > 0 ? noise2(x / 1.7, z / 1.7, seed + 72) * 0.05 : 0), z, mix.copy(grass).lerp(dry, 0.5 + 0.5 * noise2(x / 2.3, z / 2.3, seed + 73)))
    // Broad belly, with buttresses running down it, cut into rough ledges
    const buttress = 1 - Math.abs(noise2(x / 4.6, z / 4.6, seed + 74)) * 1.5
    const lump = noise2(x / 2.1, z / 2.1, seed + 75)
    let d = 0.55 + 8.6 * (1 - Math.exp(-t / 4.2)) * (0.72 + 0.4 * buttress) + lump * Math.min(1.1, t * 0.35)
    const ledge = 1.25, step = Math.floor(d / ledge), part = d / ledge - step
    if (t > 0.6) d = d * 0.45 + 0.55 * (step + Math.min(1, part * part * 1.7)) * ledge
    const y = TURF - 0.32 - (t > 0 ? d : 0.12)
    const band = Math.abs(Math.floor(y / 0.8 + noise2(x / 6, z / 6, seed + 76) * 1.4)) % rocks.length
    under[k] = push(x, y, z, t > 0.6 ? mix.copy(rocks[band]) : mix.copy(soil))
  }
  const solids: Box[] = [], rim: Island['rim'] = [], turf: Island['turf'] = []
  for (let j = 0; j < n - 1; j++) for (let i = 0; i < n - 1; i++) {
    const a = j * n + i, quad = [a, a + 1, a + n, a + n + 1]
    if (!quad.some((k) => edge[k] > 0)) continue
    quad.forEach(vertex)
    index.push(top[a], top[a + n], top[a + 1], top[a + 1], top[a + n], top[a + n + 1])
    index.push(under[a], under[a + 1], under[a + n], under[a + 1], under[a + n + 1], under[a + n])
    // Close the side where the outline passes between points
    const pairs: [number, number][] = [[a, a + 1], [a + 1, a + n + 1], [a + n + 1, a + n], [a + n, a]]
    for (const [p, q] of pairs) if (edge[p] <= 0 && edge[q] <= 0) index.push(top[p], top[q], under[p], top[q], under[q], under[p])
    if (quad.every((k) => edge[k] > -0.1) && quad.reduce((s, k) => s + away[k], 0) > 0.7)
      turf.push({ x: world(i) + FINE / 2, y: quad.reduce((s, k) => s + position[top[k] * 3 + 1], 0) / 4, z: world(j) + FINE / 2 })
    if (quad.every((k) => edge[k] > 0) && quad.some((k) => away[k] > 0)) {
      const x = world(i), z = world(j)
      solids.push({ x0: x, x1: x + FINE, y0: -1, y1: TURF, z0: z, z1: z + FINE })
      if (quad.every((k) => away[k] > 0.3 && edge[k] > 0.2)) rim.push({ x: x + FINE / 2, y: TURF, z: z + FINE / 2 })
    }
  }
  return { geometry: { position: new Float32Array(position), color: new Float32Array(color), index: new Uint32Array(index) }, solids, rim, turf }
}
