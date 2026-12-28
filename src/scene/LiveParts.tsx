import { useEffect, useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import type { Live } from '../game/live'
import { hash } from '../wfc/random'
import { clock, focus, geometries, materials } from './materials'

const GROW = 0.5
const spring = (t: number) => 1 + 2.4 * (t - 1) ** 3 + 1.4 * (t - 1) ** 2

interface Props {
  live: Live
  at?: [number, number, number]
  /** How near the player has to be for a patch to build, given seconds since this first appeared. */
  reach: (age: number) => number
  /** Which patches stand already, shared with anyone who needs to know. */
  built?: Set<string>
  onBuild?: (x: number, z: number, distance: number) => void
}

/** Parts that fall into place patch by patch as the player comes near. */
export function LiveParts({ live, at = [0, 0, 0], reach, built, onBuild }: Props) {
  const state = useMemo(() => {
    const mid = [live.x, live.z].map((v) => (v.length ? (Math.min(...v) + Math.max(...v)) / 2 : 0))
    const far = Math.max(1, ...live.x.map((x, i) => Math.hypot(x - mid[0], live.z[i] - mid[1])))
    const parts = live.parts.map((part) => {
      const n = part.delay.length
      const mesh = new THREE.InstancedMesh(geometries[part.geometry], materials[part.material], n)
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
      mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(n * 3), 3).setUsage(THREE.DynamicDrawUsage)
      mesh.receiveShadow = part.material !== 'foam'
      mesh.castShadow = mesh.receiveShadow && !part.fine
      mesh.matrixAutoUpdate = false
      mesh.count = 0
      // Fixed bounds: big enough for everything here, so distant towns can be skipped.
      mesh.boundingSphere = new THREE.Sphere(new THREE.Vector3(mid[0], 6, mid[1]), far + 14)
      return { part, mesh }
    })
    return { far, mid, parts, waiting: Array.from(live.x, (_, i) => i), moving: [] as { k: number; from: number; to: number; n: number; t: number }[], age: 0 }
  }, [live])
  useEffect(() => () => state.parts.forEach((p) => p.mesh.dispose()), [state])
  const group = useRef<THREE.Group>(null)

  useFrame((_, delta) => {
    const dt = Math.min(delta, 0.05), { parts } = state
    state.age += dt
    const px = focus.at.x - at[0], pz = focus.at.z - at[2], near = reach(state.age)
    // Window bars and ropes are finer than a pixel on a town this far off.
    const detail = Math.hypot(px - state.mid[0], pz - state.mid[1]) - state.far < 26
    for (const { part, mesh } of parts) mesh.visible = mesh.count > 0 && (detail || !part.fine)
    if (state.waiting.length) {
      let started = 0
      state.waiting = state.waiting.filter((i) => {
        const d = Math.hypot(live.x[i] - px, live.z[i] - pz)
        // A ragged front looks like choices being made; a clean circle looks like a wipe.
        if (started >= 9 || d > near - (hash(i, 3) % 100) * 0.022) return true
        started++
        built?.add(live.keys[i])
        onBuild?.(live.x[i], live.z[i], d)
        parts.forEach(({ part, mesh }, k) => {
          const n = part.count[i]
          if (!n) return
          const to = mesh.count, from = part.first[i]
          ;(mesh.instanceColor!.array as Float32Array).set(part.colors.subarray(from * 3, (from + n) * 3), to * 3)
          mesh.instanceColor!.addUpdateRange(to * 3, n * 3)
          mesh.instanceColor!.needsUpdate = true
          mesh.count += n
          state.moving.push({ k, from, to, n, t: 0 })
        })
        return false
      })
    }
    if (!state.moving.length) return
    state.moving = state.moving.filter((m) => {
      const { part, mesh } = parts[m.k], out = mesh.instanceMatrix.array as Float32Array
      m.t += dt
      let done = true
      for (let i = 0; i < m.n; i++) {
        const src = m.from + i, a = src * 16, b = (m.to + i) * 16, k = Math.min(1, (m.t - part.delay[src]) / GROW)
        if (k < 1) done = false
        const s = k >= 1 ? 1 : k <= 0 ? 0 : Math.max(0.001, spring(k))
        // Pieces drop in from a little above.
        const fall = k > 0 && k < 1 ? (1 - k) ** 2 * 0.7 : 0
        for (let e = 0; e < 12; e++) out[b + e] = part.matrices[a + e] * s
        for (let e = 0; e < 3; e++) out[b + 12 + e] = part.pivots[src * 3 + e] + (part.matrices[a + 12 + e] - part.pivots[src * 3 + e]) * s
        out[b + 13] += fall
        out[b + 15] = 1
      }
      mesh.instanceMatrix.addUpdateRange(m.to * 16, m.n * 16)
      mesh.instanceMatrix.needsUpdate = true
      return !done
    })
  })
  return <group ref={group} position={at}>{state.parts.map(({ mesh }) => <primitive key={mesh.uuid} object={mesh} />)}</group>
}

/**
 * Cells that haven't been decided yet: flickering outlines that settle and vanish
 * the moment Wave Function Collapse's answer is put in place.
 */
export function Undecided({ spots, at, built, keyOf }: { spots: { x: number; y: number; z: number }[]; at: [number, number, number]; built: Set<string>; keyOf: (x: number, z: number) => string }) {
  const state = useMemo(() => {
    const geometry = new THREE.BoxGeometry(1, 1, 1)
    const gone = new THREE.InstancedBufferAttribute(new Float32Array(spots.length).fill(1e9), 1)
    geometry.setAttribute('aGone', gone)
    geometry.setAttribute('aSeed', new THREE.InstancedBufferAttribute(Float32Array.from(spots, (_, i) => (hash(i, 9) % 1000) / 1000), 1))
    const material = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { uTime: clock },
      vertexShader: /* glsl */ `attribute float aGone, aSeed; uniform float uTime; varying vec3 vP; varying float vA; varying float vS;
        void main(){ float dead = clamp((uTime - aGone) / .4, 0., 1.);
          // Each box keeps trying other sizes until it is settled.
          float beat = floor(uTime * 5. + aSeed * 17.), r = fract(sin(beat * 12.9 + aSeed * 78.2) * 43758.5);
          vec3 size = mix(vec3(.72 + .28 * r, .6 + .4 * fract(r * 7.), .72 + .28 * fract(r * 13.)), vec3(1.12), smoothstep(0., .3, dead));
          vP = position; vS = fract(r * 3.);
          vec4 mv = modelViewMatrix * instanceMatrix * vec4(position * size, 1.);
          vA = (1. - dead) * (.55 + dead * 5.) * smoothstep(95., 25., -mv.z) * step(dead, .99);
          if (dead >= 1.) mv.xyz = vec3(0., 0., 9.);
          gl_Position = projectionMatrix * mv; }`,
      fragmentShader: /* glsl */ `varying vec3 vP; varying float vA; varying float vS;
        void main(){ vec3 q = .5 - abs(vP); vec3 w = fwidth(vP) * 1.4 + .006;
          vec3 l = 1. - smoothstep(vec3(0.), w, q); float edge = max(min(l.x + l.y, 1.) * min(l.y + l.z, 1.) * min(l.x + l.z, 1.), 0.);
          vec3 c = mix(vec3(.45,.8,1.), vec3(1.,.8,.45), vS);
          gl_FragColor = vec4(c, (edge * .75 + .035) * vA); }`,
    })
    const mesh = new THREE.InstancedMesh(geometry, material, spots.length), m = new THREE.Matrix4()
    spots.forEach((s, i) => mesh.setMatrixAt(i, m.makeScale(1.86, 1.2, 1.86).setPosition(s.x, s.y, s.z)))
    mesh.frustumCulled = false
    return { mesh, gone, keys: spots.map((s) => keyOf(s.x, s.z)), left: spots.map((_, i) => i) }
  }, [spots, keyOf])
  useEffect(() => () => { state.mesh.geometry.dispose(); (state.mesh.material as THREE.Material).dispose(); state.mesh.dispose() }, [state])
  useFrame(() => {
    if (!state.left.length) { if (state.mesh.visible && clock.value > 0) state.mesh.visible = Array.from(state.gone.array).some((t) => clock.value - t < 0.5); return }
    const before = state.left.length
    state.left = state.left.filter((i) => { if (!built.has(state.keys[i])) return true; state.gone.setX(i, clock.value); return false })
    if (state.left.length !== before) state.gone.needsUpdate = true
  })
  return <primitive object={state.mesh} position={at} />
}
