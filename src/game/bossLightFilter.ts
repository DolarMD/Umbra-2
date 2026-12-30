// Filtro GPU ultraligero para integrar al gusano colosal sobre la oscuridad exterior:
// - Dentro del aro de luz: tono hueso ceniza cálido bien legible.
// - En el borde del aro: transición orgánica con leve ondulación (la oscuridad muerde el hueso).
// - Fuera del aro: silueta fantasmal de Leviatán (~24% de brillo) para que el coloso siga viéndose
//   pasar entre el vacío negro sin parecer una pegatina blanca flotando encima.

import { Filter, GlProgram, UniformGroup } from 'pixi.js';

const BOSS_LIGHT_VERTEX = `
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

const BOSS_LIGHT_FRAGMENT = `
precision highp float;

in vec2 vTextureCoord;
in vec2 vScreenPos;
out vec4 finalColor;

uniform sampler2D uTexture;
uniform vec4 uInputClamp;

uniform vec2 uCenter;
uniform float uLightRadius;
uniform float uTime;

void main() {
    vec4 src = texture(uTexture, clamp(vTextureCoord, uInputClamp.xy, uInputClamp.zw));
    if (src.a <= 0.004) {
        finalColor = vec4(0.0);
        return;
    }

    // Des-premultiplicar para conservar limpios los bordes finos de tinta y raíces
    vec3 rgb = src.rgb / max(src.a, 0.0001);

    vec2 rel = vScreenPos - uCenter;
    float d2 = dot(rel, rel);
    float invD = inversesqrt(max(d2, 0.0001));
    float d = d2 * invD;
    vec2 dir = rel * invD;
    // Ondulación orgánica rápida sin atan/sin/cos por píxel
    float p1 = uTime * 1.15;
    float p2 = uTime * 0.85;
    float c3 = 4.0 * dir.x * dir.x * dir.x - 3.0 * dir.x;
    float s3 = 3.0 * dir.y - 4.0 * dir.y * dir.y * dir.y;
    float wobble = (c3 * sin(p1) + s3 * cos(p1)) * 0.032 + (dir.x * cos(p2) - dir.y * sin(p2)) * 0.018;
    float distNorm = d / max(uLightRadius, 1.0) + wobble;

    // 1.0 dentro del aro iluminado -> 0.0 en la oscuridad exterior
    float lit = 1.0 - smoothstep(0.82, 1.24, distNorm);

    // Dentro: hueso ceniza cálido (armoniza con el suelo #7d7973).
    // Fuera: silueta fantasmagórica de Leviatán (~24% de brillo frío ceniza).
    vec3 litTint = vec3(0.86, 0.83, 0.78);
    vec3 darkTint = vec3(0.24, 0.23, 0.26);
    vec3 shade = mix(darkTint, litTint, lit);

    float outAlpha = src.a * mix(0.76, 1.0, lit);
    finalColor = vec4(rgb * shade * outAlpha, outAlpha);
}
`;

export interface BossLightUniforms {
  uCenter: Float32Array;
  uLightRadius: number;
  uTime: number;
}

export class BossLightFilter extends Filter {
  private readonly uniformsGroup: UniformGroup;

  constructor() {
    const uniformsGroup = new UniformGroup({
      uCenter: { value: new Float32Array([180, 320]), type: 'vec2<f32>' },
      uLightRadius: { value: 160, type: 'f32' },
      uTime: { value: 0, type: 'f32' },
    });

    const glProgram = GlProgram.from({
      vertex: BOSS_LIGHT_VERTEX,
      fragment: BOSS_LIGHT_FRAGMENT,
      name: 'umbra-boss-light-filter',
    });

    super({
      glProgram,
      resources: {
        bossLightUniforms: uniformsGroup,
      },
      antialias: 'off',
      padding: 4,
      resolution: 0.75,
    });

    this.uniformsGroup = uniformsGroup;
  }

  update(centerX: number, centerY: number, lightRadiusPx: number, timeSec: number): void {
    const u = this.uniformsGroup.uniforms as unknown as BossLightUniforms;
    u.uCenter[0] = centerX;
    u.uCenter[1] = centerY;
    u.uLightRadius = Math.max(16, lightRadiusPx);
    u.uTime = timeSec;
  }
}
