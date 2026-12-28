import { useEffect, useState } from 'react'
import { Icon } from './Toolbar'

// Older Safari on iPad only knows the prefixed names; iPhones have neither, so the button stays hidden there.
type Doc = Document & { webkitFullscreenEnabled?: boolean; webkitFullscreenElement?: Element | null; webkitExitFullscreen?: () => void }
type Root = HTMLElement & { webkitRequestFullscreen?: () => void }
const doc = document as Doc
const allowed = doc.fullscreenEnabled || doc.webkitFullscreenEnabled || false
const isFull = () => !!(doc.fullscreenElement ?? doc.webkitFullscreenElement)

async function toggle() {
  const root = document.documentElement as Root
  try {
    if (isFull()) await (doc.exitFullscreen ? doc.exitFullscreen() : doc.webkitExitFullscreen?.())
    else await (root.requestFullscreen ? root.requestFullscreen({ navigationUI: 'hide' }) : root.webkitRequestFullscreen?.())
  } catch { /* The browser said no; the game carries on in the page. */ }
}

/** A button on the side of the screen, and the F key. */
export function Fullscreen() {
  const [full, setFull] = useState(isFull)
  useEffect(() => {
    if (!allowed) return
    const sync = () => setFull(isFull())
    const key = (e: KeyboardEvent) => {
      if (e.code === 'KeyF' && !e.repeat && !e.ctrlKey && !e.metaKey && !e.altKey && !(e.target instanceof HTMLInputElement)) void toggle()
    }
    document.addEventListener('fullscreenchange', sync)
    document.addEventListener('webkitfullscreenchange', sync)
    window.addEventListener('keydown', key)
    return () => {
      document.removeEventListener('fullscreenchange', sync)
      document.removeEventListener('webkitfullscreenchange', sync)
      window.removeEventListener('keydown', key)
    }
  }, [])
  if (!allowed) return null
  const label = full ? 'Leave full screen' : 'Full screen'
  return (
    // Let go of focus afterwards, or Space would press this again instead of jumping.
    <button type="button" className="full" aria-label={label} title={`${label} (F)`} onClick={(e) => { e.currentTarget.blur(); void toggle() }}>
      <Icon name={full ? 'shrink' : 'expand'} />
    </button>
  )
}
