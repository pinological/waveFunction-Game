import { useEffect, useMemo } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import { makeRng } from '../wfc/random'
import { climate } from './climate'
import { clock, focus } from './materials'
import { quality } from './quality'
import { SHELTER, shelter } from './shelter'

/** Drawn on top of the volumetric clouds, which would otherwise paint over it. */
export const weatherScene = new THREE.Scene()
weatherScene.matrixAutoUpdate = false

const shared = {
  uTime: clock, ...shelter, uBox: { value: new THREE.Vector3(36, 20, 36) }, uWind: { value: 0 }, uTint: { value: new THREE.Color() },
  uDepth: { value: null as THREE.Texture | null }, uManual: { value: 0 }, uNear: { value: 0.1 }, uFar: { value: 1000 }, uView: { value: new THREE.Vector2(1, 1) },
}
export const weatherUniforms = shared

const HEAD = /* glsl */ `attribute vec4 aSeed; uniform float uTime, uAmount, uWind; uniform vec3 uBox; varying vec2 vUv; varying float vA; varying float vZ; ${SHELTER}
// Keep a box of weather wrapped round the camera, so it goes everywhere you do.
vec3 around(vec3 p){ return mod(p - cameraPosition + uBox * .5, uBox) - uBox * .5 + cameraPosition; }
float edge(vec3 p){ vec3 d = abs(p - cameraPosition) / (uBox * .5); return 1. - smoothstep(.7, 1., max(d.x, max(d.y, d.z))); }
float dry(vec3 p){ return nearRoof(p.xz) > .5 ? step(roofOver(p.xz), p.y) : 1.; }`
const FOOT = /* glsl */ `varying vec2 vUv; varying float vA; varying float vZ; uniform vec3 uTint; uniform sampler2D uDepth; uniform float uManual, uNear, uFar; uniform vec2 uView;
void hide(){ if (uManual > .5) { float z = texture2D(uDepth, gl_FragCoord.xy / uView).r; if (uNear * uFar / (uFar - z * (uFar - uNear)) < vZ) discard; } }`

const RAIN = [/* glsl */ `${HEAD}
void main(){ vec3 fall = vec3(uWind * 5., -19. - aSeed.w * 6., uWind * 2.);
  vec3 p = around(aSeed.xyz * uBox + vec3(fall.xz * uTime, 0.).xzy + vec3(0., fall.y * uTime, 0.));
  float far = distance(p, cameraPosition), big = uBox.y / 20.; vec3 along = normalize(fall), side = normalize(cross(along, p - cameraPosition));
  vUv = uv; vA = step(aSeed.w, uAmount) * edge(p) * smoothstep(.5, 2., far) * dry(p);
  p += along * position.y * .62 * big + side * position.x * (.007 * big + far * .0011);
  vec4 mv = viewMatrix * vec4(p, 1.); vZ = -mv.z; gl_Position = vA > 0. ? projectionMatrix * mv : vec4(0., 0., 9., 1.); }`,
`${FOOT} void main(){ hide(); float a = smoothstep(.5, .1, abs(vUv.x - .5)) * smoothstep(0., .35, vUv.y) * smoothstep(1., .8, vUv.y); gl_FragColor = vec4(uTint, a * vA * .42); }`]

const SNOW = [/* glsl */ `${HEAD}
void main(){ float t = uTime; vec3 p = aSeed.xyz * uBox;
  p += vec3(uWind * 1.6 * t + sin(t * (.6 + aSeed.w) + aSeed.x * 40.) * .35, -t * (.9 + aSeed.w * .8), uWind * .7 * t + cos(t * (.5 + aSeed.y) + aSeed.z * 40.) * .35);
  p = around(p); float far = distance(p, cameraPosition), big = uBox.y / 20.;
  vUv = uv; vA = step(fract(aSeed.w * 7.3), uAmount) * edge(p) * smoothstep(.4, 1.6, far) * dry(p);
  vec4 mv = viewMatrix * vec4(p, 1.); vZ = -mv.z; mv.xy += position.xy * (.022 + .03 * aSeed.y) * big * (1. + far * .02);
  gl_Position = vA > 0. ? projectionMatrix * mv : vec4(0., 0., 9., 1.); }`,
`${FOOT} void main(){ hide(); gl_FragColor = vec4(uTint, smoothstep(.5, .15, length(vUv - .5)) * vA * .92); }`]

/** Rings where drops land on whatever is highest: paving, roofs, bridges. */
const SPLASH = [/* glsl */ `${HEAD}
void main(){ float life = uTime * 2.6 + aSeed.w * 9., n = floor(life), t = fract(life); vec2 r = fract(sin(vec2(n * 12.9 + aSeed.x * 311.7, n * 78.2 + aSeed.y * 183.3)) * 43758.5);
  vec3 p = around(vec3(r.x, .5, r.y) * vec3(20., 20., 20.)); p.xz = mod(p.xz - cameraPosition.xz + 10., 20.) - 10. + cameraPosition.xz;
  float top = roofOver(p.xz); p.y = top + .025; vUv = uv; vA = step(aSeed.w, uAmount) * (1. - t) * nearRoof(p.xz) * step(-50., top) * step(abs(top - cameraPosition.y), 12.);
  p.xz += position.xy * (.04 + t * .2); vec4 mv = viewMatrix * vec4(p, 1.); vZ = -mv.z - .03; gl_Position = vA > 0. ? projectionMatrix * mv : vec4(0., 0., 9., 1.); }`,
`${FOOT} void main(){ hide(); float d = length(vUv - .5) * 2.; gl_FragColor = vec4(uTint, smoothstep(.6, .82, d) * smoothstep(1., .88, d) * vA * .6); }`]

function make(count: number, [vertexShader, fragmentShader]: string[], seed: number) {
  count = Math.round(count * quality.drops)
  const rng = makeRng(seed), plane = new THREE.PlaneGeometry(1, 1), g = new THREE.InstancedBufferGeometry()
  g.index = plane.index
  g.setAttribute('position', plane.attributes.position)
  g.setAttribute('uv', plane.attributes.uv)
  g.setAttribute('aSeed', new THREE.InstancedBufferAttribute(Float32Array.from({ length: count * 4 }, () => rng()), 4))
  g.instanceCount = count
  const material = new THREE.ShaderMaterial({ vertexShader, fragmentShader, transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: { ...shared, uAmount: { value: 0 } } })
  const mesh = new THREE.Mesh(g, material)
  mesh.frustumCulled = false
  mesh.visible = false
  return { mesh, amount: material.uniforms.uAmount }
}

/** Rain, snow and splashes. `over` draws them after the volumetric clouds. */
export function Precipitation({ over, tint }: { over: boolean; tint: THREE.Color }) {
  const parts = useMemo(() => ({ rain: make(15000, RAIN, 71), snow: make(15000, SNOW, 72), splash: make(1400, SPLASH, 73) }), [])
  const meshes = useMemo(() => Object.values(parts).map((p) => p.mesh), [parts])
  useEffect(() => () => meshes.forEach((m) => { m.geometry.dispose(); m.material.dispose() }), [meshes])
  useEffect(() => {
    shared.uManual.value = over ? 1 : 0
    if (!over) return
    weatherScene.add(...meshes)
    return () => { weatherScene.remove(...meshes) }
  }, [over, meshes])
  useFrame(() => {
    const { rain, snow, wind } = climate.now
    // Seen from outside, the same drops fill a much larger space.
    if (focus.on) shared.uBox.value.set(36, 20, 36)
    else shared.uBox.value.set(120, 66, 120)
    shared.uWind.value = wind
    shared.uTint.value.copy(tint).lerp(new THREE.Color(1, 1, 1), 0.35).multiplyScalar(0.75 + climate.flash)
    for (const [p, v] of [[parts.rain, rain], [parts.snow, snow], [parts.splash, focus.on ? rain : 0]] as const) {
      p.amount.value = v
      p.mesh.visible = v > 0.02
    }
  })
  return over ? null : <>{meshes.map((m) => <primitive key={m.uuid} object={m} dispose={null} />)}</>
}
