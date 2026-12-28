import * as THREE from 'three'

/** A rounded bar the cloth can't pass through, in the character's own space. */
export interface Bar { a: THREE.Vector3; b: THREE.Vector3; r: number }
const LINKS = 9, LINK = 0.028, WIDTH = 0.024, GAP = 0.013, TICK = 1 / 120
const ab = new THREE.Vector3(), ap = new THREE.Vector3(), side = new THREE.Vector3()

/** The scarf's loose end: a little chain of cloth that rests on the pack and body instead of passing through them. */
export class Scarf {
  readonly points = Array.from({ length: LINKS + 1 }, () => new THREE.Vector3())
  readonly mesh: THREE.Mesh
  private was = this.points.map((p) => p.clone())
  private spare = 0
  private ready = false

  constructor() {
    const g = new THREE.BufferGeometry(), n = this.points.length
    const color = this.points.flatMap((_, i) => { const c = new THREE.Color(i >= n - 2 ? '#e8a02a' : '#f6c62f').toArray(); return [...c, ...c] })
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 6), 3))
    g.setAttribute('color', new THREE.Float32BufferAttribute(color, 3))
    g.setIndex(Array.from({ length: LINKS }, (_, i) => [0, 1, 2, 2, 1, 3].map((k) => k + i * 2)).flat())
    this.mesh = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, side: THREE.DoubleSide }))
    this.mesh.castShadow = this.mesh.receiveShadow = true
    this.mesh.frustumCulled = false
  }

  /** `air` is the wind the character feels, in its own space. */
  update(dt: number, anchor: THREE.Vector3, across: THREE.Vector3, air: THREE.Vector3, bars: Bar[], time: number) {
    const p = this.points, q = this.was
    if (!this.ready) { p.forEach((v, i) => { v.copy(anchor); v.z -= i * LINK; q[i].copy(v) }); this.ready = true }
    this.spare = Math.min(this.spare + dt, 0.1)
    const gust = air.length()
    for (; this.spare >= TICK; this.spare -= TICK) {
      p.forEach((v, i) => {
        if (!i) return
        const vx = (v.x - q[i].x) / TICK, vy = (v.y - q[i].y) / TICK, vz = (v.z - q[i].z) / TICK
        q[i].copy(v)
        const flap = Math.sin(time * (7 + gust * 1.6) - i * 1.25) * (0.35 + gust * 0.55), k = 2.4
        v.x += (vx * 0.985 + ((air.x - vx) * k + Math.cos(time * 5.3 - i) * gust * 0.3) * TICK) * TICK
        v.y += (vy * 0.985 + ((air.y - vy) * k + flap * 3 - 8) * TICK) * TICK
        v.z += (vz * 0.985 + (air.z - vz) * k * TICK) * TICK
      })
      for (let it = 0; it < 12; it++) {
        p[0].copy(anchor)
        for (let i = 1; i < p.length; i++) {
          ab.subVectors(p[i], p[i - 1])
          const off = ab.length() - LINK
          ab.setLength(off * (i === 1 ? 1 : 0.5))
          p[i].sub(ab)
          if (i > 1) p[i - 1].add(ab)
        }
        for (let i = 1; i < p.length; i++) for (const b of bars) this.clear(p[i], b)
      }
    }
    side.copy(across).setLength(WIDTH)
    const at = this.mesh.geometry.attributes.position
    p.forEach((v, i) => { at.setXYZ(i * 2, v.x - side.x, v.y - side.y, v.z - side.z); at.setXYZ(i * 2 + 1, v.x + side.x, v.y + side.y, v.z + side.z) })
    at.needsUpdate = true
    this.mesh.geometry.computeVertexNormals()
  }

  private clear(v: THREE.Vector3, { a, b, r }: Bar) {
    ab.subVectors(b, a)
    const t = THREE.MathUtils.clamp(ap.subVectors(v, a).dot(ab) / Math.max(ab.lengthSq(), 1e-9), 0, 1)
    ap.copy(a).addScaledVector(ab, t)
    const d = v.distanceTo(ap), want = r + GAP
    if (d >= want) return
    if (d < 1e-5) v.z -= want
    else v.sub(ap).multiplyScalar(want / d).add(ap)
  }
}
