import { Pass } from 'postprocessing'
import * as THREE from 'three'
import type { CloudColors } from './Clouds'
import { climate } from './climate'
import { clock } from './materials'
import { weatherScene, weatherUniforms } from './Precipitation'

const N = 64
/** Tileable 3D noise. R: billowy shapes; G: finer cells that eat into their edges. */
let volume: THREE.Data3DTexture | undefined
function noise(): THREE.Data3DTexture {
  if (volume) return volume
  const hash = (x: number, y: number, z: number, s: number) => {
    let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(z, 2147483647) ^ Math.imul(s, 1274126177)
    h = Math.imul(h ^ (h >>> 13), 1103515245)
    return ((h ^ (h >>> 16)) >>> 0) / 4294967295
  }
  const wrap = (v: number, n: number) => ((v % n) + n) % n
  const cells = (n: number, seed: number) => {
    const pts = new Float32Array(n * n * n * 3)
    for (let z = 0; z < n; z++) for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) for (let k = 0; k < 3; k++) pts[((z * n + y) * n + x) * 3 + k] = hash(x, y, z, seed + k)
    return (px: number, py: number, pz: number) => {
      const fx = px * n, fy = py * n, fz = pz * n, ix = Math.floor(fx), iy = Math.floor(fy), iz = Math.floor(fz)
      let best = 9
      for (let c = -1; c <= 1; c++) for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) {
        const i = ((wrap(iz + c, n) * n + wrap(iy + b, n)) * n + wrap(ix + a, n)) * 3
        const dx = ix + a + pts[i] - fx, dy = iy + b + pts[i + 1] - fy, dz = iz + c + pts[i + 2] - fz, d = dx * dx + dy * dy + dz * dz
        if (d < best) best = d
      }
      return 1 - Math.min(1, Math.sqrt(best))
    }
  }
  const smooth = (n: number, seed: number) => (px: number, py: number, pz: number) => {
    const fx = px * n, fy = py * n, fz = pz * n, ix = Math.floor(fx), iy = Math.floor(fy), iz = Math.floor(fz)
    const s = (v: number) => v * v * (3 - 2 * v), u = s(fx - ix), v = s(fy - iy), w = s(fz - iz)
    let sum = 0
    for (let c = 0; c < 2; c++) for (let b = 0; b < 2; b++) for (let a = 0; a < 2; a++)
      sum += hash(wrap(ix + a, n), wrap(iy + b, n), wrap(iz + c, n), seed) * (a ? u : 1 - u) * (b ? v : 1 - v) * (c ? w : 1 - w)
    return sum
  }
  const w1 = cells(4, 1), w2 = cells(9, 5), w3 = cells(16, 9), s1 = smooth(3, 21), s2 = smooth(7, 31)
  const data = new Uint8Array(N * N * N * 2)
  for (let z = 0, i = 0; z < N; z++) for (let y = 0; y < N; y++) for (let x = 0; x < N; x++, i += 2) {
    const a = x / N, b = y / N, c = z / N
    data[i] = Math.min(255, (w1(a, b, c) * 0.5 + w2(a, b, c) * 0.2 + s1(a, b, c) * 0.22 + s2(a, b, c) * 0.08) * 265)
    data[i + 1] = Math.min(255, (w3(a, b, c) * 0.6 + w2(a, b, c) * 0.4) * 255)
  }
  volume = new THREE.Data3DTexture(data, N, N, N)
  volume.format = THREE.RGFormat
  volume.minFilter = volume.magFilter = THREE.LinearFilter
  volume.wrapS = volume.wrapT = volume.wrapR = THREE.RepeatWrapping
  volume.needsUpdate = true
  return volume
}

const vertexShader = 'varying vec2 vUv; void main(){ vUv = position.xy * .5 + .5; gl_Position = vec4(position.xy, 1., 1.); }'

const march = /* glsl */ `
precision highp sampler3D;
varying vec2 vUv; uniform sampler2D uDepth; uniform sampler3D uNoise; uniform mat4 uUnproject; uniform vec3 uEye, uSun, uLight, uShade, uHaze, uSunColor; uniform float uTime, uSky, uCover, uStorm, uBlown, uFlash, uBolt;
// Each layer: floor, ceiling, how much sky it covers, size of its shapes.
vec4 layer(int i){ float more = i == 1 ? uCover * .5 - uStorm * .36 : uCover * .08; return vec4(0., 0., more, 0.) + (uSky > .5 ? (i == 0 ? vec4(-46., -9., .64, .0078) : vec4(46., 74., .37, .0052)) : (i == 0 ? vec4(4., 9., .3, .012) : vec4(46., 78., .45, .0075))); }
float dens(vec3 p, vec4 L, bool fine){
  float h = (p.y - L.x) / (L.y - L.x);
  if (h <= 0. || h >= 1.) return 0.;
  vec3 q = p + vec3(uBlown * .55, 0., uBlown * .22);
  float shape = texture(uNoise, q * L.w * vec3(1., 1.35, 1.)).r;
  // Flat bases, domed tops, taller where the cloud is thicker.
  float profile = smoothstep(0., .12, h) * smoothstep(1., .28, h);
  float wide = texture(uNoise, q * L.w * .21 + .37).r;
  float d = shape * .72 + wide * .5 - (1. - L.z * profile);
  if (d <= 0.) return 0.;
  if (fine) d -= (1. - texture(uNoise, q * L.w * 5.2 - vec3(0., uTime * .004, 0.)).g) * .2 * (1. - smoothstep(0., .45, d));
  return clamp(d * 7., 0., 1.);
}
float h1(float n){ return fract(sin(n * 91.17 + uBolt * 47.3) * 43758.5); }
float jag(float y){ float i = floor(y); return mix(h1(i), h1(i + 1.), y - i) - .5; }
/** A forked bolt from the cloud base down behind the peaks. */
float bolt(vec3 d){
  float side = mod(atan(d.x, -d.z) - uBolt + 3.14159, 6.28318) - 3.14159, y = d.y, x = jag(y * 22.) * .11 + jag(y * 70. + 40.) * .03;
  float main = smoothstep(.007, .0015, abs(side - x)) + exp(-abs(side - x) * 70.) * .22;
  float arm = (.21 - y) * .7 + jag(y * 55. + 90.) * .04, fork = smoothstep(.005, .001, abs(side - x - arm)) * step(y, .21) * smoothstep(.05, .12, y);
  return (main + fork * .6) * smoothstep(.4, .32, y) * step(-.1, y);
}
float phase(float c, float g){ return (1. - g * g) / pow(1. + g * g - 2. * g * c, 1.5) * .25; }
void main(){
  float depth = texture2D(uDepth, vUv).r;
  vec4 far = uUnproject * vec4(vUv * 2. - 1., 1., 1.), hit = uUnproject * vec4(vUv * 2. - 1., depth * 2. - 1., 1.);
  vec3 ray = normalize(far.xyz / far.w - uEye);
  float limit = depth >= 1. ? 520. : distance(hit.xyz / hit.w, uEye);
  float cosA = dot(ray, uSun), glow = mix(phase(cosA, .55), phase(cosA, -.2), .35) * 1.5;
  float jitter = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715))));
  vec3 sum = vec3(0.); float clear = 1.;
  for (int k = 0; k < 2; k++) {
    vec4 L = layer(ray.y > 0. ? k : 1 - k);
    float a = (L.x - uEye.y) / ray.y, b = (L.y - uEye.y) / ray.y;
    float t0 = max(min(a, b), 0.), t1 = min(max(a, b), min(limit, 520.));
    if (t1 <= t0 || clear < .02) continue;
    float span = t1 - t0, before = 0.;
    const float STEPS = 44.;
    for (float i = 0.; i < STEPS; i++) {
      // Short steps close by, longer ones far off.
      float u = (i + jitter) / STEPS, bend = mix(1., .22, smoothstep(30., 220., span));
      float t = span * u * (bend + (1. - bend) * u), dt = max(t - before, .02); before = t; t += t0;
      vec3 p = uEye + ray * t;
      float d = dens(p, L, t < 170.);
      if (d <= .004) continue;
      float shadow = 0.;
      for (int s = 1; s <= 4; s++) shadow += dens(p + uSun * float(s * s) * 1.1, L, false) * float(s) * 1.1;
      float h = (p.y - L.x) / (L.y - L.x);
      float lit = exp(-shadow * .55) * .8 + exp(-shadow * .1) * .25;
      vec3 c = mix(uShade * mix(vec3(.5, .46, .62), vec3(.95), h), uLight, clamp(lit, 0., 1.)) + uSunColor * glow * lit * .5;
      // Storm clouds go dark underneath, and light up from inside near a strike.
      c *= mix(1., .4 + .75 * h, uStorm);
      vec2 strike = uEye.xz + vec2(sin(uBolt), -cos(uBolt)) * 130.;
      c += vec3(.62, .7, 1.) * uFlash * uStorm * exp(-distance(p.xz, strike) * .014) * (1.5 - .7 * d);
      c = mix(c, uHaze, 1. - exp(-pow(t * .0034, 1.8)));
      float o = 1. - exp(-d * dt * .42);
      o *= smoothstep(520., 330., t) * smoothstep(.0, 5., t);
      sum += c * o * clear; clear *= 1. - o;
      if (clear < .02) break;
    }
  }
  if (depth >= 1. && uFlash * uStorm > .15) sum += vec3(.78, .85, 1.) * bolt(ray) * 5. * smoothstep(.2, .6, uFlash) * uStorm * mix(.45, 1., clear);
  gl_FragColor = vec4(sum, 1. - clear);
}`

const blend = /* glsl */ `
varying vec2 vUv; uniform sampler2D uScene, uClouds, uDepth; uniform vec2 uLow; uniform float uNear, uFar;
float dist(vec2 uv){ float z = texture2D(uDepth, uv).r; return uNear * uFar / (uFar - z * (uFar - uNear)); }
void main(){
  // Clouds are drawn at reduced size; only borrow from neighbours at a similar depth, so roofs keep clean edges.
  vec2 p = vUv * uLow - .5, f = fract(p); vec2 base = (floor(p) + .5) / uLow; float here = dist(vUv);
  vec4 sum = vec4(0.); float total = 0.;
  for (int j = -1; j <= 2; j++) for (int i = -1; i <= 2; i++) {
    vec2 o = vec2(i, j), uv = base + o / uLow, d = abs(o - f);
    float w = exp(-dot(d, d) * .75) / (.02 + abs(dist(uv) - here) / here);
    sum += texture2D(uClouds, uv) * w; total += w;
  }
  vec4 c = sum / total, s = texture2D(uScene, vUv);
  gl_FragColor = vec4(s.rgb * (1. - c.a) + c.rgb, s.a);
}`

/** Ray-marched volumetric clouds, lit by the sun and hidden behind whatever is in front of them. */
export class CloudPass extends Pass {
  private low = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, depthBuffer: false })
  private clouds: THREE.ShaderMaterial
  private mix: THREE.ShaderMaterial
  private view: THREE.PerspectiveCamera

  constructor(camera: THREE.PerspectiveCamera, colors: CloudColors, sun: THREE.Vector3, readonly scale = 0.4) {
    super('CloudPass')
    this.needsDepthTexture = true
    this.view = camera
    const u = (value: unknown) => ({ value })
    this.clouds = new THREE.ShaderMaterial({
      vertexShader, fragmentShader: march, depthTest: false, depthWrite: false, toneMapped: false,
      uniforms: { uDepth: u(null), uNoise: u(noise()), uUnproject: u(new THREE.Matrix4()), uEye: u(new THREE.Vector3()), uSun: u(sun), uLight: u(colors.light), uShade: u(colors.shade), uHaze: u(colors.haze), uSunColor: u(colors.sun), uTime: clock, uSky: u(1), uCover: u(0), uStorm: u(0), uBlown: u(0), uFlash: u(0), uBolt: u(0) },
    })
    this.mix = new THREE.ShaderMaterial({
      vertexShader, fragmentShader: blend, depthTest: false, depthWrite: false, toneMapped: false,
      uniforms: { uScene: u(null), uClouds: u(this.low.texture), uDepth: u(null), uLow: u(new THREE.Vector2()), uNear: u(1), uFar: u(1) },
    })
    this.fullscreenMaterial = this.mix
  }
  set sky(on: boolean) { this.clouds.uniforms.uSky.value = on ? 1 : 0 }
  override set mainCamera(c: THREE.Camera) { this.view = c as THREE.PerspectiveCamera }
  override setDepthTexture(t: THREE.Texture) { this.clouds.uniforms.uDepth.value = this.mix.uniforms.uDepth.value = t }
  override setSize(w: number, h: number) {
    this.low.setSize(Math.max(1, Math.round(w * this.scale)), Math.max(1, Math.round(h * this.scale)))
    this.mix.uniforms.uLow.value.set(this.low.width, this.low.height)
  }
  override render(renderer: THREE.WebGLRenderer, input: THREE.WebGLRenderTarget, output: THREE.WebGLRenderTarget | null) {
    const c = this.view
    this.clouds.uniforms.uUnproject.value.multiplyMatrices(c.matrixWorld, c.projectionMatrixInverse)
    this.clouds.uniforms.uEye.value.setFromMatrixPosition(c.matrixWorld)
    this.mix.uniforms.uNear.value = c.near
    this.mix.uniforms.uFar.value = c.far
    this.mix.uniforms.uScene.value = input.texture
    const v = this.clouds.uniforms
    v.uCover.value = climate.now.cover
    v.uStorm.value = climate.now.storm
    v.uBlown.value = climate.blown
    v.uFlash.value = climate.flash
    v.uBolt.value = climate.bolt
    this.fullscreenMaterial = this.clouds
    renderer.setRenderTarget(this.low)
    renderer.render(this.scene, this.camera)
    this.fullscreenMaterial = this.mix
    renderer.setRenderTarget(this.renderToScreen ? null : output)
    renderer.render(this.scene, this.camera)
    if (climate.now.rain + climate.now.snow > 0.02) {
      const w = weatherUniforms
      w.uDepth.value = this.mix.uniforms.uDepth.value
      w.uNear.value = c.near
      w.uFar.value = c.far
      w.uView.value.set(input.width, input.height)
      const clear = renderer.autoClear, shadows = renderer.shadowMap.needsUpdate
      renderer.autoClear = false
      renderer.render(weatherScene, c)
      renderer.autoClear = clear
      renderer.shadowMap.needsUpdate = shadows
    }
  }
  override dispose() { this.low.dispose(); this.clouds.dispose(); this.mix.dispose(); super.dispose() }
}
