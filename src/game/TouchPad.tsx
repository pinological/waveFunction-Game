import { useEffect, useRef } from 'react'
import { Icon } from '../Toolbar'
import { pad, resetPad, steer } from './pad'
import { wake } from './sound'

const REACH = 56
const press = (code: string, key = code) => window.dispatchEvent(new KeyboardEvent('keydown', { code, key }))

/** Thumb controls: the left side moves, the right side looks, and buttons do the rest. */
export function TouchPad() {
  const knob = useRef<HTMLElement>(null), ring = useRef<HTMLDivElement>(null)
  const stick = useRef<{ id: number; x: number; y: number } | null>(null), eye = useRef<{ id: number; x: number; y: number } | null>(null)
  useEffect(() => {
    const lost = () => { stick.current = eye.current = null; resetPad() }
    window.addEventListener('blur', lost)
    return () => { window.removeEventListener('blur', lost); resetPad() }
  }, [])
  const hold = (e: React.PointerEvent) => { e.preventDefault(); e.currentTarget.setPointerCapture(e.pointerId); wake() }

  const place = (x: number, y: number) => {
    ring.current!.style.left = `${x}px`
    ring.current!.style.top = `${y}px`
    ring.current!.classList.add('on')
  }
  const letGo = (e: React.PointerEvent) => {
    if (stick.current?.id !== e.pointerId) return
    stick.current = null
    steer(0, 0, REACH)
    ring.current!.classList.remove('on')
    ring.current!.style.left = ring.current!.style.top = ''
    knob.current!.style.transform = ''
  }
  const unlook = (e: React.PointerEvent) => { if (eye.current?.id === e.pointerId) eye.current = null }
  const jump = (on: boolean) => () => { pad.jump = on }

  return (
    <div className="pad" onContextMenu={(e) => e.preventDefault()}>
      <div className="zone move" aria-label="Move"
        onPointerDown={(e) => { if (stick.current) return; hold(e); stick.current = { id: e.pointerId, x: e.clientX, y: e.clientY }; place(e.clientX, e.clientY) }}
        onPointerMove={(e) => {
          const s = stick.current
          if (s?.id !== e.pointerId) return
          const dx = e.clientX - s.x, dy = e.clientY - s.y, k = steer(dx, dy, REACH)
          knob.current!.style.transform = `translate(${dx * k}px, ${dy * k}px)`
        }}
        onPointerUp={letGo} onPointerCancel={letGo}>
        <div className="ring" ref={ring}><i ref={knob} /></div>
      </div>
      <div className="zone look" aria-label="Look around"
        onPointerDown={(e) => { if (eye.current) return; hold(e); eye.current = { id: e.pointerId, x: e.clientX, y: e.clientY } }}
        onPointerMove={(e) => {
          const s = eye.current
          if (s?.id !== e.pointerId) return
          pad.turnX += e.clientX - s.x
          pad.turnY += e.clientY - s.y
          s.x = e.clientX
          s.y = e.clientY
        }}
        onPointerUp={unlook} onPointerCancel={unlook} />
      <button type="button" className="jump" onPointerDown={(e) => { hold(e); pad.jump = true }} onPointerUp={jump(false)} onPointerCancel={jump(false)}>Jump</button>
      <div className="extras">
        <button type="button" aria-label="Skip time" onClick={() => press('KeyT')}><Icon name="time" /></button>
        <button type="button" aria-label="Change weather" onClick={() => press('KeyR')}><Icon name="weather" /></button>
        <button type="button" aria-label="Switch view" onClick={() => press('KeyV')}><Icon name="eye" /></button>
        <button type="button" aria-label="Sound on or off" onClick={() => press('KeyM')}><Icon name="sound" /></button>
        <button type="button" aria-label="Stop playing" onClick={() => press('Escape')}><Icon name="close" /></button>
      </div>
    </div>
  )
}
