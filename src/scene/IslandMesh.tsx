import { useEffect, useMemo } from 'react'
import * as THREE from 'three'
import type { Island } from './island'
import { materials } from './materials'

export function IslandMesh({ island }: { island: Island }) {
  const geometry = useMemo(() => {
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.BufferAttribute(island.geometry.position, 3))
    g.setAttribute('color', new THREE.BufferAttribute(island.geometry.color, 3))
    g.setIndex(new THREE.BufferAttribute(island.geometry.index, 1))
    // Faces are lit flat, straight from the shape, so no normals are needed.
    g.computeBoundingSphere()
    return g
  }, [island])
  useEffect(() => () => geometry.dispose(), [geometry])
  return <mesh geometry={geometry} material={materials.island} castShadow receiveShadow />
}
