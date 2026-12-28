import { expect, it } from 'vitest'
import { crowdGeometry } from './people'

it('keeps crowds cheap to draw', () => {
  for (const long of [true, false]) {
    const near = crowdGeometry(long).attributes.position.count / 3, far = crowdGeometry(long, true).attributes.position.count / 3
    console.log(near, far)
    expect(near).toBeLessThan(7000)
    expect(far).toBeLessThan(1800)
  }
})
