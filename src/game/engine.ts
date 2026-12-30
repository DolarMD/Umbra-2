// Motor principal del prototipo: coordina ciclo de animación, piscinas, estados y limpieza.

import {
  BOSS_MAX_HP,
  ENEMY_POOL_SIZE,
  FIRST_MUTATION_COST,
  getNextMutationCost,
  LIGHT_KILL_STREAK_BASE,
  LIGHT_KILL_STREAK_GAIN,
  LIGHT_KILL_STREAK_MAX_REQ,
  LIGHT_KILL_STREAK_PER_MIN,
  LIGHT_RING_BOSS_BODY_HIT,
  LIGHT_RING_BOSS_HEAD_HIT,
  LIGHT_RING_BOSS_LASER_HIT,
  LIGHT_RING_MIN,
  LIGHT_RING_START,
  MAX_DT,
  MUTATION_RANGE_BONUS,
  PREY_POOL_SIZE,
  PROJECTILE_POOL_SIZE,
  STAIN_POOL_SIZE,
  VOID_EYE_INITIAL_COUNT,
  VOID_EYE_POOL_SIZE,
} from './constants';
import { gameAudio } from './audio';
import { gameMusic } from './music';
import { BOSS_DEFEATED, type BossHitKind, ScarWormBoss } from './boss';
import { Creature } from './creature';
import { PacingDirector } from './director';
import {
  ENEMY_SCRIB_CHARGER,
  ENEMY_SCRIB_MOTHER,
  ENEMY_SCRIB_PACK,
  ENEMY_SCRIB_SPIRAL,
  ENEMY_SCRIB_TANGLE,
  EnemyPool,
  getEnemyXpReward,
  PreyPool,
  ProjectilePool,
  STAIN_BLAST,
  STAIN_PUDDLE,
  StainPool,
  VoidEyePool,
} from './entities';
import { GamePhase, HudSnapshot } from './gameState';
import {
  MUTATION_BY_ID,
  pickMutationChoices,
  type MutationId,
} from './mutations';
import { MutationFxPool } from './mutationFx';
import { CrawlMiniboss } from './miniboss';
import {
  GameProfiler,
  PROF_ALL_ON,
  PROF_BIT_BOSS,
  PROF_BIT_BOSSLIGHT,
  PROF_BIT_EYES,
  PROF_BIT_FLOOR,
  PROF_BIT_FLOORFX,
  PROF_BIT_HERO,
  PROF_BIT_HIRES,
  PROF_BIT_HORDE,
  PROF_BIT_MASK,
  PROF_BIT_MINIBOSS,
  PROF_BIT_MUTFX,
  PROF_BIT_POST,
  PROF_BIT_RIM,
  PROF_BIT_RINGS,
  PROF_BIT_SHADE,
  PROF_BIT_STAINS,
  PROF_TOGGLE_DEFS,
  type ProfilerSnapshot,
} from './profiler';
import { GameRenderer } from './renderer';
import { TouchInput } from './touchInput';
import {
  addShardsToWallet,
  BOSS_SHARD_REWARD,
  CARRIER_LIGHT_GAIN,
  CARRIER_SHARD_REWARD,
  getShardCreditByXp,
  getTimeMilestoneBonus,
  loadTotalShards,
  TIME_MILESTONE_INTERVAL_SEC,
} from './wallet';

export type FlightEmitFn = (kind: 'xp' | 'shard', sx: number, sy: number, crimson?: boolean) => void;

export class GameEngine {
  private container: HTMLElement;
  private creature: Creature;
  private prey: PreyPool;
  private enemies: EnemyPool;
  private projectiles: ProjectilePool;
  private stains: StainPool;
  private voidEyes: VoidEyePool;
  private boss: ScarWormBoss;
  private miniboss: CrawlMiniboss;
  private mutationFx: MutationFxPool;
  private director: PacingDirector;
  private profiler: GameProfiler;
  private renderer: GameRenderer;
  private input: TouchInput;
  private onHudChange: (snapshot: HudSnapshot) => void;

  private phase: GamePhase = 'PLAYING';
  private eaten = 0;
  private totalEaten = 0;
  private nextThreshold = FIRST_MUTATION_COST;
  private currentChoices: MutationId[] = [];
  private lastSkippedChoices: MutationId[] = [];
  private activeSlots: MutationId[] = [];
  private passiveSlots: MutationId[] = [];
  private blotSeed = 101;
  private lastBossHudVisible = false;
  private lastBossHudHp = BOSS_MAX_HP;
  private lastBossHudHurt = false;
  private bossHudCooldown = 0;
  private lightKillCounter = 0;
  private hudDirty = false;
  private onFlightEmit: FlightEmitFn | null = null;
  private totalShards = loadTotalShards();
  private runShards = 0;
  private runShardKills = 0;
  private runShardTime = 0;
  private runShardBoss = 0;
  private shardCredit = 0;
  private committedRunShards = 0;
  private lastTimeMilestone = 0;
  private lastElapsedHudSec = 0;
  private swallowEyeX = new Float32Array(VOID_EYE_POOL_SIZE);
  private swallowEyeY = new Float32Array(VOID_EYE_POOL_SIZE);
  private waveAtmosphere = 0;
  private waveHudCooldown = 0;
  private lastWaveKillsHud = -1;
  private debugEnemyTarget: number | null = null;

  private rafId = 0;
  private lastTime = 0;
  private hiddenPaused = false;
  private userPaused = false;
  private destroyed = false;

  // Estado interno del barrido automático A/B (sin asignaciones por frame)
  private sweepQueue: number[] = [];
  private sweepStepIdx = -1; // -1 = inactivo, 0 = baseline ALL ON, >=1 = indices en sweepQueue
  private sweepWarmupLeft = 0;
  private sweepElapsedMs = 0;
  private sweepFrames = 0;
  private sweepFrameSum = 0;
  private sweepGlSum = 0;
  private sweepGapSum = 0;
  private sweepDcSum = 0;

  constructor(
    container: HTMLElement,
    onFirstTouch: () => void,
    onHudChange: (snapshot: HudSnapshot) => void
  ) {
    this.container = container;
    this.onHudChange = onHudChange;
    this.creature = new Creature();
    this.prey = new PreyPool(PREY_POOL_SIZE);
    this.enemies = new EnemyPool(ENEMY_POOL_SIZE);
    this.projectiles = new ProjectilePool(PROJECTILE_POOL_SIZE);
    this.stains = new StainPool(STAIN_POOL_SIZE);
    this.voidEyes = new VoidEyePool(VOID_EYE_POOL_SIZE, VOID_EYE_INITIAL_COUNT);
    this.boss = new ScarWormBoss();
    this.miniboss = new CrawlMiniboss();
    this.mutationFx = new MutationFxPool();
    this.director = new PacingDirector();
    this.profiler = new GameProfiler();
    this.renderer = new GameRenderer();
    this.input = new TouchInput(container, onFirstTouch);

    this.handleEat = this.handleEat.bind(this);
    this.handleBossDefeat = this.handleBossDefeat.bind(this);
    this.handleMinibossDefeat = this.handleMinibossDefeat.bind(this);
    this.handleMinibossHitPlayer = this.handleMinibossHitPlayer.bind(this);
    this.handleProjHitMiniboss = this.handleProjHitMiniboss.bind(this);
    this.handleMutationKill = this.handleMutationKill.bind(this);
    this.handleBossProjHit = this.handleBossProjHit.bind(this);
    this.handleEnemyHitPlayer = this.handleEnemyHitPlayer.bind(this);
    this.handleBossHitPlayer = this.handleBossHitPlayer.bind(this);
    this.handleProjectileHitEnemy = this.handleProjectileHitEnemy.bind(this);
    this.loop = this.loop.bind(this);
    this.handleResize = this.handleResize.bind(this);
    this.handleVisibilityChange = this.handleVisibilityChange.bind(this);
  }

  async start(): Promise<void> {
    await this.renderer.init(this.container);
    if (this.destroyed) {
      this.renderer.destroy();
      return;
    }

    this.prey.seedInitial(this.creature.x, this.creature.y);
    this.enemies.seedOpening(this.creature.x, this.creature.y);
    this.miniboss.reset();
    this.voidEyes.seedInitial(
      this.creature.camX,
      this.creature.camY,
      this.creature.ringRadius,
      this.renderer.halfW,
      this.renderer.halfH
    );
    this.emitHud();

    window.addEventListener('resize', this.handleResize);
    document.addEventListener('visibilitychange', this.handleVisibilityChange);
    gameMusic.setPaused(document.hidden);

    this.lastTime = performance.now();
    this.renderer.render(
      this.creature,
      this.prey,
      this.enemies,
      this.projectiles,
      this.stains,
      this.voidEyes,
      this.boss,
      this.input,
      this.mutationFx,
      this.waveAtmosphere,
      this.miniboss
    );
    this.rafId = requestAnimationFrame(this.loop);
  }

  applyMutation(id: MutationId): void {
    if (this.phase !== 'MUTATION') return;
    this.creature.applyMutation(id);
    const cat = MUTATION_BY_ID[id].category;
    if (cat === 'active') {
      if (!this.activeSlots.includes(id)) this.activeSlots.push(id);
    } else if (!this.passiveSlots.includes(id)) {
      this.passiveSlots.push(id);
    }
    this.input.reset();
    this.eaten = Math.max(0, this.eaten - this.nextThreshold);
    this.lastSkippedChoices = this.currentChoices.filter((c) => c !== id);
    this.currentChoices = [];
    this.nextThreshold = getNextMutationCost(this.creature.mutationRank);
    this.phase = 'PLAYING';
    this.lastTime = performance.now();
    this.emitHud();
  }

  getProfilerSnapshot(): ProfilerSnapshot {
    return this.profiler.buildSnapshot();
  }

  resetProfilerPeaks(): void {
    this.profiler.resetPeaks();
  }

  setDebugInvulnerable(on: boolean): void {
    this.creature.debugInvulnerable = on;
    this.profiler.debugInvulnerable = on;
    if (on && this.creature.targetRingRadius < LIGHT_RING_START) {
      this.creature.targetRingRadius = LIGHT_RING_START;
    }
  }

  // Botón temporal de prueba para recorrer los niveles 0 -> 1..5 -> 0 de la Rueda del Bagua
  cycleBaguaTestLevel(): void {
    if (this.phase !== 'PLAYING' || this.userPaused) return;
    const next = (this.creature.baguaWheelRank + 1) % 6;
    this.creature.baguaWheelRank = next;
    const slotIdx = this.activeSlots.indexOf('bagua_wheel');
    if (next > 0) {
      if (slotIdx === -1) this.activeSlots.push('bagua_wheel');
    } else if (slotIdx !== -1) {
      this.activeSlots.splice(slotIdx, 1);
    }
    this.emitHud();
  }

  // Controles temporales de prueba: zoom libre y objetivo orgánico de enemigos
  setDebugZoom(zoom: number | null): void {
    this.creature.debugZoomOverride =
      zoom === null ? null : Math.max(0.24, Math.min(0.85, Math.round(zoom * 100) / 100));
  }

  setDebugEnemyTarget(count: number | null): void {
    if (count === null || !Number.isFinite(count)) {
      this.debugEnemyTarget = null;
      return;
    }
    this.debugEnemyTarget = Math.max(0, Math.min(ENEMY_POOL_SIZE, Math.round(count)));
  }

  getDebugTestStats(): {
    zoom: number;
    zoomOverride: number | null;
    enemies: number;
    enemyTarget: number | null;
    maxEnemies: number;
  } {
    return {
      zoom: this.creature.cameraZoom,
      zoomOverride: this.creature.debugZoomOverride,
      enemies: this.enemies.activeCount,
      enemyTarget: this.debugEnemyTarget,
      maxEnemies: ENEMY_POOL_SIZE,
    };
  }

  private applyProfilerToggles(): void {
    const m = this.profiler.toggleMask;
    this.renderer.setProfilerTogglesFull({
      post: (m & PROF_BIT_POST) !== 0,
      rings: (m & PROF_BIT_RINGS) !== 0,
      stains: (m & PROF_BIT_STAINS) !== 0,
      boss: (m & PROF_BIT_BOSS) !== 0,
      mutFx: (m & PROF_BIT_MUTFX) !== 0,
      floorFx: (m & PROF_BIT_FLOORFX) !== 0,
      rim: (m & PROF_BIT_RIM) !== 0,
      shade: (m & PROF_BIT_SHADE) !== 0,
      bossLight: (m & PROF_BIT_BOSSLIGHT) !== 0,
      miniboss: (m & PROF_BIT_MINIBOSS) !== 0,
      horde: (m & PROF_BIT_HORDE) !== 0,
      mask: (m & PROF_BIT_MASK) !== 0,
      eyes: (m & PROF_BIT_EYES) !== 0,
      floor: (m & PROF_BIT_FLOOR) !== 0,
      hero: (m & PROF_BIT_HERO) !== 0,
      hiRes: (m & PROF_BIT_HIRES) !== 0,
    });
  }

  setProfilerToggle(bit: number, on: boolean): void {
    if (this.sweepStepIdx !== -1) {
      this.cancelProfilerSweep();
    }
    const wasAllOn = this.profiler.toggleMask === PROF_ALL_ON;
    if (wasAllOn && !on) {
      this.profiler.captureBaseline();
    }
    this.profiler.setToggle(bit, on);
    this.applyProfilerToggles();
    if (this.profiler.toggleMask === PROF_ALL_ON) {
      this.profiler.clearBaseline();
    }
  }

  resetProfilerToggles(): void {
    if (this.sweepStepIdx !== -1) {
      this.cancelProfilerSweep();
    }
    this.profiler.toggleMask = PROF_ALL_ON;
    this.profiler.clearBaseline();
    this.applyProfilerToggles();
  }

  startProfilerSweep(): void {
    if (this.destroyed) return;
    const queue: number[] = [];
    const bossVis = this.boss.state !== BOSS_DEFEATED && this.renderer.bossVisibleOnScreen;
    const mbVis = this.miniboss.isAlive();
    const hasRings = this.mutationFx.activeLightRingCount > 0;
    for (let i = 0; i < PROF_TOGGLE_DEFS.length; i++) {
      const bit = PROF_TOGGLE_DEFS[i].bit;
      if (bit === PROF_BIT_RINGS && !hasRings) continue;
      if (bit === PROF_BIT_MINIBOSS && !mbVis) continue;
      if ((bit === PROF_BIT_BOSS || bit === PROF_BIT_BOSSLIGHT) && !bossVis) continue;
      queue.push(i);
    }
    this.sweepQueue = queue;
    this.sweepStepIdx = 0;
    this.sweepWarmupLeft = 5;
    this.sweepElapsedMs = 0;
    this.sweepFrames = 0;
    this.sweepFrameSum = 0;
    this.sweepGlSum = 0;
    this.sweepGapSum = 0;
    this.sweepDcSum = 0;

    this.profiler.sweepResults = [];
    this.profiler.sweepActive = true;
    this.profiler.sweepLabel = 'BASE ON';
    this.profiler.sweepProgress = 0;
    this.profiler.sweepBaseFrameMs = 0;
    this.profiler.sweepBaseGlMs = 0;
    this.profiler.sweepBaseGapMs = 0;
    this.profiler.toggleMask = PROF_ALL_ON;
    this.profiler.clearBaseline();
    this.applyProfilerToggles();
  }

  cancelProfilerSweep(): void {
    if (this.sweepStepIdx === -1 && !this.profiler.sweepActive) return;
    this.sweepStepIdx = -1;
    this.sweepQueue = [];
    this.profiler.sweepActive = false;
    this.profiler.sweepLabel = '';
    this.profiler.sweepProgress = 0;
    this.profiler.toggleMask = PROF_ALL_ON;
    this.profiler.clearBaseline();
    this.applyProfilerToggles();
  }

  private advanceProfilerSweep(rawFrameMs: number, updateMs: number, renderMs: number): void {
    if (this.sweepStepIdx === -1) return;
    if (this.sweepWarmupLeft > 0) {
      this.sweepWarmupLeft--;
      return;
    }

    const glMs = this.renderer.lastGlMs;
    const gapMs = Math.max(0, rawFrameMs - (updateMs + renderMs));
    this.sweepElapsedMs += rawFrameMs;
    this.sweepFrames++;
    this.sweepFrameSum += rawFrameMs;
    this.sweepGlSum += glMs;
    this.sweepGapSum += gapMs;
    this.sweepDcSum += this.renderer.lastDrawCalls;

    const totalSteps = 1 + this.sweepQueue.length;
    const targetMs = this.sweepStepIdx === 0 ? 1400 : 1000;
    this.profiler.sweepProgress = Math.min(
      1,
      (this.sweepStepIdx + Math.min(1, this.sweepElapsedMs / targetMs)) / totalSteps
    );

    if (this.sweepElapsedMs < targetMs || this.sweepFrames < 5) return;

    const inv = 1 / this.sweepFrames;
    const avgFrame = this.sweepFrameSum * inv;
    const avgGl = this.sweepGlSum * inv;
    const avgGap = this.sweepGapSum * inv;
    const avgDc = Math.round(this.sweepDcSum * inv);

    if (this.sweepStepIdx === 0) {
      this.profiler.sweepBaseFrameMs = avgFrame;
      this.profiler.sweepBaseGlMs = avgGl;
      this.profiler.sweepBaseGapMs = avgGap;
    } else {
      const def = PROF_TOGGLE_DEFS[this.sweepQueue[this.sweepStepIdx - 1]];
      this.profiler.sweepResults.push({
        label: def.label,
        frameMs: avgFrame,
        glMs: avgGl,
        gapMs: avgGap,
        deltaFrameMs: avgFrame - this.profiler.sweepBaseFrameMs,
        deltaGlMs: avgGl - this.profiler.sweepBaseGlMs,
        deltaGapMs: avgGap - this.profiler.sweepBaseGapMs,
        dc: avgDc,
      });
    }

    this.sweepStepIdx++;
    this.sweepElapsedMs = 0;
    this.sweepFrames = 0;
    this.sweepFrameSum = 0;
    this.sweepGlSum = 0;
    this.sweepGapSum = 0;
    this.sweepDcSum = 0;

    if (this.sweepStepIdx > this.sweepQueue.length) {
      // Fin del barrido: restaurar todo ON y ordenar resultados por mayor impacto en frame ms
      this.profiler.sweepResults.sort((a, b) => a.deltaFrameMs - b.deltaFrameMs);
      this.sweepStepIdx = -1;
      this.sweepQueue = [];
      this.profiler.sweepActive = false;
      this.profiler.sweepLabel = '';
      this.profiler.sweepProgress = 1;
      this.profiler.toggleMask = PROF_ALL_ON;
      this.profiler.clearBaseline();
      this.applyProfilerToggles();
      return;
    }

    const nextDef = PROF_TOGGLE_DEFS[this.sweepQueue[this.sweepStepIdx - 1]];
    this.profiler.toggleMask = PROF_ALL_ON & ~nextDef.bit;
    this.profiler.sweepLabel = `OFF ${nextDef.label}`;
    this.sweepWarmupLeft = 4;
    this.applyProfilerToggles();
  }

  setFlightHandler(fn: FlightEmitFn | null): void {
    this.onFlightEmit = fn;
  }

  private emitFlightWorld(kind: 'xp' | 'shard', wx: number, wy: number, crimson = false): void {
    const fn = this.onFlightEmit;
    if (!fn) return;
    const scale = this.renderer.scale;
    const sx = (wx - this.creature.camX) * scale + this.renderer.viewportW * 0.5;
    const sy = (wy - this.creature.camY) * scale + this.renderer.viewportH * 0.5;
    fn(kind, sx, sy, crimson);
  }

  private flushPendingShards(): void {
    const delta = this.runShards - this.committedRunShards;
    if (delta <= 0) return;
    this.committedRunShards += delta;
    this.totalShards = addShardsToWallet(delta);
  }

  private awardShardForXp(xp: number, wx: number, wy: number): void {
    this.shardCredit += getShardCreditByXp(xp);
    if (this.shardCredit >= 1) {
      const gained = Math.floor(this.shardCredit);
      this.shardCredit -= gained;
      this.runShards += gained;
      this.runShardKills += gained;
      const isElite = xp >= 6;
      const burst = isElite ? 2 : 1;
      for (let i = 0; i < burst; i++) {
        this.emitFlightWorld('shard', wx + (i - 0.5) * 8, wy, isElite);
      }
      // Guardado progresivo suave para no perder esquirlas si el usuario sale sin morir
      if (this.runShards - this.committedRunShards >= 10) {
        this.flushPendingShards();
      }
    }
  }

  setUserPaused(paused: boolean): void {
    if (this.phase === 'GAME_OVER' || this.userPaused === paused) return;
    this.userPaused = paused;
    this.input.reset();
    if (!paused) {
      this.lastTime = performance.now();
    }
    gameMusic.setPaused(this.hiddenPaused || this.userPaused);
    this.emitHud();
  }

  togglePause(): void {
    this.setUserPaused(!this.userPaused);
  }

  restart(): void {
    this.cancelProfilerSweep();
    this.flushPendingShards();
    this.creature.reset();
    this.prey.seedInitial(this.creature.x, this.creature.y);
    this.enemies.reset();
    this.projectiles.reset();
    this.stains.reset();
    this.voidEyes.seedInitial(
      this.creature.camX,
      this.creature.camY,
      this.creature.ringRadius,
      this.renderer.halfW,
      this.renderer.halfH
    );
    this.boss.reset();
    this.miniboss.reset();
    this.mutationFx.reset();
    this.lastBossHudVisible = false;
    this.lastBossHudHp = this.boss.maxHp;
    this.lastBossHudHurt = false;
    this.bossHudCooldown = 0;
    this.lightKillCounter = 0;
    this.totalShards = loadTotalShards();
    this.runShards = 0;
    this.runShardKills = 0;
    this.runShardTime = 0;
    this.runShardBoss = 0;
    this.shardCredit = 0;
    this.committedRunShards = 0;
    this.lastTimeMilestone = 0;
    this.lastElapsedHudSec = 0;
    this.waveAtmosphere = 0;
    this.waveHudCooldown = 0;
    this.lastWaveKillsHud = -1;
    this.debugEnemyTarget = null;
    this.director.reset();
    this.enemies.seedOpening(this.creature.x, this.creature.y);
    this.input.reset();
    this.eaten = 0;
    this.totalEaten = 0;
    this.currentChoices = [];
    this.lastSkippedChoices = [];
    this.activeSlots = [];
    this.passiveSlots = [];
    this.nextThreshold = FIRST_MUTATION_COST;
    this.phase = 'PLAYING';
    this.userPaused = false;
    this.lastTime = performance.now();
    gameMusic.setPaused(this.hiddenPaused);
    gameMusic.resetForRestart();
    this.emitHud();
  }

  private grantProgress(progressGain: number, wx: number, wy: number, countShard: boolean, crimson = false): void {
    this.director.registerKill(0.5);
    this.totalEaten++;
    this.eaten += progressGain;
    this.emitFlightWorld('xp', wx, wy, crimson);
    if (countShard) {
      this.awardShardForXp(progressGain, wx, wy);
    }
    if (this.eaten >= this.nextThreshold) {
      this.input.reset();
      this.currentChoices = pickMutationChoices(
        this.creature.getMutationLevels(),
        3,
        this.lastSkippedChoices
      );
      this.blotSeed = (this.blotSeed * 1664525 + 1013904223) >>> 0;
      this.phase = 'MUTATION';
      this.emitHud();
      return;
    }
    this.hudDirty = true;
  }

  private handleEat(progressGain: number): void {
    this.grantProgress(progressGain, this.creature.x, this.creature.y, true, false);
  }

  private handleBossDefeat(): void {
    const bx = this.boss.segX[0];
    const by = this.boss.segY[0];
    this.creature.targetRingRadius = Math.min(
      this.creature.getMaxRingRadius(),
      this.creature.targetRingRadius + 24
    );
    this.runShards += BOSS_SHARD_REWARD;
    this.runShardBoss += BOSS_SHARD_REWARD;
    this.flushPendingShards();
    for (let i = 0; i < 4; i++) {
      this.emitFlightWorld('shard', bx + (i - 1.5) * 14, by + ((i & 1) - 0.5) * 10, i < 2);
    }
    for (let i = 0; i < 3; i++) {
      this.emitFlightWorld('xp', bx + (i - 1) * 12, by, true);
    }
    this.grantProgress(20, bx, by, false, true);
  }

  private registerLightKill(): void {
    this.lightKillCounter++;
    const req = Math.min(
      LIGHT_KILL_STREAK_MAX_REQ,
      LIGHT_KILL_STREAK_BASE + Math.floor(this.director.elapsed / 60) * LIGHT_KILL_STREAK_PER_MIN
    );
    if (this.lightKillCounter >= req) {
      this.lightKillCounter -= req;
      const maxR = this.creature.getMaxRingRadius();
      if (this.creature.targetRingRadius < maxR) {
        this.creature.targetRingRadius = Math.min(
          maxR,
          this.creature.targetRingRadius + LIGHT_KILL_STREAK_GAIN + this.creature.getStreakLightBonus()
        );
        this.creature.pulses.spawn(
          this.creature.x,
          this.creature.y,
          Math.max(12, this.creature.ringRadius - 10),
          Math.min(maxR + 4, this.creature.ringRadius + 8)
        );
      }
    }
  }

  private handleMutationKill(xp: number, x: number, y: number): void {
    this.director.registerKill(1);
    this.registerLightKill();
    this.creature.pulses.spawn(x, y, 4, 24);
    this.mutationFx.onEnemyKilled(this.creature.seekerLarvaeRank, x, y);
    this.grantProgress(xp, x, y, true, xp >= 6);
  }

  private handleBossProjHit(segIdx: number, px: number, py: number): void {
    if (this.creature.chainBoltRank > 0) {
      this.mutationFx.triggerChainFromEnemy(
        this.creature.chainBoltRank,
        -1,
        px,
        py,
        this.enemies,
        this.boss,
        this.creature,
        this.stains,
        this.handleMutationKill,
        this.handleBossDefeat
      );
      void segIdx;
    }
  }

  private handleProjHitMiniboss(px: number, py: number, dmg: number): void {
    this.miniboss.damage(dmg, this.stains, this.handleMinibossDefeat);
    if (this.creature.chainBoltRank > 0) {
      this.mutationFx.triggerChainFromEnemy(
        this.creature.chainBoltRank,
        -1,
        px,
        py,
        this.enemies,
        this.boss,
        this.creature,
        this.stains,
        this.handleMutationKill,
        this.handleBossDefeat
      );
    }
  }

  private handleMinibossHitPlayer(
    dirX: number,
    dirY: number,
    lightLoss: number,
    knockMul: number
  ): void {
    this.director.registerPlayerHit();
    this.creature.takeHit(
      dirX,
      dirY,
      this.enemies,
      this.projectiles,
      this.stains,
      this.handleEat,
      lightLoss,
      knockMul
    );
  }

  private handleMinibossDefeat(x: number, y: number): void {
    const c = this.creature;
    const maxR = c.getMaxRingRadius();
    c.targetRingRadius = Math.min(maxR, c.targetRingRadius + 26);
    c.shake = Math.max(c.shake, 1.15);
    c.waveInvertTimer = Math.max(c.waveInvertTimer, 0.38);
    c.pulses.spawn(x, y, 10, maxR * 0.9);
    gameAudio.playWaveClear();
    const reward = 20;
    this.runShards += reward;
    this.runShardBoss += reward;
    this.flushPendingShards();
    for (let k = 0; k < 5; k++) {
      this.emitFlightWorld('shard', x + (k - 2) * 9, y + ((k & 1) - 0.5) * 8, true);
    }
    if (this.director.waveBossActive) {
      this.director.completeWaveBoss();
    }
    this.grantProgress(18, x, y, true, true);
    this.hudDirty = true;
  }

  private handleEnemyHitPlayer(dirX: number, dirY: number): void {
    this.director.registerPlayerHit();
    this.creature.takeHit(
      dirX,
      dirY,
      this.enemies,
      this.projectiles,
      this.stains,
      this.handleEat
    );
  }

  private handleBossHitPlayer(dirX: number, dirY: number, kind: BossHitKind = 'body'): void {
    this.director.registerPlayerHit();
    const baseLoss = this.creature.getHitLightLoss();
    const isHead = kind === 'head';
    const isLaser = kind === 'laser';
    const minBossDmg = isHead
      ? LIGHT_RING_BOSS_HEAD_HIT
      : isLaser
        ? LIGHT_RING_BOSS_LASER_HIT
        : LIGHT_RING_BOSS_BODY_HIT;
    const mul = isHead ? 1.55 : isLaser ? 0.9 : 1.2;
    const cycleBonus = Math.max(0, this.boss.cycle - 1) * 3;
    const bossLoss = Math.max(minBossDmg, Math.round(baseLoss * mul)) + cycleBonus;
    this.creature.takeHit(
      dirX,
      dirY,
      this.enemies,
      this.projectiles,
      this.stains,
      this.handleEat,
      bossLoss,
      isHead ? 1.45 : isLaser ? 1.05 : 1.15
    );
  }

  private handleProjectileHitEnemy(
    enemyIdx: number,
    dirX: number,
    dirY: number,
    killed: boolean
  ): void {
    const ex = killed ? this.enemies.x[enemyIdx] : this.enemies.x[enemyIdx];
    const ey = killed ? this.enemies.y[enemyIdx] : this.enemies.y[enemyIdx];
    const baseAng = Math.atan2(dirY, dirX);
    const count = killed ? 10 : 4;
    for (let k = 0; k < count; k++) {
      const a = baseAng + (k / count - 0.5) * 1.9;
      const spd = killed ? 22 + (k & 3) * 10 : 14 + (k & 1) * 12;
      this.creature.particles.spawn(
        ex,
        ey,
        Math.cos(a) * spd,
        Math.sin(a) * spd,
        killed ? 0.34 : 0.2,
        killed && k < 3 ? 1.45 : 0.95
      );
    }

    if (killed) {
      this.director.registerKill(1);
      this.registerLightKill();
      this.creature.pulses.spawn(ex, ey, 4, 24);
      this.mutationFx.onEnemyKilled(this.creature.seekerLarvaeRank, ex, ey);
      const xp = getEnemyXpReward(this.enemies.kind[enemyIdx]);
      this.grantProgress(xp, ex, ey, true, xp >= 6);
    }

    if (this.creature.chainBoltRank > 0) {
      this.mutationFx.triggerChainFromEnemy(
        this.creature.chainBoltRank,
        enemyIdx,
        ex,
        ey,
        this.enemies,
        this.boss,
        this.creature,
        this.stains,
        this.handleMutationKill,
        this.handleBossDefeat
      );
    }
  }

  private processPendingCoreBlasts(): void {
    const enemies = this.enemies;
    const c = this.creature;

    // 1. Incubadores / Marañas Madre -> se abren y sueltan 3 Marañas radialmente
    const splitCount = enemies.pendingSplitCount;
    if (splitCount > 0) {
      for (let s = 0; s < splitCount; s++) {
        const sx = enemies.pendingSplitX[s];
        const sy = enemies.pendingSplitY[s];
        this.stains.spawn(sx, sy, 0, 0, 12.5, STAIN_PUDDLE);
        c.pulses.spawn(sx, sy, 5, 28);
        const baseAng = (s * 1.37) % (Math.PI * 2);
        for (let k = 0; k < 3; k++) {
          const ang = baseAng + (k / 3) * Math.PI * 2;
          const childIdx = enemies.spawnType(
            ENEMY_SCRIB_TANGLE,
            sx + Math.cos(ang) * 12,
            sy + Math.sin(ang) * 12,
            ang
          );
          if (childIdx !== -1) {
            enemies.vx[childIdx] = Math.cos(ang) * 74;
            enemies.vy[childIdx] = Math.sin(ang) * 74;
            enemies.hitCooldown[childIdx] = 0.35;
            enemies.spawnInvuln[childIdx] = 0.55;
          }
        }
      }
      enemies.pendingSplitCount = 0;
    }

    // 2. Portadores de Esquirlas -> gran premio de esquirlas + pulso de luz
    const carrierCount = enemies.pendingCarrierCount;
    if (carrierCount > 0) {
      for (let r = 0; r < carrierCount; r++) {
        const rx = enemies.pendingCarrierX[r];
        const ry = enemies.pendingCarrierY[r];
        this.runShards += CARRIER_SHARD_REWARD;
        this.runShardKills += CARRIER_SHARD_REWARD;
        c.targetRingRadius = Math.min(c.getMaxRingRadius(), c.targetRingRadius + CARRIER_LIGHT_GAIN);
        c.pulses.spawn(rx, ry, 6, 42);
        c.pulses.spawn(c.x, c.y, Math.max(12, c.ringRadius - 10), Math.min(c.getMaxRingRadius() + 4, c.ringRadius + 14));
        for (let k = 0; k < 4; k++) {
          this.emitFlightWorld('shard', rx + (k - 1.5) * 9, ry + ((k & 1) - 0.5) * 8, false);
        }
        this.flushPendingShards();
        this.hudDirty = true;
      }
      enemies.pendingCarrierCount = 0;
    }

    const count = enemies.pendingBlastCount;
    if (count === 0) return;

    const blastR = 64;
    const blastRSq = blastR * blastR;

    for (let b = 0; b < count; b++) {
      const bx = enemies.pendingBlastX[b];
      const by = enemies.pendingBlastY[b];
      gameAudio.playCoreExplosion();

      // Rastro dramático de explosión en el suelo hueso
      this.stains.spawn(bx, by, 0, 0, 19.5, STAIN_BLAST);
      c.pulses.spawn(bx, by, 6, 58);
      c.shake = Math.max(c.shake, 0.72);

      // Salpicadura radial de partículas de tinta
      for (let k = 0; k < 18; k++) {
        const a = (k / 18) * Math.PI * 2 + ((b + k) & 1) * 0.16;
        const spd = 28 + (k % 4) * 16;
        c.particles.spawn(
          bx,
          by,
          Math.cos(a) * spd,
          Math.sin(a) * spd,
          0.32 + (k % 3) * 0.08,
          k < 6 ? 1.55 : 1.05
        );
      }

      // Empujón fuerte al jugador si está dentro del radio del pulso
      const pdx = c.x - bx;
      const pdy = c.y - by;
      const pd2 = pdx * pdx + pdy * pdy;
      if (pd2 < blastRSq) {
        const pd = Math.sqrt(Math.max(pd2, 0.01));
        const falloff = 1 - pd / blastR;
        const push = 165 + falloff * 145;
        c.vx += (pdx / pd) * push;
        c.vy += (pdy / pd) * push;
      }

      // Empuja también a los garabatos cercanos para abrir el espacio
      for (let e = 0; e < enemies.capacity; e++) {
        if (enemies.active[e] === 0 || enemies.state[e] === 1) continue;
        const edx = enemies.x[e] - bx;
        const edy = enemies.y[e] - by;
        const ed2 = edx * edx + edy * edy;
        if (ed2 < blastRSq && ed2 > 0.01) {
          const ed = Math.sqrt(ed2);
          const falloff = 1 - ed / blastR;
          const push = 120 + falloff * 130;
          enemies.vx[e] += (edx / ed) * push;
          enemies.vy[e] += (edy / ed) * push;
          enemies.hitCooldown[e] = Math.max(enemies.hitCooldown[e], 0.35);
        }
      }
    }

    enemies.pendingBlastCount = 0;
  }

  private flushHudIfDirty(): void {
    if (!this.hudDirty) return;
    this.emitHud();
  }

  private emitHud(): void {
    this.hudDirty = false;
    const colossusVisible =
      this.boss.state !== BOSS_DEFEATED &&
      (this.boss.proximity > 0.05 || this.boss.hp < this.boss.maxHp);
    const mbVisible = !colossusVisible && this.miniboss.isAlive();
    const bossVisible = colossusVisible || mbVisible;
    const bossHp = mbVisible
      ? Math.max(0, Math.round(this.miniboss.hp))
      : Math.max(0, Math.round(this.boss.hp));
    const bossMaxHp = mbVisible
      ? Math.max(1, Math.round(this.miniboss.maxHp))
      : Math.max(1, Math.round(this.boss.maxHp));
    const bossHurt = mbVisible ? this.miniboss.hurtFlash > 0.02 : this.boss.hurtFlash > 0.02;
    this.lastBossHudVisible = bossVisible;
    this.lastBossHudHp = bossHp;
    this.lastBossHudHurt = bossHurt;
    this.onHudChange({
      phase: this.phase,
      userPaused: this.userPaused,
      eaten: this.eaten,
      totalEaten: this.totalEaten,
      nextThreshold: this.nextThreshold,
      mutationRank: this.creature.mutationRank,
      grabRangeBonus: MUTATION_RANGE_BONUS,
      choices: this.currentChoices,
      mutationLevels: this.creature.getMutationLevels(),
      activeSlots: this.activeSlots.slice(),
      passiveSlots: this.passiveSlots.slice(),
      blotSeed: this.blotSeed,
      bossVisible,
      bossHp,
      bossMaxHp,
      bossHurt,
      elapsedSec: Math.floor(this.director.elapsed),
      runShards: this.runShards,
      runShardKills: this.runShardKills,
      runShardTime: this.runShardTime,
      runShardBoss: this.runShardBoss,
      totalShards: this.totalShards + (this.runShards - this.committedRunShards),
      waveActive: this.director.waveEventActive && !this.director.waveBossActive,
      waveProgress: this.director.waveEventProgress,
    });
  }

  private spawnWaveOpeningFormation(waveIdx: number): void {
    const cx = this.creature.x;
    const cy = this.creature.y;
    const maxR = this.creature.getMaxRingRadius();
    const baseDist = Math.max(maxR + 22, 126);
    const offset = (waveIdx * 0.73 + 0.4) % (Math.PI * 2);

    const packCount = waveIdx === 0 ? 26 : 22;
    for (let k = 0; k < packCount; k++) {
      const a = offset + (k / packCount) * Math.PI * 2;
      this.enemies.spawnType(
        ENEMY_SCRIB_PACK,
        cx + Math.cos(a) * baseDist,
        cy + Math.sin(a) * baseDist,
        a + Math.PI
      );
    }

    if (waveIdx === 0) {
      // 2:30: solo Marañas + Sombra de Manada (cerco denso desde el borde)
      for (let k = 0; k < 18; k++) {
        const a = offset + 0.16 + (k / 18) * Math.PI * 2;
        const td = baseDist + 14;
        this.enemies.spawnType(
          ENEMY_SCRIB_TANGLE,
          cx + Math.cos(a) * td,
          cy + Math.sin(a) * td,
          a + Math.PI
        );
      }
      return;
    }

    const motherCount = waveIdx === 1 ? 3 : 4;
    for (let k = 0; k < motherCount; k++) {
      const a = offset + 0.35 + (k / motherCount) * Math.PI * 2;
      const md = baseDist + 22;
      this.enemies.spawnType(
        ENEMY_SCRIB_MOTHER,
        cx + Math.cos(a) * md,
        cy + Math.sin(a) * md,
        a + Math.PI
      );
    }

    const chargerCount = waveIdx === 1 ? 4 : 5;
    for (let k = 0; k < chargerCount; k++) {
      const a = offset + 0.18 + (k / chargerCount) * Math.PI * 2;
      const cd = baseDist + 14;
      this.enemies.spawnType(
        ENEMY_SCRIB_CHARGER,
        cx + Math.cos(a) * cd,
        cy + Math.sin(a) * cd,
        a + Math.PI
      );
    }

    if (waveIdx >= 2) {
      // 7:30: debut de Espiral (tanque)
      for (let k = 0; k < 3; k++) {
        const a = offset + 0.55 + (k / 3) * Math.PI * 2;
        const ed = baseDist + 26;
        this.enemies.spawnType(
          ENEMY_SCRIB_SPIRAL,
          cx + Math.cos(a) * ed,
          cy + Math.sin(a) * ed,
          a + Math.PI
        );
      }
    }
  }

  private handleWaveTriggers(): void {
    const dir = this.director;
    if (dir.waveRitualJustCompleted) {
      const waveIdx = Math.max(0, dir.waveRitualIndex);
      const c = this.creature;
      const maxR = c.getMaxRingRadius();

      // El aro se traga todos los ojos con estelas hacia dentro y se abre irregularmente al máximo
      const swallowed = this.voidEyes.swallowAllInto(this.swallowEyeX, this.swallowEyeY);
      for (let i = 0; i < swallowed; i++) {
        const ex = this.swallowEyeX[i];
        const ey = this.swallowEyeY[i];
        const dx = c.x - ex;
        const dy = c.y - ey;
        const d = Math.hypot(dx, dy) || 1;
        const nx = dx / d;
        const ny = dy / d;
        c.particles.spawn(ex, ey, nx * 92, ny * 92, 0.36, 1.5);
        if ((i & 1) === 0) {
          c.particles.spawn(ex, ey, nx * 54 + ny * 18, ny * 54 - nx * 18, 0.28, 1.0);
        }
      }

      c.targetRingRadius = maxR;
      c.ringVel = Math.max(c.ringVel, (maxR - c.ringRadius) * 5.2 + 95);
      c.ringExpandBurst = 1.0;
      c.ringExpandSeed = (waveIdx + 1) * 2.17;
      this.enemies.pushAwayFrom(c.x, c.y, maxR + 6, 68);
      c.pulses.spawn(c.x, c.y, 10, maxR + 18);
      c.pulses.spawn(c.x, c.y, 20, maxR * 0.72);
      c.shake = Math.max(c.shake, 0.88);
      gameAudio.playEyeSwallowWave();

      this.spawnWaveOpeningFormation(waveIdx);
      dir.consumeWaveTriggers();
      this.waveHudCooldown = 0;
      this.lastWaveKillsHud = 0;
      this.emitHud();
    } else if (dir.waveBossJustSpawned) {
      const wi = Math.max(0, dir.waveEventIndex);
      const c = this.creature;
      const mbHp = wi === 0 ? 22000 : wi === 1 ? 42000 : 68000;
      const side = (wi & 1) === 0 ? 1 : -1;
      const spawnAng = c.heading + side * 1.15;
      const spawnDist = c.ringRadius + 46;
      // Aparición discreta desde el borde exterior de la luz al completar la cuota
      this.miniboss.spawnNearPlayer(c.x, c.y, spawnAng, spawnDist, mbHp);
      dir.consumeWaveTriggers();
      this.waveHudCooldown = 0;
      this.emitHud();
    } else if (dir.waveEventJustEnded) {
      const endIdx = Math.max(0, dir.waveEventEndIndex);
      const c = this.creature;
      const maxR = c.getMaxRingRadius();
      // Temblor fuerte + parpadeo largo en negativo + muerte animada de todos los enemigos restantes
      c.shake = Math.max(c.shake, 1.35);
      c.waveInvertTimer = 0.72;
      this.enemies.wipeAllSilent(this.stains);
      c.pulses.spawn(c.x, c.y, 10, maxR + 24);
      c.pulses.spawn(c.x, c.y, 22, maxR * 0.8);
      gameAudio.playWaveClear();

      const bonus = 10 + endIdx * 5;
      this.runShards += bonus;
      this.runShardTime += bonus;
      this.flushPendingShards();
      for (let k = 0; k < 4; k++) {
        this.emitFlightWorld('shard', c.x + (k - 1.5) * 10, c.y + ((k & 1) - 0.5) * 8, false);
      }

      dir.consumeWaveTriggers();
      this.waveHudCooldown = 0;
      this.lastWaveKillsHud = -1;
      this.emitHud();
    }
  }

  private handleResize(): void {
    this.renderer.resize(this.container.clientWidth, this.container.clientHeight);
  }

  private handleVisibilityChange(): void {
    if (document.hidden) {
      this.hiddenPaused = true;
      gameMusic.setPaused(true);
    } else {
      this.hiddenPaused = false;
      this.lastTime = performance.now();
      gameMusic.setPaused(this.userPaused);
    }
  }

  private loop(now: number): void {
    if (this.destroyed) return;
    this.rafId = requestAnimationFrame(this.loop);

    if (this.hiddenPaused || this.userPaused) return;

    let dt = (now - this.lastTime) * 0.001;
    const rawFrameMs = now - this.lastTime;
    this.lastTime = now;
    if (dt < 0) dt = 0;
    if (dt > MAX_DT) dt = MAX_DT;

    const tUpdate0 = performance.now();
    if (this.phase === 'PLAYING') {
      this.creature.update(
        dt,
        this.input,
        this.prey,
        this.enemies,
        this.projectiles,
        this.stains,
        this.handleEat,
        this.boss,
        this.miniboss
      );
      this.projectiles.update(
        dt,
        this.enemies,
        this.stains,
        this.handleProjectileHitEnemy,
        this.creature.x,
        this.creature.y,
        this.creature.ringRadius,
        this.miniboss,
        this.handleProjHitMiniboss
      );
      this.prey.update(
        dt,
        this.creature.x,
        this.creature.y,
        this.creature.ringRadius
      );
      this.director.update(dt, this.creature, this.boss, this.enemies.activeCount);
      if (this.director.campPressure > 0.25 && !this.creature.debugInvulnerable) {
        const pDrain = this.director.campErupting
          ? 1.55 * this.director.campPressure
          : 0.45 * this.director.campPressure;
        this.creature.targetRingRadius = Math.max(
          LIGHT_RING_MIN,
          this.creature.targetRingRadius - pDrain * dt
        );
      }
      this.enemies.hpScale = this.director.hpScale;
      this.enemies.copyHpScales(this.director.hpScalesByType);
      this.enemies.copySpawnWeights(this.director.spawnWeights);
      if (this.director.pendingEventKind !== 0) {
        this.enemies.spawnPatternEvent(
          this.director.pendingEventKind,
          this.director.pendingEventCount,
          this.director.pendingEventMask,
          this.creature.x,
          this.creature.y,
          this.creature.ringRadius,
          this.mutationFx
        );
        this.director.consumePendingEvent();
      }
      const bossQuiet = this.boss.deathSeqActive === 1 || this.boss.transcendPauseTimer > 0;
      let effMinEnemies = bossQuiet ? 0 : this.director.minEnemies;
      let effMaxEnemies = bossQuiet ? 0 : this.director.maxEnemies;
      let effSpawnInterval = this.director.spawnInterval;
      let effBurstSize = bossQuiet ? 0 : this.director.burstSize;
      if (!bossQuiet && this.debugEnemyTarget !== null) {
        effMinEnemies = this.debugEnemyTarget;
        effMaxEnemies = this.debugEnemyTarget;
        const deficit = this.debugEnemyTarget - this.enemies.activeCount;
        if (deficit > 0) {
          // Aparición orgánica en ráfagas suaves (sin volcar todos en el mismo frame)
          effSpawnInterval = 0.24;
          effBurstSize = Math.min(5, Math.max(1, Math.ceil(deficit / 18)));
        } else {
          effSpawnInterval = 0.5;
          effBurstSize = 0;
        }
      }
      this.enemies.update(
        dt,
        this.creature.x,
        this.creature.y,
        this.creature.ringRadius,
        this.director.allowedMask,
        effMinEnemies,
        effMaxEnemies,
        effSpawnInterval,
        effBurstSize,
        this.director.spawnPattern,
        this.director.tideSpeedMul,
        this.handleEnemyHitPlayer,
        this.creature.heading,
        this.creature.getEdibleRatio(),
        this.mutationFx
      );
      this.boss.update(
        dt,
        this.director.ambientEyeTarget,
        this.creature,
        this.enemies,
        this.prey,
        this.projectiles,
        this.stains,
        this.voidEyes,
        this.handleBossHitPlayer,
        this.handleBossDefeat,
        this.handleBossProjHit
      );
      this.miniboss.update(
        dt,
        this.creature,
        this.enemies,
        this.stains,
        this.handleMinibossHitPlayer
      );
      this.mutationFx.update(
        dt,
        this.creature,
        this.enemies,
        this.boss,
        this.stains,
        this.handleMutationKill,
        this.handleBossDefeat,
        this.projectiles,
        this.miniboss,
        this.handleMinibossDefeat
      );
      if (this.bossHudCooldown > 0) this.bossHudCooldown -= dt;
      const colVis =
        this.boss.state !== BOSS_DEFEATED &&
        (this.boss.proximity > 0.05 || this.boss.hp < this.boss.maxHp);
      const mbVis = !colVis && this.miniboss.isAlive();
      const bVis = colVis || mbVis;
      const bHp = mbVis ? Math.max(0, Math.round(this.miniboss.hp)) : Math.max(0, Math.round(this.boss.hp));
      const bHurt = mbVis ? this.miniboss.hurtFlash > 0.02 : this.boss.hurtFlash > 0.02;
      if (
        bVis !== this.lastBossHudVisible ||
        (bHp !== this.lastBossHudHp && (this.bossHudCooldown <= 0 || bHp === 0)) ||
        (bHurt !== this.lastBossHudHurt && (bHurt || this.bossHudCooldown <= 0))
      ) {
        this.bossHudCooldown = 0.08;
        this.hudDirty = true;
      }
      // Temblor progresivo mientras los ojos canalizan durante los 20s previos
      if (this.director.waveRitualActive && !bossQuiet) {
        const rp = this.director.waveRitualProgress;
        const rumble =
          rp * 0.14 +
          rp * rp * 0.64 +
          (rp > 0.6 ? Math.abs(Math.sin(this.creature.time * 52)) * (rp - 0.6) * 0.7 : 0);
        this.creature.shake = Math.max(this.creature.shake, Math.min(1.05, rumble));
      }
      // Disparar el trago antes de update() para capturar 100% de los ojos en su posición exacta
      if (this.director.waveRitualJustCompleted) {
        this.handleWaveTriggers();
      }
      this.voidEyes.ritualActive = this.director.waveRitualActive && !bossQuiet;
      this.voidEyes.ritualProgress = this.director.waveRitualProgress;
      this.voidEyes.ritualIntensity = Math.max(0, Math.min(1, this.director.waveRitualIndex * 0.5));
      if (this.director.eyeSwarmProgress > 0 && !bossQuiet) {
        this.voidEyes.swarmProgress = Math.max(
          this.voidEyes.swarmProgress,
          this.director.eyeSwarmProgress
        );
        if (this.director.eyeSwarmTarget > this.voidEyes.targetCount) {
          this.voidEyes.targetCount = Math.min(
            VOID_EYE_POOL_SIZE - 8,
            this.director.eyeSwarmTarget
          );
        }
      }
      const eyePx = Math.max(
        1,
        Math.min(3, Math.round(0.75 / Math.max(0.24, this.creature.cameraZoom)))
      );
      this.voidEyes.update(
        dt,
        this.creature.x,
        this.creature.y,
        this.creature.camX,
        this.creature.camY,
        this.creature.ringRadius,
        this.renderer.halfW,
        this.renderer.halfH,
        eyePx
      );
      if (this.director.waveBossJustSpawned || this.director.waveEventJustEnded) {
        this.handleWaveTriggers();
      }
      const targetAtmo = this.director.waveEventActive
        ? Math.min(1, 0.55 + Math.max(0, this.director.waveEventIndex) * 0.225)
        : 0;
      this.waveAtmosphere += (targetAtmo - this.waveAtmosphere) * Math.min(1, dt * 1.9);
      if (this.director.waveEventActive) {
        this.waveHudCooldown -= dt;
        if (this.director.waveKills !== this.lastWaveKillsHud && this.waveHudCooldown <= 0) {
          this.lastWaveKillsHud = this.director.waveKills;
          this.waveHudCooldown = 0.06;
          this.hudDirty = true;
        }
      }
      this.processPendingCoreBlasts();

      if (!this.creature.debugInvulnerable && this.creature.targetRingRadius <= LIGHT_RING_MIN + 0.5) {
        this.input.reset();
        this.flushPendingShards();
        this.phase = 'GAME_OVER';
        this.emitHud();
      } else {
        const sec = Math.floor(this.director.elapsed);
        if (sec !== this.lastElapsedHudSec) {
          this.lastElapsedHudSec = sec;
          const milestone = Math.floor(sec / TIME_MILESTONE_INTERVAL_SEC);
          if (milestone > this.lastTimeMilestone) {
            this.lastTimeMilestone = milestone;
            const bonus = getTimeMilestoneBonus(milestone);
            this.runShards += bonus;
            this.runShardTime += bonus;
            this.flushPendingShards();
            this.emitFlightWorld('shard', this.creature.x - 8, this.creature.y, false);
            this.emitFlightWorld('shard', this.creature.x + 8, this.creature.y, false);
          }
          this.hudDirty = true;
        }
      }
      this.flushHudIfDirty();
    }
    const bossAlive = this.boss.state !== BOSS_DEFEATED;
    const bossMusicMode = !bossAlive
      ? 'none'
      : this.boss.proximity > 0.42 || this.boss.hp < this.boss.maxHp
        ? 'combat'
        : this.boss.proximity > 0.08
          ? 'omen'
          : 'none';
    gameMusic.update(
      dt,
      this.phase,
      bossMusicMode,
      this.creature.ringRadius,
      this.boss.deathSeqActive === 1 || this.boss.transcendPauseTimer > 0
    );
    const updateMs = performance.now() - tUpdate0;

    const tRender0 = performance.now();
    this.renderer.render(
      this.creature,
      this.prey,
      this.enemies,
      this.projectiles,
      this.stains,
      this.voidEyes,
      this.boss,
      this.input,
      this.mutationFx,
      this.waveAtmosphere,
      this.miniboss
    );
    const renderMs = performance.now() - tRender0;

    const prof = this.profiler;
    prof.lastLightMs = this.renderer.lastLightMs;
    prof.lastMaskMs = this.renderer.lastMaskMs;
    prof.lastStainsMs = this.renderer.lastStainsMs;
    prof.lastFloorFxMs = this.renderer.lastFloorFxMs;
    prof.lastEntitiesMs = this.renderer.lastEntitiesMs;
    prof.lastVoidEyesMs = this.renderer.lastVoidEyesMs;
    prof.lastPreyMs = this.renderer.lastPreyMs;
    prof.lastBossMs = this.renderer.lastBossMs;
    prof.lastMinibossMs = this.renderer.lastMinibossMs;
    prof.lastHordeMs = this.renderer.lastHordeMs;
    prof.lastMutFxMs = this.renderer.lastMutFxMs;
    prof.lastCreatureMs = this.renderer.lastCreatureMs;
    prof.lastUploadMs = this.renderer.lastUploadMs;
    prof.lastPostJsMs = this.renderer.lastPostJsMs;
    prof.lastGlMs = this.renderer.lastGlMs;
    prof.lastDrawCalls = this.renderer.lastDrawCalls;
    prof.lastTriangles = this.renderer.lastTriangles;
    prof.lastTriMut = this.renderer.lastTriMut;
    prof.lastTriFx = this.renderer.lastTriFx;
    prof.lastTriRim = this.renderer.lastTriRim;
    prof.lastTriMask = this.renderer.lastTriMask;
    prof.lastTriPrey = this.renderer.lastTriPrey;
    prof.lastTriEyes = this.renderer.lastTriEyes;
    prof.lastTriBoss = this.renderer.lastTriBoss;
    prof.gpuBufW = this.renderer.gpuBufW;
    prof.gpuBufH = this.renderer.gpuBufH;
    prof.bufW = this.renderer.bufW;
    prof.bufH = this.renderer.bufH;
    prof.scale = this.renderer.scale;
    prof.viewportW = this.renderer.viewportW;
    prof.viewportH = this.renderer.viewportH;
    prof.glRendererName = this.renderer.glRendererName;
    prof.enemiesActive = this.enemies.activeCount;
    prof.enemiesDrawn = this.renderer.enemiesDrawn;
    prof.enemiesCulled = this.renderer.enemiesCulled;
    prof.stainsDrawn = this.renderer.stainsDrawn;
    prof.stainsCulled = this.renderer.stainsCulled;
    prof.tempRingsActive = this.renderer.tempRingsActive;
    prof.bossVisibleOnScreen = this.renderer.bossVisibleOnScreen;
    prof.minibossVisible = this.renderer.minibossVisible;
    let projAct = 0;
    const pArr = this.projectiles.active;
    for (let i = 0; i < pArr.length; i++) projAct += pArr[i];
    prof.projActive = projAct;
    prof.projDrawn = this.renderer.projDrawn;
    prof.voidEyesActive = this.voidEyes.activeCount;
    let partAct = 0;
    const ptArr = this.creature.particles.active;
    for (let i = 0; i < ptArr.length; i++) partAct += ptArr[i];
    prof.particlesActive = partAct;
    prof.directorPhaseIdx = this.director.phase;
    prof.directorCycle = this.director.cycle;
    prof.directorElapsed = this.director.elapsed;
    prof.directorMinEnemies = this.director.minEnemies;
    prof.directorMaxEnemies = this.director.maxEnemies;
    prof.enemiesRecycled = this.enemies.recycledCount;
    prof.bossStateIdx = this.boss.state;
    prof.bossHp = this.boss.hp;
    prof.bossMaxHp = this.boss.maxHp;
    if (rawFrameMs > 0 && rawFrameMs < 500) {
      prof.recordFrame(rawFrameMs, updateMs, renderMs, this.phase === 'PLAYING' && this.sweepStepIdx === -1);
      if (this.sweepStepIdx !== -1 && this.phase === 'PLAYING') {
        this.advanceProfilerSweep(rawFrameMs, updateMs, renderMs);
      }
    }
  }

  destroy(): void {
    this.cancelProfilerSweep();
    this.flushPendingShards();
    this.destroyed = true;
    this.onFlightEmit = null;
    if (this.rafId !== 0) {
      cancelAnimationFrame(this.rafId);
      this.rafId = 0;
    }
    window.removeEventListener('resize', this.handleResize);
    document.removeEventListener('visibilitychange', this.handleVisibilityChange);
    this.input.destroy();
    this.renderer.destroy();
    gameMusic.setPaused(true);
  }
}
