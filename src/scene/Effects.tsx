import { Bloom, BrightnessContrast, DepthOfField, EffectComposer, HueSaturation, N8AO, SMAA, ToneMapping, Vignette } from '@react-three/postprocessing'
import { ToneMappingMode } from 'postprocessing'
import { useEffect, useMemo } from 'react'
import { useThree } from '@react-three/fiber'
import { HalfFloatType, type PerspectiveCamera } from 'three'
import { sharedSky } from './Atmosphere'
import { CloudPass } from './CloudPass'
import { InkEffect } from './InkEffect'
import { quality } from './quality'

/** Tone mapping stays on in both modes, so switching effects off doesn't change exposure. */
export function Effects({ on, focus, sky, playing, lite }: { /** Skip the costliest passes, for phones and slow graphics cards. */ lite: boolean; on: boolean; focus: [number, number, number]; sky: boolean; playing: boolean }) {
  const camera = useThree((s) => s.camera) as PerspectiveCamera
  const ink = useMemo(() => new InkEffect(), [])
  const clouds = useMemo(() => new CloudPass(camera, sharedSky.colors, sharedSky.sun, quality.lite ? 0.3 : 0.4), [camera])
  useEffect(() => { clouds.sky = sky }, [clouds, sky])
  if (!on)
    return (
      <EffectComposer key="plain" multisampling={0} frameBufferType={HalfFloatType}>
        <ToneMapping mode={ToneMappingMode.NEUTRAL} />
        <SMAA />
      </EffectComposer>
    )
  return (
    <EffectComposer key={(playing ? 'play' : 'full') + lite} multisampling={0} frameBufferType={HalfFloatType}>
      {lite ? <></> : <N8AO aoRadius={playing ? 0.8 : 1.3} distanceFalloff={0.6} intensity={playing ? 1.5 : 2.6} color="#1a2140" halfRes />}
      <primitive object={ink} dispose={null} />
      <primitive object={clouds} dispose={null} />
      {/* Only softens things close to the lens; the peaks stay sharp. */}
      {playing || lite ? <></> : <DepthOfField target={focus} worldFocusRange={600} bokehScale={1.5} resolutionScale={0.5} />}
      <Bloom mipmapBlur luminanceThreshold={1.35} luminanceSmoothing={0.25} intensity={0.75} radius={0.7} />
      <ToneMapping mode={ToneMappingMode.NEUTRAL} />
      <HueSaturation saturation={-0.08} />
      <BrightnessContrast brightness={0.02} contrast={0.09} />
      <Vignette offset={0.28} darkness={0.36} />
      <SMAA />
    </EffectComposer>
  )
}
