import { useEffect, useMemo } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { geometries, materials } from '../scene/materials'
import type { Bell } from './goals'
import type { Player } from './physics'

const piece = (g: THREE.BufferGeometry, y: number, w: number, h = w) => (g.index ? g.toNonIndexed() : g.clone()).applyMatrix4(new THREE.Matrix4().makeScale(w, h, w).setPosition(0, y, 0))
const shape = mergeGeometries([piece(geometries.dome, 0.02, 0.3, 0.44), piece(geometries.cylinder, 0, 0.36, 0.05), piece(geometries.sphere, -0.06, 0.1), piece(geometries.sphere, 0.27, 0.09)])!
const beam = new THREE.CylinderGeometry(0.11, 0.11, 15, 8, 1, true).translate(0, 7.5, 0)
const glow = new THREE.MeshBasicMaterial({ color: '#ffd873', transparent: true, opacity: 0.2, blending: THREE.AdditiveBlending, depthWrite: false, fog: false })
const m = new THREE.Matrix4(), gone = new THREE.Matrix4().makeScale(0, 0, 0)

/** Golden bells on the rooftops, all drawn together. `taken` is kept by whoever is counting. */
export function Bells({ bells, player, taken, shown, onTake }: { bells: Bell[]; player: Player; taken: Set<number>; shown: (b: Bell) => boolean; onTake: () => void }) {
  const [gold, light] = useMemo(() => [new THREE.InstancedMesh(shape, materials.gold, Math.max(1, bells.length)), new THREE.InstancedMesh(beam, glow, Math.max(1, bells.length))].map((mesh) => {
    mesh.count = bells.length
    const box = new THREE.Box3()
    bells.forEach((b, i) => { mesh.setColorAt(i, new THREE.Color(1, 1, 1)); box.expandByPoint(new THREE.Vector3(b.x, b.y - 1, b.z)).expandByPoint(new THREE.Vector3(b.x, b.y + 15, b.z)) })
    mesh.boundingSphere = box.getBoundingSphere(new THREE.Sphere())
    return mesh
  }), [bells])
  gold.castShadow = true
  useEffect(() => () => { gold.dispose(); light.dispose() }, [gold, light])
  useFrame(({ clock }) => {
    const t = clock.elapsedTime
    bells.forEach((b, i) => {
      const here = !taken.has(i) && shown(b)
      if (here) m.makeRotationY(t * 1.6 + i).setPosition(b.x, b.y + Math.sin(t * 2 + i) * 0.06, b.z)
      gold.setMatrixAt(i, here ? m : gone)
      light.setMatrixAt(i, here ? m : gone)
      if (here && Math.hypot(player.x - b.x, player.z - b.z) < 0.7 && Math.abs(player.y + 0.4 - b.y) < 0.9) {
        taken.add(i)
        onTake()
      }
    })
    gold.instanceMatrix.needsUpdate = light.instanceMatrix.needsUpdate = true
  })
  return <><primitive object={gold} /><primitive object={light} /></>
}
