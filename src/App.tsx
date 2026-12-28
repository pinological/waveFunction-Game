import { PerformanceMonitor } from '@react-three/drei'
import { Canvas } from '@react-three/fiber'
import { useEffect, useMemo, useRef, useState } from 'react'
import { wake } from './game/sound'
import { TouchPad } from './game/TouchPad'
import { World, type Hud } from './game/World'
import { Brush } from './scene/Brush'
import { buildVillage } from './scene/buildVillage'
import { Atmosphere } from './scene/Atmosphere'
import { CameraRig } from './scene/CameraRig'
import { Effects } from './scene/Effects'
import { Grass } from './scene/Grass'
import { openGround } from './scene/ground'
import { plant } from './scene/lawn'
import { IslandMesh } from './scene/IslandMesh'
import { Lake } from './scene/Lake'
import { Mountains } from './scene/Mountains'
import { quality } from './scene/quality'
import type { WeatherName } from './scene/climate'
import { type SettingName, type ThemeName } from './scene/themes'
import type { TimeName } from './scene/times'
import { Valley } from './scene/Valley'
import { Village } from './scene/Village'
import { Villagers } from './scene/Villagers'
import { Warmup } from './scene/Warmup'
import { Fullscreen } from './Fullscreen'
import { Menu, Options, Tool } from './Toolbar'
import { CELL } from './wfc/terrain'
import { SIZES, type SizeName } from './wfc/sizes'
import { editTown, makeTown, type Stroke, type Town } from './wfc/town'

const calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches
const MAX_SEED = 99999
const SHARP = Math.min(window.devicePixelRatio, quality.lite ? 1.75 : 1.5)

export function App() {
  const [seed, setSeed] = useState(2024)
  const [draft, setDraft] = useState('2024')
  const [theme, setTheme] = useState<ThemeName>('Sherpa')
  const [setting, setSetting] = useState<SettingName>('Sky')
  const [size, setSize] = useState<SizeName>('Medium')
  const [time, setTime] = useState<TimeName>('Dusk')
  const [effects, setEffects] = useState(true)
  const [weather, setWeather] = useState<WeatherName>('Changing')
  const [playing, setPlaying] = useState(false)
  const [turning, setTurning] = useState(!calm)
  const [lite, setLite] = useState(quality.lite)
  const [touch, setTouch] = useState(quality.lite)
  const [tool, setTool] = useState<'look' | Stroke['mode']>('look')
  const [radius, setRadius] = useState(2)
  const [height, setHeight] = useState(5)
  const [message, setMessage] = useState('')
  const generated = useMemo(() => makeTown(SIZES[size], seed), [size, seed])
  // Edits belong to the town they were made on, so a new town starts with a clean history.
  const [edits, setEdits] = useState<{ of: Town; steps: Town[]; undone?: boolean }>({ of: generated, steps: [] })
  const steps = edits.of === generated ? edits.steps : []
  // Back at the start after undoing: the same town, shown at once instead of building itself again.
  const settled = useMemo(() => ({ ...generated, fresh: [] }), [generated])
  const town = steps.at(-1) ?? (edits.of === generated && edits.undone ? settled : generated)
  const village = useMemo(() => buildVillage(town, theme, setting), [town, theme, setting])
  // Starting to play finishes the build animation, so nothing solid is still invisible.
  const [finished, setFinished] = useState<typeof village | null>(null)
  const instant = calm || finished === village
  const empty = !village.tops.some(Boolean)
  const hud: Hud = { move: useRef<HTMLElement>(null), flow: useRef<HTMLElement>(null), score: useRef<HTMLElement>(null), place: useRef<HTMLElement>(null), sky: useRef<HTMLElement>(null) }
  const lawn = useMemo(() => plant(village.island?.turf ?? openGround(village), village.seed), [village])
  const [dpr, setDpr] = useState(SHARP)
  const half = (village.span * CELL) / 2
  const focus = useMemo((): [number, number, number] => [0, half * 0.25, half * 0.3], [half])
  const sky = setting === 'Sky'

  const go = (n: number) => { setSeed(n); setDraft(String(n)) }
  const commit = () => {
    const n = Number.parseInt(draft, 10)
    go(Number.isFinite(n) ? Math.min(MAX_SEED, Math.max(0, n)) : seed)
  }
  const stroke = (s: Stroke) => {
    const next = editTown(town, s)
    setMessage(next !== town ? '' : s.mode === 'erase' ? 'Nothing to erase there' : 'Already that tall. Raise Height to build higher')
    if (next !== town) setEdits({ of: generated, steps: [...steps.slice(-39), next] })
  }
  const undo = () => {
    if (!steps.length) return
    const back = steps.slice(0, -1)
    // Show the earlier town as it stood, without replaying its own last edit.
    const top = back.at(-1)
    setEdits({ of: generated, steps: top ? [...back.slice(0, -1), { ...top, fresh: [] }] : [], undone: true })
    setMessage('')
  }
  const play = () => {
    setFinished(village)
    setPlaying(true)
    wake()
    ;(document.activeElement as HTMLElement | null)?.blur()
    if (touch) return
    // Some embedded browsers refuse to capture the mouse; dragging to look still works there.
    try { Promise.resolve(document.querySelector('canvas')?.requestPointerLock()).catch(() => {}) } catch { /* same */ }
  }

  useEffect(() => {
    const tap = (e: PointerEvent) => { if (e.pointerType !== 'pen') setTouch(e.pointerType === 'touch') }
    window.addEventListener('pointerdown', tap, true)
    return () => window.removeEventListener('pointerdown', tap, true)
  }, [])

  const undoNow = useRef(undo)
  undoNow.current = undo
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.code === 'KeyZ' && !(e.target instanceof HTMLInputElement)) { e.preventDefault(); undoNow.current() }
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  }, [])

  useEffect(() => {
    if (!playing) return
    let captured = false
    const stop = () => { setPlaying(false); if (document.pointerLockElement) document.exitPointerLock() }
    const lock = () => { if (document.pointerLockElement) captured = true; else if (captured) stop() }
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') stop() }
    document.addEventListener('pointerlockchange', lock)
    window.addEventListener('keydown', esc)
    return () => { document.removeEventListener('pointerlockchange', lock); window.removeEventListener('keydown', esc) }
  }, [playing])

  return (
    <>
      <Canvas shadows="percentage" dpr={dpr} camera={{ fov: 38, near: 0.25, far: 1100 }} gl={{ antialias: false, powerPreference: 'high-performance' }}
        onCreated={({ gl }) => { gl.debug.checkShaderErrors = import.meta.env.DEV }}>
        {/* Trade sharpness for smoothness on slower graphics cards, and settle if it keeps wavering. */}
        <PerformanceMonitor bounds={() => [45, 58]} flipflops={3} onChange={({ factor }) => setDpr(Math.round(SHARP * (0.6 + 0.4 * factor) * 20) / 20)} onFallback={() => setLite(true)} factor={1} />
        <Atmosphere time={time} village={village} weather={weather} volumetric={effects} calm={calm} />
        <Warmup />
        <Mountains sunk={sky} />
        {!sky && (theme === 'Kathmandu' ? <Valley /> : <Lake />)}
        {playing ? <World data={village} calm={calm} hud={hud} time={time} /> : <>
          {village.island && <IslandMesh island={village.island} />}
          <Grass lawn={lawn} />
          <Village data={village} instant={instant} />
          <Villagers data={village} instant={instant} />
          <CameraRig size={village.span} drawing={tool !== 'look'} turning={turning} />
        </>}
        {!playing && tool !== 'look' && <Brush village={village} mode={tool} radius={radius} height={height} onStroke={stroke} />}
        <Effects on={effects} focus={focus} sky={sky} playing={playing} lite={lite} />
      </Canvas>
      {playing ? (<>
        <span ref={hud.place} className="place" aria-live="polite" />
        {touch && <TouchPad />}
        <div className={touch ? 'hud touch' : 'hud'}>
          <strong ref={hud.score} id="score">Bells</strong>
          <span ref={hud.sky} id="sky" />
          <span ref={hud.move} id="move">Ready</span>
          <span className="flow" title="Chain moves to run faster">Flow <i><b ref={hud.flow} /></i></span>
          <ul>
            <li><kbd>WASD</kbd> move</li>
            <li><kbd>Shift</kbd> sprint</li>
            <li><kbd>Space</kbd> jump, climb, glide</li>
            <li><kbd>T</kbd> time</li>
            <li><kbd>R</kbd> weather</li>
            <li><kbd>V</kbd> view</li>
            <li><kbd>M</kbd> sound</li>
            <li><kbd>Esc</kbd> stop</li>
          </ul>
        </div>
      </>) : (
        <>
        {tool !== 'look' && (
          <div className="sliders">
            <label>Brush <input type="range" min={0} max={4} step={1} value={radius} onChange={(e) => setRadius(+e.target.value)} /></label>
            {tool === 'draw' && <label>Height <input type="range" min={1} max={9} step={1} value={height} onChange={(e) => setHeight(+e.target.value)} /><output>{height}</output></label>}
            <span role="status">{message || (matchMedia('(pointer: coarse)').matches ? 'Two fingers to look around' : 'Right-drag to look around')}</span>
          </div>
        )}
        <nav className="bar" aria-label="Town controls">
          <Tool icon="look" label="Look" active={tool === 'look'} onClick={() => setTool('look')} />
          <Tool icon="draw" label="Draw" active={tool === 'draw'} onClick={() => { setTool('draw'); setMessage('') }} />
          <Tool icon="erase" label="Erase" active={tool === 'erase'} onClick={() => { setTool('erase'); setMessage('') }} />
          <Tool icon="undo" label="Undo" disabled={!steps.length} onClick={undo} />
          <span className="rule" />
          <Menu icon="place" label={theme}>{(close) =>
            <Options<ThemeName> value={theme} onPick={(v) => { setTheme(v); close() }}
              options={[['Sherpa', 'Stone houses, monastery, yaks'], ['Kathmandu', 'Brick houses, temples, stupas']]} />}
          </Menu>
          <Menu icon="setting" label={setting}>{(close) =>
            <Options<SettingName> value={setting} onPick={(v) => { setSetting(v); close() }}
              options={[['Sky', 'Floating above the clouds'], ['Ground', theme === 'Sherpa' ? 'On a mountain lake' : 'In the green valley']]} />}
          </Menu>
          <Menu icon="time" label={time}>{(close) =>
            <Options<TimeName> value={time} onPick={(v) => { setTime(v); close() }}
              options={[['Dawn', 'Soft and pink'], ['Day', 'Clear light'], ['Dusk', 'Sunset, windows lit'], ['Night', 'Moon and stars']]} />}
          </Menu>
          <Menu icon="weather" label={weather}>{(close) =>
            <Options<WeatherName> value={weather} onPick={(v) => { setWeather(v); close() }}
              options={[['Changing', 'Fair now, shifts as you play'], ['Clear', 'Blue skies'], ['Rain', 'Puddles and umbrellas'], ['Storm', 'Wind, thunder, lightning'], ['Snow', 'Settles on the roofs']]} />}
          </Menu>
          <Menu icon="size" label={size}>{(close) =>
            <Options<SizeName> value={size} onPick={(v) => { setSize(v); close() }}
              options={[['Small', 'A hamlet'], ['Medium', 'A town'], ['Large', 'A small city']]} />}
          </Menu>
          <Menu icon="tune" label="Tune">{() => <>
            <form onSubmit={(e) => { e.preventDefault(); commit() }}>
              <label htmlFor="seed">Seed</label>
              <input id="seed" inputMode="numeric" value={draft} onChange={(e) => setDraft(e.target.value)} onBlur={commit} />
            </form>
            <label className="toggle"><input type="checkbox" checked={effects} onChange={(e) => setEffects(e.target.checked)} />Effects</label>
            <label className="toggle"><input type="checkbox" checked={turning} onChange={(e) => setTurning(e.target.checked)} />Auto-rotate</label>
          </>}</Menu>
          <span className="rule" />
          <Tool icon="shuffle" label="Shuffle" onClick={() => go(Math.floor(Math.random() * MAX_SEED))} />
          <Tool icon="play" label="Play" main disabled={empty} onClick={play} />
        </nav>
        </>
      )}
      <Fullscreen />
    </>
  )
}
