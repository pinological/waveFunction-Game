import { useEffect, useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import { hash, makeRng } from '../wfc/random'
import { CELL, cellCentre, levelY } from '../wfc/terrain'
import { bridgeHeight } from '../wfc/bridges'
import { floorRise } from '../wfc/walk'
import type { Village } from './buildVillage'
import { COAT, COW, HIDE, YAK } from './figures'
import { climate, lampAt } from './climate'
import { focus } from './materials'
import { beastGeometry, BUN, crowdDepth, crowdGeometry, crowdMaterial, TOPI, WOOL } from './people'

type Kind = 'man' | 'woman' | 'beast'
interface Walker { from: number; to: number; k: number; speed: number; wait: number; heading: number; load: boolean; kind: Kind; pitch: number; phase: number; stride: number; greet: number; size: number; seed: number; shown: number }

const SKIN = ['#c48a63', '#b37750', '#d29b72', '#a96b45']
const WEAR = {
  Sherpa: { coat: ['#8d2f3c', '#2f4f7d', '#5a3d6b', '#8a4a2a', '#2f5b50', '#4a3f52'], legs: ['#2d2a38', '#4a382e', '#3a4150'], hat: ['#d9a032', '#b3332e', '#2f7d8a', '#e8dcc4'] },
  Kathmandu: { coat: ['#c2283a', '#d9722b', '#2f7d6a', '#7a3a86', '#e8dcc4', '#35598c'], legs: ['#e6dcc8', '#4a4650', '#7a6a58'], hat: ['#8c2f3a', '#b3332e', '#3a3044', '#c98a2a'] },
}
const cache = new Map<string, THREE.BufferGeometry>()
const shape = (kind: Kind, theme: Village['theme']) => {
  const key = kind === 'beast' ? theme : kind
  if (!cache.has(key)) cache.set(key, kind === 'beast' ? beastGeometry(theme === 'Sherpa' ? YAK : COW) : crowdGeometry(kind === 'woman'))
  return cache.get(key)!
}

function populate({ graph, seed, theme }: Village): Walker[] {
  const rng = makeRng(hash(seed, 404))
  const spots = graph.flatMap((next, c) => (next.length ? [c] : []))
  for (let i = spots.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1))
    ;[spots[i], spots[j]] = [spots[j], spots[i]]
  }
  return spots.slice(0, Math.min(60, Math.ceil(spots.length * 0.5))).map((c, i) => {
    const kind: Kind = i % (theme === 'Sherpa' ? 5 : 9) === 1 ? 'beast' : rng() < 0.5 ? 'woman' : 'man'
    const child = kind !== 'beast' && rng() < 0.16
    return {
      from: c, to: graph[c][Math.floor(rng() * graph[c].length)], k: rng(), kind, pitch: 0, wait: 0, heading: 0, stride: 0, greet: 0, shown: 0,
      speed: kind === 'beast' ? 0.4 + rng() * 0.15 : child ? 1.1 + rng() * 0.5 : 0.55 + rng() * 0.45,
      load: !child && rng() < (kind === 'beast' ? 0.75 : 0.35), phase: rng() * 6, size: child ? 0.66 : 0.95 + rng() * 0.12, seed: rng(),
    }
  })
}

const UP = new THREE.Vector3(0, 1, 0), RIGHT = new THREE.Vector3(1, 0, 0)

/** People and animals on the lanes. `open` says which cells exist yet, while a town is being built. */
export function Villagers({ data, instant, at = [0, 0, 0], open }: { data: Village; instant: boolean; at?: [number, number, number]; open?: (cell: number) => boolean }) {
  const walkers = useMemo(() => populate(data), [data])
  const groups = useMemo(() => (['man', 'woman', 'beast'] as Kind[]).flatMap((kind) => {
    const who = walkers.filter((w) => w.kind === kind), n = who.length
    if (!n) return []
    const rng = makeRng(hash(data.seed, 405, n)), one = (list: string[]) => new THREE.Color(list[Math.floor(rng() * list.length)]).getHex()
    const wear = WEAR[data.theme]
    const geometry = shape(kind, data.theme).clone()
    const paint = new Float32Array(who.flatMap(() => (kind === 'beast' ? [one(data.theme === 'Sherpa' ? COAT : HIDE), 0, 0, 0] : [one(wear.coat), one(wear.legs), one(wear.hat), one(SKIN)])))
    const look = new Float32Array(who.flatMap((w) => [kind === 'woman' ? BUN : data.theme === 'Kathmandu' ? TOPI : rng() < 0.8 ? WOOL : TOPI, w.load ? 1 : 0, kind !== 'beast' && w.seed > 0.3 ? 1 : 0]))
    const anim = new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4).setUsage(THREE.DynamicDrawUsage)
    geometry.setAttribute('iPaint', new THREE.InstancedBufferAttribute(paint, 4))
    geometry.setAttribute('iLook', new THREE.InstancedBufferAttribute(look, 3))
    geometry.setAttribute('iAnim', anim)
    const mesh = new THREE.InstancedMesh(geometry, crowdMaterial, n)
    mesh.customDepthMaterial = crowdDepth
    mesh.castShadow = mesh.receiveShadow = true
    mesh.frustumCulled = false
    return [{ mesh, who, anim }]
  }), [data, walkers])
  const age = useRef(0)
  useEffect(() => {
    age.current = instant ? data.duration : 0
    return () => groups.forEach(({ mesh }) => { mesh.geometry.dispose(); mesh.dispose() })
  }, [groups, data, instant])
  const tmp = useMemo(() => ({ m: new THREE.Matrix4(), q: new THREE.Quaternion(), tilt: new THREE.Quaternion(), p: new THREE.Vector3(), s: new THREE.Vector3() }), [])

  useFrame((_, delta) => {
    const dt = Math.min(delta, 0.1)
    age.current += dt
    const { size, levels, cells, graph, bridges } = data
    const px = focus.at.x - at[0], py = focus.at.y - at[1], pz = focus.at.z - at[2]
    // Bad weather and the small hours send most people home.
    const indoors = Math.min(0.8, climate.now.rain * 0.55 + climate.now.snow * 0.2 + (lampAt(climate.hour).moon ? 0.5 : 0))
    const far = focus.on && Math.hypot(px, pz) > data.span + 34
    for (const { mesh, who, anim } of groups) {
      mesh.visible = !far
      if (far) continue
      who.forEach((w, n) => {
        // They come outdoors once the houses around them stand.
        const out = (open ? open(w.from) && open(w.to) : age.current > data.duration - 1) && w.seed >= indoors * 0.9
        w.shown = Math.min(1, Math.max(0, w.shown + (out ? dt : -dt) * 2.5))
        const ax = w.from % size, az = Math.floor(w.from / size), dx = (w.to % size) - ax, dz = Math.floor(w.to / size) - az
        const steps = Math.abs(dx) + Math.abs(dz), far = steps * CELL
        const half = w.k < 0.5, cell = half ? w.from : w.to
        const lx = half ? dx * w.k * 2 : -dx * (1 - w.k) * 2, lz = half ? dz * w.k * 2 : -dz * (1 - w.k) * 2
        const bridge = bridges.find((b) => (b.from === w.from && b.to === w.to) || (b.from === w.to && b.to === w.from))
        const y = 0.03 + (bridge ? bridgeHeight(bridge, (bridge.from === w.from ? w.k : 1 - w.k) * far) : levelY(levels[cell]) + floorRise(cells[cell], lx, lz))
        // Keep to the left, so people passing each other don't collide.
        const side = 0.3, x = cellCentre(ax, size) + dx * CELL * w.k + Math.cos(w.heading) * side, z = cellCentre(az, size) + dz * CELL * w.k - Math.sin(w.heading) * side
        // Someone running past is worth stopping and waving at.
        const close = focus.on && w.kind !== 'beast' && Math.hypot(px - x, pz - z) < 2.4 && Math.abs(py - y) < 1.2
        w.greet += ((close ? 1 : 0) - w.greet) * Math.min(1, dt * 6)
        const moving = w.wait <= 0 && !close && w.shown > 0.5
        if (moving) w.k += (dt * w.speed) / far
        else w.wait -= dt
        w.stride += ((moving ? Math.min(1, 0.5 + w.speed * 0.35) : 0) - w.stride) * Math.min(1, dt * 8)
        w.phase += moving ? (dt * w.speed * 6.2) / w.size : 0
        if (w.k >= 1) {
          w.k = 0
          const options = graph[w.to].filter((c) => c !== w.from)
          const next = options.length ? options[Math.floor(Math.random() * options.length)] : w.from
          w.from = w.to
          w.to = next
          if (!options.length || Math.random() < 0.12) w.wait = 1 + Math.random() * 4
        }
        const goal = close ? Math.atan2(px - x, pz - z) : Math.atan2(dx, dz)
        w.heading += Math.atan2(Math.sin(goal - w.heading), Math.cos(goal - w.heading)) * Math.min(1, dt * 7)
        if (w.kind === 'beast' && !bridge) {
          // Four-legged walkers lean with the stairs.
          const ahead = floorRise(cells[cell], lx + dx * 0.1, lz + dz * 0.1) - floorRise(cells[cell], lx - dx * 0.1, lz - dz * 0.1)
          w.pitch += (-Math.atan2(ahead, 0.2) * 0.85 - w.pitch) * Math.min(1, dt * 6)
        }
        const s = Math.max(0.0001, w.shown * w.size * (w.kind === 'beast' ? 1.12 : 1))
        tmp.p.set(x, y + Math.abs(Math.cos(w.phase)) * 0.018 * w.stride, z)
        tmp.q.setFromAxisAngle(UP, w.heading).multiply(tmp.tilt.setFromAxisAngle(RIGHT, w.pitch))
        mesh.setMatrixAt(n, tmp.m.compose(tmp.p, tmp.q, tmp.s.setScalar(s)))
        anim.setXYZW(n, w.phase, w.stride, w.greet, w.seed)
      })
      mesh.instanceMatrix.needsUpdate = true
      anim.needsUpdate = true
    }
  })
  return <>{groups.map(({ mesh }) => <primitive key={mesh.uuid} object={mesh} />)}</>
}
