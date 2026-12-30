// Atlas de suelo y manchas secas prehorneados para PixiJS v8 (scaleMode: 'nearest').
// - Textura continua 128x128 de suelo hueso con grano sutil bloqueado al mundo (TilingSprite en GPU).
// - Atlas de manchas (5 tipos x 3 variantes orgánicas) para renderizar hasta 160 manchas en 1 batch GPU.

import { CanvasSource, Rectangle, Texture } from 'pixi.js';
import {
  COL_INK,
  COL_INK_RED,
  COL_INK_RED_DARK,
  COL_STAIN_DARK,
  COL_STAIN_DRY,
} from './constants';
import {
  STAIN_BLAST,
  STAIN_DRAG,
  STAIN_PUDDLE,
  STAIN_SMUDGE,
  STAIN_SPLATTER,
} from './entities';

const GRAIN_SIZE = 256;
const STAIN_CELL = 48;
const STAIN_VARIANTS = 3;
const STAIN_KINDS = 5;

const FLOOR_TEX_URL = '/assets/aistudio/795656891_1798475602164240_828759d8.jpg';
const FLOOR_IMG_SIZE = 1024; // Alta nitidez para vetas y aguadas sumi-e a resolución nativa
const FLOOR_TARGET_GAIN = 0.54; // Baja el brillo excesivo para que Umbra y el coloso blanco destaquen
const FLOOR_CONTRAST = 1.55; // Conserva y define las juntas sutiles y aguadas sumi-e al oscurecer
const FLOOR_FALLBACK_HEX = '#7d7973'; // Tono plano equivalente a la media del suelo sumi-e (sin parpadeo)

export const STAIN_REF_RADIUS: readonly number[] = [
  6,  // STAIN_SPLATTER
  5,  // STAIN_DRAG
  8,  // STAIN_PUDDLE
  4,  // STAIN_SMUDGE
  15, // STAIN_BLAST
];

let cachedFloorCanvas: HTMLCanvasElement | null = null;
let floorLoadStarted = false;
let floorLoadFinished = false;
const floorLoadWaiters: Array<(canvas: HTMLCanvasElement) => void> = [];
const floorDoneWaiters: Array<() => void> = [];

function settleFloorDone(): void {
  floorLoadFinished = true;
  const done = floorDoneWaiters.splice(0, floorDoneWaiters.length);
  for (let i = 0; i < done.length; i++) done[i]();
}

function startFloorPreload(onReady?: (canvas: HTMLCanvasElement) => void): void {
  if (cachedFloorCanvas) {
    onReady?.(cachedFloorCanvas);
    return;
  }
  if (onReady) floorLoadWaiters.push(onReady);
  if (floorLoadStarted || typeof Image === 'undefined' || typeof document === 'undefined') return;
  floorLoadStarted = true;

  const floorImg = new Image();
  floorImg.decoding = 'async';
  floorImg.onerror = () => settleFloorDone();
  floorImg.onload = () => {
    if (!floorImg.naturalWidth || !floorImg.naturalHeight) {
      settleFloorDone();
      return;
    }
    try {
      const fCanvas = document.createElement('canvas');
      fCanvas.width = FLOOR_IMG_SIZE;
      fCanvas.height = FLOOR_IMG_SIZE;
      const fCtx = fCanvas.getContext('2d', { alpha: false });
      if (!fCtx) {
        settleFloorDone();
        return;
      }

      fCtx.imageSmoothingEnabled = true;
      fCtx.imageSmoothingQuality = 'high';
      fCtx.drawImage(floorImg, 0, 0, FLOOR_IMG_SIZE, FLOOR_IMG_SIZE);
      const imgData = fCtx.getImageData(0, 0, FLOOR_IMG_SIZE, FLOOR_IMG_SIZE);
      const d = imgData.data;
      const totalPx = FLOOR_IMG_SIZE * FLOOR_IMG_SIZE;

      let lumSum = 0;
      for (let i = 0; i < d.length; i += 4) {
        lumSum += d[i] * 0.299 + d[i + 1] * 0.587 + d[i + 2] * 0.114;
      }
      const mean = lumSum / totalPx;

      for (let i = 0; i < d.length; i += 4) {
        const r = ((d[i] - mean) * FLOOR_CONTRAST + mean) * FLOOR_TARGET_GAIN;
        const g = ((d[i + 1] - mean) * FLOOR_CONTRAST + mean) * FLOOR_TARGET_GAIN * 0.995;
        const b = ((d[i + 2] - mean) * FLOOR_CONTRAST + mean) * FLOOR_TARGET_GAIN * 0.985;
        d[i] = r < 0 ? 0 : r > 255 ? 255 : r | 0;
        d[i + 1] = g < 0 ? 0 : g > 255 ? 255 : g | 0;
        d[i + 2] = b < 0 ? 0 : b > 255 ? 255 : b | 0;
        d[i + 3] = 255;
      }
      fCtx.putImageData(imgData, 0, 0);

      cachedFloorCanvas = fCanvas;
      const waiters = floorLoadWaiters.splice(0, floorLoadWaiters.length);
      for (let i = 0; i < waiters.length; i++) {
        waiters[i](fCanvas);
      }
    } catch {
      // Mantiene el tono plano de respaldo si no se pueden leer píxeles
    } finally {
      settleFloorDone();
    }
  };
  floorImg.src = FLOOR_TEX_URL;
}

export function waitForFloorPreload(): Promise<void> {
  if (cachedFloorCanvas || floorLoadFinished || typeof window === 'undefined') {
    return Promise.resolve();
  }
  startFloorPreload();
  return new Promise((resolve) => {
    floorDoneWaiters.push(resolve);
  });
}

// Precarga temprana mientras el jugador está en el menú principal para evitar cualquier salto al entrar
if (typeof window !== 'undefined') {
  startFloorPreload();
}

function hash2i(x: number, y: number): number {
  let h = (x * 374761393 + y * 668265263) | 0;
  h = ((h ^ (h >>> 13)) * 1274126177) | 0;
  return (h ^ (h >>> 16)) >>> 0;
}

export class FloorAtlas {
  readonly grainSource: CanvasSource;
  readonly grainTexture: Texture;
  private customFloorSource: CanvasSource | null = null;
  private customFloorTexture: Texture | null = null;
  readonly stainSource: CanvasSource;
  readonly stainTextures: Texture[]; // index = kind * STAIN_VARIANTS + variant
  private destroyed = false;

  get hasCustomFloor(): boolean {
    return this.customFloorTexture !== null;
  }

  getActiveFloorTexture(): Texture {
    return this.customFloorTexture ?? this.grainTexture;
  }

  constructor(onCustomFloorReady?: (texture: Texture) => void) {
    // 1. Respaldo plano del mismo tono hueso-ceniza (sin lajas falsas que salten al cargar la imagen real)
    const gCanvas = document.createElement('canvas');
    gCanvas.width = GRAIN_SIZE;
    gCanvas.height = GRAIN_SIZE;
    const gCtx = gCanvas.getContext('2d', { alpha: false });
    if (!gCtx) {
      throw new Error('No se pudo crear la textura de respaldo del suelo.');
    }
    gCtx.fillStyle = FLOOR_FALLBACK_HEX;
    gCtx.fillRect(0, 0, GRAIN_SIZE, GRAIN_SIZE);
    this.grainSource = new CanvasSource({
      resource: gCanvas,
      scaleMode: 'nearest',
    });
    this.grainTexture = new Texture({ source: this.grainSource });

    const attachCustomFloor = (fCanvas: HTMLCanvasElement, notify: boolean) => {
      if (this.destroyed || this.customFloorTexture) return;
      const source = new CanvasSource({
        resource: fCanvas,
        scaleMode: 'linear',
        autoGenerateMipmaps: true,
      });
      const tex = new Texture({ source });
      this.customFloorSource = source;
      this.customFloorTexture = tex;
      if (notify) {
        onCustomFloorReady?.(tex);
      }
    };

    if (cachedFloorCanvas) {
      // Ya precargada durante el menú → disponible síncronamente desde el primer frame
      attachCustomFloor(cachedFloorCanvas, false);
    } else {
      startFloorPreload((fCanvas) => attachCustomFloor(fCanvas, true));
    }

    // 2. Atlas de manchas secas (5 tipos x 3 variantes)
    const sW = STAIN_CELL * STAIN_VARIANTS;
    const sH = STAIN_CELL * STAIN_KINDS;
    const sCanvas = document.createElement('canvas');
    sCanvas.width = sW;
    sCanvas.height = sH;
    const sCtx = sCanvas.getContext('2d', { alpha: true });
    if (!sCtx) {
      throw new Error('No se pudo crear el atlas de manchas.');
    }
    const sImg = sCtx.createImageData(sW, sH);
    const sPx = new Uint32Array(sImg.data.buffer);

    const setCellPx = (
      x: number,
      y: number,
      col: number,
      minX: number,
      minY: number,
      maxX: number,
      maxY: number,
      forceInk = false
    ) => {
      if (x < minX || x > maxX || y < minY || y > maxY) return;
      const idx = y * sW + x;
      const curr = sPx[idx];
      if (curr === 0 || forceInk || (curr === COL_STAIN_DRY && col === COL_STAIN_DARK)) {
        sPx[idx] = col;
      }
    };

    for (let kind = 0; kind < STAIN_KINDS; kind++) {
      for (let v = 0; v < STAIN_VARIANTS; v++) {
        const minX = v * STAIN_CELL;
        const maxX = minX + STAIN_CELL - 1;
        const minY = kind * STAIN_CELL;
        const maxY = minY + STAIN_CELL - 1;
        const cx = minX + STAIN_CELL * 0.5;
        const cy = minY + STAIN_CELL * 0.5;
        const seed = (kind + 1) * 9173 + (v + 1) * 3511;
        const r = STAIN_REF_RADIUS[kind];

        if (kind === STAIN_SPLATTER) {
          // Salpicadura direccional apuntando hacia +X
          const count = 6 + (hash2i(seed, 11) % 4);
          for (let k = 0; k < count; k++) {
            const h1 = hash2i(seed, k * 31 + 3);
            const h2 = hash2i(seed, k * 17 + 9);
            const spread = ((h1 & 0xff) / 255 - 0.5) * 1.4;
            const dist = ((h2 & 0xff) / 255) * (r + 3.2);
            const px = Math.round(cx + Math.cos(spread) * dist);
            const py = Math.round(cy + Math.sin(spread) * dist);
            const col = (h1 & 3) === 0 ? COL_STAIN_DARK : COL_STAIN_DRY;
            setCellPx(px, py, col, minX, minY, maxX, maxY);
            if ((h2 & 3) === 0) {
              setCellPx(px + 1, py, COL_STAIN_DRY, minX, minY, maxX, maxY);
            }
          }
        } else if (kind === STAIN_DRAG) {
          // Rastro roto y punteado alineado en +X
          const halfLen = r + (hash2i(seed, 7) % 3) * 0.6;
          const steps = Math.max(3, Math.round(halfLen * 1.6));
          for (let k = -steps; k <= steps; k++) {
            const h = hash2i(seed, k * 19 + 5);
            if ((h & 3) === 0) continue;
            const offY = ((h & 7) / 7 - 0.5) * (r * 0.85);
            const px = Math.round(cx + k * 0.85);
            const py = Math.round(cy + offY);
            setCellPx(px, py, (h & 7) === 1 ? COL_STAIN_DARK : COL_STAIN_DRY, minX, minY, maxX, maxY);
          }
        } else if (kind === STAIN_PUDDLE) {
          // Charco orgánico asimétrico + gotas satélite + fragmentos de púa
          const maxR = Math.ceil(r + 2);
          const f1 = 2 + (hash2i(seed, 1) % 3);
          const f2 = 4 + (hash2i(seed, 2) % 3);
          const p1 = (hash2i(seed, 3) & 0xff) * 0.024;
          const p2 = (hash2i(seed, 4) & 0xff) * 0.024;
          for (let oy = -maxR; oy <= maxR; oy++) {
            for (let ox = -maxR; ox <= maxR; ox++) {
              const dist = Math.sqrt(ox * ox + oy * oy);
              if (dist > r + 1.2) continue;
              const ang = Math.atan2(oy, ox);
              const lobe = 1 + Math.sin(ang * f1 + p1) * 0.28 + Math.cos(ang * f2 + p2) * 0.18;
              const edgeR = r * 0.62 * lobe;
              if (dist <= edgeR) {
                const h = hash2i(seed + ox * 7, oy * 13);
                if (dist > edgeR - 1.1 && (h & 3) === 0) continue;
                const col = dist < edgeR * 0.52 && (h & 3) !== 0 ? COL_STAIN_DARK : COL_STAIN_DRY;
                setCellPx(Math.round(cx + ox), Math.round(cy + oy), col, minX, minY, maxX, maxY);
              }
            }
          }
          const drops = 6 + (hash2i(seed, 21) % 5);
          for (let k = 0; k < drops; k++) {
            const h1 = hash2i(seed, k * 41 + 11);
            const h2 = hash2i(seed, k * 23 + 13);
            const ang = ((h1 & 0xff) / 255) * Math.PI * 2;
            const dist = r * 0.65 + ((h2 & 0xff) / 255) * (r * 0.85);
            const px = Math.round(cx + Math.cos(ang) * dist);
            const py = Math.round(cy + Math.sin(ang) * dist);
            setCellPx(px, py, (h1 & 1) === 0 ? COL_STAIN_DARK : COL_STAIN_DRY, minX, minY, maxX, maxY);
            if ((h2 & 3) === 0) {
              setCellPx(px + 1, py, COL_STAIN_DRY, minX, minY, maxX, maxY);
              setCellPx(px, py + 1, COL_STAIN_DRY, minX, minY, maxX, maxY);
            }
          }
          for (let s = 0; s < 2; s++) {
            const hs = hash2i(seed, s * 59 + 91);
            const sa = ((hs & 0xff) / 255) * Math.PI * 2;
            const sd = r * 0.58 + ((hs >>> 8) & 5);
            const bx = Math.round(cx + Math.cos(sa) * sd);
            const by = Math.round(cy + Math.sin(sa) * sd);
            setCellPx(bx, by, COL_STAIN_DARK, minX, minY, maxX, maxY, true);
            setCellPx(bx + Math.round(Math.cos(sa + 0.6)), by + Math.round(Math.sin(sa + 0.6)), COL_STAIN_DARK, minX, minY, maxX, maxY, true);
          }
        } else if (kind === STAIN_SMUDGE) {
          // Mancha pequeña al tragar presa
          const count = 4 + (hash2i(seed, 5) % 4);
          for (let k = 0; k < count; k++) {
            const h = hash2i(seed, k * 29 + 2);
            const ox = Math.round((((h & 0xf) / 15) - 0.5) * r * 1.6);
            const oy = Math.round(((((h >>> 4) & 0xf) / 15) - 0.5) * r * 1.6);
            setCellPx(Math.round(cx + ox), Math.round(cy + oy), COL_STAIN_DRY, minX, minY, maxX, maxY);
          }
        } else if (kind === STAIN_BLAST) {
          // Explosión radial del núcleo rojo inestable
          const coreR = r * 0.44;
          const maxR = Math.ceil(coreR + 2);
          const f1 = 3 + (hash2i(seed, 1) % 3);
          const p1 = (hash2i(seed, 2) & 0xff) * 0.025;
          for (let oy = -maxR; oy <= maxR; oy++) {
            for (let ox = -maxR; ox <= maxR; ox++) {
              const dist = Math.sqrt(ox * ox + oy * oy);
              if (dist > coreR + 2.2) continue;
              const ang = Math.atan2(oy, ox);
              const lobe = 1 + Math.sin(ang * f1 + p1) * 0.28 + Math.cos(ang * (f1 + 2) - p1) * 0.16;
              const edgeR = coreR * lobe;
              if (dist <= edgeR) {
                const h = hash2i(seed + ox * 11, oy * 17);
                if (dist > edgeR - 1.2 && (h & 3) === 0) continue;
                let col = COL_STAIN_DARK;
                if (dist < edgeR * 0.34 && (h & 3) === 0) {
                  col = COL_INK_RED;
                } else if (dist < edgeR * 0.56 && (h & 3) === 1) {
                  col = COL_INK_RED_DARK;
                } else if (dist > edgeR - 1.8 && (h & 1) === 0) {
                  col = COL_INK;
                } else if ((h & 3) === 2) {
                  col = COL_STAIN_DRY;
                }
                setCellPx(Math.round(cx + ox), Math.round(cy + oy), col, minX, minY, maxX, maxY, true);
              }
            }
          }
          const rays = 14 + (hash2i(seed, 33) % 5);
          for (let k = 0; k < rays; k++) {
            const hk = hash2i(seed, k * 47 + 7);
            const ang = (k / rays) * Math.PI * 2 + (((hk & 0x1f) / 31) - 0.5) * 0.26;
            const dxR = Math.cos(ang);
            const dyR = Math.sin(ang);
            const perpX = -dyR;
            const perpY = dxR;
            const len = r * (0.58 + (((hk >>> 6) & 0x1f) / 31) * 0.72);
            const startR = coreR * 0.65;
            const steps = Math.max(4, Math.ceil(len - startR));
            for (let s = 0; s <= steps; s++) {
              const hs = hash2i(seed + k * 13, s * 29);
              if (s > steps * 0.45 && (hs & 3) === 0) continue;
              const d = startR + (s / steps) * (len - startR);
              const jitter = (((hs & 7) / 7) - 0.5) * (s < steps * 0.5 ? 1.0 : 1.6);
              const px = Math.round(cx + dxR * d + perpX * jitter);
              const py = Math.round(cy + dyR * d + perpY * jitter);
              const col = s < steps * 0.3 ? COL_INK : (hs & 3) === 0 ? COL_INK_RED_DARK : COL_STAIN_DARK;
              setCellPx(px, py, col, minX, minY, maxX, maxY, true);
            }
          }
          const drops = 12 + (hash2i(seed, 59) % 6);
          for (let k = 0; k < drops; k++) {
            const h1 = hash2i(seed, k * 61 + 19);
            const h2 = hash2i(seed, k * 23 + 31);
            const ang = ((h1 & 0xff) / 255) * Math.PI * 2;
            const dist = r * (0.85 + ((h2 & 0xff) / 255) * 0.62);
            const px = Math.round(cx + Math.cos(ang) * dist);
            const py = Math.round(cy + Math.sin(ang) * dist);
            const col = (h1 & 7) === 0 ? COL_INK_RED_DARK : (h1 & 1) === 0 ? COL_INK : COL_STAIN_DARK;
            setCellPx(px, py, col, minX, minY, maxX, maxY, true);
          }
        }
      }
    }

    sCtx.putImageData(sImg, 0, 0);
    this.stainSource = new CanvasSource({
      resource: sCanvas,
      scaleMode: 'nearest',
    });

    this.stainTextures = new Array<Texture>(STAIN_KINDS * STAIN_VARIANTS);
    for (let kind = 0; kind < STAIN_KINDS; kind++) {
      for (let v = 0; v < STAIN_VARIANTS; v++) {
        this.stainTextures[kind * STAIN_VARIANTS + v] = new Texture({
          source: this.stainSource,
          frame: new Rectangle(v * STAIN_CELL, kind * STAIN_CELL, STAIN_CELL, STAIN_CELL),
        });
      }
    }
  }

  getStainTexture(kind: number, seed: number): Texture {
    const k = kind >= 0 && kind < STAIN_KINDS ? kind : STAIN_SPLATTER;
    const v = Math.abs(seed | 0) % STAIN_VARIANTS;
    return this.stainTextures[k * STAIN_VARIANTS + v];
  }

  destroy(): void {
    this.destroyed = true;
    this.customFloorTexture?.destroy(false);
    this.customFloorTexture = null;
    this.customFloorSource?.destroy();
    this.customFloorSource = null;
    this.grainTexture.destroy(false);
    this.grainSource.destroy();
    for (let i = 0; i < this.stainTextures.length; i++) {
      this.stainTextures[i].destroy(false);
    }
    this.stainSource.destroy();
  }
}
