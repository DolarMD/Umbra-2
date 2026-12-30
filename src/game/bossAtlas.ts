// Atlas GPU pre-horneado para el coloso blanco perimetral (scaleMode: 'nearest'):
// - headTexture + eyeSlitTexture: cabeza monocroma blanca (#FAF7F4) con ojo hueco real (iris móvil detrás) y 7 cavidades dentadas.
// - bodyRibbonTexture (1024x256, repeat en U): cinta orgánica continua para 1 sola Mesh GPU (sin "salchicha de pelotas"),
//   con raíces bifurcadas blancas en ambos flancos y solo 2 agujeros reales transparentes muy espaciados.

import { CanvasSource, Rectangle, Texture } from 'pixi.js';

const HEAD_ATLAS_W = 256;
const HEAD_ATLAS_H = 320;
export const BOSS_HEAD_BASE_R = 64;

const RIBBON_W = 1024;
const RIBBON_H = 256;
const RIBBON_HALF_H = RIBBON_H * 0.5;
const RIBBON_BODY_HALF = 68;
// Fracción vertical de la mitad sólida del cuerpo dentro de la cinta (el resto aloja las raíces blancas)
export const BOSS_RIBBON_BODY_V_HALF = RIBBON_BODY_HALF / RIBBON_HALF_H;
// Longitud de mundo cubierta por 1 repetición de la cinta (1024 texels aprox. cuadrados respecto a 256 de alto)
export const BOSS_RIBBON_TILE_WORLD_LEN = 1480;

const HEX_WORM_WHITE = '#faf7f4';

function hash2i(x: number, y: number): number {
  let h = (x * 374761393 + y * 668265263) | 0;
  h = ((h ^ (h >>> 13)) * 1274126177) | 0;
  return (h ^ (h >>> 16)) >>> 0;
}

function ribbonEdgeY(_x: number, side: -1 | 1): number {
  return RIBBON_HALF_H + side * RIBBON_BODY_HALF;
}

function drawForkedTendril(
  ctx: CanvasRenderingContext2D,
  x0: number,
  y0: number,
  angle: number,
  length: number,
  baseWidth: number,
  seed: number,
  col: string
): void {
  ctx.strokeStyle = col;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  let cx = x0;
  let cy = y0;
  let curAng = angle;
  const segs = 3;
  const step = length / segs;

  for (let s = 0; s < segs; s++) {
    const h = hash2i(seed, s * 43 + 11);
    const bend = (((h & 0x1f) / 31) - 0.5) * 0.68;
    curAng += bend;
    const nx = Math.round(cx + Math.cos(curAng) * step);
    const ny = Math.round(cy + Math.sin(curAng) * step);
    const w = Math.max(2, Math.round(baseWidth * (1 - s * 0.28)));

    ctx.lineWidth = w;
    ctx.beginPath();
    ctx.moveTo(Math.round(cx), Math.round(cy));
    ctx.lineTo(nx, ny);
    ctx.stroke();

    if (s === 0 || s === 1) {
      const bSide = (h & 32) === 0 ? 1 : -1;
      const bAng = curAng + bSide * (0.58 + (((h >>> 6) & 0xf) / 15) * 0.42);
      const bLen = step * (0.85 + (((h >>> 10) & 0x7) / 7) * 0.52);
      const bx = Math.round(nx + Math.cos(bAng) * bLen);
      const by = Math.round(ny + Math.sin(bAng) * bLen);
      ctx.lineWidth = Math.max(1, Math.round(w * 0.6));
      ctx.beginPath();
      ctx.moveTo(nx, ny);
      ctx.lineTo(bx, by);
      ctx.stroke();
    }

    cx = nx;
    cy = ny;
  }
}

function buildOrganicHolePath(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  angle: number,
  seed: number
): void {
  const cosA = Math.cos(angle);
  const sinA = Math.sin(angle);
  const perpX = -sinA;
  const perpY = cosA;

  ctx.beginPath();
  for (let k = 0; k < 10; k++) {
    const a = (k / 10) * Math.PI * 2;
    const h = hash2i(seed, k * 29 + 7);
    const jitter = 0.82 + ((h & 0xf) / 15) * 0.32;
    const lx = Math.cos(a) * rx * jitter;
    const ly = Math.sin(a) * ry * jitter;
    const px = Math.round(cx + cosA * lx + perpX * ly);
    const py = Math.round(cy + sinA * lx + perpY * ly);
    if (k === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
}

// Recorta un AGUJERO REAL transparente (destination-out) y cruza dientes/costillas blancos por delante
function carveHoleWithRibs(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  angle: number,
  seed: number,
  ribCol: string
): void {
  const cosA = Math.cos(angle);
  const sinA = Math.sin(angle);
  const perpX = -sinA;
  const perpY = cosA;

  ctx.save();
  ctx.globalCompositeOperation = 'destination-out';
  buildOrganicHolePath(ctx, cx, cy, rx, ry, angle, seed);
  ctx.fillStyle = '#000000';
  ctx.fill();
  ctx.restore();

  ctx.strokeStyle = ribCol;
  ctx.lineWidth = Math.max(1, Math.min(2, Math.round(rx * 0.14)));
  ctx.lineCap = 'butt';
  const ribs = Math.max(2, Math.round(rx * 0.42));
  ctx.beginPath();
  for (let r = -ribs; r <= ribs; r++) {
    const u = r / (ribs + 0.7);
    const ox = u * rx * 0.78;
    const span = ry * Math.sqrt(Math.max(0.12, 1 - u * u)) * 0.9;
    if ((r & 1) === 0) {
      ctx.moveTo(
        Math.round(cx + cosA * ox - perpX * span),
        Math.round(cy + sinA * ox - perpY * span)
      );
      ctx.lineTo(
        Math.round(cx + cosA * ox - perpX * (span * 0.2)),
        Math.round(cy + sinA * ox - perpY * (span * 0.2))
      );
    } else {
      ctx.moveTo(
        Math.round(cx + cosA * ox + perpX * span),
        Math.round(cy + sinA * ox + perpY * span)
      );
      ctx.lineTo(
        Math.round(cx + cosA * ox + perpX * (span * 0.2)),
        Math.round(cy + sinA * ox + perpY * (span * 0.2))
      );
    }
  }
  ctx.stroke();
}

// Binariza cada celda para bordes de píxel duro 100% nítidos sin antialiasing
function hardenCellAlpha(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number
): void {
  const img = ctx.getImageData(x, y, w, h);
  const d = img.data;
  for (let i = 0; i < d.length; i += 4) {
    d[i + 3] = d[i + 3] >= 120 ? 255 : 0;
  }
  ctx.putImageData(img, x, y);
}

export class BossAtlas {
  readonly headSource: CanvasSource;
  readonly ribbonSource: CanvasSource;
  readonly headTexture: Texture;
  readonly eyeSlitTexture: Texture;
  readonly bodyRibbonTexture: Texture;

  constructor() {
    // --- A. Atlas de cabeza + iris móvil (256x320) ---
    const headCanvas = document.createElement('canvas');
    headCanvas.width = HEAD_ATLAS_W;
    headCanvas.height = HEAD_ATLAS_H;
    const hCtx = headCanvas.getContext('2d', { alpha: true });
    if (!hCtx) {
      throw new Error('No se pudo crear el atlas de la cabeza del coloso.');
    }
    hCtx.imageSmoothingEnabled = false;

    // Cabeza colosal (0, 0, 256, 256), centro (128, 128), orientada hacia +X
    {
      const cx = 128;
      const cy = 128;
      const segR = BOSS_HEAD_BASE_R;
      const tCount = 11;
      for (let k = 0; k < tCount; k++) {
        const h = hash2i(17, k * 53 + 3);
        const spread = ((k / (tCount - 1)) - 0.5) * Math.PI * 1.38;
        const tAng = spread + (((h & 0xf) / 15) - 0.5) * 0.22;
        const tLen = 28 + ((h >>> 4) & 0x1f);
        drawForkedTendril(
          hCtx,
          cx + Math.cos(tAng) * (segR * 0.84),
          cy + Math.sin(tAng) * (segR * 0.84),
          tAng,
          tLen,
          5.4,
          h,
          HEX_WORM_WHITE
        );
      }

      hCtx.fillStyle = HEX_WORM_WHITE;
      hCtx.beginPath();
      hCtx.arc(cx, cy, segR, 0, Math.PI * 2);
      hCtx.fill();

      // Cuenca central del ojo: AGUJERO REAL TRANSPARENTE (el iris móvil se dibuja detrás)
      const eyeX = cx + 18;
      const eyeY = cy;
      const eRx = 26;
      const eRy = 13;
      hCtx.save();
      hCtx.globalCompositeOperation = 'destination-out';
      hCtx.beginPath();
      hCtx.moveTo(eyeX + eRx, eyeY);
      hCtx.lineTo(eyeX + eRx * 0.44, eyeY + eRy);
      hCtx.lineTo(eyeX - eRx * 0.44, eyeY + eRy);
      hCtx.lineTo(eyeX - eRx, eyeY);
      hCtx.lineTo(eyeX - eRx * 0.44, eyeY - eRy);
      hCtx.lineTo(eyeX + eRx * 0.44, eyeY - eRy);
      hCtx.closePath();
      hCtx.fillStyle = '#000000';
      hCtx.fill();
      hCtx.restore();

      const headHoles: readonly [number, number, number, number][] = [
        [28, -32, 10.5, 5.8],
        [28, 32, 10.5, 5.8],
        [3, -39, 9.5, 5.2],
        [3, 39, 9.5, 5.2],
        [-14, -29, 8.5, 5.0],
        [-14, 29, 8.5, 5.0],
        [49, 0, 7.5, 4.4],
      ];
      for (let c = 0; c < headHoles.length; c++) {
        const [fwd, lat, rx, ry] = headHoles[c];
        carveHoleWithRibs(
          hCtx,
          cx + fwd,
          cy + lat,
          rx,
          ry,
          (c & 1) === 0 ? 0.28 : -0.28,
          900 + c * 37,
          HEX_WORM_WHITE
        );
      }
      hardenCellAlpha(hCtx, 0, 0, 256, 256);
    }

    // Iris móvil monocromo (0, 256, 64, 32): blanco puro + pupila negra
    {
      const ox = 0;
      const oy = 256;
      const cx = ox + 32;
      const cy = oy + 16;
      hCtx.fillStyle = '#ffffff';
      hCtx.beginPath();
      hCtx.arc(cx, cy, 9.5, 0, Math.PI * 2);
      hCtx.fill();
      hCtx.fillStyle = '#040405';
      hCtx.beginPath();
      hCtx.ellipse(cx + 1.5, cy, 4.2, 2.2, 0, 0, Math.PI * 2);
      hCtx.fill();
      hardenCellAlpha(hCtx, ox, oy, 64, 32);
    }

    this.headSource = new CanvasSource({
      resource: headCanvas,
      scaleMode: 'nearest',
    });

    this.headTexture = new Texture({
      source: this.headSource,
      frame: new Rectangle(0, 0, 256, 256),
    });

    this.eyeSlitTexture = new Texture({
      source: this.headSource,
      frame: new Rectangle(0, 256, 64, 32),
    });

    // --- B. Cinta orgánica continua del cuerpo (1024x256, repeating horizontal seamless) ---
    const ribCanvas = document.createElement('canvas');
    ribCanvas.width = RIBBON_W;
    ribCanvas.height = RIBBON_H;
    const rCtx = ribCanvas.getContext('2d', { alpha: true });
    if (!rCtx) {
      throw new Error('No se pudo crear la cinta continua del coloso.');
    }
    rCtx.imageSmoothingEnabled = false;

    // Raíces blancas bifurcadas en ambos bordes (envuelven en X para unión invisible al repetir)
    for (let sideIdx = 0; sideIdx < 2; sideIdx++) {
      const side: -1 | 1 = sideIdx === 0 ? -1 : 1;
      const count = 13;
      for (let k = 0; k < count; k++) {
        const h = hash2i(sideIdx * 701 + 19, k * 89 + 13);
        const jitterX = (((h & 0x1f) / 31) - 0.5) * 40;
        const bx = ((k + 0.5) * (RIBBON_W / count) + jitterX + RIBBON_W) % RIBBON_W;
        const by = ribbonEdgeY(bx, side) - side * 7;
        const baseAng = side === -1 ? -Math.PI * 0.5 : Math.PI * 0.5;
        const ang = baseAng + ((((h >>> 5) & 0x1f) / 31) - 0.5) * 0.72;
        const len = 24 + ((h >>> 10) & 0x17);
        const bw = 4.2 + (((h >>> 15) & 0x7) / 7) * 2.0;

        drawForkedTendril(rCtx, bx, by, ang, len, bw, h, HEX_WORM_WHITE);
        if (bx < 72) {
          drawForkedTendril(rCtx, bx + RIBBON_W, by, ang, len, bw, h, HEX_WORM_WHITE);
        } else if (bx > RIBBON_W - 72) {
          drawForkedTendril(rCtx, bx - RIBBON_W, by, ang, len, bw, h, HEX_WORM_WHITE);
        }
      }
    }

    // Silueta continua de carne blanca hueso (borde ondulado suave, cero rectas ni salchicha de pelotas)
    rCtx.fillStyle = HEX_WORM_WHITE;
    rCtx.beginPath();
    for (let x = 0; x <= RIBBON_W; x += 8) {
      const yTop = ribbonEdgeY(x, -1);
      if (x === 0) rCtx.moveTo(x, yTop);
      else rCtx.lineTo(x, yTop);
    }
    for (let x = RIBBON_W; x >= 0; x -= 8) {
      rCtx.lineTo(x, ribbonEdgeY(x, 1));
    }
    rCtx.closePath();
    rCtx.fill();

    // Solo 2 agujeros reales transparentes muy espaciados a lo largo de toda la cinta (sin rojo)
    carveHoleWithRibs(rCtx, 280, RIBBON_HALF_H - 12, 22, 13, 0.22, 4101, HEX_WORM_WHITE);
    carveHoleWithRibs(rCtx, 780, RIBBON_HALF_H + 14, 24, 14, -0.26, 4209, HEX_WORM_WHITE);

    hardenCellAlpha(rCtx, 0, 0, RIBBON_W, RIBBON_H);

    this.ribbonSource = new CanvasSource({
      resource: ribCanvas,
      scaleMode: 'nearest',
    });
    this.ribbonSource.style.addressModeU = 'repeat';
    this.ribbonSource.style.addressModeV = 'clamp-to-edge';

    this.bodyRibbonTexture = new Texture({
      source: this.ribbonSource,
    });
  }

  destroy(): void {
    this.headTexture.destroy(false);
    this.eyeSlitTexture.destroy(false);
    this.bodyRibbonTexture.destroy(false);
    this.headSource.destroy();
    this.ribbonSource.destroy();
  }
}
