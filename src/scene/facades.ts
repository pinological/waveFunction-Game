import * as THREE from 'three'
import type { Rng } from '../wfc/random'
import { CARVED, solidSlope, type Part } from './kathmandu'
import type { Kit } from './variants'

const pick = <T,>(r: Rng, list: T[]) => list[Math.floor(r() * list.length)]
const CREAM = '#fbf4e4', WOOD = '#5a3424', RAIL = '#5b3a2a', MAROON = '#7a2b25', GOLD = '#e0a832'
const CLOTH = ['#2f62c4', '#f1efe6', '#cf3329', '#2f8f4e', '#efbe2e'], WASH = ['#c2283a', '#2f7d8a', '#efe6d2', '#d9722b', '#5a6fa8', '#7a3a86']
type Window = Kit['window']
interface Front { part: Part; rng: Rng; y: number; city: boolean; trim: string; window: Window }

/** A long run of framed windows under one deep lintel, as on monasteries and big houses. */
function rabsel({ part, y, city, trim, rng }: Front) {
  const frame = city ? CARVED : WOOD
  part('box', 'plain', frame, 0, y + 0.62, 1.03, 1.62, 0.66, 0.1)
  for (let i = 0; i < 5; i++) {
    const lit = rng() < 0.65 ? new THREE.Color(1, 0.58, 0.2) : new THREE.Color(0.07, 0.1, 0.14)
    part('box', 'window', lit, -0.62 + i * 0.31, y + 0.62, 1.07, 0.23, 0.48, 0.05)
    part('box', 'plain', frame, -0.62 + i * 0.31, y + 0.62, 1.1, 0.02, 0.48, 0.02)
    part('box', 'plain', frame, -0.62 + i * 0.31, y + 0.7, 1.1, 0.23, 0.02, 0.02)
  }
  part('box', 'plain', trim, 0, y + 0.26, 1.08, 1.7, 0.08, 0.2)
  for (let i = 0; i < 12; i++) part('box', 'plain', CLOTH[(i * 2) % 5], -0.77 + i * 0.14, y + 1.0, 1.08, 0.07, 0.06, 0.2)
  part('box', 'earth', CREAM, 0, y + 1.06, 1.1, 1.8, 0.06, 0.28)
}

/** Closed timber bay on brackets, with its own little roof. */
function oriel({ part, rng, y, city, trim, window }: Front) {
  const wood = city ? '#6a3f28' : pick(rng, ['#8a5a3a', '#7a4630'])
  part('box', 'plain', wood, 0, y + 0.58, 1.17, 0.9, 0.72, 0.34)
  part('solid', 'plain', 0, 0, y + 0.6, 1.17, 0.9, 0.8, 0.34)
  window(part, rng, 0, y + 0.6, 1.34, 0.4, 0.4, trim)
  for (const s of [-1, 1]) {
    part('box', 'plain', CARVED, s * 0.34, y + 0.12, 1.1, 0.06, 0.34, 0.06, 0.7)
    part('box', 'plain', trim, s * 0.45, y + 0.58, 1.34, 0.05, 0.74, 0.04)
  }
  part('box', city ? 'tiles' : 'roof', city ? '#96655a' : '#5d646d', 0, y + 1.03, 1.2, 1.08, 0.06, 0.52, 0.28)
}

/** Painted panel: a sun wheel between clouds, or a pair of eyes in the city. */
function mural({ part, y, city, rng }: Front) {
  const [ground, a, b] = pick(rng, [['#2f5f8a', '#f0c24a', '#f1efe6'], ['#b0503c', '#f1e2b8', '#2f7d8a'], ['#2f7d6a', '#f0c24a', '#cf3329']])
  part('box', 'plain', city ? CARVED : MAROON, 0, y + 0.62, 1.0, 1.36, 0.9, 0.04)
  part('box', 'plain', ground, 0, y + 0.62, 1.012, 1.26, 0.8, 0.04)
  part('disc', 'plain', a, 0, y + 0.64, 1.036, 0.56, 0.56, 1)
  part('disc', 'plain', ground, 0, y + 0.64, 1.039, 0.44, 0.44, 1)
  for (let i = 0; i < 4; i++) part('box', 'plain', a, 0, y + 0.64, 1.041, 0.5, 0.035, 0.006, 0, 0, (i * Math.PI) / 4)
  part('disc', 'plain', b, 0, y + 0.64, 1.046, 0.16, 0.16, 1)
  for (const s of [-1, 1]) {
    for (const [x, h, w] of [[0.44, 0.38, 0.2], [0.52, 0.42, 0.16], [0.36, 0.34, 0.14]]) part('disc', 'plain', b, s * x, y + h, 1.036, w, w * 0.6, 1)
    part('disc', 'plain', a, s * 0.46, y + 0.88, 1.036, 0.1, 0.1, 1)
  }
}

/** Washing strung between two poles under a window. */
function laundry({ part, rng, y, window, trim }: Front) {
  window(part, rng, 0, y + 0.74, 1, 0.46, 0.4, trim)
  for (const s of [-1, 1]) part('box', 'plain', RAIL, s * 0.8, y + 0.42, 1.16, 0.03, 0.03, 0.36)
  part('box', 'plain', '#d8ccb8', 0, y + 0.42, 1.32, 1.62, 0.012, 0.012)
  for (let i = 0; i < 6; i++) {
    const w = 0.14 + rng() * 0.08, h = 0.18 + rng() * 0.16
    part('quad', 'flag', pick(rng, WASH), -0.64 + i * 0.255, y + 0.41 - h / 2, 1.325, w, h, 0.4)
  }
}

/** Creeper in flower spilling down the wall. */
function creeper({ part, rng, y, window, trim }: Front) {
  window(part, rng, 0.42, y + 0.62, 1, 0.3, 0.42, trim)
  const leaf = pick(rng, [['#4d7a40', '#5f8f4a'], ['#55793f', '#6f9a4a']]), bloom = pick(rng, ['#d84a8c', '#e8762c', '#f1efe6', '#b04ac0'])
  for (let i = 0; i < 16; i++) {
    const t = i / 15, x = -0.86 + t * 0.95 + (rng() - 0.5) * 0.12, h = y + 1.06 - t * 0.12 - rng() * (0.72 - t * 0.55), s = 0.17 + rng() * 0.13
    part('foliage', 'plain', leaf[i % 2], x, h, 1.02, s, s * 0.9, 0.16, 0, i)
    if (i % 2) part('foliage', 'plain', bloom, x + 0.04, h - 0.03, 1.1, 0.075, 0.065, 0.06, 0, i)
  }
}

/** Upright timber boards with a balcony-wide window. */
function boards({ part, rng, y, window, trim }: Front) {
  const tones = pick(rng, [['#8a5a3a', '#7d5034', '#966644'], ['#6d5140', '#5f4636', '#7a5c49']])
  for (let i = 0; i < 9; i++) part('box', 'plain', tones[i % 3], -0.88 + i * 0.22, y + 0.6, 1.0, 0.205, 1.1, 0.05)
  for (const h of [0.1, 1.12]) part('box', 'plain', RAIL, 0, y + h, 1.03, 1.98, 0.09, 0.07)
  for (const x of [-0.46, 0.46]) window(part, rng, x, y + 0.62, 1.03, 0.36, 0.42, trim)
}

/** Tall prayer banners hanging the height of the storey. */
function banners({ part, rng, y, window, trim }: Front) {
  window(part, rng, 0, y + 0.62, 1, 0.4, 0.46, trim)
  for (const s of [-1, 1]) {
    part('box', 'plain', RAIL, s * 0.72, y + 1.14, 1.07, 0.34, 0.035, 0.035)
    for (let i = 0; i < 5; i++) part('quad', 'flag', CLOTH[i], s * 0.72, y + 1.02 - i * 0.2, 1.08, 0.27, 0.2, 0.3)
  }
}

/** Market stall: striped awning over crates of fruit and hanging lamps. */
function stall({ part, rng, y, city }: Front) {
  const [a, b] = pick(rng, [['#cf3329', '#f1efe6'], ['#2f7d6a', '#f4e6b8'], ['#2f62c4', '#f1efe6'], ['#e08a2c', '#7a2b25']])
  part('box', 'plain', '#2a1c1a', 0, y + 0.5, 0.995, 1.5, 0.86, 0.03)
  part('box', 'plain', city ? CARVED : WOOD, 0, y + 0.17, 1.14, 1.5, 0.3, 0.26)
  for (let i = 0; i < 4; i++) {
    const x = -0.54 + i * 0.36, c = pick(rng, ['#e8762c', '#c2281f', '#8fb03f', '#efbe2e', '#7a3a86'])
    part('box', 'plain', '#b98a4e', x, y + 0.35, 1.15, 0.31, 0.08, 0.24)
    for (let k = 0; k < 6; k++) part('sphere', 'plain', c, x - 0.09 + (k % 3) * 0.09, y + 0.42, 1.1 + Math.floor(k / 3) * 0.09, 0.09, 0.085, 0.09)
  }
  for (let i = 0; i < 8; i++) {
    part('box', 'plain', i % 2 ? a : b, -0.735 + i * 0.21, y + 1.05, 1.24, 0.21, 0.025, 0.52, 0.3)
    part('box', 'plain', i % 2 ? a : b, -0.735 + i * 0.21, y + 0.92, 1.485, 0.19, 0.11, 0.015)
  }
  part('solid', 'plain', 0, 0, y + 1.05, 1.22, 1.68, 0.12, 0.48)
  for (const s of [-1, 1]) part('sphere', 'lamp', new THREE.Color(1, 0.78, 0.42), s * 0.5, y + 0.83, 1.2, 0.09, 0.12, 0.09)
}

const UPPER = [rabsel, oriel, mural, laundry, creeper, boards, banners]
const STREET = [stall, stall, mural, creeper, banners]
/** Dress one wall of one storey. */
export const dressWall = (front: Front, street: boolean) => pick(front.rng, street ? STREET : UPPER)(front)

const spire = (part: Part, y: number) => {
  part('sphere', 'plain', GOLD, 0, y + 0.05, 0, 0.16, 0.14, 0.16)
  part('cone', 'plain', GOLD, 0, y + 0.22, 0, 0.06, 0.24, 0.06)
}
/** Eight-sided pointed roof for turret storeys. */
export function turretRoof(part: Part, rng: Rng, y: number, city: boolean) {
  const tone = city ? pick(rng, ['#96655a', '#a4705c', '#b07a60']) : pick(rng, ['#5d646d', '#7a4a3a', '#54636b', '#6d5140']), m = city ? 'tiles' : 'roof'
  part('drum', 'plain', city ? CARVED : MAROON, 0, y, 0, 2.24, 0.1, 2.24)
  if (rng() < 0.5) part('peak', m, tone, 0, y + 0.53, 0, 2.56, 0.98, 2.56)
  else {
    // Two tiers, the upper one steeper
    part('peak', m, tone, 0, y + 0.29, 0, 2.6, 0.5, 2.6)
    part('drum', 'plain', CREAM, 0, y + 0.42, 0, 1.12, 0.36, 1.12)
    part('peak', m, tone, 0, y + 0.86, 0, 1.6, 0.56, 1.6)
  }
  solidSlope(part, y + 0.04, 0.9, 2.2, 2.2, true)
  spire(part, y + 1.04)
}
/** The walkway left where a storey steps back. */
export function ledge(part: Part, y: number, city: boolean, trim: string) {
  part('box', 'earth', city ? '#b9aa9a' : '#9a8369', 0, y + 0.02, 0, 1.99, 0.05, 1.99)
  for (const s of [-1, 1]) {
    part('box', 'plain', city ? '#c9b8a4' : trim, 0, y + 0.07, s * 0.97, 2.04, 0.1, 0.07)
    part('box', 'plain', city ? '#c9b8a4' : trim, s * 0.97, y + 0.07, 0, 0.07, 0.1, 2.04)
  }
}
/** Beam ends holding up a storey that juts out over the one below. */
export function brackets(part: Part, y: number, city: boolean) {
  for (const s of [-1, 1]) for (let i = 0; i < 6; i++) {
    const a = -0.9 + i * 0.36
    part('box', 'plain', city ? CARVED : WOOD, a, y - 0.06, s * 1.03, 0.09, 0.1, 0.2)
    part('box', 'plain', city ? CARVED : WOOD, s * 1.03, y - 0.06, a, 0.2, 0.1, 0.09)
  }
}
