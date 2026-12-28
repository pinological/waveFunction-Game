import type { Batch } from '../scene/buildVillage'

/** A town's parts regrouped by the 2x2 patch they stand on, so each patch can build itself on cue. */
export interface LivePart extends Omit<Batch, 'starts'> {
  /** Seconds after its patch is triggered that each piece appears. */
  delay: Float32Array
  /** First piece and number of pieces for each patch. */
  first: Int32Array
  count: Int32Array
}
export interface Live { /** Patch centres. */ x: Float32Array; z: Float32Array; keys: string[]; parts: LivePart[] }

export const PATCH = 2
export const patchKey = (x: number, z: number) => `${Math.floor(x / PATCH)},${Math.floor(z / PATCH)}`

export function regroup(batches: Batch[]): Live {
  const index = new Map<string, number>(), base: number[] = [], xs: number[] = [], zs: number[] = []
  const patches = batches.map(({ pivots, starts }) => Int32Array.from(starts, (start, i) => {
    const x = pivots[i * 3], z = pivots[i * 3 + 2], key = patchKey(x, z)
    let at = index.get(key)
    if (at === undefined) {
      index.set(key, (at = index.size))
      base.push(Infinity)
      xs.push((Math.floor(x / PATCH) + 0.5) * PATCH)
      zs.push((Math.floor(z / PATCH) + 0.5) * PATCH)
    }
    base[at] = Math.min(base[at], start)
    return at
  }))
  const parts = batches.map((b, k): LivePart => {
    const patch = patches[k], n = patch.length
    const order = Array.from({ length: n }, (_, i) => i).sort((p, q) => patch[p] - patch[q] || b.starts[p] - b.starts[q])
    const out: LivePart = {
      geometry: b.geometry, material: b.material, fine: b.fine, matrices: new Float32Array(n * 16), pivots: new Float32Array(n * 3), colors: new Float32Array(n * 3),
      delay: new Float32Array(n), first: new Int32Array(index.size), count: new Int32Array(index.size),
    }
    order.forEach((from, to) => {
      out.matrices.set(b.matrices.subarray(from * 16, from * 16 + 16), to * 16)
      out.pivots.set(b.pivots.subarray(from * 3, from * 3 + 3), to * 3)
      out.colors.set(b.colors.subarray(from * 3, from * 3 + 3), to * 3)
      out.delay[to] = Math.min(1.3, b.starts[from] - base[patch[from]])
      if (!out.count[patch[from]]++) out.first[patch[from]] = to
    })
    return out
  })
  return { x: Float32Array.from(xs), z: Float32Array.from(zs), keys: [...index.keys()], parts }
}
