import { describe, expect, it } from 'vitest'
import { advance, between, Solids, spawn, type Box, type Input, type Player } from './physics'

const box = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number): Box => ({ x0, y0, z0, x1, y1, z1 })
const go = (over: Partial<Input> = {}): Input => ({ x: 0, z: 0, sprint: false, jump: false, ...over })
function run(p: Player, w: Solids, seconds: number, input: (t: number) => Input, seen = new Set<string>()) {
  for (let t = 0; t < seconds; t += 1 / 60) { advance(p, input(t), w, 1 / 60 + 1e-9); seen.add(p.move) }
  return seen
}

describe('parkour', () => {
  it('walks up stairs without jumping, and back down', () => {
    const steps = Array.from({ length: 7 }, (_, i) => box(1 + i * 0.15, 0, -1, 4, ((i + 1) * 1.3) / 7, 1))
    const w = new Solids(steps, 0), p = spawn(0, 0, 0)
    run(p, w, 1.1, () => go({ x: 1 }))
    expect(p.y).toBeCloseTo(1.3)
    const seen = run(p, w, 1.1, () => go({ x: -1 }))
    expect(p.y).toBeCloseTo(0)
    expect(seen.has('fall')).toBe(false)
  })

  it('is stopped by walls, even at a sprint', () => {
    const w = new Solids([box(2, 0, -5, 2.1, 9, 5)], 0), p = spawn(0, 0, 0)
    run(p, w, 3, () => go({ x: 1, sprint: true }))
    expect(p.x).toBeLessThan(1.86)
  })

  it('jumps and climbs onto a roof one storey up, but not three', () => {
    const jump = (t: number) => go({ x: 1, jump: t > 0.3 && t < 0.4 })
    const low = spawn(1, 0, 0)
    expect(run(low, new Solids([box(2, 0, -2, 6, 1.3, 2)], 0), 1.6, jump).has('climb')).toBe(true)
    expect(low.y).toBeCloseTo(1.3)
    const high = spawn(1, 0, 0)
    run(high, new Solids([box(2, 0, -2, 6, 3.9, 2)], 0), 2.5, jump)
    expect(high.y).toBeCloseTo(0)
  })

  it('scrambles up a wall to reach a two-storey roof', () => {
    const p = spawn(1, 0, 0)
    expect(run(p, new Solids([box(2, 0, -2, 6, 2.6, 2)], 0), 2.2, (t) => go({ x: 1, jump: t > 0.3 && t < 0.4 })).has('scramble')).toBe(true)
    expect(p.y).toBeCloseTo(2.6)
  })

  it('glides when jump is pressed again high up, and stops when it is let go', () => {
    const p = spawn(0, 30, 0), w = new Solids([box(-1, 29, -1, 1, 30, 1)], 0)
    // Off the ledge, then a fresh press in mid-air
    run(p, w, 0.9, () => go({ x: 1, sprint: true }))
    const y = p.y
    expect(run(p, w, 2, () => go({ x: 1, jump: true })).has('glide')).toBe(true)
    expect(y - p.y).toBeLessThan(5)
    expect(p.vx).toBeGreaterThan(5)
    run(p, w, 0.6, () => go({ x: 1 }))
    expect(p.gliding).toBe(false)
    expect(p.vy).toBeLessThan(-6)
  })

  it('builds flow by chaining moves, which makes running faster', () => {
    const w = new Solids([], 0), slow = spawn(0, 0, 0), fast = spawn(0, 0, 0)
    fast.flow = 1
    run(slow, w, 1, () => go({ x: 1, sprint: true }))
    run(fast, w, 1, () => go({ x: 1, sprint: true }))
    expect(fast.x).toBeGreaterThan(slow.x * 1.15)
  })

  it('hops lower when jump is tapped than when it is held', () => {
    const peak = (hold: number) => { const p = spawn(0, 0, 0), w = new Solids([], 0); let top = 0; for (let t = 0; t < 0.9; t += 1 / 60) { advance(p, go({ jump: t < hold }), w, 1 / 60 + 1e-9); top = Math.max(top, p.y) } return top }
    expect(peak(0.05)).toBeLessThan(peak(0.6) * 0.8)
    expect(peak(0.6)).toBeGreaterThan(1)
  })

  it('puts you back on solid ground after a fall, not on the brink', () => {
    const p = spawn(0, 5, 0), w = new Solids([box(-4, 4, -2, 2, 5, 2)], null, Infinity, -2)
    run(p, w, 3, () => go({ x: 1, sprint: true }))
    expect(p.splashes).toBeGreaterThan(0)
    expect(p.safe.x).toBeLessThan(1.8)
  })

  it('draws in even steps whatever the frame rate', () => {
    const p = spawn(0, 0, 0), w = new Solids([], 0), at = { x: 0, y: 0, z: 0 }, steps: number[] = []
    let spare = 0, last = 0
    for (let f = 0; f < 200; f++) { spare = advance(p, go({ x: 1, sprint: true }), w, spare + 1 / 75); between(p, spare, at); if (f > 100) steps.push(at.x - last); last = at.x }
    expect(Math.max(...steps) / Math.min(...steps)).toBeLessThan(1.02)
  })

  it('forgets solids that are taken away', () => {
    const wall = [box(2, 0, -2, 3, 6, 2)], w = new Solids(wall, 0)
    expect(w.free(2.5, 0, 0)).toBe(false)
    w.remove(wall)
    expect(w.free(2.5, 0, 0)).toBe(true)
  })

  it('climbs past an overhanging roof edge', () => {
    const w = new Solids([box(2, 0, -2, 6, 1.3, 2), box(1.73, 1.2, -2, 6, 1.4, 2)], 0), p = spawn(1, 0, 0)
    run(p, w, 1.8, (t) => go({ x: 1, jump: t > 0.3 && t < 0.4 }))
    expect(p.y).toBeCloseTo(1.4)
  })

  it('vaults a railing at a sprint', () => {
    const w = new Solids([box(3, 0, -2, 3.06, 0.38, 2)], 0), p = spawn(0, 0, 0)
    expect(run(p, w, 1.5, () => go({ x: 1, sprint: true })).has('vault')).toBe(true)
    expect(p.x).toBeGreaterThan(3.3)
  })

  it('clears a street between rooftops with a sprinting jump', () => {
    const w = new Solids([box(-4, 0, -1, 2, 2.6, 1), box(4.6, 0, -1, 9, 2.6, 1)], 0), p = spawn(-3, 2.6, 0)
    run(p, w, 1.7, () => go({ x: 1, sprint: true, jump: p.x > 1.5 && p.x < 3 }))
    expect(p.x).toBeGreaterThan(4.6)
    expect(p.y).toBeCloseTo(2.6)
  })

  it('runs along a wall for longer than a plain jump lasts, then kicks off it', () => {
    const hold = (t: number) => go({ x: 1, z: 0.35, sprint: true, jump: t > 0.5 && t < 0.6 })
    const wall = new Solids([box(-2, 0, 0.2, 30, 9, 1)], 0), open = new Solids([], 0)
    const airtime = (w: Solids) => { const p = spawn(0, 0, 0); let n = 0; run(p, w, 3, (t) => { if (!p.grounded) n++; return hold(t) }); return n }
    expect(airtime(wall)).toBeGreaterThan(airtime(open) * 1.3)
    const p = spawn(0, 0, 0)
    expect(run(p, wall, 1.1, hold).has('wallrun')).toBe(true)
    run(p, wall, 0.4, () => go({ x: 1, z: -0.2, sprint: true, jump: true }))
    expect(p.z).toBeLessThan(-0.5)
  })

  it('puts you back on dry land after falling in the lake', () => {
    const w = new Solids([box(-3, -1, -2, 1, 0.8, 2)], null), p = spawn(0, 0.8, 0)
    run(p, w, 0.9, () => go({ x: 1 }))
    run(p, w, 1, () => go())
    expect(p.splashes).toBeGreaterThan(0)
    expect(p.y).toBeCloseTo(0.8)
  })

  it('is never left stuck inside something solid', () => {
    const w = new Solids([box(-0.4, 0, -1, 0.4, 0.19, 0), box(-0.4, 0, -1, 0.4, 0.37, -0.1)], 0), p = spawn(0, 0, 0)
    run(p, w, 0.6, () => go({ z: 1 }))
    expect(p.z).toBeGreaterThan(0.5)
  })
})
