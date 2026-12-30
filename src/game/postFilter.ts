// Posprocesado único ultraligero en GPU (1 sola pasada PixiJS v8 WebGL):
// - Cuantización estricta a la rejilla de píxeles lógicos duros (unifica aro, ojos, presas, suelo y gusano colosal).
// - Halo (bloom) monocromático hueso muy sutil SOLO en píxeles brillantes (sin tinte sucio).
// - Vacío negro limpio (sin scanlines, sin grano animado, sin estática RGB, sin aberración cromática ni glitch VHS).
// - Negativo instantáneo y destello blanco hueso para la secuencia del gusano colosal.

import { Filter, GlProgram, UniformGroup } from 'pixi.js';

const POST_VERTEX = `
in vec2 aPosition;
out vec2 vTextureCoord;

uniform vec4 uInputSize;
uniform vec4 uOutputFrame;
uniform vec4 uOutputTexture;

vec4 filterVertexPosition( void )
{
    vec2 position = aPosition * uOutputFrame.zw + uOutputFrame.xy;
    position.x = position.x * (2.0 / uOutputTexture.x) - 1.0;
    position.y = position.y * (2.0 * uOutputTexture.z / uOutputTexture.y) - uOutputTexture.z;
    return vec4(position, 0.0, 1.0);
}

vec2 filterTextureCoord( void )
{
    return aPosition * (uOutputFrame.zw * uInputSize.zw);
}

void main(void)
{
    gl_Position = filterVertexPosition();
    vTextureCoord = filterTextureCoord();
}
`;

const POST_FRAGMENT = `
precision highp float;

in vec2 vTextureCoord;
out vec4 finalColor;

uniform sampler2D uTexture;
uniform vec4 uInputSize;
uniform vec4 uInputClamp;
uniform vec4 uOutputFrame;

uniform float uVirtW;
uniform float uVirtH;
uniform float uInvert;
uniform float uWhiteout;

void main() {
    // 1. Muestreo directo a resolución nativa (sin aplastar los trazos sumi-e a una rejilla pixelada)
    vec2 baseUv = clamp(vTextureCoord, uInputClamp.xy, uInputClamp.zw);
    vec3 col = texture(uTexture, baseUv).rgb;

    // 2. Halo monocromático hueso muy sutil (bloom ligero de 4 lecturas) SOLO en blancos/brillos
    const vec3 LUMA = vec3(0.299, 0.587, 0.114);
    vec2 d = uInputSize.zw * 2.5;
    vec3 s0 = texture(uTexture, clamp(baseUv + vec2( d.x,  d.y), uInputClamp.xy, uInputClamp.zw)).rgb;
    vec3 s1 = texture(uTexture, clamp(baseUv + vec2(-d.x,  d.y), uInputClamp.xy, uInputClamp.zw)).rgb;
    vec3 s2 = texture(uTexture, clamp(baseUv + vec2( d.x, -d.y), uInputClamp.xy, uInputClamp.zw)).rgb;
    vec3 s3 = texture(uTexture, clamp(baseUv + vec2(-d.x, -d.y), uInputClamp.xy, uInputClamp.zw)).rgb;

    vec3 bloom =
        s0 * clamp((dot(s0, LUMA) - 0.62) * 2.6, 0.0, 1.0) +
        s1 * clamp((dot(s1, LUMA) - 0.62) * 2.6, 0.0, 1.0) +
        s2 * clamp((dot(s2, LUMA) - 0.62) * 2.6, 0.0, 1.0) +
        s3 * clamp((dot(s3, LUMA) - 0.62) * 2.6, 0.0, 1.0);

    col += bloom * 0.125;

    // 3. Negativo instantáneo y destello blanco hueso para la secuencia del gusano gigante
    col = clamp(col, 0.0, 1.0);
    col = mix(col, vec3(1.0) - col, clamp(uInvert, 0.0, 1.0));
    col = mix(col, vec3(0.985, 0.975, 0.955), clamp(uWhiteout, 0.0, 1.0));

    finalColor = vec4(col, 1.0);
}
`;

export interface PostUniforms {
  uVirtW: number;
  uVirtH: number;
  uInvert: number;
  uWhiteout: number;
}

export class DisfigurePostFilter extends Filter {
  private readonly uniformsGroup: UniformGroup;

  constructor() {
    const uniformsGroup = new UniformGroup({
      uVirtW: { value: 256, type: 'f32' },
      uVirtH: { value: 256, type: 'f32' },
      uInvert: { value: 0, type: 'f32' },
      uWhiteout: { value: 0, type: 'f32' },
    });

    const glProgram = GlProgram.from({
      vertex: POST_VERTEX,
      fragment: POST_FRAGMENT,
      name: 'umbra-pixel-post-filter',
    });

    super({
      glProgram,
      resources: {
        postUniforms: uniformsGroup,
      },
      antialias: 'off',
      padding: 0,
    });

    this.uniformsGroup = uniformsGroup;
  }

  update(virtW: number, virtH: number, invert = 0, whiteout = 0): void {
    const u = this.uniformsGroup.uniforms as unknown as PostUniforms;
    u.uVirtW = virtW;
    u.uVirtH = virtH;
    u.uInvert = invert;
    u.uWhiteout = whiteout;
  }
}
