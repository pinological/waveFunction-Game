import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import type { FigurePart } from './figures'
import { clock, geometries, ground } from './materials'

/** Which joint moves a piece. */
export const BODY = 0, LEG_L = 1, LEG_R = 2, ARM_L = 3, ARM_R = 4, HEAD = 5, SKIRT = 6
/** Colours chosen per person; anything else is a fixed colour. */
type Slot = 'coat' | 'legs' | 'hat' | 'skin'
const SLOTS: Slot[] = ['coat', 'legs', 'hat', 'skin']
/** Extras only some people wear. */
export const WOOL = 1, TOPI = 2, BUN = 3, BASKET = 4, UMBRELLA = 5

export interface BodyPiece {
  g: THREE.BufferGeometry
  color: Slot | string
  joint: number
  /** Below the knee or elbow. */
  lower: boolean
  extra: number
}

/** Joint positions of a standing person 0.76 tall, facing +z. */
export const RIG = {
  hip: [0.05, 0.36, 0], knee: 0.195, shoulder: [0.098, 0.545, 0], elbow: 0.43, neck: [0, 0.585, 0], hand: 0.315,
} as const

const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), E = new THREE.Euler(), P = new THREE.Vector3(), S = new THREE.Vector3()
/** Smoothness of the shapes being built: 1 for the player, less for a crowd. */
let smooth = 1
const seg = (n: number, least = 4) => Math.max(least, Math.round(n * smooth))
const ball = (x: number, y: number, z: number, w: number, h = w, d = w, rx = 0, rz = 0) =>
  new THREE.SphereGeometry(0.5, seg(16, 5), seg(12, 3)).applyMatrix4(M.compose(P.set(x, y, z), Q.setFromEuler(E.set(rx, 0, rz)), S.set(w, h, d)))
/** A limb from y0 down to y1, with its own radius at each end. */
const limb = (x: number, y0: number, y1: number, r0: number, r1: number, x1 = x) => {
  const pts: THREE.Vector2[] = [], len = y0 - y1, N = seg(5, 1)
  for (let i = 0; i <= N; i++) pts.push(new THREE.Vector2(Math.cos((1 - i / N) * Math.PI / 2 - Math.PI / 2 + Math.PI / 2) * r1 * (i ? 1 : 0.02), y1 - Math.sin((1 - i / N) * Math.PI / 2) * r1))
  for (let i = 0; i <= N; i++) pts.push(new THREE.Vector2(Math.max(0.0005, Math.cos((i / N) * Math.PI / 2) * r0), y0 + Math.sin((i / N) * Math.PI / 2) * r0))
  const g = new THREE.LatheGeometry(pts, seg(12))
  return g.applyMatrix4(M.makeShear(0, 0, (x - x1) / len, 0, 0, 0)).translate(x1 - (y1 * (x - x1)) / len, 0, 0)
}
const turned = (profile: [number, number][], depth: number, z = 0) =>
  new THREE.LatheGeometry(profile.map(([r, y]) => new THREE.Vector2(r, y)), seg(20, 6)).scale(1, 1, depth).translate(0, 0, z)
const slab = (x: number, y: number, z: number, w: number, h: number, d: number, rx = 0, rz = 0) =>
  new THREE.BoxGeometry(1, 1, 1).applyMatrix4(M.compose(P.set(x, y, z), Q.setFromEuler(E.set(rx, 0, rz)), S.set(w, h, d)))

/** Everything a person is made of. `long` gives an ankle-length dress and striped apron. */
export function personPieces(long: boolean, detail = 1): BodyPiece[] {
  smooth = detail
  const out: BodyPiece[] = []
  const add = (joint: number, color: Slot | string, g: THREE.BufferGeometry, lower = false, extra = 0) => out.push({ g, color, joint, lower, extra })
  const dark = '#2a1f22', cream = '#f2e8d6'
  for (const [s, leg, arm] of [[-1, LEG_L, ARM_L], [1, LEG_R, ARM_R]]) {
    const hx = s * RIG.hip[0], sx = s * RIG.shoulder[0], ex = s * 0.114
    add(leg, 'legs', limb(hx, 0.36, 0.2, 0.05, 0.041))
    add(leg, 'legs', limb(hx, 0.2, 0.09, 0.041, 0.034), true)
    // Felt boots with a coloured cuff
    add(leg, '#4a3029', limb(hx, 0.115, 0.045, 0.041, 0.036), true)
    add(leg, '#4a3029', ball(hx, 0.034, 0.026, 0.078, 0.066, 0.15), true)
    add(leg, '#1d1517', ball(hx, 0.012, 0.026, 0.084, 0.024, 0.158), true)
    add(leg, 'hat', turned([[0.041, 0.112], [0.046, 0.12], [0.046, 0.136], [0.04, 0.144]], 1).translate(hx, 0, 0), true)
    add(arm, 'coat', limb(sx, 0.545, 0.43, 0.04, 0.034, ex))
    add(arm, 'coat', limb(ex, 0.43, 0.35, 0.034, 0.032), true)
    add(arm, cream, turned([[0.032, 0.336], [0.038, 0.341], [0.038, 0.358], [0.033, 0.363]], 1).translate(ex, 0, 0), true)
    add(arm, 'skin', ball(ex, 0.31, 0.003, 0.044, 0.06, 0.05), true)
    add(arm, 'skin', ball(ex - s * 0.02, 0.316, 0.016, 0.02, 0.036, 0.022), true)
    // Face
    add(HEAD, '#ffffff', ball(s * 0.031, 0.668, 0.071, 0.03, 0.034, 0.016))
    add(HEAD, '#1c1416', ball(s * 0.03, 0.667, 0.0785, 0.018, 0.024, 0.01))
    add(HEAD, dark, slab(s * 0.032, 0.695, 0.0745, 0.034, 0.008, 0.012, -0.2, s * -0.12))
    add(HEAD, '#d9705f', ball(s * 0.05, 0.643, 0.06, 0.03, 0.02, 0.014))
    add(HEAD, 'skin', ball(s * 0.084, 0.66, 0, 0.022, 0.04, 0.032))
  }
  // Wrapped coat: chest, sash and a skirt that flares over the hips
  add(BODY, 'coat', turned([[0.001, 0.4], [0.078, 0.402], [0.076, 0.44], [0.088, 0.49], [0.099, 0.535], [0.086, 0.568], [0.05, 0.588], [0.001, 0.592]], 0.74))
  add(BODY, cream, turned([[0.05, 0.572], [0.056, 0.584], [0.046, 0.602], [0.036, 0.6]], 0.85))
  add(BODY, cream, slab(0.012, 0.525, 0.067, 0.014, 0.12, 0.012, -0.12, 0.42))
  add(BODY, 'hat', turned([[0.079, 0.408], [0.086, 0.414], [0.086, 0.444], [0.079, 0.45]], 0.76))
  add(BODY, '#e4b04a', ball(0.02, 0.429, 0.066, 0.026, 0.024, 0.012))
  if (long) {
    add(SKIRT, 'coat', turned([[0.076, 0.42], [0.094, 0.36], [0.112, 0.24], [0.127, 0.1], [0.122, 0.085], [0.1, 0.1]], 0.84))
    add(SKIRT, 'hat', turned([[0.125, 0.105], [0.13, 0.112], [0.127, 0.138], [0.121, 0.142]], 0.84))
    const stripes = ['#cf3329', '#efbe2e', '#2f8f6a', '#2f62c4', '#f1efe6', '#a8342a', '#e08a2c', '#2f8f6a']
    stripes.forEach((c, i) => add(SKIRT, c, slab(0, 0.395 - i * 0.033, 0.074 + i * 0.0045, 0.1 + i * 0.007, 0.034, 0.012, 0.13)))
  } else {
    add(SKIRT, 'coat', turned([[0.076, 0.42], [0.09, 0.37], [0.104, 0.29], [0.099, 0.282], [0.08, 0.3]], 0.86))
    add(BODY, 'legs', ball(0, 0.36, 0, 0.17, 0.13, 0.13))
  }
  // Head, hair and what's worn on it
  add(HEAD, 'skin', limb(0, 0.61, 0.57, 0.031, 0.034))
  add(HEAD, 'skin', ball(0, 0.665, 0.002, 0.168, 0.178, 0.16))
  add(HEAD, 'skin', ball(0, 0.628, 0.016, 0.12, 0.085, 0.118))
  add(HEAD, 'skin', ball(0, 0.65, 0.081, 0.024, 0.03, 0.026))
  add(HEAD, '#8e3b36', slab(0, 0.618, 0.0725, 0.032, 0.007, 0.01))
  add(HEAD, dark, ball(0, 0.684, -0.016, 0.182, 0.166, 0.164))
  const cap = new THREE.SphereGeometry(0.099, seg(20, 6), seg(10, 3), 0, Math.PI * 2, 0, Math.PI * 0.5).scale(1, 1.02, 0.96).translate(0, 0.69, -0.004)
  add(HEAD, 'hat', cap, false, WOOL)
  add(HEAD, cream, turned([[0.092, 0.682], [0.105, 0.688], [0.105, 0.714], [0.094, 0.72]], 0.96, -0.004), false, WOOL)
  add(HEAD, '#efbe2e', ball(0, 0.8, -0.004, 0.044), false, WOOL)
  for (const s of [-1, 1]) add(HEAD, 'hat', ball(s * 0.09, 0.645, -0.006, 0.024, 0.09, 0.062, 0, s * 0.1), false, WOOL)
  add(HEAD, 'hat', new THREE.CylinderGeometry(0.068, 0.089, 0.076, seg(20, 6)).scale(1, 1, 0.94).rotateZ(-0.1).translate(0.005, 0.755, -0.006), false, TOPI)
  add(HEAD, dark, ball(0, 0.71, -0.088, 0.078, 0.074, 0.07), false, BUN)
  add(HEAD, '#d43a2f', turned([[0.03, 0], [0.04, 0.005], [0.04, 0.014], [0.03, 0.018]], 1).rotateX(1.25).translate(0, 0.705, -0.07), false, BUN)
  // Woven basket carried on the back
  add(BODY, '#b98a4e', new THREE.CylinderGeometry(0.1, 0.064, 0.21, 14).translate(0, 0.475, -0.158), false, BASKET)
  for (const y of [0.42, 0.475, 0.53, 0.575]) add(BODY, '#8f6434', new THREE.TorusGeometry(0.068 + (y - 0.37) * 0.17, 0.006, seg(5, 3), seg(16, 6)).rotateX(Math.PI / 2).translate(0, y, -0.158), false, BASKET)
  for (const [x, z, c] of [[-0.04, -0.14, '#6f8f4a'], [0.035, -0.13, '#86a354'], [0, -0.19, '#55793f']] as const) add(BODY, c, ball(x, 0.59, z, 0.09, 0.07, 0.09), false, BASKET)
  for (const s of [-1, 1]) add(BODY, '#6b4a2a', slab(s * 0.06, 0.53, 0.004, 0.016, 0.13, 0.155, 0.2), false, BASKET)
  // Umbrella, only up in the rain
  add(BODY, 'hat', new THREE.ConeGeometry(0.3, 0.13, 10, 1, true).translate(0.05, 0.96, 0.04), false, UMBRELLA)
  add(BODY, dark, new THREE.ConeGeometry(0.296, 0.12, 10, 1, true).scale(-1, 1, 1).translate(0.05, 0.955, 0.04), false, UMBRELLA)
  add(BODY, '#5b3a2a', new THREE.CylinderGeometry(0.007, 0.007, 0.56, 6).translate(0.115, 0.76, 0.11), false, UMBRELLA)
  return out
}

const strip = (g: THREE.BufferGeometry) => { const n = g.index ? g.toNonIndexed() : g.clone(); n.deleteAttribute('uv'); return n }
const fill = (g: THREE.BufferGeometry, name: string, v: number[]) =>
  g.setAttribute(name, new THREE.BufferAttribute(Float32Array.from({ length: g.attributes.position.count * v.length }, (_, i) => v[i % v.length]), v.length))
const paint = (g: THREE.BufferGeometry, color: string) => { const c = new THREE.Color(color); return fill(g, 'color', [c.r, c.g, c.b]) }

const pivotOf = (joint: number): [number, number, number, number] => {
  const s = joint === LEG_L || joint === ARM_L ? -1 : 1
  if (joint === LEG_L || joint === LEG_R) return [s * RIG.hip[0], RIG.hip[1], 0, RIG.knee]
  if (joint === ARM_L || joint === ARM_R) return [s * RIG.shoulder[0], RIG.shoulder[1], 0, RIG.elbow]
  return joint === HEAD ? [0, RIG.neck[1], 0, 0] : [0, 0.42, 0, 0]
}

/** One geometry for a whole person, posed on the GPU. */
/** `far` leaves out buttons, eyes and other details too small to see from across a town. */
export function crowdGeometry(long: boolean, far = false): THREE.BufferGeometry {
  const pieces = personPieces(long, far ? 0.25 : 0.5).filter(({ g }) => { g.computeBoundingSphere(); return !far || g.boundingSphere!.radius > 0.03 })
  return mergeGeometries(pieces.map((p) => {
    const g = strip(p.g), slot = SLOTS.indexOf(p.color as Slot)
    paint(g, slot < 0 ? p.color : '#ffffff')
    fill(g, 'aPivot', pivotOf(p.joint))
    fill(g, 'aRig', [p.joint, p.lower ? 1 : 0, p.extra, slot + 1])
    return g
  }))!
}

/** The same for an animal, from its list of parts. Coats use the first colour slot. */
export function beastGeometry(parts: FigurePart[]): THREE.BufferGeometry {
  return mergeGeometries(parts.map((p) => {
    const g = strip(geometries[p.g]).applyMatrix4(M.makeScale(...p.size).setPosition(...p.at))
    paint(g, p.coat ? '#ffffff' : p.color[0])
    fill(g, 'aPivot', p.leg ? [p.at[0], p.at[1] + p.size[1] / 2, p.at[2], 0] : [0, 0.4, 0.2, 0])
    fill(g, 'aRig', [p.leg ? (p.leg > 0 ? LEG_L : LEG_R) : p.head ? HEAD : BODY, 0, p.load ? BASKET : 0, p.coat ? 1 : 0])
    return g
  }))!
}

/** Geometry for one of the player's joints, with colours baked in and the joint at the origin. */
export function jointGeometry(pieces: BodyPiece[], joints: number[], lower: boolean, palette: Record<Slot, string>, wear: number[]): THREE.BufferGeometry {
  const list = pieces.filter((p) => joints.includes(p.joint) && p.lower === lower && (!p.extra || wear.includes(p.extra)))
  const [x, y, , low] = pivotOf(joints[0])
  // The elbow sits a little further out than the shoulder.
  const at = joints[0] === BODY ? [0, RIG.hip[1]] : [lower && (joints[0] === ARM_L || joints[0] === ARM_R) ? Math.sign(x) * 0.114 : x, lower ? low : y]
  return mergeGeometries(list.map((p) => paint(strip(p.g), palette[p.color as Slot] ?? p.color)))!.translate(-at[0], -at[1], 0)
}

const POSE = /* glsl */ `
attribute vec4 aPivot; attribute vec4 aRig; attribute vec4 iAnim; attribute vec3 iLook; uniform float uTime; uniform vec2 uGround;
float brolly(){ return smoothstep(.25, .4, uGround.x) * step(.5, iLook.z); }
vec3 turnX(vec3 p, float a){ float c = cos(a), s = sin(a); return vec3(p.x, c * p.y - s * p.z, s * p.y + c * p.z); }
vec3 turnY(vec3 p, float a){ float c = cos(a), s = sin(a); return vec3(c * p.x + s * p.z, p.y, -s * p.x + c * p.z); }
// k is 1 for points and 0 for directions, which ignore where the joint sits.
vec3 pose(vec3 p, float k){
  float joint = aRig.x, A = iAnim.y;
  if (joint > .5 && joint < 4.5) {
    bool arm = joint > 2.5;
    float ph = iAnim.x + ((joint == 2. || joint == 3.) ? 3.14159 : 0.);
    float up = -sin(ph) * A * (arm ? .55 : .62), low = arm ? -.28 - .35 * A : .06 + A * .95 * max(0., cos(ph));
    if (arm) up += sin(uTime * 1.3 + iAnim.w * 40.) * .04;
    if (joint == 4.) { float b = brolly(); up = mix(up, -.75, b); low = mix(low, -1.35, b); up = mix(up, -2.75, iAnim.z); low = mix(low, -.5 + .45 * sin(uTime * 9. + iAnim.w * 9.), iAnim.z); }
    if (aRig.y > .5) { vec3 knee = vec3(aPivot.x, aPivot.w, aPivot.z) * k; p = turnX(p - knee, low) + knee; }
    vec3 o = aPivot.xyz * k; p = turnX(p - o, up) + o;
  } else if (joint == 5.) {
    vec3 o = aPivot.xyz * k;
    p = turnY(turnX(p - o, sin(uTime * .9 + iAnim.w * 30.) * .06), sin(uTime * .37 + iAnim.w * 50.) * .4 * (1. - iAnim.z)) + o;
  } else if (joint == 6.) {
    p.z += k * sin(iAnim.x) * A * .16 * (aPivot.y - p.y);
    p.xz *= 1. + k * A * .12 * (aPivot.y - p.y) / aPivot.y;
  }
  return p;
}
float worn(){ return aRig.z < .5 ? 1. : aRig.z > 4.5 ? brolly() : aRig.z > 3.5 ? step(.5, iLook.y) : step(abs(iLook.x - aRig.z), .5); }
`

/** Teach a stock material to pose instanced figures. */
function rigged<T extends THREE.Material>(m: T, coloured: boolean): T {
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uTime = clock
    sh.uniforms.uGround = ground
    sh.vertexShader = POSE + (coloured ? `attribute vec4 iPaint;
      vec3 unhex(float f){ vec3 c = vec3(floor(f / 65536.), mod(floor(f / 256.), 256.), mod(f, 256.)) / 255.; return pow(c, vec3(2.2)); }\n` : '') + sh.vertexShader
      .replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\nobjectNormal = pose(objectNormal, 0.);')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\ntransformed = pose(transformed, 1.) * worn();')
      .replace('#include <color_vertex>', `#include <color_vertex>
        ${coloured ? 'if (aRig.w > .5) vColor.rgb = unhex(aRig.w < 1.5 ? iPaint.x : aRig.w < 2.5 ? iPaint.y : aRig.w < 3.5 ? iPaint.z : iPaint.w);' : ''}`)
  }
  m.customProgramCacheKey = () => `rig|${coloured}`
  return m
}
export const crowdMaterial = rigged(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85 }), true)
export const crowdDepth = rigged(new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking }), false)
