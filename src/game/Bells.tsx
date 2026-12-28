import { useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import { geometries, materials } from '../scene/materials'
import type { Bell } from './goals'
import type { Player } from './physics'

/** Golden bells on the rooftops. `taken` is kept by whoever is counting. */
export function Bells({ bells, player, taken, shown, onTake }: { bells: Bell[]; player: Player; taken: Set<number>; shown: (b: Bell) => boolean; onTake: () => void }) {
  const groups = useRef<(THREE.Group | null)[]>([])
  const beam = useMemo(() => new THREE.MeshBasicMaterial({ color: '#ffd873', transparent: true, opacity: 0.2, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }), [])
  useFrame((state) => {
    bells.forEach((b, i) => {
      const g = groups.current[i]
      if (!g) return
      g.visible = !taken.has(i) && shown(b)
      if (!g.visible) return
      g.rotation.y = state.clock.elapsedTime * 1.6 + i
      g.position.y = b.y + Math.sin(state.clock.elapsedTime * 2 + i) * 0.06
      if (Math.hypot(player.x - b.x, player.z - b.z) < 0.7 && Math.abs(player.y + 0.4 - b.y) < 0.9) {
        taken.add(i)
        onTake()
      }
    })
  })
  return bells.map((b, i) => (
    <group key={i} visible={false} ref={(g) => { groups.current[i] = g }} position={[b.x, b.y, b.z]}>
      <mesh geometry={geometries.dome} material={materials.gold} position={[0, 0.02, 0]} scale={[0.3, 0.44, 0.3]} castShadow />
      <mesh geometry={geometries.cylinder} material={materials.gold} scale={[0.36, 0.05, 0.36]} castShadow />
      <mesh geometry={geometries.sphere} material={materials.gold} position={[0, -0.06, 0]} scale={0.1} />
      <mesh geometry={geometries.sphere} material={materials.gold} position={[0, 0.27, 0]} scale={0.09} />
      <mesh geometry={geometries.cylinder} material={beam} position={[0, 7.5, 0]} scale={[0.22, 15, 0.22]} />
    </group>
  ))
}
