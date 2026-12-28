import { useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import { groundHeight } from '../wfc/terrain'
import { focus, mountainMaterial } from './materials'
import { quality } from './quality'

const RINGS = quality.lite ? 170 : 340, SPOKES = quality.lite ? 450 : 900, INNER = 60, REACH = 640

/** A ring of land around the lake, finer near the shore than at the horizon. */
let shared: THREE.BufferGeometry | undefined
function makeLand(): THREE.BufferGeometry {
  const pos = new Float32Array((RINGS + 1) * (SPOKES + 1) * 3)
  const index = new Uint32Array(RINGS * SPOKES * 6)
  let k = 0
  for (let r = 0; r <= RINGS; r++) {
    const radius = INNER * Math.pow(REACH / INNER, r / RINGS)
    for (let s = 0; s <= SPOKES; s++) {
      const a = ((s % SPOKES) / SPOKES) * Math.PI * 2, v = r * (SPOKES + 1) + s
      const x = Math.sin(a) * radius, z = -Math.cos(a) * radius
      pos.set([x, groundHeight(x, z), z], v * 3)
      if (r < RINGS && s < SPOKES) {
        index.set([v, v + 1, v + SPOKES + 1, v + 1, v + SPOKES + 2, v + SPOKES + 1], k)
        k += 6
      }
    }
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3))
  g.setIndex(new THREE.BufferAttribute(index, 1))
  g.computeVertexNormals()
  return g
}

/** `sunk` lowers the land so only the peaks stand above the clouds. */
export function Mountains({ sunk }: { sunk: boolean }) {
  const geometry = useMemo(() => (shared ??= makeLand()), [])
  const mesh = useRef<THREE.Mesh>(null!)
  // In the sky the peaks keep their distance, however far you travel.
  useFrame(() => { const go = sunk && focus.on; mesh.current.position.set(go ? focus.at.x : 0, sunk ? -36 : 0, go ? focus.at.z : 0) })
  return <mesh ref={mesh} position-y={sunk ? -36 : 0} geometry={geometry} material={mountainMaterial} />
}
