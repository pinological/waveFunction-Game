import { useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import { bodyMaterial } from '../game/rig'
import { geometries, materials } from './materials'

/** One invisible speck of every material, so none has to be compiled mid-run when a new kind of town appears. */
export function Warmup() {
  const specks = useMemo(() => [...[materials.island, bodyMaterial].map((material) => {
    const g = new THREE.BoxGeometry(1e-5, 1e-5, 1e-5)
    g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(72), 3))
    if (material === materials.island) g.deleteAttribute('normal')
    const mesh = new THREE.Mesh(g, material)
    mesh.castShadow = mesh.receiveShadow = true
    mesh.frustumCulled = false
    return mesh
  }), ...Object.values(materials).map((material) => {
    const mesh = new THREE.InstancedMesh(geometries.box, material, 1)
    mesh.setMatrixAt(0, new THREE.Matrix4().makeScale(1e-5, 1e-5, 1e-5))
    mesh.setColorAt(0, new THREE.Color(1, 1, 1))
    mesh.castShadow = mesh.receiveShadow = true
    mesh.frustumCulled = false
    return mesh
  })], [])
  // Once drawn and shadowed they have done their job; the compiled materials stay.
  const frames = useRef(0)
  useFrame(() => { if (frames.current < 12 && ++frames.current === 12) for (const m of specks) m.visible = false })
  return <>{specks.map((m) => <primitive key={m.uuid} object={m} dispose={null} />)}</>
}
