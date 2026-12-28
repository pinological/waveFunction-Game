import { useEffect, useMemo, useRef, useState } from 'react'
import { useFrame } from '@react-three/fiber'
import type { Village } from '../scene/buildVillage'
import { Grass } from '../scene/Grass'
import { IslandMesh } from '../scene/IslandMesh'
import { LiveParts, Undecided } from '../scene/LiveParts'
import { Villagers } from '../scene/Villagers'
import { cellCentre, levelY } from '../wfc/terrain'
import { Bells } from './Bells'
import { link, makeSector, pitchFor, specFor, type Sector, type Span } from './endless'
import { openCell, startCell } from './goals'
import { Hero } from './Hero'
import { patchKey } from './live'
import { Solids, spawn, type Player } from './physics'
import { chime, drizzle, pop, thunder } from './sound'
import { climate, describe, nextWeather, preset } from '../scene/climate'
import { clearShelter, scanShelter } from '../scene/shelter'
import type { TimeName } from '../scene/times'

type Text = React.RefObject<HTMLElement | null>
export interface Hud { move: Text; flow: Text; score: Text; place: Text; sky: Text }

/** How far ahead of the player the town builds itself. Always more than anyone can outrun. */
const AHEAD = 15
const home = (age: number) => Math.min(AHEAD, 4 + age * 7) + Math.max(0, age - 2.5) * 0.9
const away = (age: number) => AHEAD + age * 0.9
const planks = () => 17
const all = () => 1e9

interface TownProps { sector: Sector; player: Player; calm: boolean; first: boolean; taken: Set<number>; onTake: () => void }
function Town({ sector, player, calm, first, taken, onTake }: TownProps) {
  const { spec, village, live, bells } = sector, [ox, , oz] = spec.at
  const built = useMemo(() => new Set<string>(), [sector])
  // A town wakes up in steps, one every few frames, so its arrival never stalls the game.
  const [stage, setStage] = useState(first ? 3 : 0), wait = useRef(0), woken = useRef(first)
  if (stage > 1) woken.current = true
  const open = useMemo(() => (c: number) => built.has(patchKey(cellCentre(c % village.size, village.size), cellCentre(Math.floor(c / village.size), village.size))), [built, village])
  const edge = village.span + 26
  useFrame(() => {
    const away = Math.hypot(player.x - ox, player.z - oz)
    // Left behind, a town keeps its houses but sends its people, bells and grass back to sleep.
    if (away > edge + 14 && stage > 2) return setStage(0)
    if (stage >= 3 || away > edge || ++wait.current < 5) return
    wait.current = 0
    setStage(stage + 1)
  })
  return <>
    {village.island && <group position={spec.at}><IslandMesh island={village.island} /></group>}
    {stage > 0 && <Grass lawn={sector.lawn} at={spec.at} />}
    {!calm && <Undecided spots={village.ghosts} at={spec.at} built={built} keyOf={patchKey} />}
    {(stage > 1 || woken.current) && <LiveParts live={live} at={spec.at} built={built} reach={calm ? all : first ? home : away} onBuild={(x, z, d) => {
      const i = Math.floor(x / 2 + village.size / 2), j = Math.floor(z / 2 + village.size / 2)
      if (d < 22) pop(village.levels[j * village.size + i] ?? 1, 1 - d / 26)
    }} />}
    {stage > 2 && <Villagers data={village} at={spec.at} open={open} instant={false} />}
    {stage > 2 && <Bells bells={bells} player={player} taken={taken} onTake={onTake} shown={(b) => built.has(patchKey(b.x - ox, b.z - oz))} />}
  </>
}

/**
 * The world while playing. Your town rebuilds around you; in the sky, more towns are
 * solved in the background as you travel, and joined up by rope bridges.
 */
export function World({ data, calm, hud, time }: { data: Village; calm: boolean; hud: Hud; /** Where the day starts, and returns to afterwards. */ time: TimeName }) {
  const endless = data.setting === 'Sky' && !!data.island?.rim.length
  const origin = useMemo(() => ({ span: data.span, theme: data.theme }), [data])
  const start = useMemo(() => {
    const spec = specFor(data.seed, origin, 0, 0), sector = makeSector(spec, data.setting, data)
    const c = data.island ? startCell(data) : openCell(data)
    // Set out from the grass in front of town, where you can watch it build.
    const lane = cellCentre(c % data.size, data.size)
    const lawn = data.island?.rim.reduce((a, b) => (b.z - Math.abs(b.x - lane) * 0.5 > a.z - Math.abs(a.x - lane) * 0.5 ? b : a))
    return {
      sector,
      solids: new Solids(data.solids, data.ground, data.edge, endless ? -20 : data.drop),
      player: lawn ? spawn(lawn.x, lawn.y + 0.05, lawn.z) : spawn(cellCentre(c % data.size, data.size), levelY(data.levels[c]) + 0.05, cellCentre(Math.floor(c / data.size), data.size)),
    }
  }, [data, origin, endless])
  const { solids, player } = start
  const [towns, setTowns] = useState<Sector[]>([start.sector])
  const [spans, setSpans] = useState<{ key: string; ends: [string, string]; span: Span }[]>([])
  const run = useRef({
    worker: null as Worker | null, busy: '', loaded: new Map([[start.sector.spec.key, start.sector]]), joined: new Map<string, Span>(),
    taken: new Map<string, Set<number>>(), visited: new Set<string>(), total: 0, here: '', show: 0, failed: new Set<string>(),
  })
  const bag = (key: string) => {
    const t = run.current.taken
    if (!t.has(key)) t.set(key, new Set())
    return t.get(key)!
  }

  useEffect(() => {
    preset(time)
    const pick = climate.pick
    const key = (e: KeyboardEvent) => {
      if (e.repeat) return
      if (e.code === 'KeyT') climate.skip += 3
      if (e.code === 'KeyR' && !e.ctrlKey && !e.metaKey) nextWeather()
    }
    window.addEventListener('keydown', key)
    return () => { window.removeEventListener('keydown', key); climate.pick = pick; preset(time); drizzle(0); clearShelter() }
  }, [time])

  useEffect(() => {
    if (!endless) return
    const r = run.current
    const worker = new Worker(new URL('./sector.worker.ts', import.meta.url), { type: 'module' })
    r.worker = worker
    r.busy = ''
    worker.onerror = () => { r.failed.add(r.busy); r.busy = '' }
    worker.onmessage = (e: MessageEvent<Sector>) => {
      const next = e.data, { i, j, key } = next.spec
      r.busy = ''
      r.loaded.set(key, next)
      solids.add(next.boxes)
      for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const other = r.loaded.get(`${i + di},${j + dj}`), id = [key, `${i + di},${j + dj}`].sort().join('|')
        if (!other || r.joined.has(id)) continue
        const span = link(other.rim, next.rim)
        if (!span) continue
        r.joined.set(id, span)
        solids.add(span.boxes)
        setSpans((s) => [...s, { key: id, ends: [key, other.spec.key], span }])
      }
      setTowns((t) => [...t, next])
    }
    return () => { worker.terminate(); r.worker = null }
  }, [endless, solids])

  const strikes = useRef(climate.strikes)
  useFrame((_, dt) => {
    scanShelter((x, z) => solids.floor(x, 90, z, 0.08), 200)
    drizzle(climate.now.rain)
    if (strikes.current !== climate.strikes) { strikes.current = climate.strikes; thunder() }
    const sky = describe()
    if (hud.sky.current && hud.sky.current.textContent !== sky) hud.sky.current.textContent = sky
    const r = run.current, pitch = pitchFor(origin.span)
    const ci = endless ? Math.round(player.x / pitch) : 0, cj = endless ? Math.round(player.z / pitch) : 0, here = `${ci},${cj}`
    if (endless && r.worker && !r.busy) {
      // Nearest missing neighbour first
      let want = '', near = Infinity
      for (let j = cj - 1; j <= cj + 1; j++) for (let i = ci - 1; i <= ci + 1; i++) {
        const key = `${i},${j}`, d = Math.hypot(player.x - i * pitch, player.z - j * pitch)
        if (!r.loaded.has(key) && !r.failed.has(key) && d < near) { near = d; want = key }
      }
      if (want) {
        const [i, j] = want.split(',').map(Number)
        r.busy = want
        r.worker.postMessage(specFor(data.seed, origin, i, j))
      }
      // Towns well behind the player are let go; they come back the same if revisited.
      const gone = [...r.loaded.values()].filter((s) => Math.hypot(player.x - s.spec.at[0], player.z - s.spec.at[2]) > pitch * 2.4)
      if (gone.length) {
        const keys = new Set(gone.map((s) => s.spec.key))
        for (const s of gone) { r.loaded.delete(s.spec.key); solids.remove(s.boxes) }
        for (const [id, span] of r.joined) if (id.split('|').some((k) => keys.has(k))) { r.joined.delete(id); solids.remove(span.boxes) }
        setTowns((t) => t.filter((s) => !keys.has(s.spec.key)))
        setSpans((s) => s.filter((b) => !b.ends.some((k) => keys.has(k))))
      }
    }
    const town = r.loaded.get(here)
    if (town && r.here !== here && Math.hypot(player.x - town.spec.at[0], player.z - town.spec.at[2]) < town.spec.span + 2) {
      r.here = here
      r.visited.add(here)
      r.show = 3.5
      if (hud.place.current) hud.place.current.textContent = town.spec.name
    }
    r.show -= dt
    hud.place.current?.classList.toggle('on', r.show > 0)
    const now = r.loaded.get(r.here)
    if (hud.score.current && now) {
      const text = `Bells ${bag(r.here).size}/${now.bells.length}` + (endless ? `  Towns ${r.visited.size}` : '')
      if (hud.score.current.textContent !== text) hud.score.current.textContent = text
    }
  })

  return <>
    <Hero world={solids} player={player} theme={data.theme} hud={hud.move} flow={hud.flow} />
    {towns.map((s) => <Town key={s.spec.key} sector={s} player={player} calm={calm} first={s === start.sector} taken={bag(s.spec.key)}
      onTake={() => { chime(run.current.total++); player.flow = Math.min(1, player.flow + 0.5) }} />)}
    {spans.map((b) => <LiveParts key={b.key} live={b.span.live} reach={calm ? all : planks} />)}
  </>
}
