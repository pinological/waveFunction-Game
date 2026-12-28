import { CELL, cellCentre, WATER } from '../wfc/terrain'
import type { Village } from './buildVillage'

/** Half-unit squares of open valley floor close to the houses, where grass grows. */
export function openGround({ size, levels, ground }: Village): { x: number; y: number; z: number }[] {
  const out: { x: number; y: number; z: number }[] = []
  if (ground === null) return out
  const near = (c: number) => {
    const x = c % size, z = Math.floor(c / size)
    for (let j = -2; j <= 2; j++) for (let i = -2; i <= 2; i++) {
      const a = x + i, b = z + j
      if (a >= 0 && b >= 0 && a < size && b < size && levels[b * size + a] !== WATER) return true
    }
    return false
  }
  levels.forEach((l, c) => {
    if (l !== WATER || !near(c)) return
    const x = cellCentre(c % size, size), z = cellCentre(Math.floor(c / size), size)
    for (let j = 0; j < 4; j++) for (let i = 0; i < 4; i++) out.push({ x: x + (i - 1.5) * (CELL / 4), y: ground, z: z + (j - 1.5) * (CELL / 4) })
  })
  return out
}
