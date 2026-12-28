export type Rng = () => number

/** Small seeded generator (mulberry32). Same seed, same sequence. */
export function makeRng(seed: number): Rng {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

export function hash(...n: number[]): number {
  let h = 2166136261
  for (const v of n) {
    h = Math.imul(h ^ (v | 0), 16777619)
    h ^= h >>> 13
  }
  h = Math.imul(h ^ (h >>> 16), 0x5bd1e995)
  return (h ^ (h >>> 15)) >>> 0
}

const fade = (t: number) => t * t * t * (t * (t * 6 - 15) + 10)

function grad(ix: number, iy: number, dx: number, dy: number, seed: number) {
  const a = (hash(ix, iy, seed) / 4294967296) * Math.PI * 2
  return Math.cos(a) * dx + Math.sin(a) * dy
}

/** Gradient noise, roughly -1..1. */
export function noise2(x: number, y: number, seed = 0): number {
  const ix = Math.floor(x), iy = Math.floor(y)
  const fx = x - ix, fy = y - iy
  const u = fade(fx), v = fade(fy)
  const a = grad(ix, iy, fx, fy, seed), b = grad(ix + 1, iy, fx - 1, fy, seed)
  const c = grad(ix, iy + 1, fx, fy - 1, seed), d = grad(ix + 1, iy + 1, fx - 1, fy - 1, seed)
  return (a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v) * 1.5
}
