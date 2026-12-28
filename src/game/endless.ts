import * as THREE from 'three'
import { buildVillage, type Batch, type Village } from '../scene/buildVillage'
import type { GeometryName, MaterialName } from '../scene/materials'
import type { SettingName, ThemeName } from '../scene/themes'
import { openGround } from '../scene/ground'
import { plant, type Lawn } from '../scene/lawn'
import { hash, makeRng } from '../wfc/random'

import { makeTown, type Town } from '../wfc/town'
import { placeBells, startCell, type Bell } from './goals'
import { regroup, type Live } from './live'
import { Solids, type Box } from './physics'

/** Everything needed to make one town of the endless sky, before any of it exists. */
export interface Spec { key: string; i: number; j: number; seed: number; span: number; theme: ThemeName; at: [number, number, number]; name: string }
export interface Sector {
  spec: Spec
  /** The town without its bulky build lists, which are in `live`. */
  village: Village
  live: Live
  /** In world coordinates. */
  boxes: Box[]
  bells: Bell[]
  lawn: Lawn[]
  rim: { x: number; y: number; z: number }[]
}

const FIRST = ['Tham', 'Khum', 'Pang', 'Lob', 'Phak', 'Nam', 'Gok', 'Dhun', 'Lang', 'Bhak', 'Rol', 'Dol', 'Mang', 'Chuk', 'Tsum', 'Bandi']
const LAST = ['boche', 'ding', 'tse', 'jung', 'gaon', 'pur', 'ling', 'che', 'tar', 'khola']

/** Distance between the middles of neighbouring towns. Wide enough that they never touch. */
export const pitchFor = (span: number) => span + 30

export function specFor(seed: number, home: { span: number; theme: ThemeName }, i: number, j: number): Spec {
  const own = i || j ? hash(seed, i, j, 77) % 100000 : seed, rng = makeRng(hash(own, 5)), pitch = pitchFor(home.span)
  const here = !i && !j
  return {
    key: `${i},${j}`, i, j, seed: own,
    span: here ? home.span : rng() < 0.4 ? 14 : 20,
    // Mostly the theme you set out from, with towns from the other valley among them.
    theme: here || rng() < 0.62 ? home.theme : home.theme === 'Sherpa' ? 'Kathmandu' : 'Sherpa',
    at: here ? [0, 0, 0] : [i * pitch, Math.round((rng() - 0.5) * 7 * 10) / 10, j * pitch],
    name: FIRST[Math.floor(rng() * FIRST.length)] + LAST[Math.floor(rng() * LAST.length)],
  }
}

export function makeSector(spec: Spec, setting: SettingName, ready?: Village, town?: Town): Sector {
  const village = ready ?? buildVillage(town ?? makeTown(spec.span, spec.seed), spec.theme, setting)
  const [x, y, z] = spec.at, start = startCell(village)
  const local = new Solids(village.solids, village.ground, village.edge, village.drop)
  return {
    spec, live: regroup(village.batches),
    village: { ...village, batches: [], solids: [] },
    boxes: x || y || z ? village.solids.map((b) => ({ x0: b.x0 + x, x1: b.x1 + x, y0: b.y0 + y, y1: b.y1 + y, z0: b.z0 + z, z1: b.z1 + z })) : village.solids,
    bells: placeBells(village, local, start).map((b) => ({ x: b.x + x, y: b.y + y, z: b.z + z })),
    lawn: plant(village.island?.turf ?? openGround(village), spec.seed),
    rim: (village.island?.rim ?? []).map((r) => ({ x: r.x + x, y: r.y + y, z: r.z + z })),
  }
}

export interface Span { live: Live; boxes: Box[]; from: THREE.Vector3; to: THREE.Vector3 }
const FLAGS = ['#2f62c4', '#f1efe6', '#cf3329', '#2f8f4e', '#efbe2e']

/** A long rope bridge between the closest points on two islands' grassy rims. */
export function link(a: Sector['rim'], b: Sector['rim']): Span | null {
  let best = Infinity, from = a[0], to = b[0]
  for (const p of a) for (const q of b) {
    const d = (p.x - q.x) ** 2 + (p.z - q.z) ** 2 + (p.y - q.y) ** 2 * 3
    if (d < best) { best = d; from = p; to = q }
  }
  if (!from || !to) return null
  const A = new THREE.Vector3(from.x, from.y, from.z), B = new THREE.Vector3(to.x, to.y, to.z)
  const length = A.distanceTo(B), n = Math.max(2, Math.round(length / 0.22)), sag = Math.min(1.6, length * 0.05)
  const along = B.clone().sub(A).setY(0).normalize(), side = new THREE.Vector3(-along.z, 0, along.x)
  const turn = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), -Math.atan2(along.z, along.x))
  const at = (k: number, out = 0, up = 0) => {
    const t = k / n, p = A.clone().lerp(B, t).addScaledVector(side, out)
    p.y += up + 0.03 - sag * 4 * t * (1 - t)
    return p
  }
  const lists = new Map<string, { m: THREE.Matrix4; c: THREE.Color; p: THREE.Vector3; s: number }[]>(), boxes: Box[] = []
  const put = (g: GeometryName, m: MaterialName, p: THREE.Vector3, q: THREE.Quaternion, w: number, h: number, d: number, color: string, s: number) => {
    const key = `${g}|${m}`
    if (!lists.has(key)) lists.set(key, [])
    lists.get(key)!.push({ m: new THREE.Matrix4().compose(p, q, new THREE.Vector3(w, h, d)), c: new THREE.Color(color), p, s })
  }
  const rope = (p: THREE.Vector3, q: THREE.Vector3, w: number, color: string, s: number) =>
    put('box', 'plain', p.clone().lerp(q, 0.5), new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(1, 0, 0), q.clone().sub(p).normalize()), p.distanceTo(q) + 0.01, w, w, color, s)
  for (let k = 0; k < n; k++) {
    const mid = at(k + 0.5), s = (k % 12) * 0.05
    put('box', 'plain', mid.clone().setY(mid.y - 0.03), turn, 0.185, 0.05, 0.96, k % 3 ? '#8a6242' : '#75512f', s)
    boxes.push({ x0: mid.x - 0.42, x1: mid.x + 0.42, y0: mid.y - 0.16, y1: mid.y, z0: mid.z - 0.42, z1: mid.z + 0.42 })
    for (const o of [-0.48, 0.48]) {
      // The side ropes hold you in: too tall to vault by accident, but you can still jump over.
      const r = at(k + 0.5, o * 1.15)
      if (k > 1 && k < n - 2) boxes.push({ x0: r.x - 0.12, x1: r.x + 0.12, y0: r.y - 0.1, y1: r.y + 0.72, z0: r.z - 0.12, z1: r.z + 0.12 })
      rope(at(k, o, -0.05), at(k + 1, o, -0.05), 0.04, '#4a4540', s)
      rope(at(k, o, 0.5), at(k + 1, o, 0.5), 0.032, '#5c5148', s)
      if (k % 3 === 0) rope(at(k, o, -0.04), at(k, o, 0.5), 0.014, '#6b5f54', s)
    }
    if (k % 2) put('quad', 'flag', at(k + 0.5, 0.48, 0.39), turn, 0.2, 0.18, 0.12, FLAGS[(k >> 1) % 5], s)
  }
  for (const k of [0, n]) for (const o of [-0.54, 0.54]) {
    put('box', 'plain', at(k, o, 0.4), turn, 0.13, 1.1, 0.13, '#7a2b25', 0)
    put('sphere', 'plain', at(k, o, 1), turn, 0.17, 0.17, 0.17, '#e0a832', 0.2)
  }
  const batches = [...lists].map(([key, list]): Batch => {
    const [geometry, material] = key.split('|') as [GeometryName, MaterialName]
    return {
      geometry, material, matrices: Float32Array.from(list.flatMap((l) => l.m.elements)), pivots: Float32Array.from(list.flatMap((l) => l.p.toArray())),
      colors: Float32Array.from(list.flatMap((l) => l.c.toArray())), starts: Float32Array.from(list, (l) => l.s),
    }
  })
  return { live: regroup(batches), boxes, from: A, to: B }
}
