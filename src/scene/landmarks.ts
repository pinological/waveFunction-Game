import type { Part } from './kathmandu'
import type { Rng } from '../wfc/random'

const WHITE = '#f6efe2', MAROON = '#7a2b25', RED = '#b0503c', GOLD = '#e0a832', WOOD = '#5a3424', DARK = '#2b2426'

type Window = (part: Part, rng: Rng, x: number, y: number, z: number, w: number, h: number, trim: string) => void
type Door = (part: Part, rng: Rng, x: number, floor: number, z: number, trim: string) => void

/** Hillside monastery: three stepped whitewashed storeys under a gilded roof. `w` is its width. */
export function monastery(part: Part, face: (turn: number) => Part, rng: Rng, w: number, windowAt: Window, doorAt: Door): number {
  let y = 0
  const tiers = [[w, 1.9], [w * 0.72, 1.7], [w * 0.44, 1.5]]
  tiers.forEach(([size, h], t) => {
    const e = size / 2
    part('box', 'plaster', WHITE, 0, y + h / 2, 0, size, h, size)
    part('solid', 'plain', 0, 0, y + h / 2, 0, size, h, size)
    part('box', 'plain', RED, 0, y + h - 0.24, 0, size + 0.05, 0.46, size + 0.05)
    part('box', 'plain', MAROON, 0, y + h - 0.5, 0, size + 0.1, 0.07, size + 0.1)
    part('box', 'earth', WHITE, 0, y + h + 0.03, 0, size + 0.24, 0.1, size + 0.24)
    part('solid', 'plain', 0, 0, y + h + 0.03, 0, size + 0.24, 0.1, size + 0.24)
    const n = Math.max(2, Math.round(size / 0.95))
    for (let f = 0; f < 4; f++) {
      const side = face(f)
      for (let i = 0; i < n; i++) {
        const x = ((i + 0.5) / n - 0.5) * (size - 0.2)
        if (t === 0 && f === 0 && Math.abs(x) < 0.85) continue
        windowAt(side, rng, x, y + h * 0.42, e, 0.4, 0.62, '#2f6fa8')
      }
      // Gilded discs along the red frieze
      for (let i = 0; i < n; i++) side('disc', 'plain', GOLD, ((i + 0.5) / n - 0.5) * size, y + h - 0.24, e + 0.03, 0.22, 0.22, 1)
    }
    if (t === 0) {
      const front = face(0)
      doorAt(front, () => 0.9, 0, 0, e + 0.02, '#a8432f')
      for (const s of [-1, 1]) front('cylinder', 'plain', '#a8342a', s * 0.75, 0.62, e + 0.5, 0.13, 1.24, 0.13)
      front('box', 'plain', '#c08a2c', 0, 1.26, e + 0.3, 1.9, 0.12, 0.8)
      front('solid', 'plain', 0, 0, 1.26, e + 0.3, 1.9, 0.12, 0.8)
    }
    y += h + 0.08
  })
  const top = w * 0.5
  part('box', 'plain', WOOD, 0, y + 0.22, 0, top * 0.62, 0.44, top * 0.62)
  part('hip', 'tiles', '#e2b040', 0, y + 0.86, 0, top * 1.12, 0.9, top * 1.12)
  part('solid', 'plain', 0, 0, y + 0.44, 0, top, 0.88, top)
  part('cylinder', 'plain', GOLD, 0, y + 1.5, 0, 0.24, 0.5, 0.24)
  part('cone', 'plain', GOLD, 0, y + 1.9, 0, 0.12, 0.4, 0.12)
  // Dharma wheel between two deer, above the door
  const front = face(0), z = w / 2 - 0.1, base = 2
  front('cylinder', 'plain', GOLD, 0, base + 0.42, z, 0.6, 0.07, 0.6, Math.PI / 2)
  front('cylinder', 'plain', DARK, 0, base + 0.42, z + 0.02, 0.42, 0.06, 0.42, Math.PI / 2)
  for (let i = 0; i < 4; i++) front('box', 'plain', GOLD, 0, base + 0.42, z + 0.04, 0.5, 0.05, 0.04, 0, 0, (i * Math.PI) / 4)
  for (const s of [-1, 1]) {
    front('sphere', 'plain', GOLD, s * 0.55, base + 0.2, z, 0.36, 0.22, 0.2)
    front('sphere', 'plain', GOLD, s * 0.42, base + 0.42, z, 0.13, 0.16, 0.13)
  }
  return y + 2.1
}
