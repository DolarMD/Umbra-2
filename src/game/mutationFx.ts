// Piscinas cero-GC y lógica de las mutaciones de área/energía del Lote 1:
// - Rayo negro (chain_bolt): arcos dentados en cadena desde impactos de proyectil
// - Descarga neural (neural_strike): arcos biomecánicos desde el vacío sobre grupos densos
// - Pulso de sombra (shadow_pulse): anillos rítmicos B&N de empuje y barrido

import { gameAudio } from './audio';
import { BOSS_PATROL, BOSS_ACTIVE, isBossWeakSpotSeg, getBossSegRadius, type ScarWormBoss } from './boss';
import { ENEMY_POOL_SIZE, SAT_PROJ_SPEED } from './constants';
import type { Creature } from './creature';
import type { CrawlMiniboss } from './miniboss';
import {
  getEnemyXpReward,
  STAIN_BLAST,
  STAIN_PUDDLE,
  type EnemyPool,
  type ProjectilePool,
  type StainPool,
} from './entities';

// Tablas de escalado nivel 0..5 en escala base 100 (cohesivas para barrido masivo)
export const CHAIN_JUMPS_TABLE = [0, 2, 3, 5, 7, 10] as const;
export const CHAIN_RANGE_TABLE = [0, 68, 82, 96, 112, 132] as const;
export const CHAIN_DMG_TABLE = [0, 75, 95, 120, 150, 190] as const;

export const NEURAL_COUNT_TABLE = [0, 1, 2, 3, 4, 5] as const;
export const NEURAL_COOLDOWN_TABLE = [0, 4.6, 4.1, 3.6, 3.1, 2.6] as const;
export const NEURAL_RADIUS_TABLE = [0, 30, 36, 42, 48, 56] as const;
export const NEURAL_DMG_TABLE = [0, 260, 340, 440, 560, 720] as const;

export const SHADOW_PULSE_COOLDOWN_TABLE = [0, 2.25, 1.85, 1.5, 1.2, 0.92] as const;
export const SHADOW_PULSE_RADIUS_TABLE = [0, 48, 62, 78, 96, 120] as const;
export const SHADOW_PULSE_DMG_TABLE = [0, 95, 135, 180, 235, 300] as const;
export const SHADOW_PULSE_KNOCK_TABLE = [0, 48, 62, 76, 92, 110] as const;

// Lote 2: Órbita cortante, Erupción de costillas, Fauces abisales
export const SAW_COUNT_TABLE = [0, 2, 3, 5, 7, 9] as const;
export const SAW_RADIUS_TABLE = [0, 34, 42, 52, 62, 74] as const;
export const SAW_SPEED_TABLE = [0, 2.8, 3.3, 3.9, 4.6, 5.4] as const;
export const SAW_DMG_TABLE = [0, 80, 105, 135, 175, 225] as const;
export const SAW_BLADE_R_TABLE = [0, 6.5, 7.5, 8.5, 9.8, 11.2] as const;

export const RIB_COOLDOWN_TABLE = [0, 3.2, 2.7, 2.2, 1.75, 1.35] as const;
export const RIB_RAYS_TABLE = [0, 1, 2, 3, 4, 6] as const;
export const RIB_SPIKES_PER_RAY_TABLE = [0, 5, 6, 7, 8, 10] as const;
export const RIB_SPIKE_R_TABLE = [0, 11, 12.5, 14, 16, 18] as const;
export const RIB_DMG_TABLE = [0, 220, 290, 370, 470, 600] as const;

export const MAW_COOLDOWN_TABLE = [0, 2.5, 2.1, 1.75, 1.4, 1.1] as const;
export const MAW_RANGE_TABLE = [0, 52, 64, 78, 92, 110] as const;
export const MAW_ARC_TABLE = [0, 1.05, 1.22, 1.4, 1.58, 1.82] as const;
export const MAW_DMG_TABLE = [0, 300, 410, 540, 700, 900] as const;
export const MAW_KNOCK_TABLE = [0, 92, 112, 132, 152, 175] as const;

// Lote 3: Agujero de tinta, Ojo centinela, Eco gemelo, Parásitos buscadores
export const VORTEX_COOLDOWN_TABLE = [0, 5.2, 4.6, 4.0, 3.4, 2.8] as const;
export const VORTEX_COUNT_TABLE = [0, 1, 1, 2, 2, 3] as const;
export const VORTEX_PULL_R_TABLE = [0, 62, 74, 88, 102, 118] as const;
export const VORTEX_DUR_TABLE = [0, 2.2, 2.5, 2.8, 3.1, 3.5] as const;
export const VORTEX_DMG_TABLE = [0, 320, 430, 560, 720, 920] as const;
export const VORTEX_DPS_TABLE = [0, 60, 85, 115, 150, 195] as const;

export const EYE_COUNT_TABLE = [0, 1, 2, 3, 4, 5] as const;
export const EYE_FIRE_CD_TABLE = [0, 1.35, 1.15, 0.95, 0.78, 0.62] as const;
export const EYE_RANGE_TABLE = [0, 115, 130, 145, 162, 180] as const;
export const EYE_DMG_TABLE = [0, 90, 115, 145, 180, 225] as const;
export const EYE_PIERCE_TABLE = [0, 0, 1, 1, 2, 3] as const;

export const ECHO_COUNT_TABLE = [0, 1, 1, 2, 2, 3] as const;
export const ECHO_FIRE_CD_TABLE = [0, 1.15, 0.92, 0.85, 0.68, 0.56] as const;
export const ECHO_SHOTS_TABLE = [0, 1, 2, 2, 3, 4] as const;
export const ECHO_DMG_TABLE = [0, 70, 90, 115, 145, 180] as const;

export const LARVA_CAP_TABLE = [0, 4, 7, 10, 14, 20] as const;
export const LARVA_SPAWN_CHANCE_TABLE = [0, 0.35, 0.5, 0.65, 0.8, 0.95] as const;
export const LARVA_DMG_TABLE = [0, 150, 200, 260, 330, 420] as const;
export const LARVA_BLAST_R_TABLE = [0, 18, 22, 26, 30, 36] as const;
export const LARVA_SPEED_TABLE = [0, 105, 118, 132, 148, 165] as const;
export const LARVA_CHAIN_CHANCE_TABLE = [0, 0, 0.25, 0.4, 0.55, 0.7] as const;

// Rueda del Bagua: radio visible, velocidad angular, daño periódico y pulso rítmico de empuje (no constante)
export const BAGUA_RADIUS_TABLE = [0, 38, 48, 59, 71, 84] as const;
export const BAGUA_SPEED_TABLE = [0, 0.52, 0.88, 1.32, 1.85, 2.5] as const;
export const BAGUA_DMG_TABLE = [0, 68, 98, 136, 184, 250] as const;
export const BAGUA_HIT_CD_TABLE = [0, 0.44, 0.38, 0.32, 0.27, 0.22] as const;
export const BAGUA_KNOCK_INTERVAL_TABLE = [0, 2.45, 2.15, 1.88, 1.62, 1.38] as const;
export const BAGUA_KNOCK_FORCE_TABLE = [0, 46, 56, 66, 78, 92] as const;
export const BAGUA_TRANSITION_DUR = 0.78;
export const BAGUA_FADE_OUT_DUR = 0.36;

export const CHAIN_ARC_POOL_SIZE = 72;
export const NEURAL_POOL_SIZE = 16;
export const SHADOW_WAVE_POOL_SIZE = 6;
export const MAX_SAW_BLADES = 9;
export const RIB_POOL_SIZE = 72;
export const MAW_POOL_SIZE = 4;
export const VORTEX_POOL_SIZE = 4;
export const MAX_SENTINEL_EYES = 5;
export const MAX_ECHOES = 3;
export const ECHO_HIST_LEN = 48;
export const LARVA_POOL_SIZE = 24;
export const LIGHT_RING_POOL_SIZE = 16;

const LIGHT_RING_OPEN_TIME = 0.14;
const LIGHT_RING_HOLD_TIME = 1.9;
const LIGHT_RING_SHRINK_TIME = 1.15;
const LIGHT_RING_DURATION = LIGHT_RING_OPEN_TIME + LIGHT_RING_HOLD_TIME + LIGHT_RING_SHRINK_TIME;

const NEURAL_TELEGRAPH_TIME = 0.34;
const NEURAL_FIRE_TIME = 0.28;
const NEURAL_OFF = 0;
const NEURAL_TELEGRAPH = 1;
const NEURAL_FIRE = 2;

const RIB_OFF = 0;
const RIB_WAITING = 1;
const RIB_UP = 2;
const RIB_UP_TIME = 0.42;
const RIB_STEP_DELAY = 0.042;
const RIB_SPACING = 18;

const MAW_OFF = 0;
const MAW_OPEN = 1;
const MAW_SNAP = 2;
const MAW_OPEN_TIME = 0.16;
const MAW_SNAP_TIME = 0.26;

const VORTEX_OFF = 0;
const VORTEX_ACTIVE = 1;
const VORTEX_POP = 2;
const VORTEX_POP_TIME = 0.28;

export class MutationFxPool {
  // 1. Arcos de Rayo negro
  readonly arcActive = new Uint8Array(CHAIN_ARC_POOL_SIZE);
  readonly arcX1 = new Float32Array(CHAIN_ARC_POOL_SIZE);
  readonly arcY1 = new Float32Array(CHAIN_ARC_POOL_SIZE);
  readonly arcX2 = new Float32Array(CHAIN_ARC_POOL_SIZE);
  readonly arcY2 = new Float32Array(CHAIN_ARC_POOL_SIZE);
  readonly arcLife = new Float32Array(CHAIN_ARC_POOL_SIZE);
  readonly arcMaxLife = new Float32Array(CHAIN_ARC_POOL_SIZE);
  readonly arcSeed = new Uint32Array(CHAIN_ARC_POOL_SIZE);
  private arcCursor = 0;
  activeArcCount = 0;

  // 2. Descargas neurales (0 = off, 1 = telegrafiado, 2 = impacto)
  readonly neuralState = new Uint8Array(NEURAL_POOL_SIZE);
  readonly neuralX = new Float32Array(NEURAL_POOL_SIZE);
  readonly neuralY = new Float32Array(NEURAL_POOL_SIZE);
  readonly neuralRadius = new Float32Array(NEURAL_POOL_SIZE);
  readonly neuralDmg = new Float32Array(NEURAL_POOL_SIZE);
  readonly neuralTimer = new Float32Array(NEURAL_POOL_SIZE);
  readonly neuralDuration = new Float32Array(NEURAL_POOL_SIZE);
  readonly neuralOriginOffsetX = new Float32Array(NEURAL_POOL_SIZE);
  readonly neuralSeed = new Uint32Array(NEURAL_POOL_SIZE);
  readonly neuralBossSeg = new Int16Array(NEURAL_POOL_SIZE);
  private neuralCooldown = 2.0;
  private neuralPendingCount = 0;
  private neuralStaggerTimer = 0;
  private neuralBatchIndex = 0;
  private neuralPendingRank = 0;
  activeNeuralCount = 0;

  // 3. Ondas de Pulso de sombra
  readonly waveActive = new Uint8Array(SHADOW_WAVE_POOL_SIZE);
  readonly waveX = new Float32Array(SHADOW_WAVE_POOL_SIZE);
  readonly waveY = new Float32Array(SHADOW_WAVE_POOL_SIZE);
  readonly waveRadius = new Float32Array(SHADOW_WAVE_POOL_SIZE);
  readonly waveMaxRadius = new Float32Array(SHADOW_WAVE_POOL_SIZE);
  readonly waveLife = new Float32Array(SHADOW_WAVE_POOL_SIZE);
  readonly waveMaxLife = new Float32Array(SHADOW_WAVE_POOL_SIZE);
  private pulseCooldown = 1.2;
  activeWaveCount = 0;

  // 4. Órbita cortante (cuchillas orbitales)
  sawAngle = 0;
  sawBladeCount = 0;
  sawBladeR = 6.5;
  readonly sawX = new Float32Array(MAX_SAW_BLADES);
  readonly sawY = new Float32Array(MAX_SAW_BLADES);
  private readonly sawEnemyLastHit = new Float32Array(ENEMY_POOL_SIZE);
  private sawBossCooldown = 0;

  // 5. Erupción de costillas (0 = off, 1 = esperando turno en la fila, 2 = brotando)
  readonly ribState = new Uint8Array(RIB_POOL_SIZE);
  readonly ribX = new Float32Array(RIB_POOL_SIZE);
  readonly ribY = new Float32Array(RIB_POOL_SIZE);
  readonly ribAng = new Float32Array(RIB_POOL_SIZE);
  readonly ribRadius = new Float32Array(RIB_POOL_SIZE);
  readonly ribDmg = new Float32Array(RIB_POOL_SIZE);
  readonly ribTimer = new Float32Array(RIB_POOL_SIZE);
  readonly ribDuration = new Float32Array(RIB_POOL_SIZE);
  readonly ribHeight = new Float32Array(RIB_POOL_SIZE);
  private ribCooldown = 1.6;
  private ribBossCooldown = 0;
  activeRibCount = 0;

  // 6. Fauces abisales (0 = off, 1 = abriendo, 2 = cerrando/mordiendo)
  readonly mawState = new Uint8Array(MAW_POOL_SIZE);
  readonly mawX = new Float32Array(MAW_POOL_SIZE);
  readonly mawY = new Float32Array(MAW_POOL_SIZE);
  readonly mawAng = new Float32Array(MAW_POOL_SIZE);
  readonly mawRange = new Float32Array(MAW_POOL_SIZE);
  readonly mawHalfArc = new Float32Array(MAW_POOL_SIZE);
  readonly mawDmg = new Float32Array(MAW_POOL_SIZE);
  readonly mawKnock = new Float32Array(MAW_POOL_SIZE);
  readonly mawTimer = new Float32Array(MAW_POOL_SIZE);
  readonly mawDuration = new Float32Array(MAW_POOL_SIZE);
  private mawCooldown = 1.4;
  activeMawCount = 0;

  // 7. Agujero de tinta (0 = off, 1 = succionando, 2 = implosión)
  readonly vortexState = new Uint8Array(VORTEX_POOL_SIZE);
  readonly vortexX = new Float32Array(VORTEX_POOL_SIZE);
  readonly vortexY = new Float32Array(VORTEX_POOL_SIZE);
  readonly vortexPullR = new Float32Array(VORTEX_POOL_SIZE);
  readonly vortexDmg = new Float32Array(VORTEX_POOL_SIZE);
  readonly vortexDps = new Float32Array(VORTEX_POOL_SIZE);
  readonly vortexTimer = new Float32Array(VORTEX_POOL_SIZE);
  readonly vortexDuration = new Float32Array(VORTEX_POOL_SIZE);
  readonly vortexTickCd = new Float32Array(VORTEX_POOL_SIZE);
  private vortexCooldown = 2.0;
  activeVortexCount = 0;

  // 8. Ojo centinela (ojos autónomos flotantes con órbita irregular separada)
  eyeActiveCount = 0;
  readonly eyeX = new Float32Array(MAX_SENTINEL_EYES);
  readonly eyeY = new Float32Array(MAX_SENTINEL_EYES);
  readonly eyeLookX = new Float32Array(MAX_SENTINEL_EYES);
  readonly eyeLookY = new Float32Array(MAX_SENTINEL_EYES);
  readonly eyeBlink = new Float32Array(MAX_SENTINEL_EYES);
  readonly eyeCooldown = new Float32Array(MAX_SENTINEL_EYES);
  private readonly eyeAngle = new Float32Array(MAX_SENTINEL_EYES);
  private readonly eyeSpeed = new Float32Array(MAX_SENTINEL_EYES);

  // 9. Eco gemelo (clon de sombra al flanco estilo Miya con destello blanco al disparar)
  echoActiveCount = 0;
  readonly echoX = new Float32Array(MAX_ECHOES);
  readonly echoY = new Float32Array(MAX_ECHOES);
  readonly echoHeading = new Float32Array(MAX_ECHOES);
  readonly echoTilt = new Float32Array(MAX_ECHOES);
  readonly echoFlash = new Float32Array(MAX_ECHOES);
  readonly echoCooldown = new Float32Array(MAX_ECHOES);
  private readonly echoOffSide = new Float32Array(MAX_ECHOES);
  private readonly echoOffFwd = new Float32Array(MAX_ECHOES);
  private readonly echoSideSign = new Int8Array(MAX_ECHOES);
  private echoInit = false;

  // 10. Parásitos buscadores (larvas negras que estallan en cadena)
  readonly larvaActive = new Uint8Array(LARVA_POOL_SIZE);
  readonly larvaX = new Float32Array(LARVA_POOL_SIZE);
  readonly larvaY = new Float32Array(LARVA_POOL_SIZE);
  readonly larvaVx = new Float32Array(LARVA_POOL_SIZE);
  readonly larvaVy = new Float32Array(LARVA_POOL_SIZE);
  readonly larvaLife = new Float32Array(LARVA_POOL_SIZE);
  readonly larvaPhase = new Float32Array(LARVA_POOL_SIZE);
  private larvaSpawnTimer = 1.6;
  activeLarvaCount = 0;

  // 11. Aros temporales de luz para descargas neurales fuera del aro principal
  readonly lightRingActive = new Uint8Array(LIGHT_RING_POOL_SIZE);
  readonly lightRingX = new Float32Array(LIGHT_RING_POOL_SIZE);
  readonly lightRingY = new Float32Array(LIGHT_RING_POOL_SIZE);
  readonly lightRingRadius = new Float32Array(LIGHT_RING_POOL_SIZE);
  readonly lightRingMaxRadius = new Float32Array(LIGHT_RING_POOL_SIZE);
  readonly lightRingAge = new Float32Array(LIGHT_RING_POOL_SIZE);
  readonly lightRingDuration = new Float32Array(LIGHT_RING_POOL_SIZE);
  activeLightRingCount = 0;

  // 12. Rueda del Bagua (1 sello ritual rotando + transición suave entre niveles + empuje rítmico)
  baguaRank = 0;
  baguaPrevRank = 0;
  baguaAngle = 0;
  baguaPrevAngle = 0;
  baguaRadius = 0;
  baguaPrevRadius = 0;
  baguaTransition = 1; // 0 -> 1 durante la evolución entre niveles
  baguaSpinBurst = 0;
  baguaPulseBurst = 0; // 1 -> 0 destello/latido visual cuando dispara el empuje periódico
  baguaPulseCrimson = false;
  baguaPulseWaveR = 0;
  baguaPulseWaveMaxR = 0;
  private baguaKnockTimer = 1.4;
  private baguaBossCooldown = 0;
  private baguaMbCooldown = 0;
  private readonly baguaEnemyLastHit = new Float32Array(ENEMY_POOL_SIZE);

  // Buffers temporales preasignados para cero GC en cadenas y búsqueda de clusters
  private readonly chainVisited = new Uint16Array(ENEMY_POOL_SIZE);
  private chainStamp = 1;
  private readonly pickedX = new Float32Array(NEURAL_POOL_SIZE);
  private readonly pickedY = new Float32Array(NEURAL_POOL_SIZE);
  private readonly candidateIdx = new Int16Array(64);
  private rngState = 0x7a2b5c9d;

  constructor() {
    this.neuralBossSeg.fill(-1);
    this.sawEnemyLastHit.fill(-10);
    this.baguaEnemyLastHit.fill(-10);
  }

  reset(): void {
    this.arcActive.fill(0);
    this.arcCursor = 0;
    this.activeArcCount = 0;

    this.neuralState.fill(NEURAL_OFF);
    this.neuralBossSeg.fill(-1);
    this.neuralCooldown = 2.0;
    this.neuralPendingCount = 0;
    this.neuralStaggerTimer = 0;
    this.neuralBatchIndex = 0;
    this.neuralPendingRank = 0;
    this.activeNeuralCount = 0;

    this.waveActive.fill(0);
    this.pulseCooldown = 1.2;
    this.activeWaveCount = 0;

    this.sawAngle = 0;
    this.sawBladeCount = 0;
    this.sawEnemyLastHit.fill(-10);
    this.sawBossCooldown = 0;

    this.ribState.fill(RIB_OFF);
    this.ribCooldown = 1.6;
    this.ribBossCooldown = 0;
    this.activeRibCount = 0;

    this.mawState.fill(MAW_OFF);
    this.mawCooldown = 1.4;
    this.activeMawCount = 0;

    this.vortexState.fill(VORTEX_OFF);
    this.vortexCooldown = 2.0;
    this.activeVortexCount = 0;

    this.eyeActiveCount = 0;
    this.eyeBlink.fill(0);
    this.eyeCooldown.fill(0.5);
    this.eyeAngle.fill(0);
    this.eyeSpeed.fill(0.7);

    this.echoActiveCount = 0;
    this.echoCooldown.fill(0.6);
    this.echoFlash.fill(0);
    this.echoTilt.fill(0);
    this.echoOffSide.fill(0);
    this.echoOffFwd.fill(0);
    this.echoSideSign.fill(1);
    this.echoInit = false;

    this.larvaActive.fill(0);
    this.larvaSpawnTimer = 1.6;
    this.activeLarvaCount = 0;

    this.lightRingActive.fill(0);
    this.lightRingRadius.fill(0);
    this.activeLightRingCount = 0;

    this.baguaRank = 0;
    this.baguaPrevRank = 0;
    this.baguaAngle = 0;
    this.baguaPrevAngle = 0;
    this.baguaRadius = 0;
    this.baguaPrevRadius = 0;
    this.baguaTransition = 1;
    this.baguaSpinBurst = 0;
    this.baguaPulseBurst = 0;
    this.baguaPulseCrimson = false;
    this.baguaPulseWaveR = 0;
    this.baguaPulseWaveMaxR = 0;
    this.baguaKnockTimer = 1.4;
    this.baguaBossCooldown = 0;
    this.baguaMbCooldown = 0;
    this.baguaEnemyLastHit.fill(-10);

    this.chainVisited.fill(0);
    this.chainStamp = 1;
  }

  private rand(): number {
    let s = this.rngState;
    s ^= s << 13;
    s ^= s >>> 17;
    s ^= s << 5;
    this.rngState = s >>> 0;
    return (this.rngState & 0x00ffffff) / 0x01000000;
  }

  private nextChainStamp(): number {
    this.chainStamp++;
    if (this.chainStamp >= 65500) {
      this.chainVisited.fill(0);
      this.chainStamp = 1;
    }
    return this.chainStamp;
  }

  private spawnArc(x1: number, y1: number, x2: number, y2: number, life = 0.2): void {
    const idx = this.arcCursor;
    this.arcCursor = (this.arcCursor + 1) % CHAIN_ARC_POOL_SIZE;
    this.arcActive[idx] = 1;
    this.arcX1[idx] = x1;
    this.arcY1[idx] = y1;
    this.arcX2[idx] = x2;
    this.arcY2[idx] = y2;
    this.arcLife[idx] = life;
    this.arcMaxLife[idx] = life;
    this.arcSeed[idx] = this.rngState = ((this.rngState * 1664525 + 1013904223) >>> 0);
  }

  private spawnWave(x: number, y: number, maxRadius: number): void {
    let slot = -1;
    let oldest = -1;
    let oldestLife = Infinity;
    for (let i = 0; i < SHADOW_WAVE_POOL_SIZE; i++) {
      if (this.waveActive[i] === 0) {
        slot = i;
        break;
      }
      if (this.waveLife[i] < oldestLife) {
        oldestLife = this.waveLife[i];
        oldest = i;
      }
    }
    const idx = slot !== -1 ? slot : oldest;
    this.waveActive[idx] = 1;
    this.waveX[idx] = x;
    this.waveY[idx] = y;
    this.waveRadius[idx] = 8;
    this.waveMaxRadius[idx] = maxRadius;
    this.waveLife[idx] = 0.34;
    this.waveMaxLife[idx] = 0.34;
  }

  private spawnLightRing(x: number, y: number, maxRadius: number): void {
    const mergeDist = Math.max(18, maxRadius * 0.55);
    const mergeDistSq = mergeDist * mergeDist;
    let slot = -1;
    let oldest = 0;
    let oldestAge = -1;
    for (let i = 0; i < LIGHT_RING_POOL_SIZE; i++) {
      if (this.lightRingActive[i] === 0) {
        if (slot === -1) slot = i;
        continue;
      }
      const dx = this.lightRingX[i] - x;
      const dy = this.lightRingY[i] - y;
      if (dx * dx + dy * dy <= mergeDistSq) {
        // Fusionar con el aro cercano para evitar 16 cortes stencil apilados en la misma zona
        this.lightRingX[i] = (this.lightRingX[i] + x) * 0.5;
        this.lightRingY[i] = (this.lightRingY[i] + y) * 0.5;
        if (maxRadius > this.lightRingMaxRadius[i]) {
          this.lightRingMaxRadius[i] = maxRadius;
        }
        this.lightRingAge[i] = Math.min(this.lightRingAge[i], 0.14);
        return;
      }
      if (this.lightRingAge[i] > oldestAge) {
        oldestAge = this.lightRingAge[i];
        oldest = i;
      }
    }
    const idx = slot !== -1 ? slot : oldest;
    this.lightRingActive[idx] = 1;
    this.lightRingX[idx] = x;
    this.lightRingY[idx] = y;
    this.lightRingRadius[idx] = 8;
    this.lightRingMaxRadius[idx] = maxRadius;
    this.lightRingAge[idx] = 0;
    this.lightRingDuration[idx] = LIGHT_RING_DURATION;
  }

  private damageBossDirect(
    boss: ScarWormBoss,
    segIdx: number,
    baseDmg: number,
    creature: Creature,
    stains: StainPool,
    onBossDefeat: () => void
  ): void {
    if (boss.state !== BOSS_PATROL && boss.state !== BOSS_ACTIVE) return;
    if (segIdx < 0) return;

    const weak = isBossWeakSpotSeg(segIdx);
    const dmg = baseDmg * (weak ? 2 : 1);
    boss.hp -= dmg;
    boss.hurtFlash = Math.max(boss.hurtFlash, 0.14);
    boss.hurtSeg = segIdx;
    const bx = boss.segX[segIdx];
    const by = boss.segY[segIdx];
    stains.spawn(bx, by, 0, 0, weak ? 11 : 7.5, STAIN_PUDDLE);

    if (boss.hp <= 0) {
      boss.forceDefeat(creature, stains, onBossDefeat);
    }
  }

  private minibossRef: CrawlMiniboss | null = null;
  private onMinibossDefeatRef: ((x: number, y: number) => void) | null = null;
  private sawMbCooldown = 0;
  private ribMbCooldown = 0;

  private damageMinibossIfHit(
    px: number,
    py: number,
    padR: number,
    dmg: number,
    stains: StainPool
  ): boolean {
    const mb = this.minibossRef;
    if (!mb || !mb.isAlive()) return false;
    if (!mb.findHit(px, py, padR)) return false;
    stains.spawn(px, py, 0, 0, 7.5, STAIN_PUDDLE);
    mb.damage(Math.max(1, Math.ceil(dmg * 0.5)), stains, this.onMinibossDefeatRef ?? undefined);
    return true;
  }

  // Dispara Rayo negro en cadena desde el punto de impacto de un proyectil
  triggerChainFromEnemy(
    rank: number,
    sourceEnemyIdx: number,
    originX: number,
    originY: number,
    enemies: EnemyPool,
    boss: ScarWormBoss,
    creature: Creature,
    stains: StainPool,
    onKill: (xp: number, x: number, y: number) => void,
    onBossDefeat: () => void
  ): void {
    if (rank <= 0) return;
    const idx = Math.min(CHAIN_JUMPS_TABLE.length - 1, rank);
    const maxJumps = CHAIN_JUMPS_TABLE[idx];
    const range = CHAIN_RANGE_TABLE[idx] * creature.getAreaMul();
    const rangeSq = range * range;
    const baseDmg = CHAIN_DMG_TABLE[idx];

    const stamp = this.nextChainStamp();
    if (sourceEnemyIdx >= 0 && sourceEnemyIdx < enemies.capacity) {
      this.chainVisited[sourceEnemyIdx] = stamp;
    }

    let curX = originX;
    let curY = originY;
    let hitBossAlready = false;

    for (let jump = 0; jump < maxJumps; jump++) {
      let bestEnemy = -1;
      let bestDistSq = rangeSq;

      for (let e = 0; e < enemies.capacity; e++) {
        if (enemies.active[e] === 0 || enemies.state[e] === 1) continue;
        if (this.chainVisited[e] === stamp) continue;
        const dx = enemies.x[e] - curX;
        const dy = enemies.y[e] - curY;
        const dSq = dx * dx + dy * dy;
        if (dSq < bestDistSq) {
          bestDistSq = dSq;
          bestEnemy = e;
        }
      }

      if (bestEnemy !== -1) {
        this.chainVisited[bestEnemy] = stamp;
        const tx = enemies.x[bestEnemy];
        const ty = enemies.y[bestEnemy];
        const dx = tx - curX;
        const dy = ty - curY;
        const d = Math.sqrt(dx * dx + dy * dy) || 1;
        const nx = dx / d;
        const ny = dy / d;

        this.spawnArc(curX, curY, tx, ty, 0.19);
        const killed = enemies.damage(bestEnemy, creature.rollDamage(baseDmg), nx * 0.65, ny * 0.65);
        stains.spawn(tx, ty, nx, ny, killed ? 6.5 : 3.2, STAIN_PUDDLE);
        creature.particles.spawn(tx, ty, nx * 18, ny * 18, 0.2, 1.05);
        if (killed) {
          onKill(getEnemyXpReward(enemies.kind[bestEnemy]), tx, ty);
        }
        curX = tx;
        curY = ty;
        continue;
      }

      // Si ya no hay otro enemigo cerca, intentar saltar al Coloso (priorizando punto débil)
      if (!hitBossAlready && (boss.state === BOSS_PATROL || boss.state === BOSS_ACTIVE)) {
        const seg = boss.findTargetSegment(curX, curY, range);
        if (seg !== -1) {
          hitBossAlready = true;
          const bx = boss.segX[seg];
          const by = boss.segY[seg];
          this.spawnArc(curX, curY, bx, by, 0.22);
          this.damageBossDirect(boss, seg, creature.rollDamage(baseDmg), creature, stains, onBossDefeat);
          curX = bx;
          curY = by;
          continue;
        }
      }
      break;
    }
  }

  private spawnNextNeuralStrike(
    rank: number,
    batchIdx: number,
    creature: Creature,
    enemies: EnemyPool,
    boss: ScarWormBoss
  ): boolean {
    const idx = Math.min(NEURAL_RADIUS_TABLE.length - 1, rank);
    const radius = NEURAL_RADIUS_TABLE[idx] * creature.getAreaMul();
    const dmg = NEURAL_DMG_TABLE[idx];
    const searchR = creature.ringRadius + 52;
    const searchRSq = searchR * searchR;

    // Si el Coloso está en alcance, el primer arco de la tanda prioriza un segmento cercano
    if (batchIdx === 0 && (boss.state === BOSS_PATROL || boss.state === BOSS_ACTIVE)) {
      const seg = boss.findTargetSegment(creature.x, creature.y, creature.ringRadius + 95);
      if (seg !== -1) {
        this.spawnNeuralSlot(boss.segX[seg], boss.segY[seg], radius, dmg, seg);
        return true;
      }
    }

    // Recolectar muestra rápida de enemigos visibles para estimar densidad sin O(N^2) pesado
    let candCount = 0;
    const stride = enemies.activeCount > 180 ? 3 : enemies.activeCount > 90 ? 2 : 1;
    for (let e = 0; e < enemies.capacity && candCount < 64; e += stride) {
      if (enemies.active[e] === 0 || enemies.state[e] === 1) continue;
      const dx = enemies.x[e] - creature.x;
      const dy = enemies.y[e] - creature.y;
      if (dx * dx + dy * dy <= searchRSq) {
        this.candidateIdx[candCount++] = e;
      }
    }
    if (candCount === 0) return false;

    const minSepSq = Math.pow(radius * 0.9, 2);
    let bestX = 0;
    let bestY = 0;
    let bestScore = -1;

    const sampleTries = Math.min(candCount, 18);
    for (let t = 0; t < sampleTries; t++) {
      const ci = this.candidateIdx[(t + batchIdx * 5) % candCount];
      const cx = enemies.x[ci];
      const cy = enemies.y[ci];

      let tooClose = false;
      for (let p = 0; p < NEURAL_POOL_SIZE; p++) {
        if (this.neuralState[p] !== NEURAL_TELEGRAPH) continue;
        const dxp = cx - this.neuralX[p];
        const dyp = cy - this.neuralY[p];
        if (dxp * dxp + dyp * dyp < minSepSq) {
          tooClose = true;
          break;
        }
      }
      if (tooClose) continue;

      let score = 1;
      const rSq = radius * radius;
      for (let j = 0; j < candCount; j++) {
        const ej = this.candidateIdx[j];
        const dxn = enemies.x[ej] - cx;
        const dyn = enemies.y[ej] - cy;
        if (dxn * dxn + dyn * dyn <= rSq) score++;
      }
      if (score > bestScore) {
        bestScore = score;
        bestX = cx;
        bestY = cy;
      }
    }

    if (bestScore < 0) return false;
    this.spawnNeuralSlot(bestX, bestY, radius, dmg, -1);
    return true;
  }

  private spawnNeuralSlot(
    x: number,
    y: number,
    radius: number,
    dmg: number,
    bossSeg: number
  ): void {
    let slot = -1;
    for (let i = 0; i < NEURAL_POOL_SIZE; i++) {
      if (this.neuralState[i] === NEURAL_OFF) {
        slot = i;
        break;
      }
    }
    if (slot === -1) return;

    this.neuralState[slot] = NEURAL_TELEGRAPH;
    this.neuralX[slot] = x;
    this.neuralY[slot] = y;
    this.neuralRadius[slot] = radius;
    this.neuralDmg[slot] = dmg;
    this.neuralTimer[slot] = NEURAL_TELEGRAPH_TIME;
    this.neuralDuration[slot] = NEURAL_TELEGRAPH_TIME;
    this.neuralOriginOffsetX[slot] = (this.rand() - 0.5) * 90;
    this.neuralSeed[slot] = this.rngState = ((this.rngState * 1664525 + 1013904223) >>> 0);
    this.neuralBossSeg[slot] = bossSeg;
  }

  private triggerShadowPulse(
    rank: number,
    creature: Creature,
    enemies: EnemyPool,
    boss: ScarWormBoss,
    stains: StainPool,
    onKill: (xp: number, x: number, y: number) => void,
    onBossDefeat: () => void
  ): void {
    const idx = Math.min(SHADOW_PULSE_RADIUS_TABLE.length - 1, rank);
    const radius = SHADOW_PULSE_RADIUS_TABLE[idx] * creature.getAreaMul();
    const radiusSq = radius * radius;
    const dmg = creature.rollDamage(SHADOW_PULSE_DMG_TABLE[idx]);
    const knock = SHADOW_PULSE_KNOCK_TABLE[idx];

    this.spawnWave(creature.x, creature.y, radius);
    creature.shake = Math.max(creature.shake, 0.16 + rank * 0.05);

    for (let e = 0; e < enemies.capacity; e++) {
      if (enemies.active[e] === 0 || enemies.state[e] === 1) continue;
      const dx = enemies.x[e] - creature.x;
      const dy = enemies.y[e] - creature.y;
      const dSq = dx * dx + dy * dy;
      if (dSq > radiusSq || dSq < 0.01) continue;
      const d = Math.sqrt(dSq);
      const nx = dx / d;
      const ny = dy / d;
      const killed = enemies.damage(e, dmg, nx, ny);
      enemies.applyKnock(e, nx, ny, knock);
      enemies.hitCooldown[e] = Math.max(enemies.hitCooldown[e], 0.25);
      if (killed) {
        stains.spawn(enemies.x[e], enemies.y[e], nx, ny, 7.0, STAIN_PUDDLE);
        onKill(getEnemyXpReward(enemies.kind[e]), enemies.x[e], enemies.y[e]);
      }
    }

    if (boss.state === BOSS_PATROL || boss.state === BOSS_ACTIVE) {
      const seg = boss.findTargetSegment(creature.x, creature.y, radius);
      if (seg !== -1) {
        this.damageBossDirect(boss, seg, Math.max(1, Math.ceil(dmg * 0.5)), creature, stains, onBossDefeat);
      }
    }
    this.damageMinibossIfHit(creature.x, creature.y, radius, dmg, stains);
  }

  onEnemyKilled(rank: number, x: number, y: number): void {
    if (rank <= 0) return;
    const idx = Math.min(LARVA_CAP_TABLE.length - 1, rank);
    if (this.activeLarvaCount >= LARVA_CAP_TABLE[idx]) return;
    if (this.rand() > LARVA_SPAWN_CHANCE_TABLE[idx]) return;
    this.spawnLarva(x, y, this.rand() * Math.PI * 2);
  }

  private spawnLarva(x: number, y: number, ang: number): void {
    let slot = -1;
    for (let i = 0; i < LARVA_POOL_SIZE; i++) {
      if (this.larvaActive[i] === 0) {
        slot = i;
        break;
      }
    }
    if (slot === -1) return;
    this.larvaActive[slot] = 1;
    this.larvaX[slot] = x;
    this.larvaY[slot] = y;
    this.larvaVx[slot] = Math.cos(ang) * 48;
    this.larvaVy[slot] = Math.sin(ang) * 48;
    this.larvaLife[slot] = 4.2;
    this.larvaPhase[slot] = this.rand() * Math.PI * 2;
    this.activeLarvaCount++;
  }

  update(
    dt: number,
    creature: Creature,
    enemies: EnemyPool,
    boss: ScarWormBoss,
    stains: StainPool,
    onKill: (xp: number, x: number, y: number) => void,
    onBossDefeat: () => void,
    projectiles?: ProjectilePool,
    miniboss?: CrawlMiniboss,
    onMinibossDefeat?: (x: number, y: number) => void
  ): void {
    this.minibossRef = miniboss ?? null;
    this.onMinibossDefeatRef = onMinibossDefeat ?? null;
    if (this.sawMbCooldown > 0) this.sawMbCooldown -= dt;
    if (this.ribMbCooldown > 0) this.ribMbCooldown -= dt;
    // 1. Actualizar arcos de Rayo negro
    let aCount = 0;
    for (let i = 0; i < CHAIN_ARC_POOL_SIZE; i++) {
      if (this.arcActive[i] === 0) continue;
      this.arcLife[i] -= dt;
      if (this.arcLife[i] <= 0) {
        this.arcActive[i] = 0;
      } else {
        aCount++;
      }
    }
    this.activeArcCount = aCount;

    // 2. Programar y escalonar Descargas neurales (cadencia individual, nunca todas a la vez)
    if (creature.neuralStrikeRank > 0) {
      if (this.neuralPendingCount > 0) {
        this.neuralStaggerTimer -= dt;
        if (this.neuralStaggerTimer <= 0) {
          const spawned = this.spawnNextNeuralStrike(
            this.neuralPendingRank,
            this.neuralBatchIndex,
            creature,
            enemies,
            boss
          );
          if (spawned) {
            this.neuralPendingCount--;
            this.neuralBatchIndex++;
            this.neuralStaggerTimer = 0.30 + this.rand() * 0.08;
          } else {
            // Si no había blancos válidos separados ahora, reintenta en breve o cierra la tanda
            this.neuralPendingCount--;
            this.neuralStaggerTimer = 0.14;
          }
        }
      } else {
        this.neuralCooldown -= dt;
        if (this.neuralCooldown <= 0) {
          const idx = Math.min(NEURAL_COOLDOWN_TABLE.length - 1, creature.neuralStrikeRank);
          this.neuralCooldown = NEURAL_COOLDOWN_TABLE[idx] * creature.getCdrMul();
          this.neuralPendingRank = creature.neuralStrikeRank;
          this.neuralPendingCount = NEURAL_COUNT_TABLE[idx];
          this.neuralBatchIndex = 0;
          this.neuralStaggerTimer = 0;
        }
      }
    }

    let nCount = 0;
    for (let i = 0; i < NEURAL_POOL_SIZE; i++) {
      const st = this.neuralState[i];
      if (st === NEURAL_OFF) continue;
      nCount++;
      this.neuralTimer[i] -= dt;

      // Si apunta a un segmento del Coloso, seguirlo suavemente durante el telegrafiado
      if (st === NEURAL_TELEGRAPH && this.neuralBossSeg[i] >= 0 && (boss.state === BOSS_PATROL || boss.state === BOSS_ACTIVE)) {
        const seg = this.neuralBossSeg[i];
        this.neuralX[i] = boss.segX[seg];
        this.neuralY[i] = boss.segY[seg];
      }

      if (st === NEURAL_TELEGRAPH && this.neuralTimer[i] <= 0) {
        // Impacto masivo de descarga neural
        const bx = this.neuralX[i];
        const by = this.neuralY[i];
        const r = this.neuralRadius[i];
        const rSq = r * r;
        const dmg = creature.rollDamage(this.neuralDmg[i]);

        this.neuralState[i] = NEURAL_FIRE;
        this.neuralTimer[i] = NEURAL_FIRE_TIME;
        this.neuralDuration[i] = NEURAL_FIRE_TIME;

        stains.spawn(bx, by, 0, 0, Math.min(20, r * 0.34), STAIN_BLAST);
        creature.pulses.spawn(bx, by, 6, r * 0.95);
        creature.shake = Math.max(creature.shake, 0.55);

        // Si el rayo cae cerca o fuera del borde del aro principal, abre un aro de luz temporal
        const dxRing = bx - creature.camX;
        const dyRing = by - creature.camY;
        const ringDist = Math.sqrt(dxRing * dxRing + dyRing * dyRing);
        if (ringDist > creature.ringRadius - r * 0.25) {
          this.spawnLightRing(bx, by, Math.max(24, Math.min(58, r * 0.92)));
        }

        for (let k = 0; k < 10; k++) {
          const a = (k / 10) * Math.PI * 2 + this.rand() * 0.35;
          const spd = 26 + this.rand() * 38;
          creature.particles.spawn(bx, by, Math.cos(a) * spd, Math.sin(a) * spd, 0.3, k < 4 ? 1.55 : 1.0);
        }

        for (let e = 0; e < enemies.capacity; e++) {
          if (enemies.active[e] === 0 || enemies.state[e] === 1) continue;
          const dx = enemies.x[e] - bx;
          const dy = enemies.y[e] - by;
          const dSq = dx * dx + dy * dy;
          if (dSq > rSq) continue;
          const d = Math.sqrt(Math.max(dSq, 0.01));
          const nx = dx / d;
          const ny = dy / d;
          const killed = enemies.damage(e, dmg, nx, ny);
          if (killed) {
            onKill(getEnemyXpReward(enemies.kind[e]), enemies.x[e], enemies.y[e]);
          }
        }

        if (boss.state === BOSS_PATROL || boss.state === BOSS_ACTIVE) {
          const seg = this.neuralBossSeg[i] >= 0 ? this.neuralBossSeg[i] : boss.findTargetSegment(bx, by, r);
          if (seg !== -1) {
            const dxB = boss.segX[seg] - bx;
            const dyB = boss.segY[seg] - by;
            const reach = r + getBossSegRadius(seg);
            if (dxB * dxB + dyB * dyB <= reach * reach) {
              this.damageBossDirect(boss, seg, dmg, creature, stains, onBossDefeat);
            }
          }
        }
        this.damageMinibossIfHit(bx, by, r, dmg, stains);
      } else if (st === NEURAL_FIRE && this.neuralTimer[i] <= 0) {
        this.neuralState[i] = NEURAL_OFF;
        this.neuralBossSeg[i] = -1;
        nCount--;
      }
    }
    this.activeNeuralCount = nCount;

    // 2b. Actualizar aros temporales de luz de descargas neurales
    let lrCount = 0;
    for (let i = 0; i < LIGHT_RING_POOL_SIZE; i++) {
      if (this.lightRingActive[i] === 0) continue;
      const age = this.lightRingAge[i] + dt;
      const dur = this.lightRingDuration[i];
      if (age >= dur) {
        this.lightRingActive[i] = 0;
        this.lightRingRadius[i] = 0;
        continue;
      }
      this.lightRingAge[i] = age;
      const maxR = this.lightRingMaxRadius[i];
      if (age < LIGHT_RING_OPEN_TIME) {
        const u = age / LIGHT_RING_OPEN_TIME;
        const eased = 1 - (1 - u) * (1 - u);
        this.lightRingRadius[i] = 8 + (maxR - 8) * eased;
      } else if (age < LIGHT_RING_OPEN_TIME + LIGHT_RING_HOLD_TIME) {
        this.lightRingRadius[i] = maxR;
      } else {
        const u = (age - LIGHT_RING_OPEN_TIME - LIGHT_RING_HOLD_TIME) / LIGHT_RING_SHRINK_TIME;
        const eased = u * u;
        this.lightRingRadius[i] = maxR * Math.max(0, 1 - eased);
      }
      lrCount++;
    }
    this.activeLightRingCount = lrCount;

    // 3. Programar y actualizar Pulso de sombra
    if (creature.shadowPulseRank > 0) {
      this.pulseCooldown -= dt;
      if (this.pulseCooldown <= 0) {
        const idx = Math.min(SHADOW_PULSE_COOLDOWN_TABLE.length - 1, creature.shadowPulseRank);
        this.pulseCooldown = SHADOW_PULSE_COOLDOWN_TABLE[idx] * creature.getCdrMul();
        this.triggerShadowPulse(
          creature.shadowPulseRank,
          creature,
          enemies,
          boss,
          stains,
          onKill,
          onBossDefeat
        );
      }
    }

    let wCount = 0;
    for (let i = 0; i < SHADOW_WAVE_POOL_SIZE; i++) {
      if (this.waveActive[i] === 0) continue;
      this.waveLife[i] -= dt;
      if (this.waveLife[i] <= 0) {
        this.waveActive[i] = 0;
      } else {
        const u = 1 - this.waveLife[i] / Math.max(0.01, this.waveMaxLife[i]);
        const eased = 1 - (1 - u) * (1 - u);
        this.waveRadius[i] = 8 + (this.waveMaxRadius[i] - 8) * eased;
        wCount++;
      }
    }
    this.activeWaveCount = wCount;

    // 4. Órbita cortante
    this.updateSawOrbit(dt, creature, enemies, boss, stains, onKill, onBossDefeat);

    // 5. Erupción de costillas
    this.updateRibEruption(dt, creature, enemies, boss, stains, onKill, onBossDefeat);

    // 6. Fauces abisales
    this.updateAbyssMaw(dt, creature, enemies, boss, stains, onKill, onBossDefeat);

    // 7. Agujero de tinta (Lote 3)
    this.updateInkVortex(dt, creature, enemies, boss, stains, onKill, onBossDefeat);

    // 8-9. Ojo centinela y Eco gemelo (Lote 3)
    if (projectiles) {
      this.updateSentinelEyes(dt, creature, enemies, boss, projectiles);
      this.updateTwinEchoes(dt, creature, enemies, boss, projectiles);
    }

    // 10. Parásitos buscadores (Lote 3)
    this.updateSeekerLarvae(dt, creature, enemies, boss, stains, onKill, onBossDefeat);

    // 11. Rueda del Bagua (sello ritual giratorio con transición fluida y empuje rítmico)
    this.updateBaguaWheel(dt, creature, enemies, boss, stains, onKill, onBossDefeat);
  }

  private updateSawOrbit(
    dt: number,
    creature: Creature,
    enemies: EnemyPool,
    boss: ScarWormBoss,
    stains: StainPool,
    onKill: (xp: number, x: number, y: number) => void,
    onBossDefeat: () => void
  ): void {
    const rank = creature.sawOrbitRank;
    if (rank <= 0) {
      this.sawBladeCount = 0;
      return;
    }

    const idx = Math.min(SAW_COUNT_TABLE.length - 1, rank);
    const areaMul = creature.getAreaMul();
    const count = SAW_COUNT_TABLE[idx];
    const orbitR = SAW_RADIUS_TABLE[idx] * (1 + (areaMul - 1) * 0.45);
    const speed = SAW_SPEED_TABLE[idx];
    const baseDmg = SAW_DMG_TABLE[idx];
    const bladeR = SAW_BLADE_R_TABLE[idx] * areaMul;

    this.sawBladeCount = count;
    this.sawBladeR = bladeR;
    this.sawAngle += speed * dt;
    if (this.sawBossCooldown > 0) this.sawBossCooldown -= dt;

    const twoPi = Math.PI * 2;
    for (let b = 0; b < count; b++) {
      const a = this.sawAngle + (b / count) * twoPi;
      this.sawX[b] = creature.x + Math.cos(a) * orbitR;
      this.sawY[b] = creature.y + Math.sin(a) * orbitR;
    }

    // Filtro rápido radial alrededor de Umbra antes de chequear cada cuchilla
    const outerR = orbitR + bladeR + 12;
    const innerR = Math.max(0, orbitR - bladeR - 12);
    const outerRSq = outerR * outerR;
    const innerRSq = innerR * innerR;
    const now = creature.time;

    for (let e = 0; e < enemies.capacity; e++) {
      if (enemies.active[e] === 0 || enemies.state[e] === 1) continue;
      if (now - this.sawEnemyLastHit[e] < 0.25) continue;

      const edx = enemies.x[e] - creature.x;
      const edy = enemies.y[e] - creature.y;
      const dRingSq = edx * edx + edy * edy;
      if (dRingSq > outerRSq || dRingSq < innerRSq) continue;

      const hitR = bladeR + enemies.radius[e];
      const hitRSq = hitR * hitR;
      const ex = enemies.x[e];
      const ey = enemies.y[e];
      for (let b = 0; b < count; b++) {
        const bx = ex - this.sawX[b];
        const by = ey - this.sawY[b];
        if (bx * bx + by * by <= hitRSq) {
          this.sawEnemyLastHit[e] = now;
          const d = Math.sqrt(Math.max(dRingSq, 0.01));
          const nx = edx / d;
          const ny = edy / d;
          // Arrastre tangencial suave de la órbita (sin muro radial de rechazo)
          const tx = -ny;
          const ty = nx;
          const killed = enemies.damage(e, creature.rollDamage(baseDmg), nx, ny);
          enemies.applyKnock(e, tx, ty, 32);
          stains.spawn(ex, ey, nx, ny, killed ? 6.8 : 3.4, STAIN_PUDDLE);
          creature.particles.spawn(ex, ey, (nx + tx) * 26, (ny + ty) * 26, 0.2, 1.05);
          if (killed) {
            onKill(getEnemyXpReward(enemies.kind[e]), ex, ey);
          }
          break;
        }
      }
    }

    if (this.sawBossCooldown <= 0 && (boss.state === BOSS_PATROL || boss.state === BOSS_ACTIVE)) {
      for (let b = 0; b < count; b++) {
        const seg = boss.findTargetSegment(this.sawX[b], this.sawY[b], bladeR + 4);
        if (seg !== -1) {
          this.sawBossCooldown = 0.3;
          this.damageBossDirect(boss, seg, creature.rollDamage(baseDmg), creature, stains, onBossDefeat);
          break;
        }
      }
    }

    if (this.sawMbCooldown <= 0 && this.minibossRef && this.minibossRef.isAlive()) {
      for (let b = 0; b < count; b++) {
        if (this.damageMinibossIfHit(this.sawX[b], this.sawY[b], bladeR + 4, creature.rollDamage(baseDmg), stains)) {
          this.sawMbCooldown = 0.28;
          break;
        }
      }
    }
  }

  private scheduleRibEruption(rank: number, creature: Creature, enemies: EnemyPool, boss: ScarWormBoss): void {
    const idx = Math.min(RIB_RAYS_TABLE.length - 1, rank);
    const rays = RIB_RAYS_TABLE[idx];
    const perRay = RIB_SPIKES_PER_RAY_TABLE[idx];
    const spikeR = RIB_SPIKE_R_TABLE[idx] * creature.getAreaMul();
    const dmg = RIB_DMG_TABLE[idx];

    // Orientar el primer rayo hacia el enemigo/jefe más cercano (o la dirección de marcha)
    let baseAng = creature.heading;
    let bestDSq = 180 * 180;
    let found = false;
    for (let e = 0; e < enemies.capacity; e++) {
      if (enemies.active[e] === 0 || enemies.state[e] === 1) continue;
      const dx = enemies.x[e] - creature.x;
      const dy = enemies.y[e] - creature.y;
      const dSq = dx * dx + dy * dy;
      if (dSq > 100 && dSq < bestDSq) {
        bestDSq = dSq;
        baseAng = Math.atan2(dy, dx);
        found = true;
      }
    }
    if (!found && (boss.state === BOSS_PATROL || boss.state === BOSS_ACTIVE)) {
      const seg = boss.findTargetSegment(creature.x, creature.y, creature.ringRadius + 90);
      if (seg !== -1) {
        baseAng = Math.atan2(boss.segY[seg] - creature.y, boss.segX[seg] - creature.x);
      }
    }

    let cursor = 0;
    for (let r = 0; r < rays; r++) {
      const ang = baseAng + (r / rays) * Math.PI * 2;
      const dx = Math.cos(ang);
      const dy = Math.sin(ang);
      for (let s = 0; s < perRay; s++) {
        while (cursor < RIB_POOL_SIZE && this.ribState[cursor] !== RIB_OFF) cursor++;
        if (cursor >= RIB_POOL_SIZE) return;
        const dist = 24 + s * RIB_SPACING;
        this.ribState[cursor] = RIB_WAITING;
        this.ribX[cursor] = creature.x + dx * dist;
        this.ribY[cursor] = creature.y + dy * dist;
        this.ribAng[cursor] = ang;
        this.ribRadius[cursor] = spikeR;
        this.ribDmg[cursor] = dmg;
        this.ribTimer[cursor] = s * RIB_STEP_DELAY + 0.02;
        this.ribDuration[cursor] = RIB_UP_TIME;
        this.ribHeight[cursor] = 14 + (s & 1) * 4 + rank * 1.4;
        cursor++;
      }
    }
  }

  private updateRibEruption(
    dt: number,
    creature: Creature,
    enemies: EnemyPool,
    boss: ScarWormBoss,
    stains: StainPool,
    onKill: (xp: number, x: number, y: number) => void,
    onBossDefeat: () => void
  ): void {
    if (this.ribBossCooldown > 0) this.ribBossCooldown -= dt;

    if (creature.ribEruptionRank > 0) {
      this.ribCooldown -= dt;
      if (this.ribCooldown <= 0) {
        const idx = Math.min(RIB_COOLDOWN_TABLE.length - 1, creature.ribEruptionRank);
        this.ribCooldown = RIB_COOLDOWN_TABLE[idx] * creature.getCdrMul();
        this.scheduleRibEruption(creature.ribEruptionRank, creature, enemies, boss);
      }
    }

    let rCount = 0;
    for (let i = 0; i < RIB_POOL_SIZE; i++) {
      const st = this.ribState[i];
      if (st === RIB_OFF) continue;
      rCount++;
      this.ribTimer[i] -= dt;

      if (st === RIB_WAITING && this.ribTimer[i] <= 0) {
        const sx = this.ribX[i];
        const sy = this.ribY[i];
        const r = this.ribRadius[i];
        const rSq = r * r;
        const dmg = creature.rollDamage(this.ribDmg[i]);

        this.ribState[i] = RIB_UP;
        this.ribTimer[i] = RIB_UP_TIME;
        this.ribDuration[i] = RIB_UP_TIME;
        stains.spawn(sx, sy, Math.cos(this.ribAng[i]), Math.sin(this.ribAng[i]), 6.2, STAIN_PUDDLE);
        creature.shake = Math.max(creature.shake, 0.14);

        for (let k = 0; k < 3; k++) {
          const a = this.ribAng[i] + (this.rand() - 0.5) * 1.4;
          creature.particles.spawn(sx, sy, Math.cos(a) * 28, Math.sin(a) * 28, 0.24, 1.15);
        }

        for (let e = 0; e < enemies.capacity; e++) {
          if (enemies.active[e] === 0 || enemies.state[e] === 1) continue;
          const dx = enemies.x[e] - sx;
          const dy = enemies.y[e] - sy;
          const dSq = dx * dx + dy * dy;
          if (dSq > rSq) continue;
          const d = Math.sqrt(Math.max(dSq, 0.01));
          const nx = dx / d;
          const ny = dy / d;
          const killed = enemies.damage(e, dmg, nx, ny);
          if (killed) {
            onKill(getEnemyXpReward(enemies.kind[e]), enemies.x[e], enemies.y[e]);
          }
        }

        if (this.ribBossCooldown <= 0 && (boss.state === BOSS_PATROL || boss.state === BOSS_ACTIVE)) {
          const seg = boss.findTargetSegment(sx, sy, r);
          if (seg !== -1) {
            this.ribBossCooldown = 0.22;
            this.damageBossDirect(boss, seg, dmg, creature, stains, onBossDefeat);
          }
        }
        if (this.ribMbCooldown <= 0 && this.damageMinibossIfHit(sx, sy, r, dmg, stains)) {
          this.ribMbCooldown = 0.22;
        }
      } else if (st === RIB_UP && this.ribTimer[i] <= 0) {
        this.ribState[i] = RIB_OFF;
        rCount--;
      }
    }
    this.activeRibCount = rCount;
  }

  private spawnMaw(creature: Creature, rank: number, angOffset: number): void {
    let slot = -1;
    for (let i = 0; i < MAW_POOL_SIZE; i++) {
      if (this.mawState[i] === MAW_OFF) {
        slot = i;
        break;
      }
    }
    if (slot === -1) return;

    const idx = Math.min(MAW_RANGE_TABLE.length - 1, rank);
    this.mawState[slot] = MAW_OPEN;
    this.mawX[slot] = creature.x;
    this.mawY[slot] = creature.y;
    this.mawAng[slot] = Math.atan2(creature.prevMoveDirY, creature.prevMoveDirX) + angOffset;
    this.mawRange[slot] = MAW_RANGE_TABLE[idx] * creature.getAreaMul();
    this.mawHalfArc[slot] = Math.min(1.95, MAW_ARC_TABLE[idx]);
    this.mawDmg[slot] = MAW_DMG_TABLE[idx];
    this.mawKnock[slot] = MAW_KNOCK_TABLE[idx];
    this.mawTimer[slot] = MAW_OPEN_TIME;
    this.mawDuration[slot] = MAW_OPEN_TIME;
  }

  private updateAbyssMaw(
    dt: number,
    creature: Creature,
    enemies: EnemyPool,
    boss: ScarWormBoss,
    stains: StainPool,
    onKill: (xp: number, x: number, y: number) => void,
    onBossDefeat: () => void
  ): void {
    if (creature.abyssMawRank > 0) {
      this.mawCooldown -= dt;
      if (this.mawCooldown <= 0) {
        const rank = creature.abyssMawRank;
        const idx = Math.min(MAW_COOLDOWN_TABLE.length - 1, rank);
        this.mawCooldown = MAW_COOLDOWN_TABLE[idx] * creature.getCdrMul();
        this.spawnMaw(creature, rank, 0);
        if (rank >= 5) {
          this.spawnMaw(creature, rank, Math.PI);
        }
      }
    }

    let mCount = 0;
    for (let i = 0; i < MAW_POOL_SIZE; i++) {
      const st = this.mawState[i];
      if (st === MAW_OFF) continue;
      mCount++;

      // Seguir ligeramente al jugador mientras abre las fauces
      if (st === MAW_OPEN) {
        this.mawX[i] = creature.x;
        this.mawY[i] = creature.y;
      }

      this.mawTimer[i] -= dt;
      if (st === MAW_OPEN && this.mawTimer[i] <= 0) {
        // ¡Mordisco cerrado!
        this.mawState[i] = MAW_SNAP;
        this.mawTimer[i] = MAW_SNAP_TIME;
        this.mawDuration[i] = MAW_SNAP_TIME;

        const mx = this.mawX[i];
        const my = this.mawY[i];
        const ang = this.mawAng[i];
        const dirX = Math.cos(ang);
        const dirY = Math.sin(ang);
        const range = this.mawRange[i];
        const rangeSq = range * range;
        const minDot = Math.cos(this.mawHalfArc[i]);
        const dmg = creature.rollDamage(this.mawDmg[i]);

        const midX = mx + dirX * (range * 0.56);
        const midY = my + dirY * (range * 0.56);
        stains.spawn(midX, midY, dirX, dirY, Math.min(18, range * 0.22), STAIN_BLAST);
        creature.shake = Math.max(creature.shake, 0.42);

        for (let k = 0; k < 10; k++) {
          const sa = ang + (this.rand() - 0.5) * this.mawHalfArc[i] * 1.4;
          const spd = 28 + this.rand() * 44;
          creature.particles.spawn(midX, midY, Math.cos(sa) * spd, Math.sin(sa) * spd, 0.26, 1.4);
        }

        for (let e = 0; e < enemies.capacity; e++) {
          if (enemies.active[e] === 0 || enemies.state[e] === 1) continue;
          const dx = enemies.x[e] - mx;
          const dy = enemies.y[e] - my;
          const dSq = dx * dx + dy * dy;
          if (dSq > rangeSq || dSq < 0.01) continue;
          const d = Math.sqrt(dSq);
          const nx = dx / d;
          const ny = dy / d;
          const dot = nx * dirX + ny * dirY;
          if (dot < minDot && d > 18) continue;

          const killed = enemies.damage(e, dmg, nx, ny);
          enemies.hitCooldown[e] = Math.max(enemies.hitCooldown[e], 0.25);
          if (killed) {
            onKill(getEnemyXpReward(enemies.kind[e]), enemies.x[e], enemies.y[e]);
          }
        }

        if (boss.state === BOSS_PATROL || boss.state === BOSS_ACTIVE) {
          const seg = boss.findTargetSegment(midX, midY, range * 0.6);
          if (seg !== -1) {
            this.damageBossDirect(boss, seg, dmg, creature, stains, onBossDefeat);
          }
        }
        this.damageMinibossIfHit(midX, midY, range * 0.6, dmg, stains);
      } else if (st === MAW_SNAP && this.mawTimer[i] <= 0) {
        this.mawState[i] = MAW_OFF;
        mCount--;
      }
    }
    this.activeMawCount = mCount;
  }

  private scheduleInkVortices(
    rank: number,
    creature: Creature,
    enemies: EnemyPool,
    boss: ScarWormBoss
  ): void {
    const idx = Math.min(VORTEX_COUNT_TABLE.length - 1, rank);
    const desired = VORTEX_COUNT_TABLE[idx];
    const pullR = VORTEX_PULL_R_TABLE[idx] * creature.getAreaMul();
    const dur = VORTEX_DUR_TABLE[idx];
    const dmg = VORTEX_DMG_TABLE[idx];
    const dps = VORTEX_DPS_TABLE[idx];
    const searchRSq = Math.pow(creature.ringRadius + 55, 2);

    let candCount = 0;
    const stride = enemies.activeCount > 180 ? 3 : enemies.activeCount > 90 ? 2 : 1;
    for (let e = 0; e < enemies.capacity && candCount < 64; e += stride) {
      if (enemies.active[e] === 0 || enemies.state[e] === 1) continue;
      const dx = enemies.x[e] - creature.x;
      const dy = enemies.y[e] - creature.y;
      if (dx * dx + dy * dy <= searchRSq) {
        this.candidateIdx[candCount++] = e;
      }
    }

    let spawned = 0;
    for (let s = 0; s < desired; s++) {
      let slot = -1;
      for (let i = 0; i < VORTEX_POOL_SIZE; i++) {
        if (this.vortexState[i] === VORTEX_OFF) {
          slot = i;
          break;
        }
      }
      if (slot === -1) break;

      let tx = creature.x + Math.cos(creature.heading + s * 2.1) * 58;
      let ty = creature.y + Math.sin(creature.heading + s * 2.1) * 58;
      if (s === 0 && candCount === 0 && (boss.state === BOSS_PATROL || boss.state === BOSS_ACTIVE)) {
        const seg = boss.findTargetSegment(creature.x, creature.y, creature.ringRadius + 90);
        if (seg !== -1) {
          tx = boss.segX[seg];
          ty = boss.segY[seg];
        }
      } else if (candCount > 0) {
        const ci = this.candidateIdx[(Math.floor(this.rand() * candCount) + s * 7) % candCount];
        tx = enemies.x[ci];
        ty = enemies.y[ci];
      }

      this.vortexState[slot] = VORTEX_ACTIVE;
      this.vortexX[slot] = tx;
      this.vortexY[slot] = ty;
      this.vortexPullR[slot] = pullR;
      this.vortexDmg[slot] = dmg;
      this.vortexDps[slot] = dps;
      this.vortexTimer[slot] = dur;
      this.vortexDuration[slot] = dur;
      this.vortexTickCd[slot] = 0.42;
      spawned++;
    }
    void spawned;
  }

  private updateInkVortex(
    dt: number,
    creature: Creature,
    enemies: EnemyPool,
    boss: ScarWormBoss,
    stains: StainPool,
    onKill: (xp: number, x: number, y: number) => void,
    onBossDefeat: () => void
  ): void {
    if (creature.inkVortexRank > 0) {
      this.vortexCooldown -= dt;
      if (this.vortexCooldown <= 0) {
        const idx = Math.min(VORTEX_COOLDOWN_TABLE.length - 1, creature.inkVortexRank);
        this.vortexCooldown = VORTEX_COOLDOWN_TABLE[idx] * creature.getCdrMul();
        this.scheduleInkVortices(creature.inkVortexRank, creature, enemies, boss);
      }
    }

    let vCount = 0;
    for (let i = 0; i < VORTEX_POOL_SIZE; i++) {
      const st = this.vortexState[i];
      if (st === VORTEX_OFF) continue;
      vCount++;
      this.vortexTimer[i] -= dt;

      if (st === VORTEX_ACTIVE) {
        const vx = this.vortexX[i];
        const vy = this.vortexY[i];
        const pullR = this.vortexPullR[i];
        const pullRSq = pullR * pullR;
        const doTick = this.vortexTickCd[i] <= 0;
        this.vortexTickCd[i] = doTick ? 0.48 : this.vortexTickCd[i] - dt;
        const dps = doTick ? creature.rollDamage(this.vortexDps[i]) : 0;

        for (let e = 0; e < enemies.capacity; e++) {
          if (enemies.active[e] === 0 || enemies.state[e] === 1) continue;
          const dx = vx - enemies.x[e];
          const dy = vy - enemies.y[e];
          const dSq = dx * dx + dy * dy;
          if (dSq > pullRSq || dSq < 1.0) continue;
          const d = Math.sqrt(dSq);
          const nx = dx / d;
          const ny = dy / d;
          const falloff = 0.45 + 0.55 * (1 - d / pullR);
          const pull = (180 + falloff * 165) * dt * enemies.getKnockResist(e);
          // Succión + leve remolino tangencial
          enemies.vx[e] += (nx - ny * 0.35) * pull;
          enemies.vy[e] += (ny + nx * 0.35) * pull;

          if (doTick && d < pullR * 0.58) {
            const killed = enemies.damage(e, dps, nx * 0.2, ny * 0.2);
            if (killed) {
              onKill(getEnemyXpReward(enemies.kind[e]), enemies.x[e], enemies.y[e]);
            }
          }
        }

        if (doTick && (boss.state === BOSS_PATROL || boss.state === BOSS_ACTIVE)) {
          const seg = boss.findTargetSegment(vx, vy, pullR * 0.65);
          if (seg !== -1) {
            this.damageBossDirect(boss, seg, dps, creature, stains, onBossDefeat);
          }
        }
        if (doTick) {
          this.damageMinibossIfHit(vx, vy, pullR * 0.65, dps, stains);
        }

        if (this.vortexTimer[i] <= 0) {
          // Implosión aplastante al colapsar
          this.vortexState[i] = VORTEX_POP;
          this.vortexTimer[i] = VORTEX_POP_TIME;
          this.vortexDuration[i] = VORTEX_POP_TIME;
          const blastR = pullR * 0.72;
          const blastRSq = blastR * blastR;
          const dmg = creature.rollDamage(this.vortexDmg[i]);
          stains.spawn(vx, vy, 0, 0, Math.min(22, pullR * 0.26), STAIN_BLAST);
          creature.pulses.spawn(vx, vy, 6, blastR);
          creature.shake = Math.max(creature.shake, 0.5);

          for (let k = 0; k < 12; k++) {
            const a = (k / 12) * Math.PI * 2;
            creature.particles.spawn(vx, vy, Math.cos(a) * 34, Math.sin(a) * 34, 0.3, 1.45);
          }

          for (let e = 0; e < enemies.capacity; e++) {
            if (enemies.active[e] === 0 || enemies.state[e] === 1) continue;
            const dx = enemies.x[e] - vx;
            const dy = enemies.y[e] - vy;
            const dSq = dx * dx + dy * dy;
            if (dSq > blastRSq) continue;
            const d = Math.sqrt(Math.max(dSq, 0.01));
            const nx = dx / d;
            const ny = dy / d;
            const killed = enemies.damage(e, dmg, nx, ny);
            if (killed) {
              onKill(getEnemyXpReward(enemies.kind[e]), enemies.x[e], enemies.y[e]);
            }
          }

          if (boss.state === BOSS_PATROL || boss.state === BOSS_ACTIVE) {
            const seg = boss.findTargetSegment(vx, vy, blastR);
            if (seg !== -1) {
              this.damageBossDirect(boss, seg, dmg, creature, stains, onBossDefeat);
            }
          }
          this.damageMinibossIfHit(vx, vy, blastR, dmg, stains);
        }
      } else if (st === VORTEX_POP && this.vortexTimer[i] <= 0) {
        this.vortexState[i] = VORTEX_OFF;
        vCount--;
      }
    }
    this.activeVortexCount = vCount;
  }

  private updateSentinelEyes(
    dt: number,
    creature: Creature,
    enemies: EnemyPool,
    boss: ScarWormBoss,
    projectiles: ProjectilePool
  ): void {
    const rank = creature.sentinelEyeRank;
    if (rank <= 0) {
      this.eyeActiveCount = 0;
      return;
    }

    const idx = Math.min(EYE_COUNT_TABLE.length - 1, rank);
    const count = EYE_COUNT_TABLE[idx];
    const fireCd = EYE_FIRE_CD_TABLE[idx] * creature.getCdrMul();
    const range = EYE_RANGE_TABLE[idx] * creature.getAreaMul();
    const rangeSq = range * range;
    const baseDmg = EYE_DMG_TABLE[idx];
    const pierce = EYE_PIERCE_TABLE[idx];

    const hasSaw = creature.sawOrbitRank > 0;
    const sawIdx = Math.min(SAW_RADIUS_TABLE.length - 1, creature.sawOrbitRank);
    const sawR = hasSaw ? SAW_RADIUS_TABLE[sawIdx] : 0;
    const sawBlobR = hasSaw ? SAW_BLADE_R_TABLE[sawIdx] : 0;
    // Banda orbital claramente separada de los satélites internos (~8–16px) y de Órbita cortante
    const baseOrbitR = hasSaw
      ? Math.min(Math.max(sawR + sawBlobR + 18, 56), Math.max(sawR + sawBlobR + 13, creature.ringRadius - 14))
      : 34 + rank * 2.4;

    if (this.eyeActiveCount < count) {
      for (let i = this.eyeActiveCount; i < count; i++) {
        const a = (i / count) * Math.PI * 2 + (this.rand() - 0.5) * 0.7;
        this.eyeAngle[i] = a;
        this.eyeSpeed[i] = (i % 2 === 0 ? 1 : -1) * (0.48 + this.rand() * 0.55);
        this.eyeX[i] = creature.x + Math.cos(a) * baseOrbitR;
        this.eyeY[i] = creature.y + Math.sin(a) * baseOrbitR;
        this.eyeCooldown[i] = 0.3 + i * 0.18;
      }
    }
    this.eyeActiveCount = count;

    const blend = 1 - Math.exp(-4.0 * dt);
    const minInnerR = hasSaw ? sawR + sawBlobR + 12 : 24;
    const sawClearR = sawBlobR + 13;
    const sawClearRSq = sawClearR * sawClearR;
    const t = creature.time;

    for (let i = 0; i < count; i++) {
      // Movimiento irregular: velocidad angular variable, pausas/acelerones y deriva radial desfasada
      const paceMod = 0.55 + Math.sin(t * (0.85 + i * 0.27) + i * 2.4) * 0.65;
      const flutter = Math.sin(t * (2.6 + i * 0.41) + i * 1.7) * 0.45;
      this.eyeAngle[i] += (this.eyeSpeed[i] * paceMod + flutter) * dt;

      const radWave =
        Math.sin(t * (1.15 + i * 0.33) + i * 2.1) * (hasSaw ? 6.5 : 9.5) +
        Math.cos(t * (2.3 + i * 0.51) + i * 3.7) * 3.5;
      const targetR = Math.max(minInnerR, baseOrbitR + radWave);
      const jitterX = Math.sin(t * (3.1 + i * 0.63) + i * 4.1) * 4.0;
      const jitterY = Math.cos(t * (2.7 + i * 0.49) + i * 1.3) * 4.5;

      let tx = creature.x + Math.cos(this.eyeAngle[i]) * targetR + jitterX;
      let ty = creature.y + Math.sin(this.eyeAngle[i]) * targetR + jitterY;

      // Garantizar separación extra respecto a las masas viscosas de Órbita cortante
      if (hasSaw && this.sawBladeCount > 0) {
        for (let b = 0; b < this.sawBladeCount; b++) {
          const sx = tx - this.sawX[b];
          const sy = ty - this.sawY[b];
          const dSq = sx * sx + sy * sy;
          if (dSq < sawClearRSq) {
            const d = Math.sqrt(dSq) || 0.001;
            tx = this.sawX[b] + (sx / d) * sawClearR;
            ty = this.sawY[b] + (sy / d) * sawClearR;
          }
        }
      }

      this.eyeX[i] += (tx - this.eyeX[i]) * blend;
      this.eyeY[i] += (ty - this.eyeY[i]) * blend;

      if (this.eyeBlink[i] > 0) this.eyeBlink[i] = Math.max(0, this.eyeBlink[i] - dt * 5.2);
      if (this.eyeCooldown[i] > 0) this.eyeCooldown[i] -= dt;

      // Buscar objetivo más cercano (o punto débil del Coloso en rango)
      const ex = this.eyeX[i];
      const ey = this.eyeY[i];
      let targetX = ex + Math.cos(creature.heading);
      let targetY = ey + Math.sin(creature.heading);
      let found = false;

      if (boss.state === BOSS_PATROL || boss.state === BOSS_ACTIVE) {
        const seg = boss.findTargetSegment(ex, ey, range);
        if (seg !== -1 && isBossWeakSpotSeg(seg)) {
          targetX = boss.segX[seg];
          targetY = boss.segY[seg];
          found = true;
        }
      }
      if (!found) {
        let bestDSq = rangeSq;
        for (let e = 0; e < enemies.capacity; e++) {
          if (enemies.active[e] === 0 || enemies.state[e] === 1) continue;
          const dx = enemies.x[e] - ex;
          const dy = enemies.y[e] - ey;
          const dSq = dx * dx + dy * dy;
          if (dSq < bestDSq) {
            bestDSq = dSq;
            targetX = enemies.x[e];
            targetY = enemies.y[e];
            found = true;
          }
        }
      }
      if (!found && (boss.state === BOSS_PATROL || boss.state === BOSS_ACTIVE)) {
        const seg = boss.findTargetSegment(ex, ey, range);
        if (seg !== -1) {
          targetX = boss.segX[seg];
          targetY = boss.segY[seg];
          found = true;
        }
      }

      const dx = targetX - ex;
      const dy = targetY - ey;
      const d = Math.sqrt(dx * dx + dy * dy) || 1;
      const nx = dx / d;
      const ny = dy / d;
      this.eyeLookX[i] = nx;
      this.eyeLookY[i] = ny;

      if (found && this.eyeCooldown[i] <= 0) {
        this.eyeCooldown[i] = fireCd;
        this.eyeBlink[i] = 1.0;
        projectiles.spawn(
          ex + nx * 4,
          ey + ny * 4,
          nx * (SAT_PROJ_SPEED * 1.18),
          ny * (SAT_PROJ_SPEED * 1.18),
          1.15 + (creature.transcended ? 0.16 : 0),
          2.2 + (creature.transcended ? 0.6 : 0),
          pierce,
          creature.rollDamage(baseDmg),
          rank >= 4 ? 1 : 0,
          0,
          creature.transcended ? 1 : 0
        );
        gameAudio.playShoot(1, 0.42, creature.transcended);
      }
    }
  }

  private updateTwinEchoes(
    dt: number,
    creature: Creature,
    enemies: EnemyPool,
    boss: ScarWormBoss,
    projectiles: ProjectilePool
  ): void {
    const rank = creature.twinEchoRank;
    if (rank <= 0) {
      this.echoActiveCount = 0;
      this.echoInit = false;
      this.echoFlash.fill(0);
      return;
    }

    const idx = Math.min(ECHO_COUNT_TABLE.length - 1, rank);
    const count = ECHO_COUNT_TABLE[idx];
    const fireCd = ECHO_FIRE_CD_TABLE[idx] * creature.getCdrMul();
    const shots = ECHO_SHOTS_TABLE[idx];
    const baseDmg = ECHO_DMG_TABLE[idx];

    const h = creature.heading;
    const fwdX = Math.cos(h);
    const fwdY = Math.sin(h);
    const sideX = -fwdY;
    const sideY = fwdX;

    const blend = 1 - Math.exp(-16 * dt);
    const range = creature.getSatFireRange() + 28;
    const rangeSq = range * range;

    // Clones muy pegados a Umbra que varían de lado, altura y ángulo en cada disparo
    for (let i = 0; i < count; i++) {
      if (!this.echoInit || i >= this.echoActiveCount) {
        const initSign = (i & 1) === 0 ? 1 : -1;
        this.echoSideSign[i] = initSign;
        this.echoOffSide[i] = initSign * (7.0 + this.rand() * 3.8);
        this.echoOffFwd[i] = (this.rand() - 0.5) * 10.0;
        this.echoX[i] = creature.x + sideX * this.echoOffSide[i] + fwdX * this.echoOffFwd[i];
        this.echoY[i] = creature.y + sideY * this.echoOffSide[i] + fwdY * this.echoOffFwd[i];
        this.echoFlash[i] = 0;
      } else {
        const tx = creature.x + sideX * this.echoOffSide[i] + fwdX * this.echoOffFwd[i];
        const ty = creature.y + sideY * this.echoOffSide[i] + fwdY * this.echoOffFwd[i];
        this.echoX[i] += (tx - this.echoX[i]) * blend;
        this.echoY[i] += (ty - this.echoY[i]) * blend;
      }

      if (this.echoFlash[i] > 0) {
        this.echoFlash[i] = Math.max(0, this.echoFlash[i] - dt * 4.0);
      }

      this.echoHeading[i] = h;
      this.echoTilt[i] = this.echoSideSign[i] * (0.14 + this.echoFlash[i] * 0.1);

      this.echoCooldown[i] -= dt;
      if (this.echoCooldown[i] > 0) continue;

      let targetX = 0;
      let targetY = 0;
      let bestDSq = rangeSq;
      let found = false;
      const searchX = creature.x;
      const searchY = creature.y;
      for (let e = 0; e < enemies.capacity; e++) {
        if (enemies.active[e] === 0 || enemies.state[e] === 1) continue;
        const dx = enemies.x[e] - searchX;
        const dy = enemies.y[e] - searchY;
        const dSq = dx * dx + dy * dy;
        if (dSq < bestDSq) {
          bestDSq = dSq;
          targetX = enemies.x[e];
          targetY = enemies.y[e];
          found = true;
        }
      }
      if (!found && (boss.state === BOSS_PATROL || boss.state === BOSS_ACTIVE)) {
        const seg = boss.findTargetSegment(searchX, searchY, range);
        if (seg !== -1) {
          targetX = boss.segX[seg];
          targetY = boss.segY[seg];
          found = true;
        }
      }
      if (!found) continue;

      // Reubicar el eco cerca de Umbra (alternando lado/arriba/abajo) en el instante del disparo
      const prevSign = this.echoSideSign[i] || 1;
      const nextSign = this.rand() < 0.72 ? -prevSign : prevSign;
      const flankDist = 6.5 + this.rand() * 4.5; // Siempre muy cerca (6.5–11 px)
      const fwdOff = (this.rand() - 0.5) * 12.0; // Varía arriba/abajo/adelante/atrás
      this.echoSideSign[i] = nextSign;
      this.echoOffSide[i] = nextSign * flankDist;
      this.echoOffFwd[i] = fwdOff;
      const ex = creature.x + sideX * this.echoOffSide[i] + fwdX * fwdOff;
      const ey = creature.y + sideY * this.echoOffSide[i] + fwdY * fwdOff;
      this.echoX[i] = ex;
      this.echoY[i] = ey;
      this.echoTilt[i] = nextSign * 0.24;

      this.echoCooldown[i] = fireCd;
      this.echoFlash[i] = 1.0; // Flashazo blanco al disparar
      const baseAng = Math.atan2(targetY - ey, targetX - ex);
      const step = shots > 1 ? 0.18 : 0;
      const projSpd = creature.getSatProjSpeed();
      for (let s = 0; s < shots; s++) {
        const a = baseAng + (s - (shots - 1) * 0.5) * step;
        projectiles.spawn(
          ex + Math.cos(a) * 5,
          ey + Math.sin(a) * 5,
          Math.cos(a) * projSpd,
          Math.sin(a) * projSpd,
          1.05 + (creature.transcended ? 0.16 : 0),
          2.05 + (creature.transcended ? 0.6 : 0),
          0,
          creature.rollDamage(baseDmg),
          0,
          0.11,
          creature.transcended ? 1 : 0
        );
      }
      gameAudio.playShoot(shots, 0.56, creature.transcended);
    }
    this.echoActiveCount = count;
    this.echoInit = true;
  }

  private updateSeekerLarvae(
    dt: number,
    creature: Creature,
    enemies: EnemyPool,
    boss: ScarWormBoss,
    stains: StainPool,
    onKill: (xp: number, x: number, y: number) => void,
    onBossDefeat: () => void
  ): void {
    const rank = creature.seekerLarvaeRank;
    if (rank > 0) {
      const idx = Math.min(LARVA_CAP_TABLE.length - 1, rank);
      const cap = LARVA_CAP_TABLE[idx];
      this.larvaSpawnTimer -= dt;
      if (this.larvaSpawnTimer <= 0 && this.activeLarvaCount < cap) {
        this.larvaSpawnTimer = Math.max(0.65, 1.8 - rank * 0.2) * creature.getCdrMul();
        this.spawnLarva(creature.x, creature.y, creature.heading + (this.rand() - 0.5) * 1.8);
      }
    }

    const rIdx = Math.min(LARVA_DMG_TABLE.length - 1, Math.max(1, rank));
    const baseDmg = LARVA_DMG_TABLE[rIdx];
    const blastR = LARVA_BLAST_R_TABLE[rIdx] * creature.getAreaMul();
    const blastRSq = blastR * blastR;
    const speed = LARVA_SPEED_TABLE[rIdx];
    const chainChance = LARVA_CHAIN_CHANCE_TABLE[rIdx];
    const cap = LARVA_CAP_TABLE[rIdx];
    const seekRSq = 165 * 165;

    let lCount = 0;
    for (let i = 0; i < LARVA_POOL_SIZE; i++) {
      if (this.larvaActive[i] === 0) continue;
      this.larvaLife[i] -= dt;
      if (this.larvaLife[i] <= 0) {
        this.larvaActive[i] = 0;
        continue;
      }

      lCount++;
      this.larvaPhase[i] += dt * 16;
      const lx = this.larvaX[i];
      const ly = this.larvaY[i];

      // Buscar objetivo más cercano
      let bestE = -1;
      let bestDSq = seekRSq;
      let tx = creature.x;
      let ty = creature.y;
      let hitBossSeg = -1;

      for (let e = 0; e < enemies.capacity; e++) {
        if (enemies.active[e] === 0 || enemies.state[e] === 1) continue;
        const dx = enemies.x[e] - lx;
        const dy = enemies.y[e] - ly;
        const dSq = dx * dx + dy * dy;
        if (dSq < bestDSq) {
          bestDSq = dSq;
          bestE = e;
          tx = enemies.x[e];
          ty = enemies.y[e];
        }
      }

      if (bestE === -1 && (boss.state === BOSS_PATROL || boss.state === BOSS_ACTIVE)) {
        const seg = boss.findTargetSegment(lx, ly, 165);
        if (seg !== -1) {
          tx = boss.segX[seg];
          ty = boss.segY[seg];
          hitBossSeg = seg;
        }
      }

      const dx = tx - lx;
      const dy = ty - ly;
      const d = Math.sqrt(dx * dx + dy * dy) || 1;
      const dirX = dx / d;
      const dirY = dy / d;
      const wiggle = Math.sin(this.larvaPhase[i]) * 0.45;
      const steerX = dirX - dirY * wiggle;
      const steerY = dirY + dirX * wiggle;
      const sLen = Math.sqrt(steerX * steerX + steerY * steerY) || 1;

      this.larvaVx[i] += ((steerX / sLen) * speed - this.larvaVx[i]) * (1 - Math.exp(-8 * dt));
      this.larvaVy[i] += ((steerY / sLen) * speed - this.larvaVy[i]) * (1 - Math.exp(-8 * dt));
      const nxPos = lx + this.larvaVx[i] * dt;
      const nyPos = ly + this.larvaVy[i] * dt;
      this.larvaX[i] = nxPos;
      this.larvaY[i] = nyPos;

      // Comprobar detonación al contacto con enemigo o segmento del Coloso
      let detonate = false;
      if (bestE !== -1 && d <= enemies.radius[bestE] + 5.5) {
        detonate = true;
      } else if (hitBossSeg !== -1 && d <= getBossSegRadius(hitBossSeg) + 5) {
        detonate = true;
      }

      if (detonate) {
        this.larvaActive[i] = 0;
        lCount--;
        stains.spawn(nxPos, nyPos, dirX, dirY, Math.min(12, blastR * 0.36), STAIN_PUDDLE);
        creature.pulses.spawn(nxPos, nyPos, 3, blastR * 0.85);
        for (let k = 0; k < 5; k++) {
          const a = (k / 5) * Math.PI * 2 + this.rand() * 0.6;
          creature.particles.spawn(nxPos, nyPos, Math.cos(a) * 26, Math.sin(a) * 26, 0.22, 1.05);
        }

        const dmg = creature.rollDamage(baseDmg);
        let killedAny = false;
        for (let e = 0; e < enemies.capacity; e++) {
          if (enemies.active[e] === 0 || enemies.state[e] === 1) continue;
          const edx = enemies.x[e] - nxPos;
          const edy = enemies.y[e] - nyPos;
          const dSq = edx * edx + edy * edy;
          if (dSq > blastRSq) continue;
          const ed = Math.sqrt(Math.max(dSq, 0.01));
          const enx = edx / ed;
          const eny = edy / ed;
          const killed = enemies.damage(e, dmg, enx, eny);
          if (killed) {
            killedAny = true;
            onKill(getEnemyXpReward(enemies.kind[e]), enemies.x[e], enemies.y[e]);
          }
        }

        if (hitBossSeg !== -1 && (boss.state === BOSS_PATROL || boss.state === BOSS_ACTIVE)) {
          this.damageBossDirect(boss, hitBossSeg, dmg, creature, stains, onBossDefeat);
        }
        this.damageMinibossIfHit(nxPos, nyPos, blastR, dmg, stains);

        if (killedAny && chainChance > 0 && lCount < cap && this.rand() < chainChance) {
          this.spawnLarva(nxPos, nyPos, Math.atan2(dirY, dirX) + (this.rand() - 0.5) * 1.4);
          lCount++;
        }
      }
    }
    this.activeLarvaCount = lCount;
  }

  private updateBaguaWheel(
    dt: number,
    creature: Creature,
    enemies: EnemyPool,
    boss: ScarWormBoss,
    stains: StainPool,
    onKill: (xp: number, x: number, y: number) => void,
    onBossDefeat: () => void
  ): void {
    const nextRank = Math.min(5, Math.max(0, creature.baguaWheelRank | 0));
    const areaMul = 1 + (creature.getAreaMul() - 1) * 0.45;

    // Detectar cualquier cambio de nivel (por elección normal o botón de prueba) para disparar la transición visual
    if (nextRank !== this.baguaRank) {
      this.baguaPrevRank = this.baguaRank;
      this.baguaPrevAngle = this.baguaAngle;
      this.baguaPrevRadius =
        this.baguaRadius > 0
          ? this.baguaRadius
          : this.baguaPrevRank > 0
            ? BAGUA_RADIUS_TABLE[this.baguaPrevRank] * areaMul
            : BAGUA_RADIUS_TABLE[nextRank] * areaMul * 0.72;
      this.baguaRank = nextRank;
      this.baguaTransition = 0;

      if (nextRank > 0) {
        this.baguaSpinBurst = this.baguaPrevRank === 0 ? 4.4 : 5.4;
        this.baguaKnockTimer = Math.min(this.baguaKnockTimer, 0.45);
        this.baguaPulseBurst = 1;
        this.baguaPulseCrimson = nextRank >= 5;
        this.baguaPulseWaveR = this.baguaPrevRadius * 0.65;
        this.baguaPulseWaveMaxR = BAGUA_RADIUS_TABLE[nextRank] * areaMul * 1.18;
      } else {
        this.baguaSpinBurst = 1.6;
        this.baguaPulseBurst = 0;
      }
    }

    if (this.baguaTransition < 1) {
      const dur = this.baguaRank > 0 ? BAGUA_TRANSITION_DUR : BAGUA_FADE_OUT_DUR;
      this.baguaTransition = Math.min(1, this.baguaTransition + dt / dur);
      if (this.baguaTransition >= 1) {
        this.baguaPrevRank = this.baguaRank;
      }
    }

    if (this.baguaPulseBurst > 0) {
      this.baguaPulseBurst = Math.max(0, this.baguaPulseBurst - dt / 0.46);
      const pU = 1 - this.baguaPulseBurst;
      const easeOut = 1 - (1 - pU) * (1 - pU);
      this.baguaPulseWaveR =
        this.baguaPulseWaveMaxR * (0.42 + 0.58 * easeOut);
    }

    if (this.baguaSpinBurst > 0.001) {
      this.baguaSpinBurst *= Math.exp(-3.4 * dt);
      if (this.baguaSpinBurst < 0.01) this.baguaSpinBurst = 0;
    }

    if (this.baguaRank <= 0) {
      // Desvanecer giro residual si se apaga a nivel 0
      if (this.baguaTransition < 1) {
        this.baguaPrevAngle -= 0.45 * dt;
      } else {
        this.baguaRadius = 0;
      }
      return;
    }

    const idx = this.baguaRank;
    const targetR = BAGUA_RADIUS_TABLE[idx] * areaMul;
    const baseSpeed = BAGUA_SPEED_TABLE[idx];
    const baseDmg = BAGUA_DMG_TABLE[idx];
    const hitCd = BAGUA_HIT_CD_TABLE[idx];
    const knockInterval = BAGUA_KNOCK_INTERVAL_TABLE[idx] * creature.getCdrMul();
    const knockForce = BAGUA_KNOCK_FORCE_TABLE[idx];

    if (this.baguaRadius <= 0) {
      this.baguaRadius = targetR * 0.72;
    } else {
      const lerpK = 1 - Math.exp(-7.5 * dt);
      this.baguaRadius += (targetR - this.baguaRadius) * lerpK;
    }

    this.baguaAngle += (baseSpeed + this.baguaSpinBurst) * dt;
    if (this.baguaTransition < 1 && this.baguaPrevRank > 0) {
      this.baguaPrevAngle -= (0.28 + BAGUA_SPEED_TABLE[this.baguaPrevRank] * 0.32) * dt;
    }

    if (this.baguaBossCooldown > 0) this.baguaBossCooldown -= dt;
    if (this.baguaMbCooldown > 0) this.baguaMbCooldown -= dt;

    // Pulso rítmico no constante de empuje: los enemigos entran, reciben daño y solo cada ciclo se repelen
    let triggerKnock = false;
    this.baguaKnockTimer -= dt;
    if (this.baguaKnockTimer <= 0) {
      this.baguaKnockTimer = knockInterval;
      triggerKnock = true;
      this.baguaPulseBurst = 0.85;
      this.baguaPulseCrimson = idx >= 5;
      this.baguaPulseWaveR = this.baguaRadius * 0.52;
      this.baguaPulseWaveMaxR = targetR * 1.12;
    }

    const cx = creature.x;
    const cy = creature.y;
    const hitR = targetR;
    const now = creature.time;
    const pulseBonusDmg = triggerKnock && idx >= 5 ? Math.round(baseDmg * 0.65) : 0;

    for (let e = 0; e < enemies.capacity; e++) {
      if (enemies.active[e] === 0 || enemies.state[e] === 1) continue;
      const er = enemies.radius[e];
      const maxD = hitR + er;
      const edx = enemies.x[e] - cx;
      const edy = enemies.y[e] - cy;
      const dSq = edx * edx + edy * edy;
      if (dSq > maxD * maxD) continue;

      const canDamage = now - this.baguaEnemyLastHit[e] >= hitCd;
      if (!canDamage && !triggerKnock) continue;

      const d = Math.sqrt(Math.max(dSq, 0.01));
      const nx = edx / d;
      const ny = edy / d;

      if (canDamage || pulseBonusDmg > 0) {
        if (canDamage) this.baguaEnemyLastHit[e] = now;
        const hitDmg = canDamage ? baseDmg + pulseBonusDmg : pulseBonusDmg;
        const ex = enemies.x[e];
        const ey = enemies.y[e];
        const killed = enemies.damage(e, creature.rollDamage(hitDmg), nx, ny);
        if (killed) {
          stains.spawn(ex, ey, nx, ny, 5.4, STAIN_PUDDLE);
          creature.particles.spawn(ex, ey, nx * 24, ny * 24, 0.22, 1.0);
          onKill(getEnemyXpReward(enemies.kind[e]), ex, ey);
          continue;
        }
        // Solo un arrastre tangencial muy leve en el corte (sin empuje radial constante)
        if (canDamage) {
          enemies.applyKnock(e, -ny, nx, 6);
        }
      }

      if (triggerKnock) {
        enemies.applyKnock(e, nx, ny, knockForce);
        creature.particles.spawn(
          enemies.x[e],
          enemies.y[e],
          nx * 30,
          ny * 30,
          0.18,
          0.95
        );
      }
    }

    if (this.baguaBossCooldown <= 0 && (boss.state === BOSS_PATROL || boss.state === BOSS_ACTIVE)) {
      const seg = boss.findTargetSegment(cx, cy, hitR);
      if (seg !== -1) {
        this.baguaBossCooldown = 0.34;
        this.damageBossDirect(boss, seg, creature.rollDamage(baseDmg), creature, stains, onBossDefeat);
      }
    }

    if (this.baguaMbCooldown <= 0 && this.minibossRef && this.minibossRef.isAlive()) {
      if (this.damageMinibossIfHit(cx, cy, hitR, creature.rollDamage(baseDmg), stains)) {
        this.baguaMbCooldown = 0.34;
      }
    }
  }
}
