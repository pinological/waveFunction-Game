import { useEffect, useMemo } from 'react'
import * as THREE from 'three'
import { useFrame } from '@react-three/fiber'
import type { Lawn } from './lawn'
import { quality } from './quality'
import { clock, focus, ground } from './materials'

const shared = { uTime: clock, uHero: { value: focus.at }, uGround: ground }
const material = new THREE.MeshStandardMaterial({ roughness: 0.95, side: THREE.DoubleSide })
material.onBeforeCompile = (sh) => {
  Object.assign(sh.uniforms, shared)
  sh.vertexShader = /* glsl */ `attribute vec4 aRoot; attribute vec4 aLook; uniform float uTime; uniform vec3 uHero; uniform vec2 uGround; varying vec3 vBlade; varying float vUp;\n` + sh.vertexShader
    // Lit as if it were the ground, so a field reads as one soft surface.
    .replace('#include <beginnormal_vertex>', 'vec3 objectNormal = vec3(0., 1., 0.);')
    .replace('#include <begin_vertex>', /* glsl */ `
      vec3 root = (modelMatrix * vec4(aRoot.xyz, 1.)).xyz;
      float far = distance(root, cameraPosition), size = smoothstep(58., 34., far), t = position.y;
      float c = cos(aRoot.w), s = sin(aRoot.w);
      // Wider when further off, so distant grass doesn't sparkle.
      vec2 flat2 = vec2(c, s) * position.x * (1. + far * .035);
      float gust = sin(root.x * .55 + uTime * 1.5) * .5 + sin(root.z * .8 - uTime * 1.1 + root.x * .3) * .5;
      float flutter = sin(uTime * 5.5 + aLook.y * 60. + root.x * 3.) * .12;
      vec2 lean = vec2(-s, c) * aLook.y * .7 + vec2(.75, .4) * (gust * .32 + .22 + flutter);
      // Blades part around the player.
      vec3 away = root - uHero; float near = (1. - smoothstep(.12, .62, length(away.xz))) * step(abs(away.y), .5);
      lean += normalize(away.xz + 1e-4) * near * 2.2;
      float h = aLook.x * size * (1. - near * .45) * (1. - .35 * uGround.y);
      vec3 transformed = aRoot.xyz + vec3(flat2.x + lean.x * t * t * h, h * t * (1. - .18 * dot(lean, lean) * t), flat2.y + lean.y * t * t * h);
      vUp = t;
      vec3 low = vec3(.16, .25, .06), high = mix(vec3(.42, .6, .15), vec3(.74, .7, .27), aLook.z);
      vBlade = mix(low, high, t) * (.85 + .3 * aLook.y);
      // A few stems carry flowers.
      if (aLook.w > .5) vBlade = mix(vBlade, aLook.w < 1.5 ? vec3(.95,.9,.85) : aLook.w < 2.5 ? vec3(.9,.25,.3) : vec3(.95,.7,.12), smoothstep(.72, .8, t));
      vBlade = mix(vBlade * (1. - .2 * uGround.x), vec3(.8, .86, .95), uGround.y * smoothstep(.1, .7, t + aLook.y * .3) * .85);`)
  sh.fragmentShader = 'varying vec3 vBlade; varying float vUp;\n' + sh.fragmentShader
    .replace('#include <color_fragment>', 'diffuseColor.rgb = vBlade;')
    .replace('#include <normal_fragment_begin>', 'vec3 normal = normalize(vNormal); vec3 nonPerturbedNormal = normal;')
}

/** Tapered blade: three segments and a tip. */
function blade(): THREE.InstancedBufferGeometry {
  const g = new THREE.InstancedBufferGeometry(), v: number[] = []
  for (const [y, w] of [[0, 1], [0.35, 0.86], [0.72, 0.55]]) v.push(-0.012 * w, y, 0, 0.012 * w, y, 0)
  v.push(0, 1, 0)
  g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3))
  // Without normals three.js falls back to flat shading, which the shader above doesn't expect.
  g.setAttribute('normal', new THREE.Float32BufferAttribute(v.map((_, i) => (i % 3 === 1 ? 1 : 0)), 3))
  g.setIndex([0, 1, 2, 1, 3, 2, 2, 3, 4, 3, 5, 4, 4, 5, 6])
  return g
}

const bladeShape = blade()
const here = new THREE.Vector3()

/** GPU-instanced grass, thinned with distance and skipped where it can't be seen. */
export function Grass({ lawn, at = [0, 0, 0] }: { lawn: Lawn[]; at?: [number, number, number] }) {
  const group = useMemo(() => {
    const all = new THREE.Group()
    for (const t of lawn) {
      const g = new THREE.InstancedBufferGeometry()
      g.index = bladeShape.index
      g.setAttribute('position', bladeShape.attributes.position)
      g.setAttribute('normal', bladeShape.attributes.normal)
      g.setAttribute('aRoot', new THREE.InstancedBufferAttribute(t.root, 4))
      g.setAttribute('aLook', new THREE.InstancedBufferAttribute(t.look, 4))
      g.instanceCount = t.count
      g.boundingSphere = new THREE.Sphere(new THREE.Vector3(t.x, t.y, t.z), t.r)
      const m = new THREE.Mesh(g, material)
      m.receiveShadow = true
      m.matrixAutoUpdate = false
      all.add(m)
    }
    return all
  }, [lawn])
  useEffect(() => () => group.children.forEach((m) => (m as THREE.Mesh).geometry.dispose()), [group])
  useFrame(({ camera }) => {
    lawn.forEach((t, i) => {
      const m = group.children[i] as THREE.Mesh<THREE.InstancedBufferGeometry>
      const d = Math.max(0, camera.position.distanceTo(here.set(t.x + at[0], t.y + at[1], t.z + at[2])) - t.r)
      m.visible = d < 57
      m.geometry.instanceCount = Math.ceil(t.count * quality.grass * Math.min(1, Math.max(0.16, 1.3 - d / 32)))
    })
  })
  return <primitive object={group} position={at} />
}
