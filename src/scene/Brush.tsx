import { useEffect, useMemo, useRef } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import * as THREE from 'three'
import type { Stroke } from '../wfc/town'
import { CELL, STEP, WATER, cellCentre, levelY } from '../wfc/terrain'
import type { Village } from './buildVillage'
import { geometries } from './materials'

interface Props { village: Village; mode: Stroke['mode']; radius: number; height: number; onStroke: (s: Stroke) => void }

/** First cell the pointer ray meets: a building's walls or roof, or the open ground plane. */
function pick(ray: THREE.Ray, { size, tops }: Village): number {
  const p = new THREE.Vector3(), half = (size * CELL) / 2
  for (let d = 1; d < 200; d += 0.25) {
    ray.at(d, p)
    const x = Math.floor((p.x + half) / CELL), z = Math.floor((p.z + half) / CELL)
    const inside = x >= 0 && z >= 0 && x < size && z < size
    if (inside && tops[z * size + x] > 0 && p.y < levelY(tops[z * size + x])) return z * size + x
    if (p.y < levelY(1)) return inside ? z * size + x : -1
  }
  return -1
}

export function Brush({ village, mode, radius, height, onStroke }: Props) {
  const { camera, raycaster } = useThree()
  const canvas = useThree((s) => s.gl.domElement)
  const pointer = useRef<{ x: number; y: number } | null>(null)
  const painted = useRef<Set<number> | null>(null)
  const last = useRef(-1)
  const { size, levels, tops } = village

  const marks = useMemo(() => {
    const mesh = new THREE.InstancedMesh(geometries.box, new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.34, depthWrite: false, fog: false }), size * size)
    mesh.frustumCulled = false
    mesh.count = 0
    mesh.renderOrder = 5
    return mesh
  }, [size])
  const grid = useMemo(() => {
    const g = new THREE.GridHelper(size * CELL, size, '#ffffff', '#ffffff')
    Object.assign(g.material as THREE.Material, { transparent: true, opacity: 0.2, depthWrite: false, fog: false })
    g.position.y = levelY(1) - 0.05
    return g
  }, [size])
  useEffect(() => () => { (marks.material as THREE.Material).dispose(); marks.dispose() }, [marks])
  useEffect(() => () => { grid.geometry.dispose(); (grid.material as THREE.Material).dispose() }, [grid])

  const under = (c: number) => {
    const cx = c % size, cz = Math.floor(c / size), out: number[] = [], r = Math.ceil(radius)
    for (let z = cz - r; z <= cz + r; z++) for (let x = cx - r; x <= cx + r; x++)
      if (x >= 0 && z >= 0 && x < size && z < size && Math.hypot(x - cx, z - cz) <= radius + 0.2) out.push(z * size + x)
    return out
  }
  const aim = (at: { x: number; y: number }) => {
    const box = canvas.getBoundingClientRect()
    raycaster.setFromCamera(new THREE.Vector2(((at.x - box.left) / box.width) * 2 - 1, 1 - ((at.y - box.top) / box.height) * 2), camera)
    return pick(raycaster.ray, village)
  }
  /** Fill in the cells between two pointer positions, so quick strokes have no gaps. */
  const stamp = (c: number) => {
    if (!painted.current || c < 0) return
    const from = last.current < 0 ? c : last.current
    const n = Math.max(1, Math.abs((c % size) - (from % size)), Math.abs(Math.floor(c / size) - Math.floor(from / size)))
    for (let i = 0; i <= n; i++) {
      const x = Math.round((from % size) + ((c % size) - (from % size)) * (i / n))
      const z = Math.round(Math.floor(from / size) + (Math.floor(c / size) - Math.floor(from / size)) * (i / n))
      for (const u of under(z * size + x)) painted.current.add(u)
    }
    last.current = c
  }

  const live = useRef({ aim, stamp, onStroke, mode, height })
  live.current = { aim, stamp, onStroke, mode, height }
  useEffect(() => {
    const down = (e: PointerEvent) => {
      if (e.button !== 0 || !e.isPrimary) { painted.current = null; return }
      pointer.current = { x: e.clientX, y: e.clientY }
      painted.current = new Set()
      last.current = -1
      live.current.stamp(live.current.aim(pointer.current))
      try { canvas.setPointerCapture(e.pointerId) } catch { /* Synthetic pointers can't be captured. */ }
    }
    const move = (e: PointerEvent) => {
      if (!e.isPrimary) return
      pointer.current = { x: e.clientX, y: e.clientY }
      if (painted.current) live.current.stamp(live.current.aim(pointer.current))
    }
    const up = (e: PointerEvent) => {
      if (!e.isPrimary || !painted.current) return
      const cells = [...painted.current]
      painted.current = null
      if (cells.length && e.type !== 'pointercancel') live.current.onStroke({ cells, mode: live.current.mode, height: live.current.height })
    }
    const leave = () => { if (!painted.current) pointer.current = null }
    canvas.addEventListener('pointerdown', down)
    canvas.addEventListener('pointermove', move)
    canvas.addEventListener('pointerup', up)
    canvas.addEventListener('pointercancel', up)
    canvas.addEventListener('pointerleave', leave)
    canvas.style.cursor = 'crosshair'
    return () => {
      canvas.removeEventListener('pointerdown', down)
      canvas.removeEventListener('pointermove', move)
      canvas.removeEventListener('pointerup', up)
      canvas.removeEventListener('pointercancel', up)
      canvas.removeEventListener('pointerleave', leave)
      canvas.style.cursor = ''
    }
  }, [canvas])

  useFrame(() => {
    const hover = pointer.current ? aim(pointer.current) : -1
    const show = new Set([...(painted.current ?? []), ...(hover >= 0 ? under(hover) : [])])
    const m = new THREE.Matrix4()
    let n = 0
    for (const c of show) {
      const built = levels[c] === WATER ? 0 : tops[c]
      if (mode === 'erase' && !built) continue
      const y0 = levelY(1) - 0.1, y1 = mode === 'erase' ? levelY(built) + 0.9 : levelY(Math.max(built, height)) + 0.1
      marks.setMatrixAt(n++, m.makeScale(CELL * 0.96, Math.max(STEP * 0.4, y1 - y0), CELL * 0.96).setPosition(cellCentre(c % size, size), (y0 + y1) / 2, cellCentre(Math.floor(c / size), size)))
    }
    marks.count = n
    marks.instanceMatrix.needsUpdate = true
    const paint = marks.material as THREE.MeshBasicMaterial
    paint.color.set(mode === 'erase' ? '#ff4d3d' : '#ffe2a0')
    paint.opacity = mode === 'erase' ? 0.3 : 0.1
  })
  return <><primitive object={marks} /><primitive object={grid} /></>
}
