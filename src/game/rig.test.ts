import { expect, it } from 'vitest'
import * as THREE from 'three'
import { spawn, type Move } from './physics'
import { HeroRig } from './rig'

it('keeps the scarf outside the pack, bedroll and body in every move', () => {
  const poses: [Move, number, number, boolean][] = [['idle', 0, 0, true], ['run', 2.5, 0, true], ['run', 6, 0, true], ['jump', 5, 5, false], ['fall', 4, -8, false], ['roll', 5, 0, true], ['glide', 5, -1.5, false], ['idle', 0, 0, true]]
  const rig = new HeroRig('#e2b040'), p = spawn(0, 0, 0)
  let deepest = 0, time = 0
  for (const [move, speed, vy, grounded] of poses) {
    Object.assign(p, { move, vx: speed * Math.sin(time), vz: speed * Math.cos(time), vy, grounded })
    if (move === 'roll') p.news.push('thud')
    for (let f = 0; f < 70; f++) {
      time += 1 / 60
      rig.update(p, p, 0, 1 / 60, time)
      p.news.length = 0
      const pts = rig.scarf.points
      for (let i = 1; i < pts.length; i++) for (const t of [0.5, 1]) {
        const v = pts[i - 1].clone().lerp(pts[i], t)
        for (const b of rig.bars) deepest = Math.max(deepest, b.r - new THREE.Line3(b.a, b.b).closestPointToPoint(v, true, new THREE.Vector3()).distanceTo(v))
      }
      expect(pts[0].distanceTo(pts.at(-1)!)).toBeLessThan(0.3)
    }
  }
  expect(deepest).toBeLessThan(0.004)
})
