import * as THREE from 'three'
import { hash, makeRng, noise2, type Rng } from '../wfc/random'
import type { Box } from '../game/physics'
import { findBridges, bridgeHeight, type Bridge } from '../wfc/bridges'
import { HOUSES, massing } from '../wfc/massing'
import { DIRS } from '../wfc/solver'
import { CELL, STEP, WATER, cellCentre, groundHeight, levelY } from '../wfc/terrain'
import { TILES } from '../wfc/tiles'
import type { Town } from '../wfc/town'
import { walkGraph } from '../wfc/walk'
import { COW, YAK } from './figures'
import * as ktm from './kathmandu'
import type { Part } from './kathmandu'
import type { SettingName, ThemeName } from './themes'
import { buildIsland, type Island } from './island'
import { monastery } from './landmarks'
import type { GeometryName, MaterialName } from './materials'
import { brackets, dressWall, ledge, turretRoof } from './facades'
import { colonnade, gallery, specialRoof } from './variants'

export interface Batch {
  geometry: GeometryName
  material: MaterialName
  /** Thin bars and ropes: they cast no shadow and are left out of distant towns. */
  fine?: boolean
  /** Everything below is sorted by start time. */
  matrices: Float32Array
  pivots: Float32Array
  colors: Float32Array
  starts: Float32Array
}
export interface Village {
  theme: ThemeName
  setting: SettingName
  /** Flat ground outside the town, if there is any, and how far it reaches. */
  ground: number | null
  edge: number
  drop: number
  seed: number
  size: number
  /** Cells across the generated part, for framing the view. */
  span: number
  /** Level at the top of each cell's walls, 0 where there is no land. */
  tops: number[]
  island: Island | null
  levels: Int16Array
  cells: Int16Array
  graph: number[][]
  bridges: Bridge[]
  /** Everything a player can stand on or bump into. */
  solids: Box[]
  batches: Batch[]
  /** Markers over cells that haven't collapsed yet, with the time each one vanishes. */
  ghosts: { x: number; y: number; z: number; until: number }[]
  chimneys: { x: number; y: number; z: number; from: number }[]
  duration: number
  houses: number
}

interface Piece { m: THREE.Matrix4; color: THREE.Color; pivot: THREE.Vector3; start: number }

/** Wall finishes: bare stone, limewash, and a few earth colours. */
const WALLS: [MaterialName, string][] = [
  ['masonry', '#a99d8f'], ['masonry', '#958b81'], ['masonry', '#b8a78f'],
  ['plaster', '#f6efe2'], ['plaster', '#f6efe2'], ['plaster', '#efe5d2'], ['plaster', '#f6efe2'],
  ['plaster', '#d8a35c'], ['plaster', '#b9604a'], ['plaster', '#dba18d'], ['plaster', '#9dbccb'],
  ['masonry', '#a88f7a'], ['plaster', '#e3c98f'], ['plaster', '#a9b79a'], ['plaster', '#c98a6a'],
]
const ROOFS = ['#5d646d', '#4d545d', '#3f7196', '#8d4438', '#4a7a66']
const TRIMS = ['#2f6fa8', '#2c7d68', '#a8432f', '#c08a2c']
const FLAGS = ['#2f62c4', '#f1efe6', '#cf3329', '#2f8f4e', '#efbe2e']
const CREAM = '#fbf4e4', STONE = '#8d8a88', DECK = '#b3a595', RAIL = '#5b3a2a', WOOD = '#5a3424', GOLD = '#e0a832'
const MAROON = '#7a2b25', CHARCOAL = '#2b2426', EARTH = '#9a8369'

const pickOne = <T,>(r: Rng, list: T[]) => list[Math.floor(r() * list.length)]
export const REVEAL = 7

export function buildVillage(town: Town, theme: ThemeName, setting: SettingName): Village {
  const sky = setting === 'Sky'
  const city = theme === 'Kathmandu'
  const { seed, cells, order, fresh } = town, { size, span, levels, landmark } = town.land
  const { styleOf, storeys, tops, clear } = massing(size, seed, levels, cells)
  const bridges = findBridges(size, levels, cells, clear)
  const bridgeEnds = new Set(bridges.flatMap((b) => [`${b.from},${b.dir}`, `${b.to},${(b.dir + 2) % 4}`]))
  const solids: Box[] = []
  const pieces = new Map<string, Piece[]>()
  const chimneys: Village['chimneys'] = []
  const ghosts: Village['ghosts'] = []
  const anchors: { p: THREE.Vector3; start: number }[] = []
  const land = levels.filter((l) => l !== WATER).length
  let houses = 0

  // Re-number the collapse order without the water, so the reveal has no gaps.
  const rank = new Map([...order.keys()].filter((c) => levels[c] !== WATER).sort((a, b) => order[a] - order[b]).map((c, i) => [c, i]))
  // After an edit only the changed cells build themselves; everything else is already there.
  const place = fresh && new Map(fresh.map((c, i) => [c, (i / fresh.length) * Math.min(1.6, 0.25 + fresh.length * 0.03)]))
  const startOf = (c: number) => (place ? place.get(c) ?? -10 : (rank.get(c)! / land) * REVEAL)
  const kindAt = (c: number) => TILES[cells[c]].kind
  const neighbour = (c: number, dir: number) => {
    const x = (c % size) + DIRS[dir][0], z = Math.floor(c / size) + DIRS[dir][1]
    return x < 0 || z < 0 || x >= size || z >= size || levels[z * size + x] === WATER ? -1 : z * size + x
  }
  const euler = new THREE.Euler(), quat = new THREE.Quaternion(), pos = new THREE.Vector3(), scl = new THREE.Vector3()
  const put = (g: GeometryName, m: MaterialName, matrix: THREE.Matrix4, color: THREE.ColorRepresentation, pivot: THREE.Vector3, start: number) => {
    const e = matrix.elements, wide = [0, 4, 8].map((k) => Math.hypot(e[k], e[k + 1], e[k + 2])).sort((a, b) => a - b)[1]
    const key = `${g}|${m}${wide < 0.075 ? '|fine' : ''}`
    if (!pieces.has(key)) pieces.set(key, [])
    pieces.get(key)!.push({ m: matrix, color: new THREE.Color(color), pivot, start })
  }
  /** Returns a function that places parts in a local frame: x right, y up, z outwards. */
  const inFrame = (frame: THREE.Matrix4, pivot: THREE.Vector3, start: number): Part =>
    (g, m, color, x, y, z, w, h, d, rx = 0, ry = 0, rz = 0) => {
      const matrix = new THREE.Matrix4().compose(pos.set(x, y, z), quat.setFromEuler(euler.set(rx, ry, rz)), scl.set(w, h, d)).premultiply(frame)
      if (g !== 'solid') return put(g, m, matrix, color, pivot, start)
      const e = matrix.elements
      const half = (r: number) => (Math.abs(e[r]) + Math.abs(e[4 + r]) + Math.abs(e[8 + r])) / 2
      solids.push({ x0: e[12] - half(0), x1: e[12] + half(0), y0: e[13] - half(1), y1: e[13] + half(1), z0: e[14] - half(2), z1: e[14] + half(2) })
    }

  /** Carved wooden window: dark surround, lattice, painted beam ends under a wide lintel. */
  const windowAt = (part: Part, rng: Rng, x: number, y: number, z: number, w = 0.34, h = 0.46, trim = TRIMS[0]) => {
    if (city) return ktm.latticeWindow(part, rng, x, y, z, w, h)
    const lit = rng() < 0.7 ? new THREE.Color(1, 0.55 + rng() * 0.12, 0.2) : new THREE.Color(0.07, 0.1, 0.14)
    part('trapezoid', 'plain', CHARCOAL, x, y - 0.02, z, w + 0.3, h + 0.18, 0.04)
    part('box', 'plain', WOOD, x, y, z + 0.02, w + 0.1, h + 0.08, 0.06)
    part('box', 'window', lit, x, y, z + 0.035, w, h, 0.05)
    for (const k of [-0.25, 0, 0.25]) part('box', 'plain', WOOD, x + k * w, y, z + 0.062, k ? 0.018 : 0.035, h, 0.02)
    for (const k of [-0.36, -0.22, -0.08, 0.14]) part('box', 'plain', WOOD, x, y + k * h, z + 0.062, w, k === -0.08 ? 0.035 : 0.016, 0.02)
    part('box', 'plain', trim, x, y - h / 2 - 0.05, z + 0.05, w + 0.14, 0.05, 0.1)
    const top = y + h / 2, wide = w + 0.34
    part('box', 'plain', trim, x, top + 0.06, z + 0.045, wide - 0.08, 0.05, 0.09)
    const ends = Math.round(wide / 0.1)
    for (let i = 0; i < ends; i++)
      part('box', 'plain', FLAGS[(i * 2) % 5], x + ((i + 0.5) / ends - 0.5) * (wide - 0.06), top + 0.105, z + 0.065, 0.045, 0.04, 0.13)
    part('box', 'earth', CREAM, x, top + 0.145, z + 0.075, wide, 0.04, 0.17)
  }
  const doorAt = (part: Part, rng: Rng, x: number, floor: number, z: number, trim = TRIMS[0]) => {
    if (city) return ktm.carvedDoor(part, rng, x, floor, z)
    part('trapezoid', 'plain', CHARCOAL, x, floor + 0.42, z, 0.72, 0.86, 0.04)
    part('box', 'plain', trim, x, floor + 0.4, z + 0.01, 0.48, 0.8, 0.06)
    part('box', 'plain', '#7b2f27', x, floor + 0.37, z + 0.03, 0.36, 0.72, 0.05)
    // Cloth door curtain with a blue border
    part('box', 'plain', CREAM, x, floor + 0.6, z + 0.065, 0.36, 0.26, 0.015)
    part('box', 'plain', '#2f62a8', x, floor + 0.485, z + 0.07, 0.36, 0.035, 0.015)
    part('box', 'plain', '#2f62a8', x, floor + 0.61, z + 0.074, 0.1, 0.1, 0.01, 0, 0, Math.PI / 4)
    for (let i = 0; i < 7; i++) part('box', 'plain', FLAGS[(i * 2) % 5], x - 0.3 + i * 0.1, floor + 0.86, z + 0.06, 0.05, 0.045, 0.13)
    part('box', 'earth', CREAM, x, floor + 0.905, z + 0.08, 0.76, 0.045, 0.19)
    part('box', 'plain', STONE, x, floor + 0.04, z + 0.12, 0.56, 0.08, 0.24)
    if (rng() < 0.6) part('sphere', 'lamp', new THREE.Color(1, 0.8, 0.45), x + 0.42, floor + 0.7, z + 0.09, 0.1, 0.12, 0.1)
  }
  /** A row of prayer wheels in a wooden frame. */
  const wheels = (part: Part, y: number) => {
    part('box', 'plain', MAROON, 0, y + 0.4, 1.0, 1.5, 0.6, 0.06)
    part('box', 'earth', CREAM, 0, y + 0.74, 1.09, 1.64, 0.06, 0.28)
    part('box', 'plain', RAIL, 0, y + 0.12, 1.08, 1.5, 0.05, 0.2)
    for (let i = 0; i < 5; i++) {
      part('cylinder', 'plain', GOLD, -0.58 + i * 0.29, y + 0.42, 1.1, 0.19, 0.38, 0.19)
      for (const k of [0.27, 0.57]) part('cylinder', 'plain', i % 2 ? '#2f62a8' : '#a8342a', -0.58 + i * 0.29, y + k, 1.1, 0.205, 0.05, 0.205)
    }
  }
  const juniper = (part: Part, rng: Rng, x: number, y: number, z: number, s: number) => {
    if (city) return ktm.potted(part, rng, x, y, z, s)
    for (let i = 0; i < 3; i++) part('cone', 'needles', pickOne(rng, ['#3f6a50', '#4b7758']), x, y + (0.24 + i * 0.2) * s, z, (0.52 - i * 0.13) * s, 0.42 * s, (0.52 - i * 0.13) * s, 0, i)
  }
  /** Shallow slate or tin roof, ridge along x, held down with stones. */
  const pitched = (part: Part, rng: Rng, color: string, y: number, rise: number, joinedL = false, joinedR = false) => {
    const over = 0.16, D = 1 + over, l = joinedL ? -1 : -1.08, r = joinedR ? 1 : 1.08
    const L = Math.hypot(rise, D), tilt = Math.atan2(rise, D)
    for (const s of [1, -1])
      part('box', 'roof', color, (l + r) / 2, y + rise / 2 - 0.02, (s * D) / 2, r - l, 0.07, L + 0.04, s * tilt)
    part('box', 'earth', color, (l + r) / 2, y + rise + 0.03, 0, r - l, 0.07, 0.16)
    ktm.solidSlope(part, y - 0.02, rise + 0.08, r - l, D * 2, false, (l + r) / 2)
    for (let i = 0; i < 6; i++) {
      const k = 0.15 + rng() * 0.75
      part('foliage', 'earth', STONE, l + 0.15 + rng() * (r - l - 0.3), y + rise * (1 - k) + 0.05, (rng() < 0.5 ? 1 : -1) * D * k, 0.15, 0.09, 0.13, 0, rng() * 6)
    }
  }
  /** Flat earthen roof with a banded parapet, firewood drying on the edge and corner flags. */
  const flat = (part: Part, rng: Rng, y: number, size = CELL, joinedL = false, joinedR = false, joinedFront = false) => {
    const e = size / 2
    part('box', 'earth', EARTH, 0, y + 0.03, 0, size - 0.02, 0.06, size - 0.02)
    const sides: [number, number, number, number][] = [[0, -e, size + 0.06, 0.14]]
    if (!joinedFront) sides.push([0, e, size + 0.06, 0.14])
    if (!joinedL) sides.push([-e, 0, 0.14, size + 0.06])
    if (!joinedR) sides.push([e, 0, 0.14, size + 0.06])
    for (const [x, z, w, d] of sides) {
      part('solid', 'plain', 0, x * 0.965, y + 0.12, z * 0.965, w, 0.25, d)
      part('box', 'plain', MAROON, x * 0.965, y + 0.09, z * 0.965, w - 0.02, 0.2, d)
      part('box', 'earth', CREAM, x * 0.965, y + 0.215, z * 0.965, w + 0.05, 0.06, d + 0.07)
    }
    if (rng() < 0.55) {
      const z = -e * 0.965
      for (let i = 0; i < 11; i++) for (let k = 0; k < 2; k++)
        part('cylinder', 'plain', pickOne(rng, ['#8a6242', '#74502f', '#9b7450']), -e * 0.72 + i * 0.13 * e + (k % 2) * 0.05, y + 0.29 + k * 0.09, z, 0.09, 0.22, 0.09, Math.PI / 2)
    }
    if (rng() < 0.5) {
      const x = (joinedL || (!joinedR && rng() < 0.5) ? 1 : -1) * e * 0.9, z = e * 0.9
      part('cylinder', 'plain', RAIL, x, y + 0.7, z, 0.035, 1.3, 0.035)
      for (let i = 0; i < 4; i++) part('quad', 'flag', FLAGS[i], x + 0.1, y + 1.24 - i * 0.17, z, 0.19, 0.16, 0.19)
    }
    if (rng() < 0.25) part('cylinder', 'plain', '#a9793f', -0.3, y + 0.16, 0.25, 0.4, 0.2, 0.4)
  }

  for (let c = 0; c < cells.length; c++) {
    const level = levels[c]
    if (level === WATER) continue
    const tile = TILES[cells[c]], { kind } = tile
    const origin = new THREE.Vector3(cellCentre(c % size, size), levelY(level), cellCentre(Math.floor(c / size), size))
    const start = startOf(c)
    const rng = makeRng(hash(seed, c, 5)), style = makeRng(hash(seed, styleOf(c), 11))
    const lowest = Math.min(...[0, 1, 2, 3].map((d) => { const n = neighbour(c, d); return n < 0 ? 0 : levels[n] }))
    const modern = city && style() < 0.45
    const own = pickOne(style, city ? (modern ? ktm.PAINTED : ktm.BRICK) : WALLS), roofColor = pickOne(style, ROOFS), trim = pickOne(style, TRIMS)
    // Neighbouring columns often share paint, so storeys read as bigger buildings.
    const block = hash(seed, Math.floor((c % size) / 2), Math.floor(Math.floor(c / size) / 2), 31)
    const paint = HOUSES.includes(kind) && style() < 0.6 ? own : (city ? (block % 7 < 3 ? ktm.PAINTED : ktm.BRICK) : WALLS)[block % (city ? 4 : WALLS.length)]
    const top = tops[c]

    const base = origin.clone().setY(levelY(Math.max(1, Math.min(level, lowest + 1))))
    const world = inFrame(new THREE.Matrix4().makeTranslation(origin.x, 0, origin.z), base, start)
    const quarter = (r: number) => inFrame(new THREE.Matrix4().makeRotationY((-r * Math.PI) / 2).setPosition(origin), origin, start + 0.2)
    const turned = quarter(tile.rot)
    const passage = kind === 'arch'
    const wallTop = levelY(passage ? level : top)
    // A house with room around it may change shape on its top floor: stepped back, jutting out, or an eight-sided turret.
    const free = (kind === 'house' ? top - level >= 2 : kind === 'cap' && top >= 2) && [0, 1, 2, 3].every((d) => { const n = neighbour(c, d); return n < 0 || tops[n] <= top })
    const abreast = [0, 1, 2, 3].filter((d) => { const n = neighbour(c, d); return n >= 0 && tops[n] === top }).length
    const chance = makeRng(hash(seed, c, 71)), roll = chance()
    // Only a floor with nothing beside it has room to jut out.
    const form = !free || abreast > 2 ? null : roll < 0.24 ? 'inset' : roll < 0.44 ? (abreast ? null : 'jetty') : roll < 0.72 ? 'turret' : null
    const wide = form === 'inset' ? 0.8 : form === 'jetty' ? 1.1 : form ? 0.96 : 1, upperY = levelY(top - 1)
    const shrink = new THREE.Matrix4().makeScale(wide, 1, wide)
    if (form) {
      world('solid', 'plain', 0, 0, (upperY - 1.4) / 2, 0, CELL, upperY + 1.4, CELL)
      world('solid', 'plain', 0, 0, (upperY + wallTop) / 2, 0, CELL * wide, wallTop - upperY, CELL * wide)
    } else world('solid', 'plain', 0, 0, (wallTop - 1.4) / 2, 0, CELL, wallTop + 1.4, CELL)

    // The column: stone quay in the lake, then painted storeys.
    const quay = levelY(1), deep = sky ? 0.1 : 1.4
    world('box', city ? 'brick' : 'masonry', city ? '#c08a72' : STONE, 0, (quay - deep) / 2, 0, CELL, quay + deep, CELL)
    if (!city && !sky) world('plate', 'foam', '#d9f3ee', 0, 0.03, 0, 2.5, 1, 2.5)
    const columnTop = form && kind === 'cap' ? upperY : origin.y
    if (level > 1 && columnTop > quay) world('box', paint[0], paint[1], 0, (quay + columnTop) / 2, 0, CELL - 0.004, columnTop - quay, CELL - 0.004)
    const upper = form && chance() < 0.55 ? pickOne(chance, city ? (modern ? ktm.BRICK : ktm.PAINTED) : [['plain', '#8a5a3a'], ['masonry', STONE], ['plaster', CREAM], ['plaster', '#b0503c']] as typeof WALLS) : kind === 'cap' ? paint : own
    if ((top > level || form) && !passage) {
      const mid = form ? upperY : levelY(top)
      if (mid > origin.y) world('box', own[0], own[1], 0, (origin.y + mid) / 2, 0, CELL - 0.004, mid - origin.y, CELL - 0.004)
      if (form) {
        const w = form === 'turret' ? 2.08 : CELL * wide - 0.004
        world(form === 'turret' ? 'drum' : 'box', upper[0], upper[1], 0, (upperY + levelY(top)) / 2, 0, w, levelY(top) - upperY, w)
        if (form === 'jetty') brackets(world, upperY, city)
        else ledge(world, upperY, city, trim)
      }
    }
    if (form !== 'turret' || kind !== 'cap') { const w = (kind === 'cap' ? wide : 1) * CELL + 0.07; world('box', 'plain', city ? (modern ? CREAM : ktm.CARVED) : top > level ? trim : RAIL, 0, origin.y - 0.05, 0, w, 0.1, w) }
    for (let k = Math.max(2, lowest + 1); k < top; k++) if (k !== level)
      world('box', 'plain', city ? '#e6d6bd' : k % 2 ? trim : CREAM, 0, levelY(k) - 0.03, 0, CELL + 0.03, 0.06, CELL + 0.03)
    ghosts.push({ x: origin.x, y: origin.y + 0.5, z: origin.z, until: start })

    // Windows, arches, lamps and balconies on every wall that shows.
    for (let dir = 0; dir < 4; dir++) {
      const n = neighbour(c, dir)
      const outward = new THREE.Matrix4().makeRotationY(Math.PI - (dir * Math.PI) / 2).setPosition(origin.x, 0, origin.z)
      const plainWall = inFrame(outward, base, start + 0.12), upperWall = form ? inFrame(outward.clone().multiply(shrink), base, start + 0.16) : plainWall
      const facade = plainWall
      const nTile = n < 0 ? null : TILES[cells[n]]
      const hidden = n < 0 ? 0 : tops[n]
      const roofed = nTile && [...HOUSES, 'chorten', ...(city ? ['cap'] : [])].includes(nTile.kind)
      const stairBelow = nTile?.edges[(dir + 2) % 4] === 'up'
      for (let k = hidden; k < top; k++) {
        const y = k === 0 ? 0 : levelY(k), facade = k === top - 1 ? upperWall : plainWall
        if (k === 0) {
          if (city) {
            if (n < 0 && !sky && rng() < 0.6) ktm.shopfront(facade, rng)
          } else if (!sky && rng() < 0.42) {
            facade('box', 'plain', '#22333c', 0, 0.2, 0.985, 0.8, 0.44, 0.05)
            facade('disc', 'plain', '#22333c', 0, 0.38, 1.0, 0.8, 0.56, 1)
          }
          continue
        }
        if (k === hidden && (roofed || stairBelow)) continue
        if (k === level && (tile.edges[dir] === 'door' || (passage && tile.edges[dir] === 'path'))) continue
        const r = rng()
        const walk = k === hidden && !!nTile && ['yard', 'straight', 'corner', 'end'].includes(nTile.kind)
        if (form === 'turret' && k === top - 1) { windowAt(facade, rng, 0, y + 0.62, 1, 0.38, 0.5, trim); continue }
        if (!passage && (walk ? r > 0.62 : k > hidden && k > 1 && r > 0.72) && rng() < 0.75) {
          dressWall({ part: facade, rng, y, city, trim, window: windowAt }, walk)
          continue
        }
        // Whole-width galleries on walls that look out over lower roofs
        if (k > hidden && k > 1 && !passage && rng() < 0.17) {
          if (modern && rng() < 0.6) colonnade(facade, y)
          else gallery(facade, y, city, trim)
          for (const x of [-0.45, 0.45]) windowAt(facade, rng, x, y + 0.6, 1, 0.28, 0.42, trim)
          continue
        }
        if (k === hidden && nTile && ['yard', 'straight', 'corner', 'end'].includes(nTile.kind) && r < 0.35) r < 0.1 ? wheels(facade, y) : doorAt(facade, rng, 0, y, 1, trim)
        else if (city && r > 0.78 && k > hidden && !modern) ktm.bayWindow(facade, rng, y + 0.64, 1)
        else if (r < 0.42) windowAt(facade, rng, 0, y + 0.62, 1, 0.42, 0.46, trim)
        else if (r < 0.8) for (const x of [-0.45, 0.45]) windowAt(facade, rng, x, y + 0.62, 1, 0.28, 0.42, trim)
        else if (k === hidden) windowAt(facade, rng, 0, y + 0.62, 1, 0.42, 0.46, trim)
        else {
          facade('solid', 'plain', 0, 0, y + 0.06, 1.17, 1.1, 0.08, 0.36)
          facade('box', 'plain', RAIL, 0, y + 0.06, 1.17, 1.1, 0.08, 0.36)
          for (let i = 0; i < 6; i++) facade('box', 'plain', RAIL, -0.5 + i * 0.2, y + 0.26, 1.32, 0.03, 0.36, 0.03)
          for (const s of [-1, 1]) facade('box', 'plain', RAIL, s * 0.52, y + 0.43, 1.16, 0.03, 0.035, 0.34)
          facade('box', 'plain', RAIL, 0, y + 0.44, 1.33, 1.08, 0.04, 0.04)
          windowAt(facade, rng, 0, y + 0.6, 1, 0.5, 0.66, trim)
        }
      }
      // Railings wherever an open deck ends in a drop.
      const drop = n < 0 || levels[n] < level
      if (drop && ![...HOUSES, 'cap', 'landmark'].includes(kind) && tile.edges[dir] !== 'path' && !bridgeEnds.has(`${c},${dir}`)) {
        facade('solid', 'plain', 0, 0, origin.y + 0.16, 0.93, 1.9, city ? 0.3 : 0.4, city ? 0.12 : 0.05)
        if (city) {
          facade('box', 'brick', '#c08a72', 0, origin.y + 0.13, 0.93, 1.9, 0.26, 0.12)
          facade('box', 'plain', '#c9b8a4', 0, origin.y + 0.28, 0.93, 1.96, 0.05, 0.18)
          continue
        }
        for (let i = 0; i < 5; i++) facade('box', 'plain', RAIL, -0.9 + i * 0.45, origin.y + 0.18, 0.93, 0.035, 0.36, 0.035)
        for (const h of [0.2, 0.36]) facade('box', 'plain', RAIL, 0, origin.y + h, 0.93, 1.86, 0.03, 0.03)
      }
    }

    const roofY = (top - level) * STEP
    const chimney = (y: number) => {
      if (rng() > 0.45) return
      const x = -0.5, z = -0.3
      turned('box', 'masonry', STONE, x, y + 0.2, z, 0.26, 0.4, 0.26)
      turned('box', 'earth', EARTH, x, y + 0.42, z, 0.36, 0.05, 0.36)
      const p = new THREE.Vector3(x, y + 0.5, z).applyMatrix4(new THREE.Matrix4().makeRotationY((-tile.rot * Math.PI) / 2).setPosition(origin))
      chimneys.push({ x: p.x, y: p.y, z: p.z, from: start + 1 })
    }
    const deck = () => turned('box', 'path', city ? '#b9a08c' : DECK, 0, 0.012, 0, CELL - 0.02, 0.03, CELL - 0.02)

    const face = (f: number) => inFrame(new THREE.Matrix4().makeRotationY((f * Math.PI) / 2 - (tile.rot * Math.PI) / 2).setPosition(origin), origin, start + 0.25)

    // Roof parts follow the size of the floor beneath them.
    const crown = form ? inFrame(new THREE.Matrix4().makeRotationY((-tile.rot * Math.PI) / 2).setPosition(origin).multiply(shrink), origin, start + 0.2) : turned
    const crownFace = form ? (f: number) => inFrame(new THREE.Matrix4().makeRotationY((f * Math.PI) / 2 - (tile.rot * Math.PI) / 2).setPosition(origin).multiply(shrink), origin, start + 0.25) : face
    const special = (y: number, chance: number) => {
      if (rng() >= chance) return false
      specialRoof({ part: crown, face: crownFace, rng, y, wall: form ? upper : kind === 'cap' ? paint : own, trim, window: windowAt }, city)
      return true
    }

    switch (kind) {
      case 'cap':
        if (form === 'turret') { turretRoof(crown, rng, 0, city); break }
        if (special(0, 0.5)) break
        if (city) {
          if (upper[0] === 'plaster' || rng() < 0.3) ktm.rooftop(crown, rng, 0, upper[1])
          else {
            crown('gable', upper[0], upper[1], 0, 0, 0, 1.99, 0.6, 1.99)
            ktm.tileRoof(crown, pickOne(rng, ktm.TILE_ROOFS), 0, 0.76)
          }
        } else if (rng() < 0.74) flat(crown, rng, 0)
        else {
          crown('gable', upper[0], upper[1], 0, 0, 0, 1.99, 0.42, 1.99)
          pitched(crown, rng, roofColor, 0, 0.5)
        }
        break
      case 'landmark': {
        deck()
        if (c !== landmark[0]) break
        houses++
        const across = Math.sqrt(landmark.length), last = Math.max(...landmark.map(startOf))
        const middle = origin.clone().add(new THREE.Vector3(across - 1, 0, across - 1)), when = last + 0.3
        // Existing temple and stupa designs, scaled to fill the whole square.
        const scaled = (k: number) => (f: number) => inFrame(new THREE.Matrix4().makeRotationY((f * Math.PI) / 2).setPosition(middle).multiply(new THREE.Matrix4().makeScale(k, k, k)), middle, when)
        let h: number
        if (!city) h = monastery(scaled(1)(0), scaled(1), rng, across * CELL - 0.5, windowAt, doorAt)
        else if (hash(seed, 99) % 5 < 3) h = ktm.temple(scaled(across * 0.88)(0), scaled(across * 0.88), rng, 5) * across * 0.88
        else h = ktm.stupa(scaled(across)(0), scaled(across)) * across
        anchors.push({ p: middle.clone().setY(middle.y + h), start: when })
        break
      }
      case 'ell': {
        houses++
        const across = quarter(tile.rot + 1)
        if (modern) {
          ktm.rooftop(turned, rng, roofY, CREAM, false, true)
        } else if (city) {
          const tiles = pickOne(style, ktm.TILE_ROOFS)
          for (const side of [turned, across]) {
            side('gable', own[0], own[1], 0, roofY, 0, 1.99, 0.6, 1.99)
            ktm.tileRoof(side, tiles, roofY, 0.76, false, true)
          }
        } else if (style() < 0.68) flat(turned, rng, roofY, CELL, false, true, true)
        else for (const side of [turned, across]) {
          side('gable', own[0], own[1], 0, roofY, 0, 1.99, 0.46, 1.99)
          pitched(side, rng, roofColor, roofY, 0.54, false, true)
        }
        break
      }
      case 'arch': {
        houses++
        deck()
        const [m, col] = own
        turned('archway', m, col, 0, 0, 0, 0.998, 1, 0.998)
        turned('box', m, col, 0, STEP * 1.5, 0, CELL - 0.004, STEP, CELL - 0.004)
        for (const s of [-1, 1]) turned('solid', 'plain', 0, s * 0.76, STEP / 2, 0, 0.48, STEP, CELL)
        turned('solid', 'plain', 0, 0, STEP * 1.5 - 0.06, 0, CELL, STEP + 0.12, CELL)
        for (const s of [-1, 1]) {
          // Keystones and a lantern over each mouth of the passage
          for (let i = 0; i < 7; i++) {
            const a = Math.PI * ((i + 0.5) / 7)
            turned('box', 'plain', city ? ktm.CARVED : trim, Math.cos(a) * 0.55, 0.62 + Math.sin(a) * 0.55, s, 0.29, 0.12, 0.06, 0, 0, a - Math.PI / 2)
          }
          turned('sphere', 'lamp', new THREE.Color(1, 0.8, 0.45), 0, 1.0, s * 0.8, 0.1, 0.13, 0.1)
        }
        if (special(roofY, 0.45)) break
        if (modern) ktm.rooftop(turned, rng, roofY, CREAM)
        else if (city) {
          turned('gable', own[0], own[1], 0, roofY, 0, 1.99, 0.6, 1.99)
          ktm.tileRoof(turned, pickOne(style, ktm.TILE_ROOFS), roofY, 0.76)
        } else flat(turned, rng, roofY)
        break
      }
      case 'house': case 'longL': case 'longR': {
        if (kind !== 'longR') houses++
        const joinedL = kind === 'longR', joinedR = kind === 'longL'
        if (form === 'turret') turretRoof(crown, rng, roofY, city)
        else if (kind === 'house' && special(roofY, 0.6)) { /* done */ }
        else if (modern) ktm.rooftop(crown, rng, roofY, CREAM, joinedL, joinedR)
        else if (city) {
          crown('gable', upper[0], upper[1], 0, roofY, 0, 1.99, 0.6, 1.99)
          ktm.tileRoof(crown, pickOne(style, ktm.TILE_ROOFS), roofY, 0.76, joinedL, joinedR)
        } else if (style() < 0.68) {
          flat(crown, rng, roofY, CELL, joinedL, joinedR)
          if (!joinedL) chimney(roofY + 0.05)
        } else {
          crown('gable', upper[0], upper[1], 0, roofY, 0, 1.99, 0.46, 1.99)
          pitched(crown, rng, roofColor, roofY, 0.54, joinedL, joinedR)
        }
        doorAt(turned, rng, kind === 'house' ? -0.4 : 0, 0, 1, trim)
        windowAt(turned, rng, kind === 'house' ? 0.48 : 0.66, 0.62, 1, 0.3, 0.42, trim)
        break
      }
      case 'tower': {
        houses++
        if (city) {
          deck()
          const h = ktm.temple(turned, face, rng, Math.min(4, storeys(c)))
          anchors.push({ p: origin.clone().setY(origin.y + h), start })
          break
        }
        // Monastery tower: tapering whitewashed storeys under a maroon frieze.
        const n = storeys(c), h = n * STEP
        deck()
        for (let k = 0; k < n; k++) {
          const w = 1.76 - k * 0.12
          turned('solid', 'plain', 0, 0, (k + 0.5) * STEP, 0, w, STEP, w)
          turned('box', 'plaster', k === n - 1 ? '#b0503c' : '#f6efe2', 0, (k + 0.5) * STEP, 0, w, STEP, w)
          turned('box', 'plain', trim, 0, (k + 1) * STEP - 0.03, 0, w + 0.07, 0.07, w + 0.07)
          for (let f = 0; f < 4; f++) {
            if (k === 0 && f === 0) doorAt(face(f), rng, 0, 0, w / 2, trim)
            else windowAt(face(f), rng, 0, k * STEP + 0.6, w / 2, 0.4, 0.46, trim)
          }
        }
        const roof = 1.76 - (n - 1) * 0.12
        flat(turned, () => 0.99, h, roof)
        turned('cylinder', 'plain', GOLD, 0, h + 0.34, 0, 0.3, 0.6, 0.3)
        for (const k of [0.2, 0.42]) turned('cylinder', 'plain', MAROON, 0, h + k, 0, 0.33, 0.05, 0.33)
        turned('dome', 'plain', GOLD, 0, h + 0.63, 0, 0.4, 0.26, 0.4)
        turned('cone', 'plain', GOLD, 0, h + 0.86, 0, 0.09, 0.3, 0.09)
        anchors.push({ p: origin.clone().setY(origin.y + h + 0.95), start })
        break
      }
      case 'garden':
      case 'yaks':
        if (city) {
          deck()
          if (kind === 'garden') for (let i = 0; i < 9; i++) ktm.potted(turned, rng, (i % 3 - 1) * 0.55, 0.03, (Math.floor(i / 3) - 1) * 0.55, 0.7 + rng() * 0.3)
          else {
            const at = inFrame(new THREE.Matrix4().makeRotationY(rng() * 6.28).setPosition(origin.x, origin.y + 0.04, origin.z).multiply(new THREE.Matrix4().makeScale(1.2, 1.2, 1.2)), origin, start + 0.3)
            const coat = rng()
            for (const b of COW) at(b.g, 'plain', b.color[Math.floor(coat * b.color.length)], ...b.at, ...b.size)
          }
          break
        }
        // Dry-stone walled plot: barley, or grazing for yaks.
        turned('box', 'earth', kind === 'garden' ? '#6b5138' : '#8d9a5b', 0, 0.02, 0, 1.96, 0.05, 1.96)
        for (const s of [-1, 1]) {
          turned('solid', 'plain', 0, s * 0.92, 0.14, 0, 0.15, 0.28, 1.98)
          turned('solid', 'plain', 0, 0, 0.14, s * 0.92, 1.98, 0.28, 0.15)
          turned('box', 'masonry', STONE, s * 0.92, 0.14, 0, 0.15, 0.28, 1.98)
          turned('box', 'masonry', STONE, 0, 0.14, s * 0.92, 1.98, 0.28, 0.15)
        }
        if (kind === 'garden') {
          for (let i = 0; i < 6; i++) turned('box', 'plain', i % 2 ? '#7fa353' : '#92ad5a', 0, 0.09, -0.65 + i * 0.26, 1.5, 0.13, 0.11)
        } else for (const [x, z] of rng() < 0.6 ? [[-0.38, -0.3], [0.38, 0.32]] : [[0, 0]]) {
          const herd = new THREE.Matrix4().makeRotationY(rng() * 6.28).setPosition(origin.x + x, origin.y + 0.04, origin.z + z)
          herd.multiply(new THREE.Matrix4().makeScale(1.25, 1.25, 1.25))
          const yak = inFrame(herd, origin, start + 0.3), coat = Math.floor(rng() * 4)
          for (const b of YAK) if (!b.load) yak(b.g, 'plain', b.color[coat % b.color.length], ...b.at, ...b.size)
        }
        break
      case 'flagpole':
        deck()
        if (city) {
          anchors.push({ p: origin.clone().setY(origin.y + ktm.pillar(turned)), start })
          break
        }
        turned('cylinder', 'masonry', STONE, 0, 0.14, 0, 0.7, 0.28, 0.7)
        turned('solid', 'plain', 0, 0, 0.14, 0, 0.62, 0.28, 0.62)
        turned('cylinder', 'plain', RAIL, 0, 1.7, 0, 0.06, 3.4, 0.06)
        for (let i = 0; i < 9; i++) turned('quad', 'flag', FLAGS[i % 5], 0.17, 3.2 - i * 0.29, 0, 0.3, 0.28, 0.34)
        anchors.push({ p: origin.clone().setY(origin.y + 3.3), start })
        break
      case 'yard':
        deck()
        if (rng() < 0.5) juniper(turned, rng, 0.6, 0.02, -0.6, 1.2)
        if (rng() < 0.6) {
          turned('box', 'plain', WOOD, -0.4, 0.22, 0.45, 0.8, 0.05, 0.24)
          for (const s of [-1, 1]) turned('box', 'plain', RAIL, -0.4 + s * 0.32, 0.11, 0.45, 0.05, 0.2, 0.2)
        }
        break
      default: {
        deck()
        const stairs = kind === 'stairs' || kind === 'stairsE' || kind === 'stairsW'
        if (stairs) {
          const steps = 7
          for (let i = 0; i < steps; i++) {
            const h = ((i + 1) / steps) * STEP, z0 = -i / steps
            turned('solid', 'plain', 0, 0, h / 2, (z0 - 1) / 2, 0.84, h, z0 + 1)
            turned('box', 'plain', i % 2 ? '#b9aaa0' : '#c7b9ad', 0, h / 2, (z0 - 1) / 2, 0.84, h, z0 + 1)
          }
          for (const s of [-1, 1]) {
            const L = Math.hypot(1, STEP)
            turned('box', 'plain', RAIL, s * 0.44, STEP / 2 + 0.36, -0.5, 0.035, 0.035, L, Math.atan2(STEP, 1))
            for (const k of [0.05, 0.5, 0.95]) turned('box', 'plain', RAIL, s * 0.44, k * STEP + 0.18, -k, 0.035, 0.36, 0.035)
          }
        }
        if (kind === 'chorten' && city) {
          anchors.push({ p: origin.clone().setY(origin.y + ktm.stupa(turned, face)), start })
        } else if (kind === 'chorten') {
          let h = 0
          for (const [w, t] of [[1.0, 0.16], [0.82, 0.13], [0.66, 0.13]]) { turned('box', 'plain', CREAM, 0, h + t / 2, 0, w, t, w); h += t }
          turned('dome', 'plain', CREAM, 0, h, 0, 0.6, 0.76, 0.6)
          turned('solid', 'plain', 0, 0, h / 2, 0, 0.8, h, 0.8)
          turned('solid', 'plain', 0, 0, h + 0.2, 0, 0.5, 0.4, 0.5)
          turned('box', 'plain', GOLD, 0, h + 0.44, 0, 0.24, 0.18, 0.24)
          for (const s of [-1, 1]) for (const e of [-1, 1]) turned('box', 'plain', '#1d2c55', e * 0.055, h + 0.46, s * 0.122, 0.055, 0.03, 0.01)
          turned('cone', 'plain', GOLD, 0, h + 0.78, 0, 0.22, 0.52, 0.22)
          anchors.push({ p: origin.clone().setY(origin.y + h + 1), start })
        }
        if (!stairs && kind !== 'chorten' && rng() < 0.22) juniper(turned, rng, 0.74, 0.02, 0.74, 0.8)
      }
    }
  }

  const wild = makeRng(77)
  if (city && !sky) {
    // The rest of the city spreads over the valley floor.
    const half = (size * CELL) / 2, placed: [number, number][] = []
    for (let i = 0; i < 2600 && placed.length < 330; i++) {
      const a = wild() * Math.PI * 2, r = half * 1.05 + Math.pow(wild(), 1.4) * (88 - half)
      const x = Math.sin(a) * r, z = Math.cos(a) * r
      if (Math.max(Math.abs(x), Math.abs(z)) < half + 1.5 || placed.some(([px, pz]) => Math.hypot(px - x, pz - z) < 3.7)) continue
      if (r > half * 1.4 && Math.abs(a - 0.27) < 0.5) continue
      if (noise2(x / 14, z / 14, 5) < -0.25) continue
      placed.push([x, z])
      const root = new THREE.Vector3(x, 0, z)
      const house = inFrame(new THREE.Matrix4().setPosition(root), root, -10)
      ktm.cityHouse(house, wild)
      if (wild() < 0.5) for (const [m, col, y, w, h] of [['plain', WOOD, 0.3, 0.12, 0.7], ['plain', '#4f8544', 1, 1.1, 1.1]] as [MaterialName, string, number, number, number][])
        put(w < 1 ? 'cylinder' : 'foliage', m, new THREE.Matrix4().compose(new THREE.Vector3(x + 1.9, y, z + 1.6), quat.identity(), scl.set(w, h, w)), col, root, -10)
    }
  }
  // Trees along the far shore: firs in the mountains, round broadleaves in the valley.
  for (let i = 0; i < (sky ? 0 : 4200); i++) {
    const a = wild() * Math.PI * 2, r = 92 + wild() * 85, s = 1.6 + wild() * 1.5, turn = wild() * 6
    const x = Math.sin(a) * r, z = Math.cos(a) * r, y = groundHeight(x, z), green = pickOne(wild, ['#2f5f55', '#3a6d5a', '#28524f'])
    if (y < 0.5 || y > 17 || noise2(x / 16, z / 16, 3) + wild() * 0.35 < 0.1) continue
    const root = new THREE.Vector3(x, y, z)
    if (city) {
      const leaf = pickOne(wild, ['#3c6340', '#4f7646', '#31573c'])
      for (let k = 0; k < 4; k++) {
        const t = turn + k * 2.1, w = s * (0.75 + wild() * 0.35), off = k ? s * 0.42 : 0
        put('foliage', 'plain', new THREE.Matrix4().compose(new THREE.Vector3(x + Math.cos(t) * off, y + s * (k ? 0.45 : 0.85), z + Math.sin(t) * off), quat.setFromEuler(euler.set(t, turn, 0)), scl.set(w, w * 0.85, w)), leaf, root, -10)
      }
      continue
    }
    for (let k = 0; k < 3; k++)
      put('cone', 'needles', new THREE.Matrix4().compose(new THREE.Vector3(x, y + (0.5 + k * 0.5) * s, z), quat.setFromEuler(euler.set(0, turn + k, 0)), scl.set((1.15 - k * 0.27) * s, 0.8 * s, (1.15 - k * 0.27) * s)), green, root, -10)
  }

  // Floating islands: rock below, and a grassy rim with bushes, firs and boulders.
  const island = sky && land ? buildIsland(size, levels, seed) : null
  if (island) {
    solids.push(...island.solids)
    const r = makeRng(hash(seed, 61)), taken: THREE.Vector3[] = []
    for (const spot of island.rim) {
      if (r() > 0.2 || taken.some((t) => Math.hypot(t.x - spot.x, t.z - spot.z) < 1)) continue
      const root = new THREE.Vector3(spot.x, spot.y - 0.03, spot.z), kind = r(), s = 0.5 + r() * 0.5
      taken.push(root)
      const add = (g: GeometryName, m: MaterialName, col: string, y: number, w: number, h: number) =>
        put(g, m, new THREE.Matrix4().compose(new THREE.Vector3(root.x, root.y + y, root.z), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), r() * 6), new THREE.Vector3(w, h, w)), col, root, -10)
      if (kind < 0.45) add('foliage', 'plain', pickOne(r, ['#6f8f4a', '#55793f', '#86a354']), s * 0.24, s * 0.8, s * 0.66)
      else if (kind < 0.7) add('foliage', 'plain', pickOne(r, ['#a89384', '#8f7b70']), s * 0.12, s * 0.62, s * 0.4)
      else for (let k = 0; k < 3; k++) add('cone', 'plain', pickOne(r, ['#3f6a50', '#4b7758']), (0.35 + k * 0.32) * s * 1.4, (0.8 - k * 0.2) * s * 1.2, 0.62 * s * 1.4)
    }
  }

  // Hanging bridges: planks on sagging cables, with rope sides and flags.
  for (const b of bridges) {
    const [dx, dz] = DIRS[b.dir], a = b.from, length = (b.cells - 1) * CELL
    const x0 = cellCentre(a % size, size), z0 = cellCentre(Math.floor(a / size), size)
    const start = Math.max(startOf(b.from), startOf(b.to)) + 0.5
    const n = Math.round(length / 0.2)
    const at = (k: number, side: number, up: number) => {
      const d = CELL / 2 + (length * k) / n
      return new THREE.Vector3(x0 + dx * d - dz * side, bridgeHeight(b, d) + up, z0 + dz * d + dx * side)
    }
    const flatTurn = dx ? 0 : Math.PI / 2
    const bar = (p: THREE.Vector3, q: THREE.Vector3, w: number, col: string, when: number) => {
      const mid = p.clone().lerp(q, 0.5)
      put('box', 'plain', new THREE.Matrix4().compose(mid, new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(1, 0, 0), q.clone().sub(p).normalize()), new THREE.Vector3(p.distanceTo(q) + 0.01, w, w)), col, mid, when)
    }
    // The hand rope sags more than the deck, as a real cable does.
    const rope = (k: number, side: number) => at(k, side, 0.5 - 0.12 * Math.sin((Math.PI * k) / n))
    for (let k = 0; k < n; k++) {
      const when = start + k * 0.02, mid = at(k + 0.5, 0, 0)
      const plank = inFrame(new THREE.Matrix4().makeRotationY(flatTurn).setPosition(mid), mid, when)
      plank('box', 'plain', k % 3 ? '#8a6242' : '#75512f', 0, -0.03, 0, 0.17, 0.05, 0.84)
      plank('solid', 'plain', 0, 0, -0.06, 0, 0.21, 0.12, 0.9)
      for (const side of [-0.42, 0.42]) {
        bar(at(k, side, -0.05), at(k + 1, side, -0.05), 0.035, '#4a4540', when)
        bar(rope(k, side), rope(k + 1, side), 0.03, '#5c5148', when)
        if (k % 3 === 0) bar(at(k, side, -0.04), rope(k, side), 0.014, '#6b5f54', when)
      }
      if (k % 2) {
        const p = rope(k + 0.5, 0.42)
        put('quad', 'flag', new THREE.Matrix4().compose(p.setY(p.y - 0.1), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), flatTurn), new THREE.Vector3(0.2, 0.18, 0.12)), FLAGS[(k >> 1) % 5], p, when)
      }
    }
    for (const k of [0, n]) for (const side of [-0.46, 0.46]) {
      const p = at(k, side, 0.3)
      put('box', 'plain', new THREE.Matrix4().compose(p, quat.identity(), scl.set(0.11, 0.8, 0.11)), RAIL, p, start)
    }
  }

  // Prayer flags strung between towers, poles and chortens.
  const strung = new Set<string>()
  anchors.forEach((a, i) => {
    const near = anchors.map((b, j) => ({ b, j, d: a.p.distanceTo(b.p) }))
      .filter(({ j, d }) => j !== i && d > 3 && d < 13).sort((p, q) => p.d - q.d).slice(0, 2)
    for (const { b, j, d } of near) {
      const key = i < j ? `${i}-${j}` : `${j}-${i}`
      if (strung.has(key)) continue
      strung.add(key)
      const n = Math.round(d / 0.28), sag = d * 0.07, start = Math.max(a.start, b.start) + 0.5
      const at = (k: number) => a.p.clone().lerp(b.p, k).setY(a.p.y + (b.p.y - a.p.y) * k - sag * 4 * k * (1 - k))
      const turn = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), -Math.atan2(b.p.z - a.p.z, b.p.x - a.p.x))
      for (let k = 0; k < n; k++) {
        const p0 = at(k / n), p1 = at((k + 1) / n), mid = p0.clone().lerp(p1, 0.5)
        const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(1, 0, 0), p1.clone().sub(p0).normalize())
        put('box', 'plain', new THREE.Matrix4().compose(mid, q, new THREE.Vector3(p0.distanceTo(p1), 0.015, 0.015)), '#d8d2c4', mid, start + k * 0.02)
        if (k > 0 && k < n - 1)
          put('quad', 'flag', new THREE.Matrix4().compose(mid.clone().setY(mid.y - 0.11), turn, new THREE.Vector3(0.21, 0.22, 0.2)), FLAGS[k % 5], mid, start + k * 0.02)
      }
    }
  })

  const batches = [...pieces].map(([key, list]): Batch => {
    list.sort((a, b) => a.start - b.start)
    const [geometry, material, fine] = key.split('|') as [GeometryName, MaterialName, string?]
    const n = list.length
    const batch: Batch = {
      geometry, material, fine: !!fine,
      matrices: new Float32Array(n * 16), pivots: new Float32Array(n * 3),
      colors: new Float32Array(n * 3), starts: new Float32Array(n),
    }
    list.forEach((p, i) => {
      p.m.toArray(batch.matrices, i * 16)
      p.pivot.toArray(batch.pivots, i * 3)
      p.color.toArray(batch.colors, i * 3)
      batch.starts[i] = p.start
    })
    return batch
  })
  ghosts.sort((a, b) => b.until - a.until)
  const duration = Math.max(0, ...batches.map((b) => b.starts[b.starts.length - 1])) + 1
  const graph = walkGraph(size, levels, cells)
  for (const b of bridges) {
    graph[b.from].push(b.to)
    graph[b.to].push(b.from)
  }
  const grounded = city && !sky
  return { theme, setting, ground: grounded ? 0 : null, edge: grounded ? 74 : Infinity, drop: sky ? -12 : -0.6, span, tops, island, seed, size, levels, cells, graph, bridges, solids, batches, ghosts, chimneys, duration, houses }
}
