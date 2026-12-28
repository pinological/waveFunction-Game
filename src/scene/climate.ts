import { hash } from '../wfc/random'
import type { ThemeName } from './themes'
import type { TimeName } from './times'

/** Time of day and weather. Plain numbers only, so it can be tested without a screen. */
export type WeatherName = 'Changing' | 'Clear' | 'Rain' | 'Storm' | 'Snow'
type Sort = Exclude<WeatherName, 'Changing'>
export interface Weather { cover: number; rain: number; snow: number; storm: number; mist: number; wind: number }
export const SORTS: Record<Sort, Weather> = {
  Clear: { cover: 0, rain: 0, snow: 0, storm: 0, mist: 0, wind: 0.2 },
  Rain: { cover: 0.8, rain: 0.6, snow: 0, storm: 0, mist: 0.5, wind: 0.4 },
  Storm: { cover: 1, rain: 1, snow: 0, storm: 1, mist: 0.75, wind: 1 },
  Snow: { cover: 0.7, rain: 0, snow: 1, storm: 0, mist: 0.7, wind: 0.35 },
}

/** The hour each preset stands for. */
export const HOURS: Record<TimeName, number> = { Dawn: 6.9, Day: 12, Dusk: 17.3, Night: 23 }
/** Real seconds for a whole day while playing. */
export const DAY_LENGTH = 480

const wrap = (h: number) => ((h % 24) + 24) % 24
const smooth = (v: number) => { const k = Math.min(1, Math.max(0, v)); return k * k * (3 - 2 * k) }

// Which look holds at each hour; in between, one melts into the next.
const LOOKS: [number, TimeName][] = [[0, 'Night'], [5, 'Night'], [6.9, 'Dawn'], [9, 'Day'], [15.2, 'Day'], [17.3, 'Dusk'], [18.3, 'Dusk'], [20.2, 'Night'], [24, 'Night']]
export function lookAt(hour: number): { from: TimeName; to: TimeName; mix: number } {
  const h = wrap(hour), i = LOOKS.findIndex(([at], k) => h >= at && h < LOOKS[k + 1][0])
  const [a, from] = LOOKS[i], [b, to] = LOOKS[i + 1]
  return { from, to, mix: smooth((h - a) / (b - a)) }
}

type Dir = [number, number, number]
const arc = (t: number): Dir => {
  const a = t * Math.PI, x = Math.cos(a), y = Math.sin(a) * 0.95, z = 0.55, n = Math.hypot(x, y, z)
  return [x / n, y / n, z / n]
}
const RISE = 5.4, SET = 19.2
/** Rises on the right, passes over the front of the town and sets on the left. */
export const sunAt = (hour: number) => arc((wrap(hour) - RISE) / (SET - RISE))
export const moonAt = (hour: number) => arc(wrap(hour - SET) / (24 - SET + RISE))

/** Whichever of the two is lighting the scene, dimmed to nothing as they change over. */
export function lampAt(hour: number): { dir: Dir; strength: number; moon: boolean } {
  const h = wrap(hour), moon = h < RISE || h > SET, dir = moon ? moonAt(h) : sunAt(h)
  return { dir, moon, strength: smooth(dir[1] / 0.2) }
}

const SLOT = 2.4, TURN = 0.6
/** What the sky is doing in a given spell. Every journey starts fair. */
export function spell(seed: number, theme: ThemeName, index: number): Sort {
  if (index <= 0) return 'Clear'
  const r = hash(seed, index, 611) % 100
  // Fair spells between fronts, so it never rains for a whole day.
  if (index % 2 === 0) return r < 55 ? 'Clear' : theme === 'Sherpa' ? 'Snow' : 'Rain'
  return theme === 'Sherpa' ? (r < 60 ? 'Snow' : r < 85 ? 'Rain' : 'Storm') : r < 50 ? 'Rain' : r < 80 ? 'Storm' : 'Snow'
}
const blend = (a: Weather, b: Weather, t: number) => Object.fromEntries((Object.keys(a) as (keyof Weather)[]).map((k) => [k, a[k] + (b[k] - a[k]) * t])) as unknown as Weather
/** Weather some hours into a journey, easing from one spell to the next. */
export function forecast(seed: number, theme: ThemeName, hours: number): Weather {
  const i = Math.floor(hours / SLOT), into = hours - i * SLOT
  return blend(SORTS[spell(seed, theme, i - 1)], SORTS[spell(seed, theme, i)], smooth(into / TURN))
}

export const climate = {
  hour: HOURS.Dusk, /** Hours since setting out. */ gone: 0, /** Hours still to rush through after a skip. */ skip: 0,
  pick: 'Changing' as WeatherName,
  now: { ...SORTS.Clear } as Weather,
  /** What has gathered on the ground, 0..1. */
  wet: 0, lying: 0,
  /** Brightness of the current lightning flash, and seconds until the next. */
  flash: 0, next: 4, strikes: 0, /** Compass direction of the last bolt. */ bolt: 0,
  /** How far the clouds have drifted; storms push them along much faster. */
  blown: 0,
}

export function preset(time: TimeName) { climate.hour = HOURS[time]; climate.gone = climate.skip = 0 }
const ORDER: WeatherName[] = ['Changing', 'Clear', 'Rain', 'Storm', 'Snow']
export function nextWeather() { climate.pick = ORDER[(ORDER.indexOf(climate.pick) + 1) % ORDER.length] }

export function tickClimate(dt: number, playing: boolean, seed: number, theme: ThemeName, calm: boolean) {
  const c = climate
  if (playing) {
    const rush = Math.min(c.skip, dt * 1.6)
    c.skip -= rush
    const step = (dt * 24) / DAY_LENGTH + rush
    c.hour = wrap(c.hour + step)
    c.gone += step
  }
  const goal = c.pick === 'Changing' ? (playing ? forecast(seed, theme, c.gone) : SORTS.Clear) : SORTS[c.pick]
  c.now = blend(c.now, goal, 1 - Math.exp(-dt * 0.9))
  // Snow and puddles build up over half a minute of play, and linger afterwards.
  const pace = playing ? 1 : 8, toward = (v: number, to: number, up: number, down: number) => v + Math.max(-dt * down * pace, Math.min(dt * up * pace, to - v))
  c.wet = toward(c.wet, Math.min(1, c.now.rain * 1.6), 0.08, 0.025)
  c.lying = toward(c.lying, c.now.rain > 0.2 ? 0 : c.now.snow, 0.035, c.now.rain > 0.2 ? 0.06 : 0.012)
  c.flash *= Math.exp(-dt * 3.2)
  c.blown += dt * (1 + c.now.wind * c.now.cover * 7)
  if (c.now.storm > 0.6) {
    c.next -= dt
    if (c.next <= 0) {
      c.next = 7 + Math.random() * 11
      c.strikes++
      c.bolt = Math.random() * Math.PI * 2
      // One soft swell of light, never a strobe, and none at all for reduced motion.
      if (!calm) c.flash = 0.55 + Math.random() * 0.45
    }
  }
}

export function describe(): string {
  const h = Math.floor(climate.hour), m = Math.floor((climate.hour % 1) * 6) * 10, w = climate.now
  const sky = w.storm > 0.5 ? 'Storm' : w.snow > 0.3 ? 'Snow' : w.rain > 0.25 ? 'Rain' : w.cover > 0.35 ? 'Cloudy' : lampAt(h).moon ? 'Clear night' : 'Clear'
  return `${h}:${String(m).padStart(2, '0')}  ${sky}`
}
