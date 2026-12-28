import { useEffect, useMemo, useRef } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import * as THREE from 'three'
import type { ThemeName } from '../scene/themes'
import { focus } from '../scene/materials'
import { advance, between, HEIGHT, type Move, type Player, type Solids } from './physics'
import { pad } from './pad'
import { HeroRig } from './rig'
import { happen, rush, step, toggleSound } from './sound'

const KEYS: Record<string, [number, number]> = {
  KeyW: [0, -1], ArrowUp: [0, -1], KeyS: [0, 1], ArrowDown: [0, 1],
  KeyA: [-1, 0], ArrowLeft: [-1, 0], KeyD: [1, 0], ArrowRight: [1, 0],
}
const SAY: Record<Move, string> = {
  idle: 'Ready', run: 'Running', jump: 'Jump', fall: 'In the air', wallrun: 'Wall run', climb: 'Climbing', vault: 'Vault', scramble: 'Up the wall', roll: 'Roll', glide: 'Gliding',
}

const PUFFS = 36
/** Little clouds of dust kicked up by feet and landings. */
function makeDust() {
  const mesh = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(0.5, 1), new THREE.MeshStandardMaterial({ color: '#e6d6c2', transparent: true, opacity: 0.42, depthWrite: false, roughness: 1 }), PUFFS)
  mesh.frustumCulled = false
  const bits = Array.from({ length: PUFFS }, () => ({ x: 0, y: -99, z: 0, vx: 0, vy: 0, vz: 0, age: 9, size: 0 }))
  let next = 0
  const m = new THREE.Matrix4()
  return {
    mesh,
    puff(x: number, y: number, z: number, n: number, force: number) {
      for (let i = 0; i < n; i++) {
        const a = Math.random() * 6.28, f = force * (0.5 + Math.random() * 0.5)
        Object.assign(bits[next++ % PUFFS], { x, y: y + 0.03, z, vx: Math.cos(a) * f, vy: 0.25 + Math.random() * 0.35, vz: Math.sin(a) * f, age: 0, size: 0.05 + Math.random() * 0.07 + force * 0.04 })
      }
    },
    update(dt: number) {
      bits.forEach((b, i) => {
        b.age += dt
        const slow = Math.exp(-dt * 4)
        b.x += b.vx * dt; b.y += b.vy * dt; b.z += b.vz * dt
        b.vx *= slow; b.vz *= slow; b.vy *= slow
        const t = b.age / 0.6, s = t < 1 ? b.size * (0.5 + 1.2 * t) * (1 - t * t) : 0.0001
        mesh.setMatrixAt(i, m.makeScale(s, s, s).setPosition(b.x, b.y, b.z))
      })
      mesh.instanceMatrix.needsUpdate = true
    },
    dispose() { mesh.geometry.dispose(); (mesh.material as THREE.Material).dispose(); mesh.dispose() },
  }
}

interface Props { world: Solids; player: Player; theme: ThemeName; hud: React.RefObject<HTMLElement | null>; flow: React.RefObject<HTMLElement | null> }

export function Hero({ world, player, theme, hud, flow }: Props) {
  const camera = useThree((s) => s.camera) as THREE.PerspectiveCamera
  const canvas = useThree((s) => s.gl.domElement)
  const look = useRef({ yaw: 0, pitch: 0.24, dist: 3.4, still: 0, own: false })
  const keys = useRef(new Set<string>())
  const sim = useRef({ spare: 0, y: player.y, cx: player.x, cy: player.y, cz: player.z, tilt: 0, far: 3.4, steps: 0, dip: 0, roll: 0 })
  const view = useRef({ x: player.x, y: player.y, z: player.z })
  const rig = useMemo(() => new HeroRig(theme === 'Kathmandu' ? '#7a3a86' : '#e2b040'), [theme])
  const dust = useMemo(makeDust, [])
  useEffect(() => () => rig.dispose(), [rig])
  useEffect(() => () => dust.dispose(), [dust])

  useEffect(() => {
    const held = keys.current
    const down = (e: KeyboardEvent) => {
      if (e.code in KEYS || e.code === 'Space' || e.code.startsWith('Shift')) { held.add(e.code); e.preventDefault() }
      if (e.repeat) return
      if (e.code === 'KeyV') look.current.own = !look.current.own
      if (e.code === 'KeyM') toggleSound()
    }
    const up = (e: KeyboardEvent) => held.delete(e.code)
    const clear = () => held.clear()
    const turn = (e: PointerEvent) => {
      if (e.pointerType === 'touch') return
      if (document.pointerLockElement !== canvas && !(e.buttons & 1)) return
      look.current.still = 0
      look.current.yaw -= e.movementX * 0.0042
      look.current.pitch = THREE.MathUtils.clamp(look.current.pitch + e.movementY * 0.0034, -0.95, 1.25)
    }
    const zoom = (e: WheelEvent) => { look.current.dist = THREE.MathUtils.clamp(look.current.dist + e.deltaY * 0.003, 1.6, 9) }
    window.addEventListener('keydown', down)
    window.addEventListener('keyup', up)
    window.addEventListener('blur', clear)
    window.addEventListener('pointermove', turn)
    canvas.addEventListener('wheel', zoom, { passive: true })
    const { fov, near } = camera
    camera.clearViewOffset()
    camera.fov = 58
    camera.near = 0.08
    camera.updateProjectionMatrix()
    focus.on = true
    return () => {
      window.removeEventListener('keydown', down)
      window.removeEventListener('keyup', up)
      window.removeEventListener('blur', clear)
      window.removeEventListener('pointermove', turn)
      canvas.removeEventListener('wheel', zoom)
      camera.fov = fov
      camera.near = near
      camera.up.set(0, 1, 0)
      camera.updateProjectionMatrix()
      focus.on = false
      focus.at.set(0, -999, 0)
      rush(0)
    }
  }, [camera, canvas])

  useFrame((state, delta) => {
    const dt = Math.min(delta, 0.1), p = player, s = sim.current, l = look.current
    const ease = (k: number) => 1 - Math.exp(-dt * k)
    let mx = 0, mz = 0
    for (const k of keys.current) if (KEYS[k]) { mx += KEYS[k][0]; mz += KEYS[k][1] }
    if (pad.turnX || pad.turnY) {
      l.still = 0
      l.yaw -= pad.turnX * 0.0062
      l.pitch = THREE.MathUtils.clamp(l.pitch + pad.turnY * 0.0046, -0.95, 1.25)
      pad.turnX = pad.turnY = 0
    }
    mx += pad.x; mz += pad.z
    const n = Math.max(1, Math.hypot(mx, mz)), sin = Math.sin(l.yaw), cos = Math.cos(l.yaw)
    const before = p.splashes
    s.spare = advance(p, {
      x: (mx * cos + mz * sin) / n, z: (-mx * sin + mz * cos) / n,
      sprint: pad.sprint || keys.current.has('ShiftLeft') || keys.current.has('ShiftRight'), jump: pad.jump || keys.current.has('Space'),
    }, world, s.spare + dt)
    const back = p.splashes !== before
    const v = between(p, s.spare, view.current)
    if (back) s.y = v.y
    focus.at.set(v.x, v.y, v.z)

    // Steps are climbed in small hops; smooth them out for the eye.
    s.y += (v.y - s.y) * (p.climb || Math.abs(v.y - s.y) > 0.6 ? 1 : ease(p.grounded ? 18 : 60))
    rig.update(p, v, s.y, dt, state.clock.elapsedTime)
    const speed = Math.hypot(p.vx, p.vz)
    if (rig.steps !== s.steps) {
      s.steps = rig.steps
      if (p.grounded || p.move === 'wallrun') step()
      if (p.grounded && speed > 3.5) dust.puff(p.x, p.y, p.z, 1, 0.25)
    }
    for (const what of p.news.splice(0)) {
      happen(what)
      if (what === 'land') { dust.puff(p.x, p.y, p.z, 5, 0.9); s.dip = Math.max(s.dip, 0.1) }
      if (what === 'thud') { dust.puff(p.x, p.y, p.z, 9, 1.6); s.dip = 0.24 }
      if (what === 'jump' || what === 'kick') dust.puff(p.x, p.y, p.z, 3, 0.5)
    }
    dust.update(dt)
    rush(THREE.MathUtils.clamp((Math.hypot(speed, p.vy) - 4) / 9, 0, 1) * (p.grounded ? 0.5 : 1))

    // The camera trails a touch behind so climbs and landings don't jolt it,
    // and swings round behind a runner who isn't steering with the mouse.
    const trail = back ? 1 : ease(16)
    // Look slightly ahead of where you're running.
    const lead = p.climb ? 0 : 0.09
    s.cx += (v.x + p.vx * lead - s.cx) * trail
    s.cy += (v.y - s.cy) * (back ? 1 : ease(p.move === 'fall' ? 14 : 9))
    s.cz += (v.z + p.vz * lead - s.cz) * trail
    s.dip *= Math.exp(-dt * 8)
    l.still += dt
    const behind = Math.atan2(Math.sin(Math.atan2(p.vx, p.vz) + Math.PI - l.yaw), Math.cos(Math.atan2(p.vx, p.vz) + Math.PI - l.yaw))
    if (l.still > 1.2 && speed > 1 && mz < 0 && !p.climb) l.yaw += behind * ease(1.6)
    // Tip into wall runs and glides.
    const side = p.move === 'wallrun' && p.wall ? Math.sign(cos * p.wall.nx - sin * p.wall.nz) * 0.09 : p.move === 'glide' ? THREE.MathUtils.clamp(-mx, -1, 1) * 0.07 : 0
    s.roll += (side - s.roll) * ease(6)

    if (l.own) {
      const hx = v.x, hy = s.y + HEIGHT * 0.9 - s.dip * 0.6, hz = v.z
      rig.root.visible = false
      camera.position.set(hx, hy, hz)
      camera.lookAt(hx - sin * Math.cos(l.pitch), hy - Math.sin(l.pitch - 0.24), hz - cos * Math.cos(l.pitch))
      s.far = 1
    } else {
      const hx = s.cx, hy = s.cy + HEIGHT * 1.15 - s.dip, hz = s.cz, want = l.dist + (p.move === 'glide' ? 1.4 : 0) + p.flow * 0.5
      const clearance = (pitch: number) => {
        const dx = sin * Math.cos(pitch), dy = Math.sin(pitch), dz = cos * Math.cos(pitch)
        let far = 0.25
        while (far < want && world.free(hx + dx * (far + 0.15), hy + dy * (far + 0.15) - 0.1, hz + dz * (far + 0.15), 0.1, 0.2)) far += 0.1
        return far
      }
      // Under arches and eaves, duck to whichever angle sees furthest.
      let tilt = 0, room = clearance(l.pitch)
      if (room < want * 0.7) for (const t of [-0.25, 0.3, -0.5, 0.6]) {
        const r = clearance(l.pitch + t)
        if (r > room + 0.4) { room = r; tilt = t }
      }
      s.tilt += (tilt - s.tilt) * ease(7)
      const pitch = l.pitch + s.tilt, open = clearance(pitch)
      // Close in at once so walls never cut through; ease back out.
      s.far = open < s.far ? Math.max(open, s.far - dt * 26) : s.far + (open - s.far) * ease(4)
      rig.root.visible = s.far > 0.7
      camera.position.set(hx + sin * Math.cos(pitch) * s.far, hy + Math.sin(pitch) * s.far, hz + cos * Math.cos(pitch) * s.far)
      camera.lookAt(hx, hy, hz)
    }
    camera.rotateZ(s.roll)
    // Upright phones see a narrow slice, so widen the lens there.
    const wide = (l.own ? 72 : camera.aspect < 0.8 ? 70 : 58) + Math.max(0, Math.hypot(speed, p.vy * 0.5) - 3) * 3
    camera.fov += (Math.min(wide, 88) - camera.fov) * ease(5)
    camera.updateProjectionMatrix()

    if (hud.current) {
      const text = back ? 'Back to your last foothold' : SAY[p.move]
      if (hud.current.textContent !== text) hud.current.textContent = text
      hud.current.dataset.at = `${p.x.toFixed(2)},${p.y.toFixed(2)},${p.z.toFixed(2)},${l.yaw.toFixed(3)}`
    }
    if (flow.current) flow.current.style.transform = `scaleX(${p.flow.toFixed(3)})`
  })
  return <><primitive object={rig.root} /><primitive object={dust.mesh} /></>
}
