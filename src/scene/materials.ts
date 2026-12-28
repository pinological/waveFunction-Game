import * as THREE from 'three'
import { SHELTER, shelter } from './shelter'

/** Shared animated values, updated once per frame. */
export const clock = { value: 0 }
export const windowGlow = { value: 0 }
/** 0 in the high Himalaya, 1 in the green Kathmandu valley. */
export const valley = { value: 0 }
/** 1 when the towns float, so the land below dissolves into haze. */
export const aloft = { value: 0 }

/** Where the player is while playing, so the light, the horizon and the grass can follow. */
/** The player's lantern: how dark it is, and where the light comes from while someone carries it. */
export const lamp = { night: 0, held: false, at: new THREE.Vector3() }
export const focus = { on: false, at: new THREE.Vector3(0, -999, 0) }

/** What the weather has left on every outdoor surface: x wet, y snow lying. */
export const ground = { value: new THREE.Vector2(0, 0) }
/** Colour of the sky as seen in a puddle. */
export const sheen = { value: new THREE.Color() }

type Pattern = 'none' | 'masonry' | 'plaster' | 'brick' | 'fields' | 'ribbed' | 'flagstone' | 'mountain'
interface Options extends THREE.MeshStandardMaterialParameters {
  pattern?: Pattern
  /** 0..1: how much snow settles on upward-facing surfaces. */
  snow?: number
  extra?: 'flag' | 'window' | 'lamp'
}

const NOISE = /* glsl */ `
varying vec3 vWorldP;
float h21(vec2 p){ vec3 q=fract(vec3(p.xyx)*.1031); q+=dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); }
float vnoise(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f);
  return mix(mix(h21(i),h21(i+vec2(1,0)),f.x),mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),f.x),f.y); }
float fbm(vec2 p){ float s=0.,a=.5; for(int i=0;i<5;i++){ s+=a*vnoise(p); p=p*2.03+17.1; a*=.5; } return s; }
// x: distance to the joint between stones, y: random value per stone
vec2 stones(vec2 p){ vec2 n=floor(p),f=fract(p); float a=8.,b=8.,id=0.;
  for(int j=-1;j<=1;j++) for(int i=-1;i<=1;i++){ vec2 g=vec2(i,j); vec2 c=n+g;
    vec2 r=g+.18+.64*vec2(h21(c),h21(c+31.7))-f; float d=dot(r,r);
    if(d<a){ b=a; a=d; id=h21(c+7.3); } else if(d<b) b=d; }
  return vec2(sqrt(b)-sqrt(a),id); }
vec3 bump(vec3 n, float height){
  vec3 sx=dFdx(-vViewPosition), sy=dFdy(-vViewPosition);
  vec3 r1=cross(sy,n), r2=cross(n,sx); float det=dot(sx,r1);
  vec3 g=sign(det)*(dFdx(height)*r1+dFdy(height)*r2);
  return normalize(abs(det)*n-g); }
`

function surface(pattern: Pattern, snow: number, indoors: boolean): string {
  let s = `{ vec3 wn = inverseTransformDirection(normal, viewMatrix);
    float px = length(fwidth(vWorldP));
    float near = 1. - smoothstep(.012, .06, px); float hgt = 0.;`
  if (pattern === 'masonry')
    s += `vec2 t = normalize(vec2(-wn.z, wn.x) + 1e-4);
      vec2 st = stones(vec2(dot(vWorldP.xz, t) * 4.2, vWorldP.y * 7.));
      float joint = smoothstep(.02, .2, st.x);
      float wall = near * (1. - smoothstep(.5, .8, abs(wn.y)));
      diffuseColor.rgb *= mix(1., (.78 + .4 * st.y) * mix(.62, 1., joint), wall);`
  if (pattern === 'plaster')
    s += `vec2 t = normalize(vec2(-wn.z, wn.x) + 1e-4);
      vec2 q = vec2(dot(vWorldP.xz, t), vWorldP.y);
      // Hand-laid limewash: rubble shows faintly, rain streaks run down.
      vec2 st = stones(q * vec2(4.2, 7.));
      diffuseColor.rgb *= 1. - .1 * near * (1. - smoothstep(.02, .22, st.x)) * smoothstep(.35, .7, fbm(q * 1.4));
      diffuseColor.rgb *= .84 + .3 * fbm(q * vec2(3.4, .7));`
  if (pattern === 'brick')
    s += `vec2 t = normalize(vec2(-wn.z, wn.x) + 1e-4);
      vec2 b = vec2(dot(vWorldP.xz, t) * 5.2, vWorldP.y * 13.);
      b.x += .5 * mod(floor(b.y), 2.);
      vec2 f = abs(fract(b) - .5);
      float mortar = max(smoothstep(.43, .48, f.x), smoothstep(.36, .46, f.y));
      float side = near * (1. - smoothstep(.5, .8, abs(wn.y)));
      diffuseColor.rgb *= mix(1., .8 + .36 * h21(floor(b)), side);
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.62,.46,.36), mortar * side * .45);
      diffuseColor.rgb *= .84 + .3 * fbm(vec2(dot(vWorldP.xz, t), vWorldP.y) * 1.1);`
  if (pattern === 'fields')
    s += `vec2 st = stones(vWorldP.xz * .13);
      vec3 crop = mix(vec3(.2,.29,.12), vec3(.42,.42,.19), smoothstep(.3, .8, st.y));
      crop = mix(crop, vec3(.55,.43,.22), step(.86, st.y));
      float a = st.y * 6.28; float rows = sin(dot(vWorldP.xz, vec2(cos(a), sin(a))) * 7.);
      crop *= 1. + rows * .09 * (1. - smoothstep(.06, .3, px));
      crop *= .8 + .4 * fbm(vWorldP.xz * .3);
      diffuseColor.rgb = mix(vec3(.42,.33,.22), crop, smoothstep(.02, .07, st.x));`
  if (pattern === 'flagstone')
    s += `vec2 st = stones(vWorldP.xz * 3.1); float joint = smoothstep(.02, .14, st.x);
      diffuseColor.rgb *= mix(1., (.75 + .45 * st.y) * mix(.55, 1., joint), near);`
  if (pattern === 'ribbed')
    s += `vec2 q = vec2(vLocal.x * 5.5, vLocal.z * 6.); q.x += .5 * mod(floor(q.y), 2.);
      vec2 f = fract(q);
      float lip = smoothstep(.8, 1., f.y) + .6 * smoothstep(.42, .5, abs(f.x - .5));
      diffuseColor.rgb *= mix(1., (.88 + .24 * h21(floor(q))) * (1. - .3 * min(lip, 1.)), near);
      diffuseColor.rgb *= .85 + .3 * vnoise(vWorldP.xz * 1.3);`
  if (pattern === 'mountain')
    s += `float dist = length(vWorldP.xz);
      float big = fbm(vWorldP.xz * .045 + vWorldP.y * .03), fine = fbm(vWorldP.xz * .21 + vWorldP.y * vec2(.17, -.13));
      // Wind-carved flutes running down the steep ice faces.
      float flute = vnoise(vec2(atan(vWorldP.x, -vWorldP.z) * 62. + big * 2.5, vWorldP.y * .03));
      float farAway = smoothstep(60., 150., dist);
      hgt += (vnoise(vWorldP.xz * .09 + vWorldP.y * .06) * 5. + flute * .8) * farAway;
      float strata = vnoise(vec2(vWorldP.y * .55 + big * 5., big * 3.));
      vec3 rock = mix(vec3(.085,.085,.11), vec3(.25,.21,.2), strata * .6 + fine * .4);
      vec3 moor = mix(vec3(.11,.19,.14), vec3(.27,.3,.17), fine);
      rock = mix(moor, rock, smoothstep(6., 42., vWorldP.y + big * 14.));
      float line = mix(.8, .56, smoothstep(10., 95., vWorldP.y)) + (fine - .5) * .55 + (flute - .5) * .3 * farAway;
      float cover = smoothstep(line - .035, line + .035, wn.y);
      float height = smoothstep(12., 40., vWorldP.y + big * 26. - 12. - uValley * 26.);
      cover *= mix(1., height, farAway);
      rock = mix(rock, mix(vec3(.13,.24,.1), vec3(.3,.4,.16), fine), uValley * smoothstep(62., 24., vWorldP.y + big * 14.));
      diffuseColor.rgb = mix(rock, vec3(.84,.89,.97), cover);`
  if (snow > 0)
    s += `float drift = vnoise(vWorldP.xz * 1.7) * .6 + vnoise(vWorldP.xz * 6.) * .4;
      float cap = smoothstep(.3, .62, wn.y) * smoothstep(${(1 - snow - 0.16).toFixed(3)}, ${(1 - snow + 0.16).toFixed(3)}, drift + .001);
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.84,.89,.97), cap);
      roughnessFactor = mix(roughnessFactor, .9, cap); hgt = mix(hgt, drift * .05, cap * near);`
  // Rain darkens and pools on flat ground; fresh snow settles on anything facing up.
  if (pattern !== 'mountain' && !indoors)
    s += `if (uGround.x + uGround.y > .005) {
      float open = exposed(vWorldP), blot = vnoise(vWorldP.xz * 1.9) * .6 + vnoise(vWorldP.xz * 7.) * .4;
      float damp = uGround.x * mix(.35, 1., open);
      diffuseColor.rgb *= 1. - .34 * damp;
      float pool = uGround.x * open * smoothstep(.75, .95, wn.y) * smoothstep(.62 - .3 * uGround.x, .72, blot + .12);
      roughnessFactor = mix(roughnessFactor, .12, pool);
      float glance = pow(1. - max(dot(normal, normalize(vViewPosition)), 0.), 3.);
      totalEmissiveRadiance += uSheen * pool * (.08 + .6 * glance);
      float lie = open * smoothstep(.35, .7, wn.y) * smoothstep(1. - uGround.y * 1.15, 1.12 - uGround.y * .95, blot + .1);
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.84,.89,.97), lie); roughnessFactor = mix(roughnessFactor, .95, lie);
    }`
  if (pattern !== 'none' || snow > 0) s += `normal = bump(normal, hgt);`
  return s + '}'
}

function make({ pattern = 'none', snow = 0, extra, ...params }: Options): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ roughness: 0.92, metalness: 0, ...params })
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uTime = clock
    sh.uniforms.uGlow = windowGlow
    sh.uniforms.uValley = valley
    sh.uniforms.uAloft = aloft
    sh.uniforms.uGround = ground
    sh.uniforms.uSheen = sheen
    Object.assign(sh.uniforms, shelter)
    sh.vertexShader = 'varying vec3 vWorldP; varying vec3 vLocal; uniform float uTime;\n' + sh.vertexShader
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        ${extra === 'flag' ? `{ vec3 at = instanceMatrix[3].xyz; float hang = .5 - position.y;
          transformed.z += sin(uTime * 5. + at.x * 2.3 + at.z * 1.7 + hang * 2.5) * .55 * hang;
          transformed.x += sin(uTime * 3.1 + at.x * 3.1) * .16 * hang; }` : ''}`)
      .replace('#include <project_vertex>', `#include <project_vertex>
        vec4 wPos = vec4(transformed, 1.);
        #ifdef USE_INSTANCING
          vLocal = position * vec3(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz), length(instanceMatrix[2].xyz));
          wPos = instanceMatrix * wPos;
        #endif
        vWorldP = ${pattern === 'mountain' ? '(modelMatrix * wPos).xyz - vec3(modelMatrix[3].x, 0., modelMatrix[3].z)' : '(modelMatrix * wPos).xyz'};`)
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vLocal; uniform float uGlow, uValley, uAloft; uniform vec2 uGround; uniform vec3 uSheen;\n${NOISE}\n${SHELTER}`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>\n${surface(pattern, snow, extra !== undefined)}`)
      .replace('#include <fog_fragment>', pattern === 'mountain' ? `
        float fogFactor = 1. - exp(-fogDensity * fogDensity * vFogDepth * vFogDepth);
        fogFactor = max(fogFactor, uAloft * (1. - smoothstep(-14., 34., vWorldP.y)));
        gl_FragColor.rgb = mix(gl_FragColor.rgb, fogColor, fogFactor);` : '#include <fog_fragment>')
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        ${extra === 'window' ? 'diffuseColor.rgb = mix(vec3(.05,.075,.11), diffuseColor.rgb, min(uGlow, 1.)); totalEmissiveRadiance += vColor.rgb * uGlow * step(.5, vColor.r);' : extra === 'lamp' ? 'totalEmissiveRadiance += vColor.rgb * uGlow;' : ''}`)
  }
  m.customProgramCacheKey = () => `${pattern}|${snow}|${extra}`
  return m
}

export const materials = {
  masonry: make({ pattern: 'masonry' }),
  plaster: make({ pattern: 'plaster' }),
  roof: make({ pattern: 'ribbed', snow: 0.4, roughness: 0.75 }),
  plain: make({}),
  brick: make({ pattern: 'brick' }),
  tiles: make({ pattern: 'ribbed', roughness: 0.85 }),
  fields: make({ pattern: 'fields' }),
  island: make({ vertexColors: true, flatShading: true }),
  gold: make({ color: '#f0b02e', roughness: 0.35, metalness: 0.35, emissive: '#7a4a00', emissiveIntensity: 0.6 }),
  earth: make({ snow: 0.5 }),
  path: make({ pattern: 'flagstone' }),
  foam: new THREE.MeshLambertMaterial({ transparent: true, opacity: 0.4, depthWrite: false }),
  needles: make({ snow: 0.3, flatShading: true }),
  window: make({ roughness: 0.25, extra: 'window' }),
  lamp: make({ roughness: 0.4, extra: 'lamp' }),
  flag: make({ side: THREE.DoubleSide, extra: 'flag' }),
}
export type MaterialName = keyof typeof materials

export const mountainMaterial = make({ pattern: 'mountain' })

function gable(): THREE.BufferGeometry {
  // Unit triangular prism: ridge along x, base at y = 0, apex at y = 1.
  const shape = new THREE.Shape([new THREE.Vector2(-0.5, 0), new THREE.Vector2(0.5, 0), new THREE.Vector2(0, 1)])
  return new THREE.ExtrudeGeometry(shape, { depth: 1, bevelEnabled: false }).translate(0, 0, -0.5).rotateY(Math.PI / 2)
}

/** Unit block that narrows towards the top, like a Tibetan window surround. */
function trapezoid(): THREE.BufferGeometry {
  const v = (x: number, y: number) => new THREE.Vector2(x, y)
  return new THREE.ExtrudeGeometry(new THREE.Shape([v(-0.5, -0.5), v(0.5, -0.5), v(0.38, 0.5), v(-0.38, 0.5)]), { depth: 1, bevelEnabled: false }).translate(0, 0, -0.5)
}

/** Four-sided pyramid with flat-shaded faces, one unit across at the eaves. */
function hip(): THREE.BufferGeometry {
  const g = new THREE.ConeGeometry(Math.SQRT1_2, 1, 4).rotateY(Math.PI / 4).toNonIndexed()
  g.computeVertexNormals()
  return g
}

/** One cell wide, one storey high, with an arched passage through it along z. */
function archway(): THREE.BufferGeometry {
  const shape = new THREE.Shape([new THREE.Vector2(-1, 0), new THREE.Vector2(1, 0), new THREE.Vector2(1, 1.3), new THREE.Vector2(-1, 1.3)])
  const hole = new THREE.Path()
  hole.moveTo(-0.5, 0).lineTo(-0.5, 0.62).absarc(0, 0.62, 0.5, Math.PI, 0, true).lineTo(0.5, 0).closePath()
  shape.holes.push(hole)
  return new THREE.ExtrudeGeometry(shape, { depth: 2, bevelEnabled: false, curveSegments: 14 }).translate(0, 0, -1)
}

export const geometries = {
  box: new THREE.BoxGeometry(1, 1, 1),
  gable: gable(),
  cylinder: new THREE.CylinderGeometry(0.5, 0.5, 1, 10),
  cone: new THREE.ConeGeometry(0.5, 1, 9),
  trapezoid: trapezoid(),
  hip: hip(),
  archway: archway(),
  /** Eight-sided wall and roof, with flat faces to the front, back and sides. */
  drum: new THREE.CylinderGeometry(0.5, 0.5, 1, 8).rotateY(Math.PI / 8),
  peak: new THREE.ConeGeometry(0.5, 1, 8).rotateY(Math.PI / 8),
  robe: new THREE.CylinderGeometry(0.3, 0.5, 1, 10),
  sphere: new THREE.SphereGeometry(0.5, 12, 8),
  foliage: new THREE.IcosahedronGeometry(0.5, 1),
  disc: new THREE.CircleGeometry(0.5, 20),
  plate: new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2),
  dome: new THREE.SphereGeometry(0.5, 16, 10, 0, Math.PI * 2, 0, Math.PI / 2),
  quad: new THREE.PlaneGeometry(1, 1, 3, 4),
}
export type GeometryName = keyof typeof geometries
