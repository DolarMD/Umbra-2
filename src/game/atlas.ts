// Atlas de texturas pixel-art en memoria para PixiJS v8 (scaleMode: 'nearest').
// Hornea una sola vez al arrancar todos los enemigos (7 arquetipos + segmentos de gusano),
// sus 3 cuadros de ebullición a mano, 3 estados (normal, comestible, destello de daño)
// y los cuadros de proyectiles, para que cientos de entidades se dibujen en GPU en 1 batch.

import { CanvasSource, Rectangle, Texture } from 'pixi.js';
import {
  COL_BONE,
  COL_BONE_GRAIN,
  COL_BONE_RESIDUE,
  COL_INK,
  COL_INK_RED,
  COL_INK_RED_DARK,
  COL_WORM_WHITE,
} from './constants';
import {
  ENEMY_SCRIB_CARRIER,
  ENEMY_SCRIB_CHARGER,
  ENEMY_SCRIB_CORE,
  ENEMY_SCRIB_MOTHER,
  ENEMY_SCRIB_PACK,
  ENEMY_SCRIB_SLASH,
  ENEMY_SCRIB_SPIKE,
  ENEMY_SCRIB_SPIRAL,
  ENEMY_SCRIB_TANGLE,
  ENEMY_SCRIB_WEB,
  ENEMY_SCRIB_WORM,
} from './entities';

export const ATLAS_CELL = 48;
export const ATLAS_COLS = 11; // 0..10 arquetipos (un solo sprite por enemigo)
export const ATLAS_BOIL_FRAMES = 6;
export const ATLAS_STATES = 3; // 0=normal, 1=comestible, 2=destello de daño
const COL_BONE_STROKE = 0xffc6d2d8; // #D8D2C6 en ABGR: trazos hueso nítidos dentro del núcleo negro

export const PROJ_FRAMES = 6;
export const DEATH_CELL = 48;
export const DEATH_FRAMES = 4;
export const DEATH_VARIANTS = 3; // 0=estándar/tinta, 1=astillas/púas, 2=élite núcleo rojo

const ENEMY_AREA_H = ATLAS_CELL * ATLAS_BOIL_FRAMES * ATLAS_STATES; // 864
const PROJ_CELL_W = 24;
const PROJ_CELL_H = 16;
const PROJ_AREA_H = PROJ_CELL_H * 4; // 64 (0=tinta, 1=tinta pesada, 2=blanco, 3=blanco pesado)
const DEATH_AREA_Y = ENEMY_AREA_H + PROJ_AREA_H; // 928
const ATLAS_W = ATLAS_CELL * ATLAS_COLS; // 432
const ATLAS_H = DEATH_AREA_Y + DEATH_CELL * DEATH_VARIANTS; // 1072

function hash2i(x: number, y: number): number {
  let h = (x * 374761393 + y * 668265263) | 0;
  h = ((h ^ (h >>> 13)) * 1274126177) | 0;
  return (h ^ (h >>> 16)) >>> 0;
}

class PixelStamp {
  readonly w: number;
  readonly h: number;
  readonly pixels: Uint32Array;

  constructor(w: number, h: number, pixels: Uint32Array) {
    this.w = w;
    this.h = h;
    this.pixels = pixels;
  }

  setPx(x: number, y: number, col: number, minX: number, minY: number, maxX: number, maxY: number): void {
    if (x < minX || x > maxX || y < minY || y > maxY) return;
    this.pixels[y * this.w + x] = col;
  }

  drawDisk(
    cx: number,
    cy: number,
    radius: number,
    col: number,
    minX: number,
    minY: number,
    maxX: number,
    maxY: number
  ): void {
    const rSq = radius * radius;
    const x0 = Math.max(minX, Math.floor(cx - radius));
    const x1 = Math.min(maxX, Math.ceil(cx + radius));
    const y0 = Math.max(minY, Math.floor(cy - radius));
    const y1 = Math.min(maxY, Math.ceil(cy + radius));
    for (let py = y0; py <= y1; py++) {
      const dy = py - cy;
      const dySq = dy * dy;
      const row = py * this.w;
      for (let px = x0; px <= x1; px++) {
        const dx = px - cx;
        if (dx * dx + dySq <= rSq) {
          this.pixels[row + px] = col;
        }
      }
    }
  }

  drawEllipse(
    cx: number,
    cy: number,
    rx: number,
    ry: number,
    col: number,
    minX: number,
    minY: number,
    maxX: number,
    maxY: number
  ): void {
    const invRx = 1 / Math.max(0.5, rx);
    const invRy = 1 / Math.max(0.5, ry);
    const x0 = Math.max(minX, Math.floor(cx - rx));
    const x1 = Math.min(maxX, Math.ceil(cx + rx));
    const y0 = Math.max(minY, Math.floor(cy - ry));
    const y1 = Math.min(maxY, Math.ceil(cy + ry));
    for (let py = y0; py <= y1; py++) {
      const ny = (py - cy) * invRy;
      const nySq = ny * ny;
      const row = py * this.w;
      for (let px = x0; px <= x1; px++) {
        const nx = (px - cx) * invRx;
        if (nx * nx + nySq <= 1) {
          this.pixels[row + px] = col;
        }
      }
    }
  }

  drawTaperedLine(
    x0: number,
    y0: number,
    x1: number,
    y1: number,
    r0: number,
    r1: number,
    col: number,
    minX: number,
    minY: number,
    maxX: number,
    maxY: number
  ): void {
    const dx = x1 - x0;
    const dy = y1 - y0;
    const dist = Math.sqrt(dx * dx + dy * dy);
    const steps = Math.max(1, Math.ceil(dist * 1.4));
    for (let s = 0; s <= steps; s++) {
      const u = s / steps;
      const px = x0 + dx * u;
      const py = y0 + dy * u;
      const r = r0 + (r1 - r0) * u;
      if (r <= 0.68) {
        this.setPx(Math.round(px), Math.round(py), col, minX, minY, maxX, maxY);
      } else {
        this.drawDisk(px, py, r, col, minX, minY, maxX, maxY);
      }
    }
  }

  drawScribLine(
    x0: number,
    y0: number,
    x1: number,
    y1: number,
    col: number,
    skipSeed: number,
    thick: boolean,
    minX: number,
    minY: number,
    maxX: number,
    maxY: number
  ): void {
    const ix0 = Math.round(x0);
    const iy0 = Math.round(y0);
    const ix1 = Math.round(x1);
    const iy1 = Math.round(y1);
    const dx = ix1 - ix0;
    const dy = iy1 - iy0;
    const adx = dx < 0 ? -dx : dx;
    const ady = dy < 0 ? -dy : dy;
    const steps = adx > ady ? adx : ady;

    if (steps === 0) {
      this.setPx(ix0, iy0, col, minX, minY, maxX, maxY);
      return;
    }

    const inv = 1 / steps;
    for (let s = 0; s <= steps; s++) {
      if (skipSeed !== 0 && (hash2i(skipSeed, s * 13 + 7) & 7) === 0) continue;
      const u = s * inv;
      const px = Math.round(ix0 + dx * u);
      const py = Math.round(iy0 + dy * u);
      this.setPx(px, py, col, minX, minY, maxX, maxY);
      if (thick) {
        const tx = px + (adx >= ady ? 0 : 1);
        const ty = py + (adx >= ady ? 1 : 0);
        this.setPx(tx, ty, col, minX, minY, maxX, maxY);
      }
    }
  }

  stampCornerMarks(
    cx: number,
    cy: number,
    off: number,
    col: number,
    minX: number,
    minY: number,
    maxX: number,
    maxY: number
  ): void {
    const ix = Math.round(cx);
    const iy = Math.round(cy);
    this.setPx(ix - off, iy - off, col, minX, minY, maxX, maxY);
    this.setPx(ix + off, iy - off, col, minX, minY, maxX, maxY);
    this.setPx(ix - off, iy + off, col, minX, minY, maxX, maxY);
    this.setPx(ix + off, iy + off, col, minX, minY, maxX, maxY);
  }
}

export class GameAtlas {
  readonly source: CanvasSource;
  readonly enemyTextures: Texture[];
  readonly projTextures: Texture[]; // 0..5 normal, 6..11 pesada, 12..17 blanco, 18..23 blanco pesado
  readonly deathTextures: Texture[]; // variant * DEATH_FRAMES + frame
  private readonly canvas: HTMLCanvasElement;

  constructor() {
    this.canvas = document.createElement('canvas');
    this.canvas.width = ATLAS_W;
    this.canvas.height = ATLAS_H;
    const ctx = this.canvas.getContext('2d', { alpha: true });
    if (!ctx) {
      throw new Error('No se pudo crear el atlas de texturas.');
    }

    const imageData = ctx.createImageData(ATLAS_W, ATLAS_H);
    const pixels = new Uint32Array(imageData.data.buffer);
    const stamp = new PixelStamp(ATLAS_W, ATLAS_H, pixels);

    // 1. Hornear enemigos (7 arquetipos + 2 segmentos de gusano) x 6 frames fluidos x 3 estados
    for (let state = 0; state < ATLAS_STATES; state++) {
      for (let boil = 0; boil < ATLAS_BOIL_FRAMES; boil++) {
        const row = state * ATLAS_BOIL_FRAMES + boil;
        const minY = row * ATLAS_CELL;
        const maxY = minY + ATLAS_CELL - 1;
        for (let col = 0; col < ATLAS_COLS; col++) {
          const minX = col * ATLAS_CELL;
          const maxX = minX + ATLAS_CELL - 1;
          const cx = minX + ATLAS_CELL * 0.5;
          const cy = minY + ATLAS_CELL * 0.5;
          this.bakeEnemyCell(stamp, col, boil, state, cx, cy, minX, minY, maxX, maxY);
        }
      }
    }

    // 2. Hornear proyectiles orgánicos (tinta y blanco trascendido, normal y pesado) x 6 frames fluidos
    for (let variant = 0; variant < 4; variant++) {
      const heavy = (variant & 1) === 1;
      const isWhite = variant >= 2;
      for (let f = 0; f < PROJ_FRAMES; f++) {
        const minX = f * PROJ_CELL_W;
        const maxX = minX + PROJ_CELL_W - 1;
        const minY = ENEMY_AREA_H + variant * PROJ_CELL_H;
        const maxY = minY + PROJ_CELL_H - 1;
        const cx = minX + PROJ_CELL_W * 0.58;
        const cy = minY + PROJ_CELL_H * 0.5;
        this.bakeProjectileCell(stamp, heavy, f, cx, cy, minX, minY, maxX, maxY, isWhite);
      }
    }

    // 3. Hornear flipbook de muerte (3 variantes x 4 cuadros)
    for (let variant = 0; variant < DEATH_VARIANTS; variant++) {
      for (let f = 0; f < DEATH_FRAMES; f++) {
        const minX = f * DEATH_CELL;
        const maxX = minX + DEATH_CELL - 1;
        const minY = DEATH_AREA_Y + variant * DEATH_CELL;
        const maxY = minY + DEATH_CELL - 1;
        const cx = minX + DEATH_CELL * 0.5;
        const cy = minY + DEATH_CELL * 0.5;
        this.bakeDeathCell(stamp, variant, f, cx, cy, minX, minY, maxX, maxY);
      }
    }

    ctx.putImageData(imageData, 0, 0);

    this.source = new CanvasSource({
      resource: this.canvas,
      scaleMode: 'nearest',
    });

    this.enemyTextures = new Array<Texture>(ATLAS_COLS * ATLAS_BOIL_FRAMES * ATLAS_STATES);
    for (let state = 0; state < ATLAS_STATES; state++) {
      for (let boil = 0; boil < ATLAS_BOIL_FRAMES; boil++) {
        const row = state * ATLAS_BOIL_FRAMES + boil;
        for (let col = 0; col < ATLAS_COLS; col++) {
          const idx = (state * ATLAS_BOIL_FRAMES + boil) * ATLAS_COLS + col;
          this.enemyTextures[idx] = new Texture({
            source: this.source,
            frame: new Rectangle(col * ATLAS_CELL, row * ATLAS_CELL, ATLAS_CELL, ATLAS_CELL),
          });
        }
      }
    }

    this.projTextures = new Array<Texture>(PROJ_FRAMES * 4);
    for (let variant = 0; variant < 4; variant++) {
      for (let f = 0; f < PROJ_FRAMES; f++) {
        this.projTextures[variant * PROJ_FRAMES + f] = new Texture({
          source: this.source,
          frame: new Rectangle(
            f * PROJ_CELL_W,
            ENEMY_AREA_H + variant * PROJ_CELL_H,
            PROJ_CELL_W,
            PROJ_CELL_H
          ),
        });
      }
    }

    this.deathTextures = new Array<Texture>(DEATH_VARIANTS * DEATH_FRAMES);
    for (let variant = 0; variant < DEATH_VARIANTS; variant++) {
      for (let f = 0; f < DEATH_FRAMES; f++) {
        this.deathTextures[variant * DEATH_FRAMES + f] = new Texture({
          source: this.source,
          frame: new Rectangle(
            f * DEATH_CELL,
            DEATH_AREA_Y + variant * DEATH_CELL,
            DEATH_CELL,
            DEATH_CELL
          ),
        });
      }
    }
  }

  getEnemyTexture(col: number, boil: number, state: number): Texture {
    return this.enemyTextures[(state * ATLAS_BOIL_FRAMES + boil) * ATLAS_COLS + col];
  }

  getProjectileTexture(heavy: boolean, frame: number, isWhite = false): Texture {
    return this.projTextures[((isWhite ? 2 : 0) + (heavy ? 1 : 0)) * PROJ_FRAMES + frame];
  }

  getDeathTexture(variant: number, frame: number): Texture {
    const v = variant < 0 ? 0 : variant >= DEATH_VARIANTS ? DEATH_VARIANTS - 1 : variant;
    const f = frame < 0 ? 0 : frame >= DEATH_FRAMES ? DEATH_FRAMES - 1 : frame;
    return this.deathTextures[v * DEATH_FRAMES + f];
  }

  private bakeEnemyCell(
    s: PixelStamp,
    col: number,
    boil: number,
    state: number,
    cx: number,
    cy: number,
    minX: number,
    minY: number,
    maxX: number,
    maxY: number
  ): void {
    const edible = state === 1;
    const flash = state === 2;
    const bodyCol = flash ? COL_BONE_RESIDUE : COL_INK;
    // Semilla coherente por arquetipo para que los 6 frames fluyan suavemente sin teletransportar trazos
    const baseSeed = hash2i(col * 131 + 17, 503);
    const phase = (boil / ATLAS_BOIL_FRAMES) * Math.PI * 2;
    const breath = Math.sin(phase);
    const skipSeed = edible ? (baseSeed | 1) + (boil & 1) * 19 : 0;

    // Orientación base hacia la derecha (+X): PixiJS rota el sprite según enemies.angle[i]
    if (col === ENEMY_SCRIB_TANGLE) {
      // Cuerpo mucho más tupido y oscuro dentro de la celda de 48x48 (sin costo extra de CPU)
      s.drawDisk(cx + breath * 0.4, cy, (edible ? 6.2 : 9.4) + breath * 0.55, bodyCol, minX, minY, maxX, maxY);
      const lobes = edible ? 3 : 4;
      for (let b = 0; b < lobes; b++) {
        const hb = hash2i(baseSeed, b * 43 + 11);
        const ba = (b / lobes) * Math.PI * 2 + Math.sin(phase + b * 1.4) * 0.25;
        const br = (edible ? 3.4 : 4.8) + ((hb & 7) / 7) * 1.4;
        const bDist = edible ? 3.4 : 4.6;
        s.drawDisk(
          cx + Math.cos(ba) * bDist,
          cy + Math.sin(ba) * bDist,
          br,
          bodyCol,
          minX,
          minY,
          maxX,
          maxY
        );
      }
      const lines = edible ? 18 : 28;
      let px = cx + 6.0 + Math.cos(phase) * 0.9;
      let py = cy + Math.sin(phase) * 0.9;
      for (let k = 0; k < lines; k++) {
        const hk = hash2i(baseSeed, k * 29 + 3);
        const baseA = ((hk & 0xff) / 255) * Math.PI * 2;
        const a = baseA + Math.sin(phase + k * 0.9) * 0.2;
        const baseRad = (edible ? 6.5 : 7.8) + (((hk >>> 8) & 0xff) / 255) * (edible ? 9.5 : 11.4);
        const rad = Math.min(20.5, baseRad + Math.cos(phase + k * 1.15) * 1.5);
        const bias = k < 5 ? 3.0 : 0;
        const nx = cx + Math.cos(a) * rad + bias;
        const ny = cy + Math.sin(a) * rad;
        s.drawScribLine(
          px,
          py,
          nx,
          ny,
          bodyCol,
          skipSeed + k * 5,
          !edible ? k < 24 : (k & 1) === 0,
          minX,
          minY,
          maxX,
          maxY
        );
        px = nx;
        py = ny;
      }
      for (let side = -1; side <= 1; side += 2) {
        const wag = Math.sin(phase + side * 0.9) * 2.1;
        s.drawScribLine(
          cx + 6.2,
          cy + side * 2.8,
          cx + 19.2 + Math.cos(phase) * 1.1,
          cy + side * 4.8 + wag,
          bodyCol,
          skipSeed + side + 8,
          !edible,
          minX,
          minY,
          maxX,
          maxY
        );
      }
      if (edible && (boil & 1) === 0) s.stampCornerMarks(cx, cy, 14, COL_BONE_GRAIN, minX, minY, maxX, maxY);
    } else if (col === ENEMY_SCRIB_SPIKE) {
      s.drawDisk(cx, cy, (edible ? 3.6 : 5.6) + breath * 0.5, bodyCol, minX, minY, maxX, maxY);
      const spikes = edible ? 12 : 18;
      for (let k = 0; k < spikes; k++) {
        const hk = hash2i(baseSeed, k * 23 + 17);
        const baseA = (k / spikes) * Math.PI * 2 + (((hk & 0x1f) / 31) - 0.5) * 0.3;
        const a = baseA + Math.sin(phase + k * 0.7) * 0.08;
        const dx = Math.cos(a);
        const dy = Math.sin(a);
        const wave = Math.sin(phase - baseA * 2) * 1.8;
        const len = 8.4 + (((hk >>> 6) & 0x1f) / 31) * 6.4 + (dx > 0.25 ? dx * 6.2 : 0) + wave;
        const offX = (((hk >>> 12) & 0x7) / 7 - 0.5) * 3.8;
        const offY = (((hk >>> 16) & 0x7) / 7 - 0.5) * 3.8;
        s.drawScribLine(cx + offX, cy + offY, cx + dx * len, cy + dy * len, bodyCol, skipSeed + k * 3, (k & 1) === 0 && !edible, minX, minY, maxX, maxY);
      }
      for (let c = 0; c < 6; c++) {
        const hc = hash2i(baseSeed, c * 41 + 9);
        const ca = ((hc & 0xff) / 255) * Math.PI * 2 + phase * 0.5;
        s.drawScribLine(cx - Math.cos(ca) * 6.4, cy - Math.sin(ca) * 6.4, cx + Math.cos(ca) * 6.4, cy + Math.sin(ca) * 6.4, bodyCol, 0, !edible, minX, minY, maxX, maxY);
      }
      if (edible && (boil & 1) === 0) s.stampCornerMarks(cx, cy, 12, COL_BONE_GRAIN, minX, minY, maxX, maxY);
    } else if (col === ENEMY_SCRIB_SPIRAL) {
      s.drawDisk(cx, cy, (edible ? 3.5 : 5.4) + breath * 0.4, bodyCol, minX, minY, maxX, maxY);
      const spin = phase;
      const turns = edible ? 18 : 26;
      let px = cx + Math.cos(spin) * 2.2;
      let py = cy + Math.sin(spin) * 2.2;
      for (let k = 1; k <= turns; k++) {
        const hk = hash2i(baseSeed, k * 31 + 2);
        const jitterR = (((hk & 0xf) / 15) - 0.5) * 2.2;
        const u = k / turns;
        const a = spin + u * Math.PI * 4.8;
        const r = 2.2 + u * (11.2 + breath * 0.8) + jitterR;
        const nx = cx + Math.cos(a) * r;
        const ny = cy + Math.sin(a) * r;
        if (edible ? (hk & 7) !== 0 : (hk & 15) !== 0) {
          s.drawScribLine(px, py, nx, ny, bodyCol, 0, !edible, minX, minY, maxX, maxY);
        }
        px = nx;
        py = ny;
      }
      const innerChords = edible ? 5 : 9;
      for (let c = 0; c < innerChords; c++) {
        const hc = hash2i(baseSeed, c * 47 + 15);
        const ca = spin + (c / innerChords) * Math.PI * 2;
        const cr = 6.6 + ((hc & 7) / 7) * 2.4;
        s.drawScribLine(cx + Math.cos(ca) * 2.5, cy + Math.sin(ca) * 2.5, cx + Math.cos(ca + 1.1) * cr, cy + Math.sin(ca + 1.1) * cr, bodyCol, skipSeed + c * 3, !edible, minX, minY, maxX, maxY);
      }
      for (let side = -1; side <= 1; side += 2) {
        const whip = Math.sin(phase + side * 1.1) * 1.6;
        s.drawScribLine(cx + 4.8, cy + side * 3.0, cx + 14.5, cy + side * 1.4 + whip, bodyCol, skipSeed + side + 4, !edible, minX, minY, maxX, maxY);
      }
      if (edible && (boil & 1) === 0) s.stampCornerMarks(cx, cy, 13, COL_BONE_GRAIN, minX, minY, maxX, maxY);
    } else if (col === ENEMY_SCRIB_WORM) {
      // Variante de Maraña (1 solo sprite): exterior 100% tinta negra tupida y trazos hueso dentro del núcleo
      s.drawDisk(cx + breath * 0.4, cy, (edible ? 6.4 : 9.6) + breath * 0.55, bodyCol, minX, minY, maxX, maxY);
      const lobes = edible ? 3 : 4;
      for (let b = 0; b < lobes; b++) {
        const hb = hash2i(baseSeed, b * 37 + 19);
        const ba = (b / lobes) * Math.PI * 2 + 0.35 + Math.sin(phase + b * 1.5) * 0.24;
        const br = (edible ? 3.5 : 5.0) + ((hb & 7) / 7) * 1.3;
        const bDist = edible ? 3.3 : 4.5;
        s.drawDisk(
          cx + Math.cos(ba) * bDist,
          cy + Math.sin(ba) * bDist,
          br,
          bodyCol,
          minX,
          minY,
          maxX,
          maxY
        );
      }
      const lines = edible ? 18 : 28;
      let px = cx + 6.0 + Math.cos(phase) * 0.9;
      let py = cy + Math.sin(phase) * 0.9;
      for (let k = 0; k < lines; k++) {
        const hk = hash2i(baseSeed, k * 31 + 7);
        const baseA = ((hk & 0xff) / 255) * Math.PI * 2;
        const a = baseA + Math.sin(phase + k * 0.95) * 0.2;
        const baseRad = (edible ? 6.5 : 7.8) + (((hk >>> 8) & 0xff) / 255) * (edible ? 9.5 : 11.4);
        const rad = Math.min(20.5, baseRad + Math.cos(phase + k * 1.15) * 1.45);
        const bias = k < 5 ? 3.0 : 0;
        const nx = cx + Math.cos(a) * rad + bias;
        const ny = cy + Math.sin(a) * rad;
        s.drawScribLine(
          px,
          py,
          nx,
          ny,
          bodyCol,
          skipSeed + k * 5,
          !edible ? k < 24 : (k & 1) === 0,
          minX,
          minY,
          maxX,
          maxY
        );
        px = nx;
        py = ny;
      }
      for (let side = -1; side <= 1; side += 2) {
        const wag = Math.sin(phase + side * 0.9) * 2.1;
        s.drawScribLine(
          cx + 6.2,
          cy + side * 2.8,
          cx + 19.2 + Math.cos(phase) * 1.1,
          cy + side * 4.8 + wag,
          bodyCol,
          skipSeed + side + 8,
          !edible,
          minX,
          minY,
          maxX,
          maxY
        );
      }
      // Trazos finos color hueso confinados estrictamente al núcleo oscuro (nunca en el borde exterior)
      if (!flash) {
        const wob = Math.sin(phase) * 0.55;
        const innerStrokes = edible ? 3 : 5;
        for (let st = 0; st < innerStrokes; st++) {
          const hs = hash2i(baseSeed, st * 53 + 23);
          const offY = -4.2 + st * (edible ? 3.4 : 2.1) + ((hs & 3) - 1.5) * 0.35;
          const slant = (st % 2 === 0 ? 1 : -1) * 1.65;
          const x0 = cx - 4.4 + (((hs >>> 4) & 7) / 7) * 1.8 + wob * (st & 1 ? 1 : -1);
          const x1 = cx + 2.6 + (((hs >>> 8) & 7) / 7) * 2.2 + wob * 0.6;
          const y0 = cy + offY - slant * 0.55;
          const y1 = cy + offY + slant * 0.55;
          s.drawScribLine(
            x0,
            y0,
            x1,
            y1,
            COL_BONE_STROKE,
            skipSeed + st * 17 + 1,
            false,
            minX,
            minY,
            maxX,
            maxY
          );
        }
      }
      if (edible && (boil & 1) === 0) s.stampCornerMarks(cx, cy, 14, COL_BONE_GRAIN, minX, minY, maxX, maxY);
    } else if (col === ENEMY_SCRIB_SLASH) {
      s.drawTaperedLine(cx - 8.2, cy, cx + 9.5 + breath * 0.9, cy, edible ? 4.2 : 6.4, edible ? 1.5 : 2.3, bodyCol, minX, minY, maxX, maxY);
      const rows = edible ? 8 : 13;
      for (let k = 0; k < rows; k++) {
        const hk = hash2i(baseSeed, k * 37 + 13);
        const u = k / (rows - 1);
        const along = -9.5 + u * 20.5;
        const ripple = Math.sin(phase - u * Math.PI * 2) * 1.8;
        const halfW = (1 - u * 0.62) * (9.2 + ((hk & 0xf) / 15) * 3.8);
        const skew = (((hk >>> 4) & 0xf) / 15 - 0.5) * 4.2 + ripple * 0.5;
        s.drawScribLine(
          cx + along + skew,
          cy + halfW + ripple * 0.35,
          cx + along - skew,
          cy - halfW + ripple * 0.35,
          bodyCol,
          skipSeed + k * 7,
          !edible,
          minX,
          minY,
          maxX,
          maxY
        );
      }
      for (let side = -1; side <= 1; side += 2) {
        const flare = Math.sin(phase + side * 0.8) * 1.7;
        s.drawScribLine(cx - 11.5, cy + side * 4.8, cx + 13.5 + breath * 0.8, cy + side * 0.8 + flare, bodyCol, skipSeed + side + 12, !edible, minX, minY, maxX, maxY);
      }
      if (edible && (boil & 1) === 0) s.stampCornerMarks(cx, cy, 12, COL_BONE_GRAIN, minX, minY, maxX, maxY);
    } else if (col === ENEMY_SCRIB_WEB) {
      s.drawDisk(cx, cy, (edible ? 3.5 : 5.6) + breath * 0.45, bodyCol, minX, minY, maxX, maxY);
      const branches = edible ? 6 : 8;
      let prevMidX = 0;
      let prevMidY = 0;
      let firstMidX = 0;
      let firstMidY = 0;
      for (let k = 0; k < branches; k++) {
        const hk = hash2i(baseSeed, k * 41 + 21);
        const baseA = (k / branches) * Math.PI * 2 + (((hk & 0x1f) / 31) - 0.5) * 0.34;
        const a = baseA + Math.sin(phase + k * 0.8) * 0.08;
        const dx = Math.cos(a);
        const dy = Math.sin(a);
        const pulseB = Math.sin(phase + k * 1.05) * 1.4;
        const reach1 = 5.8 + (((hk >>> 6) & 0xf) / 15) * 3.8 + pulseB * 0.6;
        const midX = cx + dx * reach1;
        const midY = cy + dy * reach1;
        s.drawScribLine(cx, cy, midX, midY, bodyCol, skipSeed + k * 3, true, minX, minY, maxX, maxY);
        if (k === 0) {
          firstMidX = midX;
          firstMidY = midY;
        } else {
          s.drawScribLine(prevMidX, prevMidY, midX, midY, bodyCol, skipSeed + k * 11, !edible, minX, minY, maxX, maxY);
        }
        prevMidX = midX;
        prevMidY = midY;

        const reach2 = reach1 + 5.2 + (((hk >>> 12) & 0xf) / 15) * 4.2 + (dx > 0.25 ? 3.5 : 0) + pulseB;
        const forkSpread = 0.42 + (((hk >>> 16) & 0xf) / 15) * 0.3 + Math.sin(phase - k) * 0.06;
        s.drawScribLine(midX, midY, cx + Math.cos(a + forkSpread) * reach2, cy + Math.sin(a + forkSpread) * reach2, bodyCol, skipSeed + k * 5, !edible && (k & 1) === 0, minX, minY, maxX, maxY);
        s.drawScribLine(midX, midY, cx + Math.cos(a - forkSpread) * (reach2 * 0.85), cy + Math.sin(a - forkSpread) * (reach2 * 0.85), bodyCol, skipSeed + k * 9, !edible && (k & 1) === 1, minX, minY, maxX, maxY);
      }
      if (branches > 2) {
        s.drawScribLine(prevMidX, prevMidY, firstMidX, firstMidY, bodyCol, skipSeed + 7, !edible, minX, minY, maxX, maxY);
      }
      if (edible && (boil & 1) === 0) s.stampCornerMarks(cx, cy, 12, COL_BONE_GRAIN, minX, minY, maxX, maxY);
    } else if (col === ENEMY_SCRIB_CORE) {
      const heart = Math.pow(Math.max(0, Math.sin(phase)), 1.6);
      s.drawDisk(cx, cy, (edible ? 8.6 : 11.4) + heart * 0.9, bodyCol, minX, minY, maxX, maxY);
      const loops = edible ? 2 : 3;
      const chords = edible ? 11 : 14;
      for (let l = 0; l < loops; l++) {
        const ringR = 11.2 + l * 2.1 + heart * (0.7 + l * 0.25);
        let px = cx + Math.cos(l) * ringR;
        let py = cy + Math.sin(l) * ringR;
        for (let k = 1; k <= chords; k++) {
          const hk = hash2i(baseSeed + l * 71, k * 29 + 5);
          const a = l + (k / chords) * Math.PI * 2 + (((hk & 0xf) / 15) - 0.5) * 0.26 + Math.sin(phase + l) * 0.06;
          const jitter = (((hk >>> 5) & 0x1f) / 31 - 0.5) * 4.4 + Math.sin(phase + k * 1.3 + l) * 1.1;
          const r = Math.max(7.2, ringR + jitter);
          const nx = cx + Math.cos(a) * r;
          const ny = cy + Math.sin(a) * r;
          s.drawScribLine(px, py, nx, ny, bodyCol, skipSeed + k * 7 + l, !edible || l === 0, minX, minY, maxX, maxY);
          px = nx;
          py = ny;
        }
      }
      const tufts = edible ? 6 : 10;
      for (let tf = 0; tf < tufts; tf++) {
        const ht = hash2i(baseSeed, tf * 43 + 17);
        const ta = ((ht & 0xff) / 255) * Math.PI * 2 + Math.sin(phase + tf) * 0.05;
        const r1 = 16.5 + (((ht >>> 8) & 0xf) / 15) * 4.6 + Math.sin(phase + tf * 0.9) * 1.5;
        s.drawScribLine(cx + Math.cos(ta) * 9.0, cy + Math.sin(ta) * 9.0, cx + Math.cos(ta) * r1, cy + Math.sin(ta) * r1, bodyCol, skipSeed + tf * 3, !edible && (tf & 1) === 0, minX, minY, maxX, maxY);
      }
      const coreR = (edible ? 4.1 : 3.4) + heart * 1.6;
      s.drawDisk(cx, cy, coreR + 1.4, flash ? COL_BONE_RESIDUE : COL_INK_RED_DARK, minX, minY, maxX, maxY);
      s.drawDisk(cx, cy, coreR, flash ? COL_BONE : COL_INK_RED, minX, minY, maxX, maxY);
      if (!flash && heart > 0.65) {
        s.drawDisk(cx, cy, Math.max(1.0, coreR * 0.36), COL_WORM_WHITE, minX, minY, maxX, maxY);
      }
      if (edible && (boil & 1) === 0) s.stampCornerMarks(cx, cy, 17, COL_BONE_GRAIN, minX, minY, maxX, maxY);
    } else if (col === ENEMY_SCRIB_PACK) {
      // Sombra de Manada: pincelada corta y rechoncha tipo renacuajo/coma gruesa (>= Maraña)
      const tailWag = Math.sin(phase) * 2.8;
      const headX = cx + 5.2 + breath * 0.45;
      const headY = cy + Math.cos(phase) * 0.55;
      s.drawDisk(headX, headY, (edible ? 4.4 : 6.1) + breath * 0.4, bodyCol, minX, minY, maxX, maxY);
      s.drawTaperedLine(headX - 1.5, headY, cx - 4.5, cy + tailWag * 0.45, edible ? 4.2 : 5.6, edible ? 2.4 : 3.4, bodyCol, minX, minY, maxX, maxY);
      s.drawTaperedLine(cx - 4.5, cy + tailWag * 0.45, cx - 15.0, cy + tailWag, edible ? 2.4 : 3.4, 0.9, bodyCol, minX, minY, maxX, maxY);
      // Trazos de pincel seco envolviendo la cabeza gruesa
      const strokes = edible ? 6 : 10;
      for (let k = 0; k < strokes; k++) {
        const hk = hash2i(baseSeed, k * 31 + 11);
        const a = ((hk & 0xff) / 255) * Math.PI * 2 + Math.sin(phase + k * 0.7) * 0.14;
        const r = 5.4 + (((hk >>> 8) & 0xf) / 15) * 4.2;
        s.drawScribLine(
          headX + Math.cos(a) * 2.5,
          headY + Math.sin(a) * 2.5,
          headX + Math.cos(a) * r,
          headY + Math.sin(a) * r,
          bodyCol,
          skipSeed + k * 5,
          !edible && k < 6,
          minX,
          minY,
          maxX,
          maxY
        );
      }
      // Bigotes cortos frontales para marcar claramente la dirección de carrera
      for (let side = -1; side <= 1; side += 2) {
        const sweep = Math.sin(phase + side * 0.8) * 1.2;
        s.drawScribLine(headX + 2.8, headY + side * 3.0, headX - 2.6, headY + side * 6.8 + sweep, bodyCol, skipSeed + side + 6, !edible, minX, minY, maxX, maxY);
      }
      if (edible && (boil & 1) === 0) s.stampCornerMarks(cx, cy, 12, COL_BONE_GRAIN, minX, minY, maxX, maxY);
    } else if (col === ENEMY_SCRIB_CHARGER) {
      // Embistidor: cuña/arpón grueso y macizo con hombros anchos (peso visual alto, nunca aguja fina)
      const recoil = Math.sin(phase) * 0.6;
      const prowX = cx + 14.5 + recoil;
      const baseX = cx - 8.5 + recoil;
      // Cuerpo macizo en punta de arpón / flecha pesada
      s.drawTaperedLine(baseX + 2.0, cy, prowX - 2.0, cy, edible ? 6.2 : 8.2, edible ? 1.8 : 2.6, bodyCol, minX, minY, maxX, maxY);
      s.drawDisk(cx + 0.5, cy, (edible ? 5.6 : 7.6) + breath * 0.4, bodyCol, minX, minY, maxX, maxY);
      // Hombros/aletas gruesas triangulares tipo punta de lanza
      for (let side = -1; side <= 1; side += 2) {
        const flare = Math.sin(phase + side * 0.7) * 0.8;
        s.drawTaperedLine(cx - 2.5, cy + side * 2.5, cx - 10.5, cy + side * (10.6 + flare), edible ? 2.8 : 4.2, 1.0, bodyCol, minX, minY, maxX, maxY);
        s.drawTaperedLine(prowX - 1.5, cy, cx - 5.2, cy + side * (9.8 + flare), edible ? 2.2 : 3.2, 1.4, bodyCol, minX, minY, maxX, maxY);
      }
      // Garabato nervioso de cola desgarrada
      for (let k = 0; k < (edible ? 5 : 9); k++) {
        const hk = hash2i(baseSeed, k * 27 + 9);
        const sy = (((hk & 0xf) / 15) - 0.5) * 11.0;
        const tailLen = 9.0 + (((hk >>> 5) & 0xf) / 15) * 7.5;
        s.drawScribLine(cx - 2.0, cy + sy * 0.65, cx - tailLen, cy + sy + Math.sin(phase + k) * 1.1, bodyCol, skipSeed + k * 4, !edible && k < 5, minX, minY, maxX, maxY);
      }
      // Rendija interior clara en la frente (se siente viva y legible incluso entre tinta)
      const slitCol = flash ? COL_WORM_WHITE : COL_BONE_GRAIN;
      s.drawTaperedLine(cx - 2.5, cy, cx + 6.5, cy, 1.4, 0.7, slitCol, minX, minY, maxX, maxY);
      if (edible && (boil & 1) === 0) s.stampCornerMarks(cx, cy, 13, COL_BONE_GRAIN, minX, minY, maxX, maxY);
    } else if (col === ENEMY_SCRIB_CARRIER) {
      // Portador: fragmento romboidal blanco hueso (como la moneda de esquirla) agarrado por patitas de tinta
      const bob = Math.sin(phase) * 0.85;
      // Halo oscuro muy fino detrás para separar el blanco hueso del suelo gris
      const legs = edible ? 6 : 8;
      for (let k = 0; k < legs; k++) {
        const side = k < legs / 2 ? -1 : 1;
        const idx = k % (legs / 2);
        const baseA = side * (0.45 + idx * 0.65) + Math.PI * 0.5;
        const flutter = Math.sin(phase * 1.5 + k * 1.3) * 0.25;
        const a = baseA + flutter;
        const mx = cx + Math.cos(a) * 8.2;
        const my = cy + Math.sin(a) * 8.2 + bob * 0.4;
        const tx = cx + Math.cos(a + side * 0.35) * 15.6;
        const ty = cy + Math.sin(a + side * 0.35) * 14.2 + bob * 0.8;
        s.drawScribLine(cx + Math.cos(a) * 3.0, cy + Math.sin(a) * 3.0 + bob * 0.3, mx, my, bodyCol, 0, true, minX, minY, maxX, maxY);
        s.drawScribLine(mx, my, tx, ty, bodyCol, skipSeed + k * 5, !edible, minX, minY, maxX, maxY);
      }
      // Borde grueso de tinta alrededor de la esquirla blanca
      const sy = cy + bob;
      for (let y = -11; y <= 11; y++) {
        const norm = 1 - Math.abs(y) / 11;
        const hw = Math.round(norm * 6.8 + (y === 0 ? 1 : 0));
        for (let x = -hw; x <= hw; x++) {
          const edge = Math.abs(x) >= hw - 1 || Math.abs(y) >= 10;
          const colPx = edge ? bodyCol : COL_WORM_WHITE;
          s.setPx(Math.round(cx + x), Math.round(sy + y), colPx, minX, minY, maxX, maxY);
        }
      }
      // Fisura vertical oscura en el centro de la esquirla (guiño directo a tu icono de moneda)
      s.drawTaperedLine(cx, sy - 6.0, cx + 0.5, sy + 6.0, 1.8, 0.9, flash ? COL_BONE : COL_INK, minX, minY, maxX, maxY);
      s.drawScribLine(cx - 1.5, sy - 1.5, cx + 1.5, sy + 1.2, flash ? COL_BONE : COL_INK, 0, false, minX, minY, maxX, maxY);
      if (edible && (boil & 1) === 0) s.stampCornerMarks(cx, cy, 13, COL_BONE_GRAIN, minX, minY, maxX, maxY);
    } else if (col === ENEMY_SCRIB_MOTHER) {
      // Incubador / Maraña Madre: versión grande (~1.8x) de la Maraña con nudos densos y huecos donde asoma el suelo
      const pulse = Math.sin(phase) * 0.85;
      // 3 nudos/crías apretados alrededor del centro en vez de un solo círculo plano
      for (let b = 0; b < 3; b++) {
        const ba = (b / 3) * Math.PI * 2 + phase * 0.18;
        const bx = cx + Math.cos(ba) * (5.6 + pulse * 0.45);
        const by = cy + Math.sin(ba) * (5.4 + pulse * 0.45);
        s.drawDisk(bx, by, (edible ? 4.4 : 6.1) + Math.sin(phase + b * 2.1) * 0.55, bodyCol, minX, minY, maxX, maxY);
      }
      // Anillos densos enredados (familia idéntica a Maraña pero más pesados)
      const loops = edible ? 2 : 3;
      const chords = edible ? 13 : 18;
      for (let l = 0; l < loops; l++) {
        const ringR = 11.4 + l * 3.1 + pulse * 0.5;
        let px = cx + Math.cos(l * 1.1) * ringR;
        let py = cy + Math.sin(l * 1.1) * ringR;
        for (let k = 1; k <= chords; k++) {
          const hk = hash2i(baseSeed + l * 89, k * 31 + 7);
          const a = l * 1.1 + (k / chords) * Math.PI * 2 + Math.sin(phase + l + k * 0.6) * 0.08;
          const jitter = (((hk & 0x1f) / 31) - 0.5) * 4.8 + Math.cos(phase + k * 1.2 + l) * 1.2;
          const r = Math.max(8.5, Math.min(20.5, ringR + jitter));
          const nx = cx + Math.cos(a) * r;
          const ny = cy + Math.sin(a) * r;
          s.drawScribLine(px, py, nx, ny, bodyCol, skipSeed + k * 5 + l, !edible || l === 0, minX, minY, maxX, maxY);
          px = nx;
          py = ny;
        }
      }
      // Mechones exteriores cortos
      for (let tf = 0; tf < (edible ? 6 : 10); tf++) {
        const ht = hash2i(baseSeed, tf * 47 + 19);
        const ta = ((ht & 0xff) / 255) * Math.PI * 2 + Math.sin(phase + tf) * 0.06;
        const rOut = 17.5 + (((ht >>> 8) & 0xf) / 15) * 3.8 + Math.sin(phase + tf * 0.8) * 1.1;
        s.drawScribLine(cx + Math.cos(ta) * 10.0, cy + Math.sin(ta) * 10.0, cx + Math.cos(ta) * rOut, cy + Math.sin(ta) * rOut, bodyCol, skipSeed + tf * 3, !edible && (tf & 1) === 0, minX, minY, maxX, maxY);
      }
      // 3 pequeños huecos transparentes interiores para que la silueta respire y muestre la tensión del ovillo
      if (!flash) {
        const erase = (ex: number, ey: number, er: number) => {
          const r2 = er * er;
          for (let py = Math.max(minY, Math.floor(ey - er)); py <= Math.min(maxY, Math.ceil(ey + er)); py++) {
            const dy = py - ey;
            const row = py * s.w;
            for (let px = Math.max(minX, Math.floor(ex - er)); px <= Math.min(maxX, Math.ceil(ex + er)); px++) {
              const dx = px - ex;
              if (dx * dx + dy * dy <= r2) s.pixels[row + px] = 0;
            }
          }
        };
        erase(cx + Math.cos(phase * 0.35 + 0.5) * 3.6, cy + Math.sin(phase * 0.35 + 0.5) * 3.4, 2.0);
        erase(cx + Math.cos(phase * 0.35 + 2.6) * 4.2, cy + Math.sin(phase * 0.35 + 2.6) * 4.0, 1.7);
        erase(cx + Math.cos(phase * 0.35 + 4.7) * 2.8, cy + Math.sin(phase * 0.35 + 4.7) * 3.0, 1.4);
      }
      if (edible && (boil & 1) === 0) s.stampCornerMarks(cx, cy, 17, COL_BONE_GRAIN, minX, minY, maxX, maxY);
    }
  }

  private bakeProjectileCell(
    s: PixelStamp,
    heavy: boolean,
    frame: number,
    cx: number,
    cy: number,
    minX: number,
    minY: number,
    maxX: number,
    maxY: number,
    isWhite = false
  ): void {
    const bodyCol = isWhite ? COL_WORM_WHITE : COL_INK;
    const glintCol = isWhite ? COL_INK : COL_BONE_GRAIN;
    const ph = (frame / PROJ_FRAMES) * Math.PI * 2;
    const headR = (heavy ? 3.2 : 2.15) + Math.sin(ph) * 0.24;
    const wobbleY = Math.sin(ph) * 0.38;

    // Cabeza asimétrica (tinta pura o blanco hueso trascendido)
    const frontX = cx + 1.05;
    const frontY = cy + wobbleY * 0.5;
    s.drawDisk(frontX, frontY, headR, bodyCol, minX, minY, maxX, maxY);
    // Pequeño abultamiento irregular lateral que respira en cada cuadro
    const lobeSide = Math.sin(ph + 1.4);
    s.drawDisk(
      frontX - (heavy ? 1.1 : 0.75),
      frontY + lobeSide * (heavy ? 1.25 : 0.85),
      headR * 0.68,
      bodyCol,
      minX,
      minY,
      maxX,
      maxY
    );
    // Punta frontal tensa
    s.drawDisk(
      frontX + (heavy ? 2.1 : 1.55),
      frontY + Math.cos(ph) * 0.25,
      heavy ? 1.55 : 1.05,
      bodyCol,
      minX,
      minY,
      maxX,
      maxY
    );

    // Cuello pinzado viscoso estirándose hacia atrás
    const neckY = cy + Math.sin(ph - 1.1) * 0.75;
    s.drawTaperedLine(
      frontX - 0.6,
      frontY,
      cx - (heavy ? 4.4 : 3.5),
      neckY,
      heavy ? 1.9 : 1.3,
      heavy ? 0.85 : 0.55,
      bodyCol,
      minX,
      minY,
      maxX,
      maxY
    );

    // 2–3 micro-gotas desprendidas en estela irregular
    const d1X = cx - (heavy ? 6.2 : 5.1) + Math.cos(ph + 0.5) * 0.45;
    const d1Y = cy + Math.sin(ph - 2.0) * (heavy ? 1.65 : 1.25);
    s.drawDisk(d1X, d1Y, heavy ? 1.35 : 0.95, bodyCol, minX, minY, maxX, maxY);

    const d2X = cx - (heavy ? 8.8 : 7.5) + Math.sin(ph * 2) * 0.4;
    const d2Y = cy + Math.sin(ph - 3.1) * (heavy ? 1.95 : 1.45);
    s.drawDisk(d2X, d2Y, heavy ? 0.95 : 0.68, bodyCol, minX, minY, maxX, maxY);

    if (heavy || (frame & 1) === 0) {
      const d3X = cx - (heavy ? 10.9 : 9.4);
      const d3Y = cy + Math.cos(ph - 2.4) * (heavy ? 2.1 : 1.6);
      s.setPx(Math.round(d3X), Math.round(d3Y), bodyCol, minX, minY, maxX, maxY);
      if (heavy) {
        s.setPx(Math.round(d3X + 1), Math.round(d3Y), bodyCol, minX, minY, maxX, maxY);
      }
    }

    // Mínimo acento frontal en contraste para legibilidad
    s.setPx(Math.round(frontX + 0.9), Math.round(frontY - 0.5), glintCol, minX, minY, maxX, maxY);
    if (heavy) {
      s.setPx(Math.round(frontX + 1.5), Math.round(frontY), glintCol, minX, minY, maxX, maxY);
    }
  }

  private bakeDeathCell(
    s: PixelStamp,
    variant: number,
    frame: number,
    cx: number,
    cy: number,
    minX: number,
    minY: number,
    maxX: number,
    maxY: number
  ): void {
    const seed = hash2i(variant * 401 + 29, 773);

    // Variante 0: Estallido de tinta estándar (destello -> ruptura -> corona rota -> disolución)
    if (variant === 0) {
      if (frame === 0) {
        // Hit-pop: silueta estirada en +X, borde de tinta y centro hueso brillante
        s.drawEllipse(cx + 1, cy, 8.8, 6.2, COL_INK, minX, minY, maxX, maxY);
        s.drawEllipse(cx + 1, cy, 6.4, 4.2, COL_WORM_WHITE, minX, minY, maxX, maxY);
        for (let k = 0; k < 6; k++) {
          const a = (k / 6) * Math.PI * 2 + 0.25;
          const len = 10 + (Math.cos(a) > 0 ? 3.5 : 0);
          s.drawScribLine(cx + Math.cos(a) * 5, cy + Math.sin(a) * 4, cx + Math.cos(a) * len, cy + Math.sin(a) * (len * 0.78), COL_INK, 0, true, minX, minY, maxX, maxY);
        }
      } else if (frame === 1) {
        // Ruptura radial con estiramiento en dirección del golpe (+X)
        const rays = 10;
        for (let k = 0; k < rays; k++) {
          const hk = hash2i(seed, k * 31 + 11);
          const a = (k / rays) * Math.PI * 2 + (((hk & 0xf) / 15) - 0.5) * 0.3;
          const fwd = Math.cos(a) > 0 ? 1 + Math.cos(a) * 0.38 : 0.85;
          const r0 = 4.2 + (k & 1) * 1.4;
          const r1 = (12.5 + ((hk >>> 4) & 7) * 0.9) * fwd;
          s.drawTaperedLine(
            cx + Math.cos(a) * r0,
            cy + Math.sin(a) * r0 * 0.85,
            cx + Math.cos(a) * r1,
            cy + Math.sin(a) * r1 * 0.85,
            2.1,
            0.7,
            COL_INK,
            minX,
            minY,
            maxX,
            maxY
          );
        }
        // 3 chispas hueso en el corazón roto
        s.drawDisk(cx + 1, cy, 2.2, COL_WORM_WHITE, minX, minY, maxX, maxY);
        s.setPx(Math.round(cx + 5), Math.round(cy - 2), COL_WORM_WHITE, minX, minY, maxX, maxY);
        s.setPx(Math.round(cx - 3), Math.round(cy + 3), COL_WORM_WHITE, minX, minY, maxX, maxY);
      } else if (frame === 2) {
        // Corona rota abriéndose y gotas sueltas
        const shards = 11;
        for (let k = 0; k < shards; k++) {
          const hk = hash2i(seed + 17, k * 23 + 5);
          const a = (k / shards) * Math.PI * 2 + (((hk & 0xf) / 15) - 0.5) * 0.35;
          const fwd = Math.cos(a) > 0 ? 1.25 : 0.92;
          const r = (12.0 + ((hk >>> 4) & 7) * 1.1) * fwd;
          const sx = cx + Math.cos(a) * r;
          const sy = cy + Math.sin(a) * r * 0.9;
          const tangX = -Math.sin(a) * 2.8;
          const tangY = Math.cos(a) * 2.8;
          s.drawTaperedLine(sx - tangX, sy - tangY, sx + tangX, sy + tangY, 1.3, 0.55, COL_INK, minX, minY, maxX, maxY);
          if ((k & 1) === 0) {
            s.drawDisk(sx + Math.cos(a) * 3.5, sy + Math.sin(a) * 3.0, 0.9, COL_INK, minX, minY, maxX, maxY);
          }
        }
      } else {
        // Disolución en motas finas
        const specks = 12;
        for (let k = 0; k < specks; k++) {
          const hk = hash2i(seed + 91, k * 41 + 3);
          const a = ((hk & 0xff) / 255) * Math.PI * 2;
          const fwd = Math.cos(a) > 0 ? 1.2 : 0.9;
          const r = (11.5 + (((hk >>> 8) & 0xf) / 15) * 9.5) * fwd;
          const sx = Math.round(cx + Math.cos(a) * r);
          const sy = Math.round(cy + Math.sin(a) * r);
          s.setPx(sx, sy, (k & 3) === 0 ? COL_BONE_GRAIN : COL_INK, minX, minY, maxX, maxY);
          if ((k & 2) === 0) {
            s.setPx(sx + 1, sy, COL_INK, minX, minY, maxX, maxY);
          }
        }
      }
      return;
    }

    // Variante 1: Astillas / púas direccionales (para erizo, tachón y gusano)
    if (variant === 1) {
      if (frame === 0) {
        // Destello afilado en rombo hueso orientado al impacto (+X)
        s.drawTaperedLine(cx - 8, cy, cx + 12, cy, 4.8, 1.2, COL_INK, minX, minY, maxX, maxY);
        s.drawTaperedLine(cx - 6, cy, cx + 10, cy, 3.0, 0.7, COL_WORM_WHITE, minX, minY, maxX, maxY);
        s.drawScribLine(cx - 3, cy - 8, cx + 2, cy + 8, COL_INK, 0, true, minX, minY, maxX, maxY);
      } else if (frame === 1) {
        // Abanico de astillas proyectadas hacia adelante
        const blades = 7;
        for (let k = 0; k < blades; k++) {
          const spread = (k / (blades - 1) - 0.5) * 2.1;
          const len = 10 + (1 - Math.abs(spread) * 0.35) * 8.5;
          const r0 = 3.2;
          const x0 = cx + Math.cos(spread) * r0;
          const y0 = cy + Math.sin(spread) * r0;
          const x1 = cx + Math.cos(spread) * (r0 + len);
          const y1 = cy + Math.sin(spread) * (r0 + len);
          s.drawTaperedLine(x0, y0, x1, y1, 2.0, 0.5, COL_INK, minX, minY, maxX, maxY);
        }
        s.drawScribLine(cx - 2, cy, cx - 10, cy - 4, COL_INK, 0, true, minX, minY, maxX, maxY);
        s.drawScribLine(cx - 2, cy, cx - 9, cy + 5, COL_INK, 0, true, minX, minY, maxX, maxY);
        s.drawDisk(cx, cy, 2.0, COL_WORM_WHITE, minX, minY, maxX, maxY);
      } else if (frame === 2) {
        // Astillas separadas volando más lejos y afinándose
        const blades = 8;
        for (let k = 0; k < blades; k++) {
          const hk = hash2i(seed + 43, k * 19 + 7);
          const a = (k / (blades - 1) - 0.5) * 2.3 + (((hk & 7) / 7) - 0.5) * 0.2;
          const r0 = 10.5 + (k & 1) * 2.5;
          const r1 = r0 + 6.5;
          s.drawTaperedLine(
            cx + Math.cos(a) * r0,
            cy + Math.sin(a) * r0,
            cx + Math.cos(a) * r1,
            cy + Math.sin(a) * r1,
            1.25,
            0.4,
            COL_INK,
            minX,
            minY,
            maxX,
            maxY
          );
        }
      } else {
        // Puntas residuales disipándose
        for (let k = 0; k < 10; k++) {
          const hk = hash2i(seed + 131, k * 29 + 9);
          const a = (((hk & 0xff) / 255) - 0.5) * 2.8;
          const r = 13 + (((hk >>> 8) & 0xf) / 15) * 8;
          const sx = Math.round(cx + Math.cos(a) * r);
          const sy = Math.round(cy + Math.sin(a) * r);
          s.setPx(sx, sy, COL_INK, minX, minY, maxX, maxY);
          if ((k & 1) === 0) s.setPx(sx + 1, sy, COL_INK, minX, minY, maxX, maxY);
        }
      }
      return;
    }

    // Variante 2: Élite CORE (sobrecarga hueso/rojo -> detonación radial -> corona -> ceniza roja/tinta)
    if (frame === 0) {
      s.drawDisk(cx, cy, 13.5, COL_INK, minX, minY, maxX, maxY);
      s.drawDisk(cx, cy, 10.2, COL_INK_RED_DARK, minX, minY, maxX, maxY);
      s.drawDisk(cx, cy, 7.6, COL_WORM_WHITE, minX, minY, maxX, maxY);
      for (let k = 0; k < 12; k++) {
        const a = (k / 12) * Math.PI * 2;
        s.drawTaperedLine(cx + Math.cos(a) * 11, cy + Math.sin(a) * 11, cx + Math.cos(a) * 18, cy + Math.sin(a) * 18, 1.8, 0.5, COL_INK, minX, minY, maxX, maxY);
      }
    } else if (frame === 1) {
      const rays = 14;
      for (let k = 0; k < rays; k++) {
        const hk = hash2i(seed + 5, k * 37 + 13);
        const a = (k / rays) * Math.PI * 2 + (((hk & 0xf) / 15) - 0.5) * 0.2;
        const r1 = 17.5 + ((hk >>> 4) & 7) * 0.85;
        const col = k % 3 === 0 ? COL_INK_RED : COL_INK;
        s.drawTaperedLine(cx + Math.cos(a) * 4.5, cy + Math.sin(a) * 4.5, cx + Math.cos(a) * r1, cy + Math.sin(a) * r1, 2.8, 0.7, col, minX, minY, maxX, maxY);
      }
      s.drawDisk(cx, cy, 6.2, COL_INK_RED, minX, minY, maxX, maxY);
      s.drawDisk(cx, cy, 3.8, COL_WORM_WHITE, minX, minY, maxX, maxY);
    } else if (frame === 2) {
      const chunks = 16;
      for (let k = 0; k < chunks; k++) {
        const hk = hash2i(seed + 61, k * 23 + 17);
        const a = (k / chunks) * Math.PI * 2 + (((hk & 0xf) / 15) - 0.5) * 0.25;
        const r = 15.0 + ((hk >>> 4) & 7) * 0.9;
        const col = (k & 3) === 0 ? COL_INK_RED : (k & 3) === 1 ? COL_INK_RED_DARK : COL_INK;
        s.drawDisk(cx + Math.cos(a) * r, cy + Math.sin(a) * r, (k & 1) === 0 ? 2.1 : 1.3, col, minX, minY, maxX, maxY);
      }
      for (let k = 0; k < 8; k++) {
        const a = (k / 8) * Math.PI * 2 + 0.2;
        s.drawScribLine(cx + Math.cos(a) * 10, cy + Math.sin(a) * 10, cx + Math.cos(a) * 19, cy + Math.sin(a) * 19, COL_WORM_WHITE, 0, false, minX, minY, maxX, maxY);
      }
    } else {
      for (let k = 0; k < 18; k++) {
        const hk = hash2i(seed + 199, k * 47 + 11);
        const a = ((hk & 0xff) / 255) * Math.PI * 2;
        const r = 13 + (((hk >>> 8) & 0xf) / 15) * 10;
        const col = (k & 3) === 0 ? COL_INK_RED : (k & 3) === 2 ? COL_INK_RED_DARK : COL_INK;
        const sx = Math.round(cx + Math.cos(a) * r);
        const sy = Math.round(cy + Math.sin(a) * r);
        s.setPx(sx, sy, col, minX, minY, maxX, maxY);
        if ((k & 2) === 0) s.setPx(sx, sy + 1, col, minX, minY, maxX, maxY);
      }
    }
  }

  destroy(): void {
    for (let i = 0; i < this.enemyTextures.length; i++) {
      this.enemyTextures[i].destroy(false);
    }
    for (let i = 0; i < this.projTextures.length; i++) {
      this.projTextures[i].destroy(false);
    }
    for (let i = 0; i < this.deathTextures.length; i++) {
      this.deathTextures[i].destroy(false);
    }
    this.source.destroy();
  }
}
