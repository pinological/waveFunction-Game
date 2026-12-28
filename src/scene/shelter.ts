import * as THREE from 'three'
import { focus } from './materials'

/** A small map of the highest thing above each spot near the player, so roofs keep rain and snow off. */
const N = 80, SPAN = 40, TEXEL = SPAN / N, OPEN = -999
const data = new Float32Array(N * N).fill(OPEN)
const map = new THREE.DataTexture(data, N, N, THREE.RedFormat, THREE.FloatType)
map.wrapS = map.wrapT = THREE.RepeatWrapping
map.needsUpdate = true

/** Shared by every material that gets wet or snowed on. */
export const shelter = { uRoof: { value: map }, uRoofAt: { value: new THREE.Vector3(0, 0, 0) } }

export const SHELTER = /* glsl */ `
uniform sampler2D uRoof; uniform vec3 uRoofAt;
float roofOver(vec2 p){ return texture2D(uRoof, p / ${SPAN.toFixed(1)}).r; }
float nearRoof(vec2 p){ vec2 d = abs(p - uRoofAt.xy); return uRoofAt.z * step(max(d.x, d.y), ${(SPAN / 2 - 1.5).toFixed(1)}); }
// 1 in the open, 0 under cover; soft across the map's squares.
float exposed(vec3 p){
  if (nearRoof(p.xz) < .5) return 1.;
  vec2 g = p.xz / ${TEXEL.toFixed(3)} - .5, i = floor(g), f = smoothstep(0., 1., g - i); float s = 0.;
  for (int b = 0; b < 2; b++) for (int a = 0; a < 2; a++)
    s += step(roofOver((i + vec2(a, b) + .5) * ${TEXEL.toFixed(3)}), p.y + .22) * (a == 1 ? f.x : 1. - f.x) * (b == 1 ? f.y : 1. - f.y);
  return s;
}`

let cursor = 0
/** Refresh part of the map each frame; it wraps round, so moving never shifts what is already there. */
export function scanShelter(top: (x: number, z: number) => number, count = 260) {
  const { x, z } = focus.at
  for (let k = 0; k < count; k++) {
    const c = cursor++ % (N * N), i = c % N, j = Math.floor(c / N)
    // The one spot near the player that this square stands for
    const wx = (i + 0.5) * TEXEL, wz = (j + 0.5) * TEXEL
    const y = top(wx + Math.round((x - wx) / SPAN) * SPAN, wz + Math.round((z - wz) / SPAN) * SPAN)
    data[c] = Number.isFinite(y) ? y : OPEN
  }
  map.needsUpdate = true
  shelter.uRoofAt.value.set(x, z, 1)
}
export function clearShelter() { data.fill(OPEN); map.needsUpdate = true; shelter.uRoofAt.value.z = 0 }
