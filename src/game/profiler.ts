// Profiler meticuloso (cero GC en el ciclo):
// - Ventana móvil de 120 frames con desglose granular de cada sub-etapa JS y WebGL.
// - Forense del peor pico instantáneo: guarda el reparto exacto en ms del frame más lento.
// - Historial sostenido de bloques de 2 s (sigue registrando aunque el panel esté minimizado).
// - 13 toggles A/B reales + barrido automático para aislar en móvil el costo de cada filtro/capa GPU.

const SAMPLE_CAP = 120;
const HIST_CAP = 24;
const BUCKET_WINDOW_MS = 2000;

export const PROF_BIT_POST = 1;
export const PROF_BIT_RINGS = 2;
export const PROF_BIT_STAINS = 4;
export const PROF_BIT_BOSS = 8;
export const PROF_BIT_MUTFX = 16;
export const PROF_BIT_FLOORFX = 32;
export const PROF_BIT_RIM = 64;
export const PROF_BIT_SHADE = 128;
export const PROF_BIT_BOSSLIGHT = 256;
export const PROF_BIT_MINIBOSS = 512;
export const PROF_BIT_HORDE = 1024;
export const PROF_BIT_MASK = 2048;
export const PROF_BIT_EYES = 4096;
export const PROF_BIT_FLOOR = 8192;
export const PROF_BIT_HERO = 16384;
export const PROF_BIT_HIRES = 32768;
export const PROF_ALL_ON =
  PROF_BIT_POST |
  PROF_BIT_RINGS |
  PROF_BIT_STAINS |
  PROF_BIT_BOSS |
  PROF_BIT_MUTFX |
  PROF_BIT_FLOORFX |
  PROF_BIT_RIM |
  PROF_BIT_SHADE |
  PROF_BIT_BOSSLIGHT |
  PROF_BIT_MINIBOSS |
  PROF_BIT_HORDE |
  PROF_BIT_MASK |
  PROF_BIT_EYES |
  PROF_BIT_FLOOR |
  PROF_BIT_HERO |
  PROF_BIT_HIRES;

export const PROF_TOGGLE_DEFS = [
  { key: 'hiRes', label: 'RES', bit: PROF_BIT_HIRES },
  { key: 'floor', label: 'SUE', bit: PROF_BIT_FLOOR },
  { key: 'hero', label: 'CRI', bit: PROF_BIT_HERO },
  { key: 'post', label: 'POST', bit: PROF_BIT_POST },
  { key: 'rim', label: 'RIM', bit: PROF_BIT_RIM },
  { key: 'shade', label: 'SHD', bit: PROF_BIT_SHADE },
  { key: 'mask', label: 'MSK', bit: PROF_BIT_MASK },
  { key: 'stains', label: 'MAN', bit: PROF_BIT_STAINS },
  { key: 'floorFx', label: 'PFX', bit: PROF_BIT_FLOORFX },
  { key: 'eyes', label: 'OJO', bit: PROF_BIT_EYES },
  { key: 'horde', label: 'HOR', bit: PROF_BIT_HORDE },
  { key: 'boss', label: 'JEF', bit: PROF_BIT_BOSS },
  { key: 'bossLight', label: 'JLZ', bit: PROF_BIT_BOSSLIGHT },
  { key: 'miniboss', label: 'MIN', bit: PROF_BIT_MINIBOSS },
  { key: 'mutFx', label: 'MUT', bit: PROF_BIT_MUTFX },
  { key: 'rings', label: 'ARO', bit: PROF_BIT_RINGS },
] as const;

const PHASE_LABELS = [
  'CALMA',
  'ESCALADA 1',
  'MAREA 1',
  'RESPIRO',
  'ESCALADA 2',
  'MAREA 2',
  'PRESAGIO',
  'JEFE',
];

const BOSS_LABELS = ['IDLE', 'PATRULLA', 'CAIDO', 'CAZANDO'];

export interface ProfilerToggles {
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
}

export interface ProfilerTimelineEntry {
  elapsed: number;
  fps: number;
  glMs: number;
  dc: number;
  enemies: number;
  stains: number;
  rings: number;
  bossOn: boolean;
  phase: string;
}

export interface ProfilerSpikeInfo {
  elapsed: number;
  frameMs: number;
  updateMs: number;
  glMs: number;
  gapMs: number;
  maskMs: number;
  stainsMs: number;
  floorFxMs: number;
  voidEyesMs: number;
  preyMs: number;
  bossMs: number;
  minibossMs: number;
  hordeMs: number;
  mutFxMs: number;
  creatureMs: number;
  uploadMs: number;
  postJsMs: number;
  enemies: number;
  stains: number;
  bossOn: boolean;
}

export interface ProfilerSweepResult {
  label: string;
  frameMs: number;
  glMs: number;
  gapMs: number;
  deltaFrameMs: number;
  deltaGlMs: number;
  deltaGapMs: number;
  dc: number;
}

export interface ProfilerSnapshot {
  fpsAvg: number;
  fpsMin: number;
  frameAvgMs: number;
  frameP95Ms: number;
  frameMaxMs: number;
  updateAvgMs: number;
  renderAvgMs: number;
  glAvgMs: number;
  gapAvgMs: number;
  // Sub-etapas JS desglosadas
  lightAvgMs: number;
  maskAvgMs: number;
  stainsAvgMs: number;
  floorFxAvgMs: number;
  entitiesAvgMs: number;
  voidEyesAvgMs: number;
  preyAvgMs: number;
  bossAvgMs: number;
  minibossAvgMs: number;
  hordeAvgMs: number;
  mutFxAvgMs: number;
  creatureAvgMs: number;
  uploadAvgMs: number;
  postJsAvgMs: number;
  // Contadores de dibujo
  drawCallsAvg: number;
  trianglesAvg: number;
  triMutAvg: number;
  triFxAvg: number;
  triRimAvg: number;
  triMaskAvg: number;
  triPreyAvg: number;
  triEyesAvg: number;
  triBossAvg: number;
  triSprAvg: number;
  // Picos y tirones
  peakFrameMs: number;
  peakRenderMs: number;
  peakGlMs: number;
  peakUploadMs: number;
  peakEnemies: number;
  peakTriMut: number;
  slowFrames60: number;
  slowFrames30: number;
  slowFrames20: number;
  slowFrames10: number;
  totalFrames: number;
  worstSpike: ProfilerSpikeInfo | null;
  // Geometría y hardware
  gpuBufW: number;
  gpuBufH: number;
  bufW: number;
  bufH: number;
  scale: number;
  viewportW: number;
  viewportH: number;
  dpr: number;
  glRendererName: string;
  // Estado del juego
  enemiesActive: number;
  enemiesDrawn: number;
  enemiesCulled: number;
  stainsDrawn: number;
  stainsCulled: number;
  projActive: number;
  projDrawn: number;
  voidEyesActive: number;
  particlesActive: number;
  tempRingsActive: number;
  bossVisibleOnScreen: boolean;
  minibossVisible: boolean;
  directorPhase: string;
  directorCycle: number;
  directorElapsed: number;
  directorMinEnemies: number;
  directorMaxEnemies: number;
  enemiesRecycled: number;
  bossState: string;
  bossHp: number;
  bossMaxHp: number;
  worstBucket: ProfilerTimelineEntry | null;
  history: ProfilerTimelineEntry[];
  toggles: ProfilerToggles;
  debugInvulnerable: boolean;
  // Comparación A/B manual o barrido automático
  baselineFrameMs: number;
  baselineGlMs: number;
  baselineGapMs: number;
  hasBaseline: boolean;
  sweepActive: boolean;
  sweepLabel: string;
  sweepProgress: number;
  sweepResults: ProfilerSweepResult[];
  sweepBaseFrameMs: number;
  sweepBaseGlMs: number;
  sweepBaseGapMs: number;
  reportText: string;
}

function fmtClock(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${m}:${r < 10 ? '0' : ''}${r}`;
}

export class GameProfiler {
  private readonly frameSamples = new Float32Array(SAMPLE_CAP);
  private readonly updateSamples = new Float32Array(SAMPLE_CAP);
  private readonly renderSamples = new Float32Array(SAMPLE_CAP);
  private readonly glSamples = new Float32Array(SAMPLE_CAP);
  private readonly lightSamples = new Float32Array(SAMPLE_CAP);
  private readonly maskSamples = new Float32Array(SAMPLE_CAP);
  private readonly stainsSamples = new Float32Array(SAMPLE_CAP);
  private readonly floorFxSamples = new Float32Array(SAMPLE_CAP);
  private readonly entitiesSamples = new Float32Array(SAMPLE_CAP);
  private readonly voidEyesSamples = new Float32Array(SAMPLE_CAP);
  private readonly preySamples = new Float32Array(SAMPLE_CAP);
  private readonly bossSamples = new Float32Array(SAMPLE_CAP);
  private readonly minibossSamples = new Float32Array(SAMPLE_CAP);
  private readonly hordeSamples = new Float32Array(SAMPLE_CAP);
  private readonly mutFxSamples = new Float32Array(SAMPLE_CAP);
  private readonly creatureSamples = new Float32Array(SAMPLE_CAP);
  private readonly uploadSamples = new Float32Array(SAMPLE_CAP);
  private readonly postJsSamples = new Float32Array(SAMPLE_CAP);
  private readonly dcSamples = new Float32Array(SAMPLE_CAP);
  private readonly triSamples = new Float32Array(SAMPLE_CAP);
  private readonly triMutSamples = new Float32Array(SAMPLE_CAP);
  private readonly triFxSamples = new Float32Array(SAMPLE_CAP);
  private readonly triRimSamples = new Float32Array(SAMPLE_CAP);
  private readonly triMaskSamples = new Float32Array(SAMPLE_CAP);
  private readonly triPreySamples = new Float32Array(SAMPLE_CAP);
  private readonly triEyesSamples = new Float32Array(SAMPLE_CAP);
  private readonly triBossSamples = new Float32Array(SAMPLE_CAP);
  private readonly sortScratch = new Float32Array(SAMPLE_CAP);

  private cursor = 0;
  private count = 0;

  // Historial inteligente de bloques sostenidos (2s c/u)
  private readonly histElapsed = new Float32Array(HIST_CAP);
  private readonly histFps = new Float32Array(HIST_CAP);
  private readonly histGlMs = new Float32Array(HIST_CAP);
  private readonly histDc = new Uint16Array(HIST_CAP);
  private readonly histEnemies = new Uint16Array(HIST_CAP);
  private readonly histStains = new Uint16Array(HIST_CAP);
  private readonly histRings = new Uint8Array(HIST_CAP);
  private readonly histPhase = new Uint8Array(HIST_CAP);
  private readonly histBoss = new Uint8Array(HIST_CAP);
  private histCursor = 0;
  private histCount = 0;

  // Acumulador del bloque de 2s en curso
  private bucketMs = 0;
  private bucketFrames = 0;
  private bucketFrameSum = 0;
  private bucketGlSum = 0;
  private bucketDcSum = 0;
  private bucketEnSum = 0;
  private bucketStSum = 0;
  private bucketRingsSum = 0;
  private bucketBossFrames = 0;
  private lastBucketFps = 0;
  private lastBucketPhase = 255;

  // Peor tramo sostenido de la sesión
  private hasWorstBucket = false;
  private worstElapsed = 0;
  private worstFps = 9999;
  private worstGlMs = 0;
  private worstDc = 0;
  private worstEn = 0;
  private worstSt = 0;
  private worstRings = 0;
  private worstBoss = false;
  private worstPhaseIdx = 0;

  // Forense del peor pico instantáneo de la sesión
  private worstSpike: ProfilerSpikeInfo | null = null;

  // Picos instantáneos y contadores de tirones
  peakFrameMs = 0;
  peakRenderMs = 0;
  peakGlMs = 0;
  peakUploadMs = 0;
  peakEnemies = 0;
  peakTriMut = 0;
  slowFrames60 = 0;
  slowFrames30 = 0;
  slowFrames20 = 0;
  slowFrames10 = 0;
  totalFrames = 0;

  // Tiempos instantáneos del último frame (escritos por renderer/engine sin GC)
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

  // Contadores de render y entidades del último frame
  enemiesActive = 0;
  enemiesDrawn = 0;
  enemiesCulled = 0;
  stainsDrawn = 0;
  stainsCulled = 0;
  projActive = 0;
  projDrawn = 0;
  voidEyesActive = 0;
  particlesActive = 0;
  tempRingsActive = 0;
  bossVisibleOnScreen = false;
  minibossVisible = false;

  gpuBufW = 0;
  gpuBufH = 0;
  bufW = 256;
  bufH = 256;
  scale = 1;
  viewportW = 0;
  viewportH = 0;
  glRendererName = 'desconocido';

  directorPhaseIdx = 0;
  directorCycle = 0;
  directorElapsed = 0;
  directorMinEnemies = 0;
  directorMaxEnemies = 0;
  enemiesRecycled = 0;

  bossStateIdx = 0;
  bossHp = 0;
  bossMaxHp = 0;

  // Toggles A/B activos + referencia baseline para deltas manuales
  toggleMask = PROF_ALL_ON;
  debugInvulnerable = false;
  hasBaseline = false;
  baselineFrameMs = 0;
  baselineGlMs = 0;
  baselineGapMs = 0;

  // Estado del barrido automático A/B (gestionado por GameEngine)
  sweepActive = false;
  sweepLabel = '';
  sweepProgress = 0;
  sweepBaseFrameMs = 0;
  sweepBaseGlMs = 0;
  sweepBaseGapMs = 0;
  sweepResults: ProfilerSweepResult[] = [];

  setToggle(bit: number, on: boolean): void {
    if (on) this.toggleMask |= bit;
    else this.toggleMask &= ~bit;
  }

  captureBaseline(): void {
    if (this.count < 5) return;
    const frameAvg = this.avg(this.frameSamples);
    const updateAvg = this.avg(this.updateSamples);
    const renderAvg = this.avg(this.renderSamples);
    this.hasBaseline = true;
    this.baselineFrameMs = frameAvg;
    this.baselineGlMs = this.avg(this.glSamples);
    this.baselineGapMs = Math.max(0, frameAvg - (updateAvg + renderAvg));
  }

  clearBaseline(): void {
    this.hasBaseline = false;
    this.baselineFrameMs = 0;
    this.baselineGlMs = 0;
    this.baselineGapMs = 0;
  }

  private pushHistoryBucket(
    elapsed: number,
    fps: number,
    glMs: number,
    dc: number,
    en: number,
    st: number,
    rings: number,
    phaseIdx: number,
    bossOn: boolean
  ): void {
    const idx = this.histCursor;
    this.histElapsed[idx] = elapsed;
    this.histFps[idx] = fps;
    this.histGlMs[idx] = glMs;
    this.histDc[idx] = dc;
    this.histEnemies[idx] = en;
    this.histStains[idx] = st;
    this.histRings[idx] = rings;
    this.histPhase[idx] = phaseIdx;
    this.histBoss[idx] = bossOn ? 1 : 0;
    this.histCursor = (idx + 1) % HIST_CAP;
    if (this.histCount < HIST_CAP) this.histCount++;

    this.lastBucketFps = fps;
    this.lastBucketPhase = phaseIdx;

    if (!this.hasWorstBucket || fps < this.worstFps) {
      this.hasWorstBucket = true;
      this.worstElapsed = elapsed;
      this.worstFps = fps;
      this.worstGlMs = glMs;
      this.worstDc = dc;
      this.worstEn = en;
      this.worstSt = st;
      this.worstRings = rings;
      this.worstBoss = bossOn;
      this.worstPhaseIdx = phaseIdx;
    }
  }

  recordFrame(frameMs: number, updateMs: number, renderJsMs: number, recordHistory = true): void {
    const i = this.cursor;
    const glMs = this.lastGlMs;
    const dc = this.lastDrawCalls;
    const tri = this.lastTriangles;

    this.frameSamples[i] = frameMs;
    this.updateSamples[i] = updateMs;
    this.renderSamples[i] = renderJsMs;
    this.glSamples[i] = glMs;
    this.lightSamples[i] = this.lastLightMs;
    this.maskSamples[i] = this.lastMaskMs;
    this.stainsSamples[i] = this.lastStainsMs;
    this.floorFxSamples[i] = this.lastFloorFxMs;
    this.entitiesSamples[i] = this.lastEntitiesMs;
    this.voidEyesSamples[i] = this.lastVoidEyesMs;
    this.preySamples[i] = this.lastPreyMs;
    this.bossSamples[i] = this.lastBossMs;
    this.minibossSamples[i] = this.lastMinibossMs;
    this.hordeSamples[i] = this.lastHordeMs;
    this.mutFxSamples[i] = this.lastMutFxMs;
    this.creatureSamples[i] = this.lastCreatureMs;
    this.uploadSamples[i] = this.lastUploadMs;
    this.postJsSamples[i] = this.lastPostJsMs;
    this.dcSamples[i] = dc;
    this.triSamples[i] = tri;
    this.triMutSamples[i] = this.lastTriMut;
    this.triFxSamples[i] = this.lastTriFx;
    this.triRimSamples[i] = this.lastTriRim;
    this.triMaskSamples[i] = this.lastTriMask;
    this.triPreySamples[i] = this.lastTriPrey;
    this.triEyesSamples[i] = this.lastTriEyes;
    this.triBossSamples[i] = this.lastTriBoss;

    this.cursor = (i + 1) % SAMPLE_CAP;
    if (this.count < SAMPLE_CAP) this.count++;
    this.totalFrames++;

    if (frameMs > 16.7) this.slowFrames60++;
    if (frameMs > 34) this.slowFrames30++;
    if (frameMs > 50) this.slowFrames20++;
    if (frameMs > 100) this.slowFrames10++;

    if (frameMs > this.peakFrameMs) {
      this.peakFrameMs = frameMs;
      // Capturar el reparto exacto del peor pico instantáneo
      this.worstSpike = {
        elapsed: this.directorElapsed,
        frameMs,
        updateMs,
        glMs,
        gapMs: Math.max(0, frameMs - (updateMs + renderJsMs)),
        maskMs: this.lastMaskMs,
        stainsMs: this.lastStainsMs,
        floorFxMs: this.lastFloorFxMs,
        voidEyesMs: this.lastVoidEyesMs,
        preyMs: this.lastPreyMs,
        bossMs: this.lastBossMs,
        minibossMs: this.lastMinibossMs,
        hordeMs: this.lastHordeMs,
        mutFxMs: this.lastMutFxMs,
        creatureMs: this.lastCreatureMs,
        uploadMs: this.lastUploadMs,
        postJsMs: this.lastPostJsMs,
        enemies: this.enemiesDrawn,
        stains: this.stainsDrawn,
        bossOn: this.bossVisibleOnScreen,
      };
    }
    if (renderJsMs > this.peakRenderMs) this.peakRenderMs = renderJsMs;
    if (glMs > this.peakGlMs) this.peakGlMs = glMs;
    if (this.lastUploadMs > this.peakUploadMs) this.peakUploadMs = this.lastUploadMs;
    if (this.enemiesActive > this.peakEnemies) this.peakEnemies = this.enemiesActive;
    if (this.lastTriMut > this.peakTriMut) this.peakTriMut = this.lastTriMut;

    if (!recordHistory) return;
    this.bucketMs += frameMs;
    this.bucketFrames++;
    this.bucketFrameSum += frameMs;
    this.bucketGlSum += glMs;
    this.bucketDcSum += dc;
    this.bucketEnSum += this.enemiesDrawn;
    this.bucketStSum += this.stainsDrawn;
    this.bucketRingsSum += this.tempRingsActive;
    if (this.bossVisibleOnScreen) this.bucketBossFrames++;

    if (this.bucketMs >= BUCKET_WINDOW_MS && this.bucketFrames >= 5) {
      const inv = 1 / this.bucketFrames;
      const avgFrame = this.bucketFrameSum * inv;
      const fps = avgFrame > 0.01 ? 1000 / avgFrame : 0;
      const avgGl = this.bucketGlSum * inv;
      const avgDc = Math.round(this.bucketDcSum * inv);
      const avgEn = Math.round(this.bucketEnSum * inv);
      const avgSt = Math.round(this.bucketStSum * inv);
      const avgRings = Math.round(this.bucketRingsSum * inv);
      const bossOn = this.bucketBossFrames > this.bucketFrames * 0.25;

      const significant =
        this.histCount === 0 ||
        this.directorPhaseIdx !== this.lastBucketPhase ||
        Math.abs(fps - this.lastBucketFps) >= 6 ||
        fps < 52 ||
        this.histCount < 4;

      if (significant) {
        this.pushHistoryBucket(
          this.directorElapsed,
          fps,
          avgGl,
          avgDc,
          avgEn,
          avgSt,
          avgRings,
          this.directorPhaseIdx,
          bossOn
        );
      } else if (!this.hasWorstBucket || fps < this.worstFps) {
        this.hasWorstBucket = true;
        this.worstElapsed = this.directorElapsed;
        this.worstFps = fps;
        this.worstGlMs = avgGl;
        this.worstDc = avgDc;
        this.worstEn = avgEn;
        this.worstSt = avgSt;
        this.worstRings = avgRings;
        this.worstBoss = bossOn;
        this.worstPhaseIdx = this.directorPhaseIdx;
      }

      this.bucketMs = 0;
      this.bucketFrames = 0;
      this.bucketFrameSum = 0;
      this.bucketGlSum = 0;
      this.bucketDcSum = 0;
      this.bucketEnSum = 0;
      this.bucketStSum = 0;
      this.bucketRingsSum = 0;
      this.bucketBossFrames = 0;
    }
  }

  resetPeaks(): void {
    this.cursor = 0;
    this.count = 0;
    this.histCursor = 0;
    this.histCount = 0;
    this.bucketMs = 0;
    this.bucketFrames = 0;
    this.bucketFrameSum = 0;
    this.bucketGlSum = 0;
    this.bucketDcSum = 0;
    this.bucketEnSum = 0;
    this.bucketStSum = 0;
    this.bucketRingsSum = 0;
    this.bucketBossFrames = 0;
    this.lastBucketFps = 0;
    this.lastBucketPhase = 255;
    this.hasWorstBucket = false;
    this.worstFps = 9999;
    this.worstSpike = null;
    this.peakFrameMs = 0;
    this.peakRenderMs = 0;
    this.peakGlMs = 0;
    this.peakUploadMs = 0;
    this.peakEnemies = 0;
    this.peakTriMut = 0;
    this.slowFrames60 = 0;
    this.slowFrames30 = 0;
    this.slowFrames20 = 0;
    this.slowFrames10 = 0;
    this.totalFrames = 0;
    this.sweepResults = [];
    this.sweepBaseFrameMs = 0;
    this.sweepBaseGlMs = 0;
    this.sweepBaseGapMs = 0;
  }

  private avg(arr: Float32Array): number {
    if (this.count === 0) return 0;
    let sum = 0;
    for (let i = 0; i < this.count; i++) {
      sum += arr[i];
    }
    return sum / this.count;
  }

  buildSnapshot(): ProfilerSnapshot {
    const n = this.count;
    const frameAvgMs = this.avg(this.frameSamples);
    let frameMaxMs = 0;
    for (let i = 0; i < n; i++) {
      const v = this.frameSamples[i];
      this.sortScratch[i] = v;
      if (v > frameMaxMs) frameMaxMs = v;
    }

    let frameP95Ms = frameAvgMs;
    if (n > 0) {
      for (let i = 1; i < n; i++) {
        const key = this.sortScratch[i];
        let j = i - 1;
        while (j >= 0 && this.sortScratch[j] > key) {
          this.sortScratch[j + 1] = this.sortScratch[j];
          j--;
        }
        this.sortScratch[j + 1] = key;
      }
      const p95Idx = Math.min(n - 1, Math.floor(n * 0.95));
      frameP95Ms = this.sortScratch[p95Idx];
    }

    const updateAvgMs = this.avg(this.updateSamples);
    const renderAvgMs = this.avg(this.renderSamples);
    const glAvgMs = this.avg(this.glSamples);
    const lightAvgMs = this.avg(this.lightSamples);
    const maskAvgMs = this.avg(this.maskSamples);
    const stainsAvgMs = this.avg(this.stainsSamples);
    const floorFxAvgMs = this.avg(this.floorFxSamples);
    const entitiesAvgMs = this.avg(this.entitiesSamples);
    const voidEyesAvgMs = this.avg(this.voidEyesSamples);
    const preyAvgMs = this.avg(this.preySamples);
    const bossAvgMs = this.avg(this.bossSamples);
    const minibossAvgMs = this.avg(this.minibossSamples);
    const hordeAvgMs = this.avg(this.hordeSamples);
    const mutFxAvgMs = this.avg(this.mutFxSamples);
    const creatureAvgMs = this.avg(this.creatureSamples);
    const uploadAvgMs = this.avg(this.uploadSamples);
    const postJsAvgMs = this.avg(this.postJsSamples);
    const drawCallsAvg = Math.round(this.avg(this.dcSamples));
    const trianglesAvg = Math.round(this.avg(this.triSamples));
    const triMutAvg = Math.round(this.avg(this.triMutSamples));
    const triFxAvg = Math.round(this.avg(this.triFxSamples));
    const triRimAvg = Math.round(this.avg(this.triRimSamples));
    const triMaskAvg = Math.round(this.avg(this.triMaskSamples));
    const triPreyAvg = Math.round(this.avg(this.triPreySamples));
    const triEyesAvg = Math.round(this.avg(this.triEyesSamples));
    const triBossAvg = Math.round(this.avg(this.triBossSamples));
    const triSprAvg = Math.max(
      0,
      trianglesAvg - (triMutAvg + triFxAvg + triRimAvg + triMaskAvg + triPreyAvg + triEyesAvg + triBossAvg)
    );
    const gapAvgMs = Math.max(0, frameAvgMs - (updateAvgMs + renderAvgMs));

    const fpsAvg = frameAvgMs > 0.01 ? 1000 / frameAvgMs : 0;
    const fpsMin = frameMaxMs > 0.01 ? 1000 / frameMaxMs : 0;
    const dpr = typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1;

    const directorPhase = PHASE_LABELS[this.directorPhaseIdx] ?? 'CALMA';
    const bossState = BOSS_LABELS[this.bossStateIdx] ?? 'IDLE';
    const clockStr = fmtClock(this.directorElapsed);

    const toggles: ProfilerToggles = {
      post: (this.toggleMask & PROF_BIT_POST) !== 0,
      rings: (this.toggleMask & PROF_BIT_RINGS) !== 0,
      stains: (this.toggleMask & PROF_BIT_STAINS) !== 0,
      boss: (this.toggleMask & PROF_BIT_BOSS) !== 0,
      mutFx: (this.toggleMask & PROF_BIT_MUTFX) !== 0,
      floorFx: (this.toggleMask & PROF_BIT_FLOORFX) !== 0,
      rim: (this.toggleMask & PROF_BIT_RIM) !== 0,
      shade: (this.toggleMask & PROF_BIT_SHADE) !== 0,
      bossLight: (this.toggleMask & PROF_BIT_BOSSLIGHT) !== 0,
      miniboss: (this.toggleMask & PROF_BIT_MINIBOSS) !== 0,
      horde: (this.toggleMask & PROF_BIT_HORDE) !== 0,
      mask: (this.toggleMask & PROF_BIT_MASK) !== 0,
      eyes: (this.toggleMask & PROF_BIT_EYES) !== 0,
      floor: (this.toggleMask & PROF_BIT_FLOOR) !== 0,
      hero: (this.toggleMask & PROF_BIT_HERO) !== 0,
      hiRes: (this.toggleMask & PROF_BIT_HIRES) !== 0,
    };

    const offParts: string[] = [];
    if (this.debugInvulnerable) offParts.push('INV:ON');
    for (let k = 0; k < PROF_TOGGLE_DEFS.length; k++) {
      const def = PROF_TOGGLE_DEFS[k];
      if ((this.toggleMask & def.bit) === 0) offParts.push(`${def.label}:OFF`);
    }
    const toggleTag = offParts.length > 0 ? ` [${offParts.join(' ')}]` : '';

    const history: ProfilerTimelineEntry[] = [];
    const hCount = this.histCount;
    const startIdx = (this.histCursor - hCount + HIST_CAP) % HIST_CAP;
    for (let k = 0; k < hCount; k++) {
      const idx = (startIdx + k) % HIST_CAP;
      history.push({
        elapsed: this.histElapsed[idx],
        fps: this.histFps[idx],
        glMs: this.histGlMs[idx],
        dc: this.histDc[idx],
        enemies: this.histEnemies[idx],
        stains: this.histStains[idx],
        rings: this.histRings[idx],
        bossOn: this.histBoss[idx] !== 0,
        phase: PHASE_LABELS[this.histPhase[idx]] ?? 'CALMA',
      });
    }

    const worstBucket: ProfilerTimelineEntry | null = this.hasWorstBucket
      ? {
          elapsed: this.worstElapsed,
          fps: this.worstFps,
          glMs: this.worstGlMs,
          dc: this.worstDc,
          enemies: this.worstEn,
          stains: this.worstSt,
          rings: this.worstRings,
          bossOn: this.worstBoss,
          phase: PHASE_LABELS[this.worstPhaseIdx] ?? 'CALMA',
        }
      : null;

    const jsOnlyMs = Math.max(0, renderAvgMs - glAvgMs);
    const lines: string[] = [
      `Umbra Profiler (${clockStr})${toggleTag}`,
      `GPU Chip: ${this.glRendererName}`,
      `FPS: ${fpsAvg.toFixed(1)} avg | ${fpsMin.toFixed(1)} min`,
      `Frame: ${frameAvgMs.toFixed(2)}ms avg | ${frameP95Ms.toFixed(2)}ms p95 | ${frameMaxMs.toFixed(2)}ms max`,
      `CPU Update: ${updateAvgMs.toFixed(2)}ms | JS Render: ${jsOnlyMs.toFixed(2)}ms | WebGL: ${glAvgMs.toFixed(2)}ms | Espera GPU/VSync: ${gapAvgMs.toFixed(2)}ms`,
      `JS Luz (${lightAvgMs.toFixed(2)}): mask ${maskAvgMs.toFixed(2)} | manch ${stainsAvgMs.toFixed(2)} | pisoFx ${floorFxAvgMs.toFixed(2)}`,
      `JS Ent (${entitiesAvgMs.toFixed(2)}): ojos ${voidEyesAvgMs.toFixed(2)} | presa ${preyAvgMs.toFixed(2)} | jefe ${bossAvgMs.toFixed(2)} | mini ${minibossAvgMs.toFixed(2)} | horda ${hordeAvgMs.toFixed(2)} | mut ${mutFxAvgMs.toFixed(2)}`,
      `JS Fin: cria ${creatureAvgMs.toFixed(2)} | upl ${uploadAvgMs.toFixed(2)} | postJs ${postJsAvgMs.toFixed(2)}`,
    ];

    if (this.hasBaseline && offParts.length > 0) {
      const df = frameAvgMs - this.baselineFrameMs;
      const dg = glAvgMs - this.baselineGlMs;
      const dv = gapAvgMs - this.baselineGapMs;
      lines.push(
        `Delta A/B vs ON: frame ${df >= 0 ? '+' : ''}${df.toFixed(2)}ms | gl ${dg >= 0 ? '+' : ''}${dg.toFixed(2)}ms | wait ${dv >= 0 ? '+' : ''}${dv.toFixed(2)}ms`
      );
    }

    lines.push(
      `DrawCalls: ${drawCallsAvg} | Triangulos: ${trianglesAvg} | ArosTemp: ${this.tempRingsActive} | JefeVis: ${this.bossVisibleOnScreen ? 'SI' : 'NO'} | MiniVis: ${this.minibossVisible ? 'SI' : 'NO'}`,
      `Triangulos est: MutFX ${triMutAvg} (pico ${this.peakTriMut}) | PisoFX ${triFxAvg} | Rim ${triRimAvg} | Mask ${triMaskAvg} | Preys ${triPreyAvg} | Ojos ${triEyesAvg} | BossGfx ${triBossAvg} | Spr/Rest ${triSprAvg}`,
      `Picos: frame ${this.peakFrameMs.toFixed(1)}ms | gl ${this.peakGlMs.toFixed(1)}ms | rjs ${this.peakRenderMs.toFixed(1)}ms | upl ${this.peakUploadMs.toFixed(1)}ms | en ${this.peakEnemies}`,
      `Tirones: >16.7ms ${this.slowFrames60} | >34ms ${this.slowFrames30} | >50ms ${this.slowFrames20} | >100ms ${this.slowFrames10} (de ${this.totalFrames} f)`,
      `GPU Real: ${this.gpuBufW}x${this.gpuBufH} (${this.gpuBufW * this.gpuBufH} px) | Viewport ${this.viewportW}x${this.viewportH} dpr ${dpr.toFixed(2)} | Mundo ${this.bufW}x${this.bufH} x${this.scale.toFixed(2)}`,
      `Enemigos: ${this.enemiesActive} act | ${this.enemiesDrawn} dib | ${this.enemiesCulled} desc | ${this.enemiesRecycled} rec (piso ${this.directorMinEnemies}/${this.directorMaxEnemies})`,
      `Manchas: ${this.stainsDrawn} dib | ${this.stainsCulled} desc | Proy: ${this.projActive}/${this.projDrawn} | Ojos: ${this.voidEyesActive} | Part: ${this.particlesActive}`,
      `Director: ${directorPhase} (ciclo ${this.directorCycle}) | Jefe: ${bossState}${this.bossStateIdx === 1 || this.bossStateIdx === 3 ? ` (${Math.max(0, Math.round(this.bossHp))}/${this.bossMaxHp})` : ''}`
    );

    if (this.worstSpike) {
      const sp = this.worstSpike;
      lines.push(
        `Peor pico [${fmtClock(sp.elapsed)}] ${sp.frameMs.toFixed(1)}ms: upd ${sp.updateMs.toFixed(1)} | gl ${sp.glMs.toFixed(1)} | wait ${sp.gapMs.toFixed(1)} | msk ${sp.maskMs.toFixed(1)} | man ${sp.stainsMs.toFixed(1)} | pfx ${sp.floorFxMs.toFixed(1)} | hor ${sp.hordeMs.toFixed(1)} | jef ${sp.bossMs.toFixed(1)} | min ${sp.minibossMs.toFixed(1)} | mut ${sp.mutFxMs.toFixed(1)} | cria ${sp.creatureMs.toFixed(1)} | upl ${sp.uploadMs.toFixed(1)} | pjs ${sp.postJsMs.toFixed(1)} (en${sp.enemies} st${sp.stains}${sp.bossOn ? ' J' : ''})`
      );
    }

    if (this.sweepResults.length > 0) {
      lines.push(
        `Barrido A/B (base ON: frame ${this.sweepBaseFrameMs.toFixed(1)}ms | gl ${this.sweepBaseGlMs.toFixed(1)}ms | wait ${this.sweepBaseGapMs.toFixed(1)}ms):`
      );
      for (let i = 0; i < this.sweepResults.length; i++) {
        const r = this.sweepResults[i];
        lines.push(
          ` OFF ${r.label.padEnd(5, ' ')} -> f ${r.frameMs.toFixed(1)} (${r.deltaFrameMs >= 0 ? '+' : ''}${r.deltaFrameMs.toFixed(1)}) | gl ${r.glMs.toFixed(1)} (${r.deltaGlMs >= 0 ? '+' : ''}${r.deltaGlMs.toFixed(1)}) | wait ${r.gapMs.toFixed(1)} (${r.deltaGapMs >= 0 ? '+' : ''}${r.deltaGapMs.toFixed(1)}) | dc ${r.dc}`
        );
      }
    }

    if (worstBucket) {
      lines.push(
        `Peor tramo 2s [${fmtClock(worstBucket.elapsed)}]: ${worstBucket.fps.toFixed(1)}fps | gl ${worstBucket.glMs.toFixed(1)}ms | dc ${worstBucket.dc} | en ${worstBucket.enemies} | st ${worstBucket.stains} | ar ${worstBucket.rings}${worstBucket.bossOn ? ' JEFE' : ''}`
      );
    }

    if (history.length > 0) {
      const recentStart = Math.max(0, history.length - 8);
      lines.push('Linea tiempo (ultimos hitos):');
      for (let i = recentStart; i < history.length; i++) {
        const h = history[i];
        lines.push(
          ` [${fmtClock(h.elapsed)}] ${h.fps.toFixed(0)}fps gl${h.glMs.toFixed(1)} dc${h.dc} en${h.enemies} st${h.stains} ar${h.rings}${h.bossOn ? ' J' : ''} ${h.phase}`
        );
      }
    }

    return {
      fpsAvg,
      fpsMin,
      frameAvgMs,
      frameP95Ms,
      frameMaxMs,
      updateAvgMs,
      renderAvgMs,
      glAvgMs,
      gapAvgMs,
      lightAvgMs,
      maskAvgMs,
      stainsAvgMs,
      floorFxAvgMs,
      entitiesAvgMs,
      voidEyesAvgMs,
      preyAvgMs,
      bossAvgMs,
      minibossAvgMs,
      hordeAvgMs,
      mutFxAvgMs,
      creatureAvgMs,
      uploadAvgMs,
      postJsAvgMs,
      drawCallsAvg,
      trianglesAvg,
      triMutAvg,
      triFxAvg,
      triRimAvg,
      triMaskAvg,
      triPreyAvg,
      triEyesAvg,
      triBossAvg,
      triSprAvg,
      peakFrameMs: this.peakFrameMs,
      peakRenderMs: this.peakRenderMs,
      peakGlMs: this.peakGlMs,
      peakUploadMs: this.peakUploadMs,
      peakEnemies: this.peakEnemies,
      peakTriMut: this.peakTriMut,
      slowFrames60: this.slowFrames60,
      slowFrames30: this.slowFrames30,
      slowFrames20: this.slowFrames20,
      slowFrames10: this.slowFrames10,
      totalFrames: this.totalFrames,
      worstSpike: this.worstSpike,
      gpuBufW: this.gpuBufW,
      gpuBufH: this.gpuBufH,
      bufW: this.bufW,
      bufH: this.bufH,
      scale: this.scale,
      viewportW: this.viewportW,
      viewportH: this.viewportH,
      dpr,
      glRendererName: this.glRendererName,
      enemiesActive: this.enemiesActive,
      enemiesDrawn: this.enemiesDrawn,
      enemiesCulled: this.enemiesCulled,
      stainsDrawn: this.stainsDrawn,
      stainsCulled: this.stainsCulled,
      projActive: this.projActive,
      projDrawn: this.projDrawn,
      voidEyesActive: this.voidEyesActive,
      particlesActive: this.particlesActive,
      tempRingsActive: this.tempRingsActive,
      bossVisibleOnScreen: this.bossVisibleOnScreen,
      minibossVisible: this.minibossVisible,
      directorPhase,
      directorCycle: this.directorCycle,
      directorElapsed: this.directorElapsed,
      directorMinEnemies: this.directorMinEnemies,
      directorMaxEnemies: this.directorMaxEnemies,
      enemiesRecycled: this.enemiesRecycled,
      bossState,
      bossHp: this.bossHp,
      bossMaxHp: this.bossMaxHp,
      worstBucket,
      history,
      toggles,
      debugInvulnerable: this.debugInvulnerable,
      baselineFrameMs: this.baselineFrameMs,
      baselineGlMs: this.baselineGlMs,
      baselineGapMs: this.baselineGapMs,
      hasBaseline: this.hasBaseline,
      sweepActive: this.sweepActive,
      sweepLabel: this.sweepLabel,
      sweepProgress: this.sweepProgress,
      sweepResults: this.sweepResults,
      sweepBaseFrameMs: this.sweepBaseFrameMs,
      sweepBaseGlMs: this.sweepBaseGlMs,
      sweepBaseGapMs: this.sweepBaseGapMs,
      reportText: lines.join('\n'),
    };
  }
}
