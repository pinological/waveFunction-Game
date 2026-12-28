import { useEffect, useMemo } from 'react'
import * as THREE from 'three'
import { makeRng } from '../wfc/random'
import { clock } from './materials'

/** Colours the atmosphere eases between; shared so the clouds follow along. */
export interface CloudColors { light: THREE.Color; shade: THREE.Color; haze: THREE.Color; sun: THREE.Color }

const vertex = /* glsl */ `
attribute vec4 aSeed; uniform float uTime; varying vec2 vUv; varying vec4 vSeed; varying float vDist; varying float vAspect;
void main(){
  vUv = uv; vSeed = aSeed;
  vec3 c = instanceMatrix[3].xyz;
  vec2 size = vec2(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz));
  c.x += sin(uTime * .01 + aSeed.x * 6.28) * size.x * .16;
  c.y += sin(uTime * .07 + aSeed.y * 6.28) * size.y * .02;
  vAspect = size.x / size.y;
  vec4 mv = viewMatrix * vec4(c, 1.);
  vDist = -mv.z;
  mv.xy += position.xy * size;
  gl_Position = projectionMatrix * mv;
}`

const fragment = /* glsl */ `
uniform vec3 uLight, uShade, uHaze; uniform float uTime; varying vec2 vUv; varying vec4 vSeed; varying float vDist; varying float vAspect;
float h(vec2 p){ vec3 q=fract(vec3(p.xyx)*.1031); q+=dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); }
float vn(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y); }
float fbm(vec2 p){ float s=0.,a=.5; for(int i=0;i<4;i++){ s+=a*vn(p); p=p*2.07+11.3; a*=.5; } return s; }
// A heap of round billows on a flat base; positive inside.
float heap(vec2 p){
  float d = -1.;
  for(int i=0;i<7;i++){ float k=float(i);
    float x = (k/6.-.5)*1.25*(.8+.3*h(vec2(k,vSeed.x*91.)));
    float r = (.17+.15*h(vec2(k+9.,vSeed.y*57.)))*(1.-abs(x)*.62);
    float y = -.2 + r*.5 + .17*h(vec2(k+3.,vSeed.z*33.))*(1.-abs(x)*1.2);
    d = max(d, r-length((p-vec2(x*vAspect*.5,y))*vec2(1.,1.08)));
  }
  return min(d, (p.y+.31)*.9);
}
void main(){
  vec2 p = (vUv-.5)*vec2(vAspect,1.)*1.1;
  vec2 q = p*3.2+vSeed.xy*50.;
  vec2 warp = vec2(fbm(q),fbm(q+7.7))-.47;
  vec2 fine = vec2(vn(p*22.+vSeed.zw*40.),vn(p*22.+5.1))-.5;
  vec2 s = p+warp*.16+fine*.018;
  float d = heap(s);
  float a = smoothstep(.0,.016,d);
  if(a<.01) discard;
  // Light comes from the upper left; brushy steps in place of a smooth gradient.
  float lit = d-heap(s+vec2(-.1,.13))+.035+(fbm(p*6.+vSeed.zw*20.)-.47)*.22+(p.y+.05)*.32;
  float tone = smoothstep(-.02,.03,lit)*.55+smoothstep(.08,.14,lit)*.45;
  vec3 c = mix(uShade,uLight,tone);
  c = mix(c,uHaze,smoothstep(60.,420.,vDist)*.72);
  c = mix(c,uHaze,(1.-smoothstep(-.32,-.08,p.y))*.35);
  // Fade out right in front of the camera.
  gl_FragColor = vec4(c, a*smoothstep(6.,20.,vDist));
}`

/** Painted cumulus: a sea of cloud below, towers on the horizon, wisps by the islands. */
export function Clouds({ colors, reach, horizon }: { colors: CloudColors; reach: number; /** Only the far ring, when volumetric clouds fill in the rest. */ horizon: boolean }) {
  const mesh = useMemo(() => {
    const rng = makeRng(12)
    const at: { p: [number, number, number]; w: number; h: number }[] = []
    const add = (n: number, r0: number, r1: number, y0: number, y1: number, w0: number, w1: number, tall: number) => {
      for (let i = 0; i < n; i++) {
        const a = ((i + rng() * 0.8) / n) * Math.PI * 2, r = r0 + rng() * (r1 - r0), w = w0 + rng() * (w1 - w0)
        at.push({ p: [Math.sin(a) * r, y0 + rng() * (y1 - y0), -Math.cos(a) * r], w, h: w * tall * (0.8 + rng() * 0.4) })
      }
    }
    add(16, 200, 300, -22, 6, 120, 190, 0.62)
    if (!horizon) {
    add(15, 105, 180, -34, -16, 70, 120, 0.55)
    add(9, 130, 240, 34, 78, 34, 64, 0.4)
    add(11, 52, 88, -30, -18, 36, 60, 0.5)
    add(9, reach * 0.75, reach * 1.25, -8, -4, 9, 17, 0.42)
    }
    at.sort((a, b) => Math.hypot(b.p[0], b.p[2]) - Math.hypot(a.p[0], a.p[2]))
    const geometry = new THREE.PlaneGeometry(1, 1)
    geometry.setAttribute('aSeed', new THREE.InstancedBufferAttribute(Float32Array.from({ length: at.length * 4 }, () => rng()), 4))
    const material = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, vertexShader: vertex, fragmentShader: fragment,
      uniforms: { uTime: clock, uLight: { value: colors.light }, uShade: { value: colors.shade }, uHaze: { value: colors.haze } },
    })
    const out = new THREE.InstancedMesh(geometry, material, at.length), m = new THREE.Matrix4()
    at.forEach((c, i) => out.setMatrixAt(i, m.makeScale(c.w, c.h, 1).setPosition(...c.p)))
    out.frustumCulled = false
    return out
  }, [colors, reach, horizon])
  useEffect(() => () => { mesh.geometry.dispose(); (mesh.material as THREE.Material).dispose() }, [mesh])
  return <primitive object={mesh} />
}
