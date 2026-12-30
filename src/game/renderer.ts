// Renderizador PixiJS v8 de alto rendimiento (GPU-first):
// - Suelo hueso + grano bloqueado al mundo (TilingSprite), aro de luz orgánico (máscara stencil GPU),
//   borde punteado 1-bit, manchas secas (atlas), ojos del vacío, presas, jefe y horda masiva (450+
//   enemigos y 320+ proyectiles en 1 atlas compartido).
// - Solo la criatura procedural metaball (+ patas IK, zarcillos Verlet y hasta 12 lenguas) usa un
//   sub-buffer compacto transparente 256x256 con scaleMode 'nearest'.

import {
  Application,
  CanvasSource,
  Container,
  Graphics,
  Mesh,
  MeshGeometry,
  Sprite,
  Texture,
  TilingSprite,
} from 'pixi.js';
import {
  ATLAS_BOIL_FRAMES,
  ATLAS_WORM_MID_COL,
  ATLAS_WORM_TAIL_COL,
  DEATH_FRAMES,
  GameAtlas,
  PROJ_FRAMES,
} from './atlas';
import {
  BOSS_ACTIVE,
  BOSS_HEAD_RADIUS,
  BOSS_LASER_FADE,
  BOSS_LASER_FIRE,
  BOSS_LASER_TELEGRAPH,
  BOSS_MAX_LASERS,
  BOSS_PATROL,
  getBossSegRadius,
  isBossWeakSpotSeg,
  ScarWormBoss,
} from './boss';
import {
  BOSS_SEGMENTS,
  BOSS_SEG_SPACING,
  COL_BONE_GRAIN,
  COL_BONE_RESIDUE,
  COL_INK,
  COL_WORM_WHITE,
  DEATH_POOL_SIZE,
  EAT_POOL_SIZE,
  ENEMY_POOL_SIZE,
  GRID_SIZE,
  LEG_COUNT,
  LIGHT_RING_RADIUS,
  LOBE_COUNT,
  PROJECTILE_POOL_SIZE,
  RING_LUT_SIZE,
  STAIN_POOL_SIZE,
  TENDRIL_NODES,
} from './constants';
import { Creature } from './creature';
import {
  ENEMY_SCRIB_CARRIER,
  ENEMY_SCRIB_CHARGER,
  ENEMY_SCRIB_MOTHER,
  ENEMY_SCRIB_TANGLE,
  ENEMY_SCRIB_WORM,
  EnemyPool,
  PreyPool,
  ProjectilePool,
  STAIN_DRAG,
  STAIN_SPLATTER,
  StainPool,
  VoidEyePool,
} from './entities';
import {
  BOSS_HEAD_BASE_R,
  BOSS_RIBBON_BODY_V_HALF,
  BOSS_RIBBON_TILE_WORLD_LEN,
  BossAtlas,
} from './bossAtlas';
import { FloorAtlas, STAIN_REF_RADIUS } from './floorAtlas';
import { getCachedRimCanvas, startRimBrushPreload } from './rimBrush';
import { getCachedBaguaImages, startBaguaSpritesPreload } from './baguaSprites';
import {
  CustomBossAssets,
  getCachedBossAssets,
  startBossSpritesPreload,
} from './bossSprites';
import { BossLightFilter } from './bossLightFilter';
import { RIM_CUTOUT_MAX_RINGS, RimCutoutFilter } from './rimCutoutFilter';
import {
  CHAIN_ARC_POOL_SIZE,
  LARVA_POOL_SIZE,
  LIGHT_RING_POOL_SIZE,
  MAW_POOL_SIZE,
  MAX_ECHOES,
  NEURAL_POOL_SIZE,
  RIB_POOL_SIZE,
  SAW_RADIUS_TABLE,
  SHADOW_PULSE_RADIUS_TABLE,
  SHADOW_WAVE_POOL_SIZE,
  VORTEX_POOL_SIZE,
  type MutationFxPool,
} from './mutationFx';
import { DisfigurePostFilter } from './postFilter';
import { TouchInput } from './touchInput';
import {
  MB_BEAM_FIRE,
  MB_BEAM_WINDUP,
  MB_EYE_FWD,
  MB_EYE_LAT,
  MB_EYE_R,
  MB_SWIPE_ACTIVE,
  MB_SWIPE_WINDUP,
  MINIBOSS_BEAM_HALF_W,
  MINIBOSS_BEAM_LENGTH,
  MINIBOSS_BODY_RADIUS,
  MINIBOSS_EYE_COUNT,
  MINIBOSS_LOBE_COUNT,
  MINIBOSS_SWIPE_HALF_ARC,
  MINIBOSS_SWIPE_REACH,
  MINIBOSS_TAIL_NODES,
  type CrawlMiniboss,
} from './miniboss';

// Colores hexadecimales equivalentes a la paleta monocromática (piedra oscura agrietada + coloso blanco píxel duro)
const HEX_INK = 0x040405;
const HEX_BONE = 0xeae5dc;
const HEX_BONE_GRAIN = 0x58544f;
const HEX_BONE_RESIDUE = 0x4a4642;
const HEX_TRENCH_DARK = 0x3b3834;
const HEX_RIM_STIPPLE = 0xc8c2b6;
const HEX_WORM_WHITE = 0xfaf7f4;
const HEX_INK_RED = 0x861a1e;
const GLOW_TEX_SIZE = 32;

const HERO_BUF_SIZE = 256;
const HERO_BUF_HALF = HERO_BUF_SIZE * 0.5;
const ECHO_BUF_SIZE = 64;
const ECHO_BUF_HALF = ECHO_BUF_SIZE * 0.5;
const MB_BUF_SIZE = 144;
const MB_BUF_HALF = MB_BUF_SIZE * 0.5;
const WORM_EXTRA_POOL_SIZE = 220;
const RING_MASK_VERTS = 64;
const TEMP_RING_VERTS = 24;
const RIM_MESH_SEGS = 96;
const RIM_MESH_NODES = RIM_MESH_SEGS + 1;
const RIM_MESH_UV_REPEATS = 2;
const RIM_OUTER_ANCHOR = 2.5;
const RIM_INWARD_SPAN = 18.0;
const BONE_TILE_SPAN = 1152;
const BOSS_MESH_NODES = BOSS_SEGMENTS + 1;
const BOSS_NECK_OFFSET = 46;
const BOSS_TAIL_CAP_LEN = 28;

function hash2i(x: number, y: number): number {
  let h = (x * 374761393 + y * 668265263) | 0;
  h = ((h ^ (h >>> 13)) * 1274126177) | 0;
  return (h ^ (h >>> 16)) >>> 0;
}

export class GameRenderer {
  app: Application | null = null;
  bufW = GRID_SIZE;
  bufH = GRID_SIZE;
  halfW = GRID_SIZE * 0.5;
  halfH = GRID_SIZE * 0.5;
  scale = 1;
  private baseScale = 1;
  viewportW = 0;
  viewportH = 0;

  // Métricas granulares del último frame (cero GC)
  lastLightMs = 0;
  lastMaskMs = 0;
  lastStainsMs = 0;
  lastFloorFxMs = 0;
  lastEntitiesMs = 0;
  lastVoidEyesMs = 0;
  lastPreyMs = 0;
  lastBossMs = 0;
  lastMinibossMs = 0;
  lastHordeMs = 0;
  lastMutFxMs = 0;
  lastCreatureMs = 0;
  lastUploadMs = 0;
  lastPostJsMs = 0;
  lastGlMs = 0;
  lastDrawCalls = 0;
  lastTriangles = 0;
  lastTriMut = 0;
  lastTriFx = 0;
  lastTriRim = 0;
  lastTriMask = 0;
  lastTriPrey = 0;
  lastTriEyes = 0;
  lastTriBoss = 0;
  gpuBufW = 0;
  gpuBufH = 0;
  glRendererName = 'desconocido';
  stainsDrawn = 0;
  stainsCulled = 0;
  enemiesDrawn = 0;
  enemiesCulled = 0;
  projDrawn = 0;
  tempRingsActive = 0;
  bossVisibleOnScreen = false;
  minibossVisible = false;

  // Toggles A/B del profiler para aislar costos reales en GPU sin afectar lógica de juego
  dbgShowPost = true;
  dbgShowTempRings = true;
  dbgShowStains = true;
  dbgShowBoss = true;
  dbgShowMutFx = true;
  dbgShowFloorFx = true;
  dbgShowRim = true;
  dbgShowShade = true;
  dbgShowBossLight = true;
  dbgShowMiniboss = true;
  dbgShowHorde = true;
  dbgShowMask = true;
  dbgShowEyes = true;
  dbgShowFloor = true;
  dbgShowHero = true;
  dbgHiRes = true;
  private nativeResolution = 1;
  private glDrawCalls = 0;
  private glTriangles = 0;
  private instGlCounters = false;
  private fieldDirtyMinX = 0;
  private fieldDirtyMaxX = HERO_BUF_SIZE - 1;
  private fieldDirtyMinY = 0;
  private fieldDirtyMaxY = HERO_BUF_SIZE - 1;

  // Sub-buffer compacto transparente SOLO para la criatura procedural + lenguas
  private heroCanvas: HTMLCanvasElement;
  private heroCtx: CanvasRenderingContext2D;
  private heroImageData: ImageData;
  private pixels: Uint32Array;
  private field: Float32Array;

  // LUT y polígonos preasignados para el aro de luz dinámico (cero GC)
  private ringLut: Float32Array;
  private ringPoly: number[];
  private tempRingPolys: number[][];

  // Capas GPU en PixiJS v8
  private destroyed = false;
  private floorAtlas: FloorAtlas | null = null;
  private atlas: GameAtlas | null = null;
  private voidEyesGfx: Graphics | null = null;
  private rimBrushSource: CanvasSource | null = null;
  private rimBrushTexture: Texture | null = null;
  private rimBrushGeom: MeshGeometry | null = null;
  private rimBrushMesh: Mesh<MeshGeometry> | null = null;
  private rimBrushPositions: Float32Array = new Float32Array(RIM_MESH_NODES * 4);
  private rimBrushUvs: Float32Array = new Float32Array(RIM_MESH_NODES * 4);
  private rimBrushActive = false;
  private rimBrushCutoutFilter: RimCutoutFilter | null = null;
  private rimBrushFilterArr: RimCutoutFilter[] = [];
  private rimBrushFilterOn = false;
  private ringShadeCutoutFilter: RimCutoutFilter | null = null;
  private ringShadeFilterArr: RimCutoutFilter[] = [];
  private ringShadeFilterOn = false;
  private rimCutoutBuf: Float32Array = new Float32Array(RIM_CUTOUT_MAX_RINGS * 4);
  private shadeCutoutBuf: Float32Array = new Float32Array(RIM_CUTOUT_MAX_RINGS * 4);
  private rimStippleGfx: Graphics | null = null;
  private lightMaskGfx: Graphics | null = null;
  private litWorldContainer: Container | null = null;
  private boneGrainTile: TilingSprite | null = null;
  private stainsLayer: Container | null = null;
  private stainSprites: Sprite[] = [];
  private fxGfx: Graphics | null = null;
  private baguaLayer: Container | null = null;
  private baguaPrevSprite: Sprite | null = null;
  private baguaCurrSprite: Sprite | null = null;
  private baguaRingGfx: Graphics | null = null;
  private baguaRingHadContent = false;
  private baguaTextures: Array<Texture | null> = [null, null, null, null, null];
  private baguaTexturesReady = false;
  private bossAtlas: BossAtlas | null = null;
  private bossFloorGfx: Graphics | null = null;
  private bossShadowLayer: Container | null = null;
  private bossShadowBodyMesh: Mesh<MeshGeometry> | null = null;
  private bossShadowHeadSprite: Sprite | null = null;
  private bossShadowTailSprite: Sprite | null = null;
  private bossShadowBodySource: CanvasSource | null = null;
  private bossShadowBodyTex: Texture | null = null;
  private bossShadowHeadSource: CanvasSource | null = null;
  private bossShadowHeadTex: Texture | null = null;
  private bossShadowTailSource: CanvasSource | null = null;
  private bossShadowTailTex: Texture | null = null;
  private heroPrevDirtyMinX = 0;
  private heroPrevDirtyMinY = 0;
  private heroPrevDirtyMaxX = HERO_BUF_SIZE - 1;
  private heroPrevDirtyMaxY = HERO_BUF_SIZE - 1;
  private echoUploadTick = 0;
  private echoPrevFlashing = false;
  private bossDustGfx: Graphics | null = null;
  private bossLayer: Container | null = null;
  private bossVisualGroup: Container | null = null;
  private bossLightFilter: BossLightFilter | null = null;
  private bossBodyMesh: Mesh<MeshGeometry> | null = null;
  private bossWeakSpotGfx: Graphics | null = null;
  private bossMeshGeom: MeshGeometry | null = null;
  private bossMeshPositions: Float32Array = new Float32Array(BOSS_MESH_NODES * 4);
  private bossSpineX: Float32Array = new Float32Array(BOSS_MESH_NODES);
  private bossSpineY: Float32Array = new Float32Array(BOSS_MESH_NODES);
  private bossSpineR: Float32Array = new Float32Array(BOSS_MESH_NODES);
  private bossHeadSprite: Sprite | null = null;
  private bossTailSprite: Sprite | null = null;
  private bossEyeSprite: Sprite | null = null;
  private customBossActive = false;
  private customBossBodySource: CanvasSource | null = null;
  private customBossBodyTex: Texture | null = null;
  private customBossHeadSource: CanvasSource | null = null;
  private customBossHeadTex: Texture | null = null;
  private customBossTailSource: CanvasSource | null = null;
  private customBossTailTex: Texture | null = null;
  private customBossVHalf = BOSS_RIBBON_BODY_V_HALF;
  private customBossHeadW = 256;
  private customBossHeadH = 256;
  private customBossEyeNormX = 0.68;
  private customBossEyeNormY = 0.5;
  private customBossEyeHalfW = 14;
  private customBossEyeHalfH = 26;
  private customBossTailW = 256;
  private customBossTailH = 128;
  private bossAttacksGfx: Graphics | null = null;
  private bossAttacksHadContent = false;
  private mutationFxGfx: Graphics | null = null;
  private mutationFxHadContent = false;
  private boltNodesX = new Float32Array(36);
  private boltNodesY = new Float32Array(36);
  private hordeLayer: Container | null = null;
  private projGlowLayer: Container | null = null;
  private projGlowSprites: Sprite[] = [];
  private brightProjGlowLayer: Container | null = null;
  private brightProjGlowSprites: Sprite[] = [];
  private brightProjLayer: Container | null = null;
  private brightProjSprites: Sprite[] = [];
  private enemySprites: Sprite[] = [];
  private wormExtraSprites: Sprite[] = [];
  private deathSprites: Sprite[] = [];
  private projSprites: Sprite[] = [];
  private glowSource: CanvasSource | null = null;
  private glowTexture: Texture | null = null;
  private ringShadeSource: CanvasSource | null = null;
  private ringShadeTexture: Texture | null = null;
  private ringShadeSprite: Sprite | null = null;
  private postFilter: DisfigurePostFilter | null = null;
  private postFilterArr: DisfigurePostFilter[] = [];
  private postFilterAttached = false;
  private preyGfx: Graphics | null = null;
  private heroSource: CanvasSource | null = null;
  private heroSprite: Sprite | null = null;
  private heroShadowGfx: Graphics | null = null;
  private heroInkGfx: Graphics | null = null;
  private echoCanvas: HTMLCanvasElement;
  private echoCtx: CanvasRenderingContext2D;
  private echoImageData: ImageData;
  private echoPixels: Uint32Array;
  private echoSource: CanvasSource | null = null;
  private echoTexture: Texture | null = null;
  private echoWhiteCanvas: HTMLCanvasElement;
  private echoWhiteCtx: CanvasRenderingContext2D;
  private echoWhiteImageData: ImageData;
  private echoWhitePixels: Uint32Array;
  private echoWhiteSource: CanvasSource | null = null;
  private echoWhiteTexture: Texture | null = null;
  private echoSprites: Sprite[] = [];
  private flashGfx: Graphics | null = null;
  private touchAnchorGfx: Graphics | null = null;
  private touchThumbGfx: Graphics | null = null;
  // Sub-buffer compacto para el minijefe procedural "El Arrastrado"
  private mbCanvas: HTMLCanvasElement;
  private mbCtx: CanvasRenderingContext2D;
  private mbImageData: ImageData;
  private mbPixels: Uint32Array;
  private mbField: Float32Array;
  private mbDirtyMinX = 0;
  private mbDirtyMaxX = MB_BUF_SIZE - 1;
  private mbDirtyMinY = 0;
  private mbDirtyMaxY = MB_BUF_SIZE - 1;
  private mbPrevDirtyMinX = 0;
  private mbPrevDirtyMaxX = MB_BUF_SIZE - 1;
  private mbPrevDirtyMinY = 0;
  private mbPrevDirtyMaxY = MB_BUF_SIZE - 1;
  private mbUploadTick = 0;
  private mbWasAlive = false;
  private mbBodyLayer: Container | null = null;
  private mbShadowGfx: Graphics | null = null;
  private mbBodySource: CanvasSource | null = null;
  private mbBodyTexture: Texture | null = null;
  private mbBodySprite: Sprite | null = null;
  private mbInkGfx: Graphics | null = null;
  private mbFxLayer: Container | null = null;
  private mbFxGfx: Graphics | null = null;

  constructor() {
    this.heroCanvas = document.createElement('canvas');
    this.heroCanvas.width = HERO_BUF_SIZE;
    this.heroCanvas.height = HERO_BUF_SIZE;
    const hCtx = this.heroCanvas.getContext('2d', { alpha: true });
    if (!hCtx) {
      throw new Error('No se pudo inicializar el buffer de la criatura.');
    }
    this.heroCtx = hCtx;
    this.heroImageData = hCtx.createImageData(HERO_BUF_SIZE, HERO_BUF_SIZE);
    this.pixels = new Uint32Array(this.heroImageData.data.buffer);
    this.field = new Float32Array(HERO_BUF_SIZE * HERO_BUF_SIZE);
    this.ringLut = new Float32Array(RING_LUT_SIZE);
    this.ringPoly = new Array<number>(RING_MASK_VERTS * 2).fill(0);
    this.tempRingPolys = Array.from(
      { length: LIGHT_RING_POOL_SIZE },
      () => new Array<number>(TEMP_RING_VERTS * 2).fill(0)
    );

    // Buffers compactos 64x64 para el Eco gemelo (clon exacto de Umbra + silueta blanca de destello)
    this.echoCanvas = document.createElement('canvas');
    this.echoCanvas.width = ECHO_BUF_SIZE;
    this.echoCanvas.height = ECHO_BUF_SIZE;
    const eCtx = this.echoCanvas.getContext('2d', { alpha: true });
    if (!eCtx) throw new Error('No se pudo inicializar el buffer de eco gemelo.');
    this.echoCtx = eCtx;
    this.echoImageData = eCtx.createImageData(ECHO_BUF_SIZE, ECHO_BUF_SIZE);
    this.echoPixels = new Uint32Array(this.echoImageData.data.buffer);

    this.echoWhiteCanvas = document.createElement('canvas');
    this.echoWhiteCanvas.width = ECHO_BUF_SIZE;
    this.echoWhiteCanvas.height = ECHO_BUF_SIZE;
    const ewCtx = this.echoWhiteCanvas.getContext('2d', { alpha: true });
    if (!ewCtx) throw new Error('No se pudo inicializar el buffer blanco de eco gemelo.');
    this.echoWhiteCtx = ewCtx;
    this.echoWhiteImageData = ewCtx.createImageData(ECHO_BUF_SIZE, ECHO_BUF_SIZE);
    this.echoWhitePixels = new Uint32Array(this.echoWhiteImageData.data.buffer);

    this.mbCanvas = document.createElement('canvas');
    this.mbCanvas.width = MB_BUF_SIZE;
    this.mbCanvas.height = MB_BUF_SIZE;
    const mbCtx = this.mbCanvas.getContext('2d', { alpha: true });
    if (!mbCtx) throw new Error('No se pudo inicializar el buffer del minijefe.');
    this.mbCtx = mbCtx;
    this.mbImageData = mbCtx.createImageData(MB_BUF_SIZE, MB_BUF_SIZE);
    this.mbPixels = new Uint32Array(this.mbImageData.data.buffer);
    this.mbField = new Float32Array(MB_BUF_SIZE * MB_BUF_SIZE);
  }

  async init(container: HTMLElement): Promise<void> {
    const app = new Application();
    const rawDpr = window.devicePixelRatio || 1;
    const isTouchMobile =
      typeof window.matchMedia === 'function'
        ? window.matchMedia('(pointer: coarse)').matches
        : navigator.maxTouchPoints > 0;
    this.nativeResolution = isTouchMobile ? Math.min(rawDpr, 1.25) : Math.min(rawDpr, 2);
    await app.init({
      background: '#060607',
      antialias: false,
      resolution: this.nativeResolution,
      autoDensity: true,
      autoStart: false,
      resizeTo: container,
      preference: 'webgl',
    });
    if (this.destroyed) {
      app.destroy(true, { children: true, texture: false });
      return;
    }
    app.ticker.stop();

    app.canvas.style.width = '100%';
    app.canvas.style.height = '100%';
    app.canvas.style.touchAction = 'none';
    container.appendChild(app.canvas);
    this.app = app;

    // Instrumentación mínima de draw calls / triángulos WebGL (cero GC por frame)
    const rAny = app.renderer as unknown as {
      gl?: WebGLRenderingContext | WebGL2RenderingContext;
    };
    const gl = rAny.gl;
    if (gl && !this.instGlCounters) {
      this.instGlCounters = true;
      const origDrawElements = gl.drawElements.bind(gl);
      gl.drawElements = (mode: number, count: number, type: number, offset: number) => {
        this.glDrawCalls++;
        if (mode === 4) this.glTriangles += (count / 3) | 0;
        origDrawElements(mode, count, type, offset);
      };
      const origDrawArrays = gl.drawArrays.bind(gl);
      gl.drawArrays = (mode: number, first: number, count: number) => {
        this.glDrawCalls++;
        if (mode === 4) this.glTriangles += (count / 3) | 0;
        origDrawArrays(mode, first, count);
      };
      if ('drawElementsInstanced' in gl) {
        const gl2 = gl as WebGL2RenderingContext;
        const origDrawElInst = gl2.drawElementsInstanced.bind(gl2);
        gl2.drawElementsInstanced = (
          mode: number,
          count: number,
          type: number,
          offset: number,
          instanceCount: number
        ) => {
          this.glDrawCalls++;
          if (mode === 4) this.glTriangles += ((count / 3) | 0) * instanceCount;
          origDrawElInst(mode, count, type, offset, instanceCount);
        };
      }
      if ('drawArraysInstanced' in gl) {
        const gl2 = gl as WebGL2RenderingContext;
        const origDrawArrInst = gl2.drawArraysInstanced.bind(gl2);
        gl2.drawArraysInstanced = (
          mode: number,
          first: number,
          count: number,
          instanceCount: number
        ) => {
          this.glDrawCalls++;
          if (mode === 4) this.glTriangles += ((count / 3) | 0) * instanceCount;
          origDrawArrInst(mode, first, count, instanceCount);
        };
      }
    }

    // Atlas GPU: suelo/manchas + enemigos/proyectiles + textura radial de falso bloom (1 sola vez)
    const floorAtlas = new FloorAtlas((customTex) => {
      if (this.destroyed || !this.boneGrainTile) return;
      this.boneGrainTile.texture = customTex;
      // 1024 * 0.18 ≈ 184 px lógicos por mosaico (misma escala en mundo, 4x más detalle)
      this.boneGrainTile.tileScale.set(0.18, 0.18);
    });
    this.floorAtlas = floorAtlas;
    const atlas = new GameAtlas();
    this.atlas = atlas;
    const bossAtlas = new BossAtlas();
    this.bossAtlas = bossAtlas;

    // Halo radial píxel duro con tramado Bayer 4x4 (scaleMode 'nearest' — cero blur suave)
    const glowCanvas = document.createElement('canvas');
    glowCanvas.width = GLOW_TEX_SIZE;
    glowCanvas.height = GLOW_TEX_SIZE;
    const gCtx = glowCanvas.getContext('2d');
    if (gCtx) {
      const bayer4 = [
        0, 8, 2, 10,
        12, 4, 14, 6,
        3, 11, 1, 9,
        15, 7, 13, 5,
      ];
      const img = gCtx.createImageData(GLOW_TEX_SIZE, GLOW_TEX_SIZE);
      const px = new Uint32Array(img.data.buffer);
      const half = GLOW_TEX_SIZE * 0.5;
      for (let y = 0; y < GLOW_TEX_SIZE; y++) {
        for (let x = 0; x < GLOW_TEX_SIZE; x++) {
          const dx = (x + 0.5 - half) / half;
          const dy = (y + 0.5 - half) / half;
          const d = Math.sqrt(dx * dx + dy * dy);
          if (d >= 1.0) continue;
          const fall = Math.pow(1.0 - d, 1.85);
          const threshold = (bayer4[(y & 3) * 4 + (x & 3)] + 0.5) / 16.0;
          if (fall > threshold) {
            px[y * GLOW_TEX_SIZE + x] = 0xfff6fcff; // blanco hueso sólido en ABGR
          }
        }
      }
      gCtx.putImageData(img, 0, 0);
    }
    this.glowSource = new CanvasSource({
      resource: glowCanvas,
      scaleMode: 'nearest',
    });
    const glowTex = new Texture({ source: this.glowSource });
    this.glowTexture = glowTex;

    // 1. Ojos estéticos vigilando desde la oscuridad (detrás del aro de luz)
    const voidEyesGfx = new Graphics();
    app.stage.addChild(voidEyesGfx);
    this.voidEyesGfx = voidEyesGfx;

    // 2. Borde punteado 1-bit de respaldo (solo aros temporales o mientras carga la pincelada)
    const rimStippleGfx = new Graphics();
    app.stage.addChild(rimStippleGfx);
    this.rimStippleGfx = rimStippleGfx;

    // 3. Máscara stencil GPU dinámica para todo lo iluminado
    const lightMaskGfx = new Graphics();
    app.stage.addChild(lightMaskGfx);
    this.lightMaskGfx = lightMaskGfx;

    const litWorld = new Container();
    litWorld.mask = lightMaskGfx;
    app.stage.addChild(litWorld);
    this.litWorldContainer = litWorld;

    // 3a. Suelo sumi-e bloqueado al mundo (TilingSprite GPU, listo en el primer frame gracias a la precarga)
    const boneGrainTile = new TilingSprite({
      texture: floorAtlas.getActiveFloorTexture(),
      width: BONE_TILE_SPAN,
      height: BONE_TILE_SPAN,
    });
    if (floorAtlas.hasCustomFloor) {
      boneGrainTile.tileScale.set(0.18, 0.18);
    }
    boneGrainTile.anchor.set(0.5, 0.5);
    litWorld.addChild(boneGrainTile);
    this.boneGrainTile = boneGrainTile;

    // 3a2. Degradado radial muy sutil dentro del aro de luz sólido (centro levemente más claro, borde un poco más hondo)
    const shadeSize = 128;
    const shadeCanvas = document.createElement('canvas');
    shadeCanvas.width = shadeSize;
    shadeCanvas.height = shadeSize;
    const sCtx = shadeCanvas.getContext('2d');
    if (sCtx) {
      const half = shadeSize * 0.5;
      sCtx.clearRect(0, 0, shadeSize, shadeSize);
      const grad = sCtx.createRadialGradient(half, half, 0, half, half, half);
      grad.addColorStop(0.0, 'rgba(255, 252, 245, 0.14)');
      grad.addColorStop(0.32, 'rgba(255, 252, 245, 0.04)');
      grad.addColorStop(0.56, 'rgba(10, 10, 11, 0.06)');
      grad.addColorStop(0.78, 'rgba(8, 8, 9, 0.22)');
      grad.addColorStop(0.88, 'rgba(6, 6, 7, 0.26)');
      grad.addColorStop(0.95, 'rgba(6, 6, 7, 0.08)');
      grad.addColorStop(1.0, 'rgba(6, 6, 7, 0.0)');
      sCtx.fillStyle = grad;
      sCtx.fillRect(0, 0, shadeSize, shadeSize);
    }
    this.ringShadeSource = new CanvasSource({
      resource: shadeCanvas,
      scaleMode: 'linear',
    });
    const ringShadeTex = new Texture({ source: this.ringShadeSource });
    this.ringShadeTexture = ringShadeTex;
    const ringShadeSprite = new Sprite(ringShadeTex);
    ringShadeSprite.anchor.set(0.5, 0.5);
    ringShadeSprite.position.set(0, 0);
    litWorld.addChild(ringShadeSprite);
    this.ringShadeSprite = ringShadeSprite;
    const ringShadeCutoutFilter = new RimCutoutFilter(10.0, 12.0);
    this.ringShadeCutoutFilter = ringShadeCutoutFilter;
    this.ringShadeFilterArr = [ringShadeCutoutFilter];

    // 3b. Piscina de manchas secas en GPU (160 sprites)
    const stainsLayer = new Container();
    litWorld.addChild(stainsLayer);
    this.stainsLayer = stainsLayer;

    // 3b2. Malla circular de tinta negra sumi-e dentro del aro iluminado (cerdas entrando hacia el suelo)
    const rimIndices = new Uint32Array(RIM_MESH_SEGS * 6);
    for (let i = 0; i < RIM_MESH_SEGS; i++) {
      const v0 = i * 2;
      const ii = i * 6;
      rimIndices[ii] = v0;
      rimIndices[ii + 1] = v0 + 1;
      rimIndices[ii + 2] = v0 + 2;
      rimIndices[ii + 3] = v0 + 1;
      rimIndices[ii + 4] = v0 + 3;
      rimIndices[ii + 5] = v0 + 2;
      const u = (i / RIM_MESH_SEGS) * RIM_MESH_UV_REPEATS;
      this.rimBrushUvs[i * 4] = u;
      this.rimBrushUvs[i * 4 + 1] = 1; // v=1: base firme pegada al borde exterior oscuro
      this.rimBrushUvs[i * 4 + 2] = u;
      this.rimBrushUvs[i * 4 + 3] = 0; // v=0: crestas y salpicaduras mordiendo el suelo iluminado
    }
    this.rimBrushUvs[RIM_MESH_SEGS * 4] = RIM_MESH_UV_REPEATS;
    this.rimBrushUvs[RIM_MESH_SEGS * 4 + 1] = 1;
    this.rimBrushUvs[RIM_MESH_SEGS * 4 + 2] = RIM_MESH_UV_REPEATS;
    this.rimBrushUvs[RIM_MESH_SEGS * 4 + 3] = 0;

    const rimBrushGeom = new MeshGeometry({
      positions: this.rimBrushPositions,
      uvs: this.rimBrushUvs,
      indices: rimIndices,
    });
    const attachRimTexture = (canvas: HTMLCanvasElement) => {
      if (this.destroyed || this.rimBrushActive) return;
      const source = new CanvasSource({
        resource: canvas,
        scaleMode: 'linear',
        addressMode: 'repeat',
      });
      const tex = new Texture({ source });
      this.rimBrushSource = source;
      this.rimBrushTexture = tex;
      if (this.rimBrushMesh) {
        this.rimBrushMesh.texture = tex;
        this.rimBrushMesh.visible = true;
      }
      this.rimBrushActive = true;
    };

    const cachedRim = getCachedRimCanvas();
    let initialRimTex = Texture.EMPTY;
    if (cachedRim) {
      const source = new CanvasSource({
        resource: cachedRim,
        scaleMode: 'linear',
        addressMode: 'repeat',
      });
      const tex = new Texture({ source });
      this.rimBrushSource = source;
      this.rimBrushTexture = tex;
      initialRimTex = tex;
      this.rimBrushActive = true;
    }

    const rimBrushMesh = new Mesh({
      geometry: rimBrushGeom,
      texture: initialRimTex,
    });
    rimBrushMesh.visible = this.rimBrushActive;
    rimBrushMesh.alpha = 1;
    litWorld.addChild(rimBrushMesh);
    this.rimBrushGeom = rimBrushGeom;
    this.rimBrushMesh = rimBrushMesh;
    const rimBrushCutoutFilter = new RimCutoutFilter(2.5, 2.0);
    this.rimBrushCutoutFilter = rimBrushCutoutFilter;
    this.rimBrushFilterArr = [rimBrushCutoutFilter];

    if (!this.rimBrushActive) {
      startRimBrushPreload(attachRimTexture);
    }
    const defaultStainTex = floorAtlas.getStainTexture(0, 0);
    this.stainSprites = new Array<Sprite>(STAIN_POOL_SIZE);
    for (let i = 0; i < STAIN_POOL_SIZE; i++) {
      const ss = new Sprite(defaultStainTex);
      ss.anchor.set(0.5, 0.5);
      ss.visible = false;
      stainsLayer.addChild(ss);
      this.stainSprites[i] = ss;
    }

    // 3c. Ondas de pulso y huellas sutiles en GPU
    const fxGfx = new Graphics();
    litWorld.addChild(fxGfx);
    this.fxGfx = fxGfx;

    // 3c2. Rueda del Bagua (sello ritual en el suelo dentro del aro de luz, bajo Umbra y enemigos)
    const baguaLayer = new Container();
    baguaLayer.visible = false;
    litWorld.addChild(baguaLayer);
    this.baguaLayer = baguaLayer;

    const baguaRingGfx = new Graphics();
    baguaRingGfx.visible = false;
    baguaLayer.addChild(baguaRingGfx);
    this.baguaRingGfx = baguaRingGfx;

    const baguaPrevSprite = new Sprite(Texture.EMPTY);
    baguaPrevSprite.anchor.set(0.5, 0.5);
    baguaPrevSprite.visible = false;
    baguaLayer.addChild(baguaPrevSprite);
    this.baguaPrevSprite = baguaPrevSprite;

    const baguaCurrSprite = new Sprite(Texture.EMPTY);
    baguaCurrSprite.anchor.set(0.5, 0.5);
    baguaCurrSprite.visible = false;
    baguaLayer.addChild(baguaCurrSprite);
    this.baguaCurrSprite = baguaCurrSprite;

    const attachBaguaTextures = (imgs: ReadonlyArray<HTMLImageElement | null>) => {
      if (this.destroyed || this.baguaTexturesReady) return;
      let any = false;
      for (let i = 0; i < 5; i++) {
        const img = imgs[i];
        if (!img || img.naturalWidth <= 0) continue;
        this.baguaTextures[i] = Texture.from(img);
        any = true;
      }
      if (any) this.baguaTexturesReady = true;
    };
    const cachedBagua = getCachedBaguaImages();
    if (cachedBagua.some((img) => img !== null)) {
      attachBaguaTextures(cachedBagua);
    } else {
      startBaguaSpritesPreload(attachBaguaTextures);
    }

    // 3d. Surco circular y sombra del coloso en el suelo (dentro del aro de luz)
    const bossFloorGfx = new Graphics();
    litWorld.addChild(bossFloorGfx);
    this.bossFloorGfx = bossFloorGfx;

    // 3e. Horda masiva y proyectiles rebotando (1 atlas compartido en GPU) + falso bloom aditivo en balas
    const projGlowLayer = new Container();
    litWorld.addChild(projGlowLayer);
    this.projGlowLayer = projGlowLayer;

    this.projGlowSprites = new Array<Sprite>(PROJECTILE_POOL_SIZE);
    for (let i = 0; i < PROJECTILE_POOL_SIZE; i++) {
      const pg = new Sprite(glowTex);
      pg.anchor.set(0.5, 0.5);
      pg.blendMode = 'add';
      pg.visible = false;
      projGlowLayer.addChild(pg);
      this.projGlowSprites[i] = pg;
    }

    const hordeLayer = new Container();
    litWorld.addChild(hordeLayer);
    this.hordeLayer = hordeLayer;

    const defaultEnemyTex = atlas.getEnemyTexture(0, 0, 0);
    this.enemySprites = new Array<Sprite>(ENEMY_POOL_SIZE);
    for (let i = 0; i < ENEMY_POOL_SIZE; i++) {
      const es = new Sprite(defaultEnemyTex);
      es.anchor.set(0.5, 0.5);
      es.visible = false;
      hordeLayer.addChild(es);
      this.enemySprites[i] = es;
    }

    const defaultSegTex = atlas.getEnemyTexture(ATLAS_WORM_MID_COL, 0, 0);
    this.wormExtraSprites = new Array<Sprite>(WORM_EXTRA_POOL_SIZE);
    for (let i = 0; i < WORM_EXTRA_POOL_SIZE; i++) {
      const ws = new Sprite(defaultSegTex);
      ws.anchor.set(0.5, 0.5);
      ws.visible = false;
      hordeLayer.addChild(ws);
      this.wormExtraSprites[i] = ws;
    }

    const defaultDeathTex = atlas.getDeathTexture(0, 0);
    this.deathSprites = new Array<Sprite>(DEATH_POOL_SIZE);
    for (let i = 0; i < DEATH_POOL_SIZE; i++) {
      const ds = new Sprite(defaultDeathTex);
      ds.anchor.set(0.5, 0.5);
      ds.visible = false;
      hordeLayer.addChild(ds);
      this.deathSprites[i] = ds;
    }

    const defaultProjTex = atlas.getProjectileTexture(false, 0);
    this.projSprites = new Array<Sprite>(PROJECTILE_POOL_SIZE);
    for (let i = 0; i < PROJECTILE_POOL_SIZE; i++) {
      const ps = new Sprite(defaultProjTex);
      ps.anchor.set(0.58, 0.5);
      ps.visible = false;
      hordeLayer.addChild(ps);
      this.projSprites[i] = ps;
    }

    // 3f. Disparos blancos emisivos y sus halos POR ENCIMA del aro negro (sin máscara)
    const brightProjGlowLayer = new Container();
    app.stage.addChild(brightProjGlowLayer);
    this.brightProjGlowLayer = brightProjGlowLayer;

    this.brightProjGlowSprites = new Array<Sprite>(PROJECTILE_POOL_SIZE);
    for (let i = 0; i < PROJECTILE_POOL_SIZE; i++) {
      const bpg = new Sprite(glowTex);
      bpg.anchor.set(0.5, 0.5);
      bpg.blendMode = 'add';
      bpg.visible = false;
      brightProjGlowLayer.addChild(bpg);
      this.brightProjGlowSprites[i] = bpg;
    }

    const brightProjLayer = new Container();
    app.stage.addChild(brightProjLayer);
    this.brightProjLayer = brightProjLayer;

    const defaultWhiteProjTex = atlas.getProjectileTexture(false, 0, true);
    this.brightProjSprites = new Array<Sprite>(PROJECTILE_POOL_SIZE);
    for (let i = 0; i < PROJECTILE_POOL_SIZE; i++) {
      const bps = new Sprite(defaultWhiteProjTex);
      bps.anchor.set(0.58, 0.5);
      bps.visible = false;
      brightProjLayer.addChild(bps);
      this.brightProjSprites[i] = bps;
    }

    // 4. Presas de luz: dentro de litWorld para quedar tapadas por la oscuridad fuera del aro
    const preyGfx = new Graphics();
    litWorld.addChild(preyGfx);
    this.preyGfx = preyGfx;

    // 4a2. Cuerpo metaball, cola y brazos IK del minijefe dentro de la máscara de luz (emerge de la sombra)
    const mbBodyLayer = new Container();
    mbBodyLayer.visible = false;
    litWorld.addChild(mbBodyLayer);
    this.mbBodyLayer = mbBodyLayer;

    const mbShadowGfx = new Graphics();
    mbBodyLayer.addChild(mbShadowGfx);
    this.mbShadowGfx = mbShadowGfx;

    this.mbBodySource = new CanvasSource({
      resource: this.mbCanvas,
      scaleMode: 'linear',
    });
    const mbBodyTex = new Texture({ source: this.mbBodySource });
    this.mbBodyTexture = mbBodyTex;
    const mbBodySprite = new Sprite(mbBodyTex);
    mbBodySprite.anchor.set(0.5, 0.5);
    mbBodyLayer.addChild(mbBodySprite);
    this.mbBodySprite = mbBodySprite;

    const mbInkGfx = new Graphics();
    mbBodyLayer.addChild(mbInkGfx);
    this.mbInkGfx = mbInkGfx;

    // 4b. Sombra orgánica del coloso con texturas pre-difuminadas (cero BlurFilter por frame en GPU)
    const bossShadowLayer = new Container();
    bossShadowLayer.visible = false;
    bossShadowLayer.position.set(8, 12);
    bossShadowLayer.alpha = 0.44;
    litWorld.addChild(bossShadowLayer);
    this.bossShadowLayer = bossShadowLayer;

    const bossDustGfx = new Graphics();
    bossDustGfx.visible = false;
    litWorld.addChild(bossDustGfx);
    this.bossDustGfx = bossDustGfx;

    // 4b2. Coloso blanco SOBRE la oscuridad exterior, atenuado dinámicamente por distancia al aro
    const bossLayer = new Container();
    bossLayer.visible = false;
    app.stage.addChild(bossLayer);
    this.bossLayer = bossLayer;

    // 4b3. Ojos blancos enfermizos, boca carmesí y rayo rojo del minijefe SOBRE la oscuridad
    const mbFxLayer = new Container();
    mbFxLayer.visible = false;
    app.stage.addChild(mbFxLayer);
    this.mbFxLayer = mbFxLayer;

    const mbFxGfx = new Graphics();
    mbFxLayer.addChild(mbFxGfx);
    this.mbFxGfx = mbFxGfx;

    const bossVisualGroup = new Container();
    const bossLightFilter = new BossLightFilter();
    bossVisualGroup.filters = [bossLightFilter];
    bossLayer.addChild(bossVisualGroup);
    this.bossVisualGroup = bossVisualGroup;
    this.bossLightFilter = bossLightFilter;

    const uvs = new Float32Array(BOSS_MESH_NODES * 4);
    const indices = new Uint32Array((BOSS_MESH_NODES - 1) * 6);
    let accumDist = 0;
    for (let m = 0; m < BOSS_MESH_NODES; m++) {
      if (m === 1) accumDist += Math.max(8, BOSS_SEG_SPACING - BOSS_NECK_OFFSET);
      else if (m === BOSS_MESH_NODES - 1) accumDist += BOSS_TAIL_CAP_LEN;
      else if (m > 1) accumDist += BOSS_SEG_SPACING;
      const u = accumDist / BOSS_RIBBON_TILE_WORLD_LEN;
      uvs[m * 4] = u;
      uvs[m * 4 + 1] = 0;
      uvs[m * 4 + 2] = u;
      uvs[m * 4 + 3] = 1;
      if (m < BOSS_MESH_NODES - 1) {
        const v0 = m * 2;
        const ii = m * 6;
        indices[ii] = v0;
        indices[ii + 1] = v0 + 1;
        indices[ii + 2] = v0 + 2;
        indices[ii + 3] = v0 + 1;
        indices[ii + 4] = v0 + 3;
        indices[ii + 5] = v0 + 2;
      }
    }
    const bossMeshGeom = new MeshGeometry({
      positions: this.bossMeshPositions,
      uvs,
      indices,
    });

    const atlasBodyShadow = this.bakeSoftShadowTexture(
      bossAtlas.ribbonSource.resource as HTMLCanvasElement,
      0.25,
      3,
      true
    );
    this.bossShadowBodySource = atlasBodyShadow.source;
    this.bossShadowBodyTex = atlasBodyShadow.texture;

    const atlasHeadShadow = this.bakeSoftShadowTexture(
      bossAtlas.headSource.resource as HTMLCanvasElement,
      0.45,
      4,
      false,
      0,
      0,
      256,
      256
    );
    this.bossShadowHeadSource = atlasHeadShadow.source;
    this.bossShadowHeadTex = atlasHeadShadow.texture;

    const bossShadowBodyMesh = new Mesh({
      geometry: bossMeshGeom,
      texture: atlasBodyShadow.texture,
    });
    this.bossShadowBodyMesh = bossShadowBodyMesh;
    bossShadowLayer.addChild(bossShadowBodyMesh);

    const bossShadowTailSprite = new Sprite(Texture.EMPTY);
    bossShadowTailSprite.anchor.set(0.95, 0.5);
    bossShadowTailSprite.visible = false;
    this.bossShadowTailSprite = bossShadowTailSprite;
    bossShadowLayer.addChild(bossShadowTailSprite);

    const bossShadowHeadSprite = new Sprite(atlasHeadShadow.texture);
    bossShadowHeadSprite.anchor.set(0.5, 0.5);
    bossShadowHeadSprite.visible = false;
    this.bossShadowHeadSprite = bossShadowHeadSprite;
    bossShadowLayer.addChild(bossShadowHeadSprite);

    const bossBodyMesh = new Mesh({
      geometry: bossMeshGeom,
      texture: bossAtlas.bodyRibbonTexture,
    });
    this.bossMeshGeom = bossMeshGeom;
    this.bossBodyMesh = bossBodyMesh;
    bossVisualGroup.addChild(bossBodyMesh);

    const bossWeakSpotGfx = new Graphics();
    this.bossWeakSpotGfx = bossWeakSpotGfx;
    bossVisualGroup.addChild(bossWeakSpotGfx);

    const bossTailSprite = new Sprite(Texture.EMPTY);
    bossTailSprite.anchor.set(0.95, 0.5);
    bossTailSprite.visible = false;
    this.bossTailSprite = bossTailSprite;
    bossVisualGroup.addChild(bossTailSprite);

    const bossHeadSprite = new Sprite(bossAtlas.headTexture);
    bossHeadSprite.anchor.set(0.5, 0.5);
    bossHeadSprite.visible = false;
    this.bossHeadSprite = bossHeadSprite;
    bossVisualGroup.addChild(bossHeadSprite);

    // Iris sin oscurecer por BossLightFilter: se intuye brillando en el vacío dentro de la cuenca
    const bossEyeSprite = new Sprite(bossAtlas.eyeSlitTexture);
    bossEyeSprite.anchor.set(0.5, 0.5);
    bossEyeSprite.visible = false;
    this.bossEyeSprite = bossEyeSprite;
    bossLayer.addChild(bossEyeSprite);

    const attachCustomBoss = (assets: CustomBossAssets) => {
      if (this.destroyed || this.customBossActive) return;

      const bodySrc = new CanvasSource({
        resource: assets.bodyCanvas,
        scaleMode: 'linear',
        addressModeU: 'repeat',
        addressModeV: 'clamp-to-edge',
      });
      const bodyTex = new Texture({ source: bodySrc });

      const headSrc = new CanvasSource({
        resource: assets.headCanvas,
        scaleMode: 'linear',
      });
      const headTex = new Texture({ source: headSrc });

      const tailSrc = new CanvasSource({
        resource: assets.tailCanvas,
        scaleMode: 'linear',
      });
      const tailTex = new Texture({ source: tailSrc });

      this.customBossBodySource = bodySrc;
      this.customBossBodyTex = bodyTex;
      this.customBossHeadSource = headSrc;
      this.customBossHeadTex = headTex;
      this.customBossTailSource = tailSrc;
      this.customBossTailTex = tailTex;

      this.customBossVHalf = assets.bodyVHalf;
      this.customBossHeadW = assets.headW;
      this.customBossHeadH = assets.headH;
      this.customBossEyeNormX = assets.eyeNormX;
      this.customBossEyeNormY = assets.eyeNormY;
      this.customBossEyeHalfW = assets.eyeHalfW;
      this.customBossEyeHalfH = assets.eyeHalfH;
      this.customBossTailW = assets.tailW;
      this.customBossTailH = assets.tailH;

      const bodyShadow = this.bakeSoftShadowTexture(assets.bodyCanvas, 0.25, 3, true);
      const headShadow = this.bakeSoftShadowTexture(assets.headCanvas, 0.35, 4, false);
      const tailShadow = this.bakeSoftShadowTexture(assets.tailCanvas, 0.35, 3, false);

      this.bossShadowBodyTex?.destroy(false);
      this.bossShadowBodySource?.destroy();
      this.bossShadowHeadTex?.destroy(false);
      this.bossShadowHeadSource?.destroy();
      this.bossShadowTailTex?.destroy(false);
      this.bossShadowTailSource?.destroy();

      this.bossShadowBodySource = bodyShadow.source;
      this.bossShadowBodyTex = bodyShadow.texture;
      this.bossShadowHeadSource = headShadow.source;
      this.bossShadowHeadTex = headShadow.texture;
      this.bossShadowTailSource = tailShadow.source;
      this.bossShadowTailTex = tailShadow.texture;

      if (this.bossBodyMesh) this.bossBodyMesh.texture = bodyTex;
      if (this.bossShadowBodyMesh) this.bossShadowBodyMesh.texture = bodyShadow.texture;
      if (this.bossHeadSprite) {
        this.bossHeadSprite.texture = headTex;
        this.bossHeadSprite.anchor.set(0.58, 0.5);
      }
      if (this.bossShadowHeadSprite) {
        this.bossShadowHeadSprite.texture = headShadow.texture;
        this.bossShadowHeadSprite.anchor.set(0.58, 0.5);
      }
      if (this.bossTailSprite) {
        this.bossTailSprite.texture = tailTex;
      }
      if (this.bossShadowTailSprite) {
        this.bossShadowTailSprite.texture = tailShadow.texture;
      }
      this.customBossActive = true;
    };

    const cachedBoss = getCachedBossAssets();
    if (cachedBoss) {
      attachCustomBoss(cachedBoss);
    } else {
      startBossSpritesPreload(attachCustomBoss);
    }

    // 4c. Ataques perimetrales del coloso (láseres telegrafiados de ramas + disparos blancos)
    const bossAttacksGfx = new Graphics();
    app.stage.addChild(bossAttacksGfx);
    this.bossAttacksGfx = bossAttacksGfx;

    // 4d. Efectos de mutaciones del Lote 1 (Rayo negro, Descarga neural, Pulso de sombra)
    const mutationFxGfx = new Graphics();
    app.stage.addChild(mutationFxGfx);
    this.mutationFxGfx = mutationFxGfx;

    // 4e. Clones de Eco gemelo (debajo de Umbra, usando exactamente su silueta suave sumi-e)
    this.echoSource = new CanvasSource({
      resource: this.echoCanvas,
      scaleMode: 'linear',
    });
    const echoTex = new Texture({ source: this.echoSource });
    this.echoTexture = echoTex;

    this.echoWhiteSource = new CanvasSource({
      resource: this.echoWhiteCanvas,
      scaleMode: 'linear',
    });
    const echoWhiteTex = new Texture({ source: this.echoWhiteSource });
    this.echoWhiteTexture = echoWhiteTex;

    this.echoSprites = new Array<Sprite>(MAX_ECHOES);
    for (let i = 0; i < MAX_ECHOES; i++) {
      const es = new Sprite(echoTex);
      es.anchor.set(0.5, 0.5);
      es.visible = false;
      app.stage.addChild(es);
      this.echoSprites[i] = es;
    }

    // 5. Capa de sombra de contacto + cuerpo metaball suave + trazo caligráfico GPU nítido (sumi-e)
    const heroShadowGfx = new Graphics();
    app.stage.addChild(heroShadowGfx);
    this.heroShadowGfx = heroShadowGfx;

    this.heroSource = new CanvasSource({
      resource: this.heroCanvas,
      scaleMode: 'linear',
    });
    const heroTex = new Texture({ source: this.heroSource });
    const heroSprite = new Sprite(heroTex);
    heroSprite.anchor.set(0.5, 0.5);
    app.stage.addChild(heroSprite);
    this.heroSprite = heroSprite;

    const heroInkGfx = new Graphics();
    app.stage.addChild(heroInkGfx);
    this.heroInkGfx = heroInkGfx;

    // 6. Destello rojo tinta GPU (1 rectángulo)
    const flashGfx = new Graphics();
    flashGfx.rect(0, 0, 1, 1).fill(HEX_INK_RED);
    flashGfx.visible = false;
    app.stage.addChild(flashGfx);
    this.flashGfx = flashGfx;

    // 7. Indicador táctil minimalista
    const anchorGfx = new Graphics();
    anchorGfx.circle(0, 0, 26).stroke({ width: 1.5, color: HEX_BONE, alpha: 0.22 });
    anchorGfx.visible = false;
    app.stage.addChild(anchorGfx);
    this.touchAnchorGfx = anchorGfx;

    const thumbGfx = new Graphics();
    thumbGfx.circle(0, 0, 8).fill({ color: HEX_BONE, alpha: 0.42 });
    thumbGfx.visible = false;
    app.stage.addChild(thumbGfx);
    this.touchThumbGfx = thumbGfx;

    // 8. Filtro único ultraligero de pantalla completa (aberración cromática en bordes, scanlines, grano, glitch en golpes)
    const postFilter = new DisfigurePostFilter();
    postFilter.resolution = app.renderer.resolution;
    this.postFilter = postFilter;
    this.postFilterArr = [postFilter];
    this.postFilterAttached = false;
    app.stage.filterArea = app.screen;
    app.stage.filters = null;

    // Consultar nombre real del chip GPU (si el navegador lo expone)
    try {
      const gl = (app.renderer as unknown as { gl?: WebGLRenderingContext }).gl;
      if (gl) {
        const dbgExt = gl.getExtension('WEBGL_debug_renderer_info');
        if (dbgExt) {
          const raw = gl.getParameter(dbgExt.UNMASKED_RENDERER_WEBGL);
          if (typeof raw === 'string' && raw.length > 0) {
            this.glRendererName = raw.slice(0, 64);
          }
        }
      }
    } catch {
      // Ignorar si la extensión no está disponible
    }

    this.resize(container.clientWidth, container.clientHeight);
  }

  resize(width: number, height: number): void {
    if (width <= 0 || height <= 0) return;

    const minSide = Math.min(width, height);
    const ringDiameter = (LIGHT_RING_RADIUS + 4) * 2;
    const baseScale = Math.max(1.0, (minSide * 0.88) / ringDiameter);

    this.viewportW = Math.round(width);
    this.viewportH = Math.round(height);
    this.baseScale = baseScale;
    this.scale = baseScale;
    this.updateLogicalBounds(baseScale);

    const cx = width * 0.5;
    const cy = height * 0.5;

    this.voidEyesGfx?.position.set(cx, cy);
    this.rimStippleGfx?.position.set(cx, cy);
    this.lightMaskGfx?.position.set(cx, cy);
    this.litWorldContainer?.position.set(cx, cy);
    this.brightProjGlowLayer?.position.set(cx, cy);
    this.brightProjLayer?.position.set(cx, cy);
    this.bossLayer?.position.set(cx, cy);
    this.mbFxLayer?.position.set(cx, cy);
    this.bossAttacksGfx?.position.set(cx, cy);
    this.mutationFxGfx?.position.set(cx, cy);
    this.heroShadowGfx?.position.set(cx, cy);
    this.heroInkGfx?.position.set(cx, cy);
    this.heroSprite?.position.set(cx, cy);

    this.applyScaleToLayers(baseScale);

    if (this.flashGfx) {
      this.flashGfx.scale.set(width, height);
    }
    if (this.app) {
      this.app.stage.filterArea = this.app.screen;
    }
  }

  private updateLogicalBounds(effScale: number): void {
    const safeScale = Math.max(0.25, effScale);
    this.bufW = Math.ceil(this.viewportW / safeScale);
    this.bufH = Math.ceil(this.viewportH / safeScale);
    this.halfW = this.bufW * 0.5;
    this.halfH = this.bufH * 0.5;
  }

  private applyScaleToLayers(effScale: number): void {
    this.voidEyesGfx?.scale.set(effScale, effScale);
    this.rimStippleGfx?.scale.set(effScale, effScale);
    this.lightMaskGfx?.scale.set(effScale, effScale);
    this.litWorldContainer?.scale.set(effScale, effScale);
    this.brightProjGlowLayer?.scale.set(effScale, effScale);
    this.brightProjLayer?.scale.set(effScale, effScale);
    this.bossLayer?.scale.set(effScale, effScale);
    this.mbFxLayer?.scale.set(effScale, effScale);
    this.bossAttacksGfx?.scale.set(effScale, effScale);
    this.mutationFxGfx?.scale.set(effScale, effScale);
    this.heroShadowGfx?.scale.set(effScale, effScale);
    this.heroInkGfx?.scale.set(effScale, effScale);
    this.heroSprite?.scale.set(effScale, effScale);
  }

  render(
    creature: Creature,
    prey: PreyPool,
    enemies: EnemyPool,
    projectiles: ProjectilePool,
    stains: StainPool,
    voidEyes: VoidEyePool,
    boss: ScarWormBoss,
    input: TouchInput,
    mutationFx?: MutationFxPool,
    waveAtmosphere = 0,
    miniboss?: CrawlMiniboss
  ): void {
    const tRender0 = performance.now();

    // 1. Zoom dinámico suave aplicado en GPU a todas las capas PixiJS
    const effScale = this.baseScale * creature.cameraZoom;
    this.scale = effScale;
    this.updateLogicalBounds(effScale);
    this.applyScaleToLayers(effScale);

    const t = creature.time;
    const isBossConvulsing = boss.deathSeqActive === 1 && boss.deathBlastDone === 0;
    const zoomComp = Math.min(2.25, 0.58 / Math.max(0.25, creature.cameraZoom));
    const shakeAmp = (isBossConvulsing ? 6.2 : 5.2) * zoomComp;
    const highFreq = isBossConvulsing || creature.shake > 0.45 ? 0.45 : 0.18;
    const shakeX =
      creature.shake > 0
        ? (Math.sin(t * 78) + Math.sin(t * 173) * highFreq) * creature.shake * shakeAmp
        : 0;
    const shakeY =
      creature.shake > 0
        ? (Math.cos(t * 67) + Math.cos(t * 191) * highFreq) * creature.shake * shakeAmp
        : 0;
    const camX = creature.camX + shakeX;
    const camY = creature.camY + shakeY;

    // 2. LUT angular del aro de luz + máscara stencil orgánica GPU (64 vértices)
    const speedPulse = (creature.speed / 72) * 0.85;
    const baseR = creature.ringRadius + Math.sin(t * 1.9) * 0.85 + speedPulse;
    const ringLut = this.ringLut;
    const ringPoly = this.ringPoly;
    const expandBurst = creature.ringExpandBurst;
    const expandSeed = creature.ringExpandSeed;
    const expandAmp = expandBurst > 0.005 ? expandBurst * expandBurst * 16.5 + Math.sin(expandBurst * Math.PI) * 5.5 : 0;
    const twoPiOverLut = (Math.PI * 2) / RING_LUT_SIZE;
    for (let i = 0; i < RING_LUT_SIZE; i++) {
      const a = i * twoPiOverLut;
      let r =
        baseR +
        Math.sin(a * 3 + t * 1.35) * 0.95 +
        Math.cos(a * 5 - t * 1.1) * 0.6 +
        Math.sin(a * 9 + t * 0.8) * 0.35;
      if (expandAmp > 0) {
        r +=
          (Math.sin(a * 3 + expandSeed + t * 13.5) * 0.52 +
            Math.cos(a * 5 - expandSeed * 1.3 - t * 18.0) * 0.38 +
            Math.sin(a * 7 + t * 22.5) * 0.24) *
          expandAmp;
      }
      ringLut[i] = r;
      if ((i & 1) === 0) {
        const vi = i;
        ringPoly[vi] = Math.round(Math.cos(a) * r);
        ringPoly[vi + 1] = Math.round(Math.sin(a) * r);
      }
    }

    if (this.lightMaskGfx) {
      const maskGfx = this.lightMaskGfx;
      maskGfx.clear();
      maskGfx.poly(ringPoly).fill(0xffffff);
      if (this.dbgShowTempRings && mutationFx && mutationFx.activeLightRingCount > 0) {
        const stepA = (Math.PI * 2) / TEMP_RING_VERTS;
        for (let i = 0; i < LIGHT_RING_POOL_SIZE; i++) {
          if (mutationFx.lightRingActive[i] === 0) continue;
          const r = mutationFx.lightRingRadius[i];
          if (r < 1.5) continue;
          const lx = mutationFx.lightRingX[i] - camX;
          const ly = mutationFx.lightRingY[i] - camY;
          if (
            Math.abs(lx) > this.halfW + r + 16 ||
            Math.abs(ly) > this.halfH + r + 16
          ) {
            continue;
          }
          const tempPoly = this.tempRingPolys[i];
          for (let v = 0; v < TEMP_RING_VERTS; v++) {
            const a = v * stepA;
            const wr =
              r +
              Math.sin(a * 3 + t * 2.1 + i * 1.7) * 0.75 +
              Math.cos(a * 5 - t * 1.5 + i) * 0.45;
            tempPoly[v * 2] = Math.round(lx + Math.cos(a) * wr);
            tempPoly[v * 2 + 1] = Math.round(ly + Math.sin(a) * wr);
          }
          maskGfx.poly(tempPoly).fill(0xffffff);
        }
      }
    }

    // 3. Malla circular de pincelada seca sumi-e + recorte en aros temporales + borde punteado
    this.updateRimBrushMesh(t, baseR);
    this.updateRimCutoutFilters(t, baseR, camX, camY, mutationFx);
    this.drawRimStipple(t, camX, camY, mutationFx);

    // 4. Suelo hueso bloqueado al mundo (GPU TilingSprite) + degradado radial ajustado al aro
    if (this.boneGrainTile) {
      this.boneGrainTile.tilePosition.set(-camX, -camY);
      if (waveAtmosphere > 0.005) {
        const wa = Math.min(1, waveAtmosphere);
        // Carmesí sutil de tinta/sangre seca que respeta el contraste con enemigos negros
        const r = Math.round(255 - wa * 22);
        const g = Math.round(255 - wa * 112);
        const b = Math.round(255 - wa * 116);
        this.boneGrainTile.tint = (r << 16) | (g << 8) | b;
      } else {
        this.boneGrainTile.tint = 0xffffff;
      }
    }
    if (this.ringShadeSprite) {
      const shadeScale = (baseR * 2.24) / 128;
      this.ringShadeSprite.scale.set(shadeScale, shadeScale);
      if (waveAtmosphere > 0.005) {
        const wa = Math.min(1, waveAtmosphere);
        const r = 255;
        const g = Math.round(255 - wa * 72);
        const b = Math.round(255 - wa * 78);
        this.ringShadeSprite.tint = (r << 16) | (g << 8) | b;
      } else {
        this.ringShadeSprite.tint = 0xffffff;
      }
    }

    // 5. Manchas secas (piscina de sprites GPU), ondas de pulso y huellas
    const tAfterMask = performance.now();
    this.lastMaskMs = tAfterMask - tRender0;
    this.updateStainSprites(stains, camX, camY, baseR, mutationFx);
    const tAfterStains = performance.now();
    this.lastStainsMs = tAfterStains - tAfterMask;
    this.drawFloorFx(creature, projectiles, enemies, camX, camY, t);
    const tAfterLight = performance.now();
    this.lastFloorFxMs = tAfterLight - tAfterStains;
    this.lastLightMs = tAfterLight - tRender0;

    // 6. Ojos del vacío, presas, jefe, minijefe, horda y mutaciones en GPU
    this.drawVoidEyes(voidEyes, creature.x, creature.y, camX, camY);
    const tAfterEyes = performance.now();
    this.lastVoidEyesMs = tAfterEyes - tAfterLight;

    this.drawPrey(prey, camX, camY, t, baseR);
    const tAfterPrey = performance.now();
    this.lastPreyMs = tAfterPrey - tAfterEyes;

    this.drawBoss(boss, creature.x, creature.y, camX, camY, t, baseR);
    const tAfterBoss = performance.now();
    this.lastBossMs = tAfterBoss - tAfterPrey;

    this.drawMiniboss(miniboss, camX, camY, t);
    const tAfterMiniboss = performance.now();
    this.lastMinibossMs = tAfterMiniboss - tAfterBoss;

    this.updateHordeSprites(enemies, projectiles, camX, camY, t, baseR, creature.getEdibleRatio(), mutationFx);
    const tAfterHorde = performance.now();
    this.lastHordeMs = tAfterHorde - tAfterMiniboss;

    if (mutationFx) {
      this.drawBaguaWheel(mutationFx, creature, camX, camY);
      this.drawMutationFx(mutationFx, creature, camX, camY, t);
    }
    const tAfterEntities = performance.now();
    this.lastMutFxMs = tAfterEntities - tAfterHorde;
    this.lastEntitiesMs = tAfterEntities - tAfterLight;

    // 7. Sub-buffer compacto transparente (256x256) SOLO para la criatura metaball + lenguas
    const tBeforeHero = performance.now();
    const heroPixels = this.pixels;
    const field = this.field;
    const hBufW = HERO_BUF_SIZE;
    const hBufH = HERO_BUF_SIZE;
    heroPixels.fill(0);
    if (this.fieldDirtyMaxY >= this.fieldDirtyMinY && this.fieldDirtyMaxX >= this.fieldDirtyMinX) {
      const fMinX = this.fieldDirtyMinX;
      const fMaxX = this.fieldDirtyMaxX;
      for (let py = this.fieldDirtyMinY; py <= this.fieldDirtyMaxY; py++) {
        const row = py * hBufW;
        field.fill(0, row + fMinX, row + fMaxX + 1);
      }
    }
    this.fieldDirtyMinX = hBufW;
    this.fieldDirtyMinY = hBufH;
    this.fieldDirtyMaxX = -1;
    this.fieldDirtyMaxY = -1;

    const hOffX = creature.x - HERO_BUF_HALF;
    const hOffY = creature.y - HERO_BUF_HALF;
    this.heroSprite?.position.set(
      this.viewportW * 0.5 + (creature.x - camX) * effScale,
      this.viewportH * 0.5 + (creature.y - camY) * effScale
    );

    const cx = HERO_BUF_HALF;
    const cy = HERO_BUF_HALF;
    const breath = Math.sin(creature.breathPhase) * 0.45;
    const coreR = 7.4 + breath + creature.coreBulge * 2.7;

    this.stampMetaball(cx, cy, coreR, 1.38);

    const jawGrowth = creature.abyssalTonguesRank * 0.9;
    const headX =
      cx + Math.cos(creature.heading) * (2.6 + jawGrowth * 0.65 + creature.squash * 5.0) + creature.jawReachX;
    const headY =
      cy + Math.sin(creature.heading) * (2.6 + jawGrowth * 0.65 + creature.squash * 5.0) + creature.jawReachY;
    this.stampMetaball(
      headX,
      headY,
      5.2 + jawGrowth - creature.squash * 1.4 + creature.jawBulge * 2.5,
      1.05
    );

    const ax = creature.abdX - hOffX;
    const ay = creature.abdY - hOffY;
    this.stampMetaball(
      ax,
      ay,
      5.6 - creature.squash * 1.1 + creature.abdBulge * 2.8,
      1.18
    );

    for (let i = 0; i < LOBE_COUNT; i++) {
      this.stampMetaball(
        creature.lobeWorldX[i] - hOffX,
        creature.lobeWorldY[i] - hOffY,
        creature.lobeCurrR[i],
        0.72
      );
    }

    const activeSatCount = creature.getActiveSatelliteCount();
    const volleyBoost = Math.min(0.9, creature.mutationRank * 0.06);
    for (let i = 0; i < activeSatCount; i++) {
      const regrow = creature.satRegrow[i];
      if (regrow < 0.15) continue;
      const swell = regrow < 1 ? 1 - (1 - regrow) * (1 - regrow) : 1;
      const windupBoost = i === creature.windupSat ? 1 + creature.windupProg * (0.48 + volleyBoost) : 1;
      const sx = creature.satX[i] - hOffX;
      const sy = creature.satY[i] - hOffY;
      this.stampMetaball(
        sx,
        sy,
        creature.satR[i] * swell * windupBoost,
        0.92 * swell * windupBoost
      );
      if (i === creature.windupSat) {
        const mx = cx + (sx - cx) * 0.55;
        const my = cy + (sy - cy) * 0.55;
        this.stampMetaball(mx, my, 1.55 * (1 - creature.windupProg * 0.3), 0.78);
      }
    }

    const activeTendrils = creature.getActiveTendrilCount();
    for (let ti = 0; ti < activeTendrils; ti++) {
      const base = ti * TENDRIL_NODES;
      this.stampMetaball(
        creature.tendrilX[base + 1] - hOffX,
        creature.tendrilY[base + 1] - hOffY,
        2.5,
        0.82
      );
      this.stampMetaball(
        creature.tendrilX[base + 2] - hOffX,
        creature.tendrilY[base + 2] - hOffY,
        1.7,
        0.7
      );
    }

    for (let i = 0; i < LEG_COUNT; i++) {
      const lx0 = creature.legAnchorX[i] - hOffX;
      const ly0 = creature.legAnchorY[i] - hOffY;
      const lkx = creature.legKneeX[i] - hOffX;
      const lky = creature.legKneeY[i] - hOffY;
      this.stampMetaball(
        lx0 + (lkx - lx0) * 0.35,
        ly0 + (lky - ly0) * 0.35,
        2.25,
        0.85
      );
    }

    // Volcar metaball con antialiasing suave y micro-textura de pincel seco en el borde
    const isHitBlink = creature.hitFlash > 0 && ((t * 40) | 0) % 2 === 0;
    const bodyRGB = creature.transcended
      ? COL_WORM_WHITE & 0x00ffffff
      : isHitBlink
        ? COL_BONE_RESIDUE & 0x00ffffff
        : COL_INK & 0x00ffffff;
    const bodyBound = 40;
    const minBX = Math.max(0, Math.floor(cx - bodyBound));
    const maxBX = Math.min(hBufW - 1, Math.ceil(cx + bodyBound));
    const minBY = Math.max(0, Math.floor(cy - bodyBound));
    const maxBY = Math.min(hBufH - 1, Math.ceil(cy + bodyBound));
    const bristleTick = (t * 8) | 0;

    for (let py = minBY; py <= maxBY; py++) {
      const rowOffset = py * hBufW;
      for (let px = minBX; px <= maxBX; px++) {
        const idx = rowOffset + px;
        const fv = field[idx];
        if (fv < 0.78) continue;
        // Pequeña variación orgánica en el umbral para simular cerdas/tinta viva (no plástico liso)
        const h = hash2i(px * 13 + bristleTick, py * 17);
        const edgeJitter = (((h & 15) / 15) - 0.5) * 0.14;
        const eff = fv + edgeJitter;
        if (eff <= 0.90) continue;
        let alpha: number;
        if (eff >= 1.12) {
          alpha = 255;
        } else {
          const u = (eff - 0.90) / 0.22;
          alpha = Math.min(255, Math.max(0, (u * u * (3 - 2 * u) * 255) | 0));
        }
        if (alpha > 8) {
          heroPixels[idx] = (alpha << 24) | bodyRGB;
        }
      }
    }

    const hx = creature.x - camX;
    const hy = creature.y - camY;
    const inkHex = creature.transcended
      ? HEX_WORM_WHITE
      : isHitBlink
        ? 0x4a4642
        : HEX_INK;
    const eyeHex = creature.transcended ? HEX_INK : 0xede6d8;
    const pupilHex = creature.transcended ? 0xede6d8 : HEX_INK;
    const boneTipHex = creature.transcended ? HEX_INK : 0xd8d1c2;

    // 7a. Sombra de contacto suave debajo de Umbra (lo asienta sobre el suelo sumi-e)
    const heroShadow = this.heroShadowGfx;
    if (heroShadow) {
      heroShadow.clear();
      const sOffX = 1.6;
      const sOffY = 3.2;
      const sR = Math.max(8, coreR * 1.45);
      heroShadow.ellipse(hx + sOffX, hy + sOffY, sR * 1.18, sR * 0.92).fill({ color: 0x050506, alpha: 0.20 });
      heroShadow.ellipse(hx + sOffX * 0.6, hy + sOffY * 0.6, sR * 0.85, sR * 0.68).fill({ color: 0x050506, alpha: 0.24 });
    }

    // 7b. Anatomía caligráfica nítida en GPU (patas IK afiladas, zarcillos, púas, 12 lenguas, partículas y ojos)
    const inkGfx = this.heroInkGfx;
    if (inkGfx) {
      inkGfx.clear();

      // Pequeñas hebras/cerdas sumi-e vivas alrededor de la silueta (look de tinta china animada)
      const wispCount = 9;
      for (let wi = 0; wi < wispCount; wi++) {
        const hw = hash2i(wi * 29, 41);
        const baseA = (wi / wispCount) * Math.PI * 2 + Math.sin(t * 2.2 + wi * 1.7) * 0.16;
        const wStart = coreR * 0.95;
        const wLen = 2.6 + ((hw & 7) / 7) * 3.0 + Math.sin(t * 6.5 + wi * 2.3) * 0.9;
        this.drawSumiTaper(
          inkGfx,
          hx + Math.cos(baseA) * wStart,
          hy + Math.sin(baseA) * wStart,
          hx + Math.cos(baseA + 0.12) * (wStart + wLen),
          hy + Math.sin(baseA + 0.12) * (wStart + wLen),
          1.3,
          0.18,
          inkHex,
          0.82
        );
      }

      // Patas IK procedurales: gruesas en la cadera, articulación en tinta, puntas afiladas como aguja
      const legNeedleBonus = creature.spindleLegsRank * 0.25;
      for (let i = 0; i < LEG_COUNT; i++) {
        const x0 = creature.legAnchorX[i] - camX;
        const y0 = creature.legAnchorY[i] - camY;
        const x1 = creature.legKneeX[i] - camX;
        const y1 = creature.legKneeY[i] - camY;
        const x2 = creature.legFootX[i] - camX;
        const y2 = creature.legFootY[i] - camY - creature.legLift[i] * 2.4;

        this.drawSumiTaper(inkGfx, x0, y0, x1, y1, 2.35 + legNeedleBonus, 1.3 + legNeedleBonus, inkHex, 1);
        this.drawSumiTaper(
          inkGfx,
          x1,
          y1,
          x2,
          y2,
          1.3 + legNeedleBonus,
          creature.spindleLegsRank > 0 ? 0.28 : 0.35,
          inkHex,
          1
        );
        inkGfx.circle(x1, y1, 1.35 + legNeedleBonus * 0.45).fill({ color: inkHex, alpha: 1 });
        if (creature.spindleLegsRank > 0) {
          inkGfx.circle(x2, y2, 0.95).fill({ color: boneTipHex, alpha: 0.95 });
        }
      }

      // Zarcillos Verlet traseros en cinta caligráfica continua
      for (let ti = 0; ti < activeTendrils; ti++) {
        const base = ti * TENDRIL_NODES;
        for (let n = 0; n < TENDRIL_NODES - 1; n++) {
          const x0 = creature.tendrilX[base + n] - camX;
          const y0 = creature.tendrilY[base + n] - camY;
          const x1 = creature.tendrilX[base + n + 1] - camX;
          const y1 = creature.tendrilY[base + n + 1] - camY;
          const r0 = Math.max(0.28, 2.15 * (1 - n / TENDRIL_NODES));
          const r1 = Math.max(0.18, 2.15 * (1 - (n + 1) / TENDRIL_NODES));
          this.drawSumiTaper(inkGfx, x0, y0, x1, y1, r0, r1, inkHex, 0.98);
        }
      }

      // Espasmo sombrío: púas curvas afiladas
      if (creature.frenzySpasmRank > 0) {
        const spikeCount = 3 + creature.frenzySpasmRank * 2;
        const spikeLen = 11.0 + creature.frenzySpasmRank * 1.5 + (creature.invulnTimer > 0 ? 2.8 : 0);
        for (let sp = 0; sp < spikeCount; sp++) {
          const sa = (sp / spikeCount) * Math.PI * 2 + t * 0.7;
          this.drawSumiTaper(
            inkGfx,
            hx + Math.cos(sa) * 5.8,
            hy + Math.sin(sa) * 5.8,
            hx + Math.cos(sa + 0.08) * spikeLen,
            hy + Math.sin(sa + 0.08) * spikeLen,
            1.35,
            0.16,
            inkHex,
            0.96
          );
        }
      }

      // Hilo viscoso estirándose al cargar disparo
      if (creature.windupSat !== -1) {
        const ws = creature.windupSat;
        this.drawSumiTaper(
          inkGfx,
          hx,
          hy,
          creature.satX[ws] - camX,
          creature.satY[ws] - camY,
          Math.max(0.55, 1.55 - creature.windupProg * 0.7),
          Math.max(0.35, 0.95 - creature.windupProg * 0.35),
          inkHex,
          0.95
        );
      }

      // Lenguas/zarcillos prensiles caligráficos (hasta 12 simultáneas)
      this.drawGrabTendrilsInk(inkGfx, creature, camX, camY, inkHex, boneTipHex);

      // Partículas de tinta flotantes suaves (gotas nítidas)
      const pt = creature.particles;
      for (let i = 0; i < pt.capacity; i++) {
        if (pt.active[i] === 0) continue;
        const sx = pt.x[i] - camX;
        const sy = pt.y[i] - camY;
        const lifeRatio = pt.life[i] / pt.maxLife[i];
        const rad = Math.max(0.55, pt.size[i] * (0.45 + lifeRatio * 0.65));
        inkGfx.circle(sx, sy, rad).fill({ color: inkHex, alpha: Math.min(0.95, 0.35 + lifeRatio * 0.65) });
      }

      // Ojo expresivo principal almendrado, micro-ojos y pupila móvil
      this.drawEyesInk(inkGfx, creature, hx, hy, eyeHex, pupilHex, boneTipHex);
    }

    const tBeforeUpload = performance.now();
    this.lastCreatureMs = tBeforeUpload - tBeforeHero;

    // Subir únicamente el rectángulo sucio (actual ∪ previo) en vez del lienzo entero 256×256
    const uMinX = Math.max(0, Math.min(this.fieldDirtyMinX, this.heroPrevDirtyMinX));
    const uMinY = Math.max(0, Math.min(this.fieldDirtyMinY, this.heroPrevDirtyMinY));
    const uMaxX = Math.min(HERO_BUF_SIZE - 1, Math.max(this.fieldDirtyMaxX, this.heroPrevDirtyMaxX));
    const uMaxY = Math.min(HERO_BUF_SIZE - 1, Math.max(this.fieldDirtyMaxY, this.heroPrevDirtyMaxY));
    if (uMaxX >= uMinX && uMaxY >= uMinY) {
      this.heroCtx.putImageData(
        this.heroImageData,
        0,
        0,
        uMinX,
        uMinY,
        uMaxX - uMinX + 1,
        uMaxY - uMinY + 1
      );
      if (this.heroSource && this.dbgShowHero) {
        this.heroSource.update();
      }
    }
    this.heroPrevDirtyMinX = this.fieldDirtyMinX;
    this.heroPrevDirtyMinY = this.fieldDirtyMinY;
    this.heroPrevDirtyMaxX = this.fieldDirtyMaxX;
    this.heroPrevDirtyMaxY = this.fieldDirtyMaxY;

    // 7c. Actualizar clones de Eco gemelo (reconstrucción de textura cada 2 frames para aliviar upl)
    const echoCount = mutationFx ? mutationFx.echoActiveCount : 0;
    if (echoCount > 0 && mutationFx && this.echoTexture && this.echoWhiteTexture) {
      let anyFlashing = false;
      for (let i = 0; i < echoCount; i++) {
        if (mutationFx.echoFlash[i] > 0.04) {
          anyFlashing = true;
          break;
        }
      }

      this.echoUploadTick = (this.echoUploadTick + 1) & 1;
      const shouldRebuildEcho = this.echoUploadTick === 0 || (anyFlashing && !this.echoPrevFlashing);
      this.echoPrevFlashing = anyFlashing;

      if (shouldRebuildEcho) {
        const hasSaw = creature.sawOrbitRank > 0;
        const sawIdx = Math.min(SAW_RADIUS_TABLE.length - 1, creature.sawOrbitRank);
        const cropR = hasSaw ? Math.min(28, Math.max(18, Math.round(SAW_RADIUS_TABLE[sawIdx] - mutationFx.sawBladeR - 2))) : ECHO_BUF_HALF;
        const cropRSq = cropR * cropR;
        const startX = HERO_BUF_HALF - ECHO_BUF_HALF;
        const startY = HERO_BUF_HALF - ECHO_BUF_HALF;

        const ePx = this.echoPixels;
        const ewPx = this.echoWhitePixels;
        const echoFlashRGB = (creature.transcended ? COL_INK : COL_WORM_WHITE) & 0x00ffffff;
        for (let ey = 0; ey < ECHO_BUF_SIZE; ey++) {
          const dy = ey - ECHO_BUF_HALF;
          const srcRow = (startY + ey) * HERO_BUF_SIZE + startX;
          const dstRow = ey * ECHO_BUF_SIZE;
          for (let ex = 0; ex < ECHO_BUF_SIZE; ex++) {
            const dx = ex - ECHO_BUF_HALF;
            if (hasSaw && dx * dx + dy * dy > cropRSq) {
              ePx[dstRow + ex] = 0;
              if (anyFlashing) ewPx[dstRow + ex] = 0;
              continue;
            }
            const c = heroPixels[srcRow + ex];
            ePx[dstRow + ex] = c;
            if (anyFlashing) {
              const a = c >>> 24;
              ewPx[dstRow + ex] = a > 12 ? (a << 24) | echoFlashRGB : 0;
            }
          }
        }

        this.echoCtx.putImageData(this.echoImageData, 0, 0);
        this.echoSource?.update();
        if (anyFlashing) {
          this.echoWhiteCtx.putImageData(this.echoWhiteImageData, 0, 0);
          this.echoWhiteSource?.update();
        }
      }

      const vpHalfW = this.viewportW * 0.5;
      const vpHalfH = this.viewportH * 0.5;
      for (let i = 0; i < MAX_ECHOES; i++) {
        const es = this.echoSprites[i];
        if (!es) continue;
        if (i >= echoCount) {
          if (es.visible) es.visible = false;
          continue;
        }
        const flash = mutationFx.echoFlash[i];
        if (flash <= 0.04) {
          if (es.visible) es.visible = false;
          continue;
        }
        es.visible = true;
        es.position.set(
          vpHalfW + (mutationFx.echoX[i] - camX) * effScale,
          vpHalfH + (mutationFx.echoY[i] - camY) * effScale
        );
        es.rotation = mutationFx.echoTilt[i];
        const popScale = 0.92 + flash * 0.14;
        es.scale.set(effScale * popScale, effScale * popScale);
        es.texture = this.echoWhiteTexture;
        es.alpha = Math.min(1, flash * 0.95);
      }
    } else {
      for (let i = 0; i < this.echoSprites.length; i++) {
        if (this.echoSprites[i].visible) this.echoSprites[i].visible = false;
      }
    }

    const tPostJs0 = performance.now();
    this.lastUploadMs = tPostJs0 - tBeforeUpload;

    // 8. Destello rojo tinta en GPU (se oculta durante el negativo / explosión blanca del jefe)
    if (this.flashGfx) {
      if (boss.flashAlpha > 0.04 && boss.screenInvert < 0.5 && boss.screenWhiteout < 0.1) {
        this.flashGfx.visible = true;
        this.flashGfx.alpha = Math.min(0.65, boss.flashAlpha * 0.65);
      } else {
        this.flashGfx.visible = false;
      }
    }

    // 9. Indicador táctil minimalista
    const anchorGfx = this.touchAnchorGfx;
    const thumbGfx = this.touchThumbGfx;
    if (anchorGfx && thumbGfx) {
      if (input.active) {
        anchorGfx.visible = true;
        thumbGfx.visible = true;
        anchorGfx.position.set(input.anchorX, input.anchorY);
        thumbGfx.position.set(input.currentX, input.currentY);
      } else {
        anchorGfx.visible = false;
        thumbGfx.visible = false;
      }
    }

    // 10. Activar el filtro de pantalla completa solo durante flashes reales (negativo / destello blanco)
    if (this.app && this.postFilter) {
      const invert = Math.max(boss.screenInvert, creature.waveInvertAmount);
      const whiteout = boss.screenWhiteout;
      const needPost = this.dbgShowPost && (invert > 0.004 || whiteout > 0.004);
      if (needPost !== this.postFilterAttached) {
        this.app.stage.filters = needPost ? this.postFilterArr : null;
        this.postFilterAttached = needPost;
      }
      if (needPost) {
        const safeScale = Math.max(0.25, effScale);
        const virtW = (this.viewportW || 360) / safeScale;
        const virtH = (this.viewportH || 640) / safeScale;
        this.postFilter.update(virtW, virtH, invert, whiteout);
      }
    }

    // 11. Captura unificada del render WebGL real en el mismo rAF (sin doble ticker de Pixi)
    this.bossVisibleOnScreen = Boolean(this.dbgShowBoss && this.bossLayer && this.bossLayer.visible);
    this.minibossVisible = Boolean(this.dbgShowMiniboss && this.mbBodyLayer && this.mbBodyLayer.visible);
    this.tempRingsActive = this.dbgShowTempRings && mutationFx ? mutationFx.activeLightRingCount : 0;
    this.lastTriMut = this.estimateGfxTris(this.mutationFxGfx);
    this.lastTriFx = this.estimateGfxTris(this.fxGfx);
    this.lastTriRim = this.estimateGfxTris(this.rimStippleGfx);
    this.lastTriMask = this.estimateGfxTris(this.lightMaskGfx);
    this.lastTriPrey = this.estimateGfxTris(this.preyGfx);
    this.lastTriEyes = this.estimateGfxTris(this.voidEyesGfx);
    this.lastTriBoss =
      this.estimateGfxTris(this.bossFloorGfx) + this.estimateGfxTris(this.bossAttacksGfx);
    const tGl0 = performance.now();
    this.lastPostJsMs = tGl0 - tPostJs0;
    if (this.app) {
      this.gpuBufW = this.app.canvas.width;
      this.gpuBufH = this.app.canvas.height;
      this.glDrawCalls = 0;
      this.glTriangles = 0;
      this.app.renderer.render(this.app.stage);
      this.lastGlMs = performance.now() - tGl0;
      this.lastDrawCalls = this.glDrawCalls;
      this.lastTriangles = this.glTriangles;
    }
  }

  private estimateGfxTris(gfx: Graphics | null): number {
    if (!gfx || !gfx.visible) return 0;
    const ctx = gfx.context as unknown as {
      instructions?: Array<{
        action?: string;
        data?: {
          path?: {
            shapePath?: {
              shapePrimitives?: Array<{
                shape?: { type?: string; points?: number[] };
              }>;
            };
          };
        };
      }>;
    };
    const insts = ctx?.instructions;
    if (!insts) return 0;
    let total = 0;
    for (let i = 0; i < insts.length; i++) {
      const inst = insts[i];
      const prims = inst?.data?.path?.shapePath?.shapePrimitives;
      if (!prims) continue;
      const isStroke = inst.action === 'stroke';
      for (let j = 0; j < prims.length; j++) {
        const sh = prims[j]?.shape;
        if (!sh) continue;
        const tp = sh.type;
        if (tp === 'rectangle') {
          total += isStroke ? 8 : 2;
        } else if (tp === 'polygon') {
          const pts = sh.points;
          const n = pts ? pts.length >> 1 : 0;
          if (n >= 3) total += isStroke ? (n - 1) * 2 : n - 2;
        } else if (tp === 'circle' || tp === 'ellipse') {
          total += isStroke ? 48 : 24;
        } else {
          total += 2;
        }
      }
    }
    return total;
  }

  setProfilerToggles(
    post: boolean,
    rings: boolean,
    stains: boolean,
    boss: boolean,
    mutFx: boolean,
    floorFx: boolean
  ): void {
    this.dbgShowPost = post;
    this.dbgShowTempRings = rings;
    this.dbgShowStains = stains;
    this.dbgShowBoss = boss;
    this.dbgShowMutFx = mutFx;
    this.dbgShowFloorFx = floorFx;
    if (this.app && this.postFilter && !post && this.postFilterAttached) {
      this.app.stage.filters = null;
      this.postFilterAttached = false;
    }
    if (this.stainsLayer) {
      this.stainsLayer.visible = stains;
    }
    if (this.mutationFxGfx) {
      this.mutationFxGfx.visible = mutFx;
    }
    if (this.fxGfx) {
      this.fxGfx.visible = floorFx;
    }
    if (!boss) {
      if (this.bossLayer) this.bossLayer.visible = false;
      if (this.bossShadowLayer) this.bossShadowLayer.visible = false;
      if (this.bossDustGfx) this.bossDustGfx.visible = false;
      if (this.bossFloorGfx) this.bossFloorGfx.visible = false;
      if (this.bossAttacksGfx) this.bossAttacksGfx.visible = false;
    } else {
      if (this.bossFloorGfx) this.bossFloorGfx.visible = true;
      if (this.bossAttacksGfx) this.bossAttacksGfx.visible = true;
    }
  }

  setProfilerTogglesFull(t: {
    post: boolean;
    rings: boolean;
    stains: boolean;
    boss: boolean;
    mutFx: boolean;
    floorFx: boolean;
    rim: boolean;
    shade: boolean;
    bossLight: boolean;
    miniboss: boolean;
    horde: boolean;
    mask: boolean;
    eyes: boolean;
    floor: boolean;
    hero: boolean;
    hiRes: boolean;
  }): void {
    this.setProfilerToggles(t.post, t.rings, t.stains, t.boss, t.mutFx, t.floorFx);
    this.dbgShowRim = t.rim;
    this.dbgShowShade = t.shade;
    this.dbgShowBossLight = t.bossLight;
    this.dbgShowMiniboss = t.miniboss;
    this.dbgShowHorde = t.horde;
    this.dbgShowMask = t.mask;
    this.dbgShowEyes = t.eyes;
    this.dbgShowFloor = t.floor;
    this.dbgShowHero = t.hero;
    if (this.rimBrushMesh) {
      this.rimBrushMesh.visible = t.rim && this.rimBrushActive;
      if (!t.rim && this.rimBrushFilterOn) {
        this.rimBrushMesh.filters = null;
        this.rimBrushFilterOn = false;
      }
    }
    if (this.rimStippleGfx) {
      this.rimStippleGfx.visible = t.rim;
    }
    if (this.ringShadeSprite) {
      this.ringShadeSprite.visible = t.shade;
      if (!t.shade && this.ringShadeFilterOn) {
        this.ringShadeSprite.filters = null;
        this.ringShadeFilterOn = false;
      }
    }
    if (this.bossVisualGroup && this.bossLightFilter) {
      this.bossVisualGroup.filters = t.bossLight ? [this.bossLightFilter] : null;
    }
    if (!t.miniboss) {
      if (this.mbBodyLayer) this.mbBodyLayer.visible = false;
      if (this.mbFxLayer) this.mbFxLayer.visible = false;
    }
    if (this.hordeLayer) this.hordeLayer.visible = t.horde;
    if (this.projGlowLayer) this.projGlowLayer.visible = t.horde;
    if (this.brightProjGlowLayer) this.brightProjGlowLayer.visible = t.horde;
    if (this.brightProjLayer) this.brightProjLayer.visible = t.horde;
    if (this.litWorldContainer) {
      this.litWorldContainer.mask = t.mask && this.lightMaskGfx ? this.lightMaskGfx : null;
    }
    if (this.voidEyesGfx) {
      this.voidEyesGfx.visible = t.eyes;
    }
    if (this.baguaLayer && !t.mutFx) {
      this.baguaLayer.visible = false;
    }
    if (this.boneGrainTile) {
      this.boneGrainTile.visible = t.floor;
    }
    if (this.heroSprite) {
      this.heroSprite.visible = t.hero;
    }
    if (this.heroInkGfx) {
      this.heroInkGfx.visible = t.hero;
    }
    if (this.heroShadowGfx) {
      this.heroShadowGfx.visible = t.hero;
    }
    if (this.dbgHiRes !== t.hiRes) {
      this.dbgHiRes = t.hiRes;
      if (this.app && this.viewportW > 0 && this.viewportH > 0) {
        const nextRes = t.hiRes ? this.nativeResolution : 1;
        this.app.renderer.resize(this.viewportW, this.viewportH, nextRes);
        this.app.stage.filterArea = this.app.screen;
      }
    }
  }

  private isInsideTempLightRing(
    wx: number,
    wy: number,
    pad: number,
    fx?: MutationFxPool
  ): boolean {
    if (!this.dbgShowTempRings || !fx || fx.activeLightRingCount === 0) return false;
    for (let i = 0; i < LIGHT_RING_POOL_SIZE; i++) {
      if (fx.lightRingActive[i] === 0) continue;
      const r = fx.lightRingRadius[i] + pad;
      const dx = wx - fx.lightRingX[i];
      const dy = wy - fx.lightRingY[i];
      if (dx * dx + dy * dy <= r * r) return true;
    }
    return false;
  }

  private updateRimBrushMesh(t: number, baseR: number): void {
    const geom = this.rimBrushGeom;
    const mesh = this.rimBrushMesh;
    if (!geom || !mesh || !this.rimBrushActive) return;

    const ringLut = this.ringLut;
    const pos = this.rimBrushPositions;
    const uvs = this.rimBrushUvs;
    const twoPi = Math.PI * 2;
    const inwardSpan = RIM_INWARD_SPAN * Math.min(1, 0.56 + baseR / 100);
    const uvShift = t * 0.012; // Giro lento y orgánico tipo enso vivo

    for (let i = 0; i <= RIM_MESH_SEGS; i++) {
      const frac = i / RIM_MESH_SEGS;
      const idx = Math.floor(frac * RING_LUT_SIZE) & (RING_LUT_SIZE - 1);
      const rEdge = ringLut[idx];
      const ang = frac * twoPi;
      const ca = Math.cos(ang);
      const sa = Math.sin(ang);

      const rOut = rEdge + RIM_OUTER_ANCHOR; // Base negra fundida al vacío exterior
      const rIn = Math.max(0, rEdge - inwardSpan); // Cerdas secas mordiendo el suelo iluminado

      const pi = i * 4;
      pos[pi] = ca * rOut;
      pos[pi + 1] = sa * rOut;
      pos[pi + 2] = ca * rIn;
      pos[pi + 3] = sa * rIn;

      const u = frac * RIM_MESH_UV_REPEATS - uvShift;
      uvs[pi] = u;
      uvs[pi + 2] = u;
    }

    geom.getBuffer('aPosition').update();
    geom.getBuffer('aUV').update();
  }

  private updateRimCutoutFilters(
    t: number,
    baseR: number,
    camX: number,
    camY: number,
    mutationFx?: MutationFxPool
  ): void {
    const mesh = this.rimBrushMesh;
    const shade = this.ringShadeSprite;
    const rimFilter = this.rimBrushCutoutFilter;

    let rimCount = 0;

    if (this.dbgShowTempRings && mutationFx && mutationFx.activeLightRingCount > 0) {
      const inwardSpan = RIM_INWARD_SPAN * Math.min(1, 0.56 + baseR / 100);
      const rimInner = Math.max(0, baseR - inwardSpan - 4);
      const rimOuter = baseR + RIM_OUTER_ANCHOR + 4;
      const rimBuf = this.rimCutoutBuf;

      for (let i = 0; i < LIGHT_RING_POOL_SIZE; i++) {
        if (mutationFx.lightRingActive[i] === 0) continue;
        const r = mutationFx.lightRingRadius[i];
        if (r < 1.5) continue;
        const lx = mutationFx.lightRingX[i] - camX;
        const ly = mutationFx.lightRingY[i] - camY;
        const dist = Math.hypot(lx, ly);

        if (rimCount < RIM_CUTOUT_MAX_RINGS && dist + r >= rimInner && dist - r <= rimOuter) {
          const b = rimCount * 4;
          rimBuf[b] = lx;
          rimBuf[b + 1] = ly;
          rimBuf[b + 2] = r;
          rimBuf[b + 3] = i;
          rimCount++;
        }
      }
    }

    const cx = this.viewportW * 0.5;
    const cy = this.viewportH * 0.5;

    if (mesh && rimFilter) {
      if (this.dbgShowRim && rimCount > 0 && this.rimBrushActive) {
        rimFilter.updateFromPacked(cx, cy, this.scale, t, this.rimCutoutBuf, rimCount);
        if (!this.rimBrushFilterOn) {
          mesh.filters = this.rimBrushFilterArr;
          this.rimBrushFilterOn = true;
        }
      } else if (this.rimBrushFilterOn) {
        mesh.filters = null;
        this.rimBrushFilterOn = false;
      }
    }

    if (shade && this.ringShadeFilterOn) {
      // El degradado radial interior es muy sutil; omitir su segundo filtro offscreen ahorra 1 FBO completo cuando ar > 0
      shade.filters = null;
      this.ringShadeFilterOn = false;
    }
  }

  private drawRimStipple(
    t: number,
    camX: number,
    camY: number,
    mutationFx?: MutationFxPool
  ): void {
    const gfx = this.rimStippleGfx;
    if (!gfx || !this.dbgShowRim) return;
    gfx.clear();

    const ringLut = this.ringLut;
    const twoPiOverLut = (Math.PI * 2) / RING_LUT_SIZE;
    const tick = (t * 5) | 0;
    const hasTemp = this.dbgShowTempRings && Boolean(mutationFx && mutationFx.activeLightRingCount > 0);
    let drew = false;

    if (!this.rimBrushActive) {
      for (let i = 0; i < RING_LUT_SIZE; i++) {
        const stipple = hash2i(i + tick, i * 3);
        if ((i & 1) === 0 && (stipple & 3) === 0) {
          const a = i * twoPiOverLut;
          const r = ringLut[i] + 1;
          const sx = Math.round(Math.cos(a) * r);
          const sy = Math.round(Math.sin(a) * r);
          if (hasTemp && this.isInsideTempLightRing(sx + camX, sy + camY, 0.5, mutationFx)) {
            continue;
          }
          gfx.rect(sx, sy, 1, 1);
          drew = true;
        }
      }
    }

    if (hasTemp && mutationFx) {
      const stepA = (Math.PI * 2) / TEMP_RING_VERTS;
      for (let i = 0; i < LIGHT_RING_POOL_SIZE; i++) {
        if (mutationFx.lightRingActive[i] === 0) continue;
        const baseR = mutationFx.lightRingRadius[i];
        if (baseR < 2) continue;
        const lx = mutationFx.lightRingX[i] - camX;
        const ly = mutationFx.lightRingY[i] - camY;
        if (
          Math.abs(lx) > this.halfW + baseR + 12 ||
          Math.abs(ly) > this.halfH + baseR + 12
        ) {
          continue;
        }
        for (let v = 0; v < TEMP_RING_VERTS; v++) {
          const stipple = hash2i(v * 5 + i * 19 + tick, i * 7 + 11);
          if ((stipple & 1) !== 0) continue;
          const a = v * stepA;
          const r =
            baseR +
            1 +
            Math.sin(a * 3 + t * 2.1 + i * 1.7) * 0.75 +
            Math.cos(a * 5 - t * 1.5 + i) * 0.45;
          const sx = Math.round(lx + Math.cos(a) * r);
          const sy = Math.round(ly + Math.sin(a) * r);
          // No dibujar punteado dentro del aro principal ni dentro de otro aro temporal
          const angMain = Math.atan2(sy, sx);
          let lutIdx = Math.round(((angMain + Math.PI * 2) % (Math.PI * 2)) / twoPiOverLut) & (RING_LUT_SIZE - 1);
          const mainR = ringLut[lutIdx];
          if (sx * sx + sy * sy < mainR * mainR) continue;
          let insideOther = false;
          for (let j = 0; j < LIGHT_RING_POOL_SIZE; j++) {
            if (j === i || mutationFx.lightRingActive[j] === 0) continue;
            const otherR = mutationFx.lightRingRadius[j] + 0.5;
            const ox = sx + camX - mutationFx.lightRingX[j];
            const oy = sy + camY - mutationFx.lightRingY[j];
            if (ox * ox + oy * oy < otherR * otherR) {
              insideOther = true;
              break;
            }
          }
          if (insideOther) continue;
          gfx.rect(sx, sy, 1, 1);
          drew = true;
        }
      }
    }

    if (drew) {
      gfx.fill(HEX_RIM_STIPPLE);
    }
  }

  private updateStainSprites(
    stains: StainPool,
    camX: number,
    camY: number,
    lightRadius: number,
    mutationFx?: MutationFxPool
  ): void {
    if (!this.dbgShowStains) {
      this.stainsDrawn = 0;
      this.stainsCulled = 0;
      return;
    }
    const atlas = this.floorAtlas;
    if (!atlas) return;
    const sprites = this.stainSprites;
    const cap = stains.capacity;
    let drawn = 0;
    let culled = 0;

    for (let i = 0; i < cap; i++) {
      const ss = sprites[i];
      if (stains.active[i] === 0) {
        if (ss.visible) ss.visible = false;
        continue;
      }

      const wx = stains.x[i];
      const wy = stains.y[i];
      const sx = wx - camX;
      const sy = wy - camY;
      const r = stains.radius[i];
      const cullR = lightRadius + r + 14;
      if (
        sx * sx + sy * sy > cullR * cullR &&
        !this.isInsideTempLightRing(wx, wy, r + 10, mutationFx)
      ) {
        if (ss.visible) ss.visible = false;
        culled++;
        continue;
      }
      drawn++;

      const kind = stains.kind[i];
      const seed = stains.seed[i] | 0;
      const refR = STAIN_REF_RADIUS[kind] || 6;
      const scale = r / refR;

      ss.texture = atlas.getStainTexture(kind, seed);
      ss.position.set(sx, sy);
      ss.scale.set(scale, scale);
      if (kind === STAIN_SPLATTER || kind === STAIN_DRAG) {
        ss.rotation = Math.atan2(stains.dirY[i], stains.dirX[i]);
      } else {
        ss.rotation = (seed & 0xff) * 0.02454;
      }
      if (!ss.visible) ss.visible = true;
    }

    this.stainsDrawn = drawn;
    this.stainsCulled = culled;
  }

  private drawFloorFx(
    creature: Creature,
    projectiles: ProjectilePool,
    enemies: EnemyPool,
    camX: number,
    camY: number,
    t: number
  ): void {
    const gfx = this.fxGfx;
    if (!gfx || !this.dbgShowFloorFx) return;
    gfx.clear();

    // Ondas 1-bit de expansión al tragar o recibir golpe
    const pulses = creature.pulses;
    let drewResidue = false;
    for (let i = 0; i < pulses.capacity; i++) {
      if (pulses.active[i] === 0) continue;
      const cx = pulses.x[i] - camX;
      const cy = pulses.y[i] - camY;
      const radius = pulses.radius[i];
      const steps = Math.max(20, Math.min(96, Math.ceil(radius * Math.PI * 1.1)));
      const stepA = (Math.PI * 2) / steps;
      for (let s = 0; s < steps; s += 2) {
        const a = s * stepA;
        gfx.rect(cx + Math.cos(a) * radius, cy + Math.sin(a) * radius, 1.2, 1.2);
      }
      drewResidue = true;
    }

    // Huellas frescas
    const fp = creature.footprints;
    for (let i = 0; i < fp.capacity; i++) {
      if (fp.active[i] === 0) continue;
      const lifeRatio = fp.life[i] / fp.maxLife[i];
      if (lifeRatio <= 0.45) continue;
      gfx.rect(fp.x[i] - camX, fp.y[i] - camY, fp.radius[i] > 1.0 ? 1.8 : 1.1, 1.1);
      drewResidue = true;
    }
    if (drewResidue) {
      gfx.fill(HEX_BONE_RESIDUE);
    }

    let drewGrain = false;
    for (let i = 0; i < fp.capacity; i++) {
      if (fp.active[i] === 0) continue;
      const lifeRatio = fp.life[i] / fp.maxLife[i];
      if (lifeRatio > 0.45) continue;
      gfx.rect(fp.x[i] - camX, fp.y[i] - camY, 1.1, 1.1);
      drewGrain = true;
    }
    if (drewGrain) {
      gfx.fill(HEX_BONE_GRAIN);
    }

    // Cordones elásticos de tinta fresca que se estiran y rompen al nacer cada gota escupida
    const crx = creature.x;
    const cry = creature.y;
    let drewCord = false;
    for (let i = 0; i < projectiles.capacity; i++) {
      if (projectiles.active[i] === 0) continue;
      const dur = projectiles.tetherDur[i];
      if (dur <= 0) continue;
      const age = projectiles.age[i];
      if (age >= dur) continue;
      const u = age / dur;
      const dx = projectiles.x[i] - crx;
      const dy = projectiles.y[i] - cry;
      const dist = Math.sqrt(dx * dx + dy * dy);
      if (dist < 4 || dist > 38) continue;
      const nx = dx / dist;
      const ny = dy / dist;
      // Ancla en el borde frontal del cuerpo hacia la gota
      const ax = crx + nx * 4.5 - camX;
      const ay = cry + ny * 4.5 - camY;
      const bx = projectiles.x[i] - camX;
      const by = projectiles.y[i] - camY;
      const steps = Math.max(4, Math.min(18, Math.ceil((dist - 4.5) * 0.85)));
      const invS = 1 / steps;
      const perpX = -ny;
      const perpY = nx;
      const snapBreak = u > 0.62;
      for (let s = 0; s <= steps; s++) {
        if (snapBreak && ((s + i) & 1) === 1 && s > 1 && s < steps - 1) continue;
        const tCord = s * invS;
        const wobble = Math.sin(tCord * Math.PI) * Math.sin(age * 42 + i * 1.7) * (1.1 + u * 0.9);
        const px = ax + (bx - ax) * tCord + perpX * wobble;
        const py = ay + (by - ay) * tCord + perpY * wobble;
        const thickness = (1 - tCord * 0.45) * (1 - u * 0.65);
        const sz = thickness > 0.62 ? 1.85 : thickness > 0.34 ? 1.25 : 0.85;
        gfx.rect(px - sz * 0.5, py - sz * 0.5, sz, sz);
      }
      drewCord = true;
    }
    if (drewCord) {
      gfx.fill(creature.transcended ? HEX_WORM_WHITE : HEX_INK);
    }
  }

  private drawVoidEyes(
    voidEyes: VoidEyePool,
    targetWorldX: number,
    targetWorldY: number,
    camX: number,
    camY: number
  ): void {
    const gfx = this.voidEyesGfx;
    if (!gfx || !this.dbgShowEyes) return;
    gfx.clear();

    const px = Math.max(1, voidEyes.eyePx);
    const limX = this.halfW + 14 * px;
    const limY = this.halfH + 10 * px;
    const lock = voidEyes.gazeLocked;
    const ritualShiver =
      voidEyes.ritualActive && voidEyes.ritualProgress > 0.84
        ? (voidEyes.ritualProgress - 0.84) / 0.16
        : 0;

    // Pase 1: párpados finos cerrados y rabillos sutiles en los extremos
    let drewDim = false;
    for (let i = 0; i < voidEyes.capacity; i++) {
      if (voidEyes.active[i] === 0) continue;
      const open = voidEyes.openAmt[i];
      if (open <= 0.08) continue;

      const jx = ritualShiver > 0 ? Math.sin(voidEyes.life[i] * 58 + i * 3.1) * ritualShiver * 1.1 : 0;
      const jy = ritualShiver > 0 ? Math.cos(voidEyes.life[i] * 64 + i * 2.3) * ritualShiver * 1.1 : 0;
      const sx = Math.round(voidEyes.x[i] - camX + jx);
      const sy = Math.round(voidEyes.y[i] - camY + jy);
      if (sx < -limX || sx > limX || sy < -limY || sy > limY) continue;

      const style = voidEyes.style[i];
      const eyeRx = Math.round(voidEyes.rx[i]);

      if (open < 0.24) {
        if (style === 2) {
          gfx.rect(sx - 7 * px, sy, 5 * px, px);
          gfx.rect(sx + 3 * px, sy, 5 * px, px);
        } else if (style === 1) {
          gfx.rect(sx - 6 * px, sy, 13 * px, px);
        } else {
          const halfW = eyeRx >= 3 ? 5 : 4;
          gfx.rect(sx - halfW * px, sy, (halfW * 2 + 1) * px, px);
        }
        drewDim = true;
      } else if (style === 1) {
        // Rabillo afilado de 1px en cada punta de la almendra
        gfx.rect(sx - 7 * px, sy, px, px);
        gfx.rect(sx + 7 * px, sy, px, px);
        drewDim = true;
      }
    }
    if (drewDim) {
      gfx.fill(HEX_BONE_GRAIN);
    }

    // Pase 2: esclerótica en píxel duro de mayor resolución (3 diseños limpios y simétricos)
    let drewBone = false;
    for (let i = 0; i < voidEyes.capacity; i++) {
      if (voidEyes.active[i] === 0) continue;
      const open = voidEyes.openAmt[i];
      if (open < 0.24) continue;

      const jx = ritualShiver > 0 ? Math.sin(voidEyes.life[i] * 58 + i * 3.1) * ritualShiver * 1.1 : 0;
      const jy = ritualShiver > 0 ? Math.cos(voidEyes.life[i] * 64 + i * 2.3) * ritualShiver * 1.1 : 0;
      const sx = Math.round(voidEyes.x[i] - camX + jx);
      const sy = Math.round(voidEyes.y[i] - camY + jy);
      if (sx < -limX || sx > limX || sy < -limY || sy > limY) continue;

      const style = voidEyes.style[i];
      const eyeRx = Math.round(voidEyes.rx[i]);
      const eyeRy = Math.round(voidEyes.ry[i]);
      const stage = open < 0.45 ? 1 : open < 0.72 ? 2 : 3;

      if (style === 1) {
        // Almendra horizontal entrecerrada (13x3 o 13x5 escalonada)
        if (stage === 1) {
          gfx.rect(sx - 5 * px, sy, 11 * px, px);
        } else if (stage === 2 || eyeRy <= 1) {
          gfx.rect(sx - 3 * px, sy - px, 7 * px, px);
          gfx.rect(sx - 6 * px, sy, 13 * px, px);
          gfx.rect(sx - 3 * px, sy + px, 7 * px, px);
        } else {
          gfx.rect(sx - 2 * px, sy - 2 * px, 5 * px, px);
          gfx.rect(sx - 4 * px, sy - px, 9 * px, px);
          gfx.rect(sx - 6 * px, sy, 13 * px, px);
          gfx.rect(sx - 4 * px, sy + px, 9 * px, px);
          gfx.rect(sx - 2 * px, sy + 2 * px, 5 * px, px);
        }
        drewBone = true;
      } else if (style === 2) {
        // Par doble fino simétrico: dos ojos de 5x3 o 5x5 separados por 5*px
        if (stage === 1) {
          gfx.rect(sx - 7 * px, sy, 5 * px, px);
          gfx.rect(sx + 3 * px, sy, 5 * px, px);
        } else if (stage === 2 || eyeRy <= 1) {
          // 5x3 a cada lado
          gfx.rect(sx - 6 * px, sy - px, 3 * px, px);
          gfx.rect(sx - 7 * px, sy, 5 * px, px);
          gfx.rect(sx - 6 * px, sy + px, 3 * px, px);
          gfx.rect(sx + 4 * px, sy - px, 3 * px, px);
          gfx.rect(sx + 3 * px, sy, 5 * px, px);
          gfx.rect(sx + 4 * px, sy + px, 3 * px, px);
        } else {
          // 5x5 redondeado a cada lado
          gfx.rect(sx - 6 * px, sy - 2 * px, 3 * px, px);
          gfx.rect(sx - 7 * px, sy - px, 5 * px, 3 * px);
          gfx.rect(sx - 6 * px, sy + 2 * px, 3 * px, px);
          gfx.rect(sx + 4 * px, sy - 2 * px, 3 * px, px);
          gfx.rect(sx + 3 * px, sy - px, 5 * px, 3 * px);
          gfx.rect(sx + 4 * px, sy + 2 * px, 3 * px, px);
        }
        drewBone = true;
      } else if (eyeRx >= 3) {
        // Estilo 0B: ojo clásico detallado 11x7
        if (stage === 1) {
          gfx.rect(sx - 4 * px, sy, 9 * px, px);
        } else if (stage === 2) {
          gfx.rect(sx - 3 * px, sy - px, 7 * px, px);
          gfx.rect(sx - 5 * px, sy, 11 * px, px);
          gfx.rect(sx - 3 * px, sy + px, 7 * px, px);
        } else {
          gfx.rect(sx - 2 * px, sy - 3 * px, 5 * px, px);
          gfx.rect(sx - 3 * px, sy - 2 * px, 7 * px, px);
          gfx.rect(sx - 4 * px, sy - px, 9 * px, px);
          gfx.rect(sx - 5 * px, sy, 11 * px, px);
          gfx.rect(sx - 4 * px, sy + px, 9 * px, px);
          gfx.rect(sx - 3 * px, sy + 2 * px, 7 * px, px);
          gfx.rect(sx - 2 * px, sy + 3 * px, 5 * px, px);
        }
        drewBone = true;
      } else {
        // Estilo 0A: ojo pequeño detallado 9x5
        if (stage === 1) {
          gfx.rect(sx - 3 * px, sy, 7 * px, px);
        } else if (stage === 2) {
          gfx.rect(sx - 2 * px, sy - px, 5 * px, px);
          gfx.rect(sx - 4 * px, sy, 9 * px, px);
          gfx.rect(sx - 2 * px, sy + px, 5 * px, px);
        } else {
          gfx.rect(sx - 2 * px, sy - 2 * px, 5 * px, px);
          gfx.rect(sx - 3 * px, sy - px, 7 * px, px);
          gfx.rect(sx - 4 * px, sy, 9 * px, px);
          gfx.rect(sx - 3 * px, sy + px, 7 * px, px);
          gfx.rect(sx - 2 * px, sy + 2 * px, 5 * px, px);
        }
        drewBone = true;
      }
    }
    if (drewBone) {
      gfx.fill(HEX_BONE);
    }

    // Pase 3: pupilas e iris negros finos que pasan de mirar al vacío a clavarse en ti
    let drewPupil = false;
    for (let i = 0; i < voidEyes.capacity; i++) {
      if (voidEyes.active[i] === 0) continue;
      const open = voidEyes.openAmt[i];
      if (open < 0.45) continue;

      const jx = ritualShiver > 0 ? Math.sin(voidEyes.life[i] * 58 + i * 3.1) * ritualShiver * 1.1 : 0;
      const jy = ritualShiver > 0 ? Math.cos(voidEyes.life[i] * 64 + i * 2.3) * ritualShiver * 1.1 : 0;
      const sx = Math.round(voidEyes.x[i] - camX + jx);
      const sy = Math.round(voidEyes.y[i] - camY + jy);
      if (sx < -limX || sx > limX || sy < -limY || sy > limY) continue;

      const style = voidEyes.style[i];
      const eyeRx = Math.round(voidEyes.rx[i]);
      const eyeRy = Math.round(voidEyes.ry[i]);
      const fullOpen = open >= 0.72;

      const dxT = targetWorldX - voidEyes.x[i];
      const dyT = targetWorldY - voidEyes.y[i];
      const dist = Math.sqrt(dxT * dxT + dyT * dyT) || 1;
      const toX = dxT / dist;
      const toY = dyT / dist;

      const lookX = voidEyes.lookX[i] * (1 - lock) + toX * lock;
      const lookY = voidEyes.lookY[i] * (1 - lock) + toY * lock;

      if (style === 1) {
        // Rendija vertical afilada (2x3 o 1x3) estrictamente dentro de la almendra
        const ox = Math.max(-3, Math.min(3, Math.round(lookX * 3.0)));
        const canShiftY = fullOpen && eyeRy >= 2 && Math.abs(ox) <= 1;
        const oy = canShiftY ? Math.max(-1, Math.min(1, Math.round(lookY * 0.75))) : 0;
        const ph = fullOpen && eyeRy >= 2 && Math.abs(ox) <= 2 ? 3 * px : px;
        const topY = ph === 3 * px ? sy + oy * px - px : sy;
        const pw = ph === 3 * px && Math.abs(ox) <= 2 ? 2 * px : px;
        gfx.rect(sx + ox * px - (pw === 2 * px ? px >> 1 : 0), topY, pw, ph);
        drewPupil = true;
      } else if (style === 2) {
        // Pupilas gemelas finas mirando en paralelo
        const ox = Math.max(-1, Math.min(1, Math.round(lookX * 1.1)));
        const oy = fullOpen && eyeRy >= 2 ? Math.max(-1, Math.min(1, Math.round(lookY * 0.9))) : 0;
        const ph = fullOpen && eyeRy >= 2 ? 2 * px : px;
        const topY = fullOpen && eyeRy >= 2 ? sy + oy * px - (oy > 0 ? px : 0) : sy;
        gfx.rect(sx + (-5 + ox) * px, topY, px, ph);
        gfx.rect(sx + (5 + ox) * px, topY, px, ph);
        drewPupil = true;
      } else if (eyeRx >= 3) {
        // Pupila nítida 3x3 en ojo 11x7
        const ox = Math.max(-2, Math.min(2, Math.round(lookX * 2.2)));
        const oy = fullOpen ? Math.max(-1, Math.min(1, Math.round(lookY * 1.2))) : 0;
        const pxCenter = sx + ox * px;
        const pyCenter = sy + oy * px;
        if (fullOpen) {
          gfx.rect(pxCenter - px, pyCenter - px, 3 * px, 3 * px);
        } else {
          gfx.rect(pxCenter - px, pyCenter, 3 * px, px);
        }
        drewPupil = true;
      } else {
        // Pupila nítida 2x2 / 3x2 en ojo 9x5
        const ox = Math.max(-2, Math.min(2, Math.round(lookX * 1.9)));
        const oy = fullOpen ? Math.max(-1, Math.min(1, Math.round(lookY * 0.85))) : 0;
        const pw = Math.abs(ox) <= 1 ? 2 * px : px;
        const ph = fullOpen ? 2 * px : px;
        const topY = fullOpen && oy < 0 ? sy - px : sy;
        gfx.rect(sx + ox * px, topY, pw, ph);
        drewPupil = true;
      }
    }
    if (drewPupil) {
      gfx.fill(HEX_INK);
    }
  }

  private drawPrey(
    prey: PreyPool,
    camX: number,
    camY: number,
    t: number,
    baseR: number
  ): void {
    const gfx = this.preyGfx;
    if (!gfx) return;
    gfx.clear();

    const limX = Math.max(this.halfW, baseR) + 12;
    const limY = Math.max(this.halfH, baseR) + 12;

    for (let i = 0; i < prey.capacity; i++) {
      if (prey.active[i] === 0) continue;
      const shake = prey.state[i] === 1 ? Math.sin(t * 58 + i) * 0.9 : 0;
      const sx = Math.round(prey.x[i] - camX + shake);
      const sy = Math.round(prey.y[i] - camY + Math.cos(t * 52 + i) * (prey.state[i] === 1 ? 0.9 : 0));
      if (sx < -limX || sx > limX || sy < -limY || sy > limY) continue;

      const pulse = Math.sin(prey.phase[i]) * 0.5;
      const rInt = Math.max(2, Math.round(prey.radius[i] - prey.squish[i] * 0.9 + pulse * 0.35));
      const outR = rInt + 1;
      for (let oy = -outR; oy <= outR; oy++) {
        const span = outR - Math.abs(oy);
        gfx.rect(sx - span, sy + oy, span * 2 + 1, 1);
      }
      gfx.fill(HEX_INK);
      for (let oy = -rInt; oy <= rInt; oy++) {
        const span = rInt - Math.abs(oy);
        gfx.rect(sx - span, sy + oy, span * 2 + 1, 1);
      }
      gfx.fill(HEX_BONE);
      gfx.rect(sx, sy, 1, 1).fill(prey.state[i] === 1 ? HEX_BONE_RESIDUE : HEX_INK);
    }
  }

  private drawBoss(
    boss: ScarWormBoss,
    playerX: number,
    playerY: number,
    camX: number,
    camY: number,
    t: number,
    lightRadius: number
  ): void {
    const floorGfx = this.bossFloorGfx;
    const layer = this.bossLayer;
    const shadowLayer = this.bossShadowLayer;
    const dustGfx = this.bossDustGfx;
    if (!layer || !floorGfx) return;
    if (!this.dbgShowBoss) {
      layer.visible = false;
      if (shadowLayer) shadowLayer.visible = false;
      if (dustGfx) dustGfx.visible = false;
      floorGfx.visible = false;
      if (this.bossAttacksGfx) this.bossAttacksGfx.visible = false;
      return;
    }
    floorGfx.visible = true;
    if (this.bossAttacksGfx) this.bossAttacksGfx.visible = true;

    floorGfx.clear();

    // 1. Surco circular colosal grabado permanentemente en el MUNDO (índices fijos -> nunca se desliza al caminar)
    const distFromOrigin = Math.sqrt(camX * camX + camY * camY);
    const trackR = boss.trackRadius;
    if (Math.abs(distFromOrigin - trackR) < lightRadius + 150) {
      const worldSegs = 288;
      const segStep = (Math.PI * 2) / worldSegs;
      const baseAngle = Math.atan2(camY, camX);
      const span = Math.min(Math.PI, (lightRadius + 165) / Math.max(200, trackR));
      const bandW = 114;
      let drewRim = false;

      for (let side = -1; side <= 1; side += 2) {
        const rr = trackR + side * bandW;
        for (let k = 0; k < worldSegs; k++) {
          const a0 = k * segStep;
          let diff = a0 - baseAngle;
          while (diff > Math.PI) diff -= Math.PI * 2;
          while (diff < -Math.PI) diff += Math.PI * 2;
          if (Math.abs(diff) > span) continue;

          const h = hash2i(k * 17 + (side > 0 ? 9 : 3), 55);
          if ((h & 7) === 0) continue;
          const hNext = hash2i(((k + 1) % worldSegs) * 17 + (side > 0 ? 9 : 3), 55);
          const a1 = a0 + segStep;
          const j0 = (((h & 7) / 7) - 0.5) * 9;
          const j1 = (((hNext & 7) / 7) - 0.5) * 9;
          floorGfx
            .moveTo(Math.cos(a0) * (rr + j0) - camX, Math.sin(a0) * (rr + j0) - camY)
            .lineTo(Math.cos(a1) * (rr + j1) - camX, Math.sin(a1) * (rr + j1) - camY);
          drewRim = true;
        }
      }
      if (drewRim) {
        floorGfx.stroke({ width: 2.6, color: HEX_TRENCH_DARK });
      }

      let drewCracks = false;
      for (let k = 0; k < worldSegs; k += 2) {
        const a = (k + 0.5) * segStep;
        let diff = a - baseAngle;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        if (Math.abs(diff) > span) continue;

        const h = hash2i(k * 31, 91);
        const cr = trackR + (((h & 0xf) / 15) - 0.5) * 185;
        const cLen = 14 + ((h >>> 4) & 15);
        floorGfx
          .moveTo(Math.cos(a) * (cr - cLen * 0.5) - camX, Math.sin(a) * (cr - cLen * 0.5) - camY)
          .lineTo(Math.cos(a) * (cr + cLen * 0.5) - camX, Math.sin(a) * (cr + cLen * 0.5) - camY);
        drewCracks = true;
      }
      if (drewCracks) {
        floorGfx.stroke({ width: 1.8, color: HEX_BONE_RESIDUE });
      }
    }

    this.drawBossAttacks(boss, camX, camY, t);

    const active =
      boss.state === BOSS_PATROL ||
      boss.state === BOSS_ACTIVE ||
      (boss.deathSeqActive === 1 && boss.deathBlastDone === 0);
    if (!active) {
      if (layer.visible) layer.visible = false;
      if (shadowLayer && shadowLayer.visible) shadowLayer.visible = false;
      if (dustGfx && dustGfx.visible) dustGfx.visible = false;
      return;
    }

    // Descarte rápido cuando el jugador está en el centro del enorme anillo (ahorra upload del buffer)
    const viewRad = Math.max(this.halfW, this.halfH) + 260;
    if (boss.state === BOSS_PATROL && Math.abs(distFromOrigin - trackR) > viewRad) {
      if (layer.visible) layer.visible = false;
      if (shadowLayer && shadowLayer.visible) shadowLayer.visible = false;
      if (dustGfx && dustGfx.visible) dustGfx.visible = false;
      return;
    }

    if (!layer.visible) layer.visible = true;
    if (shadowLayer && !shadowLayer.visible) shadowLayer.visible = true;
    if (dustGfx && !dustGfx.visible) dustGfx.visible = true;

    // Actualizar iluminación radial dinámica del filtro GPU según el aro real en pantalla
    if (this.bossLightFilter) {
      this.bossLightFilter.update(
        this.viewportW * 0.5,
        this.viewportH * 0.5,
        lightRadius * this.scale,
        t
      );
    }

    const headAng = boss.segAngle[0];
    const cosH = Math.cos(headAng);
    const sinH = Math.sin(headAng);
    const spineX = this.bossSpineX;
    const spineY = this.bossSpineY;
    const spineR = this.bossSpineR;

    // 2. Construir columna vertebral continua (empieza detrás de los agujeros de la cabeza -> cero solapamiento)
    spineX[0] = boss.segX[0] - cosH * BOSS_NECK_OFFSET - camX;
    spineY[0] = boss.segY[0] - sinH * BOSS_NECK_OFFSET - camY;
    spineR[0] = Math.sqrt(Math.max(100, BOSS_HEAD_RADIUS * BOSS_HEAD_RADIUS - BOSS_NECK_OFFSET * BOSS_NECK_OFFSET)) - 0.5;

    for (let i = 1; i < BOSS_SEGMENTS; i++) {
      spineX[i] = boss.segX[i] - camX;
      spineY[i] = boss.segY[i] - camY;
      spineR[i] = getBossSegRadius(i);
    }

    const lastIdx = BOSS_SEGMENTS - 1;
    const tailAng = boss.segAngle[lastIdx];
    const lastR = getBossSegRadius(lastIdx);
    spineX[BOSS_SEGMENTS] = spineX[lastIdx] - Math.cos(tailAng) * BOSS_TAIL_CAP_LEN;
    spineY[BOSS_SEGMENTS] = spineY[lastIdx] - Math.sin(tailAng) * BOSS_TAIL_CAP_LEN;
    spineR[BOSS_SEGMENTS] = this.customBossActive ? Math.max(12, lastR * 0.85) : 5;

    // 3. Actualizar 1 sola Mesh GPU continua (cero "salchicha de pelotas", 1 draw call, cero GC)
    const meshPositions = this.bossMeshPositions;
    const invVHalf = 1 / (this.customBossActive ? this.customBossVHalf : BOSS_RIBBON_BODY_V_HALF);
    for (let m = 0; m < BOSS_MESH_NODES; m++) {
      let tx: number;
      let ty: number;
      if (m === 0) {
        tx = cosH;
        ty = sinH;
      } else if (m === BOSS_MESH_NODES - 1) {
        tx = spineX[m - 1] - spineX[m];
        ty = spineY[m - 1] - spineY[m];
      } else {
        tx = spineX[m - 1] - spineX[m + 1];
        ty = spineY[m - 1] - spineY[m + 1];
      }
      const tLen = Math.sqrt(tx * tx + ty * ty) || 1;
      const nx = -ty / tLen;
      const ny = tx / tLen;
      const hw = spineR[m] * invVHalf;

      const pi = m * 4;
      meshPositions[pi] = spineX[m] + nx * hw;
      meshPositions[pi + 1] = spineY[m] + ny * hw;
      meshPositions[pi + 2] = spineX[m] - nx * hw;
      meshPositions[pi + 3] = spineY[m] - ny * hw;
    }

    if (this.bossMeshGeom) {
      this.bossMeshGeom.getBuffer('aPosition').update();
    }

    // El tono cálido dentro del aro y la silueta fantasmal fuera los aplica BossLightFilter en GPU
    const isHitFlash = boss.hurtFlash > 0;
    if (this.bossBodyMesh) {
      this.bossBodyMesh.tint = isHitFlash && boss.hurtSeg > 0 ? 0xffffff : 0xf4f0e8;
    }

    const headSX = boss.segX[0] - camX;
    const headSY = boss.segY[0] - camY;
    const headLimX = this.halfW + BOSS_HEAD_RADIUS + 180;
    const headLimY = this.halfH + BOSS_HEAD_RADIUS + 180;
    const headVisible =
      headSX >= -headLimX && headSX <= headLimX && headSY >= -headLimY && headSY <= headLimY;

    // Polvo/ceniza sutil y suelto en los flancos (solo visible sobre el suelo iluminado dentro de litWorld)
    if (dustGfx) {
      dustGfx.clear();
      const dustLim = lightRadius + 40;
      for (let m = 0; m < BOSS_MESH_NODES; m += 3) {
        const sx = spineX[m];
        const sy = spineY[m];
        if (sx * sx + sy * sy > dustLim * dustLim) continue;
        const pi = m * 4;
        const dxN = meshPositions[pi] - sx;
        const dyN = meshPositions[pi + 1] - sy;
        const dLen = Math.sqrt(dxN * dxN + dyN * dyN) || 1;
        const unx = dxN / dLen;
        const uny = dyN / dLen;
        const baseR = spineR[m];

        for (let side = -1; side <= 1; side += 2) {
          const seed = m * 43 + (side > 0 ? 17 : 7);
          const h = hash2i(seed, 131);
          if ((h & 1) === 0) continue; // Más suelto e irregular
          const phase = ((t * (0.36 + ((h & 7) / 7) * 0.34)) + ((h >>> 4) & 0xff) / 255) % 1;
          const drift = baseR * (0.82 + phase * 0.55);
          const sway = Math.sin(t * 1.9 + seed) * 10 * phase;
          const px = sx + unx * side * drift - uny * sway;
          const py = sy + uny * side * drift + unx * sway;
          const rad = (1.8 + ((h >>> 12) & 3) * 1.5) * (1 - phase * 0.6);
          const isInk = (h & 3) !== 1;
          const col = isInk ? 0x100f0e : 0xa69f93;
          const alpha = (isInk ? 0.34 : 0.28) * (1 - phase) * Math.min(1, phase * 4.5);
          if (alpha > 0.02 && rad > 0.5) {
            dustGfx.circle(px, py, rad).fill({ color: col, alpha });
          }
        }
      }
    }

    // 3b. Cola dedicada acoplada al último segmento del cuerpo (+ su sombra orgánica en litWorld)
    const tailSp = this.bossTailSprite;
    const shadowTailSp = this.bossShadowTailSprite;
    if (tailSp) {
      if (this.customBossActive) {
        const tailSX = spineX[BOSS_SEGMENTS];
        const tailSY = spineY[BOSS_SEGMENTS];
        const tailLimX = this.halfW + 320;
        const tailLimY = this.halfH + 320;
        const tailVisible =
          tailSX >= -tailLimX && tailSX <= tailLimX && tailSY >= -tailLimY && tailSY <= tailLimY;
        if (tailVisible) {
          const tailScale = Math.max(0.55, (spineR[BOSS_SEGMENTS] * 2.55) / Math.max(1, this.customBossTailH));
          const txPos = spineX[lastIdx] + Math.cos(tailAng) * 8;
          const tyPos = spineY[lastIdx] + Math.sin(tailAng) * 8;
          tailSp.position.set(txPos, tyPos);
          tailSp.rotation = tailAng;
          tailSp.scale.set(tailScale, tailScale);
          tailSp.tint = isHitFlash && boss.hurtSeg >= lastIdx - 2 ? 0xffffff : 0xf4f0e8;
          if (!tailSp.visible) tailSp.visible = true;
          if (shadowTailSp) {
            shadowTailSp.position.set(txPos, tyPos);
            shadowTailSp.rotation = tailAng;
            shadowTailSp.scale.set(tailScale * 1.03, tailScale * 1.03);
            if (!shadowTailSp.visible) shadowTailSp.visible = true;
          }
        } else {
          if (tailSp.visible) tailSp.visible = false;
          if (shadowTailSp && shadowTailSp.visible) shadowTailSp.visible = false;
        }
      } else {
        if (tailSp.visible) tailSp.visible = false;
        if (shadowTailSp && shadowTailSp.visible) shadowTailSp.visible = false;
      }
    }

    // 4. Cabeza colosal (+ su sombra orgánica en litWorld)
    const headScale = this.customBossActive
      ? (BOSS_HEAD_RADIUS * 2.7) / Math.max(1, this.customBossHeadH)
      : BOSS_HEAD_RADIUS / BOSS_HEAD_BASE_R;
    const headSp = this.bossHeadSprite;
    const shadowHeadSp = this.bossShadowHeadSprite;

    if (headSp) {
      if (headVisible) {
        headSp.position.set(headSX, headSY);
        headSp.rotation = headAng;
        headSp.scale.set(headScale, headScale);
        headSp.tint = isHitFlash && boss.hurtSeg === 0 ? HEX_INK : 0xf4f0e8;
        if (!headSp.visible) headSp.visible = true;
        if (shadowHeadSp) {
          shadowHeadSp.position.set(headSX, headSY);
          shadowHeadSp.rotation = headAng;
          shadowHeadSp.scale.set(headScale * 1.03, headScale * 1.03);
          if (!shadowHeadSp.visible) shadowHeadSp.visible = true;
        }
      } else {
        if (headSp.visible) headSp.visible = false;
        if (shadowHeadSp && shadowHeadSp.visible) shadowHeadSp.visible = false;
      }
    }

    // 5. Iris móvil: sigue al jugador y mantiene un leve brillo fantasmal incluso fuera del aro
    const eyeSp = this.bossEyeSprite;
    if (eyeSp) {
      if (headVisible) {
        const perpX = -sinH;
        const perpY = cosH;

        const eyeLocalFwd = this.customBossActive
          ? (this.customBossEyeNormX - 0.58) * this.customBossHeadW * headScale
          : 18 * headScale;
        const eyeLocalLat = this.customBossActive
          ? (this.customBossEyeNormY - 0.5) * this.customBossHeadH * headScale
          : 0;

        const eyeWorldX = boss.segX[0] + cosH * eyeLocalFwd + perpX * eyeLocalLat;
        const eyeWorldY = boss.segY[0] + sinH * eyeLocalFwd + perpY * eyeLocalLat;
        const toPX = playerX - eyeWorldX;
        const toPY = playerY - eyeWorldY;
        const toPDist = Math.sqrt(toPX * toPX + toPY * toPY) || 1;
        const nx = toPX / toPDist;
        const ny = toPY / toPDist;

        const fwdDot = nx * cosH + ny * sinH;
        const latDot = nx * perpX + ny * perpY;
        const maxFwd = this.customBossActive ? Math.min(this.customBossHeadW * 0.04, this.customBossEyeHalfW * 0.6) * headScale : 12 * headScale;
        const maxLat = this.customBossActive ? Math.min(this.customBossHeadH * 0.08, this.customBossEyeHalfH * 0.55) * headScale : 5 * headScale;
        const offFwd = Math.max(-maxFwd, Math.min(maxFwd, fwdDot * maxFwd));
        const offLat = Math.max(-maxLat, Math.min(maxLat, latDot * maxLat));

        const sx = eyeWorldX - camX + cosH * offFwd + perpX * offLat;
        const sy = eyeWorldY - camY + sinH * offFwd + perpY * offLat;
        const eyeScale = this.customBossActive
          ? Math.max(1.2, (this.customBossEyeHalfH * headScale) / 8.5)
          : headScale;
        eyeSp.position.set(sx, sy);
        eyeSp.rotation = Math.atan2(toPY, toPX);
        eyeSp.scale.set(eyeScale, eyeScale);
        eyeSp.tint = 0xe8e2d5;
        if (!eyeSp.visible) eyeSp.visible = true;
      } else if (eyeSp.visible) {
        eyeSp.visible = false;
      }
    }

    // 6. Puntos débiles (2x daño): fisuras rituales sumi-e orgánicas grabadas en el caparazón óseo
    const weakGfx = this.bossWeakSpotGfx;
    if (weakGfx) {
      weakGfx.clear();
      const weakLimX = this.halfW + 140;
      const weakLimY = this.halfH + 140;
      for (let i = 1; i < BOSS_SEGMENTS; i++) {
        if (!isBossWeakSpotSeg(i)) continue;
        const sx = boss.segX[i];
        const sy = boss.segY[i];
        const wx = sx - camX;
        const wy = sy - camY;
        if (wx < -weakLimX || wx > weakLimX || wy < -weakLimY || wy > weakLimY) continue;

        const segR = getBossSegRadius(i);
        const segAng = boss.segAngle[i];
        const tx = Math.cos(segAng);
        const ty = Math.sin(segAng);
        const nx = -ty;
        const ny = tx;

        // Ligeramente desplazada hacia el interior del anillo para clara lectura táctica
        const dC = Math.sqrt(sx * sx + sy * sy) || 1;
        const inX = -sx / dC;
        const inY = -sy / dC;
        const cx = wx + inX * (segR * 0.34);
        const cy = wy + inY * (segR * 0.34);

        const hitThis = boss.hurtFlash > 0 && boss.hurtSeg === i;
        const rawBeat = 0.5 + 0.5 * Math.sin(t * 3.8 + i * 0.9);
        const pulse = rawBeat * rawBeat;

        const halfLen = hitThis ? 38 : 30 + pulse * 4;
        const halfW = hitThis ? 14 : 9.5 + pulse * 2.2;

        // 6a. Halo oscuro hundido bajo la herida para anclarla en el hueso
        weakGfx
          .moveTo(cx - tx * (halfLen * 1.25), cy - ty * (halfLen * 1.25))
          .quadraticCurveTo(
            cx + nx * (halfW * 2.1),
            cy + ny * (halfW * 2.1),
            cx + tx * (halfLen * 1.25),
            cy + ty * (halfLen * 1.25)
          )
          .quadraticCurveTo(
            cx - nx * (halfW * 2.1),
            cy - ny * (halfW * 2.1),
            cx - tx * (halfLen * 1.25),
            cy - ty * (halfLen * 1.25)
          )
          .closePath()
          .fill({ color: 0x0a0909, alpha: hitThis ? 0.42 : 0.24 });

        // 6b. Grietas capilares sumi-e irradiando desde puntas y flancos (únicas por segmento)
        for (let k = 0; k < 6; k++) {
          const hk = hash2i(i * 19 + k, 73);
          const side = k % 2 === 0 ? 1 : -1;
          const along = k < 2 ? side * halfLen * 0.88 : (((hk & 7) / 7) - 0.5) * halfLen * 1.1;
          const startOff = k < 2 ? 0 : side * halfW * 0.72;
          const ox = cx + tx * along + nx * startOff;
          const oy = cy + ty * along + ny * startOff;

          const baseAng =
            k < 2
              ? segAng + (side > 0 ? 0 : Math.PI) + (((hk >>> 3) & 7) / 7 - 0.5) * 0.55
              : segAng + side * (Math.PI * 0.5) + (((hk >>> 3) & 7) / 7 - 0.5) * 0.65;
          const len1 = 10 + ((hk >>> 6) & 7) * 1.4;
          const len2 = 8 + ((hk >>> 9) & 7) * 1.2;
          const bend = (((hk >>> 12) & 7) / 7 - 0.5) * 0.75;

          const mx = ox + Math.cos(baseAng) * len1;
          const my = oy + Math.sin(baseAng) * len1;
          const ex = mx + Math.cos(baseAng + bend) * len2;
          const ey = my + Math.sin(baseAng + bend) * len2;

          weakGfx
            .moveTo(ox, oy)
            .lineTo(mx, my)
            .lineTo(ex, ey)
            .stroke({ width: k < 2 ? 2.1 : 1.5, color: HEX_INK, alpha: 0.9, cap: 'round', join: 'round' });
        }

        // 6c. Borde afilado de tinta negra (abertura fusiforme / ojo ritual rasgado)
        weakGfx
          .moveTo(cx - tx * halfLen, cy - ty * halfLen)
          .quadraticCurveTo(
            cx + nx * (halfW * 1.38),
            cy + ny * (halfW * 1.38),
            cx + tx * halfLen,
            cy + ty * halfLen
          )
          .quadraticCurveTo(
            cx - nx * (halfW * 1.38),
            cy - ny * (halfW * 1.38),
            cx - tx * halfLen,
            cy - ty * halfLen
          )
          .closePath()
          .fill({ color: HEX_INK, alpha: 0.96 });

        // 6d. Cavidad interna rojo sangre oscuro (#861A1E) palpitando suavemente
        const cLen = halfLen * 0.78;
        const cW = halfW * 0.88;
        const coreColor = hitThis ? 0xf5efe2 : pulse > 0.65 ? 0xa32429 : 0x861a1e;
        weakGfx
          .moveTo(cx - tx * cLen, cy - ty * cLen)
          .quadraticCurveTo(cx + nx * (cW * 1.25), cy + ny * (cW * 1.25), cx + tx * cLen, cy + ty * cLen)
          .quadraticCurveTo(cx - nx * (cW * 1.25), cy - ny * (cW * 1.25), cx - tx * cLen, cy - ty * cLen)
          .closePath()
          .fill({ color: coreColor, alpha: hitThis ? 0.98 : 0.86 + pulse * 0.12 });

        // 6e. Hilo/nervio interior hueso vivo (destello sutil que marca el punto exacto de impacto 2x)
        const sLen = cLen * (hitThis ? 0.9 : 0.62 + pulse * 0.18);
        const sW = hitThis ? 4.2 : 2.1 + pulse * 1.1;
        weakGfx
          .moveTo(cx - tx * sLen, cy - ty * sLen)
          .quadraticCurveTo(cx + nx * sW, cy + ny * sW, cx + tx * sLen, cy + ty * sLen)
          .quadraticCurveTo(cx - nx * sW, cy - ny * sW, cx - tx * sLen, cy - ty * sLen)
          .closePath()
          .fill({ color: 0xede6d8, alpha: hitThis ? 1 : 0.58 + pulse * 0.34 });

        // 6f. Pequeñas salpicaduras secas de tinta junto a los bordes
        for (let s = 0; s < 4; s++) {
          const hs = hash2i(i * 31 + s, 197);
          const sa = ((hs & 0xff) / 255) * Math.PI * 2;
          const sd = halfLen * 0.55 + ((hs >>> 8) & 15) * 1.1;
          const px = cx + Math.cos(sa) * sd;
          const py = cy + Math.sin(sa) * sd;
          const pr = 1.1 + ((hs >>> 12) & 3) * 0.55;
          weakGfx.circle(px, py, pr).fill({ color: HEX_INK, alpha: 0.72 });
        }
      }
    }
  }

  private stampPixelLine(
    gfx: Graphics,
    x0: number,
    y0: number,
    x1: number,
    y1: number,
    blockSize: number,
    _stepStride: number
  ): void {
    const dx = x1 - x0;
    const dy = y1 - y0;
    const dist = Math.sqrt(dx * dx + dy * dy);
    if (dist < 0.5) return;
    const half = Math.max(0.75, blockSize * 0.5);
    const nx = (-dy / dist) * half;
    const ny = (dx / dist) * half;
    const ax = Math.round(x0);
    const ay = Math.round(y0);
    const bx = Math.round(x1);
    const by = Math.round(y1);
    // 1 quad (2 triángulos) en vez de decenas de .rect() solapados; cero GC y pixel duro vía postprocesado
    gfx
      .moveTo(ax + nx, ay + ny)
      .lineTo(bx + nx, by + ny)
      .lineTo(bx - nx, by - ny)
      .lineTo(ax - nx, ay - ny)
      .closePath();
  }

  private stampPixelDiamond(
    gfx: Graphics,
    cx: number,
    cy: number,
    radius: number,
    _cell: number
  ): void {
    const ix = Math.round(cx);
    const iy = Math.round(cy);
    const r = Math.max(1, Math.round(radius));
    gfx
      .moveTo(ix, iy - r)
      .lineTo(ix + r, iy)
      .lineTo(ix, iy + r)
      .lineTo(ix - r, iy)
      .closePath();
  }

  private drawBossAttacks(
    boss: ScarWormBoss,
    camX: number,
    camY: number,
    t: number
  ): void {
    const gfx = this.bossAttacksGfx;
    if (!gfx) return;

    if (boss.activeLaserCount === 0) {
      if (this.bossAttacksHadContent) {
        gfx.clear();
        this.bossAttacksHadContent = false;
      }
      return;
    }

    gfx.clear();
    this.bossAttacksHadContent = true;

    const limX = this.halfW + 120;
    const limY = this.halfH + 120;
    const nodesX = this.boltNodesX;
    const nodesY = this.boltNodesY;
    const nodeCount = 32; // ~30px por quiebre en 940px
    const boilTick = (t * 20) | 0;

    // Pase 1: cuerpo secundario/estela ceniza (#C8C2B6) y chispas — cero bordes negros
    let drewAsh = false;
    for (let i = 0; i < BOSS_MAX_LASERS; i++) {
      const st = boss.laserState[i];
      if (st === 0) continue;

      const ox = boss.laserOriginX[i] - camX;
      const oy = boss.laserOriginY[i] - camY;
      const dx = boss.laserDirX[i];
      const dy = boss.laserDirY[i];
      const perpX = -dy;
      const perpY = dx;
      const len = boss.laserLen[i];
      const segLen = len / (nodeCount - 1);
      const seed = hash2i(i * 97 + boilTick * 13, st * 31 + 7);
      const sweepDir = boss.laserSweepDelta[i] >= 0 ? 1 : -1;

      if (st === BOSS_LASER_TELEGRAPH) {
        const locked = boss.laserLocked[i] === 1;
        const charge = 1 - boss.laserTimer[i] / Math.max(0.01, boss.laserDuration[i]);
        const jitterAmp = locked ? 3.5 : 5.5;
        nodesX[0] = ox;
        nodesY[0] = oy;
        for (let k = 1; k < nodeCount; k++) {
          const hk = hash2i(seed + k * 23, i * 19 + 3);
          const zig = (((hk & 0xff) / 255) - 0.5) * 2 * jitterAmp;
          const d = k * segLen;
          nodesX[k] = ox + dx * d + perpX * zig;
          nodesY[k] = oy + dy * d + perpY * zig;
        }
        for (let k = 0; k < nodeCount - 1; k++) {
          const ax = nodesX[k];
          const ay = nodesY[k];
          const bx = nodesX[k + 1];
          const by = nodesY[k + 1];
          if ((ax < -limX && bx < -limX) || (ax > limX && bx > limX) || (ay < -limY && by < -limY) || (ay > limY && by > limY)) continue;
          if (!locked && ((k + boilTick) & 2) === 0) continue;
          this.stampPixelLine(gfx, ax, ay, bx, by, 2, 4);
          drewAsh = true;
        }
        // Chispa acumulándose en la punta de la rama
        if (ox > -limX && ox < limX && oy > -limY && oy < limY) {
          this.stampPixelDiamond(gfx, ox, oy, 3 + charge * 6, 2);
          drewAsh = true;
        }
      } else if (st === BOSS_LASER_FIRE) {
        const elapsed = boss.laserDuration[i] - boss.laserTimer[i];
        const impactBoost = elapsed < 0.11 ? 3 : 0;
        const trailOff = -sweepDir * 4;
        const jagAmp = 10.5 + impactBoost * 0.8;

        nodesX[0] = ox;
        nodesY[0] = oy;
        for (let k = 1; k < nodeCount; k++) {
          const hk = hash2i(seed + k * 41, i * 29 + 11);
          const bigKink = (hk & 7) === 0 ? 1.75 : 1.0;
          const off = (((hk >>> 3) & 0xff) / 255 - 0.5) * 2 * jagAmp * bigKink;
          const d = k * segLen;
          nodesX[k] = ox + dx * d + perpX * off;
          nodesY[k] = oy + dy * d + perpY * off;
        }

        const ashSize = Math.round((boss.laserHalfW[i] * 2) + 2 + impactBoost);
        for (let k = 0; k < nodeCount - 1; k++) {
          const ax = nodesX[k] + perpX * trailOff;
          const ay = nodesY[k] + perpY * trailOff;
          const bx = nodesX[k + 1] + perpX * trailOff;
          const by = nodesY[k + 1] + perpY * trailOff;
          if ((ax < -limX && bx < -limX) || (ax > limX && bx > limX) || (ay < -limY && by < -limY) || (ay > limY && by > limY)) continue;
          this.stampPixelLine(gfx, ax, ay, bx, by, ashSize, Math.max(2, Math.floor(ashSize * 0.6)));
          drewAsh = true;

          // Ramas laterales de trueno en ceniza (píxeles finos que saltan del tronco)
          const hf = hash2i(seed + k * 71, 17);
          if ((hf & 3) === 0) {
            const side = (hf & 4) === 0 ? 1 : -1;
            const bAng = Math.atan2(dy, dx) + side * (0.48 + ((hf >>> 4) & 7) * 0.08);
            const bLen = 18 + ((hf >>> 8) & 31);
            const midX = ax + Math.cos(bAng) * (bLen * 0.55) + perpX * (side * 4);
            const midY = ay + Math.sin(bAng) * (bLen * 0.55) + perpY * (side * 4);
            const endX = ax + Math.cos(bAng + side * 0.25) * bLen;
            const endY = ay + Math.sin(bAng + side * 0.25) * bLen;
            this.stampPixelLine(gfx, ax, ay, midX, midY, 2, 2);
            this.stampPixelLine(gfx, midX, midY, endX, endY, 1, 2);
          }
        }

        // Chispas cuadradas sueltas desprendiéndose alrededor del barrido
        for (let sp = 0; sp < 14; sp++) {
          const hs = hash2i(seed + sp * 53, 89);
          const sd = 20 + ((hs & 0xff) / 255) * (len * 0.65);
          const sOff = (((hs >>> 8) & 0xff) / 255 - 0.5) * 38;
          const sx = Math.round(ox + dx * sd + perpX * sOff);
          const sy = Math.round(oy + dy * sd + perpY * sOff);
          if (sx < -limX || sx > limX || sy < -limY || sy > limY) continue;
          const ss = (hs & 3) === 0 ? 3 : 2;
          gfx.rect(sx, sy, ss, ss);
          drewAsh = true;
        }
      } else if (st === BOSS_LASER_FADE) {
        // Fractura: el rayo se parte en bloques flotantes que se desvanecen
        const ratio = Math.max(0, boss.laserTimer[i] / Math.max(0.01, boss.laserDuration[i]));
        const block = Math.max(2, Math.round(4 * ratio));
        for (let k = 0; k < nodeCount - 1; k++) {
          const hk = hash2i(seed + k * 37, 23);
          if (((hk & 0xff) / 255) > ratio + 0.15) continue;
          const d0 = k * segLen;
          const off = (((hk >>> 8) & 0xff) / 255 - 0.5) * 26 * (1.2 - ratio);
          const sx = Math.round(ox + dx * d0 + perpX * off);
          const sy = Math.round(oy + dy * d0 + perpY * off);
          if (sx < -limX || sx > limX || sy < -limY || sy > limY) continue;
          gfx.rect(sx, sy, block * 2, block);
          drewAsh = true;
        }
      }
    }
    if (drewAsh) {
      gfx.fill(HEX_RIM_STIPPLE);
    }

    // Pase 2: núcleo eléctrico blanco puro (#FAF7F4) macizo y dentado encima
    let drewWhite = false;
    for (let i = 0; i < BOSS_MAX_LASERS; i++) {
      const st = boss.laserState[i];
      if (st === 0) continue;

      const ox = boss.laserOriginX[i] - camX;
      const oy = boss.laserOriginY[i] - camY;
      const dx = boss.laserDirX[i];
      const dy = boss.laserDirY[i];
      const perpX = -dy;
      const perpY = dx;
      const len = boss.laserLen[i];
      const segLen = len / (nodeCount - 1);
      const seed = hash2i(i * 97 + boilTick * 13, st * 31 + 7);

      if (st === BOSS_LASER_TELEGRAPH) {
        const locked = boss.laserLocked[i] === 1;
        const charge = 1 - boss.laserTimer[i] / Math.max(0.01, boss.laserDuration[i]);
        const flashOn = (boilTick + i) & 1;

        if (locked && flashOn === 0) {
          for (let k = 1; k < nodeCount; k += 2) {
            const hk = hash2i(seed + k * 23, i * 19 + 3);
            const zig = (((hk & 0xff) / 255) - 0.5) * 6;
            const d0 = (k - 1) * segLen;
            const d1 = k * segLen;
            this.stampPixelLine(
              gfx,
              ox + dx * d0,
              oy + dy * d0,
              ox + dx * d1 + perpX * zig,
              oy + dy * d1 + perpY * zig,
              2,
              4
            );
            drewWhite = true;
          }
        }
        if (ox > -limX && ox < limX && oy > -limY && oy < limY) {
          this.stampPixelDiamond(gfx, ox, oy, 2 + charge * 4, 2);
          drewWhite = true;
        }
      } else if (st === BOSS_LASER_FIRE) {
        const elapsed = boss.laserDuration[i] - boss.laserTimer[i];
        const impactBoost = elapsed < 0.11 ? 3 : 0;
        const jagAmp = 10.5 + impactBoost * 0.8;

        nodesX[0] = ox;
        nodesY[0] = oy;
        for (let k = 1; k < nodeCount; k++) {
          const hk = hash2i(seed + k * 41, i * 29 + 11);
          const bigKink = (hk & 7) === 0 ? 1.75 : 1.0;
          const off = (((hk >>> 3) & 0xff) / 255 - 0.5) * 2 * jagAmp * bigKink;
          const d = k * segLen;
          nodesX[k] = ox + dx * d + perpX * off;
          nodesY[k] = oy + dy * d + perpY * off;
        }

        const coreSize = Math.round(boss.laserHalfW[i] * 1.65 + impactBoost);
        for (let k = 0; k < nodeCount - 1; k++) {
          const ax = nodesX[k];
          const ay = nodesY[k];
          const bx = nodesX[k + 1];
          const by = nodesY[k + 1];
          if ((ax < -limX && bx < -limX) || (ax > limX && bx > limX) || (ay < -limY && by < -limY) || (ay > limY && by > limY)) continue;

          // Pequeña variación orgánica de grosor por segmento (aspecto de descarga real)
          const wJitter = (k + boilTick) % 3 === 0 ? 1 : 0;
          const segSize = Math.max(3, coreSize + wJitter);
          this.stampPixelLine(gfx, ax, ay, bx, by, segSize, Math.max(2, Math.floor(segSize * 0.55)));
          drewWhite = true;

          // Micro-ramificaciones blancas vivas desde los codos del rayo
          const hf = hash2i(seed + k * 71, 17);
          if ((hf & 7) === 0) {
            const side = (hf & 8) === 0 ? 1 : -1;
            const bAng = Math.atan2(dy, dx) + side * (0.45 + ((hf >>> 4) & 7) * 0.08);
            const bLen = 14 + ((hf >>> 8) & 15);
            this.stampPixelLine(gfx, ax, ay, ax + Math.cos(bAng) * bLen, ay + Math.sin(bAng) * bLen, 2, 3);
          }
        }

        // Estallido macizo en píxeles duros donde el rayo nace de la rama del coloso
        if (ox > -limX && ox < limX && oy > -limY && oy < limY) {
          this.stampPixelDiamond(gfx, ox, oy, 10 + impactBoost * 2.5, 2);
          drewWhite = true;
        }
      } else if (st === BOSS_LASER_FADE) {
        const ratio = Math.max(0, boss.laserTimer[i] / Math.max(0.01, boss.laserDuration[i]));
        if (ratio > 0.35) {
          const bSize = Math.max(2, Math.round(5 * ratio));
          for (let k = 0; k < nodeCount - 1; k += 2) {
            const hk = hash2i(seed + k * 31, 47);
            if ((hk & 1) === 0) continue;
            const d0 = k * segLen;
            const off = (((hk >>> 4) & 0xff) / 255 - 0.5) * 18;
            const sx = Math.round(ox + dx * d0 + perpX * off);
            const sy = Math.round(oy + dy * d0 + perpY * off);
            if (sx < -limX || sx > limX || sy < -limY || sy > limY) continue;
            gfx.rect(sx, sy, bSize, bSize);
            drewWhite = true;
          }
        }
      }
    }
    if (drewWhite) {
      gfx.fill(HEX_WORM_WHITE);
    }
  }

  private drawBaguaWheel(fx: MutationFxPool, creature: Creature, camX: number, camY: number): void {
    const layer = this.baguaLayer;
    const prevSpr = this.baguaPrevSprite;
    const currSpr = this.baguaCurrSprite;
    const ringGfx = this.baguaRingGfx;
    if (!layer || !prevSpr || !currSpr || !ringGfx) return;

    if (!this.dbgShowMutFx || (fx.baguaRank <= 0 && fx.baguaTransition >= 1)) {
      layer.visible = false;
      prevSpr.visible = false;
      currSpr.visible = false;
      if (this.baguaRingHadContent) {
        ringGfx.clear();
        ringGfx.visible = false;
        this.baguaRingHadContent = false;
      }
      return;
    }

    layer.visible = true;
    const px = creature.x - camX;
    const py = creature.y - camY;
    const u = fx.baguaTransition;
    const inTrans = u < 1;

    // 1. Sello saliente (solo visible durante la transición cruzada o al apagar a nivel 0)
    const showPrev = inTrans && fx.baguaPrevRank > 0 && fx.baguaPrevRank !== fx.baguaRank;
    if (showPrev) {
      const pTex = this.baguaTextures[fx.baguaPrevRank - 1];
      if (pTex) {
        prevSpr.texture = pTex;
        const pScaleGrow = 1 + u * 0.2;
        const pRadius = Math.max(8, fx.baguaPrevRadius * pScaleGrow);
        const pAlpha = Math.pow(1 - u, 1.65) * 0.78;
        prevSpr.position.set(px, py);
        prevSpr.rotation = fx.baguaPrevAngle;
        prevSpr.width = pRadius * 2;
        prevSpr.height = pRadius * 2;
        prevSpr.alpha = pAlpha;
        prevSpr.visible = pAlpha > 0.01;
      } else {
        prevSpr.visible = false;
      }
    } else {
      prevSpr.visible = false;
    }

    // 2. Sello actual (1 solo Sprite en estado estable)
    if (fx.baguaRank > 0) {
      const cTex = this.baguaTextures[fx.baguaRank - 1];
      if (cTex) {
        currSpr.texture = cTex;
        let scalePop = 1;
        let fadeIn = 1;
        if (inTrans) {
          // EaseOutBack suave: entra desde 0.68, rebasa brevemente a ~1.08 y asienta en 1.0
          const inv = 1 - u;
          const c1 = 1.7;
          const c3 = c1 + 1;
          const easeBack = 1 + c3 * inv * inv * inv * -1 + c1 * inv * inv;
          scalePop = 0.68 + 0.32 * easeBack;
          fadeIn = Math.min(1, u * 1.9);
        }
        const beatScale = 1 + fx.baguaPulseBurst * fx.baguaPulseBurst * 0.065;
        const effR = Math.max(10, fx.baguaRadius * scalePop * beatScale);
        const baseAlpha = 0.76 + fx.baguaRank * 0.032;
        currSpr.position.set(px, py);
        currSpr.rotation = fx.baguaAngle;
        currSpr.width = effR * 2;
        currSpr.height = effR * 2;
        currSpr.alpha = Math.min(0.95, baseAlpha * fadeIn);
        currSpr.visible = true;
      } else {
        currSpr.visible = false;
      }
    } else {
      currSpr.visible = false;
    }

    // 3. Onda de tinta al evolucionar o al disparar el pulso rítmico de empuje
    if (fx.baguaPulseBurst > 0.01) {
      ringGfx.clear();
      ringGfx.visible = true;
      this.baguaRingHadContent = true;
      const a = fx.baguaPulseBurst;
      const strokeCol = fx.baguaPulseCrimson ? HEX_INK_RED : HEX_INK;
      ringGfx
        .circle(px, py, fx.baguaPulseWaveR)
        .stroke({ width: 1.6 + a * 1.4, color: strokeCol, alpha: a * 0.58 });
      if (inTrans && fx.baguaRank > 0) {
        ringGfx
          .circle(px, py, fx.baguaPulseWaveR * 0.86)
          .stroke({ width: 0.9, color: HEX_BONE, alpha: a * 0.28 });
      }
    } else if (this.baguaRingHadContent) {
      ringGfx.clear();
      ringGfx.visible = false;
      this.baguaRingHadContent = false;
    }
  }

  private drawMutationFx(
    fx: MutationFxPool,
    creature: Creature,
    camX: number,
    camY: number,
    t: number
  ): void {
    const gfx = this.mutationFxGfx;
    if (!gfx || !this.dbgShowMutFx) return;

    const showAura = creature.shadowPulseRank > 0;
    const hasSaws = fx.sawBladeCount > 0;
    const hasContent =
      showAura ||
      hasSaws ||
      fx.activeArcCount > 0 ||
      fx.activeNeuralCount > 0 ||
      fx.activeWaveCount > 0 ||
      fx.activeRibCount > 0 ||
      fx.activeMawCount > 0 ||
      fx.activeVortexCount > 0 ||
      fx.eyeActiveCount > 0 ||
      fx.activeLarvaCount > 0;
    if (!hasContent) {
      if (this.mutationFxHadContent) {
        gfx.clear();
        this.mutationFxHadContent = false;
      }
      return;
    }

    gfx.clear();
    this.mutationFxHadContent = true;

    const limX = this.halfW + 140;
    const limY = this.halfH + 140;
    const boilTick = (t * 22) | 0;

    // 0. Perímetro sutil del Pulso de sombra alrededor de Umbra
    if (showAura) {
      const cx = creature.x - camX;
      const cy = creature.y - camY;
      const auraIdx = Math.min(SHADOW_PULSE_RADIUS_TABLE.length - 1, creature.shadowPulseRank);
      const auraR = SHADOW_PULSE_RADIUS_TABLE[auraIdx];
      const dots = Math.max(18, Math.min(44, Math.round(auraR * 0.42)));
      const rot = t * 0.35;
      for (let d = 0; d < dots; d++) {
        const a = rot + (d / dots) * Math.PI * 2;
        gfx.rect(Math.round(cx + Math.cos(a) * auraR), Math.round(cy + Math.sin(a) * auraR), 1.5, 1.5);
      }
      gfx.fill(HEX_BONE_GRAIN);
    }

    // 0b. Halo de humo/sombra roto para Fauces abisales, Agujero de tinta y Ojos centinela
    if (
      fx.activeMawCount > 0 ||
      fx.activeVortexCount > 0 ||
      fx.eyeActiveCount > 0
    ) {
      let drewMist = false;
      for (let i = 0; i < MAW_POOL_SIZE; i++) {
        const st = fx.mawState[i];
        if (st === 0) continue;
        const mx = fx.mawX[i] - camX;
        const my = fx.mawY[i] - camY;
        if (mx < -limX || mx > limX || my < -limY || my > limY) continue;

        const ang = fx.mawAng[i];
        const range = fx.mawRange[i];
        const halfArc = fx.mawHalfArc[i];
        const prog = 1 - Math.max(0, fx.mawTimer[i] / Math.max(0.01, fx.mawDuration[i]));
        const fade = st === 1 ? 0.55 + prog * 0.45 : Math.max(0, 1 - prog);
        if (fade <= 0.05) continue;

        const jawOpen = st === 1 ? 0.7 + prog * 0.3 : Math.max(0, 1 - prog * 3.8);
        const jawSpread = halfArc * (0.12 + jawOpen * 0.88);
        const samples = Math.round(9 * fade) + 5;

        for (const side of [-1, 1]) {
          for (let s = 0; s < samples; s++) {
            const h = hash2i(i * 131 + s * 37 + boilTick * 17, side > 0 ? 11 : 23);
            const u = ((h & 0xff) / 255);
            const a = ang + side * jawSpread * (1 - u * 0.46) + ((((h >>> 8) & 0x3f) / 63) - 0.5) * 0.22;
            const rr = 12 + (range - 10) * u + ((((h >>> 14) & 0x1f) / 31) - 0.5) * 14;
            const px = Math.round(mx + Math.cos(a) * rr);
            const py = Math.round(my + Math.sin(a) * rr);
            const sz = ((h >>> 20) & 3) === 0 ? 3 : 2;
            gfx.rect(px, py, sz, sz);
            drewMist = true;
          }
        }
      }

      // Agujero de tinta: espiral de polvo sombrío girando hacia el abismo
      for (let i = 0; i < VORTEX_POOL_SIZE; i++) {
        const st = fx.vortexState[i];
        if (st === 0) continue;
        const vx = fx.vortexX[i] - camX;
        const vy = fx.vortexY[i] - camY;
        if (vx < -limX || vx > limX || vy < -limY || vy > limY) continue;
        const pullR = fx.vortexPullR[i];
        const prog = 1 - Math.max(0, fx.vortexTimer[i] / Math.max(0.01, fx.vortexDuration[i]));
        if (st === 1) {
          const rot = t * 2.8 + i * 1.9;
          const arms = 3;
          const pts = 5;
          for (let aIdx = 0; aIdx < arms; aIdx++) {
            const baseA = rot + (aIdx / arms) * Math.PI * 2;
            for (let p = 0; p < pts; p++) {
              const u = p / (pts - 1);
              const rr = pullR * (0.18 + u * 0.78);
              const a = baseA + u * 1.55;
              const j = ((hash2i(i * 41 + aIdx * 17 + p * 7 + boilTick, 29) & 3) - 1.5) * 2.2;
              const px = Math.round(vx + Math.cos(a) * (rr + j));
              const py = Math.round(vy + Math.sin(a) * (rr + j));
              const sz = u < 0.35 ? 3 : 2;
              gfx.rect(px, py, sz, sz);
              drewMist = true;
            }
          }
        } else if (st === 2) {
          const popR = pullR * (0.28 + prog * 0.78);
          const count = 12;
          for (let s = 0; s < count; s++) {
            const h = hash2i(i * 73 + s * 29 + boilTick, 53);
            const a = (s / count) * Math.PI * 2 + (((h & 0xf) / 15) - 0.5) * 0.2;
            const rr = popR + (((h >>> 4) & 0x1f) / 31 - 0.5) * 14;
            gfx.rect(Math.round(vx + Math.cos(a) * rr), Math.round(vy + Math.sin(a) * rr), 3, 3);
            drewMist = true;
          }
        }
      }

      // Ojo centinela: halo mínimo de bruma alrededor del ojo flotante
      for (let i = 0; i < fx.eyeActiveCount; i++) {
        const ex = fx.eyeX[i] - camX;
        const ey = fx.eyeY[i] - camY;
        if (ex < -limX || ex > limX || ey < -limY || ey > limY) continue;
        for (let m = 0; m < 6; m++) {
          const h = hash2i(i * 37 + m * 19 + boilTick * 3, 61);
          const a = (m / 6) * Math.PI * 2 + t * 2.2 + i;
          const r = 7 + (h & 3);
          gfx.rect(Math.round(ex + Math.cos(a) * r) - 1, Math.round(ey + Math.sin(a) * r) - 1, 2, 2);
          drewMist = true;
        }
      }

      if (drewMist) {
        gfx.fill(HEX_TRENCH_DARK);
      }
    }

    // 1. Pase tinta negra (#040405): fundas duras de ondas, arcos en cadena, telegrafiados y troncos neurales
    let drewInk = false;

    // Órbita cortante en GPU (masas orgánicas con estela líquida; cero costo en buffer metaball CPU)
    if (hasSaws && !creature.transcended) {
      const bCount = fx.sawBladeCount;
      const baseR = fx.sawBladeR;
      const crx = creature.x;
      const cry = creature.y;
      for (let b = 0; b < bCount; b++) {
        const ox = fx.sawX[b];
        const oy = fx.sawY[b];
        const dxO = ox - crx;
        const dyO = oy - cry;
        const orbR = Math.sqrt(dxO * dxO + dyO * dyO) || 1;
        const orbAng = Math.atan2(dyO, dxO);
        const pulse = 1 + Math.sin(t * 7.2 + b * 2.15) * 0.14;
        const coreR = baseR * 0.85 * pulse;
        const bx = ox - camX;
        const by = oy - camY;
        const tailA = orbAng - 0.34;
        const tailX = crx + Math.cos(tailA) * orbR - camX;
        const tailY = cry + Math.sin(tailA) * orbR - camY;
        this.stampPixelLine(gfx, tailX, tailY, bx, by, coreR * 0.82, 4);
        this.stampPixelDiamond(gfx, bx, by, coreR, 2);
        const lAng = t * 4.4 + b * 1.9;
        this.stampPixelDiamond(
          gfx,
          bx + Math.cos(lAng) * (coreR * 0.55),
          by + Math.sin(lAng) * (coreR * 0.55),
          coreR * 0.58,
          2
        );
        drewInk = true;
      }
    }

    for (let i = 0; i < SHADOW_WAVE_POOL_SIZE; i++) {
      if (fx.waveActive[i] === 0) continue;
      const cx = fx.waveX[i] - camX;
      const cy = fx.waveY[i] - camY;
      const r = fx.waveRadius[i];
      if (cx + r < -limX || cx - r > limX || cy + r < -limY || cy - r > limY) continue;
      const segs = 14;
      const stepA = (Math.PI * 2) / segs;
      let px = cx + r;
      let py = cy;
      for (let s = 1; s <= segs; s++) {
        const a = s * stepA;
        const j = s === segs ? 0 : ((hash2i(s * 17 + boilTick, i * 13) & 3) - 1.5) * 1.8;
        const qx = cx + Math.cos(a) * (r + j);
        const qy = cy + Math.sin(a) * (r + j);
        this.stampPixelLine(gfx, px, py, qx, qy, 3, 4);
        px = qx;
        py = qy;
      }
      drewInk = true;
    }

    for (let i = 0; i < CHAIN_ARC_POOL_SIZE; i++) {
      if (fx.arcActive[i] === 0) continue;
      const x1 = fx.arcX1[i] - camX;
      const y1 = fx.arcY1[i] - camY;
      const x2 = fx.arcX2[i] - camX;
      const y2 = fx.arcY2[i] - camY;
      if (
        (x1 < -limX && x2 < -limX) ||
        (x1 > limX && x2 > limX) ||
        (y1 < -limY && y2 < -limY) ||
        (y1 > limY && y2 > limY)
      ) {
        continue;
      }
      const dx = x2 - x1;
      const dy = y2 - y1;
      const len = Math.sqrt(dx * dx + dy * dy) || 1;
      const nx = -dy / len;
      const ny = dx / len;
      const segs = 5;
      const seed = fx.arcSeed[i] ^ (boilTick * 2654435761);
      let px = x1;
      let py = y1;
      for (let k = 1; k <= segs; k++) {
        const u = k / segs;
        let qx = x1 + dx * u;
        let qy = y1 + dy * u;
        if (k < segs) {
          const hk = hash2i(seed + k * 29, i * 11 + 5);
          const off = (((hk & 0xff) / 255) - 0.5) * Math.min(18, len * 0.36);
          qx += nx * off;
          qy += ny * off;
        }
        this.stampPixelLine(gfx, px, py, qx, qy, 4, 3);
        px = qx;
        py = qy;
      }
      this.stampPixelDiamond(gfx, x2, y2, 4, 2);
      drewInk = true;
    }

    for (let i = 0; i < NEURAL_POOL_SIZE; i++) {
      const st = fx.neuralState[i];
      if (st === 0) continue;
      const tx = fx.neuralX[i] - camX;
      const ty = fx.neuralY[i] - camY;
      if (tx < -limX || tx > limX || ty < -limY || ty > limY) continue;
      const r = fx.neuralRadius[i];

      if (st === 1) {
        // Telegrafiado: diana angular de fisuras en píxel duro cerrándose al centro
        const prog = 1 - Math.max(0, fx.neuralTimer[i] / Math.max(0.01, fx.neuralDuration[i]));
        const ringR = r * (1.0 - prog * 0.55);
        const steps = Math.max(12, Math.min(28, Math.round(ringR * 0.4)));
        for (let s = 0; s < steps; s += 2) {
          const a = (s / steps) * Math.PI * 2;
          gfx.rect(Math.round(tx + Math.cos(a) * ringR) - 1, Math.round(ty + Math.sin(a) * ringR) - 1, 2, 2);
        }
        this.stampPixelDiamond(gfx, tx, ty, 4 + prog * 6, 3);
        drewInk = true;
      } else if (st === 2) {
        // Impacto neural: tronco biomecánico bajando desde la oscuridad superior
        const ox = tx + fx.neuralOriginOffsetX[i];
        const oy = Math.max(-this.halfH - 40, ty - (this.halfH + 120));
        const dx = tx - ox;
        const dy = ty - oy;
        const len = Math.sqrt(dx * dx + dy * dy) || 1;
        const nx = -dy / len;
        const ny = dx / len;
        const nodes = 11;
        const seed = fx.neuralSeed[i] + boilTick * 73;
        let px = ox;
        let py = oy;
        for (let k = 1; k <= nodes; k++) {
          const u = k / nodes;
          let qx = ox + dx * u;
          let qy = oy + dy * u;
          if (k < nodes) {
            const hk = hash2i(seed + k * 41, i * 19);
            const off = (((hk & 0xff) / 255) - 0.5) * 44;
            qx += nx * off;
            qy += ny * off;
          }
          this.stampPixelLine(gfx, px, py, qx, qy, 8, 4);
          if (k > 2 && k < nodes - 1 && (k & 1) === 0) {
            const hb = hash2i(seed + k * 83, 7);
            const side = (hb & 1) === 0 ? 1 : -1;
            const bLen = 22 + ((hb >>> 2) & 31);
            const bx = qx + nx * side * bLen + (dx / len) * 14;
            const by = qy + ny * side * bLen + (dy / len) * 14;
            this.stampPixelLine(gfx, qx, qy, bx, by, 4, 3);
          }
          px = qx;
          py = qy;
        }
        this.stampPixelDiamond(gfx, tx, ty, Math.max(12, r * 0.42), 4);
        drewInk = true;
      }
    }

    // Lote 2 pase tinta: costillas del suelo y fauces de sombra rota (desgarradas, sin bloques sólidos)
    for (let i = 0; i < RIB_POOL_SIZE; i++) {
      const st = fx.ribState[i];
      if (st === 0) continue;
      const sx = fx.ribX[i] - camX;
      const sy = fx.ribY[i] - camY;
      if (sx < -limX || sx > limX || sy < -limY || sy > limY) continue;
      if (st === 1) {
        // Grieta anticipando el brote de la costilla
        gfx.rect(Math.round(sx) - 2, Math.round(sy) - 2, 4, 4);
        drewInk = true;
      } else if (st === 2) {
        const ratio = Math.max(0, fx.ribTimer[i] / Math.max(0.01, fx.ribDuration[i]));
        const pop = ratio > 0.82 ? (1 - ratio) / 0.18 : Math.min(1, ratio * 1.6);
        const h = fx.ribHeight[i] * pop;
        const leanX = Math.cos(fx.ribAng[i]) * (h * 0.35);
        const tipX = sx + leanX;
        const tipY = sy - h;
        this.stampPixelDiamond(gfx, sx, sy, 5, 2);
        this.stampPixelLine(gfx, sx - 2, sy, tipX, tipY, 6, 3);
        this.stampPixelLine(gfx, sx + 2, sy, tipX, tipY, 5, 3);
        drewInk = true;
      }
    }

    for (let i = 0; i < MAW_POOL_SIZE; i++) {
      const st = fx.mawState[i];
      if (st === 0) continue;
      const mx = fx.mawX[i] - camX;
      const my = fx.mawY[i] - camY;
      if (mx < -limX || mx > limX || my < -limY || my > limY) continue;

      const ang = fx.mawAng[i];
      const range = fx.mawRange[i];
      const halfArc = fx.mawHalfArc[i];
      const prog = 1 - Math.max(0, fx.mawTimer[i] / Math.max(0.01, fx.mawDuration[i]));
      const fade = st === 1 ? 0.65 + prog * 0.35 : Math.max(0, 1 - prog * 1.15);
      if (fade <= 0.04) continue;

      const jawOpen = st === 1 ? 0.7 + prog * 0.3 : Math.max(0, 1 - prog * 3.8);
      const jawSpread = halfArc * (0.1 + jawOpen * 0.9);
      const wisps = 9;

      // Curvas desgarradas de humo/tinta negra con colmillos de sombra que se cierran y se deshacen
      for (const side of [-1, 1]) {
        for (let s = 0; s < wisps; s++) {
          const u = s / (wisps - 1);
          const h = hash2i(i * 97 + s * 41 + boilTick * 13, side > 0 ? 5 : 19);
          // Disolución progresiva al cerrar
          if (st === 2 && ((h & 0xff) / 255) > fade * 1.15) continue;

          const a = ang + side * jawSpread * (1 - u * 0.45);
          const jitterR = (((h >>> 8) & 0x1f) / 31 - 0.5) * 6;
          const rr = 12 + (range - 12) * u + jitterR;
          const qx = mx + Math.cos(a) * rr;
          const qy = my + Math.sin(a) * rr;

          const sz = (st === 2 && prog < 0.25) ? 4 : (((h >>> 13) & 3) === 0 ? 3 : 2);
          gfx.rect(Math.round(qx) - (sz >> 1), Math.round(qy) - (sz >> 1), sz, sz);

          // Motas sueltas de sombra hacia el exterior
          if ((h & 1) === 0) {
            const outA = a + side * (0.15 + ((h >>> 15) & 7) * 0.04);
            const outR = rr + 4 + ((h >>> 18) & 7);
            gfx.rect(
              Math.round(mx + Math.cos(outA) * outR),
              Math.round(my + Math.sin(outA) * outR),
              2,
              2
            );
          }

          // Hilachas finas de colmillo negro apuntando hacia dentro de la mordida
          if (s > 1 && s < wisps - 1 && (s % 2) === 0) {
            const fangLen = (6 + (h & 7)) * fade * (st === 2 && prog < 0.35 ? 1.45 : 1.0);
            const inX = Math.cos(a - side * 1.35);
            const inY = Math.sin(a - side * 1.35);
            this.stampPixelLine(gfx, qx, qy, qx + inX * fangLen, qy + inY * fangLen, 2, 2);
          }
        }
      }

      // En el instante del cierre: grieta de sombra quebrada en el centro del mordisco
      if (st === 2 && prog < 0.38) {
        const cx = mx + Math.cos(ang) * (range * 0.56);
        const cy = my + Math.sin(ang) * (range * 0.56);
        const spread = 16 + prog * 48;
        for (let d = 0; d < 10; d++) {
          const hd = hash2i(i * 53 + d * 29 + boilTick * 7, 41);
          const da = ang + (((hd & 0xff) / 255) - 0.5) * 1.8;
          const dr = ((hd >>> 8) & 0xff) / 255 * spread;
          const dx = Math.round(cx + Math.cos(da) * dr);
          const dy = Math.round(cy + Math.sin(da) * dr);
          gfx.rect(dx, dy, (hd & 1) === 0 ? 3 : 2, 2);
        }
      }
      drewInk = true;
    }

    // Lote 3 pase tinta: Agujero de tinta, Ojo centinela, Eco gemelo y Parásitos buscadores
    for (let i = 0; i < VORTEX_POOL_SIZE; i++) {
      const st = fx.vortexState[i];
      if (st === 0) continue;
      const vx = fx.vortexX[i] - camX;
      const vy = fx.vortexY[i] - camY;
      if (vx < -limX || vx > limX || vy < -limY || vy > limY) continue;
      const pullR = fx.vortexPullR[i];
      const prog = 1 - Math.max(0, fx.vortexTimer[i] / Math.max(0.01, fx.vortexDuration[i]));

      if (st === 1) {
        const pulse = Math.sin(t * 9 + i * 2.3) * 1.5;
        const coreR = Math.max(6, Math.min(13, pullR * 0.14) + pulse);
        this.stampPixelDiamond(gfx, vx, vy, coreR, 2);
        const rot = t * 4.2 + i * 2.1;
        const arms = 3;
        for (let aIdx = 0; aIdx < arms; aIdx++) {
          const baseA = rot + (aIdx / arms) * Math.PI * 2;
          for (let p = 0; p < 5; p++) {
            const u = p / 4;
            const rr = coreR + 3 + u * (pullR * 0.62);
            const a = baseA + u * 1.45;
            const sz = u < 0.4 ? 3 : 2;
            gfx.rect(Math.round(vx + Math.cos(a) * rr) - 1, Math.round(vy + Math.sin(a) * rr) - 1, sz, sz);
          }
        }
      } else if (st === 2) {
        const burstR = pullR * (0.2 + prog * 0.72);
        for (let s = 0; s < 16; s++) {
          const h = hash2i(i * 89 + s * 31 + boilTick, 97);
          const a = (s / 16) * Math.PI * 2 + (((h & 0xf) / 15) - 0.5) * 0.25;
          const r0 = Math.max(4, burstR * 0.55);
          const r1 = burstR + ((h >>> 4) & 7);
          this.stampPixelLine(gfx, vx + Math.cos(a) * r0, vy + Math.sin(a) * r0, vx + Math.cos(a) * r1, vy + Math.sin(a) * r1, 3, 2);
        }
        if (prog < 0.55) {
          this.stampPixelDiamond(gfx, vx, vy, 12 * (1 - prog * 1.4), 2);
        }
      }
      drewInk = true;
    }

    for (let i = 0; i < fx.eyeActiveCount; i++) {
      const ex = fx.eyeX[i] - camX;
      const ey = fx.eyeY[i] - camY;
      if (ex < -limX || ex > limX || ey < -limY || ey > limY) continue;
      // Cuenco negro orgánico + hilachas colgantes debajo del ojo
      gfx.rect(Math.round(ex) - 6, Math.round(ey) - 3, 12, 6);
      gfx.rect(Math.round(ex) - 4, Math.round(ey) - 5, 8, 10);
      const sway = Math.sin(t * 7 + i * 2.4) * 2;
      gfx.rect(Math.round(ex - 3 + sway * 0.5), Math.round(ey) + 5, 2, 3);
      gfx.rect(Math.round(ex + 1 - sway * 0.4), Math.round(ey) + 5, 2, 4);
      gfx.rect(Math.round(ex + sway), Math.round(ey) + 8, 1, 2);
      drewInk = true;
    }

    for (let i = 0; i < LARVA_POOL_SIZE; i++) {
      if (fx.larvaActive[i] === 0) continue;
      const lx = fx.larvaX[i] - camX;
      const ly = fx.larvaY[i] - camY;
      if (lx < -limX || lx > limX || ly < -limY || ly > limY) continue;
      const vx = fx.larvaVx[i];
      const vy = fx.larvaVy[i];
      const vLen = Math.sqrt(vx * vx + vy * vy) || 1;
      const bx = -vx / vLen;
      const by = -vy / vLen;
      const px = -by;
      const py = bx;
      const ph = t * 18 + fx.larvaPhase[i];
      // Cabeza compacta + 3 segmentos de cola serpenteando
      gfx.rect(Math.round(lx) - 2, Math.round(ly) - 2, 4, 4);
      for (let seg = 1; seg <= 3; seg++) {
        const dist = seg * 3.1;
        const wag = Math.sin(ph - seg * 1.35) * (0.9 + seg * 0.55);
        const sx = Math.round(lx + bx * dist + px * wag);
        const sy = Math.round(ly + by * dist + py * wag);
        const sz = seg < 3 ? 2 : 1;
        gfx.rect(sx - (sz >> 1), sy - (sz >> 1), sz, sz);
      }
      drewInk = true;
    }

    if (drewInk) {
      gfx.fill(HEX_INK);
    }

    // 2. Pase blanco hueso (#FAF7F4): núcleos de energía dura para máximo contraste en B&N
    let drewWhite = false;

    if (hasSaws && creature.transcended) {
      const bCount = fx.sawBladeCount;
      const baseR = fx.sawBladeR;
      const crx = creature.x;
      const cry = creature.y;
      for (let b = 0; b < bCount; b++) {
        const ox = fx.sawX[b];
        const oy = fx.sawY[b];
        const dxO = ox - crx;
        const dyO = oy - cry;
        const orbR = Math.sqrt(dxO * dxO + dyO * dyO) || 1;
        const orbAng = Math.atan2(dyO, dxO);
        const pulse = 1 + Math.sin(t * 7.2 + b * 2.15) * 0.14;
        const coreR = baseR * 0.85 * pulse;
        const bx = ox - camX;
        const by = oy - camY;
        const tailA = orbAng - 0.34;
        const tailX = crx + Math.cos(tailA) * orbR - camX;
        const tailY = cry + Math.sin(tailA) * orbR - camY;
        this.stampPixelLine(gfx, tailX, tailY, bx, by, coreR * 0.82, 4);
        this.stampPixelDiamond(gfx, bx, by, coreR, 2);
        const lAng = t * 4.4 + b * 1.9;
        this.stampPixelDiamond(
          gfx,
          bx + Math.cos(lAng) * (coreR * 0.55),
          by + Math.sin(lAng) * (coreR * 0.55),
          coreR * 0.58,
          2
        );
        drewWhite = true;
      }
    }

    for (let i = 0; i < SHADOW_WAVE_POOL_SIZE; i++) {
      if (fx.waveActive[i] === 0) continue;
      const lifeRatio = fx.waveLife[i] / Math.max(0.01, fx.waveMaxLife[i]);
      if (lifeRatio < 0.22) continue;
      const cx = fx.waveX[i] - camX;
      const cy = fx.waveY[i] - camY;
      const r = Math.max(4, fx.waveRadius[i] - 2);
      if (cx + r < -limX || cx - r > limX || cy + r < -limY || cy - r > limY) continue;
      const segs = 12;
      const stepA = (Math.PI * 2) / segs;
      for (let s = 0; s < segs; s += 2) {
        const a0 = s * stepA;
        const a1 = (s + 1) * stepA;
        this.stampPixelLine(
          gfx,
          cx + Math.cos(a0) * r,
          cy + Math.sin(a0) * r,
          cx + Math.cos(a1) * r,
          cy + Math.sin(a1) * r,
          2,
          4
        );
      }
      drewWhite = true;
    }

    for (let i = 0; i < CHAIN_ARC_POOL_SIZE; i++) {
      if (fx.arcActive[i] === 0) continue;
      const lifeRatio = fx.arcLife[i] / Math.max(0.01, fx.arcMaxLife[i]);
      if (lifeRatio < 0.25) continue;
      const x1 = fx.arcX1[i] - camX;
      const y1 = fx.arcY1[i] - camY;
      const x2 = fx.arcX2[i] - camX;
      const y2 = fx.arcY2[i] - camY;
      if (
        (x1 < -limX && x2 < -limX) ||
        (x1 > limX && x2 > limX) ||
        (y1 < -limY && y2 < -limY) ||
        (y1 > limY && y2 > limY)
      ) {
        continue;
      }
      const dx = x2 - x1;
      const dy = y2 - y1;
      const len = Math.sqrt(dx * dx + dy * dy) || 1;
      const nx = -dy / len;
      const ny = dx / len;
      const segs = 5;
      const seed = fx.arcSeed[i] ^ (boilTick * 2654435761);
      let px = x1;
      let py = y1;
      for (let k = 1; k <= segs; k++) {
        const u = k / segs;
        let qx = x1 + dx * u;
        let qy = y1 + dy * u;
        if (k < segs) {
          const hk = hash2i(seed + k * 29, i * 11 + 5);
          const off = (((hk & 0xff) / 255) - 0.5) * Math.min(18, len * 0.36);
          qx += nx * off;
          qy += ny * off;
        }
        this.stampPixelLine(gfx, px, py, qx, qy, 2, 3);
        px = qx;
        py = qy;
      }
      gfx.rect(Math.round(x2) - 2, Math.round(y2) - 2, 4, 4);
      drewWhite = true;
    }

    for (let i = 0; i < NEURAL_POOL_SIZE; i++) {
      const st = fx.neuralState[i];
      if (st === 0) continue;
      const tx = fx.neuralX[i] - camX;
      const ty = fx.neuralY[i] - camY;
      if (tx < -limX || tx > limX || ty < -limY || ty > limY) continue;
      const r = fx.neuralRadius[i];

      if (st === 1) {
        if ((boilTick & 1) === 0) {
          gfx.rect(Math.round(tx) - 2, Math.round(ty) - 2, 4, 4);
          drewWhite = true;
        }
      } else if (st === 2) {
        const lifeRatio = fx.neuralTimer[i] / Math.max(0.01, fx.neuralDuration[i]);
        if (lifeRatio < 0.25) continue;
        const ox = tx + fx.neuralOriginOffsetX[i];
        const oy = Math.max(-this.halfH - 40, ty - (this.halfH + 120));
        const dx = tx - ox;
        const dy = ty - oy;
        const len = Math.sqrt(dx * dx + dy * dy) || 1;
        const nx = -dy / len;
        const ny = dx / len;
        const nodes = 11;
        const seed = fx.neuralSeed[i] + boilTick * 73;
        let px = ox;
        let py = oy;
        for (let k = 1; k <= nodes; k++) {
          const u = k / nodes;
          let qx = ox + dx * u;
          let qy = oy + dy * u;
          if (k < nodes) {
            const hk = hash2i(seed + k * 41, i * 19);
            const off = (((hk & 0xff) / 255) - 0.5) * 44;
            qx += nx * off;
            qy += ny * off;
          }
          this.stampPixelLine(gfx, px, py, qx, qy, lifeRatio > 0.65 ? 4 : 2, 4);
          px = qx;
          py = qy;
        }
        this.stampPixelDiamond(gfx, tx, ty, lifeRatio > 0.6 ? Math.max(8, r * 0.28) : 6, 3);
        drewWhite = true;
      }
    }

    // Lote 2 pase blanco hueso: solo espinas óseas (órbita y fauces ahora son 100% tinta/sombra negra)
    for (let i = 0; i < RIB_POOL_SIZE; i++) {
      if (fx.ribState[i] !== 2) continue;
      const sx = fx.ribX[i] - camX;
      const sy = fx.ribY[i] - camY;
      if (sx < -limX || sx > limX || sy < -limY || sy > limY) continue;
      const ratio = Math.max(0, fx.ribTimer[i] / Math.max(0.01, fx.ribDuration[i]));
      const pop = ratio > 0.82 ? (1 - ratio) / 0.18 : Math.min(1, ratio * 1.6);
      const h = fx.ribHeight[i] * pop;
      const leanX = Math.cos(fx.ribAng[i]) * (h * 0.35);
      const tipX = sx + leanX;
      const tipY = sy - h;
      this.stampPixelLine(gfx, sx, sy - 1, tipX, tipY, ratio > 0.65 ? 3 : 2, 2);
      drewWhite = true;
    }

    // Lote 3 pase blanco hueso: fisuras del agujero de tinta, esclerótica de ojos centinela, mirada del eco y chispa de larvas
    for (let i = 0; i < VORTEX_POOL_SIZE; i++) {
      const st = fx.vortexState[i];
      if (st === 0) continue;
      const vx = fx.vortexX[i] - camX;
      const vy = fx.vortexY[i] - camY;
      if (vx < -limX || vx > limX || vy < -limY || vy > limY) continue;
      const pullR = fx.vortexPullR[i];
      const prog = 1 - Math.max(0, fx.vortexTimer[i] / Math.max(0.01, fx.vortexDuration[i]));
      if (st === 1) {
        const coreR = Math.max(6, Math.min(13, pullR * 0.14));
        const rot = -t * 5.0 + i;
        for (let k = 0; k < 5; k++) {
          const a = rot + (k / 5) * Math.PI * 2;
          gfx.rect(Math.round(vx + Math.cos(a) * (coreR + 2)), Math.round(vy + Math.sin(a) * (coreR + 2)), 2, 2);
        }
        drewWhite = true;
      } else if (st === 2 && prog < 0.72) {
        this.stampPixelDiamond(gfx, vx, vy, 9 * (1 - prog * 0.8), 2);
        drewWhite = true;
      }
    }

    for (let i = 0; i < fx.eyeActiveCount; i++) {
      const ex = fx.eyeX[i] - camX;
      const ey = fx.eyeY[i] - camY;
      if (ex < -limX || ex > limX || ey < -limY || ey > limY) continue;
      const blinking = fx.eyeBlink[i] > 0.35;
      if (blinking) {
        gfx.rect(Math.round(ex) - 4, Math.round(ey), 8, 1);
      } else {
        gfx.rect(Math.round(ex) - 4, Math.round(ey) - 2, 8, 4);
        gfx.rect(Math.round(ex) - 2, Math.round(ey) - 3, 4, 6);
      }
      drewWhite = true;
    }

    for (let i = 0; i < LARVA_POOL_SIZE; i++) {
      if (fx.larvaActive[i] === 0) continue;
      const lx = fx.larvaX[i] - camX;
      const ly = fx.larvaY[i] - camY;
      if (lx < -limX || lx > limX || ly < -limY || ly > limY) continue;
      gfx.rect(Math.round(lx), Math.round(ly), 1, 1);
      drewWhite = true;
    }

    if (drewWhite) {
      gfx.fill(HEX_WORM_WHITE);
    }

    // 3. Pase final tinta: pupila vertical del Ojo centinela sobre la esclerótica blanca
    if (fx.eyeActiveCount > 0) {
      let drewPupil = false;
      for (let i = 0; i < fx.eyeActiveCount; i++) {
        if (fx.eyeBlink[i] > 0.35) continue;
        const ex = fx.eyeX[i] - camX;
        const ey = fx.eyeY[i] - camY;
        if (ex < -limX || ex > limX || ey < -limY || ey > limY) continue;
        const px = Math.round(ex + fx.eyeLookX[i] * 2.2);
        const py = Math.round(ey + fx.eyeLookY[i] * 1.1);
        gfx.rect(px - 1, py - 2, 2, 4);
        drewPupil = true;
      }
      if (drewPupil) {
        gfx.fill(HEX_INK);
      }
    }
  }

  private updateHordeSprites(
    enemies: EnemyPool,
    projectiles: ProjectilePool,
    camX: number,
    camY: number,
    t: number,
    lightRadius: number,
    edibleRatio: number,
    mutationFx?: MutationFxPool
  ): void {
    if (!this.dbgShowHorde) {
      this.enemiesDrawn = 0;
      this.enemiesCulled = 0;
      this.projDrawn = 0;
      return;
    }
    const atlas = this.atlas;
    if (!atlas) return;

    const eSprites = this.enemySprites;
    const wSprites = this.wormExtraSprites;
    const pSprites = this.projSprites;
    const bpSprites = this.brightProjSprites;

    const enemyCullR = lightRadius + 40;
    const enemyCullRSq = enemyCullR * enemyCullR;
    let drawn = 0;
    let culled = 0;
    let wormCursor = 0;

    for (let i = 0; i < enemies.capacity; i++) {
      const es = eSprites[i];
      if (enemies.active[i] === 0) {
        if (es.visible) es.visible = false;
        continue;
      }

      const ewx = enemies.x[i];
      const ewy = enemies.y[i];
      const ex = ewx - camX;
      const ey = ewy - camY;
      if (
        ex * ex + ey * ey > enemyCullRSq &&
        !this.isInsideTempLightRing(ewx, ewy, 28, mutationFx)
      ) {
        if (es.visible) es.visible = false;
        culled++;
        continue;
      }
      drawn++;

      const type = enemies.kind[i];
      const edible = enemies.hp[i] <= enemies.maxHp[i] * edibleRatio;
      const grabbed = enemies.state[i] === 1;
      const windingUp = type === ENEMY_SCRIB_CHARGER && enemies.chargeWindup[i] > 0;
      const flash = enemies.hurtFlash[i] > 0;
      const jitterMag = grabbed ? 1.1 : windingUp ? 1.45 : edible ? 0.65 : 0;
      const jx = jitterMag > 0 ? Math.sin(t * 54 + i * 3) * jitterMag : 0;
      const jy = jitterMag > 0 ? Math.cos(t * 48 + i * 2) * jitterMag : 0;

      const boil = (((t * (edible || grabbed || windingUp ? 14 : 11) + i) | 0) % ATLAS_BOIL_FRAMES);
      const state = flash ? 2 : edible ? 1 : 0;

      es.texture = atlas.getEnemyTexture(type, boil, state);
      es.position.set(ex + jx, ey + jy);
      es.rotation = enemies.angle[i];
      const sc = type === ENEMY_SCRIB_MOTHER ? 1.18 : type === ENEMY_SCRIB_TANGLE ? 1.42 : 1.0;
      if (es.scale.x !== sc) es.scale.set(sc, sc);
      if (!es.visible) es.visible = true;

      if (type === ENEMY_SCRIB_WORM) {
        const s1x = enemies.seg1X[i] - camX + jx * 0.5;
        const s1y = enemies.seg1Y[i] - camY + jy * 0.5;
        if (wormCursor < WORM_EXTRA_POOL_SIZE) {
          const ws1 = wSprites[wormCursor++];
          ws1.texture = atlas.getEnemyTexture(ATLAS_WORM_MID_COL, boil, state);
          ws1.position.set(s1x, s1y);
          ws1.rotation = Math.atan2(ey - s1y, ex - s1x);
          if (!ws1.visible) ws1.visible = true;
        }
        if (wormCursor < WORM_EXTRA_POOL_SIZE) {
          const s2x = enemies.seg2X[i] - camX;
          const s2y = enemies.seg2Y[i] - camY;
          const ws2 = wSprites[wormCursor++];
          ws2.texture = atlas.getEnemyTexture(ATLAS_WORM_TAIL_COL, boil, state);
          ws2.position.set(s2x, s2y);
          ws2.rotation = Math.atan2(s1y - s2y, s1x - s2x);
          if (!ws2.visible) ws2.visible = true;
        }
      }
    }

    for (let w = wormCursor; w < WORM_EXTRA_POOL_SIZE; w++) {
      const ws = wSprites[w];
      if (ws.visible) ws.visible = false;
    }

    const dSprites = this.deathSprites;
    for (let d = 0; d < DEATH_POOL_SIZE; d++) {
      const ds = dSprites[d];
      if (enemies.deathActive[d] === 0) {
        if (ds.visible) ds.visible = false;
        continue;
      }
      const dwx = enemies.deathX[d];
      const dwy = enemies.deathY[d];
      const dx = dwx - camX;
      const dy = dwy - camY;
      if (
        dx * dx + dy * dy > enemyCullRSq &&
        !this.isInsideTempLightRing(dwx, dwy, 28, mutationFx)
      ) {
        if (ds.visible) ds.visible = false;
        continue;
      }
      const u = enemies.deathAge[d] / Math.max(0.01, enemies.deathDur[d]);
      const frame = Math.min(DEATH_FRAMES - 1, (u * DEATH_FRAMES) | 0);
      const pop = frame === 0 ? 1.06 : 1.0 + u * 0.22;
      const sc = enemies.deathScale[d] * pop;
      ds.texture = atlas.getDeathTexture(enemies.deathKind[d], frame);
      ds.position.set(dx, dy);
      ds.rotation = enemies.deathAng[d];
      ds.scale.set(sc, sc);
      if (!ds.visible) ds.visible = true;
    }

    const projCullR = lightRadius + 12;
    const projCullRSq = projCullR * projCullR;
    const vpCullX = this.halfW + 32;
    const vpCullY = this.halfH + 32;
    const pgSprites = this.projGlowSprites;
    const bpgSprites = this.brightProjGlowSprites;
    let pDrawn = 0;

    for (let i = 0; i < projectiles.capacity; i++) {
      const ps = pSprites[i];
      const pg = pgSprites[i];
      const bps = bpSprites[i];
      const bpg = bpgSprites[i];
      if (projectiles.active[i] === 0) {
        if (ps.visible) ps.visible = false;
        if (pg && pg.visible) pg.visible = false;
        if (bps && bps.visible) bps.visible = false;
        if (bpg && bpg.visible) bpg.visible = false;
        continue;
      }

      const pwx = projectiles.x[i];
      const pwy = projectiles.y[i];
      const px = pwx - camX;
      const py = pwy - camY;
      const isWhite = projectiles.isWhite[i] === 1;

      if (isWhite) {
        if (ps.visible) ps.visible = false;
        if (pg && pg.visible) pg.visible = false;
        if (px < -vpCullX || px > vpCullX || py < -vpCullY || py > vpCullY) {
          if (bps && bps.visible) bps.visible = false;
          if (bpg && bpg.visible) bpg.visible = false;
          continue;
        }
      } else {
        if (bps && bps.visible) bps.visible = false;
        if (bpg && bpg.visible) bpg.visible = false;
        if (
          px * px + py * py > projCullRSq &&
          !this.isInsideTempLightRing(pwx, pwy, 12, mutationFx)
        ) {
          if (ps.visible) ps.visible = false;
          if (pg && pg.visible) pg.visible = false;
          continue;
        }
      }
      pDrawn++;

      const vx = projectiles.vx[i];
      const vy = projectiles.vy[i];
      const speed = Math.sqrt(vx * vx + vy * vy);
      const ang = Math.atan2(vy, vx);
      const rad = projectiles.radius[i];
      const isBig = rad > 2.6;
      const refR = isBig ? 2.95 : 2.15;
      const sizeScale = Math.max(0.76, Math.min(1.38, rad / refR));
      const smearX = Math.min(1.9, (1.08 + speed * 0.004) * sizeScale);
      const smearY = Math.max(0.78, (0.98 - speed * 0.0007) * sizeScale);

      const frame = Math.abs((projectiles.phase[i] * 0.55) | 0) % PROJ_FRAMES;
      const targetProj = isWhite ? bps : ps;
      const targetGlow = isWhite ? bpg : pg;

      if (targetProj) {
        targetProj.texture = atlas.getProjectileTexture(isBig, frame, isWhite);
        targetProj.position.set(px, py);
        targetProj.rotation = ang;
        targetProj.scale.set(smearX, smearY);
        if (!targetProj.visible) targetProj.visible = true;
      }

      if (targetGlow) {
        targetGlow.position.set(px, py);
        targetGlow.rotation = ang;
        const gs = (isBig ? 0.38 : 0.25) * sizeScale * (isWhite ? 1.28 : 1.0);
        targetGlow.scale.set(gs * (smearX / sizeScale) * 1.12, gs);
        targetGlow.alpha = isWhite ? (isBig ? 0.42 : 0.3) : isBig ? 0.26 : 0.16;
        if (!targetGlow.visible) targetGlow.visible = true;
      }
    }

    this.enemiesDrawn = drawn;
    this.enemiesCulled = culled;
    this.projDrawn = pDrawn;
  }

  private drawSumiTaper(
    gfx: Graphics,
    x0: number,
    y0: number,
    x1: number,
    y1: number,
    r0: number,
    r1: number,
    color: number,
    alpha: number
  ): void {
    const dx = x1 - x0;
    const dy = y1 - y0;
    const dist = Math.sqrt(dx * dx + dy * dy);
    if (dist < 0.2) return;
    const nx = -dy / dist;
    const ny = dx / dist;
    gfx
      .moveTo(x0 + nx * r0, y0 + ny * r0)
      .lineTo(x1 + nx * r1, y1 + ny * r1)
      .lineTo(x1 - nx * r1, y1 - ny * r1)
      .lineTo(x0 - nx * r0, y0 - ny * r0)
      .closePath()
      .fill({ color, alpha });
  }

  private drawGrabTendrilsInk(
    gfx: Graphics,
    creature: Creature,
    camX: number,
    camY: number,
    inkHex: number,
    boneTipHex: number
  ): void {
    if (creature.activeGrabCount === 0) return;

    const mouthX = creature.x - camX + creature.jawReachX * 0.7;
    const mouthY = creature.y - camY + creature.jawReachY * 0.7;
    const mutBonus = Math.min(1.9, creature.abyssalTonguesRank * 0.38);

    for (let slot = 0; slot < EAT_POOL_SIZE; slot++) {
      if (creature.grabActive[slot] === 0) continue;

      const isEnemy = creature.grabKind[slot] >= 1;
      const thickBonus = mutBonus + (isEnemy ? 0.65 : 0);

      const tipX = creature.grabTipX[slot] - camX;
      const tipY = creature.grabTipY[slot] - camY;
      const dx = tipX - mouthX;
      const dy = tipY - mouthY;
      const dist = Math.sqrt(dx * dx + dy * dy);
      if (dist < 0.5) continue;

      const perpX = -dy / dist;
      const perpY = dx / dist;
      const tension = creature.grabPhase[slot] === 0 ? 1 : 0.42;
      const arcSpread = 0.7 + (slot % 3) * 0.28;
      const bend =
        Math.sin(creature.time * 18 + slot * 2.1) * 3.2 * tension +
        creature.grabCurveSign[slot] * Math.min(7.5, dist * 0.22 * arcSpread) * tension;
      const midX = (mouthX + tipX) * 0.5 + perpX * bend;
      const midY = (mouthY + tipY) * 0.5 + perpY * bend;

      const segs = 7;
      let prevX = mouthX;
      let prevY = mouthY;
      let prevR = 2.6 + thickBonus;
      for (let s = 1; s <= segs; s++) {
        const u = s / segs;
        const inv = 1 - u;
        const nx = inv * inv * mouthX + 2 * inv * u * midX + u * u * tipX;
        const ny = inv * inv * mouthY + 2 * inv * u * midY + u * u * tipY;
        const nr = Math.max(0.45, 0.55 + (1 - u) * (2.05 + thickBonus));
        this.drawSumiTaper(gfx, prevX, prevY, nx, ny, prevR, nr, inkHex, 0.98);
        prevX = nx;
        prevY = ny;
        prevR = nr;
      }

      const knotR = creature.grabPhase[slot] === 1 ? (isEnemy ? 3.2 : 2.3) + mutBonus * 0.35 : 1.35;
      gfx.circle(tipX, tipY, knotR).fill({ color: inkHex, alpha: 1 });
      if (creature.grabPhase[slot] === 1) {
        gfx.circle(tipX, tipY, Math.max(0.7, knotR * 0.34)).fill({ color: boneTipHex, alpha: 0.9 });
      }
    }
  }

  private drawEyesInk(
    gfx: Graphics,
    creature: Creature,
    hx: number,
    hy: number,
    eyeHex: number,
    pupilHex: number,
    boneTipHex: number
  ): void {
    const ex = hx + creature.eyeLookX + creature.jawReachX * 0.45;
    const ey = hy + creature.eyeLookY + creature.jawReachY * 0.45;
    const speedRatio = creature.speed / 72;
    const openFactor =
      (1 - creature.blinkAmount) * (1 - speedRatio * 0.2 + creature.eyeDilate * 0.28);
    const eyeRx = 2.75 + creature.eyeDilate * 0.65 + (1 - Math.min(1, openFactor)) * 0.28;
    const eyeRy = Math.max(0.45, 2.4 * openFactor);

    if (creature.blinkAmount < 0.88) {
      gfx.ellipse(ex, ey, eyeRx, eyeRy).fill({ color: eyeHex, alpha: 0.98 });
      if (openFactor > 0.42) {
        const px = ex + creature.eyeLookX * 0.32;
        const py = ey + creature.eyeLookY * 0.32;
        gfx.ellipse(px, py, Math.max(0.65, eyeRx * 0.32), Math.max(0.8, eyeRy * 0.56)).fill({
          color: pupilHex,
          alpha: 0.96,
        });
      }
    } else {
      gfx.moveTo(ex - 2.6, ey).lineTo(ex + 2.6, ey).stroke({ width: 1.0, color: boneTipHex, alpha: 0.82, cap: 'round' });
    }

    if (creature.microEyeOpen > 0.35 && creature.blinkAmount < 0.6) {
      const perpX = -Math.sin(creature.heading);
      const perpY = Math.cos(creature.heading);
      const offDist = 3.9;
      const mx0 = ex - Math.cos(creature.heading) * 1.1;
      const my0 = ey - Math.sin(creature.heading) * 1.1;
      gfx.circle(mx0 + perpX * offDist, my0 + perpY * offDist, 1.0).fill({ color: eyeHex, alpha: 0.92 });
      gfx.circle(mx0 - perpX * offDist, my0 - perpY * offDist, 1.0).fill({ color: eyeHex, alpha: 0.92 });
    }
  }

  private drawGrabTendrils(creature: Creature, hOffX: number, hOffY: number): void {
    if (creature.activeGrabCount === 0) return;

    const mouthX = creature.x - hOffX + creature.jawReachX * 0.7;
    const mouthY = creature.y - hOffY + creature.jawReachY * 0.7;
    const mutBonus = Math.min(1.9, creature.abyssalTonguesRank * 0.38);

    for (let slot = 0; slot < EAT_POOL_SIZE; slot++) {
      if (creature.grabActive[slot] === 0) continue;

      const isEnemy = creature.grabKind[slot] >= 1;
      const thickBonus = mutBonus + (isEnemy ? 0.65 : 0);

      const tipX = creature.grabTipX[slot] - hOffX;
      const tipY = creature.grabTipY[slot] - hOffY;
      const dx = tipX - mouthX;
      const dy = tipY - mouthY;
      const dist = Math.sqrt(dx * dx + dy * dy);
      if (dist < 0.5) continue;

      const perpX = -dy / dist;
      const perpY = dx / dist;
      const tension = creature.grabPhase[slot] === 0 ? 1 : 0.42;
      const arcSpread = 0.7 + (slot % 3) * 0.28;
      const bend =
        Math.sin(creature.time * 18 + slot * 2.1) * 3.2 * tension +
        creature.grabCurveSign[slot] * Math.min(7.5, dist * 0.22 * arcSpread) * tension;
      const midX = (mouthX + tipX) * 0.5 + perpX * bend;
      const midY = (mouthY + tipY) * 0.5 + perpY * bend;

      const segs = 6;
      let prevX = mouthX;
      let prevY = mouthY;
      let prevR = 2.6 + thickBonus;

      for (let s = 1; s <= segs; s++) {
        const u = s / segs;
        const inv = 1 - u;
        const nx = inv * inv * mouthX + 2 * inv * u * midX + u * u * tipX;
        const ny = inv * inv * mouthY + 2 * inv * u * midY + u * u * tipY;
        const nr = 0.85 + (1 - u) * (1.75 + thickBonus);
        this.drawTaperedLine(prevX, prevY, nx, ny, prevR, nr);
        prevX = nx;
        prevY = ny;
        prevR = nr;
      }

      const knotR = creature.grabPhase[slot] === 1 ? (isEnemy ? 3.5 : 2.5) + mutBonus * 0.4 : 1.5;
      this.drawInkDisk(tipX, tipY, knotR);
    }
  }

  private stampMetaball(cx: number, cy: number, radius: number, strength: number): void {
    const field = this.field;
    const influence = radius * 1.72;
    const minX = Math.max(0, Math.floor(cx - influence));
    const maxX = Math.min(HERO_BUF_SIZE - 1, Math.ceil(cx + influence));
    const minY = Math.max(0, Math.floor(cy - influence));
    const maxY = Math.min(HERO_BUF_SIZE - 1, Math.ceil(cy + influence));
    if (minX > maxX || minY > maxY) return;
    if (minX < this.fieldDirtyMinX) this.fieldDirtyMinX = minX;
    if (maxX > this.fieldDirtyMaxX) this.fieldDirtyMaxX = maxX;
    if (minY < this.fieldDirtyMinY) this.fieldDirtyMinY = minY;
    if (maxY > this.fieldDirtyMaxY) this.fieldDirtyMaxY = maxY;
    const rSq = radius * radius;
    const maxDSq = influence * influence;

    for (let py = minY; py <= maxY; py++) {
      const dy = py - cy;
      const dySq = dy * dy;
      const rowOffset = py * HERO_BUF_SIZE;
      for (let px = minX; px <= maxX; px++) {
        const dx = px - cx;
        const dSq = dx * dx + dySq;
        if (dSq >= maxDSq) continue;
        field[rowOffset + px] += (rSq / (dSq + 1.0)) * strength;
      }
    }
  }

  private stampMbMetaball(cx: number, cy: number, radius: number, strength: number): void {
    const field = this.mbField;
    const influence = radius * 1.48;
    const minX = Math.max(0, Math.floor(cx - influence));
    const maxX = Math.min(MB_BUF_SIZE - 1, Math.ceil(cx + influence));
    const minY = Math.max(0, Math.floor(cy - influence));
    const maxY = Math.min(MB_BUF_SIZE - 1, Math.ceil(cy + influence));
    if (minX > maxX || minY > maxY) return;
    if (minX < this.mbDirtyMinX) this.mbDirtyMinX = minX;
    if (maxX > this.mbDirtyMaxX) this.mbDirtyMaxX = maxX;
    if (minY < this.mbDirtyMinY) this.mbDirtyMinY = minY;
    if (maxY > this.mbDirtyMaxY) this.mbDirtyMaxY = maxY;
    const infSq = influence * influence;
    const invInfSq = 1 / infSq;
    for (let py = minY; py <= maxY; py++) {
      const dy = py - cy;
      const dySq = dy * dy;
      const rowOffset = py * MB_BUF_SIZE;
      for (let px = minX; px <= maxX; px++) {
        const dx = px - cx;
        const dSq = dx * dx + dySq;
        if (dSq >= infSq) continue;
        // Caída (1 - r²)⁴ sin Math.sqrt(): mantiene la silueta original del minijefe
        const q = 1 - dSq * invInfSq;
        const q2 = q * q;
        const idx = rowOffset + px;
        const next = field[idx] + strength * q2 * q2;
        field[idx] = next > 3.5 ? 3.5 : next;
      }
    }
  }

  private drawMiniboss(
    mb: CrawlMiniboss | undefined,
    camX: number,
    camY: number,
    t: number
  ): void {
    const bodyLayer = this.mbBodyLayer;
    const fxLayer = this.mbFxLayer;
    const fxGfx = this.mbFxGfx;
    const inkGfx = this.mbInkGfx;
    const shadowGfx = this.mbShadowGfx;
    const bodySprite = this.mbBodySprite;
    if (!bodyLayer || !fxLayer || !fxGfx || !inkGfx || !shadowGfx || !bodySprite) return;

    if (!this.dbgShowMiniboss || !mb || !mb.isAlive()) {
      bodyLayer.visible = false;
      fxLayer.visible = false;
      this.mbWasAlive = false;
      return;
    }

    bodyLayer.visible = true;
    fxLayer.visible = true;

    const isHurt = mb.hurtFlash > 0 && ((t * 42) | 0) % 2 === 0;
    this.mbUploadTick = (this.mbUploadTick + 1) & 1;
    const shouldRebuild = !this.mbWasAlive || this.mbUploadTick === 0 || isHurt;
    this.mbWasAlive = true;

    if (shouldRebuild) {
      // 1. Limpiar solo la región sucia previa del sub-buffer metaball del minijefe
      const mbPixels = this.mbPixels;
      const mbField = this.mbField;
      if (this.mbDirtyMaxY >= this.mbDirtyMinY && this.mbDirtyMaxX >= this.mbDirtyMinX) {
        const dMinX = this.mbDirtyMinX;
        const dMaxX = this.mbDirtyMaxX;
        for (let py = this.mbDirtyMinY; py <= this.mbDirtyMaxY; py++) {
          const row = py * MB_BUF_SIZE;
          mbField.fill(0, row + dMinX, row + dMaxX + 1);
          mbPixels.fill(0, row + dMinX, row + dMaxX + 1);
        }
      }
      this.mbDirtyMinX = MB_BUF_SIZE;
      this.mbDirtyMinY = MB_BUF_SIZE;
      this.mbDirtyMaxX = -1;
      this.mbDirtyMaxY = -1;

      const offX = mb.x - MB_BUF_HALF;
      const offY = mb.y - MB_BUF_HALF;
      const breath = Math.sin(mb.breathPhase) * 1.8;
      const coreR = MINIBOSS_BODY_RADIUS * 0.84 + breath + mb.squash * 4.5;

      // Núcleo principal, abdomen, cabeza chata y ancha con mandíbulas divididas, 5 lóbulos y hombros
      this.stampMbMetaball(MB_BUF_HALF, MB_BUF_HALF, coreR, 1.48);
      this.stampMbMetaball(mb.abdX - offX, mb.abdY - offY, 27 - mb.squash * 2.5, 1.25);
      const hCos = Math.cos(mb.heading);
      const hSin = Math.sin(mb.heading);
      const hLatX = -hSin;
      const hLatY = hCos;
      const jawOpen = mb.beamOpenAmount;
      const jawFwd = 24.5 + jawOpen * 2.8;
      const jawSpread = 14.5 + jawOpen * 5.4;
      // Puente craneal bajo y ancho que une la cabeza chata a la masa sin cuello fino
      this.stampMbMetaball(MB_BUF_HALF + hCos * 16.5, MB_BUF_HALF + hSin * 16.5, 20.5, 1.12);
      // Dos lóbulos mandibulares planos que se ensanchan y separan al abrir la boca
      this.stampMbMetaball(
        MB_BUF_HALF + hCos * jawFwd - hLatX * jawSpread,
        MB_BUF_HALF + hSin * jawFwd - hLatY * jawSpread,
        14.5,
        1.16
      );
      this.stampMbMetaball(
        MB_BUF_HALF + hCos * jawFwd + hLatX * jawSpread,
        MB_BUF_HALF + hSin * jawFwd + hLatY * jawSpread,
        14.5,
        1.16
      );
      // Borde frontal chato que se retrae hacia atrás cuando ruge el rayo
      this.stampMbMetaball(
        MB_BUF_HALF + hCos * (25.5 - jawOpen * 4.5),
        MB_BUF_HALF + hSin * (25.5 - jawOpen * 4.5),
        14.2 - jawOpen * 3.0,
        0.96
      );
      for (let i = 0; i < MINIBOSS_LOBE_COUNT; i++) {
        this.stampMbMetaball(
          mb.lobeWorldX[i] - offX,
          mb.lobeWorldY[i] - offY,
          mb.lobeRadius[i],
          0.78
        );
      }
      for (let s = 0; s < 2; s++) {
        this.stampMbMetaball(mb.armShoulderX[s] - offX, mb.armShoulderY[s] - offY, 13.5, 0.92);
      }
      // Puente metaball continuo entre abdomen y raíz de la cola para evitar cortes o muescas
      this.stampMbMetaball(mb.tailX[0] - offX, mb.tailY[0] - offY, 20.5, 1.06);
      this.stampMbMetaball(mb.tailX[1] - offX, mb.tailY[1] - offY, 14.5, 0.94);
      this.stampMbMetaball(mb.tailX[2] - offX, mb.tailY[2] - offY, 10.0, 0.82);

      const bodyRGB = isHurt ? COL_BONE_RESIDUE & 0x00ffffff : COL_INK & 0x00ffffff;
      const bristleTick = (t * 7) | 0;

      const dMinY = Math.max(0, this.mbDirtyMinY);
      const dMaxY = Math.min(MB_BUF_SIZE - 1, this.mbDirtyMaxY);
      const dMinX = Math.max(0, this.mbDirtyMinX);
      const dMaxX = Math.min(MB_BUF_SIZE - 1, this.mbDirtyMaxX);
      for (let py = dMinY; py <= dMaxY; py++) {
        const row = py * MB_BUF_SIZE;
        for (let px = dMinX; px <= dMaxX; px++) {
          const idx = row + px;
          const fv = mbField[idx];
          if (fv < 0.78) continue;
          const h = hash2i(px * 11 + bristleTick, py * 19);
          const edgeJitter = (((h & 15) / 15) - 0.5) * 0.16;
          const eff = fv + edgeJitter;
          if (eff <= 0.9) continue;
          let alpha: number;
          if (eff >= 1.12) alpha = 255;
          else {
            const u = (eff - 0.9) / 0.22;
            alpha = Math.min(255, Math.max(0, (u * u * (3 - 2 * u) * 255) | 0));
          }
          if (alpha > 8) mbPixels[idx] = (alpha << 24) | bodyRGB;
        }
      }

      // Subir únicamente el rectángulo sucio (actual ∪ previo)
      const uMinX = Math.max(0, Math.min(this.mbDirtyMinX, this.mbPrevDirtyMinX));
      const uMinY = Math.max(0, Math.min(this.mbDirtyMinY, this.mbPrevDirtyMinY));
      const uMaxX = Math.min(MB_BUF_SIZE - 1, Math.max(this.mbDirtyMaxX, this.mbPrevDirtyMaxX));
      const uMaxY = Math.min(MB_BUF_SIZE - 1, Math.max(this.mbDirtyMaxY, this.mbPrevDirtyMaxY));
      if (uMaxX >= uMinX && uMaxY >= uMinY) {
        this.mbCtx.putImageData(
          this.mbImageData,
          0,
          0,
          uMinX,
          uMinY,
          uMaxX - uMinX + 1,
          uMaxY - uMinY + 1
        );
        this.mbBodySource?.update();
      }
      this.mbPrevDirtyMinX = this.mbDirtyMinX;
      this.mbPrevDirtyMinY = this.mbDirtyMinY;
      this.mbPrevDirtyMaxX = this.mbDirtyMaxX;
      this.mbPrevDirtyMaxY = this.mbDirtyMaxY;
    }

    const inkHex = isHurt ? 0x4a4642 : HEX_INK;
    const sx = mb.x - camX;
    const sy = mb.y - camY;
    bodySprite.position.set(sx, sy);

    // 2. Sombra de contacto pesada
    shadowGfx.clear();
    shadowGfx.ellipse(sx + 4, sy + 9, MINIBOSS_BODY_RADIUS * 1.25, MINIBOSS_BODY_RADIUS * 0.96).fill({
      color: 0x050506,
      alpha: 0.26,
    });
    shadowGfx.ellipse(mb.abdX - camX + 3, mb.abdY - camY + 8, 30, 22).fill({
      color: 0x050506,
      alpha: 0.22,
    });

    // 3. Cola Verlet pesada, brazos IK gruesos, garras y telégrafo del manotazo
    inkGfx.clear();

    // Cola continua y suave que nace dentro del abdomen y se afila en punta orgánica
    const abdSX = mb.abdX - camX;
    const abdSY = mb.abdY - camY;
    const tailCount = MINIBOSS_TAIL_NODES;
    let prevTX = abdSX;
    let prevTY = abdSY;
    let prevTR = 20.5;
    for (let i = 0; i < tailCount - 1; i++) {
      const p0x = i === 0 ? abdSX : (mb.tailX[i - 1] + mb.tailX[i]) * 0.5 - camX;
      const p0y = i === 0 ? abdSY : (mb.tailY[i - 1] + mb.tailY[i]) * 0.5 - camY;
      const ctrlX = mb.tailX[i] - camX;
      const ctrlY = mb.tailY[i] - camY;
      const p1x = i === tailCount - 2 ? mb.tailX[i + 1] - camX : (mb.tailX[i] + mb.tailX[i + 1]) * 0.5 - camX;
      const p1y = i === tailCount - 2 ? mb.tailY[i + 1] - camY : (mb.tailY[i] + mb.tailY[i + 1]) * 0.5 - camY;
      const subSegs = 2;
      for (let sub = 1; sub <= subSegs; sub++) {
        const uLocal = sub / subSegs;
        const inv = 1 - uLocal;
        const nx = inv * inv * p0x + 2 * inv * uLocal * ctrlX + uLocal * uLocal * p1x;
        const ny = inv * inv * p0y + 2 * inv * uLocal * ctrlY + uLocal * uLocal * p1y;
        const uTot = (i + uLocal) / (tailCount - 1);
        // Perfil grueso en la pelvis que cae suave hasta la punta fina
        const nr = 19.5 * Math.pow(1 - uTot, 1.38) + 0.9;
        this.drawSumiTaper(inkGfx, prevTX, prevTY, nx, ny, prevTR, nr, inkHex, 1.0);
        prevTX = nx;
        prevTY = ny;
        prevTR = nr;
      }
    }

    // Espinas gruesas enraizadas bien adentro del cuerpo y abdomen (nunca flotando en el borde)
    const bodyCos = Math.cos(mb.heading);
    const bodySin = Math.sin(mb.heading);
    const bodyLatX = -bodySin;
    const bodyLatY = bodyCos;
    for (let side = -1; side <= 1; side += 2) {
      for (let sp = 0; sp < 3; sp++) {
        const anchorX = sp === 2 ? abdSX : sx;
        const anchorY = sp === 2 ? abdSY : sy;
        const rootFwd = sp === 0 ? -4 : sp === 1 ? -14 : -4;
        const rootLat = (sp === 0 ? 18 : sp === 1 ? 16 : 12) * side;
        const bx = anchorX + bodyCos * rootFwd + bodyLatX * rootLat;
        const by = anchorY + bodySin * rootFwd + bodyLatY * rootLat;

        const sweep = Math.sin(t * 2.2 + sp * 1.1 + side * 0.7) * 0.06;
        const outLen = sp === 0 ? 22 : sp === 1 ? 20 : 16;
        const rootR = sp === 0 ? 7.6 : sp === 1 ? 6.8 : 5.8;
        const baseA = mb.heading + side * (sp === 0 ? 1.92 : sp === 1 ? 2.22 : 2.42) + sweep;
        const tipCurve = side * 0.32;
        const mx = bx + Math.cos(baseA) * (outLen * 0.56);
        const my = by + Math.sin(baseA) * (outLen * 0.56);
        const tx = mx + Math.cos(baseA + tipCurve) * (outLen * 0.52);
        const ty = my + Math.sin(baseA + tipCurve) * (outLen * 0.52);

        this.drawSumiTaper(inkGfx, bx, by, mx, my, rootR, rootR * 0.5, inkHex, 1.0);
        this.drawSumiTaper(inkGfx, mx, my, tx, ty, rootR * 0.5, 0.75, inkHex, 1.0);
      }
    }

    // Espinas laterales cortas en los primeros tramos de la cola (unidas al eje real de la cola)
    for (let i = 1; i <= 3; i++) {
      const cx = mb.tailX[i] - camX;
      const cy = mb.tailY[i] - camY;
      const nx = mb.tailX[i + 1] - camX;
      const ny = mb.tailY[i + 1] - camY;
      const ta = Math.atan2(ny - cy, nx - cx);
      const spLen = 12.5 - i * 2.1;
      const spRoot = 4.6 - i * 0.7;
      for (let side = -1; side <= 1; side += 2) {
        const ang = ta + side * 0.92;
        const ex = cx + Math.cos(ang) * spLen;
        const ey = cy + Math.sin(ang) * spLen;
        this.drawSumiTaper(inkGfx, cx, cy, ex, ey, spRoot, 0.7, inkHex, 1.0);
      }
    }

    // Telégrafo del manotazo en arco hueso en el suelo
    if (mb.state === MB_SWIPE_WINDUP) {
      const u = Math.min(1, mb.stateTimer / Math.max(0.01, mb.stateDuration));
      const a0 = mb.heading - MINIBOSS_SWIPE_HALF_ARC;
      const a1 = mb.heading + MINIBOSS_SWIPE_HALF_ARC;
      const steps = 16;
      inkGfx.moveTo(sx, sy);
      for (let k = 0; k <= steps; k++) {
        const a = a0 + ((a1 - a0) * k) / steps;
        inkGfx.lineTo(sx + Math.cos(a) * MINIBOSS_SWIPE_REACH, sy + Math.sin(a) * MINIBOSS_SWIPE_REACH);
      }
      inkGfx.closePath().fill({ color: HEX_BONE, alpha: 0.08 + u * 0.14 });
      inkGfx.stroke({ width: 1.8, color: HEX_BONE, alpha: 0.35 + u * 0.5 });
    } else if (mb.state === MB_SWIPE_ACTIVE) {
      const u = Math.min(1, mb.stateTimer / Math.max(0.01, mb.stateDuration));
      const curA = mb.swipeCurrentAng;
      const trailA = mb.swipeStartAng + (curA - mb.swipeStartAng) * 0.45;
      const steps = 10;
      const innerR = MINIBOSS_SWIPE_REACH * 0.52;
      for (let k = 0; k <= steps; k++) {
        const a = trailA + ((curA - trailA) * k) / steps;
        const px = sx + Math.cos(a) * MINIBOSS_SWIPE_REACH;
        const py = sy + Math.sin(a) * MINIBOSS_SWIPE_REACH;
        if (k === 0) inkGfx.moveTo(px, py);
        else inkGfx.lineTo(px, py);
      }
      for (let k = steps; k >= 0; k--) {
        const a = trailA + ((curA - trailA) * k) / steps;
        inkGfx.lineTo(sx + Math.cos(a) * innerR, sy + Math.sin(a) * innerR);
      }
      inkGfx.closePath().fill({ color: HEX_BONE, alpha: 0.58 * (1 - u * 0.45) });
    }

    // 2 Brazos cortos, gruesos y curvos (silueta continua Bezier + garras cortas curvas en tinta pura)
    for (let side = 0; side < 2; side++) {
      const shX = mb.armShoulderX[side] - camX;
      const shY = mb.armShoulderY[side] - camY;
      const elX = mb.armElbowX[side] - camX;
      const elY = mb.armElbowY[side] - camY;
      const haX = mb.armHandX[side] - camX;
      const haY = mb.armHandY[side] - camY;
      const inward = side === 0 ? 1 : -1;

      // Curva continua cuadrática desde hombro hundido hasta la zarpa sin bolas rígidas
      const segs = 7;
      let prevX = shX;
      let prevY = shY;
      let prevR = 14.2;
      for (let s = 1; s <= segs; s++) {
        const u = s / segs;
        const inv = 1 - u;
        const nx = inv * inv * shX + 2 * inv * u * elX + u * u * haX;
        const ny = inv * inv * shY + 2 * inv * u * elY + u * u * haY;
        // Raíz ancha que se afina un poco en el codo y se ensancha suave hacia la zarpa
        const nr = 14.2 * (1 - u) * (1 - u) + 7.2 * 2 * (1 - u) * u + 8.6 * u * u;
        this.drawSumiTaper(inkGfx, prevX, prevY, nx, ny, prevR, nr, inkHex, 1.0);
        prevX = nx;
        prevY = ny;
        prevR = nr;
      }

      // Zarpa chata orientada según la tangente real de la muñeca
      const fa = Math.atan2(haY - elY, haX - elX);
      const fwdX = Math.cos(fa);
      const fwdY = Math.sin(fa);
      const perpX = -fwdY * inward;
      const perpY = fwdX * inward;
      const palmCX = haX + fwdX * 3.0;
      const palmCY = haY + fwdY * 3.0;
      this.drawSumiTaper(
        inkGfx,
        haX - fwdX * 2.5,
        haY - fwdY * 2.5,
        haX + fwdX * 6.5,
        haY + fwdY * 6.5,
        8.2,
        6.4,
        inkHex,
        1.0
      );

      // 3 garras cortas, asimétricas y curvadas hacia adentro (silueta de tinta pura, sin puntos)
      for (let c = 0; c < 3; c++) {
        const latOff = c === 0 ? -4.8 : c === 1 ? 0.4 : 5.2;
        const splay = c === 0 ? -0.34 : c === 1 ? 0.04 : 0.40;
        const cLen = c === 1 ? 10.5 : c === 0 ? 8.6 : 7.8;
        const rootR = c === 1 ? 3.5 : 2.9;
        const baseCurve = inward * (c === 2 ? 0.28 : 0.44);

        const bx = palmCX + perpX * latOff + fwdX * (c === 1 ? 3.4 : 1.8);
        const by = palmCY + perpY * latOff + fwdY * (c === 1 ? 3.4 : 1.8);
        const dirA = fa + splay * inward;
        const midA = dirA + baseCurve * 0.45;
        const tipA = dirA + baseCurve;

        const mx = bx + Math.cos(midA) * (cLen * 0.56);
        const my = by + Math.sin(midA) * (cLen * 0.56);
        const tx = mx + Math.cos(tipA) * (cLen * 0.52);
        const ty = my + Math.sin(tipA) * (cLen * 0.52);

        this.drawSumiTaper(inkGfx, bx, by, mx, my, rootR, rootR * 0.56, inkHex, 1.0);
        this.drawSumiTaper(inkGfx, mx, my, tx, ty, rootR * 0.56, 0.55, inkHex, 1.0);
      }
    }

    // 4. SOBRE la oscuridad: 5 ojos blancos enfermizos siguiendo al jugador + boca carmesí + rayo rojo
    fxGfx.clear();
    const cosH = Math.cos(mb.heading);
    const sinH = Math.sin(mb.heading);
    const latX = -sinH;
    const latY = cosH;
    const lookWorldX = mb.lookX;
    const lookWorldY = mb.lookY;

    // Boca horizontal chata: grieta sutil en reposo, fauces anchas carmesí al abrirse
    const mx = mb.beamMouthX - camX;
    const my = mb.beamMouthY - camY;
    const open = mb.beamOpenAmount;
    const drawMawPoly = (
      radFwd: number,
      radLat: number,
      fwdShift: number,
      jagAmp: number,
      col: number,
      alpha: number
    ) => {
      const cxm = mx + cosH * fwdShift;
      const cym = my + sinH * fwdShift;
      const verts = 12;
      for (let k = 0; k < verts; k++) {
        const a = (k / verts) * Math.PI * 2;
        const jag = (k & 1) === 0 ? 1 + jagAmp : 1 - jagAmp * 0.7;
        const ca = Math.cos(a) * radFwd * jag;
        const sa = Math.sin(a) * radLat;
        const px = cxm + cosH * ca + latX * sa;
        const py = cym + sinH * ca + latY * sa;
        if (k === 0) fxGfx.moveTo(px, py);
        else fxGfx.lineTo(px, py);
      }
      fxGfx.closePath().fill({ color: col, alpha });
    };
    const enraged = mb.isEnraged();
    if (open <= 0.04) {
      // Costura/grieta cerrada tenue a lo ancho del borde frontal (más viva al enfurecerse)
      const slitHalf = enraged ? 13.0 : 11.5;
      fxGfx
        .moveTo(mx - latX * slitHalf - cosH * 1.4, my - latY * slitHalf - sinH * 1.4)
        .lineTo(mx - latX * 4.5 + cosH * 0.6, my - latY * 4.5 + sinH * 0.6)
        .lineTo(mx + latX * 3.8 - cosH * 0.8, my + latY * 3.8 - sinH * 0.8)
        .lineTo(mx + latX * slitHalf - cosH * 1.6, my + latY * slitHalf - sinH * 1.6)
        .stroke({
          width: enraged ? 2.2 : 1.8,
          color: enraged ? 0x8e1b20 : 0x4b0f13,
          alpha: enraged ? 0.88 : 0.72,
        });
    } else {
      const mRadFwd = 2.8 + open * 8.2;
      const mRadLat = 13.0 + open * 13.0;
      drawMawPoly(mRadFwd, mRadLat, -0.5, 0.24, 0x260608, 0.98);
      drawMawPoly(mRadFwd * 0.74, mRadLat * 0.78, 1.0, 0.22, 0x861a1e, 0.98);
      drawMawPoly(mRadFwd * 0.42, mRadLat * 0.44, 2.2, 0.16, 0xc92c32, 0.95);
    }

    // 5 ojos blancos almendrados desencajados sobre la frente chata, siguiendo al jugador
    const isManic = mb.state === MB_BEAM_FIRE || mb.state === MB_BEAM_WINDUP || enraged;
    const eyeSquint = isManic ? (enraged ? 1.08 : 1.02) : 0.70 + Math.sin(t * 1.7) * 0.04;
    for (let i = 0; i < MINIBOSS_EYE_COUNT; i++) {
      const exW = mb.x + cosH * MB_EYE_FWD[i] + latX * MB_EYE_LAT[i];
      const eyW = mb.y + sinH * MB_EYE_FWD[i] + latY * MB_EYE_LAT[i];
      const jAmp = mb.state === MB_BEAM_FIRE ? 1.35 : enraged ? 0.82 : 0.32;
      const jx = Math.sin(t * (38 + i * 7) + i * 2.1) * jAmp;
      const jy = Math.cos(t * (43 + i * 9) + i * 1.7) * jAmp;
      const ex = exW - camX + jx;
      const ey = eyW - camY + jy;
      const openEye = mb.eyeOpen[i];
      const erLat = MB_EYE_R[i] * (i === 4 ? 1.18 : 1.12);
      const erFwd = Math.max(0.45, MB_EYE_R[i] * (i === 4 ? 0.56 : eyeSquint) * openEye);
      // Inclinación asimétrica sutil siguiendo la curva de la ceja
      const tilt = i === 0 ? -0.18 : i === 1 ? 0.15 : i === 2 ? -0.34 : i === 3 ? 0.30 : -0.06;
      const ct = Math.cos(tilt);
      const st = Math.sin(tilt);
      const efX = cosH * ct + latX * st;
      const efY = sinH * ct + latY * st;
      const elX = -cosH * st + latX * ct;
      const elY = -sinH * st + latY * ct;

      const drawEyeOval = (rf: number, rl: number, col: number, alpha: number) => {
        const segs = 10;
        for (let k = 0; k < segs; k++) {
          const a = (k / segs) * Math.PI * 2;
          const cf = Math.cos(a) * rf;
          const cl = Math.sin(a) * rl;
          const px = ex + efX * cf + elX * cl;
          const py = ey + efY * cf + elY * cl;
          if (k === 0) fxGfx.moveTo(px, py);
          else fxGfx.lineTo(px, py);
        }
        fxGfx.closePath().fill({ color: col, alpha });
      };

      const lx = lookWorldX - exW;
      const ly = lookWorldY - eyW;
      const ld = Math.sqrt(lx * lx + ly * ly) || 1;
      const lnx = lx / ld;
      const lny = ly / ld;
      // Proyectar la mirada al eje del ojo para mantener la pupila dentro de la esclerótica almendrada
      const projF = lnx * efX + lny * efY;
      const projL = lnx * elX + lny * elY;
      const pOffF = projF * erFwd * 0.42;
      const pOffL = projL * erLat * 0.48;
      const px = ex + efX * pOffF + elX * pOffL;
      const py = ey + efY * pOffF + elY * pOffL;

      drawEyeOval(erFwd + 1.4, erLat + 1.3, HEX_INK, 0.96);
      if (openEye > 0.14) {
        drawEyeOval(
          erFwd,
          erLat,
          enraged ? 0xfbe4de : isManic ? 0xfaf2ee : 0xf2ede4,
          1.0
        );
      }
      if (openEye >= 0.28) {
        fxGfx.circle(px, py, Math.max(0.95, MB_EYE_R[i] * (isManic ? 0.24 : 0.29))).fill({
          color: HEX_INK,
          alpha: 1.0,
        });
      }
    }

    // Telégrafo y RAYO ROJO gordo y derecho
    if (mb.state === MB_BEAM_WINDUP) {
      const u = Math.min(1, mb.stateTimer / Math.max(0.01, mb.stateDuration));
      const bx = mb.beamDirX;
      const by = mb.beamDirY;
      const ex = mx + bx * MINIBOSS_BEAM_LENGTH;
      const ey = my + by * MINIBOSS_BEAM_LENGTH;
      const pulse = 0.6 + Math.sin(t * (18 + u * 36)) * 0.4;
      fxGfx.moveTo(mx, my).lineTo(ex, ey).stroke({
        width: MINIBOSS_BEAM_HALF_W * 1.9,
        color: 0x861a1e,
        alpha: 0.08 + u * 0.14 * pulse,
      });
      fxGfx.moveTo(mx, my).lineTo(ex, ey).stroke({
        width: 1.6 + u * 2.2,
        color: 0xb8292f,
        alpha: 0.5 + u * 0.45 * pulse,
      });
      fxGfx.moveTo(mx, my).lineTo(ex, ey).stroke({
        width: 1.0,
        color: HEX_BONE,
        alpha: 0.4 + u * 0.45,
      });
      fxGfx.circle(mx, my, 4 + u * 9 + pulse * 2).fill({ color: 0x9e2126, alpha: 0.55 + u * 0.35 });
    } else if (mb.state === MB_BEAM_FIRE) {
      const u = Math.min(1, mb.stateTimer / Math.max(0.01, mb.stateDuration));
      const fade = u > 0.82 ? Math.max(0.15, (1 - u) / 0.18) : 1;
      const bx = mb.beamDirX;
      const by = mb.beamDirY;
      const px = -by;
      const py = bx;
      const ex = mx + bx * MINIBOSS_BEAM_LENGTH;
      const ey = my + by * MINIBOSS_BEAM_LENGTH;
      const boil = Math.sin(t * 58) * 3.0;
      const outerW = (MINIBOSS_BEAM_HALF_W * 2.1 + boil) * fade;
      const midW = (MINIBOSS_BEAM_HALF_W * 1.25 + boil * 0.5) * fade;
      const coreW = Math.max(2.2, 6.2 * fade);

      fxGfx.moveTo(mx, my).lineTo(ex, ey).stroke({ width: outerW, color: 0x4d0b10, alpha: 0.96 });
      fxGfx.moveTo(mx, my).lineTo(ex, ey).stroke({ width: outerW * 0.82, color: 0x861a1e, alpha: 1.0 });
      fxGfx.moveTo(mx, my).lineTo(ex, ey).stroke({ width: midW, color: 0xc22b32, alpha: 1.0 });
      fxGfx.moveTo(mx, my).lineTo(ex, ey).stroke({ width: coreW, color: 0xf4ece4, alpha: 0.96 });

      const flareR = (16 + Math.sin(t * 64) * 4) * fade;
      fxGfx.circle(mx + bx * 4, my + by * 4, flareR).fill({ color: 0x861a1e, alpha: 0.95 });
      fxGfx.circle(mx + bx * 4, my + by * 4, flareR * 0.56).fill({ color: 0xc22b32, alpha: 1.0 });
      fxGfx.circle(mx + bx * 4, my + by * 4, flareR * 0.28).fill({ color: 0xf4ece4, alpha: 0.96 });

      for (let k = 1; k <= 7; k++) {
        const dist = k * 76 + ((t * 420) % 76);
        if (dist >= MINIBOSS_BEAM_LENGTH) continue;
        const side = (k & 1) === 0 ? 1 : -1;
        const ox = mx + bx * dist + px * side * (outerW * 0.42);
        const oy = my + by * dist + py * side * (outerW * 0.42);
        fxGfx
          .moveTo(ox, oy)
          .lineTo(ox + bx * 16 + px * side * 9, oy + by * 16 + py * side * 9)
          .stroke({ width: 2.2, color: 0xc22b32, alpha: 0.85 * fade });
      }
    }
  }

  private drawInkDisk(cx: number, cy: number, radius: number): void {
    const pixels = this.pixels;
    const rSq = radius * radius;
    const minX = Math.max(0, Math.floor(cx - radius));
    const maxX = Math.min(HERO_BUF_SIZE - 1, Math.ceil(cx + radius));
    const minY = Math.max(0, Math.floor(cy - radius));
    const maxY = Math.min(HERO_BUF_SIZE - 1, Math.ceil(cy + radius));

    for (let py = minY; py <= maxY; py++) {
      const dy = py - cy;
      const dySq = dy * dy;
      const rowOffset = py * HERO_BUF_SIZE;
      for (let px = minX; px <= maxX; px++) {
        const dx = px - cx;
        if (dx * dx + dySq <= rSq) {
          pixels[rowOffset + px] = COL_INK;
        }
      }
    }
  }

  private drawTaperedLine(
    x0: number,
    y0: number,
    x1: number,
    y1: number,
    r0: number,
    r1: number
  ): void {
    const dx = x1 - x0;
    const dy = y1 - y0;
    const dist = Math.sqrt(dx * dx + dy * dy);
    const steps = Math.max(1, Math.ceil(dist * 1.4));
    const pixels = this.pixels;

    for (let s = 0; s <= steps; s++) {
      const u = s / steps;
      const px = x0 + dx * u;
      const py = y0 + dy * u;
      const r = r0 + (r1 - r0) * u;
      if (r <= 0.68) {
        const ix = Math.round(px);
        const iy = Math.round(py);
        if (ix >= 0 && ix < HERO_BUF_SIZE && iy >= 0 && iy < HERO_BUF_SIZE) {
          pixels[iy * HERO_BUF_SIZE + ix] = COL_INK;
        }
      } else {
        this.drawInkDisk(px, py, r);
      }
    }
  }

  private drawEyes(creature: Creature, cx: number, cy: number): void {
    const pixels = this.pixels;
    const ex = cx + creature.eyeLookX + creature.jawReachX * 0.45;
    const ey = cy + creature.eyeLookY + creature.jawReachY * 0.45;
    const speedRatio = creature.speed / 72;

    const openFactor =
      (1 - creature.blinkAmount) * (1 - speedRatio * 0.22 + creature.eyeDilate * 0.26);
    const eyeRx = 2.6 + creature.eyeDilate * 0.6 + (1 - Math.min(1, openFactor)) * 0.3;
    const eyeRy = Math.max(0.45, 2.35 * openFactor);

    const minX = Math.max(0, Math.floor(ex - eyeRx - 1));
    const maxX = Math.min(HERO_BUF_SIZE - 1, Math.ceil(ex + eyeRx + 1));
    const minY = Math.max(0, Math.floor(ey - eyeRy - 1));
    const maxY = Math.min(HERO_BUF_SIZE - 1, Math.ceil(ey + eyeRy + 1));

    const invRxSq = 1 / (eyeRx * eyeRx);
    const invRySq = 1 / (eyeRy * eyeRy);

    if (creature.blinkAmount < 0.88) {
      for (let py = minY; py <= maxY; py++) {
        const dy = py - ey;
        const ny = dy * dy * invRySq;
        const rowOffset = py * HERO_BUF_SIZE;
        for (let px = minX; px <= maxX; px++) {
          const dx = px - ex;
          const idx = rowOffset + px;
          if (pixels[idx] !== COL_INK) continue;
          if (dx * dx * invRxSq + ny <= 1.0) {
            pixels[idx] = COL_WORM_WHITE;
          }
        }
      }

      if (openFactor > 0.45) {
        const px = Math.round(ex + creature.eyeLookX * 0.34);
        const py = Math.round(ey + creature.eyeLookY * 0.34);
        if (px >= 0 && px < HERO_BUF_SIZE && py >= 0 && py < HERO_BUF_SIZE) {
          pixels[py * HERO_BUF_SIZE + px] = COL_INK;
        }
      }
    } else {
      const iy = Math.round(ey);
      for (let px = Math.round(ex - 2); px <= Math.round(ex + 2); px++) {
        if (px >= 0 && px < HERO_BUF_SIZE && iy >= 0 && iy < HERO_BUF_SIZE) {
          if (pixels[iy * HERO_BUF_SIZE + px] === COL_INK) {
            pixels[iy * HERO_BUF_SIZE + px] = COL_BONE_GRAIN;
          }
        }
      }
    }

    if (creature.microEyeOpen > 0.35 && creature.blinkAmount < 0.6) {
      const perpX = -Math.sin(creature.heading);
      const perpY = Math.cos(creature.heading);
      const offDist = 3.8;
      const m1x = Math.round(ex + perpX * offDist - Math.cos(creature.heading) * 1.1);
      const m1y = Math.round(ey + perpY * offDist - Math.sin(creature.heading) * 1.1);
      const m2x = Math.round(ex - perpX * offDist - Math.cos(creature.heading) * 1.1);
      const m2y = Math.round(ey - perpY * offDist - Math.sin(creature.heading) * 1.1);

      if (m1x >= 0 && m1x < HERO_BUF_SIZE && m1y >= 0 && m1y < HERO_BUF_SIZE) {
        const idx1 = m1y * HERO_BUF_SIZE + m1x;
        if (pixels[idx1] === COL_INK) pixels[idx1] = COL_WORM_WHITE;
      }
      if (m2x >= 0 && m2x < HERO_BUF_SIZE && m2y >= 0 && m2y < HERO_BUF_SIZE) {
        const idx2 = m2y * HERO_BUF_SIZE + m2x;
        if (pixels[idx2] === COL_INK) pixels[idx2] = COL_WORM_WHITE;
      }
    }

    if (creature.isEnemyTongueReady && creature.activeGrabCount === 0) {
      const fangDist = 5.4;
      const fx = Math.round(cx + Math.cos(creature.heading) * fangDist);
      const fy = Math.round(cy + Math.sin(creature.heading) * fangDist);
      if (fx >= 0 && fx < HERO_BUF_SIZE && fy >= 0 && fy < HERO_BUF_SIZE) {
        if (pixels[fy * HERO_BUF_SIZE + fx] === COL_INK) {
          pixels[fy * HERO_BUF_SIZE + fx] =
            ((creature.time * 5) | 0) % 2 === 0 ? COL_WORM_WHITE : COL_BONE_GRAIN;
        }
      }
    }
  }

  // Pre-hornea una silueta de sombra difuminada (2 pasadas separables de box-blur sobre canal alfa)
  // a baja resolución una sola vez para eliminar BlurFilter en GPU cada frame sin cambiar el aspecto.
  private bakeSoftShadowTexture(
    srcCanvas: HTMLCanvasElement,
    scale: number,
    blurRadius: number,
    repeatU: boolean,
    srcX = 0,
    srcY = 0,
    srcWOverride?: number,
    srcHOverride?: number
  ): { source: CanvasSource; texture: Texture } {
    const sw = Math.max(1, srcWOverride ?? srcCanvas.width);
    const sh = Math.max(1, srcHOverride ?? srcCanvas.height);
    const w = Math.max(16, Math.round(sw * scale));
    const h = Math.max(16, Math.round(sh * scale));

    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    const ctx = c.getContext('2d', { alpha: true });
    if (!ctx) {
      const fallbackSrc = new CanvasSource({ resource: c, scaleMode: 'linear' });
      return { source: fallbackSrc, texture: new Texture({ source: fallbackSrc }) };
    }

    ctx.clearRect(0, 0, w, h);
    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(srcCanvas, srcX, srcY, sw, sh, 0, 0, w, h);

    const img = ctx.getImageData(0, 0, w, h);
    const d = img.data;
    const alphaA = new Float32Array(w * h);
    const alphaB = new Float32Array(w * h);
    for (let i = 0; i < w * h; i++) {
      alphaA[i] = d[i * 4 + 3];
    }

    const r = Math.max(1, blurRadius | 0);
    const invWin = 1 / (r * 2 + 1);
    for (let pass = 0; pass < 2; pass++) {
      // Pasada horizontal (envuelve en U cuando repeatU = true para costura invisible)
      for (let y = 0; y < h; y++) {
        const row = y * w;
        for (let x = 0; x < w; x++) {
          let sum = 0;
          for (let k = -r; k <= r; k++) {
            let sx = x + k;
            if (repeatU) {
              if (sx < 0) sx += w;
              else if (sx >= w) sx -= w;
            } else {
              if (sx < 0) sx = 0;
              else if (sx >= w) sx = w - 1;
            }
            sum += alphaA[row + sx];
          }
          alphaB[row + x] = sum * invWin;
        }
      }
      // Pasada vertical
      for (let y = 0; y < h; y++) {
        const row = y * w;
        for (let x = 0; x < w; x++) {
          let sum = 0;
          for (let k = -r; k <= r; k++) {
            let sy = y + k;
            if (sy < 0) sy = 0;
            else if (sy >= h) sy = h - 1;
            sum += alphaB[sy * w + x];
          }
          alphaA[row + x] = sum * invWin;
        }
      }
    }

    for (let i = 0; i < w * h; i++) {
      const o = i * 4;
      d[o] = 5;
      d[o + 1] = 5;
      d[o + 2] = 6;
      d[o + 3] = Math.min(255, Math.max(0, Math.round(alphaA[i])));
    }
    ctx.putImageData(img, 0, 0);

    const source = new CanvasSource({
      resource: c,
      scaleMode: 'linear',
      addressModeU: repeatU ? 'repeat' : 'clamp-to-edge',
      addressModeV: 'clamp-to-edge',
    });
    const texture = new Texture({ source });
    return { source, texture };
  }

  destroy(): void {
    this.destroyed = true;
    this.stainSprites.length = 0;
    this.enemySprites.length = 0;
    this.wormExtraSprites.length = 0;
    this.deathSprites.length = 0;
    this.projSprites.length = 0;
    this.projGlowSprites.length = 0;
    this.brightProjSprites.length = 0;
    this.brightProjGlowSprites.length = 0;
    const heroTexture = this.heroSprite?.texture ?? null;
    this.heroSprite = null;
    if (this.app) {
      if (this.app.stage) {
        this.app.stage.filters = null;
      }
      this.app.destroy(true, { children: true, texture: false });
      this.app = null;
    }
    this.postFilter?.destroy();
    this.postFilter = null;
    this.echoSprites.length = 0;
    this.echoTexture?.destroy(false);
    this.echoTexture = null;
    this.echoSource?.destroy();
    this.echoSource = null;
    this.echoWhiteTexture?.destroy(false);
    this.echoWhiteTexture = null;
    this.echoWhiteSource?.destroy();
    this.echoWhiteSource = null;
    heroTexture?.destroy(false);
    this.heroSource?.destroy();
    this.heroSource = null;
    this.mbBodyTexture?.destroy(false);
    this.mbBodyTexture = null;
    this.mbBodySource?.destroy();
    this.mbBodySource = null;
    this.mbBodyLayer = null;
    this.mbShadowGfx = null;
    this.mbBodySprite = null;
    this.mbInkGfx = null;
    this.mbFxLayer = null;
    this.mbFxGfx = null;
    this.glowTexture?.destroy(false);
    this.glowTexture = null;
    this.glowSource?.destroy();
    this.glowSource = null;
    this.ringShadeSprite = null;
    this.ringShadeCutoutFilter?.destroy();
    this.ringShadeCutoutFilter = null;
    this.ringShadeFilterArr = [];
    this.ringShadeTexture?.destroy(false);
    this.ringShadeTexture = null;
    this.ringShadeSource?.destroy();
    this.ringShadeSource = null;
    this.bossMeshGeom?.destroy();
    this.bossMeshGeom = null;
    this.bossBodyMesh = null;
    this.bossWeakSpotGfx = null;
    this.bossHeadSprite = null;
    this.bossTailSprite = null;
    this.bossEyeSprite = null;
    this.customBossBodyTex?.destroy(false);
    this.customBossBodyTex = null;
    this.customBossBodySource?.destroy();
    this.customBossBodySource = null;
    this.customBossHeadTex?.destroy(false);
    this.customBossHeadTex = null;
    this.customBossHeadSource?.destroy();
    this.customBossHeadSource = null;
    this.customBossTailTex?.destroy(false);
    this.customBossTailTex = null;
    this.customBossTailSource?.destroy();
    this.customBossTailSource = null;
    this.customBossActive = false;
    this.bossAtlas?.destroy();
    this.bossAtlas = null;
    this.atlas?.destroy();
    this.atlas = null;
    this.floorAtlas?.destroy();
    this.floorAtlas = null;
    this.baguaLayer = null;
    this.baguaPrevSprite = null;
    this.baguaCurrSprite = null;
    this.baguaRingGfx = null;
    this.baguaTextures = [null, null, null, null, null];
    this.baguaTexturesReady = false;
    this.rimBrushGeom?.destroy();
    this.rimBrushGeom = null;
    this.rimBrushMesh = null;
    this.rimBrushCutoutFilter?.destroy();
    this.rimBrushCutoutFilter = null;
    this.rimBrushFilterArr = [];
    this.rimBrushTexture?.destroy(false);
    this.rimBrushTexture = null;
    this.rimBrushSource?.destroy();
    this.rimBrushSource = null;
    this.rimBrushActive = false;
    this.voidEyesGfx = null;
    this.rimStippleGfx = null;
    this.lightMaskGfx = null;
    this.litWorldContainer = null;
    this.boneGrainTile = null;
    this.stainsLayer = null;
    this.fxGfx = null;
    this.bossFloorGfx = null;
    this.bossShadowBodyTex?.destroy(false);
    this.bossShadowBodyTex = null;
    this.bossShadowBodySource?.destroy();
    this.bossShadowBodySource = null;
    this.bossShadowHeadTex?.destroy(false);
    this.bossShadowHeadTex = null;
    this.bossShadowHeadSource?.destroy();
    this.bossShadowHeadSource = null;
    this.bossShadowTailTex?.destroy(false);
    this.bossShadowTailTex = null;
    this.bossShadowTailSource?.destroy();
    this.bossShadowTailSource = null;
    this.bossShadowLayer = null;
    this.bossShadowBodyMesh = null;
    this.bossShadowHeadSprite = null;
    this.bossShadowTailSprite = null;
    this.bossDustGfx = null;
    this.bossLightFilter?.destroy();
    this.bossLightFilter = null;
    this.bossVisualGroup = null;
    this.bossLayer = null;
    this.bossAttacksGfx = null;
    this.mutationFxGfx = null;
    this.projGlowLayer = null;
    this.brightProjGlowLayer = null;
    this.brightProjLayer = null;
    this.hordeLayer = null;
    this.preyGfx = null;
    this.flashGfx = null;
    this.touchAnchorGfx = null;
    this.touchThumbGfx = null;
    this.heroShadowGfx = null;
    this.heroInkGfx = null;
  }
}
