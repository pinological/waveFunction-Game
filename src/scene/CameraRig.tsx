import { MOUSE, TOUCH, type PerspectiveCamera } from 'three'
import { useEffect, useRef } from 'react'
import { OrbitControls } from '@react-three/drei'
import { useFrame, useThree } from '@react-three/fiber'
import { CELL } from '../wfc/terrain'

/** While drawing, the left button (or one finger) paints and the right one looks around. */
export function CameraRig({ size, drawing, turning }: { size: number; drawing: boolean; /** Circle the town slowly until someone takes hold. */ turning: boolean }) {
  const half = (size * CELL) / 2
  const camera = useThree((s) => s.camera)
  const view = useThree((s) => s.size)
  const controls = useRef<React.ComponentRef<typeof OrbitControls>>(null)

  const idle = useRef({ held: false, since: 9, speed: 0 })
  useFrame((_, dt) => {
    const c = controls.current, s = idle.current
    if (!c) return
    s.since = s.held ? 0 : s.since + dt
    // Wait a few seconds after a drag, then ease back up to speed.
    const goal = turning && !drawing && s.since > 3 ? 0.55 : 0
    s.speed += (goal - s.speed) * (1 - Math.exp(-dt * (goal ? 0.8 : 9)))
    c.autoRotate = s.speed > 0.003
    c.autoRotateSpeed = s.speed * Math.min(dt, 0.05) * 60
  }, -2)
  useEffect(() => {
    // Portrait screens see a narrower slice, so stand further back.
    const back = window.innerWidth < window.innerHeight ? 1.6 : 1
    camera.position.set(half * 0.62 * back, half * 0.62 * back, half * 2.7 * back)
    controls.current?.update()
  }, [camera, half])

  useEffect(() => {
    // Lift the town a little so the bar doesn't cover its base.
    const lift = view.width > 720 ? 0.07 : 0.05
    ;(camera as PerspectiveCamera).setViewOffset(view.width, view.height, 0, view.height * lift, view.width, view.height)
  }, [camera, view])

  return (
    <OrbitControls onStart={() => { idle.current.held = true }} onEnd={() => { idle.current.held = false; idle.current.since = 0 }} key={String(drawing)} ref={controls} target={[half * 0.06, half * 0.5, 0]}
      mouseButtons={{ LEFT: drawing ? undefined : MOUSE.ROTATE, MIDDLE: MOUSE.DOLLY, RIGHT: MOUSE.ROTATE }}
      touches={{ ONE: drawing ? undefined : TOUCH.ROTATE, TWO: TOUCH.DOLLY_ROTATE }} makeDefault enableDamping dampingFactor={0.06} enablePan={false}
      minDistance={8} maxDistance={half * 4.6} minPolarAngle={0.45} maxPolarAngle={1.54} />
  )
}
