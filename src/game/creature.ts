// Criatura procedural de masa negra pixelada:
// - Núcleo metaball con respiración, squash-and-stretch y bulto peristáltico al tragar
// - Abdomen elástico + 6 lóbulos orbitantes + 4 gotas satélite (munición viva disparable)
// - 8 patas con cinemática inversa (IK) de 2 huesos y ciclo alternado
// - 3 zarcillos traseros Verlet
// - Lenguas/zarcillos prensiles: inmediatos para presas y con cooldown (~2.6s) para enemigos débiles
// - Deja rastros y charcos procedurales de tinta seca al arrastrar y devorar

import { gameAudio } from './audio';
import type { ScarWormBoss } from './boss';
import type { CrawlMiniboss } from './miniboss';
import {
  ENEMY_EDIBLE_RATIO,
  BASE_GRAB_RANGE,
  BASE_GRAB_SPEED,
  CAMERA_FOLLOW_SPEED,
  CAMERA_LOOK_AHEAD,
  CREATURE_ACCEL,
  CREATURE_DRAG,
  CREATURE_MAX_SPEED,
  EAT_POOL_SIZE,
  ENEMY_GRAB_EXTRA_RANGE,
  ENEMY_TONGUE_COOLDOWN,
  FOOTPRINT_POOL_SIZE,
  LEG_COUNT,
  LIGHT_RING_DEVOUR_GAIN,
  LIGHT_RING_ENEMY_HIT,
  LIGHT_RING_FOOD_GAIN,
  LIGHT_RING_MIN,
  LIGHT_RING_RADIUS,
  LIGHT_RING_SHRINK_RATE,
  LIGHT_RING_START,
  LOBE_COUNT,
  MUTATION_RANGE_BONUS,
  PARTICLE_POOL_SIZE,
  PULSE_POOL_SIZE,
  SAT_FIRE_COOLDOWN,
  SAT_FIRE_RANGE,
  SAT_PROJ_BOUNCES,
  SAT_PROJ_SPEED,
  SAT_REGROW_TIME,
  SAT_WINDUP_TIME,
  BASE_SATELLITE_COUNT,
  BASE_TENDRIL_COUNT,
  CAMERA_DAMAGE_ZOOM_IN,
  CAMERA_ZOOM_MAX,
  CAMERA_ZOOM_MIN,
  CAMERA_ZOOM_SPEED,
  CAMERA_ZOOM_START,
  MAX_ZOOM_TIER,
  RING_BONUS_PER_ZOOM_TIER,
  RING_MAX_SCREEN_PCT_END,
  RING_MAX_SCREEN_PCT_START,
  SATELLITE_COUNT,
  TENDRIL_COUNT,
  TENDRIL_NODES,
  ZOOM_OUT_PER_TIER,
} from './constants';
import {
  ENEMY_SCRIB_CORE,
  ENEMY_SCRIB_MOTHER,
  EnemyPool,
  getEnemyXpReward,
  PreyPool,
  ProjectilePool,
  PulsePool,
  STAIN_DRAG,
  STAIN_PUDDLE,
  STAIN_SMUDGE,
  StainPool,
} from './entities';
import type { MutationId, MutationLevels } from './mutations';
import { FootprintPool, ParticlePool } from './pool';
import { TouchInput } from './touchInput';

const TONGUE_VOLLEY_TABLE = [1, 2, 4, 7, 10, 14] as const;
const SPASM_BOLT_TABLE = [0, 8, 12, 16, 22, 30] as const;
const SPASM_BLAST_DMG_TABLE = [0, 120, 165, 215, 275, 350] as const;
const SPASM_BOLT_DMG_TABLE = [0, 85, 105, 130, 160, 200] as const;
const NEEDLE_LEG_DMG_TABLE = [0, 75, 100, 130, 165, 210] as const;

export class Creature {
  // Posición y movimiento del núcleo en espacio de mundo
  x = 0;
  y = 0;
  vx = 0;
  vy = 0;
  speed = 0;
  heading = 0;
  prevVx = 0;
  prevVy = 0;

  // Cámara centrada en el aro de luz (con look-ahead y zoom dinámico por nivel/daño)
  camX = 0;
  camY = 0;
  cameraZoom = CAMERA_ZOOM_START;
  debugZoomOverride: number | null = null;
  private hitZoomPulse = 0;

  // Aro de luz dinámico con resorte elástico
  ringRadius = LIGHT_RING_START;
  targetRingRadius = LIGHT_RING_START;
  ringVel = 0;
  ringExpandBurst = 0; // 1 -> 0 al tragar los ojos del vacío (crecimiento irregular)
  ringExpandSeed = 0;
  waveInvertTimer = 0; // parpadeo largo en negativo al completar una oleada
  waveInvertAmount = 0;
  shake = 0;

  // Abdomen trasero (masa elástica que sigue al cuerpo)
  abdX = -6;
  abdY = 0;
  abdVx = 0;
  abdVy = 0;

  // Temporizadores de vida orgánica
  time = 0;
  breathPhase = 0;
  idleTimer = 0;
  idleSway = 0;
  squash = 0;
  prevMoveDirX = 1;
  prevMoveDirY = 0;

  // Mutaciones (18 en Zona 1: 12 activas + 6 pasivas, tope nivel 5 cada una)
  transcended = false;
  mutationRank = 0;
  abyssalTonguesRank = 0;
  spindleLegsRank = 0;
  frenzySpasmRank = 0;
  chainBoltRank = 0;
  neuralStrikeRank = 0;
  shadowPulseRank = 0;
  sawOrbitRank = 0;
  ribEruptionRank = 0;
  abyssMawRank = 0;
  inkVortexRank = 0;
  sentinelEyeRank = 0;
  twinEchoRank = 0;
  seekerLarvaeRank = 0;
  bloodPactRank = 0;
  boneReachRank = 0;
  voidTempoRank = 0;
  stormEdgeRank = 0;
  baguaWheelRank = 0;

  // Cooldown de la lengua depredadora y cola de ráfagas intercaladas
  enemyTongueCooldown = 0;
  private tongueQueue = 0;
  private tongueBurstTimer = 0;
  private satFireTimer = 0;
  // Anticipación orgánica antes de lanzar una gota satélite
  windupSat = -1;
  windupProg = 0;
  private windupEnemy = -1;
  private windupIsBoss = false;
  private windupBossSeg = -1;

  // Animación de comer: mandíbula adelantada + bulto peristáltico + golpe
  jawReachX = 0;
  jawReachY = 0;
  jawBulge = 0;
  swallowProg = 1;
  swallowIntensity = 0;
  coreBulge = 0;
  abdBulge = 0;
  hitFlash = 0;
  invulnTimer = 0;
  debugInvulnerable = false;

  // Ojo principal y micro-ojos
  eyeLookX = 0;
  eyeLookY = 0;
  eyeDilate = 0;
  blinkTimer = 2.6;
  blinkAmount = 0;
  private blinkingState = 0;
  microEyeOpen = 0;

  // Piscina fija de lenguas/zarcillos de caza (grabKind: 0 = presa, 1 = enemigo débil)
  readonly grabActive = new Uint8Array(EAT_POOL_SIZE);
  readonly grabKind = new Uint8Array(EAT_POOL_SIZE);
  readonly grabTargetIdx = new Int16Array(EAT_POOL_SIZE);
  readonly grabPhase = new Uint8Array(EAT_POOL_SIZE); // 0 = lanzando, 1 = jalando
  readonly grabProg = new Float32Array(EAT_POOL_SIZE);
  readonly grabTipX = new Float32Array(EAT_POOL_SIZE);
  readonly grabTipY = new Float32Array(EAT_POOL_SIZE);
  readonly grabCurveSign = new Int8Array(EAT_POOL_SIZE);
  readonly grabDragTimer = new Float32Array(EAT_POOL_SIZE);
  activeGrabCount = 0;
  private focusTargetX = 0;
  private focusTargetY = 0;
  private hasFocusTarget = false;

  // Lóbulos orbitantes que fusionan la silueta metaball
  readonly lobeAngle = new Float32Array(LOBE_COUNT);
  readonly lobeSpeed = new Float32Array(LOBE_COUNT);
  readonly lobeDist = new Float32Array(LOBE_COUNT);
  readonly lobeRadius = new Float32Array(LOBE_COUNT);
  readonly lobePhase = new Float32Array(LOBE_COUNT);
  readonly lobeWorldX = new Float32Array(LOBE_COUNT);
  readonly lobeWorldY = new Float32Array(LOBE_COUNT);
  readonly lobeCurrR = new Float32Array(LOBE_COUNT);

  // Gotas satélite (munición viva: se desprenden al disparar y vuelven a brotar)
  readonly satX = new Float32Array(SATELLITE_COUNT);
  readonly satY = new Float32Array(SATELLITE_COUNT);
  readonly satVx = new Float32Array(SATELLITE_COUNT);
  readonly satVy = new Float32Array(SATELLITE_COUNT);
  readonly satR = new Float32Array(SATELLITE_COUNT);
  readonly satAngle = new Float32Array(SATELLITE_COUNT);
  readonly satRegrow = new Float32Array(SATELLITE_COUNT); // 0 = recién disparada, 1 = lista

  // 8 patas procedurales IK (4 izquierda, 4 derecha)
  readonly legSide = new Int8Array(LEG_COUNT);
  readonly legBaseAngle = new Float32Array(LEG_COUNT);
  readonly legRestDist = new Float32Array(LEG_COUNT);
  readonly legUpperLen = new Float32Array(LEG_COUNT);
  readonly legLowerLen = new Float32Array(LEG_COUNT);
  readonly legRootOffset = new Float32Array(LEG_COUNT);
  readonly legAnchorX = new Float32Array(LEG_COUNT);
  readonly legAnchorY = new Float32Array(LEG_COUNT);
  readonly legKneeX = new Float32Array(LEG_COUNT);
  readonly legKneeY = new Float32Array(LEG_COUNT);
  readonly legFootX = new Float32Array(LEG_COUNT);
  readonly legFootY = new Float32Array(LEG_COUNT);
  readonly legStepStartX = new Float32Array(LEG_COUNT);
  readonly legStepStartY = new Float32Array(LEG_COUNT);
  readonly legStepTargetX = new Float32Array(LEG_COUNT);
  readonly legStepTargetY = new Float32Array(LEG_COUNT);
  readonly legStepProg = new Float32Array(LEG_COUNT);
  readonly legStepping = new Uint8Array(LEG_COUNT);
  readonly legStepDur = new Float32Array(LEG_COUNT);
  readonly legNeighborA = new Int8Array(LEG_COUNT);
  readonly legNeighborB = new Int8Array(LEG_COUNT);
  readonly legLift = new Float32Array(LEG_COUNT);

  // 3 zarcillos Verlet traseros
  readonly tendrilX = new Float32Array(TENDRIL_COUNT * TENDRIL_NODES);
  readonly tendrilY = new Float32Array(TENDRIL_COUNT * TENDRIL_NODES);
  readonly tendrilPrevX = new Float32Array(TENDRIL_COUNT * TENDRIL_NODES);
  readonly tendrilPrevY = new Float32Array(TENDRIL_COUNT * TENDRIL_NODES);
  readonly tendrilSegLen = new Float32Array(TENDRIL_COUNT);
  readonly tendrilAngleOffset = new Float32Array(TENDRIL_COUNT);

  // Piscinas reciclables
  readonly footprints = new FootprintPool(FOOTPRINT_POOL_SIZE);
  readonly particles = new ParticlePool(PARTICLE_POOL_SIZE);
  readonly pulses = new PulsePool(PULSE_POOL_SIZE);

  private rngState = 0x9e3779b9;
  private emitTimer = 0;

  constructor() {
    this.initLobes();
    this.initSatellites();
    this.initLegs();
    this.initTendrils();
    this.grabTargetIdx.fill(-1);
  }

  // Capas multiplicativas globales unificadas (escala base 100, cero GC)
  getPowerMul(): number {
    const rankMul = 1 + Math.min(0.4, this.mutationRank * 0.02);
    const bloodMul = 1 + this.bloodPactRank * 0.18;
    const transcendMul = this.transcended ? 1.4 : 1;
    return rankMul * bloodMul * transcendMul;
  }

  getAreaMul(): number {
    return 1 + this.boneReachRank * 0.12;
  }

  getCdrMul(): number {
    return Math.max(0.55, 1 - this.voidTempoRank * 0.08);
  }

  getCritChance(): number {
    return Math.min(0.75, 0.05 + this.stormEdgeRank * 0.1);
  }

  getCritDmgMul(): number {
    return 1.5 + this.stormEdgeRank * 0.2;
  }

  getBasePierceBonus(): number {
    return this.boneReachRank >= 5 ? 2 : this.boneReachRank >= 3 ? 1 : 0;
  }

  getStreakLightBonus(): number {
    return this.bloodPactRank;
  }

  rollDamage(baseDmg: number): number {
    const isCrit = this.rand() < this.getCritChance();
    const mul = this.getPowerMul() * (isCrit ? this.getCritDmgMul() : 1);
    return Math.max(1, Math.round(baseDmg * mul));
  }

  getGrabRange(): number {
    return (BASE_GRAB_RANGE + this.abyssalTonguesRank * MUTATION_RANGE_BONUS) * this.getAreaMul();
  }

  getEnemyGrabRange(): number {
    return this.getGrabRange() + ENEMY_GRAB_EXTRA_RANGE * this.getAreaMul();
  }

  getEdibleRatio(): number {
    return Math.min(0.88, ENEMY_EDIBLE_RATIO + this.abyssalTonguesRank * 0.095);
  }

  getTongueTargetsPerVolley(): number {
    const idx = Math.min(TONGUE_VOLLEY_TABLE.length - 1, Math.max(0, this.abyssalTonguesRank));
    return Math.min(EAT_POOL_SIZE, TONGUE_VOLLEY_TABLE[idx]);
  }

  getTongueDamage(): number {
    return this.rollDamage(200 + this.abyssalTonguesRank * 75);
  }

  getEnemyTongueCooldown(): number {
    return Math.max(0.55, ENEMY_TONGUE_COOLDOWN - this.abyssalTonguesRank * 0.18) * this.getCdrMul();
  }

  getActiveTendrilCount(): number {
    return BASE_TENDRIL_COUNT;
  }

  getFoodLightGain(): number {
    return LIGHT_RING_FOOD_GAIN;
  }

  getDevourLightGain(): number {
    const swarmScale = Math.max(0.32, 1 - this.abyssalTonguesRank * 0.13);
    return Math.max(2.5, LIGHT_RING_DEVOUR_GAIN * swarmScale);
  }

  getHitLightLoss(): number {
    return Math.max(8, LIGHT_RING_ENEMY_HIT - this.frenzySpasmRank * 1.2);
  }

  getBaseVolleyCount(): number {
    const r = this.mutationRank;
    if (r <= 0) return 1;
    if (r <= 3) return 2;
    if (r <= 7) return 3;
    if (r <= 12) return 4;
    if (r <= 17) return 5;
    return 6;
  }

  getActiveSatelliteCount(): number {
    return Math.min(SATELLITE_COUNT, BASE_SATELLITE_COUNT + Math.floor(this.mutationRank / 3));
  }

  getSatFireCooldown(): number {
    const rankSteps = Math.floor(this.mutationRank / 3);
    return Math.max(0.38, SAT_FIRE_COOLDOWN - rankSteps * 0.05) * this.getCdrMul();
  }

  getSatWindupTime(): number {
    return Math.max(0.08, SAT_WINDUP_TIME - Math.floor(this.mutationRank / 4) * 0.02);
  }

  getSatProjSpeed(): number {
    const oddSteps = Math.floor((this.mutationRank + 1) / 2);
    return Math.min(205, SAT_PROJ_SPEED + oddSteps * 8);
  }

  getSatRegrowTime(): number {
    return SAT_REGROW_TIME / (1 + Math.floor(this.mutationRank / 3) * 0.12);
  }

  getZoomTier(): number {
    return Math.min(MAX_ZOOM_TIER, Math.floor((this.mutationRank + 1) / 5));
  }

  getSatFireRange(): number {
    const areaRangeMul = 1 + (this.getAreaMul() - 1) * 0.45;
    return (SAT_FIRE_RANGE + this.getZoomTier() * 8 + (this.transcended ? 12 : 0)) * areaRangeMul;
  }

  getMaxSpeed(): number {
    return CREATURE_MAX_SPEED * (1 + this.spindleLegsRank * 0.13);
  }

  getMaxRingRadius(): number {
    const tier = this.getZoomTier();
    const tierNorm = MAX_ZOOM_TIER > 0 ? tier / MAX_ZOOM_TIER : 0;
    const basePct =
      RING_MAX_SCREEN_PCT_START + (RING_MAX_SCREEN_PCT_END - RING_MAX_SCREEN_PCT_START) * tierNorm;
    const targetPct = Math.min(0.86, basePct + (this.transcended ? 0.06 : 0));
    const levelZoom = Math.max(
      CAMERA_ZOOM_MIN,
      CAMERA_ZOOM_START * Math.pow(1 - ZOOM_OUT_PER_TIER, tier)
    );
    // Sincronizado con baseScale = (minSide * 0.88) / ((LIGHT_RING_RADIUS + 4) * 2)
    return (targetPct * (LIGHT_RING_RADIUS + 4)) / (0.88 * levelZoom);
  }

  getLightShrinkRate(): number {
    return Math.max(0.85, LIGHT_RING_SHRINK_RATE);
  }

  getMutationLevels(): MutationLevels {
    return {
      abyssal_tongues: this.abyssalTonguesRank,
      spindle_legs: this.spindleLegsRank,
      frenzy_spasm: this.frenzySpasmRank,
      chain_bolt: this.chainBoltRank,
      neural_strike: this.neuralStrikeRank,
      shadow_pulse: this.shadowPulseRank,
      saw_orbit: this.sawOrbitRank,
      rib_eruption: this.ribEruptionRank,
      abyss_maw: this.abyssMawRank,
      ink_vortex: this.inkVortexRank,
      sentinel_eye: this.sentinelEyeRank,
      twin_echo: this.twinEchoRank,
      seeker_larvae: this.seekerLarvaeRank,
      blood_pact: this.bloodPactRank,
      bone_reach: this.boneReachRank,
      void_tempo: this.voidTempoRank,
      storm_edge: this.stormEdgeRank,
      bagua_wheel: this.baguaWheelRank,
    };
  }

  get isEnemyTongueReady(): boolean {
    return this.enemyTongueCooldown <= 0;
  }

  applyMutation(id: MutationId): void {
    const prevTier = this.getZoomTier();
    const prevSatCount = this.getActiveSatelliteCount();
    this.mutationRank++;
    const nextSatCount = this.getActiveSatelliteCount();
    if (nextSatCount > prevSatCount) {
      for (let i = prevSatCount; i < nextSatCount; i++) {
        const a = (i / nextSatCount) * Math.PI * 2 + this.heading;
        this.satAngle[i] = a;
        this.satX[i] = this.x + Math.cos(a) * 10;
        this.satY[i] = this.y + Math.sin(a) * 10;
        this.satVx[i] = 0;
        this.satVy[i] = 0;
        this.satRegrow[i] = 1.0;
      }
    }
    const unlockedZoomTier = this.getZoomTier() > prevTier;
    if (id === 'abyssal_tongues') {
      this.abyssalTonguesRank++;
    } else if (id === 'spindle_legs') {
      this.spindleLegsRank++;
      for (let i = 0; i < LEG_COUNT; i++) {
        this.legRestDist[i] += 2.2;
        this.legUpperLen[i] += 1.35;
        this.legLowerLen[i] += 1.5;
        this.legStepDur[i] = Math.max(0.08, this.legStepDur[i] - 0.011);
      }
    } else if (id === 'frenzy_spasm') {
      this.frenzySpasmRank++;
    } else if (id === 'chain_bolt') {
      this.chainBoltRank++;
    } else if (id === 'neural_strike') {
      this.neuralStrikeRank++;
    } else if (id === 'shadow_pulse') {
      this.shadowPulseRank++;
    } else if (id === 'saw_orbit') {
      this.sawOrbitRank++;
    } else if (id === 'rib_eruption') {
      this.ribEruptionRank++;
    } else if (id === 'abyss_maw') {
      this.abyssMawRank++;
    } else if (id === 'ink_vortex') {
      this.inkVortexRank++;
    } else if (id === 'sentinel_eye') {
      this.sentinelEyeRank++;
    } else if (id === 'twin_echo') {
      this.twinEchoRank++;
    } else if (id === 'seeker_larvae') {
      this.seekerLarvaeRank++;
    } else if (id === 'blood_pact') {
      this.bloodPactRank++;
    } else if (id === 'bone_reach') {
      this.boneReachRank++;
    } else if (id === 'void_tempo') {
      this.voidTempoRank++;
    } else if (id === 'storm_edge') {
      this.stormEdgeRank++;
    } else if (id === 'bagua_wheel') {
      this.baguaWheelRank = Math.min(5, this.baguaWheelRank + 1);
    }

    this.swallowProg = 0;
    this.swallowIntensity = 1.25;
    this.eyeDilate = 1.0;
    const tierLightBonus = unlockedZoomTier ? RING_BONUS_PER_ZOOM_TIER : 0;
    this.targetRingRadius = Math.min(
      this.getMaxRingRadius(),
      this.targetRingRadius + 10 + tierLightBonus
    );
    this.ringVel += unlockedZoomTier ? 84 : 52;
    this.pulses.spawn(this.x, this.y, 6, unlockedZoomTier ? 72 : 48);
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      this.particles.spawn(
        this.x + Math.cos(a) * 6,
        this.y + Math.sin(a) * 6,
        Math.cos(a) * 34,
        Math.sin(a) * 34,
        0.38,
        1.35
      );
    }
  }

  takeHit(
    dirX: number,
    dirY: number,
    enemies?: EnemyPool,
    projectiles?: ProjectilePool,
    stains?: StainPool,
    onEat?: (progressGain: number) => void,
    overrideLightLoss?: number,
    knockScale = 1
  ): boolean {
    if (this.invulnTimer > 0 || this.debugInvulnerable) return false;
    this.invulnTimer = 0.58 + this.frenzySpasmRank * 0.16;
    this.hitFlash = 0.24;
    this.shake = Math.max(this.shake, knockScale > 1 ? 1.38 : 1.0);
    gameAudio.playPlayerHurt(knockScale > 1);

    const knock = 95 * knockScale;
    this.vx += dirX * knock;
    this.vy += dirY * knock;
    const loss = overrideLightLoss !== undefined ? overrideLightLoss : this.getHitLightLoss();
    this.targetRingRadius = Math.max(LIGHT_RING_MIN, this.targetRingRadius - loss);
    this.ringVel -= overrideLightLoss !== undefined ? 88 : 62;
    this.hitZoomPulse = Math.min(0.085, this.hitZoomPulse + (overrideLightLoss !== undefined ? 0.065 : 0.045));
    const blastRank = this.frenzySpasmRank;
    this.pulses.spawn(this.x, this.y, 5, 36 + blastRank * 20);

    // Espasmo sombrío: nova 360° que empuja, daña y dispara gotas perforantes/rebotantes
    if (blastRank > 0 && enemies && projectiles) {
      const areaMul = this.getAreaMul();
      const blastIdx = Math.min(SPASM_BLAST_DMG_TABLE.length - 1, blastRank);
      const blastR = (50 + blastRank * 20) * areaMul;
      const blastRSq = blastR * blastR;
      const pushForce = 155 + blastRank * 40;
      const blastDmg = this.rollDamage(SPASM_BLAST_DMG_TABLE[blastIdx]);
      if (stains) {
        stains.spawn(this.x, this.y, dirX, dirY, 9.5 + blastRank * 2.5, STAIN_PUDDLE);
      }
      for (let e = 0; e < enemies.capacity; e++) {
        if (enemies.active[e] === 0 || enemies.state[e] === 1) continue;
        const edx = enemies.x[e] - this.x;
        const edy = enemies.y[e] - this.y;
        const d2 = edx * edx + edy * edy;
        if (d2 < blastRSq && d2 > 0.1) {
          const d = Math.sqrt(d2);
          const nx = edx / d;
          const ny = edy / d;
          const killed = enemies.damage(e, blastDmg, nx, ny);
          enemies.applyKnock(e, nx, ny, pushForce * 0.72);
          enemies.hitCooldown[e] = Math.max(enemies.hitCooldown[e], 0.45);
          if (killed && onEat) onEat(getEnemyXpReward(enemies.kind[e]));
        }
      }
      const boltIdx = Math.min(SPASM_BOLT_TABLE.length - 1, blastRank);
      const boltCount = SPASM_BOLT_TABLE[boltIdx];
      const dropR = 2.15 + (this.transcended ? 0.65 : 0);
      const boltPierce = (blastRank >= 2 ? 2 : 1) + this.getBasePierceBonus();
      const boltBounces = blastRank >= 3 ? 2 : 1;
      const baseBoltDmg = SPASM_BOLT_DMG_TABLE[boltIdx];
      const whiteFlag = this.transcended ? 1 : 0;
      for (let b = 0; b < boltCount; b++) {
        const ba = (b / boltCount) * Math.PI * 2 + this.heading;
        projectiles.spawn(
          this.x + Math.cos(ba) * 6,
          this.y + Math.sin(ba) * 6,
          Math.cos(ba) * (SAT_PROJ_SPEED * 1.12),
          Math.sin(ba) * (SAT_PROJ_SPEED * 1.12),
          1.25 + (this.transcended ? 0.16 : 0),
          dropR,
          boltPierce,
          this.rollDamage(baseBoltDmg),
          boltBounces,
          0,
          whiteFlag
        );
      }
    }

    for (let i = 0; i < 10 + blastRank * 4; i++) {
      const a = this.rand() * Math.PI * 2;
      const spd = 22 + this.rand() * (34 + blastRank * 14);
      this.particles.spawn(
        this.x + Math.cos(a) * 4,
        this.y + Math.sin(a) * 4,
        Math.cos(a) * spd,
        Math.sin(a) * spd,
        0.3 + this.rand() * 0.25,
        1.3
      );
    }
    return true;
  }

  reset(): void {
    this.x = 0;
    this.y = 0;
    this.vx = 0;
    this.vy = 0;
    this.speed = 0;
    this.heading = 0;
    this.prevVx = 0;
    this.prevVy = 0;
    this.camX = 0;
    this.camY = 0;
    this.cameraZoom = CAMERA_ZOOM_START;
    this.debugZoomOverride = null;
    this.hitZoomPulse = 0;
    this.transcended = false;
    this.ringRadius = LIGHT_RING_START;
    this.targetRingRadius = LIGHT_RING_START;
    this.ringVel = 0;
    this.ringExpandBurst = 0;
    this.ringExpandSeed = 0;
    this.waveInvertTimer = 0;
    this.waveInvertAmount = 0;
    this.shake = 0;
    this.abdX = -6;
    this.abdY = 0;
    this.abdVx = 0;
    this.abdVy = 0;
    this.idleTimer = 0;
    this.squash = 0;
    this.prevMoveDirX = 1;
    this.prevMoveDirY = 0;
    this.mutationRank = 0;
    this.abyssalTonguesRank = 0;
    this.spindleLegsRank = 0;
    this.frenzySpasmRank = 0;
    this.chainBoltRank = 0;
    this.neuralStrikeRank = 0;
    this.shadowPulseRank = 0;
    this.sawOrbitRank = 0;
    this.ribEruptionRank = 0;
    this.abyssMawRank = 0;
    this.inkVortexRank = 0;
    this.sentinelEyeRank = 0;
    this.twinEchoRank = 0;
    this.seekerLarvaeRank = 0;
    this.bloodPactRank = 0;
    this.boneReachRank = 0;
    this.voidTempoRank = 0;
    this.stormEdgeRank = 0;
    this.baguaWheelRank = 0;
    this.enemyTongueCooldown = 0;
    this.tongueQueue = 0;
    this.tongueBurstTimer = 0;
    this.satFireTimer = 0;
    this.windupSat = -1;
    this.windupProg = 0;
    this.windupEnemy = -1;
    this.windupIsBoss = false;
    this.windupBossSeg = -1;
    this.jawReachX = 0;
    this.jawReachY = 0;
    this.jawBulge = 0;
    this.swallowProg = 1;
    this.swallowIntensity = 0;
    this.coreBulge = 0;
    this.abdBulge = 0;
    this.hitFlash = 0;
    this.invulnTimer = 0;
    this.eyeLookX = 0;
    this.eyeLookY = 0;
    this.eyeDilate = 0;
    this.blinkAmount = 0;
    this.blinkingState = 0;
    this.blinkTimer = 2.6;
    this.microEyeOpen = 0;
    this.grabActive.fill(0);
    this.grabKind.fill(0);
    this.grabTargetIdx.fill(-1);
    this.activeGrabCount = 0;
    this.hasFocusTarget = false;

    this.initSatellites();
    this.initLegs();
    this.initTendrils();
    this.footprints.reset();
    this.particles.reset();
    this.pulses.reset();
  }

  private rand(): number {
    let s = this.rngState;
    s ^= s << 13;
    s ^= s >>> 17;
    s ^= s << 5;
    this.rngState = s >>> 0;
    return (this.rngState & 0x00ffffff) / 0x01000000;
  }

  private initLobes(): void {
    for (let i = 0; i < LOBE_COUNT; i++) {
      this.lobeAngle[i] = (i / LOBE_COUNT) * Math.PI * 2;
      this.lobeSpeed[i] = (i % 2 === 0 ? 1 : -1) * (0.9 + i * 0.27);
      this.lobeDist[i] = 3.8 + (i % 3) * 1.1;
      this.lobeRadius[i] = 4.5 + (i % 2) * 1.25;
      this.lobePhase[i] = i * 1.37;
      this.lobeWorldX[i] = 0;
      this.lobeWorldY[i] = 0;
      this.lobeCurrR[i] = this.lobeRadius[i];
    }
  }

  private initSatellites(): void {
    for (let i = 0; i < SATELLITE_COUNT; i++) {
      const a = (i / SATELLITE_COUNT) * Math.PI * 2 + 0.4;
      this.satAngle[i] = a;
      this.satX[i] = this.x + Math.cos(a) * 10;
      this.satY[i] = this.y + Math.sin(a) * 10;
      this.satVx[i] = 0;
      this.satVy[i] = 0;
      this.satR[i] = 1.8 + (i % 2) * 0.55;
      this.satRegrow[i] = 1.0;
    }
  }

  private initLegs(): void {
    const pairAngles = [0.58, 1.24, 1.98, 2.66];
    const pairRest = [18.5, 19.5, 18.0, 17.5];
    const pairUpper = [11.2, 11.8, 11.0, 10.6];
    const pairLower = [12.4, 13.0, 12.2, 11.8];
    const pairRoot = [4.0, 2.8, 2.8, 4.2];

    for (let sideIdx = 0; sideIdx < 2; sideIdx++) {
      const side = sideIdx === 0 ? -1 : 1;
      for (let p = 0; p < 4; p++) {
        const i = sideIdx * 4 + p;
        const jitter = (this.rand() - 0.5) * 0.08;
        this.legSide[i] = side;
        this.legBaseAngle[i] = side * (pairAngles[p] + jitter);
        this.legRestDist[i] = pairRest[p] + (this.rand() - 0.5) * 1.4;
        this.legUpperLen[i] = pairUpper[p] + (this.rand() - 0.5) * 0.6;
        this.legLowerLen[i] = pairLower[p] + (this.rand() - 0.5) * 0.6;
        this.legRootOffset[i] = pairRoot[p];
        this.legStepDur[i] = 0.13 + this.rand() * 0.035;

        const prevSame = sideIdx * 4 + ((p + 3) % 4);
        const oppositeSame = (1 - sideIdx) * 4 + p;
        this.legNeighborA[i] = p === 0 ? oppositeSame : prevSame;
        this.legNeighborB[i] = p === 3 ? oppositeSame : sideIdx * 4 + (p + 1);

        const a = this.legBaseAngle[i];
        const fx = this.x + Math.cos(a) * this.legRestDist[i];
        const fy = this.y + Math.sin(a) * this.legRestDist[i];
        this.legFootX[i] = fx;
        this.legFootY[i] = fy;
        this.legStepStartX[i] = fx;
        this.legStepStartY[i] = fy;
        this.legStepTargetX[i] = fx;
        this.legStepTargetY[i] = fy;
        this.legStepping[i] = 0;
        this.legStepProg[i] = 0;
        this.legLift[i] = 0;
      }
    }

    this.solveAllLegsIK();
  }

  private initTendrils(): void {
    const offsets = [0.0, -0.46, 0.46];
    const segLens = [4.5, 3.9, 3.9];
    for (let t = 0; t < TENDRIL_COUNT; t++) {
      this.tendrilAngleOffset[t] = offsets[t];
      this.tendrilSegLen[t] = segLens[t];
      const base = t * TENDRIL_NODES;
      for (let n = 0; n < TENDRIL_NODES; n++) {
        const px = this.x - 6 - n * segLens[t];
        const py = this.y + Math.sin(offsets[t]) * (2 + n * 1.1);
        this.tendrilX[base + n] = px;
        this.tendrilY[base + n] = py;
        this.tendrilPrevX[base + n] = px;
        this.tendrilPrevY[base + n] = py;
      }
    }
  }

  update(
    dt: number,
    input: TouchInput,
    prey: PreyPool,
    enemies: EnemyPool,
    projectiles: ProjectilePool,
    stains: StainPool,
    onEat: (progressGain: number) => void,
    boss?: ScarWormBoss,
    miniboss?: CrawlMiniboss
  ): void {
    this.time += dt;
    this.breathPhase += dt * (2.6 + this.speed * 0.025);

    if (this.invulnTimer > 0) this.invulnTimer = Math.max(0, this.invulnTimer - dt);
    if (this.hitFlash > 0) this.hitFlash = Math.max(0, this.hitFlash - dt);
    if (this.shake > 0) this.shake = Math.max(0, this.shake - dt * 4.5);
    if (this.enemyTongueCooldown > 0) {
      this.enemyTongueCooldown = Math.max(0, this.enemyTongueCooldown - dt);
    }
    if (this.tongueBurstTimer > 0) {
      this.tongueBurstTimer = Math.max(0, this.tongueBurstTimer - dt);
    }

    if (this.waveInvertTimer > 0) {
      this.waveInvertTimer = Math.max(0, this.waveInvertTimer - dt);
      const u = 1 - this.waveInvertTimer / 0.72; // 0..1 durante el parpadeo en negativo
      if (u < 0.22) {
        this.waveInvertAmount = 1.0;
      } else if (u < 0.34) {
        this.waveInvertAmount = 0.14;
      } else if (u < 0.62) {
        this.waveInvertAmount = 1.0;
      } else if (u < 0.73) {
        this.waveInvertAmount = 0.18;
      } else {
        this.waveInvertAmount = Math.max(0, (1 - u) / 0.27);
      }
    } else {
      this.waveInvertAmount = 0;
    }

    // Contracción lenta del aro de luz + resorte elástico (pausada durante el crecimiento tras tragar ojos)
    if (this.ringExpandBurst > 0) {
      this.ringExpandBurst = Math.max(0, this.ringExpandBurst - dt * 0.95);
    } else if (!this.debugInvulnerable) {
      this.targetRingRadius = Math.max(
        LIGHT_RING_MIN,
        this.targetRingRadius - this.getLightShrinkRate() * dt
      );
    }
    const burstStiff = this.ringExpandBurst > 0 ? 78 + Math.sin(this.time * 20 + this.ringExpandSeed) * 28 : 85;
    const ringForce = (this.targetRingRadius - this.ringRadius) * burstStiff;
    this.ringVel = (this.ringVel + ringForce * dt) * Math.exp((this.ringExpandBurst > 0 ? -6.8 : -9.5) * dt);
    this.ringRadius += this.ringVel * dt;
    if (this.ringRadius < LIGHT_RING_MIN * 0.85) {
      this.ringRadius = LIGHT_RING_MIN * 0.85;
      this.ringVel = 0;
    }

    // Zoom dinámico: se aleja cada 5 niveles (hasta 0.26 en Nv. 30) y se acerca un poco al perder luz
    if (this.hitZoomPulse > 0) {
      this.hitZoomPulse = Math.max(0, this.hitZoomPulse - dt * 0.16);
    }
    const maxR = this.getMaxRingRadius();
    const healthRatio = Math.max(
      0,
      Math.min(1, (this.ringRadius - LIGHT_RING_MIN) / Math.max(1, maxR - LIGHT_RING_MIN))
    );
    const levelZoom = CAMERA_ZOOM_START * Math.pow(1 - ZOOM_OUT_PER_TIER, this.getZoomTier());
    const damageZoom = 1 + (1 - healthRatio) * CAMERA_DAMAGE_ZOOM_IN;
    const targetZoom =
      this.debugZoomOverride !== null
        ? Math.min(0.85, Math.max(0.24, this.debugZoomOverride))
        : Math.min(
            CAMERA_ZOOM_MAX,
            Math.max(CAMERA_ZOOM_MIN, levelZoom * damageZoom + this.hitZoomPulse)
          );
    this.cameraZoom += (targetZoom - this.cameraZoom) * (1 - Math.exp(-CAMERA_ZOOM_SPEED * dt));

    this.prevVx = this.vx;
    this.prevVy = this.vy;

    // 1. Movimiento táctil con aceleración y fricción viscosa
    const maxSpeed = this.getMaxSpeed();
    if (input.active && input.magnitude > 0.01) {
      const targetSpeed = maxSpeed * input.magnitude;
      const tvx = input.dirX * targetSpeed;
      const tvy = input.dirY * targetSpeed;
      const accelBlend = 1 - Math.exp(-(CREATURE_ACCEL / CREATURE_MAX_SPEED) * dt);
      this.vx += (tvx - this.vx) * accelBlend;
      this.vy += (tvy - this.vy) * accelBlend;
      this.prevMoveDirX = input.dirX;
      this.prevMoveDirY = input.dirY;
    } else {
      const drag = Math.exp(-CREATURE_DRAG * dt);
      this.vx *= drag;
      this.vy *= drag;
      if (this.vx * this.vx + this.vy * this.vy < 0.5) {
        this.vx = 0;
        this.vy = 0;
      }
    }

    this.x += this.vx * dt;
    this.y += this.vy * dt;

    const speedSq = this.vx * this.vx + this.vy * this.vy;
    this.speed = Math.sqrt(speedSq);
    const speedRatio = this.speed / maxSpeed;

    const dvx = this.vx - this.prevVx;
    const dvy = this.vy - this.prevVy;
    const accelMag = Math.sqrt(dvx * dvx + dvy * dvy) / Math.max(dt, 0.001);

    if (this.speed > 5) {
      const targetHeading = Math.atan2(this.vy, this.vx);
      let diff = targetHeading - this.heading;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      this.heading += diff * (1 - Math.exp(-10.5 * dt));
      this.idleTimer = 0;
    } else {
      this.idleTimer += dt;
      this.idleSway = Math.sin(this.time * 1.15) * 0.04;
    }

    const targetSquash = Math.min(0.28, speedRatio * 0.24 + (accelMag > 260 ? 0.08 : 0));
    this.squash += (targetSquash - this.squash) * (1 - Math.exp(-12 * dt));

    // 2. Cámara con look-ahead suave
    const lookX = this.x + this.prevMoveDirX * speedRatio * CAMERA_LOOK_AHEAD;
    const lookY = this.y + this.prevMoveDirY * speedRatio * CAMERA_LOOK_AHEAD;
    const camBlend = 1 - Math.exp(-CAMERA_FOLLOW_SPEED * dt);
    this.camX += (lookX - this.camX) * camBlend;
    this.camY += (lookY - this.camY) * camBlend;

    // 3. Abdomen elástico
    const cosH = Math.cos(this.heading);
    const sinH = Math.sin(this.heading);
    const abdTargetX = this.x - cosH * (5.8 + speedRatio * 2.4);
    const abdTargetY = this.y - sinH * (5.8 + speedRatio * 2.4);
    const axForce = (abdTargetX - this.abdX) * 140;
    const ayForce = (abdTargetY - this.abdY) * 140;
    const abdDrag = Math.exp(-14 * dt);
    this.abdVx = (this.abdVx + axForce * dt) * abdDrag;
    this.abdVy = (this.abdVy + ayForce * dt) * abdDrag;
    this.abdX += this.abdVx * dt;
    this.abdY += this.abdVy * dt;

    // 4. Lóbulos orbitantes
    for (let i = 0; i < LOBE_COUNT; i++) {
      this.lobeAngle[i] += this.lobeSpeed[i] * dt * (1 + speedRatio * 0.9);
      const a = this.lobeAngle[i] + this.heading;
      const pulse = Math.sin(this.time * 3.1 + this.lobePhase[i]) * 0.9;
      const d = this.lobeDist[i] + pulse * 0.65;
      const stretchBack = speedRatio * 1.6;
      this.lobeWorldX[i] = this.x + Math.cos(a) * d - cosH * stretchBack;
      this.lobeWorldY[i] = this.y + Math.sin(a) * d - sinH * stretchBack;
      this.lobeCurrR[i] = this.lobeRadius[i] + pulse * 0.45 - speedRatio * 0.35;
    }

    // 5. Gotas satélite: órbita, regeneración, daño por contacto (rango >= 3) y disparo automático
    this.updateSatellitesAndFire(dt, speedRatio, enemies, projectiles, stains, onEat, boss, miniboss);

    // 6. Caza y animación de comer (presas + enemigos débiles con cooldown)
    this.updateEating(dt, prey, enemies, stains, onEat);

    // 7. Emisión sutil de tinta + rastro de charcos si tiene Tinta pegajosa
    this.emitTimer -= dt;
    if ((accelMag > 210 || speedRatio > 0.55) && this.emitTimer <= 0) {
      this.emitTimer = accelMag > 210 ? 0.032 : 0.075;
      const spread = (this.rand() - 0.5) * 1.4;
      const ang = this.heading + Math.PI + spread;
      const spd = 8 + this.rand() * 18;
      this.particles.spawn(
        this.x - cosH * 5 + (this.rand() - 0.5) * 7,
        this.y - sinH * 5 + (this.rand() - 0.5) * 7,
        Math.cos(ang) * spd,
        Math.sin(ang) * spd,
        0.28 + this.rand() * 0.28,
        this.rand() > 0.65 ? 1.4 : 0.9
      );
    }

    // 8. Patas IK + daño de aguja al rozar enemigos
    this.updateLegs(dt, speedRatio, cosH, sinH);
    if (this.spindleLegsRank > 0) {
      this.applyNeedleLegHits(enemies, stains, onEat);
    }

    // 9. Zarcillos Verlet traseros
    this.updateTendrils(dt, speedRatio, cosH, sinH);

    // 10. Ojo expresivo
    this.updateEyes(dt, input, speedRatio, cosH, sinH);

    // 11. Piscinas
    this.footprints.update(dt);
    this.particles.update(dt);
    this.pulses.update(dt);
  }

  private updateSatellitesAndFire(
    dt: number,
    speedRatio: number,
    enemies: EnemyPool,
    projectiles: ProjectilePool,
    stains: StainPool,
    onEat: (progressGain: number) => void,
    boss?: ScarWormBoss,
    miniboss?: CrawlMiniboss
  ): void {
    const activeSatCount = this.getActiveSatelliteCount();
    const regrowRate = 1 / this.getSatRegrowTime();
    const orbitExtra = Math.min(4.2, Math.floor(this.mutationRank / 3) * 0.7);

    for (let i = 0; i < activeSatCount; i++) {
      if (this.satRegrow[i] < 1) {
        this.satRegrow[i] = Math.min(1, this.satRegrow[i] + regrowRate * dt);
      }

      this.satAngle[i] += (i % 2 === 0 ? 1.15 : -0.9) * dt * (1 + speedRatio * 1.4);
      const orbitR = 8.4 + orbitExtra + Math.sin(this.time * 2.2 + i * 2.1) * 2.2 + speedRatio * 2.6;
      let tx = this.x + Math.cos(this.satAngle[i]) * orbitR - this.vx * 0.05;
      let ty = this.y + Math.sin(this.satAngle[i]) * orbitR - this.vy * 0.05;

      // Si esta gota está cargando disparo, se separa y se echa hacia atrás con tensión
      if (i === this.windupSat) {
        let tdx = 0;
        let tdy = 0;
        let hasTarget = false;
        if (this.windupIsBoss && this.windupBossSeg === -2 && miniboss && miniboss.isAlive()) {
          tdx = miniboss.x - this.x;
          tdy = miniboss.y - this.y;
          hasTarget = true;
        } else if (this.windupIsBoss && boss && boss.hp > 0 && boss.state !== 2 && this.windupBossSeg >= 0) {
          tdx = boss.segX[this.windupBossSeg] - this.x;
          tdy = boss.segY[this.windupBossSeg] - this.y;
          hasTarget = true;
        } else if (!this.windupIsBoss && this.windupEnemy >= 0 && enemies.active[this.windupEnemy] === 1) {
          tdx = enemies.x[this.windupEnemy] - this.x;
          tdy = enemies.y[this.windupEnemy] - this.y;
          hasTarget = true;
        }
        if (hasTarget) {
          const ed = Math.sqrt(tdx * tdx + tdy * tdy) || 1;
          const backPull = this.windupProg * 5.2;
          tx = this.x + (tdx / ed) * (10.5 - backPull);
          ty = this.y + (tdy / ed) * (10.5 - backPull);
        }
      }

      const sf = i === this.windupSat ? 120 : 48 + (i & 3) * 7;
      const sDrag = Math.exp(-(i === this.windupSat ? 10 : 6.5) * dt);
      this.satVx[i] = (this.satVx[i] + (tx - this.satX[i]) * sf * dt) * sDrag;
      this.satVy[i] = (this.satVy[i] + (ty - this.satY[i]) * sf * dt) * sDrag;
      this.satX[i] += this.satVx[i] * dt;
      this.satY[i] += this.satVy[i] * dt;
    }

    // Fase de anticipación / estiramiento antes de soltar la gota
    if (this.windupSat !== -1) {
      const targetBoss = this.windupIsBoss;
      if (targetBoss) {
        const mbTarget = this.windupBossSeg === -2;
        if (mbTarget) {
          if (!miniboss || !miniboss.isAlive()) {
            this.windupSat = -1;
            this.windupEnemy = -1;
            this.windupIsBoss = false;
            this.windupBossSeg = -1;
            this.windupProg = 0;
            return;
          }
        } else if (!boss || boss.hp <= 0 || boss.state === 2 || this.windupBossSeg < 0) {
          this.windupSat = -1;
          this.windupEnemy = -1;
          this.windupIsBoss = false;
          this.windupBossSeg = -1;
          this.windupProg = 0;
          return;
        }
      } else {
        const eIdx = this.windupEnemy;
        if (eIdx < 0 || enemies.active[eIdx] === 0 || enemies.state[eIdx] === 1) {
          this.windupSat = -1;
          this.windupEnemy = -1;
          this.windupIsBoss = false;
          this.windupBossSeg = -1;
          this.windupProg = 0;
          return;
        }
      }

      this.windupProg += dt / this.getSatWindupTime();
      if (this.windupProg >= 1) {
        const satIdx = this.windupSat;
        const sx = this.satX[satIdx];
        const sy = this.satY[satIdx];
        const baseProjSpeed = this.getSatProjSpeed();
        let tx: number;
        let ty: number;
        if (targetBoss && this.windupBossSeg === -2 && miniboss) {
          tx = miniboss.x;
          ty = miniboss.y;
        } else if (targetBoss && boss) {
          const seg = this.windupBossSeg;
          tx = boss.segX[seg];
          ty = boss.segY[seg];
        } else {
          const eIdx = this.windupEnemy;
          const dx0 = enemies.x[eIdx] - this.x;
          const dy0 = enemies.y[eIdx] - this.y;
          const dist = Math.sqrt(dx0 * dx0 + dy0 * dy0) || 1;
          const travelTime = dist / baseProjSpeed;
          tx = enemies.x[eIdx] + enemies.vx[eIdx] * travelTime * 0.35;
          ty = enemies.y[eIdx] + enemies.vy[eIdx] * travelTime * 0.35;
        }
        const dx = tx - this.x;
        const dy = ty - this.y;
        const d = Math.sqrt(dx * dx + dy * dy) || 1;
        const nx = dx / d;
        const ny = dy / d;
        const sideX = -ny;
        const sideY = nx;

        // Salida orgánica desde el frente/boca de Umbra sesgada levemente hacia la gota arrancada
        const satSideBias = (sx - this.x) * sideX + (sy - this.y) * sideY;
        const clampedBias = Math.max(-2.6, Math.min(2.6, satSideBias * 0.35));
        const mouthX = this.x + nx * 6.5 + sideX * clampedBias;
        const mouthY = this.y + ny * 6.5 + sideY * clampedBias;

        const volleyCount = this.getBaseVolleyCount();
        const pierce = this.getBasePierceBonus();
        const baseAng = Math.atan2(ny, nx);
        const spreadStep = volleyCount >= 6 ? 0.14 : volleyCount >= 4 ? 0.16 : 0.19;
        const baseProjLife =
          (1.0 + Math.min(0.32, this.getZoomTier() * 0.06) + (this.transcended ? 0.16 : 0)) *
          Math.min(1.4, 1 + (this.getAreaMul() - 1) * 0.5);
        const baseProjR =
          (2.15 + Math.min(0.45, Math.floor(this.mutationRank / 5) * 0.15) + (this.transcended ? 0.75 : 0)) *
          Math.min(1.35, 1 + (this.getAreaMul() - 1) * 0.35);
        const baseShotDmg = 100 + Math.min(60, Math.floor(this.mutationRank / 3) * 10);
        const whiteFlag = this.transcended ? 1 : 0;
        const bounces = SAT_PROJ_BOUNCES;

        for (let v = 0; v < volleyCount; v++) {
          const fanOffset = (v - (volleyCount - 1) * 0.5) * spreadStep;
          const jitterAng = (this.rand() - 0.5) * (volleyCount === 1 ? 0.06 : 0.11);
          const va = baseAng + fanOffset + jitterAng;
          const spd = baseProjSpeed * (0.86 + this.rand() * 0.30);
          const r = baseProjR * (0.80 + this.rand() * 0.34);
          const life = baseProjLife * (0.86 + this.rand() * 0.26);
          const latJitter = (this.rand() - 0.5) * 3.8;
          const fwdJitter = (this.rand() - 0.5) * 2.0;
          const tetherDur = 0.13 + this.rand() * 0.05;
          projectiles.spawn(
            mouthX + sideX * latJitter + nx * fwdJitter,
            mouthY + sideY * latJitter + ny * fwdJitter,
            Math.cos(va) * spd,
            Math.sin(va) * spd,
            life,
            r,
            pierce,
            this.rollDamage(baseShotDmg),
            bounces,
            tetherDur,
            whiteFlag
          );
        }
        this.satRegrow[satIdx] = 0;
        this.satFireTimer = this.getSatFireCooldown();
        gameAudio.playShoot(volleyCount, 1.0, this.transcended);
        this.windupSat = -1;
        this.windupEnemy = -1;
        this.windupIsBoss = false;
        this.windupBossSeg = -1;
        this.windupProg = 0;

        // Retroceso y compresión visceral al escupir la ráfaga de tinta
        this.vx -= nx * (4.0 + volleyCount * 0.45);
        this.vy -= ny * (4.0 + volleyCount * 0.45);
        this.squash = Math.min(0.32, this.squash + 0.12);

        const spitCount = Math.min(7, 3 + Math.floor(volleyCount * 0.6));
        for (let k = 0; k < spitCount; k++) {
          const a = baseAng + (this.rand() - 0.5) * 1.15;
          const spd = 18 + this.rand() * 28;
          this.particles.spawn(
            mouthX + sideX * (this.rand() - 0.5) * 3.2,
            mouthY + sideY * (this.rand() - 0.5) * 3.2,
            Math.cos(a) * spd,
            Math.sin(a) * spd,
            0.16 + this.rand() * 0.12,
            this.rand() > 0.5 ? 1.1 : 0.78
          );
        }
      }
      return;
    }

    if (this.satFireTimer > 0) {
      this.satFireTimer -= dt;
      return;
    }

    // Prioridad por zona de peligro:
    // 1) Si un enemigo está encima (< ~54% del alcance), se dispara al enemigo para no quedar rodeado.
    // 2) Si esa zona cercana está despejada y el coloso está en rango, se prioriza el jefe (y sus puntos débiles).
    // 3) Si el jefe no está en rango, se dispara al enemigo más cercano.
    const fireRange = this.getSatFireRange();
    const rangeSq = fireRange * fireRange;
    const dangerRange = Math.max(46, fireRange * 0.54);
    const dangerRangeSq = dangerRange * dangerRange;
    let bestEnemy = -1;
    let bestDistSq = rangeSq;
    for (let e = 0; e < enemies.capacity; e++) {
      if (enemies.active[e] === 0 || enemies.state[e] === 1) continue;
      const dx = enemies.x[e] - this.x;
      const dy = enemies.y[e] - this.y;
      const dSq = dx * dx + dy * dy;
      if (dSq < bestDistSq) {
        bestDistSq = dSq;
        bestEnemy = e;
      }
    }

    const enemyInDanger = bestEnemy !== -1 && bestDistSq <= dangerRangeSq;
    let targetBossSeg = -1;
    if (!enemyInDanger && miniboss && miniboss.isAlive()) {
      const mbdx = miniboss.x - this.x;
      const mbdy = miniboss.y - this.y;
      const mbRange = fireRange + 38;
      if (mbdx * mbdx + mbdy * mbdy <= mbRange * mbRange) {
        targetBossSeg = -2; // Código centinela para apuntar al minijefe
      }
    }
    if (targetBossSeg === -1 && !enemyInDanger && boss && boss.hp > 0 && boss.state !== 2) {
      targetBossSeg = boss.findTargetSegment(this.x, this.y, fireRange);
    }

    if (targetBossSeg === -1 && bestEnemy === -1) return;

    let chosenSat = -1;
    for (let i = 0; i < activeSatCount; i++) {
      if (this.satRegrow[i] >= 1) {
        chosenSat = i;
        break;
      }
    }
    if (chosenSat === -1) return;

    // Iniciar anticipación viscosa antes de desprender la gota
    this.windupSat = chosenSat;
    if (targetBossSeg !== -1) {
      this.windupIsBoss = true;
      this.windupBossSeg = targetBossSeg;
      this.windupEnemy = -1;
    } else {
      this.windupIsBoss = false;
      this.windupBossSeg = -1;
      this.windupEnemy = bestEnemy;
    }
    this.windupProg = 0;
  }

  private applyNeedleLegHits(
    enemies: EnemyPool,
    stains: StainPool,
    onEat: (progressGain: number) => void
  ): void {
    const legHitR = (6.5 + this.spindleLegsRank * 0.85) * this.getAreaMul();
    const legIdx = Math.min(NEEDLE_LEG_DMG_TABLE.length - 1, this.spindleLegsRank);
    const baseLegDmg = NEEDLE_LEG_DMG_TABLE[legIdx];
    for (let e = 0; e < enemies.capacity; e++) {
      if (enemies.active[e] === 0 || enemies.state[e] === 1 || enemies.legHitCooldown[e] > 0) continue;
      const ex = enemies.x[e];
      const ey = enemies.y[e];
      const rSq = (enemies.radius[e] + legHitR) * (enemies.radius[e] + legHitR);

      let hitX = 0;
      let hitY = 0;
      let hit = false;
      for (let i = 0; i < LEG_COUNT; i++) {
        const dx = ex - this.legFootX[i];
        const dy = ey - this.legFootY[i];
        if (dx * dx + dy * dy <= rSq) {
          hitX = this.legFootX[i];
          hitY = this.legFootY[i];
          hit = true;
          break;
        }
      }
      if (!hit) continue;

      const dx = ex - hitX;
      const dy = ey - hitY;
      const d = Math.sqrt(dx * dx + dy * dy) || 1;
      const nx = dx / d;
      const ny = dy / d;
      enemies.legHitCooldown[e] = Math.max(0.26, 0.88 - this.spindleLegsRank * 0.12);
      const killed = enemies.damage(e, this.rollDamage(baseLegDmg), nx, ny);
      stains.spawn(ex, ey, nx, ny, killed ? 7.5 : 4.2, killed ? STAIN_PUDDLE : STAIN_SMUDGE);
      for (let k = 0; k < 4; k++) {
        const a = Math.atan2(ny, nx) + (this.rand() - 0.5) * 1.4;
        this.particles.spawn(hitX, hitY, Math.cos(a) * 20, Math.sin(a) * 20, 0.22, 1.0);
      }
      if (killed) {
        this.pulses.spawn(ex, ey, 4, 24);
        onEat(getEnemyXpReward(enemies.kind[e]));
      }
    }
  }

  private updateEating(
    dt: number,
    prey: PreyPool,
    enemies: EnemyPool,
    stains: StainPool,
    onEat: (progressGain: number) => void
  ): void {
    const grabRange = this.getGrabRange();
    const grabRangeSq = grabRange * grabRange;
    const enemyGrabRange = this.getEnemyGrabRange();
    const enemyGrabRangeSq = enemyGrabRange * enemyGrabRange;
    const grabSpeed = BASE_GRAB_SPEED + this.abyssalTonguesRank * 24;
    const tongueDmg = this.getTongueDamage();

    // Bulto peristáltico mandíbula -> núcleo -> abdomen
    if (this.swallowProg < 1) {
      this.swallowProg = Math.min(1, this.swallowProg + dt * 2.45);
      const p = this.swallowProg;
      this.jawBulge = Math.max(0, Math.sin(Math.min(1, p * 3.0) * Math.PI)) * this.swallowIntensity;
      this.coreBulge =
        p > 0.12 && p < 0.72
          ? Math.sin(((p - 0.12) / 0.6) * Math.PI) * this.swallowIntensity
          : 0;
      this.abdBulge =
        p > 0.42 ? Math.sin(((p - 0.42) / 0.58) * Math.PI) * this.swallowIntensity : 0;
    } else {
      this.jawBulge = 0;
      this.coreBulge = 0;
      this.abdBulge = 0;
      this.swallowIntensity = 0;
    }

    // 1. Lenguas depredadoras intercaladas: se lanzan en pequeños pulsos irregulares, nunca todas a la vez
    if (this.tongueQueue <= 0 && this.enemyTongueCooldown <= 0 && this.activeGrabCount < EAT_POOL_SIZE) {
      this.tongueQueue = this.getTongueTargetsPerVolley();
      this.tongueBurstTimer = 0;
    }

    if (this.tongueQueue > 0 && this.tongueBurstTimer <= 0 && this.activeGrabCount < EAT_POOL_SIZE) {
      const maxTargets = this.getTongueTargetsPerVolley();
      const maxChunk = this.tongueQueue >= 6 ? 3 : this.tongueQueue >= 3 ? 2 : 1;
      const burst = Math.min(this.tongueQueue, 1 + Math.floor(this.rand() * maxChunk));
      let launched = 0;

      for (let shot = 0; shot < burst; shot++) {
        if (this.activeGrabCount >= EAT_POOL_SIZE) break;

        let bestEnemy = -1;
        let bestDistSq = enemyGrabRangeSq;
        for (let e = 0; e < enemies.capacity; e++) {
          if (enemies.active[e] === 0 || enemies.state[e] !== 0) continue;
          const dx = enemies.x[e] - this.x;
          const dy = enemies.y[e] - this.y;
          const dSq = dx * dx + dy * dy;
          if (dSq > bestDistSq) continue;
          bestDistSq = dSq;
          bestEnemy = e;
        }

        if (bestEnemy === -1) break;

        const slot = this.findFreeGrabSlot();
        if (slot === -1) break;

        enemies.state[bestEnemy] = 1; // Paralizado desde el instante del agarre
        enemies.vx[bestEnemy] = 0;
        enemies.vy[bestEnemy] = 0;
        this.grabActive[slot] = 1;
        this.grabKind[slot] = 1; // Enemigo
        this.grabTargetIdx[slot] = bestEnemy;
        this.grabPhase[slot] = 0;
        this.grabProg[slot] = 0;
        this.grabTipX[slot] = this.x;
        this.grabTipY[slot] = this.y;
        this.grabCurveSign[slot] = this.rand() > 0.5 ? 1 : -1;
        this.grabDragTimer[slot] = 0;
        this.activeGrabCount++;
        launched++;
      }

      if (launched > 0) {
        this.eyeDilate = 1.0;
        this.tongueQueue -= launched;
        if (this.tongueQueue > 0) {
          this.tongueBurstTimer = 0.05 + this.rand() * 0.14;
        } else {
          this.enemyTongueCooldown = this.getEnemyTongueCooldown();
        }
      } else {
        // Si ya había salido alguna en esta ráfaga, cerrar con enfriamiento; si no, esperar a que entre un enemigo
        const started = this.tongueQueue < maxTargets;
        this.tongueQueue = 0;
        if (started) {
          this.enemyTongueCooldown = this.getEnemyTongueCooldown() * 0.72;
        }
      }
    }

    // 2. Presas luminosas cercanas (siempre inmediatas, sin cooldown)
    if (this.activeGrabCount < EAT_POOL_SIZE) {
      for (let slot = 0; slot < EAT_POOL_SIZE; slot++) {
        if (this.grabActive[slot] === 1) continue;

        let bestIdx = -1;
        let bestDistSq = grabRangeSq;
        for (let i = 0; i < prey.capacity; i++) {
          if (prey.active[i] === 0 || prey.state[i] !== 0) continue;
          const dx = prey.x[i] - this.x;
          const dy = prey.y[i] - this.y;
          const dSq = dx * dx + dy * dy;
          if (dSq < bestDistSq) {
            bestDistSq = dSq;
            bestIdx = i;
          }
        }

        if (bestIdx === -1) break;

        prey.state[bestIdx] = 1;
        this.grabActive[slot] = 1;
        this.grabKind[slot] = 0; // Presa
        this.grabTargetIdx[slot] = bestIdx;
        this.grabPhase[slot] = 0;
        this.grabProg[slot] = 0;
        this.grabTipX[slot] = this.x;
        this.grabTipY[slot] = this.y;
        this.grabCurveSign[slot] = this.rand() > 0.5 ? 1 : -1;
        this.grabDragTimer[slot] = 0;
        this.activeGrabCount++;
        this.eyeDilate = Math.min(1, this.eyeDilate + 0.55);
      }
    }

    // 3. Actualizar todas las lenguas activas (presas y enemigos)
    let avgPullX = 0;
    let avgPullY = 0;
    let pullCount = 0;
    this.hasFocusTarget = false;

    for (let slot = 0; slot < EAT_POOL_SIZE; slot++) {
      if (this.grabActive[slot] === 0) continue;
      const kind = this.grabKind[slot];

      // Retracción limpia tras un latigazo que hirió pero no mató
      if (kind === 2) {
        this.grabProg[slot] += dt * 9.5;
        const p = Math.min(1, this.grabProg[slot]);
        this.grabTipX[slot] += (this.x - this.grabTipX[slot]) * Math.min(1, dt * 18);
        this.grabTipY[slot] += (this.y - this.grabTipY[slot]) * Math.min(1, dt * 18);
        if (p >= 1) {
          this.grabActive[slot] = 0;
          this.grabTargetIdx[slot] = -1;
          this.activeGrabCount = Math.max(0, this.activeGrabCount - 1);
        }
        continue;
      }

      const isEnemy = kind === 1;
      const tIdx = this.grabTargetIdx[slot];

      const alive = isEnemy
        ? tIdx >= 0 && enemies.active[tIdx] === 1
        : tIdx >= 0 && prey.active[tIdx] === 1;
      if (!alive) {
        this.grabActive[slot] = 0;
        this.grabTargetIdx[slot] = -1;
        this.activeGrabCount = Math.max(0, this.activeGrabCount - 1);
        continue;
      }

      const tx = isEnemy ? enemies.x[tIdx] : prey.x[tIdx];
      const ty = isEnemy ? enemies.y[tIdx] : prey.y[tIdx];
      const dx = tx - this.x;
      const dy = ty - this.y;
      const dist = Math.sqrt(dx * dx + dy * dy);
      if (dist > 0.001) {
        avgPullX += dx / dist;
        avgPullY += dy / dist;
        pullCount++;
      }

      if (!this.hasFocusTarget || isEnemy) {
        this.hasFocusTarget = true;
        this.focusTargetX = tx;
        this.focusTargetY = ty;
      }

      if (this.grabPhase[slot] === 0) {
        // Latigazo de salida
        const shootRate = Math.max(isEnemy ? 6.6 : 6.8, grabSpeed / Math.max(10, dist));
        this.grabProg[slot] += dt * shootRate;
        const p = Math.min(1, this.grabProg[slot]);
        const inv = 1 - p;
        const ease = 1 - inv * inv * inv;
        this.grabTipX[slot] = this.x + (tx - this.x) * ease;
        this.grabTipY[slot] = this.y + (ty - this.y) * ease;

        if (p >= 1) {
          gameAudio.playTongueGrab(isEnemy);
          const burstCount = isEnemy ? 7 : 4;
          for (let k = 0; k < burstCount; k++) {
            const a = this.rand() * Math.PI * 2;
            const s = 14 + this.rand() * (isEnemy ? 28 : 20);
            this.particles.spawn(tx, ty, Math.cos(a) * s, Math.sin(a) * s, 0.26, isEnemy ? 1.3 : 1.0);
          }

          if (isEnemy) {
            const nx = dist > 0.1 ? dx / dist : Math.cos(this.heading);
            const ny = dist > 0.1 ? dy / dist : Math.sin(this.heading);
            stains.spawn(tx, ty, -nx, -ny, 5.2, STAIN_DRAG);

            if (enemies.hp[tIdx] > tongueDmg) {
              // Golpe no letal: daña, da un tirón hacia Umbra y recoge la lengua
              enemies.state[tIdx] = 0;
              const killed = enemies.damage(tIdx, tongueDmg, -nx * 0.85, -ny * 0.85, true);
              enemies.applyKnock(tIdx, -nx, -ny, 36);
              if (killed) {
                this.pulses.spawn(tx, ty, 4, 24);
                onEat(getEnemyXpReward(enemies.kind[tIdx]));
              }
              this.grabKind[slot] = 2;
              this.grabTargetIdx[slot] = -1;
              this.grabPhase[slot] = 1;
              this.grabProg[slot] = 0;
              this.squash = Math.min(0.32, this.squash + 0.08);
              continue;
            }
          }

          this.grabPhase[slot] = 1;
          this.grabProg[slot] = 0;
          this.grabDragTimer[slot] = 0;
        }
      } else {
        // Jalón acelerado hacia la boca dejando rastro procedural de arrastre
        this.grabProg[slot] += dt * 1.4;
        const pullSpeed = (isEnemy ? grabSpeed * 0.92 : grabSpeed) * (0.82 + this.grabProg[slot] * 1.1);
        const step = pullSpeed * dt;

        this.grabDragTimer[slot] -= dt;
        if (this.grabDragTimer[slot] <= 0 && dist > 4) {
          this.grabDragTimer[slot] = isEnemy ? 0.042 : 0.08;
          stains.spawn(
            tx,
            ty,
            -dx / dist,
            -dy / dist,
            isEnemy ? 3.2 : 1.7,
            STAIN_DRAG
          );
        }

        if (dist <= step + (isEnemy ? 6.5 : 5.2)) {
          // ¡Devorado!
          const nx = dist > 0.1 ? dx / dist : Math.cos(this.heading);
          const ny = dist > 0.1 ? dy / dist : Math.sin(this.heading);
          const swallowX = this.x + nx * 3.8;
          const swallowY = this.y + ny * 3.8;

          if (isEnemy) {
            const eatenKind = enemies.kind[tIdx];
            if (eatenKind === ENEMY_SCRIB_CORE) {
              enemies.queueCoreBlast(enemies.x[tIdx], enemies.y[tIdx]);
            } else if (eatenKind === ENEMY_SCRIB_MOTHER) {
              enemies.queueMotherSplit(enemies.x[tIdx], enemies.y[tIdx]);
            }
            enemies.remove(tIdx);
            gameAudio.playDevour();
            this.swallowProg = 0;
            this.swallowIntensity = this.abyssalTonguesRank >= 2 ? 1.2 : 1.65;
            this.shake = Math.max(this.shake, this.abyssalTonguesRank >= 2 ? 0.25 : 0.45);
            this.targetRingRadius = Math.min(
              this.getMaxRingRadius(),
              this.targetRingRadius + this.getDevourLightGain()
            );
            this.ringVel += this.abyssalTonguesRank >= 2 ? 20 : 42;
            this.pulses.spawn(this.x, this.y, 8, 52);
            stains.spawn(swallowX, swallowY, nx, ny, 9.5, STAIN_PUDDLE);

            const pCount = this.abyssalTonguesRank >= 2 ? 6 : 12;
            for (let k = 0; k < pCount; k++) {
              const a = this.rand() * Math.PI * 2;
              const s = 18 + this.rand() * 34;
              this.particles.spawn(
                swallowX,
                swallowY,
                Math.cos(a) * s,
                Math.sin(a) * s,
                0.28 + this.rand() * 0.24,
                k < 4 ? 1.5 : 1.0
              );
            }
            onEat(getEnemyXpReward(enemies.kind[tIdx]) + 1);
          } else {
            prey.remove(tIdx);
            gameAudio.playEatPrey();
            this.swallowProg = 0;
            this.swallowIntensity = Math.min(1.45, this.swallowIntensity * 0.35 + 1.0);
            this.targetRingRadius = Math.min(
              this.getMaxRingRadius(),
              this.targetRingRadius + this.getFoodLightGain()
            );
            this.ringVel += 42;
            this.pulses.spawn(this.x, this.y, 7, 34 + this.mutationRank * 5);
            stains.spawn(swallowX, swallowY, nx, ny, 3.8, STAIN_SMUDGE);
            for (let k = 0; k < 7; k++) {
              const a = this.rand() * Math.PI * 2;
              const s = 12 + this.rand() * 24;
              this.particles.spawn(
                swallowX,
                swallowY,
                Math.cos(a) * s,
                Math.sin(a) * s,
                0.24 + this.rand() * 0.2,
                k < 2 ? 1.4 : 0.9
              );
            }
            onEat(1);
          }

          this.eyeDilate = 1.0;
          this.vx -= nx * (isEnemy ? 20 : 14);
          this.vy -= ny * (isEnemy ? 20 : 14);

          this.grabActive[slot] = 0;
          this.grabTargetIdx[slot] = -1;
          this.activeGrabCount = Math.max(0, this.activeGrabCount - 1);
        } else {
          const nx = dx / dist;
          const ny = dy / dist;
          if (isEnemy) {
            enemies.x[tIdx] -= nx * step;
            enemies.y[tIdx] -= ny * step;
            this.grabTipX[slot] = enemies.x[tIdx];
            this.grabTipY[slot] = enemies.y[tIdx];
          } else {
            prey.x[tIdx] -= nx * step;
            prey.y[tIdx] -= ny * step;
            this.grabTipX[slot] = prey.x[tIdx];
            this.grabTipY[slot] = prey.y[tIdx];
          }
        }
      }
    }

    let targetJawX = 0;
    let targetJawY = 0;
    if (pullCount > 0) {
      targetJawX = (avgPullX / pullCount) * 4.8;
      targetJawY = (avgPullY / pullCount) * 4.8;
    }
    const jawBlend = 1 - Math.exp(-16 * dt);
    this.jawReachX += (targetJawX - this.jawReachX) * jawBlend;
    this.jawReachY += (targetJawY - this.jawReachY) * jawBlend;
  }

  private findFreeGrabSlot(): number {
    for (let slot = 0; slot < EAT_POOL_SIZE; slot++) {
      if (this.grabActive[slot] === 0) return slot;
    }
    return -1;
  }

  private updateLegs(dt: number, speedRatio: number, cosH: number, sinH: number): void {
    const legHeading = this.heading + this.idleSway;
    const predictX = this.vx * 0.2;
    const predictY = this.vy * 0.2;
    const maxStepTrigger = 9.2 - speedRatio * 2.1;
    const emergencyDist = 14.8;

    for (let i = 0; i < LEG_COUNT; i++) {
      const rootAng = legHeading + this.legBaseAngle[i];
      const anchorX = this.x + Math.cos(rootAng) * this.legRootOffset[i];
      const anchorY = this.y + Math.sin(rootAng) * this.legRootOffset[i];
      this.legAnchorX[i] = anchorX;
      this.legAnchorY[i] = anchorY;

      let reachBonus = 0;
      if (this.hasFocusTarget && (i === 0 || i === 4)) {
        reachBonus = 3.2;
      }

      const restDist = this.legRestDist[i] + reachBonus + Math.sin(this.breathPhase + i * 0.9) * 0.6;
      const idealX = this.x + Math.cos(rootAng) * restDist + predictX + this.jawReachX * 0.3;
      const idealY = this.y + Math.sin(rootAng) * restDist + predictY + this.jawReachY * 0.3;

      if (this.legStepping[i] === 1) {
        const speedMul = 1 + speedRatio * 0.85;
        let p = this.legStepProg[i] + (dt / this.legStepDur[i]) * speedMul;
        if (p >= 1) {
          p = 1;
          this.legStepping[i] = 0;
          this.legFootX[i] = this.legStepTargetX[i];
          this.legFootY[i] = this.legStepTargetY[i];
          this.legLift[i] = 0;

          this.footprints.spawn(
            this.legFootX[i],
            this.legFootY[i],
            1.4 + this.rand() * 0.7,
            speedRatio > 0.5 ? 1.1 : 0.8
          );
          if (speedRatio > 0.14) {
            gameAudio.playStep(speedRatio);
          }
          if (speedRatio > 0.65 && this.rand() > 0.45) {
            const pa = this.rand() * Math.PI * 2;
            const ps = 6 + this.rand() * 10;
            this.particles.spawn(
              this.legFootX[i],
              this.legFootY[i],
              Math.cos(pa) * ps,
              Math.sin(pa) * ps,
              0.22 + this.rand() * 0.16,
              0.85
            );
          }
        } else {
          const inv = 1 - p;
          const eased = 1 - inv * inv * inv;
          this.legFootX[i] =
            this.legStepStartX[i] + (this.legStepTargetX[i] - this.legStepStartX[i]) * eased;
          this.legFootY[i] =
            this.legStepStartY[i] + (this.legStepTargetY[i] - this.legStepStartY[i]) * eased;
          this.legLift[i] = Math.sin(p * Math.PI);
        }
        this.legStepProg[i] = p;
      } else {
        const dx = idealX - this.legFootX[i];
        const dy = idealY - this.legFootY[i];
        const distSq = dx * dx + dy * dy;

        const nA = this.legNeighborA[i];
        const nB = this.legNeighborB[i];
        const neighborBusy = this.legStepping[nA] === 1 || this.legStepping[nB] === 1;

        const triggerDist = neighborBusy ? emergencyDist : maxStepTrigger;
        const idleAdjust =
          !neighborBusy &&
          this.idleTimer > 1.2 &&
          distSq > 9.0 &&
          this.rand() < dt * 0.65;

        if (distSq > triggerDist * triggerDist || idleAdjust) {
          this.legStepping[i] = 1;
          this.legStepProg[i] = 0;
          this.legStepStartX[i] = this.legFootX[i];
          this.legStepStartY[i] = this.legFootY[i];
          const jitterX = (this.rand() - 0.5) * 2.2;
          const jitterY = (this.rand() - 0.5) * 2.2;
          this.legStepTargetX[i] = idealX + cosH * speedRatio * 2.6 + jitterX;
          this.legStepTargetY[i] = idealY + sinH * speedRatio * 2.6 + jitterY;
        }
      }
    }

    this.solveAllLegsIK();
  }

  private solveAllLegsIK(): void {
    for (let i = 0; i < LEG_COUNT; i++) {
      const ax = this.legAnchorX[i];
      const ay = this.legAnchorY[i];
      const fx = this.legFootX[i];
      const fy = this.legFootY[i] - this.legLift[i] * 2.4;

      const l1 = this.legUpperLen[i];
      const l2 = this.legLowerLen[i];
      const dx = fx - ax;
      const dy = fy - ay;
      let d = Math.sqrt(dx * dx + dy * dy);
      const maxReach = l1 + l2 - 0.05;
      const minReach = Math.abs(l1 - l2) + 0.05;
      if (d > maxReach) d = maxReach;
      if (d < minReach) d = minReach;

      const cosAngle = Math.max(-1, Math.min(1, (l1 * l1 + d * d - l2 * l2) / (2 * l1 * d)));
      const angleOffset = Math.acos(cosAngle);
      const baseAngle = Math.atan2(dy, dx);
      const bendDir = this.legSide[i];
      const kneeAngle = baseAngle + bendDir * angleOffset * 0.92;

      this.legKneeX[i] = ax + Math.cos(kneeAngle) * l1;
      this.legKneeY[i] = ay + Math.sin(kneeAngle) * l1;
    }
  }

  private updateTendrils(dt: number, speedRatio: number, cosH: number, sinH: number): void {
    const damping = 0.88;
    const dtSq = dt * dt;
    const backAngle = this.heading + Math.PI;
    const perpX = -sinH;
    const perpY = cosH;

    const activeTendrils = this.getActiveTendrilCount();
    for (let t = 0; t < activeTendrils; t++) {
      const base = t * TENDRIL_NODES;
      const segLen = this.tendrilSegLen[t];
      const attachA = backAngle + this.tendrilAngleOffset[t];

      const rootX = this.abdX + Math.cos(attachA) * 3.2;
      const rootY = this.abdY + Math.sin(attachA) * 3.2;
      this.tendrilX[base] = rootX;
      this.tendrilY[base] = rootY;
      this.tendrilPrevX[base] = rootX;
      this.tendrilPrevY[base] = rootY;

      for (let n = 1; n < TENDRIL_NODES; n++) {
        const idx = base + n;
        const cx = this.tendrilX[idx];
        const cy = this.tendrilY[idx];
        const vx = (cx - this.tendrilPrevX[idx]) * damping;
        const vy = (cy - this.tendrilPrevY[idx]) * damping;
        this.tendrilPrevX[idx] = cx;
        this.tendrilPrevY[idx] = cy;

        const wave =
          Math.sin(this.time * (3.2 + t * 0.45) - n * 0.85 + t * 2.1) *
          (65 + speedRatio * 90);
        const driftX = -cosH * 28 + perpX * wave;
        const driftY = -sinH * 28 + perpY * wave;

        this.tendrilX[idx] = cx + vx + driftX * dtSq;
        this.tendrilY[idx] = cy + vy + driftY * dtSq;
      }

      for (let iter = 0; iter < 3; iter++) {
        this.tendrilX[base] = rootX;
        this.tendrilY[base] = rootY;
        for (let n = 0; n < TENDRIL_NODES - 1; n++) {
          const i0 = base + n;
          const i1 = base + n + 1;
          const dx = this.tendrilX[i1] - this.tendrilX[i0];
          const dy = this.tendrilY[i1] - this.tendrilY[i0];
          const d = Math.sqrt(dx * dx + dy * dy);
          if (d > 0.0001) {
            const diff = (d - segLen) / d;
            if (n === 0) {
              this.tendrilX[i1] -= dx * diff;
              this.tendrilY[i1] -= dy * diff;
            } else {
              this.tendrilX[i0] += dx * diff * 0.42;
              this.tendrilY[i0] += dy * diff * 0.42;
              this.tendrilX[i1] -= dx * diff * 0.58;
              this.tendrilY[i1] -= dy * diff * 0.58;
            }
          }
        }
      }
    }
  }

  private updateEyes(
    dt: number,
    input: TouchInput,
    speedRatio: number,
    cosH: number,
    sinH: number
  ): void {
    let targetX: number;
    let targetY: number;

    if (this.hasFocusTarget) {
      const dx = this.focusTargetX - this.x;
      const dy = this.focusTargetY - this.y;
      const d = Math.sqrt(dx * dx + dy * dy) || 1;
      targetX = (dx / d) * 3.4;
      targetY = (dy / d) * 3.4;
    } else if (input.active) {
      targetX = input.dirX * 3.1;
      targetY = input.dirY * 3.1;
    } else {
      targetX = cosH * (1.2 + speedRatio * 1.6);
      targetY = sinH * (1.2 + speedRatio * 1.6);
    }

    const lookBlend = 1 - Math.exp(-13 * dt);
    this.eyeLookX += (targetX - this.eyeLookX) * lookBlend;
    this.eyeLookY += (targetY - this.eyeLookY) * lookBlend;
    this.eyeDilate *= Math.exp(-4.2 * dt);

    if (this.blinkingState === 0) {
      this.blinkTimer -= dt;
      if (this.blinkTimer <= 0 && !this.hasFocusTarget) {
        this.blinkingState = 1;
      }
    } else if (this.blinkingState === 1) {
      this.blinkAmount += dt * 15;
      if (this.blinkAmount >= 1) {
        this.blinkAmount = 1;
        this.blinkingState = 2;
      }
    } else {
      this.blinkAmount -= dt * 8.5;
      if (this.blinkAmount <= 0) {
        this.blinkAmount = 0;
        this.blinkingState = 0;
        this.blinkTimer = this.rand() < 0.16 ? 0.16 : 2.1 + this.rand() * 3.6;
      }
    }

    const targetMicro = this.idleTimer > 0.85 || this.hasFocusTarget ? 1 : 0;
    const microSpeed = targetMicro === 1 ? 2.6 : 11.0;
    this.microEyeOpen += (targetMicro - this.microEyeOpen) * (1 - Math.exp(-microSpeed * dt));
  }
}
