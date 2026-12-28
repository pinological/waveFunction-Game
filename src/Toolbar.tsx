import { useEffect, useRef, useState, type ReactNode } from 'react'

const PATHS = {
  place: 'M12 21s7-6.2 7-11.5A7 7 0 0 0 5 9.500C5 14.800 12 21 12 21zM12 12a2.500 2.500 0 1 0 0-5 2.500 2.500 0 0 0 0 5z',
  setting: 'M7 18h10a4 4 0 0 0 .6-7.950A6 6 0 0 0 6.100 9.700 4.200 4.200 0 0 0 7 18z',
  time: 'M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8zM12 2v2.500M12 19.500V22M2 12h2.500M19.500 12H22M4.900 4.900l1.800 1.800M17.300 17.300l1.800 1.800M4.900 19.100l1.800-1.800M17.300 6.700l1.800-1.800',
  weather: 'M7 14h10a3.500 3.500 0 0 0 .5-6.950A5.500 5.500 0 0 0 6.300 7.200 3.500 3.500 0 0 0 7 14zM8 17l-1 3M12.500 17l-1 3M17 17l-1 3',
  size: 'M3 21V11l5-4 5 4v10M13 21V5l4-2 4 2v16M2 21h20M7 14h2M16.500 9h1M16.500 13h1',
  shuffle: 'M3 7h3.500c4.500 0 6 10 10.500 10H21M3 17h3.500c1.600 0 2.800-1.300 3.800-3M13.700 10c1-1.700 2-3 3.300-3H21M18 4l3 3-3 3M18 14l3 3-3 3',
  tune: 'M4 7h9M17 7h3M4 17h3M11 17h9M15 9.500a2.500 2.500 0 1 0 0-5 2.500 2.500 0 0 0 0 5zM9 19.500a2.500 2.500 0 1 0 0-5 2.500 2.500 0 0 0 0 5z',
  look: 'M12 5v14M5 12h14M9.500 7.500L12 5l2.500 2.500M9.500 16.500L12 19l2.500-2.500M7.500 9.500L5 12l2.500 2.500M16.500 9.500L19 12l-2.500 2.500',
  draw: 'M20 4c-5 2-9 6-11 10l2 2c4-2 8-6 9-12zM8.500 14.500C6 14.500 5 16.500 5 18c0 1-.7 1.700-2 2 4 1 7.500 0 7.500-3.500',
  erase: 'M8 20h12M5.200 16.200l8.600-9.700a2 2 0 0 1 2.900-.1l3 2.900a2 2 0 0 1 .1 2.800L12.500 20H8.700l-3.400-3a.6.6 0 0 1-.1-.8zM9.500 11.500l6 5.500',
  undo: 'M8 5L4 9l4 4M4 9h10a5.500 5.500 0 0 1 0 11h-3',
  play: 'M8 5v14l11-7z',
  eye: 'M2.500 12S6 5.500 12 5.500 21.500 12 21.500 12 18 18.500 12 18.500 2.500 12 2.500 12zM12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z',
  sound: 'M4 9.500v5h3.500L12 18.500v-13L7.500 9.500zM15.500 9a4.200 4.200 0 0 1 0 6M18 6.500a8 8 0 0 1 0 11',
  close: 'M6 6l12 12M18 6L6 18',
  expand: 'M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5',
  shrink: 'M9 4v5H4M20 9h-5V4M15 20v-5h5M4 15h5v5',
}

export function Icon({ name }: { name: keyof typeof PATHS }) {
  return <svg viewBox="0 0 24 24" aria-hidden="true"><path d={PATHS[name]} /></svg>
}

export function Tool({ icon, label, onClick, expanded, main, active, disabled }: { icon: keyof typeof PATHS; label: string; onClick: () => void; expanded?: boolean; main?: boolean; active?: boolean; disabled?: boolean }) {
  return (
    <button type="button" className={main ? 'tool main' : 'tool'} onClick={onClick} aria-expanded={expanded} aria-pressed={active} disabled={disabled}>
      <Icon name={icon} />
      {label}
    </button>
  )
}

/** A tool that opens a small card above the bar. */
export function Menu({ icon, label, children }: { icon: keyof typeof PATHS; label: string; children: (close: () => void) => ReactNode }) {
  const [open, setOpen] = useState(false)
  const box = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) return
    const away = (e: PointerEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false) }
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false) }
    window.addEventListener('pointerdown', away)
    window.addEventListener('keydown', esc)
    return () => { window.removeEventListener('pointerdown', away); window.removeEventListener('keydown', esc) }
  }, [open])
  return (
    <div className="menu" ref={box}>
      {open && <div className="card">{children(() => setOpen(false))}</div>}
      <Tool icon={icon} label={label} expanded={open} onClick={() => setOpen(!open)} />
    </div>
  )
}

export function Options<T extends string>({ options, value, onPick }: { options: [T, string][]; value: T; onPick: (v: T) => void }) {
  return options.map(([o, note]) => (
    <button key={o} type="button" className="option" aria-pressed={o === value} onClick={() => onPick(o)}>
      {o}<small>{note}</small>
    </button>
  ))
}
