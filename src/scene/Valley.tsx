import { materials } from './materials'

/** Fields on the valley floor, in place of the lake. */
export function Valley() {
  return (
    <mesh rotation-x={-Math.PI / 2} receiveShadow material={materials.fields}>
      <circleGeometry args={[150, 96]} />
    </mesh>
  )
}
