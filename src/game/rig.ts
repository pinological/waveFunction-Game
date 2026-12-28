import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { ARM_L, ARM_R, BODY, HEAD, jointGeometry, LEG_L, LEG_R, personPieces, RIG, SKIRT, WOOL } from '../scene/people'
import { lamp } from '../scene/materials'
import type { Player } from './physics'
import { Scarf, type Bar } from './scarf'

const [HIP_X, HIP_Y] = RIG.hip, [ARM_X, ARM_Y] = RIG.shoulder
const UPPER = ARM_Y - RIG.elbow, FORE = RIG.elbow - RIG.hand + 0.02, THIGH = HIP_Y - RIG.knee

/** Joint angles. Limbs hang down at 0; negative swings forward, knees bend positive, elbows negative. */
interface Pose { drop: number; lean: number; twist: number; tip: number; head: number; legs: [number, number, number, number]; arms: [number, number, number, number]; out: [number, number]; splay: number }

type Joint = 'hips' | 'chest' | 'head'
const NECK = RIG.neck[1]
/** Rough shapes of the body and pack, each fixed to a joint: from, to, radius. */
const SHAPES: { on: Joint; a: [number, number, number]; b: [number, number, number]; r: number }[] = [
  { on: 'chest', a: [-0.065, 0.572 - HIP_Y, -0.102], b: [0.065, 0.572 - HIP_Y, -0.102], r: 0.036 },
  { on: 'chest', a: [-0.02, 0.45 - HIP_Y, -0.1], b: [-0.02, 0.52 - HIP_Y, -0.1], r: 0.052 },
  { on: 'chest', a: [0.02, 0.45 - HIP_Y, -0.1], b: [0.02, 0.52 - HIP_Y, -0.1], r: 0.052 },
  { on: 'chest', a: [0, 0.43 - HIP_Y, 0], b: [0, 0.52 - HIP_Y, 0], r: 0.082 },
  { on: 'hips', a: [0, 0.3 - HIP_Y, 0], b: [0, 0.38 - HIP_Y, 0], r: 0.1 },
  { on: 'head', a: [0, 0.69 - NECK, -0.004], b: [0, 0.7 - NECK, -0.004], r: 0.09 },
]
const material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8 })
// The lantern is carried so close that at full strength it would burn out whoever holds it.
material.onBeforeCompile = (sh) => {
  sh.fragmentShader = sh.fragmentShader.replace('#include <lights_pars_begin>', THREE.ShaderChunk.lights_pars_begin.replace('light.color = pointLight.color;', 'light.color = pointLight.color * .14;'))
}
const glass = new THREE.MeshStandardMaterial({ color: '#ffcf87', emissive: '#ff9d3c', emissiveIntensity: 2.4 })
const M = { hips: new THREE.Matrix4(), chest: new THREE.Matrix4(), head: new THREE.Matrix4() }
const AIR = new THREE.Vector3(), ANCHOR = new THREE.Vector3(), ACROSS = new THREE.Vector3(), HAND = new THREE.Vector3()
export { material as bodyMaterial }
const lerp = THREE.MathUtils.lerp, clamp = THREE.MathUtils.clamp

export class HeroRig {
  readonly root = new THREE.Group()
  private whole = new THREE.Group()
  private hips = new THREE.Group()
  private chest = new THREE.Group()
  private head = new THREE.Group()
  private legs: THREE.Group[] = []
  private arms: THREE.Group[] = []
  readonly scarf = new Scarf()
  /** What the scarf rests against, in the character's own space. */
  readonly bars: Bar[] = SHAPES.map(({ r }) => ({ a: new THREE.Vector3(), b: new THREE.Vector3(), r }))
  readonly wing = new THREE.Group()
  private lantern = new THREE.Group()
  private pose: Pose = { drop: 0, lean: 0, twist: 0, tip: 0, head: 0, legs: [0, 0, 0, 0], arms: [0, 0, 0, 0], out: [0, 0], splay: 0 }
  private phase = 0
  private spin = 0
  private crouch = 0
  private open = 0
  private last = { vx: 0, vz: 0 }
  heading = Math.PI
  /** Counts footfalls, for sound and dust. */
  steps = 0

  constructor(cap: string) {
    const pieces = personPieces(false), palette = { coat: '#d8412f', legs: '#2b3352', hat: cap, skin: '#c98f68' }
    const mesh = (joints: number[], lower = false) => {
      const m = new THREE.Mesh(jointGeometry(pieces, joints, lower, palette, [WOOL]), material)
      m.castShadow = m.receiveShadow = true
      return m
    }
    const add = (parent: THREE.Object3D, x: number, y: number, z = 0, ...what: THREE.Object3D[]) => {
      const g = new THREE.Group()
      g.position.set(x, y, z)
      if (what.length) g.add(...what)
      parent.add(g)
      return g
    }
    this.root.add(this.whole)
    this.whole.position.y = HIP_Y
    this.whole.add(this.hips)
    add(this.hips, 0, 0.42 - HIP_Y, 0, mesh([SKIRT]))
    this.chest = add(this.hips, 0, 0, 0, mesh([BODY]))
    this.head = add(this.chest, 0, RIG.neck[1] - HIP_Y, 0, mesh([HEAD]))
    for (const [s, leg, arm] of [[-1, LEG_L, ARM_L], [1, LEG_R, ARM_R]]) {
      const thigh = add(this.hips, s * HIP_X, 0, 0, mesh([leg])), shin = add(thigh, 0, -THIGH, 0, mesh([leg], true))
      const upper = add(this.chest, s * ARM_X, ARM_Y - HIP_Y, 0, mesh([arm])), fore = add(upper, s * 0.016, -UPPER, 0, mesh([arm], true))
      this.legs.push(thigh, shin)
      this.arms.push(upper, fore)
    }
    const tint = (g: THREE.BufferGeometry, c: string) => {
      const col = new THREE.Color(c), n = g.index ? g.toNonIndexed() : g
      n.deleteAttribute('uv')
      return n.setAttribute('color', new THREE.BufferAttribute(Float32Array.from({ length: n.attributes.position.count * 3 }, (_, i) => col.toArray()[i % 3]), 3))
    }
    const solid = (g: THREE.BufferGeometry) => { const m = new THREE.Mesh(g, material); m.castShadow = m.receiveShadow = true; return m }
    // Bedroll and pack
    this.chest.add(solid(mergeGeometries([
      tint(new THREE.CapsuleGeometry(0.055, 0.075, 4, 12).scale(1.25, 1, 0.8).translate(0, 0.485 - HIP_Y, -0.105), '#2f6d83'),
      tint(new THREE.CapsuleGeometry(0.034, 0.13, 4, 10).rotateZ(Math.PI / 2).translate(0, 0.572 - HIP_Y, -0.102), '#c98a3a'),
      tint(new THREE.TorusGeometry(0.036, 0.007, 5, 12).rotateY(Math.PI / 2).translate(-0.045, 0.572 - HIP_Y, -0.102), '#5b3a2a'),
      tint(new THREE.TorusGeometry(0.036, 0.007, 5, 12).rotateY(Math.PI / 2).translate(0.045, 0.572 - HIP_Y, -0.102), '#5b3a2a'),
      tint(new THREE.TorusGeometry(0.052, 0.02, 7, 16).rotateX(1.35).scale(1, 0.9, 1).translate(0, 0.592 - HIP_Y, 0.004), '#f6c62f'),
    ])!))
    this.root.add(this.scarf.mesh)
    // Brass lantern hanging from the left hand
    const flame = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.026, 0.062, 8).translate(0, -0.085, 0), glass)
    this.lantern.add(flame, solid(mergeGeometries([
      tint(new THREE.CylinderGeometry(0.036, 0.036, 0.014, 8).translate(0, -0.122, 0), '#8a5f24'),
      tint(new THREE.ConeGeometry(0.04, 0.032, 8).translate(0, -0.038, 0), '#8a5f24'),
      tint(new THREE.TorusGeometry(0.02, 0.004, 5, 12).translate(0, -0.012, 0), '#5b3a2a'),
      ...[0, 1, 2, 3].map((i) => tint(new THREE.CylinderGeometry(0.003, 0.003, 0.07, 4).translate(Math.cos(i * 1.571) * 0.031, -0.085, Math.sin(i * 1.571) * 0.031), '#5b3a2a')),
    ])!))
    this.root.add(this.lantern)
    // Prayer-flag glider: five striped panels curved over two spars
    const panels = ['#2f62c4', '#f1efe6', '#cf3329', '#2f8f4e', '#efbe2e'].flatMap((c, i) => {
      const a0 = (i / 5 - 0.5) * 1.5, sail = new THREE.CylinderGeometry(1.0, 1.0, 0.62, 5, 3, true, a0, 0.3)
      return [tint(sail.rotateX(-Math.PI / 2), c)]
    })
    const cloth = new THREE.Mesh(mergeGeometries(panels)!, new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide, roughness: 0.9 }))
    cloth.castShadow = true
    // The arc's own centre sits below the hands, so only its crown shows.
    cloth.geometry.computeBoundingBox()
    const top = cloth.geometry.boundingBox!.max.y
    cloth.position.y = 0.34 - top
    this.wing.add(cloth)
    const spar = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, w: number) => {
      const a = new THREE.Vector3(x0, y0, z0), b = new THREE.Vector3(x1, y1, z1)
      const m = solid(tint(new THREE.CylinderGeometry(w, w, a.distanceTo(b), 6), '#6b4a2a'))
      m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.clone().sub(a).normalize())
      m.position.copy(a.lerp(b, 0.5))
      this.wing.add(m)
    }
    spar(-0.17, 0, 0, 0.17, 0, 0, 0.011)
    for (const s of [-1, 1]) for (const z of [-0.29, 0.29]) spar(s * 0.12, 0, 0, s * 0.6, 0.13, z, 0.004)
    this.wing.position.set(0, 0.86, 0.02)
    this.root.add(this.wing)
  }

  /** Bend an arm so the hand reaches a point given relative to its shoulder: up and forward. */
  private reach(up: number, forward: number): [number, number] {
    const d = clamp(Math.hypot(up, forward), 0.06, UPPER + FORE - 0.002)
    const inner = Math.acos(clamp((UPPER ** 2 + FORE ** 2 - d * d) / (2 * UPPER * FORE), -1, 1))
    const lift = Math.acos(clamp((UPPER ** 2 + d * d - FORE ** 2) / (2 * UPPER * d), -1, 1))
    return [Math.atan2(-forward, -up) + lift, inner - Math.PI]
  }

  update(p: Player, at: { x: number; z: number }, y: number, dt: number, time: number) {
    const speed = Math.hypot(p.vx, p.vz), ease = (k: number) => 1 - Math.exp(-dt * k)
    const c = p.climb
    const face = c ? Math.atan2(c.dx, c.dz) : p.move === 'scramble' && p.wall ? Math.atan2(-p.wall.nx, -p.wall.nz) : speed > 0.3 ? Math.atan2(p.vx, p.vz) : this.heading
    const turn = Math.atan2(Math.sin(face - this.heading), Math.cos(face - this.heading))
    this.heading += turn * ease(c || p.move === 'scramble' ? 22 : 12)
    // Lean into turns and into speeding up.
    const sin = Math.sin(this.heading), cos = Math.cos(this.heading)
    const push = ((p.vx - this.last.vx) * sin + (p.vz - this.last.vz) * cos) / Math.max(dt, 1e-3)
    this.last = { vx: p.vx, vz: p.vz }

    const run = clamp((speed - 1.2) / 4, 0, 1), go = clamp(speed / 1.6, 0, 1)
    const before = Math.floor(this.phase / Math.PI - 0.5)
    if (p.move === 'run' || p.move === 'wallrun') this.phase += speed * dt * lerp(5.6, 3.7, run)
    if (p.move === 'scramble') this.phase += dt * 24
    if (Math.floor(this.phase / Math.PI - 0.5) !== before) this.steps++
    const s = Math.sin(this.phase), k = Math.cos(this.phase)

    const A = go * lerp(0.5, 1.0, run)
    let fast = 17
    const breath = Math.sin(time * 1.9) * 0.02
    let q: Pose = {
      drop: go * (0.012 + run * 0.02) - Math.abs(k) * 0.035 * A, lean: 0.03 + run * 0.3 + clamp(push * 0.012, -0.22, 0.2), twist: s * 0.2 * A, tip: clamp(-turn * run * 0.5, -0.3, 0.3), head: -run * 0.2 + breath,
      legs: [-s * A - 0.12 * run, 0.1 + A * 1.55 * Math.max(0, k), s * A - 0.12 * run, 0.1 + A * 1.55 * Math.max(0, -k)],
      arms: [s * A * 0.95 + breath, -0.22 - run * 1.25, -s * A * 0.95 + breath, -0.22 - run * 1.25],
      out: [0.1 + run * 0.08, 0.1 + run * 0.08], splay: 0,
    }
    const still: Pose = { ...q }
    if (p.move === 'jump') {
      // Drive one knee up and throw the arms.
      q = { ...still, drop: 0, lean: 0.16, tip: 0, head: -0.15, legs: [-1.45, 1.35, 0.42, 0.5], arms: [-1.9, -0.9, 0.7, -0.9], out: [0.35, 0.35] }
    }
    if (p.move === 'fall') {
      const deep = clamp(-p.vy / 9, 0, 1), flap = Math.sin(time * 13) * deep
      q = { ...still, drop: 0, lean: 0.12 + deep * 0.12, tip: 0, head: 0.2, legs: [-0.75 + flap * 0.2, 0.95, 0.25 - flap * 0.2, 0.7], arms: [-1.2 + flap * 0.5, -0.5, -1.2 - flap * 0.5, -0.5], out: [1.15, 1.15] }
    }
    if (p.move === 'wallrun' && p.wall) {
      const side = Math.sign(cos * p.wall.nx - sin * p.wall.nz) || 1
      q.tip = side * -0.5
      // The near hand brushes along the wall.
      const near = side > 0 ? 0 : 1
      q.arms[near * 2] = -0.7; q.arms[near * 2 + 1] = -0.35; q.out[near] = 1.05
      q.lean = 0.24
    }
    if (p.move === 'scramble') {
      q = { ...still, drop: 0, lean: 0.02, tip: 0, head: -0.5, legs: [-0.95 - s * 0.65, 1.25 + k * 0.35, -0.95 + s * 0.65, 1.25 - k * 0.35], arms: [-2.45 + s * 0.45, -0.55, -2.45 - s * 0.45, -0.55], out: [0.1, 0.1] }
      fast = 26
    }
    if (c && p.move === 'climb') {
      // Hands stay planted on the ledge while the body rises past them.
      fast = 34
      const t = c.t, wall = 0.17 - ((p.x - c.x0) * c.dx + (p.z - c.z0) * c.dz)
      const rise = c.y1 - y, up = rise - ARM_Y, hang = c.hang ? clamp(t / c.hang, 0, 1) : 1
      const pull = clamp((t - c.hang) / 0.45, 0, 1), over = clamp((t - 0.62) / 0.3, 0, 1)
      const [a, b] = this.reach(up + 0.02, Math.max(0.03, wall))
      const sway = Math.sin(t * 16) * (1 - pull) * 0.25
      q = {
        drop: 0, lean: lerp(-0.08, 0.5, Math.sin(clamp(pull, 0, 1) * Math.PI * 0.75)) * (1 - over * 0.6), twist: 0, tip: sway * 0.3, head: lerp(-0.6, 0.1, pull),
        // Feet walk up the wall, then a knee comes over the edge.
        legs: [lerp(-0.35 - sway, -0.95 + Math.sin(pull * 9) * 0.55, pull), lerp(0.55, 1.35, pull), lerp(-0.35 + sway, -0.95 - Math.sin(pull * 9) * 0.55, pull), lerp(0.75, 1.35, pull)],
        arms: [a, b, a, b], out: [0.05, 0.05], splay: 0,
      }
      if (over > 0) {
        q.legs = [lerp(q.legs[0], -1.75, Math.sin(over * Math.PI)), lerp(q.legs[1], 1.7, Math.sin(over * Math.PI)), lerp(q.legs[2], 0.35, Math.sin(over * Math.PI)), lerp(q.legs[3], 0.6, Math.sin(over * Math.PI))]
        q.drop = Math.sin(over * Math.PI) * 0.05
      }
      if (hang < 1) q.arms = [lerp(-2.4, a, hang), lerp(-0.4, b, hang), lerp(-2.4, a, hang), lerp(-0.4, b, hang)]
    }
    if (c && p.move === 'vault') {
      // One hand down, both legs swung through to the side.
      const m = Math.sin(c.t * Math.PI)
      q = { ...still, drop: 0, lean: 0.4 * m + 0.2, tip: -0.75 * m, twist: 0.4 * m, legs: [-1.5 * m, 0.9, -1.2 * m, 0.7], arms: [0.25, -0.1, -1.5, -0.6], out: [0.35, 0.8] }
      fast = 26
    }
    if (p.move === 'glide') {
      const lag = clamp(speed / 6, 0, 1), sway = Math.sin(time * 2.1) * 0.08
      q = { ...still, drop: 0, lean: 0.12 + lag * 0.3, tip: clamp(-turn * 0.8, -0.5, 0.5) + sway * 0.4, twist: 0, head: -0.25, legs: [0.35 * lag + sway, 0.45, 0.55 * lag - sway, 0.6], arms: [-2.95 - lag * 0.3, -0.12, -2.95 - lag * 0.3, -0.12], out: [0.12, 0.12] }
    }

    // Landing squashes the legs, then they spring back.
    for (const n of p.news) if (n === 'land') this.crouch = Math.max(this.crouch, 0.75); else if (n === 'thud') this.crouch = 1.15
    this.crouch *= Math.exp(-dt * 7)
    if (p.grounded && !c && this.crouch > 0.02) {
      const b = this.crouch * (1 - go * 0.4)
      q.legs = [q.legs[0] - b, q.legs[1] + b * 1.9, q.legs[2] - b, q.legs[3] + b * 1.9]
      q.drop += THIGH * 2 * (1 - Math.cos(b)); q.lean += b * 0.35
      q.arms[0] += b * 0.5; q.arms[2] += b * 0.5
    }
    if (p.move === 'roll') {
      this.spin = Math.min(Math.PI * 2, this.spin + dt * 14)
      q = { ...still, drop: 0.16, lean: 0.9, tip: 0, twist: 0, head: 0.6, legs: [-1.9, 2.1, -1.9, 2.1], arms: [-1.3, -1.4, -1.3, -1.4], out: [0.1, 0.1] }
      fast = 26
    } else this.spin = 0

    const holding = lamp.night > 0.15
    if (holding && (p.move === 'idle' || p.move === 'run')) { q.arms[0] = -0.7 + s * A * 0.12; q.arms[1] = -0.75; q.out[0] = 0.28 }
    const o = this.pose, e = ease(fast)
    for (const key of ['drop', 'lean', 'twist', 'tip', 'head', 'splay'] as const) o[key] += (q[key] - o[key]) * e
    for (let i = 0; i < 4; i++) { o.legs[i] += (q.legs[i] - o.legs[i]) * e; o.arms[i] += (q.arms[i] - o.arms[i]) * e }
    for (let i = 0; i < 2; i++) o.out[i] += (q.out[i] - o.out[i]) * e

    this.root.position.set(at.x, y, at.z)
    this.root.rotation.y = this.heading
    this.whole.rotation.set(this.spin, 0, o.tip)
    this.whole.position.y = HIP_Y - o.drop
    this.hips.rotation.y = -o.twist * 0.5
    this.chest.rotation.set(o.lean, o.twist * 1.5, 0)
    // The head stays level and looks where it's going.
    this.head.rotation.set(o.head - o.lean * 0.55, -o.twist * 0.9 + (go < 0.1 ? Math.sin(time * 0.6) * 0.35 : 0), -o.tip * 0.6)
    this.legs.forEach((g, i) => { g.rotation.x = o.legs[i] })
    this.arms.forEach((g, i) => { g.rotation.x = o.arms[i]; if (i % 2 === 0) g.rotation.z = (i ? 1 : -1) * o.out[i / 2] })
    for (const g of [this.whole, this.hips, this.chest, this.head]) g.updateMatrix()
    M.hips.multiplyMatrices(this.whole.matrix, this.hips.matrix)
    M.chest.multiplyMatrices(M.hips, this.chest.matrix)
    M.head.multiplyMatrices(M.chest, this.head.matrix)
    SHAPES.forEach((h, i) => { this.bars[i].a.set(...h.a).applyMatrix4(M[h.on]); this.bars[i].b.set(...h.b).applyMatrix4(M[h.on]) })
    const [upper, fore] = this.arms
    upper.updateMatrix()
    fore.updateMatrix()
    HAND.set(0, RIG.hand - RIG.elbow - 0.012, 0.01).applyMatrix4(fore.matrix).applyMatrix4(upper.matrix).applyMatrix4(M.chest)
    this.lantern.position.copy(HAND)
    this.lantern.rotation.set(Math.sin(time * 2.3) * 0.06 + s * A * 0.25, 0, Math.cos(time * 1.9) * 0.05)
    this.lantern.visible = holding
    this.lantern.scale.setScalar(Math.min(1, lamp.night * 1.6))
    // Light the way a step ahead and a little above the flame, so the ground at your feet isn't scorched.
    lamp.held = true
    const ahead = HAND.z + 0.3
    lamp.at.set(at.x + Math.cos(this.heading) * HAND.x + Math.sin(this.heading) * ahead, y + HAND.y + 0.3, at.z - Math.sin(this.heading) * HAND.x + Math.cos(this.heading) * ahead)
    const hs = Math.sin(this.heading), hc = Math.cos(this.heading)
    AIR.set(-(p.vx * hc - p.vz * hs), -p.vy * 0.7, -(p.vx * hs + p.vz * hc)).multiplyScalar(c ? 0.2 : 0.8)
    this.scarf.update(dt, ANCHOR.set(0.012, 0.609 - HIP_Y, -0.068).applyMatrix4(M.chest), ACROSS.set(1, 0, 0).transformDirection(M.chest), AIR, this.bars, time)
    this.open += ((p.move === 'glide' ? 1 : 0) - this.open) * ease(14)
    this.wing.visible = this.open > 0.03
    this.wing.scale.setScalar(Math.max(0.01, this.open))
    this.wing.rotation.set(-0.1, 0, o.tip * 0.6)
  }

  dispose() {
    lamp.held = false
    this.root.traverse((o) => { if (o instanceof THREE.Mesh) o.geometry.dispose() })
  }
}
