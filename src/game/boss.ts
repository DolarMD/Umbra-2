// Jefe colosal perimetral estilo Ghorm (Core Keeper) — Entidad blanca monocromática sin neón.
// - Patrulla de forma recta el perímetro circular de la Zona 1 (BOSS_TRACK_RADIUS) como una muralla viva.
// - Colisión sólida continua contra cada cápsula segmento–segmento: el jugador NO puede pasar por encima
//   ni atravesar el cuerpo del coloso (se desliza por el borde interior).
// - Ataca sin abandonar el anillo mediante rayos-trueno eléctricos largos que barren la arena desde sus
//   ramas interiores (haz único en barrido, pinza doble, tormenta triple bajo 50% de vida) y desove
//   localizado de enemigos de Zona 1 desde sus cavidades dentadas.

import { gameAudio } from './audio';
import {
  BOSS_MAX_HP,
  BOSS_SEGMENTS,
  BOSS_SEG_SPACING,
  BOSS_TRACK_RADIUS,
} from './constants';
import { Creature } from './creature';
import {
  ENEMY_SCRIB_SPIKE,
  ENEMY_SCRIB_TANGLE,
  ENEMY_SCRIB_WORM,
  EnemyPool,
  PreyPool,
  ProjectilePool,
  STAIN_DRAG,
  STAIN_PUDDLE,
  StainPool,
  VoidEyePool,
} from './entities';

export const BOSS_IDLE = 0;
export const BOSS_PATROL = 1;
export const BOSS_DEFEATED = 2;
export const BOSS_ACTIVE = 3; // Reservado para compatibilidad con el profiler

export type BossHitKind = 'body' | 'head' | 'laser';

export const BOSS_HEAD_RADIUS = 112;
export const BOSS_BODY_MAX_RADIUS = 104;
export const BOSS_TAIL_MIN_RADIUS = 38;

export const BOSS_MAX_LASERS = 6;
export const BOSS_LASER_OFF = 0;
export const BOSS_LASER_TELEGRAPH = 1;
export const BOSS_LASER_FIRE = 2;
export const BOSS_LASER_FADE = 3; // Fase de fractura en trozos de píxeles

export function getBossSegRadius(i: number): number {
  if (i <= 0) return BOSS_HEAD_RADIUS;
  const u = i / (BOSS_SEGMENTS - 1);
  if (u < 0.72) {
    // Muralla colosal y gruesa en casi todo el perímetro
    return BOSS_BODY_MAX_RADIUS - (u / 0.72) * 14;
  }
  // Cola afilándose suavemente hacia el final
  const t = (u - 0.72) / 0.28;
  return 90 - t * t * (90 - BOSS_TAIL_MIN_RADIUS);
}

export function isBossWeakSpotSeg(i: number): boolean {
  return i === 12 || i === 26 || i === 40 || i === 54 || i === 68 || i === 80;
}

const PATROL_SPEED = 78;
const PLAYER_SOLID_RADIUS = 9.5;

const BOLT_TELEGRAPH_TIME = 0.88;
const BOLT_FIRE_TIME = 0.72;
const BOLT_FRACTURE_TIME = 0.24;
const BOLT_LENGTH = 940; // Cruza toda la pantalla y se pierde en la oscuridad

export class ScarWormBoss {
  state = BOSS_PATROL;
  cycle = 1;

  // Destello monocromático breve al recibir provocación fuerte o caer
  flashAlpha = 0;
  flashPulse = 0;

  // Efectos de negativo y estallido blanco (leídos directamente por el shader en GPU)
  screenInvert = 0;
  screenWhiteout = 0;
  private negFlashTimer = 0;
  private negFlashCooldown = 0.65;
  deathSeqActive = 0;
  deathBlastDone = 0;
  transcendPauseTimer = 0;
  private deathSeqTimer = 0;
  private deathRewardPending = 0;
  private lastTrackedHp = BOSS_MAX_HP;

  // Salud
  hp = BOSS_MAX_HP;
  maxHp = BOSS_MAX_HP;
  hurtFlash = 0;
  hurtSeg = -1;
  private provoked = false;

  // Posición en el anillo perimetral
  readonly trackRadius = BOSS_TRACK_RADIUS;
  private trackAngle = -0.35; // Inicia en el cuadrante derecho-superior del perímetro
  private orbitDir = 1;

  // Temporizadores de ataques eléctricos y desove
  private laserCooldown = 1.5;
  private shedTimer = 5.2;
  private scorchTimer = 0;
  private attackPatternIdx = 0;

  // Pool fijo de rayos-trueno de barrido disparados desde las ramas interiores (cero GC)
  readonly laserState = new Uint8Array(BOSS_MAX_LASERS);
  readonly laserSeg = new Int16Array(BOSS_MAX_LASERS);
  readonly laserOriginX = new Float32Array(BOSS_MAX_LASERS);
  readonly laserOriginY = new Float32Array(BOSS_MAX_LASERS);
  readonly laserStartAng = new Float32Array(BOSS_MAX_LASERS);
  readonly laserSweepDelta = new Float32Array(BOSS_MAX_LASERS);
  readonly laserDirX = new Float32Array(BOSS_MAX_LASERS);
  readonly laserDirY = new Float32Array(BOSS_MAX_LASERS);
  readonly laserLen = new Float32Array(BOSS_MAX_LASERS);
  readonly laserTimer = new Float32Array(BOSS_MAX_LASERS);
  readonly laserDuration = new Float32Array(BOSS_MAX_LASERS);
  readonly laserHalfW = new Float32Array(BOSS_MAX_LASERS);
  readonly laserLocked = new Uint8Array(BOSS_MAX_LASERS);
  activeLaserCount = 0;

  // Cadena fija de segmentos (cero GC)
  readonly segX = new Float32Array(BOSS_SEGMENTS);
  readonly segY = new Float32Array(BOSS_SEGMENTS);
  readonly segAngle = new Float32Array(BOSS_SEGMENTS);
  headVx = 0;
  headVy = 0;
  phase = 0;

  // Señal de cercanía (0 = lejos, 1 = justo frente a ti) para retumbar de cámara
  proximity = 0;

  private hitCooldown = 0;
  private rngState = 0x5f3759df;

  constructor() {
    this.initPerimeterWorm();
  }

  reset(): void {
    this.state = BOSS_PATROL;
    this.cycle = 1;
    this.flashAlpha = 0;
    this.flashPulse = 0;
    this.screenInvert = 0;
    this.screenWhiteout = 0;
    this.negFlashTimer = 0;
    this.negFlashCooldown = 0.65;
    this.deathSeqActive = 0;
    this.deathBlastDone = 0;
    this.transcendPauseTimer = 0;
    this.deathSeqTimer = 0;
    this.deathRewardPending = 0;
    this.maxHp = BOSS_MAX_HP;
    this.hp = this.maxHp;
    this.lastTrackedHp = this.maxHp;
    this.hurtFlash = 0;
    this.hurtSeg = -1;
    this.provoked = false;
    this.trackAngle = -0.35;
    this.orbitDir = 1;
    this.laserCooldown = 1.5;
    this.shedTimer = 5.2;
    this.scorchTimer = 0;
    this.attackPatternIdx = 0;
    this.phase = 0;
    this.proximity = 0;
    this.hitCooldown = 0;
    this.clearAttacks();
    this.initPerimeterWorm();
  }

  private clearAttacks(): void {
    this.laserState.fill(BOSS_LASER_OFF);
    this.activeLaserCount = 0;
  }

  private rand(): number {
    let s = this.rngState;
    s ^= s << 13;
    s ^= s >>> 17;
    s ^= s << 5;
    this.rngState = s >>> 0;
    return (this.rngState & 0x00ffffff) / 0x01000000;
  }

  private initPerimeterWorm(): void {
    const r = this.trackRadius;
    const stepAngle = BOSS_SEG_SPACING / r;
    for (let i = 0; i < BOSS_SEGMENTS; i++) {
      const a = this.trackAngle - this.orbitDir * i * stepAngle;
      this.segX[i] = Math.cos(a) * r;
      this.segY[i] = Math.sin(a) * r;
      this.segAngle[i] = a + this.orbitDir * Math.PI * 0.5;
    }
    const tangent = this.trackAngle + this.orbitDir * Math.PI * 0.5;
    this.headVx = Math.cos(tangent) * PATROL_SPEED;
    this.headVy = Math.sin(tangent) * PATROL_SPEED;
  }

  triggerSwarm(): void {
    // Sin efecto
  }

  triggerHunt(_creature: Creature): void {
    if (this.state === BOSS_PATROL) {
      this.provoked = true;
    }
  }

  // Busca el segmento alcanzable desde (px, py) dentro de fireRange;
  // prioriza un punto débil (2x daño) si su superficie también está en rango.
  findTargetSegment(px: number, py: number, fireRange: number): number {
    if (this.state !== BOSS_PATROL && this.state !== BOSS_ACTIVE) return -1;
    let bestWeak = -1;
    let bestWeakDist = Infinity;
    let bestAny = -1;
    let bestAnyDist = Infinity;

    for (let i = 0; i < BOSS_SEGMENTS; i++) {
      const dx = this.segX[i] - px;
      const dy = this.segY[i] - py;
      const r = getBossSegRadius(i);
      const maxD = fireRange + r;
      const d2 = dx * dx + dy * dy;
      if (d2 > maxD * maxD) continue;
      const surfaceDist = Math.max(0, Math.sqrt(d2) - r);
      if (surfaceDist < bestAnyDist) {
        bestAnyDist = surfaceDist;
        bestAny = i;
      }
      if (isBossWeakSpotSeg(i) && surfaceDist < bestWeakDist) {
        bestWeakDist = surfaceDist;
        bestWeak = i;
      }
    }
    return bestWeak !== -1 ? bestWeak : bestAny;
  }

  // Punto interior de emisión (donde brotan las ramas blancas hacia dentro de la Zona 1)
  private writeBranchOrigin(segIdx: number, outIdx: number): void {
    const sx = this.segX[segIdx];
    const sy = this.segY[segIdx];
    const dist = Math.sqrt(sx * sx + sy * sy) || 1;
    const inX = -sx / dist;
    const inY = -sy / dist;
    const r = getBossSegRadius(segIdx) + 18;
    this.laserOriginX[outIdx] = sx + inX * r;
    this.laserOriginY[outIdx] = sy + inY * r;
  }

  private spawnSweepingBolt(
    segIdx: number,
    targetX: number,
    targetY: number,
    startOffset: number,
    sweepDelta: number,
    halfW: number,
    telegraphTime: number
  ): void {
    let slot = -1;
    for (let i = 0; i < BOSS_MAX_LASERS; i++) {
      if (this.laserState[i] === BOSS_LASER_OFF) {
        slot = i;
        break;
      }
    }
    if (slot === -1) return;

    const clampedSeg = Math.max(1, Math.min(BOSS_SEGMENTS - 2, segIdx));
    this.laserState[slot] = BOSS_LASER_TELEGRAPH;
    this.laserSeg[slot] = clampedSeg;
    this.writeBranchOrigin(clampedSeg, slot);

    const dx = targetX - this.laserOriginX[slot];
    const dy = targetY - this.laserOriginY[slot];
    const baseAng = Math.atan2(dy, dx) + startOffset;
    this.laserStartAng[slot] = baseAng;
    this.laserSweepDelta[slot] = sweepDelta;
    this.laserDirX[slot] = Math.cos(baseAng);
    this.laserDirY[slot] = Math.sin(baseAng);
    this.laserLen[slot] = BOLT_LENGTH;
    this.laserTimer[slot] = telegraphTime;
    this.laserDuration[slot] = telegraphTime;
    this.laserHalfW[slot] = halfW;
    this.laserLocked[slot] = 0;
  }

  private shedParasitesFromSegment(segIdx: number, enemies: EnemyPool, stains: StainPool): void {
    const count = 2 + (this.hp < this.maxHp * 0.5 ? 1 : 0);
    const sx = this.segX[segIdx];
    const sy = this.segY[segIdx];
    const dCenter = Math.sqrt(sx * sx + sy * sy) || 1;
    const baseAng = Math.atan2(-sy / dCenter, -sx / dCenter);
    const rOff = getBossSegRadius(segIdx) + 18;

    for (let k = 0; k < count; k++) {
      const ang = baseAng + (k - (count - 1) * 0.5) * 0.52;
      const ex = sx + Math.cos(ang) * rOff;
      const ey = sy + Math.sin(ang) * rOff;
      const pick = this.rand();
      const kind = pick < 0.45 ? ENEMY_SCRIB_TANGLE : pick < 0.78 ? ENEMY_SCRIB_SPIKE : ENEMY_SCRIB_WORM;
      const idx = enemies.spawnType(kind, ex, ey, ang);
      if (idx !== -1) {
        enemies.vx[idx] = Math.cos(ang) * 52;
        enemies.vy[idx] = Math.sin(ang) * 52;
      }
      stains.spawn(ex, ey, Math.cos(ang), Math.sin(ang), 9.5, STAIN_PUDDLE);
    }
  }

  // Resuelve colisión SÓLIDA contra cada cápsula segmento–segmento para que el jugador jamás atraviese ni pase por encima
  private resolveSolidBodyCollision(
    creature: Creature,
    onPlayerHit: (dirX: number, dirY: number, kind?: BossHitKind) => void
  ): void {
    let collided = false;
    let hitHead = false;
    let pushDirX = 0;
    let pushDirY = 0;

    // 1. Cabeza colosal
    {
      const hx = this.segX[0];
      const hy = this.segY[0];
      const dx = creature.x - hx;
      const dy = creature.y - hy;
      const minR = BOSS_HEAD_RADIUS + PLAYER_SOLID_RADIUS;
      const d2 = dx * dx + dy * dy;
      if (d2 < minR * minR) {
        const d = Math.sqrt(d2);
        const hDist = Math.sqrt(hx * hx + hy * hy) || 1;
        const inX = -hx / hDist;
        const inY = -hy / hDist;
        const pDist = Math.sqrt(creature.x * creature.x + creature.y * creature.y);
        let nx: number;
        let ny: number;
        if (d < 0.001 || pDist >= hDist - 12) {
          nx = inX;
          ny = inY;
        } else {
          nx = dx / d;
          ny = dy / d;
        }
        const overlap = minR - d + 0.5;
        creature.x += nx * overlap;
        creature.y += ny * overlap;
        creature.abdX += nx * overlap * 0.85;
        creature.abdY += ny * overlap * 0.85;
        const vn = creature.vx * nx + creature.vy * ny;
        if (vn < 0) {
          creature.vx -= nx * vn;
          creature.vy -= ny * vn;
        }
        collided = true;
        hitHead = true;
        pushDirX = nx;
        pushDirY = ny;
      }
    }

    // 2. Cápsulas continuas entre segmentos consecutivos (cero huecos incluso en la cola)
    for (let i = 0; i < BOSS_SEGMENTS - 1; i++) {
      const ax = this.segX[i];
      const ay = this.segY[i];
      const bx = this.segX[i + 1];
      const by = this.segY[i + 1];
      const abx = bx - ax;
      const aby = by - ay;
      const abLenSq = abx * abx + aby * aby;
      let t = abLenSq > 0.001 ? ((creature.x - ax) * abx + (creature.y - ay) * aby) / abLenSq : 0;
      if (t < 0) t = 0;
      else if (t > 1) t = 1;

      const cx = ax + abx * t;
      const cy = ay + aby * t;
      const rA = getBossSegRadius(i);
      const rB = getBossSegRadius(i + 1);
      const segR = rA + (rB - rA) * t;
      const minR = segR + PLAYER_SOLID_RADIUS;

      const dx = creature.x - cx;
      const dy = creature.y - cy;
      const d2 = dx * dx + dy * dy;
      if (d2 < minR * minR) {
        const d = Math.sqrt(d2);
        const cDist = Math.sqrt(cx * cx + cy * cy) || 1;
        const inX = -cx / cDist;
        const inY = -cy / cDist;
        const pDist = Math.sqrt(creature.x * creature.x + creature.y * creature.y);

        let nx: number;
        let ny: number;
        if (d < 0.001 || pDist >= cDist - 8) {
          nx = inX;
          ny = inY;
        } else {
          nx = dx / d;
          ny = dy / d;
        }
        const overlap = pDist >= cDist - 8
          ? Math.max(minR - d + 0.5, (pDist - (cDist - minR)) + 0.5)
          : minR - d + 0.5;

        creature.x += nx * overlap;
        creature.y += ny * overlap;
        creature.abdX += nx * overlap * 0.85;
        creature.abdY += ny * overlap * 0.85;

        const vn = creature.vx * nx + creature.vy * ny;
        if (vn < 0) {
          creature.vx -= nx * vn;
          creature.vy -= ny * vn;
        }
        collided = true;
        pushDirX = nx;
        pushDirY = ny;
      }
    }

    if (collided && this.hitCooldown <= 0) {
      this.hitCooldown = 0.85;
      onPlayerHit(pushDirX, pushDirY, hitHead ? 'head' : 'body');
    }
  }

  private updateBranchAttacks(
    dt: number,
    creature: Creature,
    enemies: EnemyPool,
    stains: StainPool,
    minDist: number,
    nearestSeg: number,
    onPlayerHit: (dirX: number, dirY: number, kind?: BossHitKind) => void
  ): void {
    const hpRatio = Math.max(0, this.hp / Math.max(1, this.maxHp));
    const enraged = hpRatio < 0.5;
    const engageDist = creature.ringRadius + 290;
    const inRange = minDist < engageDist || this.provoked;

    if (this.scorchTimer > 0) this.scorchTimer -= dt;

    if (inRange) {
      this.laserCooldown -= dt;
      this.shedTimer -= dt;

      // Ataques de trueno de barrido desde las ramas interiores
      if (this.laserCooldown <= 0) {
        this.attackPatternIdx = (this.attackPatternIdx + 1) % 3;
        const sideSign = (this.rand() > 0.5 ? 1 : -1);

        if (this.attackPatternIdx === 0) {
          // 1) Trueno solitario masivo en barrido largo que cruza tu aro
          this.spawnSweepingBolt(
            nearestSeg,
            creature.x,
            creature.y,
            sideSign * -0.44,
            sideSign * 0.88,
            enraged ? 4.8 : 4.2,
            BOLT_TELEGRAPH_TIME
          );
          this.laserCooldown = enraged ? 2.05 : 2.85;
        } else if (this.attackPatternIdx === 1) {
          // 2) Pinza eléctrica doble: dos truenos barren cerrándose hacia tu posición
          this.spawnSweepingBolt(
            nearestSeg - 2,
            creature.x,
            creature.y,
            -0.56,
            0.54,
            enraged ? 4.2 : 3.8,
            BOLT_TELEGRAPH_TIME + 0.08
          );
          this.spawnSweepingBolt(
            nearestSeg + 2,
            creature.x,
            creature.y,
            0.56,
            -0.54,
            enraged ? 4.2 : 3.8,
            BOLT_TELEGRAPH_TIME + 0.08
          );
          this.laserCooldown = enraged ? 2.45 : 3.35;
        } else {
          // 3) Tormenta cruzada: 2 haces en paralelo o 3 cuando baja del 50% de vida
          this.spawnSweepingBolt(
            nearestSeg - 1,
            creature.x,
            creature.y,
            sideSign * -0.34,
            sideSign * 0.72,
            enraged ? 4.0 : 3.6,
            BOLT_TELEGRAPH_TIME
          );
          this.spawnSweepingBolt(
            nearestSeg + 2,
            creature.x,
            creature.y,
            sideSign * -0.58,
            sideSign * 0.72,
            enraged ? 4.0 : 3.6,
            BOLT_TELEGRAPH_TIME + 0.14
          );
          if (enraged) {
            this.spawnSweepingBolt(
              nearestSeg,
              creature.x,
              creature.y,
              0,
              sideSign * -0.45,
              4.4,
              BOLT_TELEGRAPH_TIME + 0.36
            );
          }
          this.laserCooldown = enraged ? 2.65 : 3.5;
        }
      }

      // Desove localizado desde las cavidades dentadas
      if (this.shedTimer <= 0 && minDist < creature.ringRadius + 220) {
        this.shedParasitesFromSegment(nearestSeg, enemies, stains);
        this.shedTimer = enraged ? 4.9 : 6.5;
      }
    }

    // Actualizar estado, barrido y colisión de todos los rayos-trueno activos
    let lCount = 0;
    for (let i = 0; i < BOSS_MAX_LASERS; i++) {
      const st = this.laserState[i];
      if (st === BOSS_LASER_OFF) continue;
      lCount++;

      // El origen permanece pegado a la rama del gusano
      this.writeBranchOrigin(this.laserSeg[i], i);
      const ox = this.laserOriginX[i];
      const oy = this.laserOriginY[i];
      this.laserTimer[i] -= dt;

      if (st === BOSS_LASER_TELEGRAPH) {
        if (this.laserTimer[i] <= 0.28) {
          this.laserLocked[i] = 1;
        }
        if (this.laserTimer[i] <= 0) {
          this.laserState[i] = BOSS_LASER_FIRE;
          this.laserTimer[i] = BOLT_FIRE_TIME;
          this.laserDuration[i] = BOLT_FIRE_TIME;
          creature.shake = Math.max(creature.shake, 0.78);
          creature.pulses.spawn(ox, oy, 8, 52);
          for (let k = 0; k < 7; k++) {
            const sa = this.laserStartAng[i] + (this.rand() - 0.5) * 1.1;
            const spd = 28 + this.rand() * 44;
            creature.particles.spawn(ox, oy, Math.cos(sa) * spd, Math.sin(sa) * spd, 0.28, 1.3);
          }
        }
      } else if (st === BOSS_LASER_FIRE) {
        // Barrido real con ligera aceleración/frenado pesado (smoothstep)
        const rawU = 1 - Math.max(0, this.laserTimer[i] / Math.max(0.01, this.laserDuration[i]));
        const easeU = rawU * rawU * (3 - 2 * rawU);
        const curAng = this.laserStartAng[i] + this.laserSweepDelta[i] * easeU;
        const dirX = Math.cos(curAng);
        const dirY = Math.sin(curAng);
        this.laserDirX[i] = dirX;
        this.laserDirY[i] = dirY;

        // Estela quemada ocasional en el suelo hueso a la altura del jugador
        if (this.scorchTimer <= 0) {
          const pDist = Math.max(40, Math.min(BOLT_LENGTH - 40, (creature.x - ox) * dirX + (creature.y - oy) * dirY));
          const sx = ox + dirX * pDist;
          const sy = oy + dirY * pDist;
          if (Math.hypot(sx - creature.x, sy - creature.y) < creature.ringRadius + 24) {
            stains.spawn(sx, sy, dirX, dirY, 8.5, STAIN_DRAG);
            this.scorchTimer = 0.08;
          }
        }

        // Impacto del tronco del rayo vs jugador
        const len = this.laserLen[i];
        const px = creature.x - ox;
        const py = creature.y - oy;
        let proj = px * dirX + py * dirY;
        if (proj < 0) proj = 0;
        else if (proj > len) proj = len;
        const closeX = ox + dirX * proj;
        const closeY = oy + dirY * proj;
        const dx = creature.x - closeX;
        const dy = creature.y - closeY;
        const hitR = this.laserHalfW[i] + 5.5;
        if (dx * dx + dy * dy <= hitR * hitR && this.hitCooldown <= 0) {
          const sweepSign = this.laserSweepDelta[i] >= 0 ? 1 : -1;
          const perpX = -dirY * sweepSign;
          const perpY = dirX * sweepSign;
          this.hitCooldown = 0.88;
          onPlayerHit(perpX, perpY, 'laser');
        }

        if (this.laserTimer[i] <= 0) {
          this.laserState[i] = BOSS_LASER_FADE;
          this.laserTimer[i] = BOLT_FRACTURE_TIME;
          this.laserDuration[i] = BOLT_FRACTURE_TIME;
        }
      } else if (st === BOSS_LASER_FADE) {
        if (this.laserTimer[i] <= 0) {
          this.laserState[i] = BOSS_LASER_OFF;
          lCount--;
        }
      }
    }
    this.activeLaserCount = lCount;
  }

  update(
    dt: number,
    ambientEyeTarget: number,
    creature: Creature,
    enemies: EnemyPool,
    prey: PreyPool,
    projectiles: ProjectilePool,
    stains: StainPool,
    voidEyes: VoidEyePool,
    onPlayerHit: (dirX: number, dirY: number, kind?: BossHitKind) => void,
    onBossDefeat: () => void,
    onBossProjHit?: (segIdx: number, px: number, py: number) => void
  ): void {
    this.phase += dt * 5.2;
    voidEyes.swarmProgress = 0;
    voidEyes.targetCount = ambientEyeTarget;

    if (this.hurtFlash > 0) this.hurtFlash = Math.max(0, this.hurtFlash - dt);
    if (this.hitCooldown > 0) this.hitCooldown = Math.max(0, this.hitCooldown - dt);
    if (this.flashAlpha > 0) this.flashAlpha = Math.max(0, this.flashAlpha - dt * 1.6);
    if (this.flashPulse > 0) this.flashPulse = Math.max(0, this.flashPulse - dt * 2.5);
    if (this.negFlashCooldown > 0) this.negFlashCooldown = Math.max(0, this.negFlashCooldown - dt);

    // Secuencia dramática de muerte del gusano gigante:
    // 0.00 - 0.48s: negativo + sacudidas violentas
    // 0.48s: explosión blanca total que mata a todos los enemigos existentes
    // 0.78 - 2.55s: fade suave de vuelta a la normalidad
    if (this.deathSeqActive === 1) {
      this.deathSeqTimer += dt;
      const st = this.deathSeqTimer;
      this.proximity = 0;

      if (st < 0.48) {
        const flickerOff = (st >= 0.145 && st < 0.18) || (st >= 0.35 && st < 0.385);
        this.screenInvert = flickerOff ? 0 : 1;
        this.screenWhiteout = 0;
        creature.shake = Math.max(creature.shake, 2.25 + (st / 0.48) * 1.25);

        // Chispazos y jirones saliendo de segmentos al azar mientras convulsiona
        const seg = Math.floor(this.rand() * BOSS_SEGMENTS);
        const sx = this.segX[seg];
        const sy = this.segY[seg];
        for (let k = 0; k < 3; k++) {
          const a = this.rand() * Math.PI * 2;
          const spd = 40 + this.rand() * 88;
          creature.particles.spawn(sx, sy, Math.cos(a) * spd, Math.sin(a) * spd, 0.36, 1.75);
        }
        return;
      }

      if (this.deathBlastDone === 0) {
        this.deathBlastDone = 1;
        this.transcendPauseTimer = 2.0;
        creature.transcended = true;
        this.screenInvert = 0;
        this.screenWhiteout = 1;
        creature.shake = Math.max(creature.shake, 2.8);

        const hx = this.segX[0];
        const hy = this.segY[0];
        for (let i = 0; i < BOSS_SEGMENTS; i += 2) {
          stains.spawn(this.segX[i], this.segY[i], 0, 0, 24, STAIN_PUDDLE);
          for (let k = 0; k < 4; k++) {
            const a = this.rand() * Math.PI * 2;
            const s = 30 + this.rand() * 68;
            creature.particles.spawn(this.segX[i], this.segY[i], Math.cos(a) * s, Math.sin(a) * s, 0.55, 1.85);
          }
        }
        for (let o = 0; o < 7; o++) {
          const oa = (o / 7) * Math.PI * 2;
          prey.spawnAt(hx + Math.cos(oa) * 32, hy + Math.sin(oa) * 32, 3.8);
        }
        creature.pulses.spawn(hx, hy, 22, 185);
        enemies.wipeAllSilent(stains);
      }

      if (st < 0.78) {
        this.screenInvert = 0;
        this.screenWhiteout = 1;
        creature.shake = Math.max(creature.shake, 1.6 * (1 - (st - 0.48) / 0.35));
      } else if (st < 2.55) {
        const u = (st - 0.78) / 1.77;
        const fade = 1 - u;
        this.screenInvert = 0;
        this.screenWhiteout = fade * fade * Math.sqrt(fade);
      } else {
        this.screenInvert = 0;
        this.screenWhiteout = 0;
        this.deathSeqActive = 0;
        if (this.deathRewardPending === 1) {
          this.deathRewardPending = 0;
          onBossDefeat();
        }
      }
      return;
    }

    if (this.state === BOSS_DEFEATED || this.state === BOSS_IDLE) {
      if (this.transcendPauseTimer > 0) {
        this.transcendPauseTimer = Math.max(0, this.transcendPauseTimer - dt);
      }
      this.proximity = 0;
      this.screenInvert = 0;
      this.screenWhiteout = 0;
      return;
    }

    // Parpadeos esporádicos en negativo mientras peleas contra el gusano gigante y le bajas vida
    const hpRatio = Math.max(0, this.hp / Math.max(1, this.maxHp));
    if (this.hp < this.lastTrackedHp) {
      const dmgTaken = this.lastTrackedHp - this.hp;
      this.lastTrackedHp = this.hp;
      if (this.negFlashCooldown <= 0 && (dmgTaken >= 400 || this.rand() < (hpRatio < 0.5 ? 0.48 : 0.32))) {
        this.negFlashTimer = 0.055 + this.rand() * 0.04;
        this.negFlashCooldown = (hpRatio < 0.5 ? 0.75 : 1.35) + this.rand() * (hpRatio < 0.5 ? 0.95 : 1.65);
      }
    } else if (this.hp > this.lastTrackedHp) {
      this.lastTrackedHp = this.hp;
    }

    if (this.negFlashTimer > 0) {
      this.negFlashTimer = Math.max(0, this.negFlashTimer - dt);
      this.screenInvert = 1;
    } else {
      this.screenInvert = 0;
    }
    this.screenWhiteout = 0;

    // Patrulla continua y recta sobre el perímetro circular de la Zona 1
    const speedMul = 1 + (1 - hpRatio) * 0.45;
    const patrolSpeed = PATROL_SPEED * speedMul;

    const hx = this.segX[0];
    const hy = this.segY[0];
    const angVel = (patrolSpeed / this.trackRadius) * this.orbitDir;
    this.trackAngle += angVel * dt;
    const effR = this.trackRadius;
    const newHx = Math.cos(this.trackAngle) * effR;
    const newHy = Math.sin(this.trackAngle) * effR;
    const tangent = this.trackAngle + this.orbitDir * Math.PI * 0.5;
    this.headVx = Math.cos(tangent) * patrolSpeed;
    this.headVy = Math.sin(tangent) * patrolSpeed;
    this.segX[0] = newHx;
    this.segY[0] = newHy;
    this.segAngle[0] = Math.atan2(newHy - hy, newHx - hx);

    // Cadena cinemática completamente recta a lo largo del perímetro
    for (let i = 1; i < BOSS_SEGMENTS; i++) {
      const px = this.segX[i - 1];
      const py = this.segY[i - 1];
      const dx = this.segX[i] - px;
      const dy = this.segY[i] - py;
      const d = Math.sqrt(dx * dx + dy * dy) || 1;
      const ux = dx / d;
      const uy = dy / d;
      this.segX[i] = px + ux * BOSS_SEG_SPACING;
      this.segY[i] = py + uy * BOSS_SEG_SPACING;
      this.segAngle[i] = Math.atan2(-uy, -ux);
    }

    // Cálculo de cercanía (jugador vs cualquier segmento)
    let minDistSq = Infinity;
    let nearestSeg = 1;
    for (let i = 0; i < BOSS_SEGMENTS; i++) {
      const dxP = this.segX[i] - creature.x;
      const dyP = this.segY[i] - creature.y;
      const d2 = dxP * dxP + dyP * dyP;
      if (d2 < minDistSq) {
        minDistSq = d2;
        nearestSeg = i;
      }
    }
    const minDist = Math.sqrt(minDistSq);
    const feelRange = creature.ringRadius + 280;
    this.proximity = Math.max(0, Math.min(1, 1 - minDist / feelRange));
    if (this.proximity > 0.25) {
      creature.shake = Math.max(creature.shake, this.proximity * 0.22);
    }

    // Empuje a enemigos pequeños al paso de la cabeza gigante
    for (let e = 0; e < enemies.capacity; e++) {
      if (enemies.active[e] === 0 || enemies.state[e] === 1) continue;
      const edx = enemies.x[e] - newHx;
      const edy = enemies.y[e] - newHy;
      const rSum = enemies.radius[e] + BOSS_HEAD_RADIUS + 6;
      const d2 = edx * edx + edy * edy;
      if (d2 < rSum * rSum && d2 > 0.01) {
        const d = Math.sqrt(d2);
        enemies.vx[e] += (edx / d) * 240;
        enemies.vy[e] += (edy / d) * 240;
        enemies.hitCooldown[e] = Math.max(enemies.hitCooldown[e], 0.45);
      }
    }

    // Colisión sólida: el personaje nunca atraviesa ni pasa por encima del gusano
    this.resolveSolidBodyCollision(creature, onPlayerHit);

    // Rayos-trueno de barrido desde las ramas interiores + desove localizado
    this.updateBranchAttacks(
      dt,
      creature,
      enemies,
      stains,
      minDist,
      Math.max(1, Math.min(BOSS_SEGMENTS - 2, nearestSeg)),
      onPlayerHit
    );

    // Impactos de proyectiles del jugador contra cualquier segmento (nodos blandos reciben doble daño)
    for (let p = 0; p < projectiles.capacity; p++) {
      if (projectiles.active[p] === 0 || projectiles.bossHit[p] !== 0) continue;
      const px = projectiles.x[p];
      const py = projectiles.y[p];
      const pr = projectiles.radius[p];
      let hitSeg = -1;
      for (let i = 0; i < BOSS_SEGMENTS; i++) {
        const sdx = px - this.segX[i];
        const sdy = py - this.segY[i];
        const hitR = getBossSegRadius(i) + pr;
        if (sdx * sdx + sdy * sdy <= hitR * hitR) {
          hitSeg = i;
          break;
        }
      }
      if (hitSeg === -1) continue;

      // Si el proyectil roza también un punto débil adyacente en la zona de solape, premiar el 2x
      if (!isBossWeakSpotSeg(hitSeg)) {
        if (hitSeg > 0 && isBossWeakSpotSeg(hitSeg - 1)) {
          const wdx = px - this.segX[hitSeg - 1];
          const wdy = py - this.segY[hitSeg - 1];
          const wr = getBossSegRadius(hitSeg - 1) + pr;
          if (wdx * wdx + wdy * wdy <= wr * wr) hitSeg = hitSeg - 1;
        } else if (hitSeg + 1 < BOSS_SEGMENTS && isBossWeakSpotSeg(hitSeg + 1)) {
          const wdx = px - this.segX[hitSeg + 1];
          const wdy = py - this.segY[hitSeg + 1];
          const wr = getBossSegRadius(hitSeg + 1) + pr;
          if (wdx * wdx + wdy * wdy <= wr * wr) hitSeg = hitSeg + 1;
        }
      }

      projectiles.bossHit[p] = 1;
      this.provoked = true;
      const weakSpot = isBossWeakSpotSeg(hitSeg);
      const dmg = projectiles.damageAmt[p] * (weakSpot ? 2 : 1);
      this.hp -= dmg;
      this.hurtFlash = 0.14;
      this.hurtSeg = hitSeg;

      stains.spawn(px, py, 0, 0, weakSpot ? 12.5 : 8.5, STAIN_PUDDLE);
      for (let k = 0; k < (weakSpot ? 7 : 4); k++) {
        const a = this.rand() * Math.PI * 2;
        creature.particles.spawn(px, py, Math.cos(a) * 34, Math.sin(a) * 34, 0.3, weakSpot ? 1.6 : 1.3);
      }

      if (projectiles.bounces[p] > 0) {
        projectiles.bounces[p]--;
        const bx = this.segX[hitSeg];
        const by = this.segY[hitSeg];
        const nx = px - bx;
        const ny = py - by;
        const nl = Math.sqrt(nx * nx + ny * ny) || 1;
        const unx = nx / nl;
        const uny = ny / nl;
        const vx = projectiles.vx[p];
        const vy = projectiles.vy[p];
        const dot = vx * unx + vy * uny;
        projectiles.vx[p] = vx - 2 * dot * unx;
        projectiles.vy[p] = vy - 2 * dot * uny;
      } else if (projectiles.pierce[p] > 0) {
        projectiles.pierce[p]--;
      } else {
        projectiles.active[p] = 0;
      }

      if (onBossProjHit) {
        onBossProjHit(hitSeg, px, py);
      }

      if (this.hp <= 0) {
        this.forceDefeat(creature, stains, onBossDefeat, prey);
        return;
      }
    }
  }

  forceDefeat(
    creature: Creature,
    stains: StainPool,
    onBossDefeat: () => void,
    prey?: PreyPool
  ): void {
    if (this.state === BOSS_DEFEATED) return;
    void stains;
    void onBossDefeat;
    void prey;
    this.clearAttacks();
    this.state = BOSS_DEFEATED;
    this.proximity = 0;
    this.flashAlpha = 0;
    this.flashPulse = 0;
    this.negFlashTimer = 0;
    this.deathSeqActive = 1;
    this.deathBlastDone = 0;
    this.deathSeqTimer = 0;
    this.deathRewardPending = 1;
    this.screenInvert = 1;
    this.screenWhiteout = 0;
    creature.shake = Math.max(creature.shake, 2.5);
    gameAudio.playBossDeath();
  }
}
