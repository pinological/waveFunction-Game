import { useEffect, useMemo, useRef } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import * as THREE from 'three'
import { CELL } from '../wfc/terrain'
import { makeRng } from '../wfc/random'
import { Clouds, type CloudColors } from './Clouds'
import type { Village } from './buildVillage'
import { climate, HOURS, lampAt, lookAt, moonAt, preset, sunAt, tickClimate, type WeatherName } from './climate'
import { aloft, clock, focus, ground, lamp as torch, sheen, valley, windowGlow } from './materials'
import { Precipitation } from './Precipitation'
import { quality } from './quality'
import { lightFor } from './themes'
import type { TimeName } from './times'

const COLORS = ['sunColor', 'sky', 'ground', 'zenith', 'horizon', 'fog', 'cloud', 'shade', 'water'] as const
const NUMBERS = ['sunPower', 'ambient', 'glow', 'stars'] as const

function read(village: Village, name: TimeName) {
  const t = lightFor(village.theme, name, village.setting)
  return {
    sun: new THREE.Vector3(...lampAt(HOURS[name]).dir),
    color: Object.fromEntries(COLORS.map((k) => [k, new THREE.Color(t[k])])) as Record<(typeof COLORS)[number], THREE.Color>,
    num: Object.fromEntries(NUMBERS.map((k) => [k, t[k]])) as Record<(typeof NUMBERS)[number], number>,
  }
}

const NOISE = /* glsl */ `
float h(vec2 p){ vec3 q=fract(vec3(p.xyx)*.1031); q+=dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); }
float vn(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y); }
float fbm(vec2 p){ float s=0.,a=.5; for(int i=0;i<5;i++){ s+=a*vn(p); p=p*2.03+11.3; a*=.5; } return s; }`

/** Camera-facing puffs, used for both clouds and chimney smoke. */
const billboardVertex = (move: string) => /* glsl */ `
attribute vec4 aSeed; uniform float uTime, uStart; varying vec2 vUv; varying float vFade; varying vec4 vSeed;
void main(){
  vUv = uv; vSeed = aSeed; vFade = 1.;
  vec3 c = instanceMatrix[3].xyz;
  vec2 size = vec2(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz));
  ${move}
  vec4 mv = viewMatrix * vec4(c, 1.);
  mv.xy += position.xy * size;
  gl_Position = projectionMatrix * mv;
}`

const puffMaterial = (move: string, density: number, uniforms: Record<string, THREE.IUniform>) =>
  new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, uniforms: { uTime: clock, ...uniforms },
    vertexShader: billboardVertex(move),
    fragmentShader: /* glsl */ `uniform vec3 uColor; uniform float uTime; varying vec2 vUv; varying float vFade; varying vec4 vSeed; ${NOISE}
      void main(){ vec2 p = vUv - .5;
        float n = fbm(vUv * vec2(4., 2.4) + vSeed.xy * 40. + uTime * .012);
        float a = smoothstep(.5, .05, length(p)) * smoothstep(.3, .75, n + .14 - length(p) * .35);
        gl_FragColor = vec4(uColor * (.84 + .3 * vUv.y), a * vFade * ${density.toFixed(2)}); }`,
  })

function makePuffs(at: { x: number; y: number; z: number; w: number; h: number; seed: number[] }[], material: THREE.Material) {
  const geometry = new THREE.PlaneGeometry(1, 1)
  geometry.setAttribute('aSeed', new THREE.InstancedBufferAttribute(new Float32Array(at.flatMap((p) => p.seed)), 4))
  const mesh = new THREE.InstancedMesh(geometry, material, at.length)
  const m = new THREE.Matrix4()
  at.forEach((p, i) => mesh.setMatrixAt(i, m.makeScale(p.w, p.h, 1).setPosition(p.x, p.y, p.z)))
  mesh.frustumCulled = false
  return mesh
}

const disposeMesh = (m: THREE.Mesh | THREE.Points) => {
  m.geometry.dispose()
  ;(m.material as THREE.Material).dispose()
}

/** The current light, shared with the volumetric clouds. */
export interface Sky { colors: CloudColors; sun: THREE.Vector3; water: THREE.Color }
export const sharedSky: Sky = { colors: { light: new THREE.Color(), shade: new THREE.Color(), haze: new THREE.Color(), sun: new THREE.Color() }, sun: new THREE.Vector3(0, 1, 0), water: new THREE.Color() }
const GREY = new THREE.Color(), PALE = new THREE.Color('#dfe6f2')
/** A storm's own colours by day: near-black overhead, with a sickly pale band along the horizon. */
const STORM = { zenith: new THREE.Color('#1c232e'), horizon: new THREE.Color('#77837f'), fog: new THREE.Color('#4b565c'), cloud: new THREE.Color('#77828c'), shade: new THREE.Color('#1d2430'), water: new THREE.Color('#33424c') }
const LUMA = (c: THREE.Color) => c.r * 0.3 + c.g * 0.6 + c.b * 0.1

export function Atmosphere({ time, village, weather, volumetric, calm }: { time: TimeName; village: Village; weather: WeatherName; volumetric: boolean; calm: boolean }) {
  const scene = useThree((s) => s.scene)
  const now = useRef(read(village, time))
  const looks = useMemo(() => Object.fromEntries((Object.keys(HOURS) as TimeName[]).map((t) => [t, read(village, t)])) as Record<TimeName, ReturnType<typeof read>>, [village.theme, village.setting])
  const goal = useMemo(() => read(village, 'Day'), [])
  const lantern = useRef<THREE.PointLight>(null!)
  const renderer = useThree((s) => s.gl)
  useEffect(() => () => { renderer.shadowMap.autoUpdate = true }, [renderer])
  useEffect(() => { preset(time) }, [time])
  useEffect(() => { climate.pick = weather }, [weather])
  const sun = useRef<THREE.DirectionalLight>(null!)
  const hemi = useRef<THREE.HemisphereLight>(null!)
  const reach = (village.size * CELL) / 2
  const sky = village.setting === 'Sky'
  const around = useRef<THREE.Group>(null!)
  const wide = useRef(0)

  useEffect(() => {
    scene.fog = new THREE.FogExp2(now.current.color.fog.getHex(), sky ? 0.0021 : 0.00105)
    return () => { scene.fog = null }
  }, [scene, sky])

  useEffect(() => { valley.value = village.theme === 'Kathmandu' && !sky ? 1 : 0; aloft.value = sky ? 1 : 0 }, [village.theme, sky])

  /** Shadows cover the whole town from outside, or a sharp patch around the player. */
  const cover = (s: number) => {
    if (wide.current === s) return
    wide.current = s
    const cam = sun.current.shadow.camera
    cam.left = cam.bottom = -s
    cam.right = cam.top = s
    cam.near = 1
    cam.far = 220
    cam.updateProjectionMatrix()
  }

  const dome = useMemo(() => new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: {
      uZenith: { value: now.current.color.zenith }, uHorizon: { value: now.current.color.horizon },
      uSunColor: { value: now.current.color.sunColor }, uSun: { value: now.current.sun }, uStars: { value: 0 }, uTime: clock,
      uDisc: { value: new THREE.Vector3() }, uMoon: { value: new THREE.Vector3() }, uTurn: { value: new THREE.Matrix3() }, uFlash: { value: 0 }, uCover: { value: 0 }, uStorm: { value: 0 }, uBlown: { value: 0 }, uBolt: { value: 0 },
      uCloud: { value: now.current.color.cloud }, uShade: { value: now.current.color.shade },
    },
    vertexShader: 'varying vec3 vDir; void main(){ vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
    fragmentShader: /* glsl */ `varying vec3 vDir; uniform vec3 uZenith, uHorizon, uSunColor, uSun, uCloud, uShade, uDisc, uMoon; uniform mat3 uTurn; uniform float uStars, uTime, uFlash, uCover, uStorm, uBlown, uBolt; ${NOISE}
      float h3(vec3 p){ p = fract(p * .1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }
      void main(){ vec3 d = normalize(vDir); float up = max(d.y, 0.);
        vec3 c = mix(uHorizon, uZenith, pow(smoothstep(0., .75, up), .6));
        float s = max(dot(d, uDisc), 0.), risen = smoothstep(-.12, .05, uDisc.y) * (1. - uCover * .92);
        c += uSunColor * (smoothstep(.99955, .9997, s) * 5. + pow(s, 900.) * 1.6 + pow(s, 14.) * .16) * risen;
        vec2 q = d.xz / (up + .25); 
        float wisps = smoothstep(.5, .9, fbm(q * vec2(2.2, 5.) + uTime * .004)) * smoothstep(.12, .5, up);
        c = mix(c, mix(uHorizon, uCloud, .45), wisps * .5);
        c = mix(c, mix(uHorizon, uShade, .75), smoothstep(0., -.35, d.y));
        float dark = uStars * (1. - uCover) * smoothstep(.02, .3, up);
        if (dark > .01) {
          // The whole sky of stars wheels round as the night goes on.
          vec3 r = uTurn * d;
          for (int k = 0; k < 2; k++) {
            vec3 g = r * (k == 0 ? 95. : 170.), id = floor(g); float a = h3(id + float(k) * 17.);
            vec3 at = .25 + .5 * vec3(h3(id + 3.1), h3(id + 7.7), h3(id + 13.3));
            float star = step(k == 0 ? .84 : .74, a) * smoothstep(k == 0 ? .16 : .2, 0., length(fract(g) - at));
            float warm = h3(id + 23.);
            c += star * star * dark * (k == 0 ? 3.2 : 1.5) * (.7 + .3 * sin(uTime * (1.5 + warm * 2.) + a * 90.)) * mix(vec3(.75, .86, 1.), vec3(1., .86, .7), step(.7, warm));
          }
          float band = exp(-pow(dot(r, normalize(vec3(.5, .35, -.8))) * 3.4, 2.));
          float dust = fbm(r.xy * 5. + r.z * 3.);
          c += band * dark * (vec3(.2, .24, .42) * smoothstep(.3, .8, dust) + vec3(.22, .15, .2) * smoothstep(.55, .85, fbm(r.yz * 9. + 4.)));
          // Now and then one falls.
          float slot = floor(uTime / 11.), t = fract(uTime / 11.) * 9.; vec3 m0 = normalize(vec3(h(vec2(slot, 1.)) * 2. - 1., .55 + .3 * h(vec2(slot, 2.)), -.4 - h(vec2(slot, 3.)))), dir = normalize(cross(m0, vec3(.3, 1., .2)) - vec3(0., .5, 0.));
          if (t < 1.) { vec3 head = m0 + dir * t * .5; vec3 w = d - head; float a = clamp(dot(w, -dir), 0., .14); c += dark * 2.2 * smoothstep(.0028, 0., length(w + dir * a)) * (1. - a / .14) * sin(t * 3.14); }
        }
        // Moon, with its seas and a soft ring of light
        float m = dot(d, uMoon), up2 = smoothstep(-.04, .08, uMoon.y) * (1. - uCover * .94) * smoothstep(.15, .7, uStars);
        if (up2 > .01) {
          vec3 mx = normalize(cross(vec3(0., 1., 0.), uMoon)), my = cross(uMoon, mx); vec2 f = vec2(dot(d, mx), dot(d, my)) / .036;
          float disc = smoothstep(1., .94, length(f)) * step(0., m);
          vec3 face = vec3(1., .97, .88) * (1.5 - .62 * smoothstep(.42, .68, fbm(f * 1.6 + 5.))) * (1. - .25 * dot(f, f));
          c = mix(c, face * 1.25, disc * up2);
          c += vec3(.5, .62, 1.) * (pow(max(m, 0.), 220.) * .32 + pow(max(m, 0.), 18.) * .1) * up2 * (1. - disc);
        }
        c = mix(c, uHorizon * mix(1., .82, up), uCover * .75);
        float turn = atan(d.x, -d.z), away = abs(mod(turn - uBolt + 3.14159, 6.28318) - 3.14159);
        if (uStorm > .01 && d.y > -.05) {
          // A churning ceiling: folded, torn cloud racing overhead.
          vec2 w = d.xz / (up + .17) * .85 + uBlown * vec2(.011, .005);
          vec2 fold = vec2(fbm(w * .9), fbm(w * .9 + 9.));
          float mass = fbm(w * 1.25 + fold * 2.1), torn = fbm(w * 3.4 - fold * 1.5 + uBlown * .006);
          float heavy = smoothstep(.36, .6, mass * .66 + torn * .34);
          // Lit from the breaks: edges facing the pale horizon catch a little light.
          heavy = clamp(heavy - .5 * smoothstep(.02, .1, fbm(w * 1.25 + fold * 2.1 + .12) - mass), 0., 1.);
          vec3 roof = mix(uCloud * 1.25, uShade * .55, heavy);
          // The pale gap under the cloud base, crossed by hanging curtains of rain.
          roof = mix(roof, uHorizon, exp(-up * 8.) * .85);
          float veil = smoothstep(.42, .75, vn(vec2(turn * 3. + uBlown * .004, 2.))) * smoothstep(.42, .06, up + .1 * torn);
          roof = mix(roof, uShade * 1.1, veil * (.55 + .2 * vn(vec2(turn * 90. + up * 30., up * 3.))));
          // Lightning glows through the cloud around the bolt.
          roof += vec3(.62, .7, 1.) * uFlash * (exp(-away * 2.2) * (1.5 - heavy) * 1.5 + .12);
          c = mix(c, roof, uStorm);
        }
        c += vec3(.55, .6, .8) * uFlash * (1. - uStorm) * (.35 + .65 * fbm(q * 1.5 + uFlash));
        gl_FragColor = vec4(c, 1.); }`,
  }), [])

  const clouds = useMemo(() => {
    const rng = makeRng(42)
    const at = Array.from({ length: 40 }, (_, i) => {
      // Half hug the shoreline as mist, half drift across the peaks.
      const mist = i % 2 === 0
      const a = rng() * Math.PI * 2
      const r = mist ? 135 + rng() * 60 : 190 + rng() * 130
      const w = 60 + rng() * 90
      return { x: Math.sin(a) * r, y: mist ? 3 + rng() * 6 : 24 + rng() * 26, z: -Math.cos(a) * r, w, h: w * (0.13 + rng() * 0.1), seed: [rng(), rng(), rng(), rng()] }
    }).sort((p, q) => Math.hypot(q.x, q.z) - Math.hypot(p.x, p.z))
    return makePuffs(at, puffMaterial('c.x += sin(uTime * .012 + aSeed.x * 6.28) * 28.; c.y += sin(uTime * .05 + aSeed.y * 6.28) * 1.5;', 0.5, { uColor: { value: now.current.color.cloud } }))
  }, [])

  const smoke = useMemo(() => {
    const PUFFS = 7
    const at = village.chimneys.flatMap((c, i) => Array.from({ length: PUFFS }, (_, k) => ({ ...c, w: 1, h: 1, seed: [(i * 0.37) % 1, k * 0.21, k / PUFFS, c.from] })))
    return makePuffs(at, puffMaterial(`float life = fract(uTime * .13 + aSeed.z + aSeed.x);
      c.y += life * 2.6; c.x += life * life * 1.5 + sin(uTime * .8 + aSeed.x * 9. + life * 4.) * .12 * life; c.z += life * .3;
      size = vec2(.25 + life * 1.1); vFade = smoothstep(0., .12, life) * (1. - life) * smoothstep(aSeed.w, aSeed.w + 1.5, uTime - uStart);`, 0.6,
      { uColor: { value: now.current.color.cloud }, uStart: { value: clock.value } }))
  }, [village])

  useEffect(() => () => disposeMesh(smoke), [smoke])
  useEffect(() => () => { disposeMesh(clouds); dome.dispose() }, [clouds, dome])

  const beat = useRef(0)
  useFrame(({ gl }, dt) => {
    // Shadows are the costliest thing here; every other frame is plenty while playing.
    gl.shadowMap.autoUpdate = !focus.on
    if (focus.on && ++beat.current % 2) gl.shadowMap.needsUpdate = true
    clock.value += Math.min(dt, 0.1)
    const k = 1 - Math.exp(-dt * 2.2), n = now.current
    tickClimate(Math.min(dt, 0.1), focus.on, village.seed, village.theme, calm)
    const { hour, now: w, flash } = climate, look = lookAt(hour), a = looks[look.from], b = looks[look.to], lamp = lampAt(hour)
    for (const c of COLORS) goal.color[c].copy(a.color[c]).lerp(b.color[c], look.mix)
    for (const c of NUMBERS) goal.num[c] = a.num[c] + (b.num[c] - a.num[c]) * look.mix
    // Under cloud the light turns grey and flat, and lamps come on early.
    for (const c of COLORS) {
      const l = LUMA(goal.color[c])
      GREY.setRGB(l * 0.82, l * 0.9, l * 1.02).multiplyScalar(c === 'shade' ? 0.72 : 0.86)
      if (w.snow > 0.01) GREY.lerp(PALE, w.snow * 0.35 * Math.min(1, l * 1.6))
      goal.color[c].lerp(GREY, w.cover * 0.8)
    }
    if (w.storm > 0.005) {
      const day = 0.2 + 0.8 * Math.min(1, LUMA(b.color.horizon) * look.mix * 2.2 + LUMA(a.color.horizon) * (1 - look.mix) * 2.2)
      for (const [c, tone] of Object.entries(STORM)) goal.color[c as keyof typeof STORM].lerp(GREY.copy(tone).multiplyScalar(day), w.storm * 0.92)
    }
    goal.num.sunPower *= lamp.strength * (1 - w.cover * 0.78)
    goal.num.ambient *= 1 + w.cover * 0.15
    goal.num.glow += w.cover * 1.5 * (1 - Math.min(1, goal.num.glow / 3))
    goal.sun.set(...lamp.dir)
    // Skipping ahead or the moon taking over: change at once, in the dark, not by swinging across the sky.
    if (focus.on && (n.sun.distanceTo(goal.sun) > 0.5 || climate.skip > 0)) n.sun.copy(goal.sun)
    n.sun.lerp(goal.sun, k).add(new THREE.Vector3(0, 1e-4, 0)).normalize()
    for (const c of COLORS) n.color[c].lerp(goal.color[c], k)
    for (const c of NUMBERS) n.num[c] += (goal.num[c] - n.num[c]) * k

    cover(focus.on ? 34 : village.span * CELL * 0.5 * 1.75)
    const aim = sun.current.target.position
    if (focus.on) {
      // Move in whole steps, or shadow edges would shimmer as the player runs.
      const grid = 34 / 8
      aim.set(Math.round(focus.at.x / grid) * grid, Math.round(focus.at.y / grid) * grid, Math.round(focus.at.z / grid) * grid)
    } else aim.set(0, 0, 0)
    sun.current.target.updateMatrixWorld()
    sun.current.position.copy(n.sun).multiplyScalar(100).add(aim)
    around.current.position.set(focus.on ? focus.at.x : 0, 0, focus.on ? focus.at.z : 0)
    const share = sharedSky.colors
    share.light.copy(n.color.cloud); share.shade.copy(n.color.shade); share.haze.copy(n.color.fog); share.sun.copy(n.color.sunColor).multiplyScalar(Math.min(1, n.num.sunPower / 2.5))
    share.light.addScalar(flash * 0.12); sharedSky.water.copy(n.color.water)
    ground.value.set(climate.wet, climate.lying)
    sheen.value.copy(n.color.fog).multiplyScalar(0.8 + flash)
    sharedSky.sun.copy(n.sun)
    sun.current.color.copy(n.color.sunColor)
    sun.current.intensity = n.num.sunPower
    hemi.current.color.copy(n.color.sky)
    hemi.current.groundColor.copy(n.color.ground)
    // Streets are deep in shade, so lift them when you're down there.
    hemi.current.intensity = n.num.ambient * (focus.on ? (sky ? 1.45 : 2.5) : 1) + flash * 2.2
    // The player's lantern once it gets dark
    const night = Math.min(1, n.num.stars * 1.2) * (focus.on ? 1 : 0)
    torch.night = night
    if (torch.held) lantern.current.position.copy(torch.at)
    lantern.current.intensity = torch.held ? night * 2.6 : 0
    windowGlow.value = n.num.glow
    const u = dome.uniforms
    u.uStars.value = n.num.stars
    u.uCover.value = w.cover
    u.uFlash.value = flash
    u.uStorm.value = w.storm
    u.uBlown.value = climate.blown
    u.uBolt.value = climate.bolt
    u.uDisc.value.set(...sunAt(hour))
    u.uMoon.value.set(...moonAt(hour))
    u.uTurn.value.setFromMatrix4(new THREE.Matrix4().makeRotationAxis(new THREE.Vector3(0.3, 0.75, -0.6).normalize(), (hour / 24) * Math.PI * 2))
    const fog = scene.fog as THREE.FogExp2 | null
    if (fog) {
      fog.color.copy(n.color.fog)
      fog.density = (sky ? 0.0021 : 0.00105) + w.mist * (focus.on ? 0.009 : 0.0035)
    }
  })

  return (
    <>
      <directionalLight ref={sun} castShadow shadow-mapSize={[quality.shadow, quality.shadow]} shadow-bias={-0.0004} shadow-normalBias={0.05} />
      <hemisphereLight ref={hemi} />
      <pointLight ref={lantern} color="#ffb560" intensity={0} distance={11} decay={1.4} />
      <group ref={around}>
      <mesh material={dome} renderOrder={-10} frustumCulled={false}><sphereGeometry args={[900, 48, 32]} /></mesh>
      {sky ? <Clouds colors={sharedSky.colors} reach={reach} horizon={volumetric} /> : <primitive object={clouds} />}
      </group>
      <primitive object={smoke} />
      <Precipitation over={volumetric} tint={now.current.color.cloud} />
    </>
  )
}
