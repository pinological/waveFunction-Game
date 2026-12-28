import { useMemo, useRef } from 'react'
import { MeshReflectorMaterial } from '@react-three/drei'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import { noise2 } from '../wfc/random'
import { sharedSky } from './Atmosphere'

/** Seamless ripple texture, generated in code. */
function ripples(): THREE.DataTexture {
  const n = 256, data = new Uint8Array(n * n * 4)
  const wrapped = (x: number, y: number, f: number, s: number) => {
    const u = x / n, v = y / n, at = (a: number, b: number) => noise2(a * f, b * f, s)
    return (at(u, v) * (1 - u) + at(u - 1, v) * u) * (1 - v) + (at(u, v - 1) * (1 - u) + at(u - 1, v - 1) * u) * v
  }
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const h = 128 + 90 * (wrapped(x, y, 8, 1) + wrapped(x, y, 19, 2) * 0.5)
    data.set([h, h, h, 255], (y * n + x) * 4)
  }
  const t = new THREE.DataTexture(data, n, n)
  t.wrapS = t.wrapT = THREE.RepeatWrapping
  t.repeat.set(26, 26)
  t.magFilter = THREE.LinearFilter
  t.minFilter = THREE.LinearMipmapLinearFilter
  t.generateMipmaps = true
  t.needsUpdate = true
  return t
}

export function Lake() {
  const map = useMemo(ripples, [])
  const drift = useRef(0), mesh = useRef<THREE.Mesh>(null!)
  useFrame((_, dt) => {
    drift.current += Math.min(dt, 0.1)
    ;(mesh.current.material as THREE.MeshStandardMaterial).color.copy(sharedSky.water)
    map.offset.set(drift.current * 0.012, drift.current * 0.02)
  })
  return (
    <mesh ref={mesh} rotation-x={-Math.PI / 2} receiveShadow>
      <circleGeometry args={[260, 96]} />
      <MeshReflectorMaterial resolution={768} mirror={0.55} mixStrength={1.1} blur={[220, 60]} mixBlur={0.7}
        roughness={0.55} metalness={0.1} distortionMap={map} distortion={0.22} bumpMap={map} bumpScale={0.6} />
    </mesh>
  )
}
