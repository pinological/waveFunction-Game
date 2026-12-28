import * as THREE from 'three'
import type { Rng } from '../wfc/random'
import { CARVED, potted, solidSlope, TILE_ROOFS, type Part } from './kathmandu'
import type { MaterialName } from './materials'

export type Wall = [MaterialName, string]
type Opening = (part: Part, rng: Rng, x: number, y: number, z: number, w?: number, h?: number, trim?: string) => void
export interface Kit { part: Part; face: (f: number) => Part; rng: Rng; y: number; wall: Wall; trim: string; window: Opening }

const pick = <T,>(r: Rng, list: T[]) => list[Math.floor(r() * list.length)]
const GOLD = '#e0a832', WOOD = '#5a3424', RAIL = '#5b3a2a', CREAM = '#fbf4e4', MAROON = '#7a2b25', LIME = '#f7f1e4'

/** Flat terrace with a low parapet all round. */
function terrace(part: Part, y: number, floor: string, edge: string, cap: string) {
  part('box', 'earth', floor, 0, y + 0.03, 0, 1.98, 0.06, 1.98)
  for (const s of [-1, 1]) {
    part('solid', 'plain', 0, 0, y + 0.12, s * 0.965, 2.06, 0.25, 0.14)
    part('solid', 'plain', 0, s * 0.965, y + 0.12, 0, 0.14, 0.25, 2.06)
    part('box', 'plain', edge, 0, y + 0.1, s * 0.965, 2.04, 0.2, 0.13)
    part('box', 'plain', edge, s * 0.965, y + 0.1, 0, 0.13, 0.2, 2.04)
    part('box', 'earth', cap, 0, y + 0.22, s * 0.965, 2.1, 0.05, 0.2)
    part('box', 'earth', cap, s * 0.965, y + 0.22, 0, 0.2, 0.05, 2.1)
  }
}
function block(part: Part, wall: Wall, x: number, y: number, z: number, w: number, h: number, d: number) {
  part('box', wall[0], wall[1], x, y + h / 2, z, w, h, d)
  part('solid', 'plain', 0, x, y + h / 2, z, w, h, d)
}
function hipRoof(part: Part, m: MaterialName, color: string, y: number, w: number, rise: number) {
  part('hip', m, color, 0, y + rise / 2, 0, w, rise, w)
  part('box', 'plain', CARVED, 0, y - 0.01, 0, w * 0.94, 0.05, w * 0.94)
  solidSlope(part, y, rise, w, w, true)
}
function spire(part: Part, y: number, k = 1) {
  part('sphere', 'plain', GOLD, 0, y + 0.05 * k, 0, 0.2 * k, 0.17 * k, 0.2 * k)
  part('sphere', 'plain', GOLD, 0, y + 0.17 * k, 0, 0.12 * k, 0.12 * k, 0.12 * k)
  part('cone', 'plain', GOLD, 0, y + 0.32 * k, 0, 0.07 * k, 0.26 * k, 0.07 * k)
}

/** Small set-back room on a roof terrace. */
function penthouse({ part, rng, y, wall, trim, window }: Kit, city: boolean) {
  terrace(part, y, city ? '#b9aa9a' : '#9a8369', city ? wall[1] : MAROON, CREAM)
  const w = 1.24, d = 0.96, z = -0.42, h = 0.78, base = y + 0.05
  block(part, wall, -0.24, base, z, w, h, d)
  window(part, rng, -0.42, base + 0.42, z + d / 2, 0.26, 0.32, trim)
  part('box', 'plain', WOOD, 0.12, base + 0.3, z + d / 2 + 0.01, 0.28, 0.6, 0.05)
  part('box', 'plain', trim, 0.12, base + 0.63, z + d / 2 + 0.04, 0.4, 0.05, 0.1)
  // Lean-to tin or slate roof held down with stones
  part('box', city ? 'plain' : 'roof', city ? pick(rng, ['#8d9aa3', '#a8553f', '#5f8a96']) : '#5d646d', -0.24, base + h + 0.09, z + 0.04, w + 0.22, 0.05, d + 0.26, 0.14)
  part('solid', 'plain', 0, -0.24, base + h + 0.05, z, w + 0.2, 0.13, d + 0.16)
  for (let i = 0; i < 4; i++) part('foliage', 'earth', '#8d8a88', -0.7 + i * 0.3, base + h + 0.16 - (i % 2) * 0.06, z - 0.2 + (i % 2) * 0.42, 0.13, 0.08, 0.11)
  if (rng() < 0.6) potted(part, rng, 0.7, y + 0.05, 0.66, 0.55)
  if (rng() < 0.6) potted(part, rng, 0.3, y + 0.05, 0.72, 0.42)
}

/** Bright cloth stretched over a roof terrace, with somewhere to sit. */
function awning({ part, rng, y, wall }: Kit, city: boolean) {
  terrace(part, y, city ? '#b9aa9a' : '#9a8369', city ? wall[1] : MAROON, CREAM)
  const [a, b] = pick(rng, [['#cf3329', '#f1efe6'], ['#2f62c4', '#f1efe6'], ['#efbe2e', '#c8642a'], ['#2f8f6a', '#f4e6b8']])
  for (const x of [-0.72, 0.72]) for (const z of [-0.72, 0.5]) part('cylinder', 'plain', RAIL, x, y + 0.5, z, 0.05, 0.95, 0.05)
  for (let i = 0; i < 8; i++) {
    const x = -0.77 + i * 0.22
    part('box', 'plain', i % 2 ? a : b, x, y + 1.0, -0.11, 0.22, 0.03, 1.5, 0.1)
    part('box', 'plain', i % 2 ? a : b, x, y + 0.86, 0.64, 0.2, 0.16, 0.02)
  }
  part('solid', 'plain', 0, 0, y + 1.0, -0.11, 1.76, 0.08, 1.5)
  part('box', 'plain', WOOD, 0, y + 0.24, -0.5, 1.2, 0.05, 0.3)
  part('box', 'plain', '#a8342a', 0, y + 0.3, -0.5, 1.16, 0.07, 0.28)
  part('cylinder', 'plain', '#8a6242', 0, y + 0.22, 0.12, 0.4, 0.05, 0.4)
  part('cylinder', 'plain', RAIL, 0, y + 0.12, 0.12, 0.06, 0.2, 0.06)
  part('sphere', 'lamp', new THREE.Color(1, 0.8, 0.45), 0.5, y + 0.8, 0.3, 0.1, 0.13, 0.1)
}

/** Rooftop chapel under a gilded hipped roof. */
function chapel({ part, face, rng, y, trim, window }: Kit) {
  terrace(part, y, '#9a8369', MAROON, CREAM)
  const w = 0.98, h = 0.62, b = y + 0.05
  block(part, ['plaster', '#b0503c'], 0, b, 0, w, h, w)
  part('box', 'plain', CREAM, 0, b + h - 0.03, 0, w + 0.06, 0.06, w + 0.06)
  for (let f = 0; f < 4; f++) {
    window(face(f), rng, 0, b + 0.32, w / 2, 0.26, 0.28, trim)
    for (const x of [-0.32, 0.32]) face(f)('disc', 'plain', CREAM, x, b + 0.5, w / 2 + 0.006, 0.09, 0.09, 1)
  }
  hipRoof(part, 'tiles', '#e2aa3c', b + h, 1.5, 0.36)
  spire(part, b + h + 0.36, 0.7)
}

/** Steep timber shingles, hipped on all sides. */
function shingled({ part, face, rng, y, trim, window }: Kit) {
  const tone = pick(rng, ['#6d5140', '#5d646d', '#7a4a3a', '#54636b'])
  hipRoof(part, 'roof', tone, y + 0.02, 2.3, 0.86)
  // A little dormer looking out of the front
  const d = face(0)
  d('box', 'plaster', CREAM, 0, y + 0.32, 0.62, 0.5, 0.42, 0.4)
  window(d, rng, 0, y + 0.34, 0.82, 0.22, 0.24, trim)
  d('gable', 'roof', tone, 0, y + 0.52, 0.64, 0.5, 0.24, 0.66, 0, Math.PI / 2)
}

/** A second, smaller storey stepped back from the first, each with its own deep tiled eaves. */
function twoRoofs({ part, face, rng, y, wall, window }: Kit) {
  const tone = pick(rng, TILE_ROOFS)
  hipRoof(part, 'tiles', tone, y + 0.03, 2.5, 0.42)
  block(part, wall, 0, y + 0.2, 0, 1.12, 0.56, 1.12)
  for (let f = 0; f < 4; f++) {
    window(face(f), rng, 0, y + 0.54, 0.56, 0.24, 0.22)
    for (const x of [-0.42, 0.42]) face(f)('box', 'plain', '#a3392b', x, y + 0.64, 0.68, 0.045, 0.34, 0.045, 0.75)
  }
  hipRoof(part, 'tiles', tone, y + 0.76, 1.66, 0.46)
  spire(part, y + 1.2, 0.6)
}

/** Curved stone tower in the plains style, as at Krishna Mandir. */
function shikhara({ part, face, y }: Kit) {
  terrace(part, y, '#b9aa9a', '#c9b8a4', '#d8cbb8')
  let h = y + 0.05
  for (let i = 0; i < 7; i++) {
    const w = 0.92 * Math.sqrt(1 - (i / 8.2) ** 2), t = 0.15
    block(part, ['plain', i % 2 ? '#cbb9a4' : '#d9cab6'], 0, h, 0, w, t, w)
    for (let f = 0; f < 4; f++) face(f)('box', 'plain', '#bba892', 0, h + t / 2, w / 2 + 0.02, w * 0.36, t * 0.9, 0.06)
    h += t
  }
  for (let f = 0; f < 4; f++) {
    face(f)('box', 'plain', '#6f5b4c', 0, y + 0.26, 0.475, 0.22, 0.34, 0.03)
    for (const x of [-0.72, 0.72]) { face(f)('box', 'plain', '#d9cab6', x, y + 0.3, 0.72, 0.2, 0.4, 0.2); face(f)('cone', 'plain', '#cbb9a4', x, y + 0.62, 0.72, 0.24, 0.26, 0.24) }
  }
  part('cylinder', 'plain', '#d9cab6', 0, h + 0.03, 0, 0.44, 0.09, 0.44)
  spire(part, h + 0.07, 0.8)
}

/** Whitewashed dome over an open pillared drum. */
function belvedere({ part, y, rng }: Kit) {
  terrace(part, y, '#b9aa9a', LIME, '#e6dccb')
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2
    part('cylinder', 'plain', LIME, Math.cos(a) * 0.5, y + 0.36, Math.sin(a) * 0.5, 0.09, 0.62, 0.09)
  }
  part('cylinder', 'plain', '#e6dccb', 0, y + 0.7, 0, 1.24, 0.08, 1.24)
  part('dome', 'plain', pick(rng, ['#dfe6e2', '#8fb3ab', '#e6c37a']), 0, y + 0.74, 0, 1.08, 0.86, 1.08)
  part('solid', 'plain', 0, 0, y + 0.72, 0, 1.06, 0.14, 1.06)
  part('solid', 'plain', 0, 0, y + 0.92, 0, 0.8, 0.3, 0.8)
  spire(part, y + 1.16, 0.6)
}

/** Beds of vegetables and drying chillies. */
function roofGarden({ part, rng, y, wall }: Kit, city: boolean) {
  terrace(part, y, city ? '#b9aa9a' : '#9a8369', city ? wall[1] : MAROON, CREAM)
  for (const [x, z] of [[-0.45, -0.42], [0.45, -0.42], [-0.45, 0.4]]) {
    part('box', 'plain', WOOD, x, y + 0.13, z, 0.72, 0.18, 0.52)
    part('solid', 'plain', 0, x, y + 0.12, z, 0.7, 0.18, 0.5)
    const c = pick(rng, ['#6aa04c', '#86a354', '#4d8c4a', '#a3b85a'])
    for (let i = 0; i < 6; i++) part('foliage', 'plain', c, x - 0.24 + (i % 3) * 0.24, y + 0.27, z - 0.12 + Math.floor(i / 3) * 0.24, 0.2, 0.2, 0.2, 0, i)
  }
  part('cylinder', 'plain', '#d8b878', 0.45, y + 0.075, 0.4, 0.62, 0.03, 0.62)
  for (let i = 0; i < 14; i++) part('sphere', 'plain', i % 3 ? '#c2281f' : '#e06a2a', 0.45 + Math.cos(i * 2.4) * 0.07 * Math.sqrt(i), y + 0.1, 0.4 + Math.sin(i * 2.4) * 0.07 * Math.sqrt(i), 0.06, 0.035, 0.1, 0, i)
}

/** Loft of drying hay under a thatched roof. */
function hayLoft({ part, rng, y, wall }: Kit) {
  terrace(part, y, '#9a8369', wall[1], CREAM)
  for (const x of [-0.72, 0.72]) for (const z of [-0.72, 0.72]) part('box', 'plain', RAIL, x, y + 0.42, z, 0.08, 0.8, 0.08)
  for (let i = 0; i < 9; i++) part('foliage', 'earth', pick(rng, ['#d8b35a', '#c99f48', '#e2c274']), -0.45 + (i % 3) * 0.45, y + 0.28 + (i % 2) * 0.13, -0.42 + Math.floor(i / 3) * 0.42, 0.56, 0.46, 0.5, 0, i)
  hipRoof(part, 'roof', '#a98a52', y + 0.8, 2.12, 0.62)
}
/** Stone crown with battered walls and corner turrets, as on a fortress. */
function crown({ part, face, rng, y, trim, window }: Kit) {
  block(part, ['masonry', '#a39c94'], 0, y, 0, 1.6, 0.8, 1.6)
  part('box', 'plain', MAROON, 0, y + 0.72, 0, 1.68, 0.2, 1.68)
  part('box', 'earth', CREAM, 0, y + 0.85, 0, 1.84, 0.07, 1.84)
  part('solid', 'plain', 0, 0, y + 0.85, 0, 1.84, 0.08, 1.84)
  for (let f = 0; f < 4; f++) {
    window(face(f), rng, 0, y + 0.36, 0.8, 0.3, 0.32, trim)
    face(f)('box', 'plain', '#a39c94', 0.74, y + 0.99, 0.74, 0.3, 0.24, 0.3)
    face(f)('box', 'earth', CREAM, 0.74, y + 1.13, 0.74, 0.36, 0.05, 0.36)
    for (const x of [-0.3, 0.1]) face(f)('box', 'plain', '#a39c94', x, y + 0.96, 0.84, 0.2, 0.16, 0.1)
  }
}
/** One great prayer wheel turning in an open pavilion. */
function wheelHouse({ part, y }: Kit) {
  terrace(part, y, '#9a8369', MAROON, CREAM)
  for (const x of [-0.58, 0.58]) for (const z of [-0.58, 0.58]) part('box', 'plain', '#a8342a', x, y + 0.5, z, 0.1, 0.9, 0.1)
  part('cylinder', 'gold', GOLD, 0, y + 0.5, 0, 0.62, 0.62, 0.62)
  part('solid', 'plain', 0, 0, y + 0.5, 0, 0.5, 0.8, 0.5)
  for (const h of [0.22, 0.5, 0.78]) part('cylinder', 'plain', h === 0.5 ? '#2f62a8' : '#a8342a', 0, y + h, 0, 0.66, 0.06, 0.66)
  hipRoof(part, 'tiles', '#e2aa3c', y + 0.96, 1.72, 0.42)
  spire(part, y + 1.38, 0.6)
}
/** Tall mast strung with flags to every corner. */
function flagMast({ part, face, y }: Kit) {
  terrace(part, y, '#9a8369', MAROON, CREAM)
  part('cylinder', 'plain', RAIL, 0, y + 0.85, 0, 0.055, 1.7, 0.055)
  part('box', 'masonry', '#b3aba2', 0, y + 0.14, 0, 0.5, 0.22, 0.5)
  part('solid', 'plain', 0, 0, y + 0.14, 0, 0.5, 0.22, 0.5)
  spire(part, y + 1.68, 0.5)
  const cloth = ['#2f62c4', '#f1efe6', '#cf3329', '#2f8f4e', '#efbe2e']
  for (let f = 0; f < 4; f++) for (let i = 0; i < 7; i++) {
    const t = (i + 0.6) / 7.4
    face(f)('quad', 'flag', cloth[(i + f) % 5], t * 0.92, y + 1.62 - t * 1.32 - Math.sin(t * Math.PI) * 0.12, t * 0.92, 0.17, 0.15, 0.17, 0, -Math.PI / 4)
  }
}
/** Open rest house on carved posts, for sitting out the rain. */
function pati({ part, face, rng, y }: Kit) {
  terrace(part, y, '#b08a72', '#c08a72', '#c9b8a4')
  for (const x of [-0.7, 0, 0.7]) for (const z of [-0.7, 0.7]) {
    part('box', 'plain', CARVED, x, y + 0.5, z, 0.09, 0.9, 0.09)
    part('box', 'plain', '#6a3f28', x, y + 0.9, z, 0.34, 0.08, 0.08)
  }
  part('box', 'plain', '#6a3f28', 0, y + 0.22, 0, 1.2, 0.07, 1.0)
  for (let f = 0; f < 4; f += 2) face(f)('box', 'plain', CARVED, 0, y + 0.98, 0.72, 1.6, 0.1, 0.08)
  hipRoof(part, 'tiles', pick(rng, TILE_ROOFS), y + 1.0, 2.2, 0.5)
  spire(part, y + 1.5, 0.45)
}
/** Steep mansion roof with round attic windows. */
function mansard({ part, face, rng, y, trim }: Kit) {
  const tone = pick(rng, ['#6f7f8a', '#8a5a4e', '#5f7a72'])
  part('box', 'plain', LIME, 0, y + 0.05, 0, 2.12, 0.1, 2.12)
  for (let i = 0; i < 4; i++) block(part, ['tiles', tone], 0, y + 0.1 + i * 0.17, 0, 1.92 - i * 0.14, 0.17, 1.92 - i * 0.14)
  part('box', 'plain', LIME, 0, y + 0.81, 0, 1.56, 0.07, 1.56)
  for (let f = 0; f < 4; f++) {
    face(f)('box', 'plain', LIME, 0, y + 0.36, 0.86, 0.52, 0.5, 0.3)
    face(f)('disc', 'window', new THREE.Color(1, 0.6, 0.24), 0, y + 0.37, 1.014, 0.3, 0.3, 1)
    face(f)('gable', 'plain', trim, 0, y + 0.61, 0.88, 0.6, 0.18, 0.34, 0, Math.PI / 2)
    face(f)('cone', 'plain', LIME, 0.7, y + 0.95, 0.7, 0.1, 0.24, 0.1)
  }
}
/** Water tank, solar panel and the week's washing. */
function waterTank({ part, rng, y, wall }: Kit) {
  terrace(part, y, '#b9aa9a', wall[1], CREAM)
  for (const x of [-0.72, -0.24]) for (const z of [-0.72, -0.24]) part('box', 'plain', '#8d9aa3', x, y + 0.28, z, 0.05, 0.5, 0.05)
  part('cylinder', 'plain', pick(rng, ['#2b2f3a', '#2f62a8', '#e8e4da']), -0.48, y + 0.82, -0.48, 0.66, 0.6, 0.66)
  part('cone', 'plain', '#3a3f4a', -0.48, y + 1.18, -0.48, 0.66, 0.14, 0.66)
  part('solid', 'plain', 0, -0.48, y + 0.6, -0.48, 0.6, 1.1, 0.6)
  part('box', 'plain', '#22365e', 0.46, y + 0.38, -0.5, 0.7, 0.04, 0.5, 0.55)
  part('box', 'plain', '#c9d2d8', 0.46, y + 0.355, -0.5, 0.75, 0.03, 0.55, 0.55)
  for (const x of [-0.8, 0.8]) part('cylinder', 'plain', RAIL, x, y + 0.5, 0.5, 0.04, 0.95, 0.04)
  part('box', 'plain', '#d8ccb8', 0, y + 0.92, 0.5, 1.6, 0.014, 0.014)
  for (let i = 0; i < 6; i++) part('quad', 'flag', pick(rng, ['#c2283a', '#2f7d8a', '#efe6d2', '#d9722b', '#5a6fa8']), -0.62 + i * 0.25, y + 0.74, 0.5, 0.19, 0.33, 0.4)
}

const HILL = [(k: Kit) => penthouse(k, false), (k: Kit) => awning(k, false), chapel, shingled, (k: Kit) => roofGarden(k, false), hayLoft, crown, wheelHouse, flagMast]
const CITY = [(k: Kit) => penthouse(k, true), (k: Kit) => awning(k, true), twoRoofs, shikhara, belvedere, (k: Kit) => roofGarden(k, true), pati, mansard, waterTank]
/** Finish a building with one of several less common tops. */
export const specialRoof = (kit: Kit, city: boolean) => pick(kit.rng, city ? CITY : HILL)(kit)

/** Covered timber gallery across the front of an upper floor. */
export function gallery(part: Part, y: number, city: boolean, trim: string) {
  const post = city ? CARVED : WOOD, rail = city ? '#6a3f28' : trim
  part('solid', 'plain', 0, 0, y + 0.05, 1.2, 1.92, 0.1, 0.42)
  part('box', 'plain', post, 0, y + 0.05, 1.2, 1.92, 0.08, 0.42)
  part('solid', 'plain', 0, 0, y + 1.1, 1.2, 1.98, 0.08, 0.48)
  part('box', city ? 'tiles' : 'roof', city ? '#96655a' : '#5d646d', 0, y + 1.1, 1.22, 2.0, 0.05, 0.54, 0.16)
  for (let i = 0; i < 5; i++) {
    const x = -0.9 + i * 0.45
    part('box', 'plain', post, x, y + 0.56, 1.37, 0.06, 1.02, 0.06)
    if (i < 4) for (const s of [0.13, 0.32]) part('box', 'plain', post, x + s, y + 0.96, 1.37, 0.14, 0.05, 0.04, 0, 0, s < 0.2 ? 0.7 : -0.7)
  }
  for (const h of [0.2, 0.38]) part('box', 'plain', rail, 0, y + h, 1.375, 1.84, 0.045, 0.035)
  for (let i = 0; i < 13; i++) part('box', 'plain', rail, -0.84 + i * 0.14, y + 0.27, 1.375, 0.022, 0.24, 0.02)
}

/** White columns and arches, as on the old Rana mansions. */
export function colonnade(part: Part, y: number) {
  part('solid', 'plain', 0, 0, y + 0.04, 1.15, 1.9, 0.08, 0.32)
  part('box', 'plain', LIME, 0, y + 0.04, 1.15, 1.9, 0.08, 0.32)
  for (let i = 0; i < 4; i++) {
    const x = -0.84 + i * 0.56
    part('cylinder', 'plain', LIME, x, y + 0.56, 1.24, 0.1, 0.96, 0.1)
    for (const h of [0.12, 1.02]) part('box', 'plain', '#e6dccb', x, y + h, 1.24, 0.16, 0.07, 0.16)
  }
  part('box', 'plain', LIME, 0, y + 1.12, 1.17, 1.96, 0.12, 0.36)
  for (let i = 0; i < 11; i++) part('cylinder', 'plain', '#e6dccb', -0.8 + i * 0.16, y + 0.2, 1.26, 0.04, 0.22, 0.04)
  part('box', 'plain', LIME, 0, y + 0.33, 1.26, 1.82, 0.05, 0.07)
}
