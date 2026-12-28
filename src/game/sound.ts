import type { Happening } from './physics'

let audio: AudioContext | null = null, out: GainNode, noise: AudioBuffer, wind: { gain: GainNode; tone: BiquadFilterNode } | null = null
let quiet = false, rain: GainNode | null = null

function ready(): AudioContext | null {
  try {
    if (!audio) {
      audio = new AudioContext()
      out = audio.createGain()
      out.gain.value = quiet ? 0 : 0.8
      out.connect(audio.destination)
      noise = audio.createBuffer(1, audio.sampleRate, audio.sampleRate)
      const d = noise.getChannelData(0)
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1
    }
    return audio
  } catch { return null /* No sound available. */ }
}

/** Phones only allow sound that a tap has started. */
export function wake() { void ready()?.resume().catch(() => {}) }

/** Filtered noise: footsteps, cloth and landings. */
function brush(freq: number, volume: number, length: number, type: BiquadFilterType = 'bandpass') {
  const a = ready()
  if (!a) return
  const src = a.createBufferSource(), f = a.createBiquadFilter(), g = a.createGain(), t = a.currentTime
  src.buffer = noise
  f.type = type
  f.frequency.value = freq * (0.9 + Math.random() * 0.2)
  g.gain.setValueAtTime(volume, t)
  g.gain.exponentialRampToValueAtTime(0.0001, t + length)
  src.connect(f).connect(g).connect(out)
  src.start(t, Math.random() * 0.5, length)
}
function tone(freq: number, volume: number, length: number, slide = 1) {
  const a = ready()
  if (!a) return
  const o = a.createOscillator(), g = a.createGain(), t = a.currentTime
  o.frequency.setValueAtTime(freq, t)
  o.frequency.exponentialRampToValueAtTime(freq * slide, t + length)
  g.gain.setValueAtTime(volume, t)
  g.gain.exponentialRampToValueAtTime(0.0001, t + length)
  o.connect(g).connect(out)
  o.start(t)
  o.stop(t + length)
}

export const step = () => brush(900, 0.06, 0.07)
export function happen(what: Happening) {
  if (what === 'jump') brush(1400, 0.05, 0.14)
  if (what === 'kick') { brush(700, 0.12, 0.1); brush(1600, 0.05, 0.18) }
  if (what === 'land') brush(320, 0.18, 0.13, 'lowpass')
  if (what === 'thud') { brush(200, 0.4, 0.22, 'lowpass'); tone(90, 0.2, 0.18, 0.5) }
  if (what === 'grab') brush(1100, 0.09, 0.08)
  if (what === 'vault') brush(1000, 0.08, 0.16)
  if (what === 'glide') brush(500, 0.16, 0.3)
}
/** A small temple bell, a little higher for each one found. */
export function chime(n: number) {
  const base = 523 * 2 ** ([0, 2, 4, 7, 9, 12, 14, 16][n % 8] / 12)
  tone(base, 0.16, 1.6); tone(base * 2.76, 0.06, 0.8); tone(base * 5.4, 0.025, 0.4)
}
let popped = 0
/** Wooden tick as a piece of town falls into place. */
export function pop(level: number, near: number) {
  const now = performance.now()
  if (now - popped < 55) return
  popped = now
  tone(300 * 2 ** ([0, 3, 5, 7, 10, 12, 15, 17, 19][Math.max(0, Math.min(8, level))] / 12), 0.045 * near, 0.09, 0.7)
}
/** Air rushing past, 0..1. */
export function rush(amount: number) {
  const a = ready()
  if (!a) return
  if (!wind) {
    const src = a.createBufferSource(), tone = a.createBiquadFilter(), gain = a.createGain()
    src.buffer = noise
    src.loop = true
    tone.type = 'bandpass'
    tone.Q.value = 0.7
    gain.gain.value = 0
    src.connect(tone).connect(gain).connect(out)
    src.start()
    wind = { gain, tone }
  }
  wind.gain.gain.setTargetAtTime(amount * 0.11, a.currentTime, 0.15)
  wind.tone.frequency.setTargetAtTime(260 + amount * 700, a.currentTime, 0.2)
}
/** Steady rain, 0..1. */
export function drizzle(amount: number) {
  if (!rain && amount < 0.02) return
  const a = ready()
  if (!a) return
  if (!rain) {
    const src = a.createBufferSource(), high = a.createBiquadFilter(), low = a.createBiquadFilter()
    src.buffer = noise
    src.loop = true
    high.type = 'highpass'; high.frequency.value = 700
    low.type = 'lowpass'; low.frequency.value = 5200
    rain = a.createGain()
    rain.gain.value = 0
    src.connect(high).connect(low).connect(rain).connect(out)
    src.start()
  }
  rain.gain.setTargetAtTime(amount * 0.075, a.currentTime, 0.4)
}
/** Thunder, rolling in a moment after the flash. */
export function thunder() {
  const a = ready()
  if (!a) return
  const src = a.createBufferSource(), f = a.createBiquadFilter(), g = a.createGain(), t = a.currentTime + 0.5 + Math.random() * 1.6
  src.buffer = noise
  src.loop = true
  src.playbackRate.value = 0.35
  f.type = 'lowpass'
  f.frequency.setValueAtTime(420, t)
  f.frequency.exponentialRampToValueAtTime(70, t + 3)
  g.gain.setValueAtTime(0.0001, t)
  g.gain.exponentialRampToValueAtTime(0.55, t + 0.12)
  g.gain.exponentialRampToValueAtTime(0.18, t + 0.8)
  g.gain.exponentialRampToValueAtTime(0.3, t + 1.1)
  g.gain.exponentialRampToValueAtTime(0.0001, t + 3.6)
  src.connect(f).connect(g).connect(out)
  src.start(t)
  src.stop(t + 3.7)
}
export function toggleSound(): boolean {
  quiet = !quiet
  if (audio) out.gain.value = quiet ? 0 : 0.8
  return !quiet
}
