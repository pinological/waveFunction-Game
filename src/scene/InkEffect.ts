import { Effect, EffectAttribute } from 'postprocessing'

/**
 * Fine ink lines where depth breaks. Raw depth changes linearly across any flat
 * surface, so its second difference is zero except at creases and silhouettes.
 */
export class InkEffect extends Effect {
  constructor() {
    super('InkEffect', /* glsl */ `
      float bend(vec2 uv, vec2 o, float d){ return abs(readDepth(uv + o) + readDepth(uv - o) - 2. * d); }
      void mainImage(const in vec4 inputColor, const in vec2 uv, const in float depth, out vec4 outputColor){
        float z = -getViewZ(depth);
        float e = max(bend(uv, vec2(texelSize.x, 0.), depth), bend(uv, vec2(0., texelSize.y), depth)) * z / cameraNear;
        float ink = smoothstep(.004, .02, e) * (1. - smoothstep(50., 110., z));
        outputColor = vec4(mix(inputColor.rgb, inputColor.rgb * vec3(.3, .25, .32), ink * .75), inputColor.a);
      }`, { attributes: EffectAttribute.DEPTH })
  }
}
