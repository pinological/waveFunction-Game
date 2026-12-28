import { useEffect, useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import type { Batch, Village as VillageData } from './buildVillage'
import { geometries, materials } from './materials'

const GROW = 0.55

function makeMesh(b: Batch) {
  const n = b.starts.length
  const mesh = new THREE.InstancedMesh(geometries[b.geometry], materials[b.material], n)
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
  mesh.instanceColor = new THREE.InstancedBufferAttribute(b.colors, 3)
  mesh.receiveShadow = b.material !== 'foam'
  mesh.castShadow = mesh.receiveShadow && !b.fine
  mesh.matrixAutoUpdate = false
  // Instances move while they pop in, so bounds worked out early would be wrong.
  mesh.frustumCulled = false
  mesh.count = 0
  return { mesh, batch: b, done: 0 }
}

const easeOutBack = (t: number) => 1 + 2.4 * (t - 1) ** 3 + 1.4 * (t - 1) ** 2

export function Village({ data, instant }: { data: VillageData; instant: boolean }) {
  const parts = useMemo(() => data.batches.map(makeMesh), [data])
  const ghosts = useMemo(() => {
    const mesh = new THREE.InstancedMesh(
      geometries.box,
      new THREE.MeshBasicMaterial({ color: '#8fc4ff', transparent: true, opacity: 0.1, depthWrite: false, blending: THREE.AdditiveBlending }),
      data.ghosts.length,
    )
    const m = new THREE.Matrix4()
    data.ghosts.forEach((g, i) => mesh.setMatrixAt(i, m.makeScale(1.5, 0.9, 1.5).setPosition(g.x, g.y, g.z)))
    mesh.frustumCulled = false
    return mesh
  }, [data])
  const time = useRef(0)

  useEffect(() => {
    time.current = instant ? data.duration + 1 : 0
    for (const p of parts) p.done = 0
    return () => {
      for (const p of parts) p.mesh.dispose()
      ghosts.dispose()
      ;(ghosts.material as THREE.Material).dispose()
    }
  }, [data, parts, ghosts, instant])

  useFrame((_, dt) => {
    // Cap the step so a slow first frame doesn't skip the animation.
    time.current += Math.min(dt, 0.1)
    const t = time.current
    while (ghosts.count > 0 && data.ghosts[ghosts.count - 1].until <= t) ghosts.count--
    ghosts.visible = ghosts.count > 0

    for (const p of parts) {
      const { starts, matrices, pivots } = p.batch
      const n = starts.length
      if (p.done >= n) continue
      const out = p.mesh.instanceMatrix.array as Float32Array
      const first = p.done
      let i = first
      for (; i < n && starts[i] <= t; i++) {
        const k = Math.min(1, (t - starts[i]) / GROW)
        const s = k >= 1 ? 1 : Math.max(0.001, easeOutBack(k))
        const m = i * 16
        for (let e = 0; e < 12; e++) out[m + e] = matrices[m + e] * (e % 4 === 3 ? 1 : s)
        for (let e = 0; e < 3; e++) out[m + 12 + e] = pivots[i * 3 + e] + (matrices[m + 12 + e] - pivots[i * 3 + e]) * s
        out[m + 15] = 1
        if (k >= 1 && i === p.done) p.done++
      }
      if (i > first) {
        p.mesh.count = i
        p.mesh.instanceMatrix.clearUpdateRanges()
        p.mesh.instanceMatrix.addUpdateRange(first * 16, (i - first) * 16)
        p.mesh.instanceMatrix.needsUpdate = true
      }
    }
  })

  return (
    <>
      {parts.map((p) => <primitive key={p.mesh.uuid} object={p.mesh} />)}
      <primitive object={ghosts} />
    </>
  )
}
