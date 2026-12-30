// Filtro GPU ultraligero para recortar el borde de tinta sumi-e y el sombreado interior del aro
// principal cuando se solapa con áreas de luz temporales (p. ej., las creadas por los rayos).
// - Usa exactamente la misma ondulación orgánica que `lightMaskGfx` para que la unión se vea limpia.
// - Se activa solo cuando al menos un aro temporal toca el borde del aro principal (0% costo si no).

import { Filter, GlProgram, UniformGroup } from 'pixi.js';

export const RIM_CUTOUT_MAX_RINGS = 12;

const RIM_CUTOUT_VERTEX = `
in vec2 aPosition;
out vec2 vTextureCoord;
out vec2 vScreenPos;

uniform vec4 uInputSize;
uniform vec4 uOutputFrame;
uniform vec4 uOutputTexture;

vec4 filterVertexPosition( void )
{
    vec2 position = aPosition * uOutputFrame.zw + uOutputFrame.xy;
    vScreenPos = position;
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

const RIM_CUTOUT_FRAGMENT = `
precision highp float;

in vec2 vTextureCoord;
in vec2 vScreenPos;
out vec4 finalColor;

uniform sampler2D uTexture;
uniform vec4 uInputClamp;

uniform vec2 uCenter;
uniform float uScale;
uniform float uTime;
uniform float uFeatherIn;
uniform float uFeatherOut;
uniform float uCount;

uniform vec4 uRing0;
uniform vec4 uRing1;
uniform vec4 uRing2;
uniform vec4 uRing3;
uniform vec4 uRing4;
uniform vec4 uRing5;
uniform vec4 uRing6;
uniform vec4 uRing7;
uniform vec4 uRing8;
uniform vec4 uRing9;
uniform vec4 uRing10;
uniform vec4 uRing11;

float ringMask(vec2 localPos, vec4 ring) {
    vec2 rel = localPos - ring.xy;
    float d2 = dot(rel, rel);
    float maxR = ring.z + uFeatherOut + 2.0;
    if (d2 >= maxR * maxR) return 1.0;
    float invD = inversesqrt(max(d2, 0.0001));
    float d = d2 * invD;
    vec2 dir = rel * invD;
    // Ondulación orgánica rápida sin atan/sin/cos por píxel
    float ph = uTime * 1.9 + ring.w * 1.7;
    float s3 = (3.0 * dir.y - 4.0 * dir.y * dir.y * dir.y);
    float c3 = (4.0 * dir.x * dir.x * dir.x - 3.0 * dir.x);
    float wave = sin(ph) * c3 + cos(ph) * s3;
    float wr = ring.z + wave * 0.95;
    return smoothstep(wr - uFeatherIn, wr + uFeatherOut, d);
}

void main() {
    vec4 src = texture(uTexture, clamp(vTextureCoord, uInputClamp.xy, uInputClamp.zw));
    if (src.a <= 0.004) {
        finalColor = vec4(0.0);
        return;
    }

    vec2 localPos = (vScreenPos - uCenter) / max(uScale, 0.0001);
    float cut = 1.0;

    if (uCount > 0.5) cut *= ringMask(localPos, uRing0);
    if (uCount > 1.5 && cut > 0.004) cut *= ringMask(localPos, uRing1);
    if (uCount > 2.5 && cut > 0.004) cut *= ringMask(localPos, uRing2);
    if (uCount > 3.5 && cut > 0.004) cut *= ringMask(localPos, uRing3);
    if (uCount > 4.5 && cut > 0.004) cut *= ringMask(localPos, uRing4);
    if (uCount > 5.5 && cut > 0.004) cut *= ringMask(localPos, uRing5);
    if (uCount > 6.5 && cut > 0.004) cut *= ringMask(localPos, uRing6);
    if (uCount > 7.5 && cut > 0.004) cut *= ringMask(localPos, uRing7);
    if (uCount > 8.5 && cut > 0.004) cut *= ringMask(localPos, uRing8);
    if (uCount > 9.5 && cut > 0.004) cut *= ringMask(localPos, uRing9);
    if (uCount > 10.5 && cut > 0.004) cut *= ringMask(localPos, uRing10);
    if (uCount > 11.5 && cut > 0.004) cut *= ringMask(localPos, uRing11);

    finalColor = src * cut;
}
`;

let sharedRimCutoutProgram: GlProgram | null = null;

function getSharedProgram(): GlProgram {
  if (!sharedRimCutoutProgram) {
    sharedRimCutoutProgram = GlProgram.from({
      vertex: RIM_CUTOUT_VERTEX,
      fragment: RIM_CUTOUT_FRAGMENT,
      name: 'umbra-rim-cutout-filter',
    });
  }
  return sharedRimCutoutProgram;
}

type RingKey =
  | 'uRing0'
  | 'uRing1'
  | 'uRing2'
  | 'uRing3'
  | 'uRing4'
  | 'uRing5'
  | 'uRing6'
  | 'uRing7'
  | 'uRing8'
  | 'uRing9'
  | 'uRing10'
  | 'uRing11';

const RING_KEYS: readonly RingKey[] = [
  'uRing0',
  'uRing1',
  'uRing2',
  'uRing3',
  'uRing4',
  'uRing5',
  'uRing6',
  'uRing7',
  'uRing8',
  'uRing9',
  'uRing10',
  'uRing11',
];

export interface RimCutoutUniforms {
  uCenter: Float32Array;
  uScale: number;
  uTime: number;
  uFeatherIn: number;
  uFeatherOut: number;
  uCount: number;
  uRing0: Float32Array;
  uRing1: Float32Array;
  uRing2: Float32Array;
  uRing3: Float32Array;
  uRing4: Float32Array;
  uRing5: Float32Array;
  uRing6: Float32Array;
  uRing7: Float32Array;
  uRing8: Float32Array;
  uRing9: Float32Array;
  uRing10: Float32Array;
  uRing11: Float32Array;
}

export class RimCutoutFilter extends Filter {
  private readonly uniformsGroup: UniformGroup;
  private readonly ringVecs: Float32Array[];

  constructor(featherIn: number, featherOut: number) {
    const ringVecs = Array.from({ length: RIM_CUTOUT_MAX_RINGS }, () => new Float32Array(4));
    const uniformsGroup = new UniformGroup({
      uCenter: { value: new Float32Array([180, 320]), type: 'vec2<f32>' },
      uScale: { value: 1, type: 'f32' },
      uTime: { value: 0, type: 'f32' },
      uFeatherIn: { value: featherIn, type: 'f32' },
      uFeatherOut: { value: featherOut, type: 'f32' },
      uCount: { value: 0, type: 'f32' },
      uRing0: { value: ringVecs[0], type: 'vec4<f32>' },
      uRing1: { value: ringVecs[1], type: 'vec4<f32>' },
      uRing2: { value: ringVecs[2], type: 'vec4<f32>' },
      uRing3: { value: ringVecs[3], type: 'vec4<f32>' },
      uRing4: { value: ringVecs[4], type: 'vec4<f32>' },
      uRing5: { value: ringVecs[5], type: 'vec4<f32>' },
      uRing6: { value: ringVecs[6], type: 'vec4<f32>' },
      uRing7: { value: ringVecs[7], type: 'vec4<f32>' },
      uRing8: { value: ringVecs[8], type: 'vec4<f32>' },
      uRing9: { value: ringVecs[9], type: 'vec4<f32>' },
      uRing10: { value: ringVecs[10], type: 'vec4<f32>' },
      uRing11: { value: ringVecs[11], type: 'vec4<f32>' },
    });

    super({
      glProgram: getSharedProgram(),
      resources: {
        rimCutoutUniforms: uniformsGroup,
      },
      antialias: 'off',
      padding: 6,
      resolution: 0.75,
    });

    this.uniformsGroup = uniformsGroup;
    this.ringVecs = ringVecs;
  }

  updateFromPacked(
    centerX: number,
    centerY: number,
    scale: number,
    timeSec: number,
    packedRings: Float32Array,
    count: number
  ): void {
    const u = this.uniformsGroup.uniforms as unknown as RimCutoutUniforms;
    u.uCenter[0] = centerX;
    u.uCenter[1] = centerY;
    u.uScale = Math.max(0.001, scale);
    u.uTime = timeSec;
    const clamped = Math.min(RIM_CUTOUT_MAX_RINGS, count);
    u.uCount = clamped;
    for (let i = 0; i < clamped; i++) {
      const dst = this.ringVecs[i];
      const base = i * 4;
      dst[0] = packedRings[base];
      dst[1] = packedRings[base + 1];
      dst[2] = packedRings[base + 2];
      dst[3] = packedRings[base + 3];
      u[RING_KEYS[i]] = dst;
    }
    this.uniformsGroup.update();
  }
}
