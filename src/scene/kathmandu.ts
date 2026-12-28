import * as THREE from 'three'
import type { Rng } from '../wfc/random'
import type { GeometryName, MaterialName } from './materials'

/** Places one part in a local frame: x right, y up, z outwards. 'solid' draws nothing but can be stood on. */
export type Part = (g: GeometryName | 'solid', m: MaterialName, color: THREE.ColorRepresentation, x: number, y: number, z: number, w: number, h: number, d: number, rx?: number, ry?: number, rz?: number) => void

export const BRICK: [MaterialName, string][] = [['brick', '#cf9a82'], ['brick', '#c08a72'], ['brick', '#dcae96'], ['brick', '#b98068']]
/** Newer concrete houses, painted. */
export const PAINTED: [MaterialName, string][] = [['plaster', '#e8c4b0'], ['plaster', '#ecd59a'], ['plaster', '#a8c9bf'], ['plaster', '#f3ebdc'], ['plaster', '#d99a7c'], ['plaster', '#b4c4dc'], ['plaster', '#f3ebdc']]
export const TILE_ROOFS = ['#96655a', '#a4705c', '#86605a', '#b07a60']
export const CARVED = '#432719'
const CARVED_LIGHT = '#6a3f28', GOLD = '#e0a832', LIME = '#f7f1e4', CLOTH = '#b3262a'

/** Collision for a sloping roof: a stack of shallow steps that you can walk up. */
export function solidSlope(part: Part, y: number, rise: number, width: number, depth: number, taperX: boolean, cx = 0) {
  const n = Math.max(3, Math.ceil(rise / 0.16))
  for (let i = 0; i < n; i++) {
    const k = 1 - i / n
    part('solid', 'plain', 0, cx, y + (rise * (i + 0.5)) / n, 0, taperX ? width * k : width, rise / n + 0.02, depth * k)
  }
}

const pick = <T,>(r: Rng, list: T[]) => list[Math.floor(r() * list.length)]
const glass = (rng: Rng) => (rng() < 0.7 ? new THREE.Color(1, 0.55 + rng() * 0.12, 0.2) : new THREE.Color(0.07, 0.1, 0.14))

/** Newari lattice window with winged lintel and sill. */
export function latticeWindow(part: Part, rng: Rng, x: number, y: number, z: number, w = 0.36, h = 0.46) {
  part('box', 'plain', CARVED, x, y, z + 0.02, w + 0.14, h + 0.12, 0.08)
  part('box', 'window', glass(rng), x, y, z + 0.045, w, h, 0.05)
  for (let i = -2; i <= 2; i++) {
    const L = Math.min(w, h) * 0.98
    for (const s of [-1, 1]) part('box', 'plain', CARVED_LIGHT, x + i * w * 0.17, y, z + 0.075, 0.016, L * (1 - Math.abs(i) * 0.28), 0.014, 0, 0, s * 0.72)
  }
  part('box', 'plain', CARVED, x, y, z + 0.078, 0.035, h, 0.022)
  part('box', 'plain', CARVED, x, y + h / 2 + 0.08, z + 0.05, w + 0.52, 0.06, 0.12)
  part('box', 'plain', CARVED_LIGHT, x, y + h / 2 + 0.13, z + 0.06, w + 0.36, 0.04, 0.14)
  part('box', 'plain', CARVED, x, y - h / 2 - 0.08, z + 0.05, w + 0.4, 0.06, 0.12)
  for (const s of [-1, 1]) part('box', 'plain', CARVED_LIGHT, x + s * (w / 2 + 0.13), y, z + 0.03, 0.05, h * 0.8, 0.06, 0, 0, s * 0.12)
}

/** The long, outward-leaning window of a Newari top floor. */
export function bayWindow(part: Part, rng: Rng, y: number, z: number) {
  part('box', 'plain', CARVED, 0, y - 0.32, z + 0.1, 1.5, 0.08, 0.24)
  part('box', 'plain', CARVED, 0, y, z + 0.13, 1.4, 0.6, 0.1, 0.2)
  for (let i = 0; i < 3; i++) {
    const x = (i - 1) * 0.45
    part('box', 'window', glass(rng), x, y + 0.01, z + 0.16, 0.33, 0.42, 0.08, 0.2)
    for (const k of [-0.1, 0, 0.1]) part('box', 'plain', CARVED_LIGHT, x + k, y + 0.01, z + 0.2, 0.016, 0.42, 0.02, 0.2)
    for (const k of [-0.12, 0, 0.12]) part('box', 'plain', CARVED_LIGHT, x, y + k, z + 0.2 + k * 0.2, 0.33, 0.016, 0.02, 0.2)
  }
  part('box', 'plain', CARVED, 0, y + 0.34, z + 0.17, 1.62, 0.08, 0.36)
}

export function carvedDoor(part: Part, rng: Rng, x: number, floor: number, z: number) {
  part('disc', 'plain', '#8f5a2c', x, floor + 0.84, z + 0.055, 0.56, 0.44, 1)
  part('box', 'plain', CARVED, x, floor + 0.42, z + 0.02, 0.56, 0.84, 0.08)
  part('box', 'plain', CARVED_LIGHT, x, floor + 0.38, z + 0.05, 0.38, 0.72, 0.05)
  part('box', 'plain', CARVED, x, floor + 0.38, z + 0.08, 0.025, 0.72, 0.02)
  part('box', 'plain', CARVED, x, floor + 0.84, z + 0.06, 0.92, 0.07, 0.13)
  part('box', 'plain', '#a59a90', x, floor + 0.04, z + 0.14, 0.6, 0.08, 0.26)
  // Marigold garland
  for (let i = 0; i < 7; i++) {
    const t = i / 6 - 0.5
    part('sphere', 'plain', i % 2 ? '#f29a1f' : '#f6bf26', x + t * 0.46, floor + 0.7 + t * t * 0.4, z + 0.13, 0.055, 0.055, 0.055)
  }
  if (rng() < 0.6) part('sphere', 'lamp', new THREE.Color(1, 0.8, 0.45), x + 0.42, floor + 0.68, z + 0.09, 0.1, 0.12, 0.1)
}

/** Ground-floor shop with a coloured roller shutter, or open with goods outside. */
export function shopfront(part: Part, rng: Rng) {
  const open = rng() < 0.5
  part('box', 'plain', CARVED, 0, 0.32, 0.99, 1.2, 0.64, 0.06)
  if (open) {
    part('box', 'window', new THREE.Color(1, 0.62, 0.25), 0, 0.3, 1.0, 1.06, 0.54, 0.05)
    for (let i = 0; i < 4; i++) part('box', 'plain', pick(rng, ['#d9822b', '#8fae3f', '#c23a2e', '#e8c14a']), -0.4 + i * 0.27, 0.12, 1.16, 0.22, 0.16, 0.22)
  } else for (let i = 0; i < 5; i++) part('box', 'plain', i % 2 ? '#4a7d96' : '#5a8ea6', 0, 0.08 + i * 0.11, 1.0, 1.06, 0.1, 0.06)
  part('box', 'plain', pick(rng, ['#c9493a', '#e0a43a', '#3f7f6d']), 0, 0.7, 1.16, 1.36, 0.035, 0.4, 0.28)
}

/** Tiled roof with deep eaves on carved struts, ridge along x. */
export function tileRoof(part: Part, color: string, y: number, rise: number, joinedL = false, joinedR = false) {
  const D = 1.27, l = joinedL ? -1 : -1.14, r = joinedR ? 1 : 1.14
  const L = Math.hypot(rise, D), tilt = Math.atan2(rise, D), drop = (rise * 0.27) / D
  for (const s of [1, -1]) {
    part('box', 'tiles', color, (l + r) / 2, y + rise / 2 - drop + 0.05, (s * D) / 2, r - l, 0.08, L + 0.03, s * tilt)
    for (const x of [-0.8, 0, 0.8]) part('box', 'plain', CARVED, x, y - 0.24, s * 1.11, 0.05, 0.42, 0.05, s * 0.55)
  }
  part('box', 'tiles', color, (l + r) / 2, y + rise - drop + 0.1, 0, r - l, 0.08, 0.17)
  solidSlope(part, y - drop + 0.02, rise + 0.08, r - l, D * 2, false, (l + r) / 2)
}

/** Concrete terrace: parapet, black water tank, washing line and pot plants. */
export function rooftop(part: Part, rng: Rng, y: number, trim: string, joinedL = false, joinedR = false) {
  part('box', 'plain', '#b9aa9a', 0, y + 0.02, 0, 1.98, 0.05, 1.98)
  for (const s of [-1, 1]) part('solid', 'plain', 0, 0, y + 0.13, s * 0.95, 2.04, 0.26, 0.1)
  if (!joinedL) part('solid', 'plain', 0, -0.95, y + 0.13, 0, 0.1, 0.26, 2.04)
  if (!joinedR) part('solid', 'plain', 0, 0.95, y + 0.13, 0, 0.1, 0.26, 2.04)
  for (const s of [-1, 1]) part('box', 'plain', trim, 0, y + 0.14, s * 0.95, 2.04, 0.24, 0.1)
  if (!joinedL) part('box', 'plain', trim, -0.95, y + 0.14, 0, 0.1, 0.24, 2.04)
  if (!joinedR) part('box', 'plain', trim, 0.95, y + 0.14, 0, 0.1, 0.24, 2.04)
  if (rng() < 0.65) {
    for (const [a, b] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) part('box', 'plain', '#7d7a78', -0.45 + a * 0.18, y + 0.22, -0.45 + b * 0.18, 0.05, 0.4, 0.05)
    part('cylinder', 'plain', '#26262a', -0.45, y + 0.66, -0.45, 0.5, 0.5, 0.5)
    part('solid', 'plain', 0, -0.45, y + 0.49, -0.45, 0.46, 0.98, 0.46)
    part('cylinder', 'plain', '#323238', -0.45, y + 0.94, -0.45, 0.26, 0.08, 0.26)
  }
  if (rng() < 0.45) {
    for (const s of [-1, 1]) part('cylinder', 'plain', '#7d7a78', s * 0.8, y + 0.42, 0.45, 0.035, 0.8, 0.035)
    part('box', 'plain', '#d8d2c4', 0, y + 0.78, 0.45, 1.6, 0.012, 0.012)
    for (let i = 0; i < 5; i++) part('quad', 'flag', pick(rng, ['#d9566a', '#f1efe6', '#4a86b8', '#e8c14a', '#7a4a8c']), -0.6 + i * 0.3, y + 0.62, 0.45, 0.22, 0.32, 0.12)
  }
  for (let i = 0; i < 4; i++) if (rng() < 0.6) potted(part, rng, -0.6 + i * 0.4, y + 0.04, 0.72, 0.5)
}

export function potted(part: Part, rng: Rng, x: number, y: number, z: number, s: number) {
  part('robe', 'plain', '#a9573a', x, y + 0.12 * s, z, 0.34 * s, 0.26 * s, 0.34 * s, Math.PI)
  part('foliage', 'plain', pick(rng, ['#4d8c4a', '#6aa04c', '#3f7a48']), x, y + 0.48 * s, z, 0.56 * s, 0.6 * s, 0.56 * s, 0, rng() * 6)
  if (rng() < 0.5) for (let i = 0; i < 4; i++) part('sphere', 'plain', '#f29a1f', x + Math.cos(i * 1.6) * 0.2 * s, y + 0.62 * s, z + Math.sin(i * 1.6) * 0.2 * s, 0.11 * s, 0.11 * s, 0.11 * s)
}

/** Tiered Newari temple. Returns its height. */
export function temple(part: Part, face: (turn: number) => Part, rng: Rng, tiers: number): number {
  let y = 0
  for (let i = 0; i < 3; i++) {
    part('solid', 'plain', 0, 0, y + 0.09, 0, 1.96 - i * 0.24, 0.18, 1.96 - i * 0.24)
    part('box', 'brick', i % 2 ? '#c08a72' : '#cf9a82', 0, y + 0.09, 0, 1.96 - i * 0.24, 0.18, 1.96 - i * 0.24)
    y += 0.18
  }
  for (let t = 0; t < tiers; t++) {
    const k = 1 - t * 0.21, core = 1.12 * k, wall = t ? 0.52 : 0.92, eave = 2.5 * k, rise = 0.62 * k
    part('box', 'brick', '#cf9a82', 0, y + wall / 2, 0, core, wall, core)
    part('solid', 'plain', 0, 0, y + wall / 2, 0, core, wall, core)
    solidSlope(part, y + wall + 0.03, rise, eave, eave, true)
    part('box', 'plain', CARVED, 0, y + 0.03, 0, core + 0.1, 0.07, core + 0.1)
    for (let f = 0; f < 4; f++) {
      const side = face(f)
      if (t === 0) carvedDoor(side, () => 1, 0, y, core / 2)
      else latticeWindow(side, rng, 0, y + 0.22, core / 2, 0.26 * k, 0.24)
      // Struts leaning out to hold the eaves
      const n = t ? 3 : 4
      for (let i = 0; i < n; i++) {
        const x = ((i + 0.5) / n - 0.5) * core * 1.25
        side('box', 'plain', i % 2 ? '#a3392b' : '#c98a35', x, y + wall - 0.14, core / 2 + 0.2 * k, 0.05, 0.52 * k, 0.05, 0.85)
      }
      side('box', 'plain', CLOTH, 0, y + wall - 0.02, (eave / 2) * 0.96, eave * 0.93, 0.13, 0.015)
      side('box', 'plain', GOLD, 0, y + wall - 0.09, (eave / 2) * 0.965, eave * 0.93, 0.025, 0.02)
    }
    part('hip', 'tiles', t === tiers - 1 && tiers > 2 ? '#d9a13a' : '#96655a', 0, y + wall + rise / 2 + 0.03, 0, eave, rise, eave)
    y += wall + rise * 0.56
  }
  y += 0.2
  part('sphere', 'plain', GOLD, 0, y, 0, 0.2, 0.18, 0.2)
  part('sphere', 'plain', GOLD, 0, y + 0.14, 0, 0.13, 0.13, 0.13)
  part('cone', 'plain', GOLD, 0, y + 0.34, 0, 0.09, 0.34, 0.09)
  return y + 0.5
}

/** Whitewashed stupa with the watching eyes and thirteen gilded rings. Returns its height. */
export function stupa(part: Part, face: (turn: number) => Part): number {
  part('box', 'plain', LIME, 0, 0.09, 0, 1.9, 0.18, 1.9)
  part('box', 'plain', LIME, 0, 0.25, 0, 1.62, 0.16, 1.62)
  part('dome', 'plain', LIME, 0, 0.32, 0, 1.5, 1.5, 1.5)
  part('solid', 'plain', 0, 0, 0.09, 0, 1.9, 0.18, 1.9)
  part('solid', 'plain', 0, 0, 0.25, 0, 1.62, 0.16, 1.62)
  // The dome as stacked slabs, square but close to the curve
  for (let i = 0; i < 9; i++) {
    const w = 1.36 * Math.sqrt(1 - (i / 9) ** 2)
    part('solid', 'plain', 0, 0, 0.32 + (i + 0.5) * 0.083, 0, w, 0.085, w)
  }
  part('solid', 'plain', 0, 0, 1.22, 0, 0.5, 0.4, 0.5)
  for (let i = 0; i < 16; i++) part('sphere', 'plain', '#f0b429', Math.cos(i * 0.3927) * 0.66, 0.68, Math.sin(i * 0.3927) * 0.66, 0.1, 0.1, 0.1)
  part('box', 'plain', GOLD, 0, 1.22, 0, 0.52, 0.36, 0.52)
  for (let f = 0; f < 4; f++) {
    const s = face(f)
    for (const e of [-1, 1]) {
      s('sphere', 'plain', LIME, e * 0.12, 1.25, 0.262, 0.17, 0.085, 0.02)
      s('sphere', 'plain', '#20407c', e * 0.12, 1.245, 0.272, 0.07, 0.07, 0.02)
      s('box', 'plain', '#1a1a2c', e * 0.12, 1.31, 0.266, 0.2, 0.025, 0.012, 0, 0, e * -0.14)
    }
    s('box', 'plain', '#a3392b', 0, 1.16, 0.266, 0.03, 0.09, 0.012)
    s('disc', 'plain', '#d08f28', 0, 1.42, 0.262, 0.46, 0.34, 1)
  }
  for (let i = 0; i < 13; i++) part('cylinder', 'plain', i % 2 ? '#c98a22' : GOLD, 0, 1.46 + i * 0.055, 0, 0.42 - i * 0.026, 0.05, 0.42 - i * 0.026)
  part('cylinder', 'plain', '#c9493a', 0, 2.24, 0, 0.36, 0.05, 0.36)
  part('cone', 'plain', GOLD, 0, 2.42, 0, 0.13, 0.32, 0.13)
  return 2.5
}

/** Stone pillar with a gilded kneeling figure, as in the old palace squares. */
export function pillar(part: Part): number {
  part('box', 'masonry', '#968c84', 0, 0.12, 0, 0.9, 0.24, 0.9)
  part('box', 'masonry', '#968c84', 0, 0.32, 0, 0.6, 0.18, 0.6)
  part('cylinder', 'plain', '#8d847c', 0, 1.35, 0, 0.22, 1.9, 0.22)
  part('solid', 'plain', 0, 0, 0.2, 0, 0.7, 0.4, 0.7)
  part('solid', 'plain', 0, 0, 1.4, 0, 0.24, 2.05, 0.24)
  part('dome', 'plain', GOLD, 0, 2.38, 0, 0.52, -0.3, 0.52)
  part('box', 'plain', GOLD, 0, 2.4, 0, 0.4, 0.05, 0.4)
  part('robe', 'plain', GOLD, 0, 2.56, 0, 0.3, 0.3, 0.26)
  part('sphere', 'plain', GOLD, 0, 2.79, 0, 0.17, 0.18, 0.17)
  part('cone', 'plain', GOLD, 0, 2.92, 0, 0.13, 0.16, 0.13)
  return 3
}

/** One simple house of the wider city, standing on the valley floor. */
export function cityHouse(part: Part, rng: Rng) {
  const w = 1.7 + rng() * 1.1, d = 1.7 + rng() * 1.1, floors = 1 + Math.floor(rng() * 3.4), h = floors * 0.95
  const old = rng() < 0.45, [m, wall] = pick(rng, old ? BRICK : PAINTED)
  part('box', m, wall, 0, h / 2, 0, w, h, d)
  part('solid', 'plain', 0, 0, h / 2, 0, w, h, d)
  for (let k = 0; k < floors; k++) {
    if (k) part('box', 'plain', old ? CARVED : LIME, 0, k * 0.95, 0, w + 0.08, 0.05, d + 0.08)
    for (const s of [-1, 1]) for (const e of [-0.26, 0.26]) {
      part('box', 'window', glass(rng), e * w, k * 0.95 + 0.5, (s * d) / 2, 0.32, 0.4, 0.05)
      part('box', 'window', glass(rng), (s * w) / 2, k * 0.95 + 0.5, e * d, 0.05, 0.4, 0.32)
    }
  }
  if (old) {
    part('hip', 'tiles', pick(rng, TILE_ROOFS), 0, h + 0.32, 0, w + 0.6, 0.66, d + 0.6)
    for (let i = 0; i < 5; i++) part('solid', 'plain', 0, 0, h + 0.05 + i * 0.13, 0, (w + 0.6) * (1 - i / 5), 0.15, (d + 0.6) * (1 - i / 5))
  }
  else {
    part('box', 'plain', LIME, 0, h + 0.05, 0, w + 0.12, 0.12, d + 0.12)
    part('solid', 'plain', 0, 0, h + 0.05, 0, w + 0.12, 0.12, d + 0.12)
    part('box', 'plain', '#a99c8e', 0, h + 0.09, 0, w - 0.14, 0.07, d - 0.14)
    if (rng() < 0.7) part('cylinder', 'plain', '#26262a', w * 0.22, h + 0.4, -d * 0.2, 0.46, 0.56, 0.46)
  }
}
