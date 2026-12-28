import { expect, it } from 'vitest'
import { pad, steer } from './pad'

it('walks on a light push, sprints at the rim and ignores a resting thumb', () => {
  steer(4, 3, 56)
  expect(Math.hypot(pad.x, pad.z)).toBe(0)
  steer(0, -28, 56)
  expect([pad.z, pad.sprint]).toEqual([-0.5, false])
  expect(steer(300, 0, 56)).toBeCloseTo(56 / 300)
  expect([pad.x, pad.sprint]).toEqual([1, true])
})
