/** Parkour movement against axis-aligned boxes. No three.js here, so it can be tested on its own. */
export interface Box { x0: number; y0: number; z0: number; x1: number; y1: number; z1: number }

const BUCKET = 2, NONE: Box[] = []
const slot = (x: number, z: number) => (x + 32768) * 65536 + z + 32768
export class Solids {
  private buckets = new Map<number, Box[]>()
  constructor(boxes: Box[], /** Flat ground height, or null over water. */ readonly ground: number | null = null, readonly edge = Infinity,
    /** Falling below this height puts the player back on their last foothold. */ readonly drop = -0.6) {
    this.add(boxes)
  }
  private *keys(b: Box) {
    for (let x = Math.floor(b.x0 / BUCKET); x <= Math.floor(b.x1 / BUCKET); x++)
      for (let z = Math.floor(b.z0 / BUCKET); z <= Math.floor(b.z1 / BUCKET); z++) yield slot(x, z)
  }
  /** Towns come and go while playing, so solids can be added and removed. */
  add(boxes: Box[]) {
    for (const b of boxes) for (const key of this.keys(b)) {
      const list = this.buckets.get(key)
      if (list) list.push(b)
      else this.buckets.set(key, [b])
    }
  }
  remove(boxes: Box[]) {
    const gone = new Set(boxes), keys = new Set<number>()
    for (const b of boxes) for (const key of this.keys(b)) keys.add(key)
    for (const key of keys) {
      const left = this.buckets.get(key)?.filter((b) => !gone.has(b)) ?? []
      if (left.length) this.buckets.set(key, left)
      else this.buckets.delete(key)
    }
  }
  /** Boxes overlapping a body of half-width r and height h standing at (x, y, z). */
  *hits(x: number, y: number, z: number, r: number, h: number): Generator<Box> {
    for (let i = Math.floor((x - r) / BUCKET); i <= Math.floor((x + r) / BUCKET); i++)
      for (let k = Math.floor((z - r) / BUCKET); k <= Math.floor((z + r) / BUCKET); k++)
        for (const b of this.buckets.get(slot(i, k)) ?? NONE)
          if (x + r > b.x0 && x - r < b.x1 && z + r > b.z0 && z - r < b.z1 && y + h > b.y0 && y < b.y1) yield b
  }
  free(x: number, y: number, z: number, r = RADIUS, h = HEIGHT): boolean {
    for (const _ of this.hits(x, y, z, r, h)) return false
    return this.ground === null || y >= this.ground - 1e-6
  }
  /** Highest surface under a point, no higher than `from`. */
  floor(x: number, from: number, z: number, r = RADIUS): number {
    let top = this.ground ?? -Infinity
    for (const b of this.hits(x, -50, z, r, 100)) if (b.y1 <= from && b.y1 > top) top = b.y1
    return top
  }
}

export const RADIUS = 0.15, HEIGHT = 0.76
const STEP_UP = 0.3, GRAVITY = 15, JUMP = 5.7, WALK = 2.7, SPRINT = 5.2
const REACH = 1.08, SCRAMBLE = 0.34, GLIDE_FALL = -1.35, GLIDE_SPEED = 6.4, VAULT = 0.62, WALL_TIME = 1.05, EPS = 1e-4

export type Move = 'idle' | 'run' | 'jump' | 'fall' | 'wallrun' | 'scramble' | 'climb' | 'vault' | 'roll' | 'glide'
export type Happening = 'jump' | 'kick' | 'land' | 'thud' | 'grab' | 'vault' | 'glide'
export interface Input { x: number; z: number; sprint: boolean; jump: boolean }
export interface Player {
  x: number; y: number; z: number
  vx: number; vy: number; vz: number
  heading: number
  grounded: boolean
  move: Move
  /** Seconds since leaving the ground, and since jump was pressed. */
  air: number; buffered: number; held: boolean
  /** Wall being touched in the air: its outward normal and how long it has been run on. */
  wall: { nx: number; nz: number } | null
  wallTime: number
  /** Seconds of running straight up a wall left before landing again. */
  scramble: number
  climb: { t: number; for: number; x0: number; y0: number; z0: number; x1: number; y1: number; z1: number; dx: number; dz: number; hang: number } | null
  rolling: number
  gliding: boolean
  /** 0..1, built up by chaining moves. More flow means more speed. */
  flow: number
  /** Things that just happened, for sound and dust. Whoever shows them empties the list. */
  news: Happening[]
  safe: { x: number; y: number; z: number }
  /** Where the last tick began, so drawing can fall smoothly between ticks. */
  from: { x: number; y: number; z: number }
  /** Going up from a jump that hasn't been cut short. */
  rising: boolean
  settled: number
  splashes: number
}

export const spawn = (x: number, y: number, z: number): Player => ({
  x, y, z, vx: 0, vy: 0, vz: 0, heading: Math.PI, grounded: true, move: 'idle', air: 0, buffered: 9, held: false,
  wall: null, wallTime: 0, scramble: SCRAMBLE, climb: null, rolling: 0, gliding: false, flow: 0, news: [], safe: { x, y, z }, from: { x, y, z }, rising: false, settled: 0, splashes: 0,
})

/** Move along one axis; returns the box that stopped it. */
function slide(p: Player, w: Solids, axis: 'x' | 'z', d: number): Box | null {
  if (!d) return null
  const next = { x: p.x, z: p.z, [axis]: p[axis] + d } as { x: number; z: number }
  let blocker: Box | null = null
  for (const b of w.hits(next.x, p.y + EPS, next.z, RADIUS, HEIGHT)) if (!blocker || b.y1 > blocker.y1) blocker = b
  if (!blocker) { p[axis] = next[axis]; return null }
  // Walk up stairs, kerbs and sloping roofs without a jump.
  const lift = blocker.y1 - p.y
  if ((p.grounded || p.vy <= 0) && lift <= STEP_UP && w.free(next.x, blocker.y1 + EPS, next.z)) {
    p.y = blocker.y1
    p[axis] = next[axis]
    return null
  }
  return blocker
}

function findLedge(p: Player, w: Solids, dx: number, dz: number, lowest: number, highest: number) {
  for (const ahead of [0.34, 0.5, 0.66]) {
    const x = p.x + dx * ahead, z = p.z + dz * ahead
    const top = w.floor(x, p.y + highest, z, 0.06)
    if (top - p.y > lowest && w.free(x, top + EPS, z)) return { x, y: top, z }
  }
  return null
}

const tell = (p: Player, what: Happening, flow = 0) => {
  if (p.news.length < 8) p.news.push(what)
  p.flow = Math.min(1, p.flow + flow)
}

function startClimb(p: Player, to: { x: number; y: number; z: number }, vault: boolean) {
  const rise = to.y - p.y
  const far = Math.hypot(to.x - p.x, to.z - p.z) || 1
  // Tall ledges get a moment of hanging by the hands first.
  p.climb = {
    t: 0, for: vault ? 0.26 : 0.26 + rise * 0.34, x0: p.x, y0: p.y, z0: p.z, x1: to.x, y1: to.y, z1: to.z,
    dx: (to.x - p.x) / far, dz: (to.z - p.z) / far, hang: vault || rise < 0.5 ? 0 : 0.2,
  }
  p.gliding = false
  tell(p, vault ? 'vault' : 'grab', vault ? 0.2 : 0.12)
  p.move = vault ? 'vault' : 'climb'
  p.wall = null
}

function tick(p: Player, input: Input, w: Solids, dt: number) {
  p.buffered = input.jump && !p.held ? 0 : p.buffered + dt
  p.held = input.jump

  if (p.climb) {
    const c = p.climb
    c.t = Math.min(1, c.t + dt / c.for)
    if (p.move === 'vault') {
      p.x = c.x0 + (c.x1 - c.x0) * c.t
      p.z = c.z0 + (c.z1 - c.z0) * c.t
      p.y = c.y0 + (c.y1 - c.y0) * Math.min(1, c.t * 2.2) + Math.sin(c.t * Math.PI) * 0.12
    } else {
      // Reach for the edge and hang, pull up, then step over it.
      const smooth = (v: number) => { const k = Math.min(1, Math.max(0, v)); return k * k * (3 - 2 * k) }
      const hung = Math.max(c.y0, c.y1 - 0.8)
      const reach = c.hang ? smooth(c.t / c.hang) : 1, pull = smooth((c.t - c.hang) / (0.76 - c.hang)), over = smooth((c.t - 0.62) / 0.38)
      p.y = c.y0 + (hung - c.y0) * (c.hang ? reach : 0)
      p.y += (c.y1 - p.y) * pull
      p.x = c.x0 + (c.x1 - c.x0) * over
      p.z = c.z0 + (c.z1 - c.z0) * over
    }
    if (c.t >= 1) {
      p.x = c.x1; p.y = c.y1; p.z = c.z1
      p.climb = null
      p.grounded = true
      p.vy = p.air = p.wallTime = 0
      p.scramble = SCRAMBLE
    }
    return
  }

  // If something solid overlaps the player, lift them out of it.
  for (let i = 0; i < 8 && !w.free(p.x, p.y + EPS, p.z); i++) {
    let out = Infinity
    for (const b of w.hits(p.x, p.y + EPS, p.z, RADIUS, HEIGHT)) out = Math.min(out, b.y1)
    if (out === Infinity) break
    p.y = out
  }

  const push = Math.min(1, Math.hypot(input.x, input.z))
  const ix = push ? input.x / Math.hypot(input.x, input.z) : 0, iz = push ? input.z / Math.hypot(input.x, input.z) : 0
  if (p.gliding && (!input.jump || p.grounded)) p.gliding = false
  const top = push * (p.gliding ? GLIDE_SPEED : (input.sprint ? SPRINT : WALK) * (1 + 0.28 * p.flow))
  // Quick to turn round, and nimbler in the air the slower you're going.
  const against = p.vx * ix + p.vz * iz < 0
  const grip = 1 - Math.exp(-dt * (p.gliding ? 1.8 : p.grounded ? (push ? (against ? 26 : 17) : 20) : against ? 7.5 : 5))
  if (p.grounded || push) {
    p.vx += (ix * top - p.vx) * grip
    p.vz += (iz * top - p.vz) * grip
  }

  // Jump, with a little forgiveness just after leaving an edge.
  if (p.buffered < 0.13) {
    if (p.grounded || (p.air < 0.11 && p.vy <= 0)) {
      p.vy = JUMP
      p.rising = true
      p.grounded = false
      p.air = 0.2
      p.buffered = 9
      tell(p, 'jump')
    } else if (p.wall) {
      // Kick off the wall.
      p.vx = p.wall.nx * 3.6 + p.vx * 0.7
      p.vz = p.wall.nz * 3.6 + p.vz * 0.7
      p.vy = JUMP * 0.95
      p.wall = null
      p.wallTime = Math.max(0, p.wallTime - 0.5)
      p.buffered = 9
      p.gliding = false
      tell(p, 'kick', 0.2)
    } else if (input.jump && p.air > 0.25 && p.y - w.floor(p.x, p.y + EPS, p.z) > 1.1) {
      // Press jump again well above the ground, and keep holding it, to glide.
      p.gliding = true
      p.buffered = 9
      tell(p, 'glide', 0.05)
    }
  }

  const speed = Math.hypot(p.vx, p.vz)
  const running = p.wall && !p.grounded && speed > 2 && push && p.wallTime < WALL_TIME && Math.abs(ix * p.wall.nx + iz * p.wall.nz) < 0.85
  if (running) {
    p.wallTime += dt
    p.vy = Math.max(p.vy - GRAVITY * 0.32 * dt, -0.7)
    p.flow = Math.min(1, p.flow + dt * 0.4)
  } else if (p.gliding) p.vy += (GLIDE_FALL - p.vy) * (1 - Math.exp(-dt * 5))
  else {
    // Let go early for a small hop; hang a moment at the top; come down with some weight.
    if (p.vy <= 0 || p.wall) p.rising = false
    const cut = p.rising && !input.jump && p.vy > 1.5 ? 1.7 : 1
    const pull = Math.abs(p.vy) < 1.1 && input.jump ? 0.72 : p.vy < -1 ? 1.22 : 1
    p.vy = Math.max(-18, p.vy - GRAVITY * cut * pull * dt)
  }
  // Push straight at a wall in the air to run a few steps up it.
  const scrambling = !running && !p.grounded && p.wall && push && p.scramble > 0 && p.vy < 4.1 && p.vy > -2 && ix * p.wall.nx + iz * p.wall.nz < -0.6
  if (scrambling) {
    p.vy = 4.1
    p.scramble -= dt
  }

  const wasGrounded = p.grounded, falling = p.vy
  const hitX = slide(p, w, 'x', p.vx * dt), hitZ = slide(p, w, 'z', p.vz * dt)

  // Vertical move
  let y = p.y + p.vy * dt
  p.grounded = false
  if (p.vy <= 0) {
    const reach = wasGrounded ? STEP_UP : 0
    const floor = w.floor(p.x, p.y + EPS, p.z)
    if (y - reach <= floor) {
      y = floor
      p.grounded = true
      if (!wasGrounded && falling < -2.5) tell(p, falling < -9 ? 'thud' : 'land')
      if (falling < -9) { p.rolling = 0.5; tell(p, 'land', 0.15) }
      p.vy = 0
    }
  } else if (!w.free(p.x, y, p.z)) {
    for (const b of w.hits(p.x, y, p.z, RADIUS, HEIGHT)) y = Math.min(y, b.y0 - HEIGHT - 10 * EPS)
    y = Math.max(y, p.y)
    p.vy = 0
  }
  p.y = y

  // Grab a ledge in the air, or vault a low wall at a sprint.
  if (push && (hitX || hitZ)) {
    const into = (hitX ? Math.abs(ix) : 0) + (hitZ ? Math.abs(iz) : 0)
    const dx = hitX ? Math.sign(ix) : 0, dz = hitZ ? Math.sign(iz) : 0, n = Math.hypot(dx, dz) || 1
    if (into > 0.45) {
      if (p.grounded && input.sprint) {
        const top = Math.max(hitX?.y1 ?? -Infinity, hitZ?.y1 ?? -Infinity)
        const x = p.x + (dx / n) * 0.55, z = p.z + (dz / n) * 0.55
        if (top - p.y <= VAULT && w.free(p.x, top + EPS, p.z) && w.free(x, top + EPS, z)) return startClimb(p, { x, y: top + EPS, z }, true)
      } else if (!p.grounded && p.vy < 4.2) {
        const ledge = findLedge(p, w, dx / n, dz / n, 0.12, REACH)
        if (ledge) return startClimb(p, ledge, false)
      }
    }
  }
  if (hitX) p.vx = 0
  if (hitZ) p.vz = 0

  if (p.grounded) {
    p.air = p.wallTime = 0
    p.scramble = SCRAMBLE
    p.wall = null
    // Only remember footing with ground all round it, so a fall never puts you back on the brink.
    if (++p.settled % 12 === 0 && [[0.4, 0], [-0.4, 0], [0, 0.4], [0, -0.4]].every(([a, b]) => p.y - w.floor(p.x + a, p.y + 0.35, p.z + b, 0.05) < 0.5)) p.safe = { x: p.x, y: p.y, z: p.z }
  } else {
    p.air += dt
    p.wall = null
    for (const [nx, nz] of [[1, 0], [-1, 0], [0, 1], [0, -1]])
      if (!w.free(p.x - nx * 0.09, p.y + 0.25, p.z - nz * 0.09, RADIUS, 0.4)) { p.wall = { nx, nz }; break }
  }

  // Edge of the playable area
  const r = Math.hypot(p.x, p.z)
  if (r > w.edge) { p.x *= w.edge / r; p.z *= w.edge / r }
  p.rolling = Math.max(0, p.rolling - dt)
  if (p.grounded) p.flow = Math.max(0, p.flow - dt * (Math.hypot(p.vx, p.vz) > 4 ? 0.05 : 0.45))

  const now = Math.hypot(p.vx, p.vz)
  if (now > 0.3) p.heading = Math.atan2(p.vx, p.vz)
  p.move = p.grounded ? (p.rolling > 0 ? 'roll' : now > 0.3 ? 'run' : 'idle') : running && p.wall ? 'wallrun' : scrambling ? 'scramble' : p.gliding ? 'glide' : p.vy > 0 ? 'jump' : 'fall'
}

const TICK = 1 / 120
/** Advance in small fixed steps so fast moves can't pass through walls. Returns the unused time. */
export function advance(p: Player, input: Input, w: Solids, time: number): number {
  while (time >= TICK) {
    p.from.x = p.x; p.from.y = p.y; p.from.z = p.z
    tick(p, input, w, TICK)
    if (p.y < w.drop) {
      // Into the lake or the clouds: back to the last dry footing.
      Object.assign(p, spawn(p.safe.x, p.safe.y, p.safe.z), { heading: p.heading, held: true, splashes: p.splashes + 1 })
    }
    time -= TICK
  }
  return time
}

/** Position to draw, given the time left over from the last whole tick. */
export function between(p: Player, spare: number, out: { x: number; y: number; z: number }) {
  const t = Math.min(1, spare / TICK), far = Math.abs(p.x - p.from.x) + Math.abs(p.z - p.from.z) > 1
  out.x = far ? p.x : p.from.x + (p.x - p.from.x) * t
  out.y = far ? p.y : p.from.y + (p.y - p.from.y) * t
  out.z = far ? p.z : p.from.z + (p.z - p.from.z) * t
  return out
}
