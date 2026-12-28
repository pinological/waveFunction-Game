import { expect, it } from 'vitest'
import { makeTown } from '../wfc/town'
import { buildVillage } from './buildVillage'

it('gives every town a mix of building shapes', () => {
  for (const theme of ['Sherpa', 'Kathmandu'] as const) for (const seed of [2024, 7, 31]) {
    const v = buildVillage(makeTown(20, seed), theme, 'Sky')
    // Eight-sided walls: one per turret storey, plus a cornice and any second tier.
    const drums = v.batches.filter((b) => b.geometry === 'drum').reduce((n, b) => n + b.starts.length, 0)
    const pieces = v.batches.reduce((n, b) => n + b.starts.length, 0)
    console.log(theme, seed, 'drums', drums, 'pieces', pieces, 'batches', v.batches.length)
    expect(drums).toBeGreaterThan(3)
    for (const b of v.batches) expect(b.matrices.every(Number.isFinite)).toBe(true)
  }
})
