// Piscinas de entidades en arreglos planos (cero asignaciones por frame):
// - Presas luminosas que expanden la luz al comerlas
// - Enemigo básico con vida, estado "débil/comestible" y stun al ser atrapado
// - Proyectiles (gotas satélite desprendidas)
// - Ondas 1-bit de impacto/trago
// - Manchas procedurales únicas en piscina circular fija (sin degradados)

import { gameAudio } from './audio';
import {
  DEATH_POOL_SIZE,
  ENEMY_EDIBLE_RATIO,
  ENEMY_MAX_HP,
  SPATIAL_CELL_SIZE,
  SPATIAL_GRID_DIM,
} from './constants';
import { ENEMY_ARCHETYPE_COUNT } from './enemyRegistry';
import type { CrawlMiniboss } from './miniboss';

export interface TempLightRingView {
  readonly activeLightRingCount: number;
  readonly lightRingActive: Uint8Array;
  readonly lightRingX: Float32Array;
  readonly lightRingY: Float32Array;
  readonly lightRingRadius: Float32Array;
}

export const STAIN_SPLATTER = 0; // Salpicadura direccional (impacto de gota)
export const STAIN_DRAG = 1; // Rastro punteado al arrastrar con la lengua
export const STAIN_PUDDLE = 2; // Charco irregular grande (devorar enemigo)
export const STAIN_SMUDGE = 3; // Mancha pequeña (tragar presa)
export const STAIN_BLAST = 4; // Explosión radial de tinta del núcleo inestable

// Arquetipos de enemigos tipo garabato vivo sin rostro (semilla propia y ebullición a ~7 fps):
export const ENEMY_SCRIB_TANGLE = 0; // Maraña nerviosa de trazos enredados
export const ENEMY_SCRIB_SPIKE = 1; // Erizo / estrella histérica de púas frontales
export const ENEMY_SCRIB_SPIRAL = 2; // Espiral rota que gira al avanzar
export const ENEMY_SCRIB_WORM = 3; // Garabato largo segmentado que serpentea
export const ENEMY_SCRIB_SLASH = 4; // Tachón denso de rayas cruzadas en cuña
export const ENEMY_SCRIB_WEB = 5; // Grieta / red de tinta ramificada
export const ENEMY_SCRIB_CORE = 6; // Élite circular irregular con núcleo rojo inestable
export const ENEMY_SCRIB_PACK = 7; // Sombra de Manada: pincelada gruesa tipo renacuajo (>= Maraña)
export const ENEMY_SCRIB_CHARGER = 8; // Embistidor: vibra en sitio y salta en línea recta
export const ENEMY_SCRIB_CARRIER = 9; // Portador: cruza el aro de luz en línea recta lenta e ignora todo
export const ENEMY_SCRIB_MOTHER = 10; // Incubador / Maraña Madre: ~1.8x Maraña, al morir o ser devorada suelta 3 Marañas

function getEnemyBaseHp(type: number): number {
  // Escala base 100 orientada a hordas frágiles y barrido masivo
  switch (type) {
    case ENEMY_SCRIB_TANGLE:
      return 100; // Maraña: cae de 1 disparo al inicio y sigue frágil toda la run
    case ENEMY_SCRIB_PACK:
      return 115; // Sombra de Manada: enjambre veloz de barrido
    case ENEMY_SCRIB_WORM:
      return 210; // Flanco serpenteante
    case ENEMY_SCRIB_SPIKE:
      return 220; // Flanco / estampida
    case ENEMY_SCRIB_WEB:
      return 280; // Cerco / bloqueo de espacio
    case ENEMY_SCRIB_CHARGER:
      return 320; // Embistidor
    case ENEMY_SCRIB_SLASH:
      return 360; // Muralla / ofensivo de cerco
    case ENEMY_SCRIB_CARRIER:
      return 380; // Premio raro: caza ágil
    case ENEMY_SCRIB_MOTHER:
      return 560; // Incubador grande que se divide al caer
    case ENEMY_SCRIB_SPIRAL:
      return 680; // Tanque / baluarte
    case ENEMY_SCRIB_CORE:
      return 1650; // Élite / tanque con explosión
    default:
      return ENEMY_MAX_HP;
  }
}

export function getEnemyXpReward(type: number): number {
  switch (type) {
    case ENEMY_SCRIB_TANGLE:
    case ENEMY_SCRIB_PACK:
      return 1;
    case ENEMY_SCRIB_WORM:
    case ENEMY_SCRIB_SPIKE:
    case ENEMY_SCRIB_WEB:
    case ENEMY_SCRIB_SLASH:
    case ENEMY_SCRIB_CHARGER:
      return 2;
    case ENEMY_SCRIB_MOTHER:
      return 3;
    case ENEMY_SCRIB_SPIRAL:
      return 4;
    case ENEMY_SCRIB_CARRIER:
      return 5;
    case ENEMY_SCRIB_CORE:
      return 6;
    default:
      return 1;
  }
}

function getEnemyBaseRadius(type: number): number {
  // Maraña es estrictamente el enemigo más pequeño para preservar lectura con zoom alejado
  switch (type) {
    case ENEMY_SCRIB_CORE:
      return 15.6;
    case ENEMY_SCRIB_MOTHER:
      return 15.4;
    case ENEMY_SCRIB_SPIRAL:
      return 12.0;
    case ENEMY_SCRIB_CHARGER:
      return 11.4;
    case ENEMY_SCRIB_CARRIER:
      return 10.8;
    case ENEMY_SCRIB_WEB:
      return 10.6;
    case ENEMY_SCRIB_SLASH:
      return 10.4;
    case ENEMY_SCRIB_SPIKE:
      return 10.2;
    case ENEMY_SCRIB_PACK:
      return 9.8;
    case ENEMY_SCRIB_WORM:
    case ENEMY_SCRIB_TANGLE:
    default:
      return 9.0;
  }
}

export class StainPool {
  readonly capacity: number;
  readonly x: Float32Array;
  readonly y: Float32Array;
  readonly dirX: Float32Array;
  readonly dirY: Float32Array;
  readonly radius: Float32Array;
  readonly kind: Uint8Array;
  readonly seed: Uint32Array;
  readonly active: Uint8Array;
  private cursor = 0;
  private rngState = 0x7f4a7c15;

  constructor(capacity: number) {
    this.capacity = capacity;
    this.x = new Float32Array(capacity);
    this.y = new Float32Array(capacity);
    this.dirX = new Float32Array(capacity);
    this.dirY = new Float32Array(capacity);
    this.radius = new Float32Array(capacity);
    this.kind = new Uint8Array(capacity);
    this.seed = new Uint32Array(capacity);
    this.active = new Uint8Array(capacity);
  }

  private nextSeed(): number {
    let s = this.rngState;
    s ^= s << 13;
    s ^= s >>> 17;
    s ^= s << 5;
    this.rngState = s >>> 0;
    return this.rngState;
  }

  spawn(
    x: number,
    y: number,
    dirX: number,
    dirY: number,
    radius: number,
    kind: number
  ): void {
    const i = this.cursor;
    this.cursor = (i + 1) % this.capacity;
    this.x[i] = x;
    this.y[i] = y;
    this.dirX[i] = dirX;
    this.dirY[i] = dirY;
    this.radius[i] = radius;
    this.kind[i] = kind;
    this.seed[i] = this.nextSeed();
    this.active[i] = 1;
  }

  reset(): void {
    this.active.fill(0);
    this.cursor = 0;
  }
}

export class ProjectilePool {
  readonly capacity: number;
  readonly x: Float32Array;
  readonly y: Float32Array;
  readonly vx: Float32Array;
  readonly vy: Float32Array;
  readonly life: Float32Array;
  readonly age: Float32Array;
  readonly tetherDur: Float32Array;
  readonly radius: Float32Array;
  readonly phase: Float32Array;
  readonly pierce: Uint8Array;
  readonly bounces: Uint8Array;
  readonly damageAmt: Float32Array;
  readonly lastHitIdx: Int16Array;
  readonly bossHit: Uint8Array;
  readonly isWhite: Uint8Array;
  readonly active: Uint8Array;
  private cursor = 0;

  constructor(capacity: number) {
    this.capacity = capacity;
    this.x = new Float32Array(capacity);
    this.y = new Float32Array(capacity);
    this.vx = new Float32Array(capacity);
    this.vy = new Float32Array(capacity);
    this.life = new Float32Array(capacity);
    this.age = new Float32Array(capacity);
    this.tetherDur = new Float32Array(capacity);
    this.radius = new Float32Array(capacity);
    this.phase = new Float32Array(capacity);
    this.pierce = new Uint8Array(capacity);
    this.bounces = new Uint8Array(capacity);
    this.damageAmt = new Float32Array(capacity);
    this.lastHitIdx = new Int16Array(capacity);
    this.lastHitIdx.fill(-1);
    this.bossHit = new Uint8Array(capacity);
    this.isWhite = new Uint8Array(capacity);
    this.active = new Uint8Array(capacity);
  }

  spawn(
    x: number,
    y: number,
    vx: number,
    vy: number,
    life: number,
    radius: number,
    pierce = 0,
    damage = 100,
    bounces = 0,
    tetherDur = 0,
    isWhite = 0
  ): void {
    const i = this.cursor;
    this.cursor = (i + 1) % this.capacity;
    this.x[i] = x;
    this.y[i] = y;
    this.vx[i] = vx;
    this.vy[i] = vy;
    this.life[i] = life;
    this.age[i] = 0;
    this.tetherDur[i] = tetherDur;
    this.radius[i] = radius;
    this.phase[i] = i * 1.9 + (x + y) * 0.13;
    this.pierce[i] = pierce;
    this.bounces[i] = bounces;
    this.damageAmt[i] = damage;
    this.lastHitIdx[i] = -1;
    this.bossHit[i] = 0;
    this.isWhite[i] = isWhite;
    this.active[i] = 1;
  }

  update(
    dt: number,
    enemies: EnemyPool,
    stains: StainPool,
    onEnemyHit: (enemyIdx: number, dirX: number, dirY: number, killed: boolean) => void,
    cx = 0,
    cy = 0,
    ringRadius = 112,
    miniboss?: CrawlMiniboss,
    onMinibossHit?: (px: number, py: number, dmg: number) => void
  ): void {
    const wallR = Math.max(24, ringRadius - 2.5);
    const wallRSq = wallR * wallR;
    for (let i = 0; i < this.capacity; i++) {
      if (this.active[i] === 0) continue;

      this.life[i] -= dt;
      if (this.life[i] <= 0) {
        this.active[i] = 0;
        continue;
      }

      this.age[i] += dt;
      this.phase[i] += dt * 16;
      const px = this.x[i] + this.vx[i] * dt;
      const py = this.y[i] + this.vy[i] * dt;
      this.x[i] = px;
      this.y[i] = py;

      // Rebote contra el borde duro del aro de luz si aún quedan rebotes
      if (this.bounces[i] > 0) {
        const dxW = px - cx;
        const dyW = py - cy;
        const dWSq = dxW * dxW + dyW * dyW;
        if (dWSq > wallRSq) {
          const dW = Math.sqrt(dWSq) || 1;
          const nx = dxW / dW;
          const ny = dyW / dW;
          const dot = this.vx[i] * nx + this.vy[i] * ny;
          if (dot > 0) {
            this.vx[i] -= 2 * dot * nx;
            this.vy[i] -= 2 * dot * ny;
            this.x[i] = cx + nx * (wallR - 1);
            this.y[i] = cy + ny * (wallR - 1);
            this.bounces[i]--;
            this.tetherDur[i] = 0;
            this.lastHitIdx[i] = -1;
          }
        }
      }

      // Colisión O(1) usando la cuadrícula espacial de enemigos
      const hitIdx = enemies.findHitEnemy(px, py, this.radius[i] + 1.5, this.lastHitIdx[i]);
      if (hitIdx !== -1) {
        const vx = this.vx[i];
        const vy = this.vy[i];
        const spd = Math.sqrt(vx * vx + vy * vy) || 1;
        const dirX = vx / spd;
        const dirY = vy / spd;
        const killed = enemies.damage(hitIdx, this.damageAmt[i], dirX, dirY);
        stains.spawn(
          enemies.x[hitIdx] + dirX * 2,
          enemies.y[hitIdx] + dirY * 2,
          dirX,
          dirY,
          killed ? 7.5 : 4.8 + (this.radius[i] - 2.15) * 1.2,
          killed ? STAIN_PUDDLE : STAIN_SPLATTER
        );
        onEnemyHit(hitIdx, dirX, dirY, killed);

        if (this.bounces[i] > 0) {
          this.bounces[i]--;
          this.tetherDur[i] = 0;
          this.lastHitIdx[i] = hitIdx;
          const nextIdx = enemies.findRicochetTarget(px, py, 96, hitIdx);
          if (nextIdx !== -1) {
            const tx = enemies.x[nextIdx] - px;
            const ty = enemies.y[nextIdx] - py;
            const td = Math.sqrt(tx * tx + ty * ty) || 1;
            this.vx[i] = (tx / td) * spd;
            this.vy[i] = (ty / td) * spd;
          } else {
            const ex = px - enemies.x[hitIdx];
            const ey = py - enemies.y[hitIdx];
            const ed = Math.sqrt(ex * ex + ey * ey) || 1;
            const nx = ex / ed;
            const ny = ey / ed;
            const dot = vx * nx + vy * ny;
            this.vx[i] = vx - 2 * dot * nx;
            this.vy[i] = vy - 2 * dot * ny;
          }
        } else if (this.pierce[i] > 0) {
          this.pierce[i]--;
          this.lastHitIdx[i] = hitIdx;
        } else {
          this.active[i] = 0;
        }
      } else if (
        miniboss &&
        this.lastHitIdx[i] !== -999 &&
        miniboss.findHit(px, py, this.radius[i] + 1.5)
      ) {
        const vx = this.vx[i];
        const vy = this.vy[i];
        const spd = Math.sqrt(vx * vx + vy * vy) || 1;
        const dirX = vx / spd;
        const dirY = vy / spd;
        stains.spawn(px, py, dirX, dirY, 5.5, STAIN_SPLATTER);
        if (onMinibossHit) {
          onMinibossHit(px, py, this.damageAmt[i]);
        }
        if (this.pierce[i] > 0) {
          this.pierce[i]--;
          this.lastHitIdx[i] = -999;
        } else {
          this.active[i] = 0;
        }
      }
    }
  }

  reset(): void {
    this.active.fill(0);
    this.age.fill(0);
    this.tetherDur.fill(0);
    this.bounces.fill(0);
    this.isWhite.fill(0);
    this.lastHitIdx.fill(-1);
    this.cursor = 0;
  }
}

export class PreyPool {
  readonly capacity: number;
  readonly x: Float32Array;
  readonly y: Float32Array;
  readonly vx: Float32Array;
  readonly vy: Float32Array;
  readonly phase: Float32Array;
  readonly radius: Float32Array;
  readonly squish: Float32Array;
  readonly state: Uint8Array; // 0 = libre, 1 = atrapada por la lengua
  readonly active: Uint8Array;
  activeCount = 0;

  private rngState = 0x51a7c3d1;
  private spawnTimer = 0.6;

  constructor(capacity: number) {
    this.capacity = capacity;
    this.x = new Float32Array(capacity);
    this.y = new Float32Array(capacity);
    this.vx = new Float32Array(capacity);
    this.vy = new Float32Array(capacity);
    this.phase = new Float32Array(capacity);
    this.radius = new Float32Array(capacity);
    this.squish = new Float32Array(capacity);
    this.state = new Uint8Array(capacity);
    this.active = new Uint8Array(capacity);
  }

  private rand(): number {
    let s = this.rngState;
    s ^= s << 13;
    s ^= s >>> 17;
    s ^= s << 5;
    this.rngState = s >>> 0;
    return (this.rngState & 0x00ffffff) / 0x01000000;
  }

  seedInitial(originX: number, originY: number): void {
    this.reset();
    this.spawnAt(originX + 44, originY - 22, 3.0);
    this.spawnAt(originX - 48, originY + 26, 2.7);
    for (let i = 0; i < 5; i++) {
      this.spawnAround(originX, originY, 68, 128);
    }
  }

  spawnAt(x: number, y: number, radius: number): number {
    for (let i = 0; i < this.capacity; i++) {
      if (this.active[i] !== 0) continue;
      this.x[i] = x;
      this.y[i] = y;
      this.vx[i] = 0;
      this.vy[i] = 0;
      this.phase[i] = this.rand() * Math.PI * 2;
      this.radius[i] = radius;
      this.squish[i] = 0;
      this.state[i] = 0;
      this.active[i] = 1;
      this.activeCount++;
      return i;
    }
    return -1;
  }

  spawnAround(cx: number, cy: number, minR: number, maxR: number): number {
    const angle = this.rand() * Math.PI * 2;
    const dist = minR + this.rand() * (maxR - minR);
    return this.spawnAt(
      cx + Math.cos(angle) * dist,
      cy + Math.sin(angle) * dist,
      2.6 + this.rand() * 0.9
    );
  }

  remove(index: number): void {
    if (index < 0 || index >= this.capacity || this.active[index] === 0) return;
    this.active[index] = 0;
    this.state[index] = 0;
    this.activeCount--;
  }

  update(dt: number, cx: number, cy: number, ringRadius: number): void {
    this.spawnTimer -= dt;
    if (this.spawnTimer <= 0) {
      this.spawnTimer = 1.1 + this.rand() * 0.8;
      if (this.activeCount < 9) {
        const minR = Math.max(52, ringRadius * 0.6);
        const maxR = Math.max(minR + 40, ringRadius + 46);
        this.spawnAround(cx, cy, minR, maxR);
      }
    }

    const drag = Math.exp(-3.4 * dt);
    for (let i = 0; i < this.capacity; i++) {
      if (this.active[i] === 0) continue;
      this.phase[i] += dt * 4.2;

      if (this.state[i] === 1) {
        this.squish[i] += (1 - this.squish[i]) * Math.min(1, dt * 14);
        continue;
      }

      this.squish[i] *= Math.exp(-8 * dt);

      const dx = this.x[i] - cx;
      const dy = this.y[i] - cy;
      const distSq = dx * dx + dy * dy;

      if (distSq > 205 * 205) {
        this.remove(i);
        continue;
      }

      this.vx[i] += Math.cos(this.phase[i] * 0.7) * 14 * dt;
      this.vy[i] += Math.sin(this.phase[i] * 0.9) * 14 * dt;

      if (distSq < 58 * 58 && distSq > 1) {
        const dist = Math.sqrt(distSq);
        const fleeStr = (1 - dist / 58) * 62;
        this.vx[i] += (dx / dist) * fleeStr * dt;
        this.vy[i] += (dy / dist) * fleeStr * dt;
      }

      this.vx[i] *= drag;
      this.vy[i] *= drag;
      this.x[i] += this.vx[i] * dt;
      this.y[i] += this.vy[i] * dt;
    }
  }

  reset(): void {
    this.active.fill(0);
    this.state.fill(0);
    this.activeCount = 0;
    this.spawnTimer = 0.8;
  }
}

export class EnemyPool {
  readonly capacity: number;
  readonly x: Float32Array;
  readonly y: Float32Array;
  readonly vx: Float32Array;
  readonly vy: Float32Array;
  readonly angle: Float32Array;
  readonly radius: Float32Array;
  readonly hp: Float32Array;
  readonly maxHp: Float32Array;
  readonly hurtFlash: Float32Array;
  readonly hitCooldown: Float32Array;
  readonly legHitCooldown: Float32Array;
  readonly stainSlow: Float32Array;
  readonly stainDmgTimer: Float32Array;
  readonly rimBurnTimer: Float32Array;
  readonly phase: Float32Array;
  readonly seg1X: Float32Array;
  readonly seg1Y: Float32Array;
  readonly seg2X: Float32Array;
  readonly seg2Y: Float32Array;
  readonly hesitateTimer: Float32Array;
  readonly rushTimer: Float32Array;
  readonly rushDirX: Float32Array;
  readonly rushDirY: Float32Array;
  readonly chargeWindup: Float32Array;
  readonly chargeCooldown: Float32Array;
  readonly carrierLife: Float32Array;
  readonly spawnInvuln: Float32Array;
  readonly flankSign: Int8Array;
  readonly seed: Uint32Array;
  readonly kind: Uint8Array;
  readonly state: Uint8Array; // 0 = libre, 1 = atrapado/paralizado por la lengua
  readonly active: Uint8Array;
  activeCount = 0;
  recycledCount = 0;

  // Cuadrícula espacial fija (cero GC) para separación y colisiones O(1)
  private readonly cellHead: Int16Array;
  private readonly cellNext: Int16Array;
  private gridOriginX = 0;
  private gridOriginY = 0;
  private readonly allowedScratch = new Uint8Array(ENEMY_ARCHETYPE_COUNT);
  readonly spawnWeights = new Uint8Array(ENEMY_ARCHETYPE_COUNT);
  readonly hpScaleByType = new Float32Array(ENEMY_ARCHETYPE_COUNT);

  // Colas fijas de eventos al morir (cero GC)
  readonly pendingBlastX = new Float32Array(8);
  readonly pendingBlastY = new Float32Array(8);
  pendingBlastCount = 0;
  readonly pendingSplitX = new Float32Array(24);
  readonly pendingSplitY = new Float32Array(24);
  pendingSplitCount = 0;
  readonly pendingCarrierX = new Float32Array(4);
  readonly pendingCarrierY = new Float32Array(4);
  pendingCarrierCount = 0;

  // Piscina fija de animaciones de muerte (flipbook en atlas GPU + inercia direccional, cero GC)
  readonly deathActive = new Uint8Array(DEATH_POOL_SIZE);
  readonly deathX = new Float32Array(DEATH_POOL_SIZE);
  readonly deathY = new Float32Array(DEATH_POOL_SIZE);
  readonly deathVx = new Float32Array(DEATH_POOL_SIZE);
  readonly deathVy = new Float32Array(DEATH_POOL_SIZE);
  readonly deathAng = new Float32Array(DEATH_POOL_SIZE);
  readonly deathSpin = new Float32Array(DEATH_POOL_SIZE);
  readonly deathAge = new Float32Array(DEATH_POOL_SIZE);
  readonly deathDur = new Float32Array(DEATH_POOL_SIZE);
  readonly deathKind = new Uint8Array(DEATH_POOL_SIZE);
  readonly deathScale = new Float32Array(DEATH_POOL_SIZE);
  private deathCursor = 0;

  hpScale = 1;
  private rngState = 0x2c4b9f17;
  private spawnTimer = 1.4;
  private carrierSpawnTimer = 90;

  constructor(capacity: number) {
    this.capacity = capacity;
    this.x = new Float32Array(capacity);
    this.y = new Float32Array(capacity);
    this.vx = new Float32Array(capacity);
    this.vy = new Float32Array(capacity);
    this.angle = new Float32Array(capacity);
    this.radius = new Float32Array(capacity);
    this.hp = new Float32Array(capacity);
    this.maxHp = new Float32Array(capacity);
    this.hurtFlash = new Float32Array(capacity);
    this.hitCooldown = new Float32Array(capacity);
    this.legHitCooldown = new Float32Array(capacity);
    this.hpScaleByType.fill(1);
    this.stainSlow = new Float32Array(capacity);
    this.stainDmgTimer = new Float32Array(capacity);
    this.rimBurnTimer = new Float32Array(capacity);
    this.phase = new Float32Array(capacity);
    this.seg1X = new Float32Array(capacity);
    this.seg1Y = new Float32Array(capacity);
    this.seg2X = new Float32Array(capacity);
    this.seg2Y = new Float32Array(capacity);
    this.hesitateTimer = new Float32Array(capacity);
    this.rushTimer = new Float32Array(capacity);
    this.rushDirX = new Float32Array(capacity);
    this.rushDirY = new Float32Array(capacity);
    this.chargeWindup = new Float32Array(capacity);
    this.chargeCooldown = new Float32Array(capacity);
    this.carrierLife = new Float32Array(capacity);
    this.spawnInvuln = new Float32Array(capacity);
    this.flankSign = new Int8Array(capacity);
    this.seed = new Uint32Array(capacity);
    this.kind = new Uint8Array(capacity);
    this.state = new Uint8Array(capacity);
    this.active = new Uint8Array(capacity);
    this.cellHead = new Int16Array(SPATIAL_GRID_DIM * SPATIAL_GRID_DIM);
    this.cellNext = new Int16Array(capacity);
  }

  private rand(): number {
    let s = this.rngState;
    s ^= s << 13;
    s ^= s >>> 17;
    s ^= s << 5;
    this.rngState = s >>> 0;
    return (this.rngState & 0x00ffffff) / 0x01000000;
  }

  isEdible(index: number, edibleRatio = ENEMY_EDIBLE_RATIO): boolean {
    if (this.active[index] === 0 || this.state[index] !== 0) return false;
    return this.hp[index] <= this.maxHp[index] * edibleRatio;
  }

  queueCoreBlast(x: number, y: number): void {
    if (this.pendingBlastCount >= 8) return;
    const idx = this.pendingBlastCount++;
    this.pendingBlastX[idx] = x;
    this.pendingBlastY[idx] = y;
  }

  spawnDeath(
    x: number,
    y: number,
    dirX: number,
    dirY: number,
    enemyKind: number,
    vx: number,
    vy: number,
    silent = false
  ): void {
    const idx = this.deathCursor;
    this.deathCursor = (this.deathCursor + 1) % DEATH_POOL_SIZE;

    const isCore = enemyKind === ENEMY_SCRIB_CORE;
    const isMother = enemyKind === ENEMY_SCRIB_MOTHER;
    const isCarrier = enemyKind === ENEMY_SCRIB_CARRIER;
    const isShard =
      enemyKind === ENEMY_SCRIB_SPIKE ||
      enemyKind === ENEMY_SCRIB_SLASH ||
      enemyKind === ENEMY_SCRIB_WORM ||
      enemyKind === ENEMY_SCRIB_CHARGER;

    const dirLen = Math.sqrt(dirX * dirX + dirY * dirY);
    const nx = dirLen > 0.01 ? dirX / dirLen : Math.cos(this.rand() * Math.PI * 2);
    const ny = dirLen > 0.01 ? dirY / dirLen : Math.sin(this.rand() * Math.PI * 2);
    const slideSpeed = isCore ? 16 : isMother ? 22 : isCarrier ? 36 : isShard ? 68 : 46;

    const deathKind = isCore || isCarrier ? 2 : isShard ? 1 : 0;
    this.deathActive[idx] = 1;
    this.deathX[idx] = x;
    this.deathY[idx] = y;
    this.deathVx[idx] = nx * slideSpeed + vx * 0.35;
    this.deathVy[idx] = ny * slideSpeed + vy * 0.35;
    this.deathAng[idx] = Math.atan2(ny, nx);
    this.deathSpin[idx] = isCore ? 0 : (this.rand() - 0.5) * (isShard ? 2.0 : 3.2);
    this.deathAge[idx] = 0;
    this.deathDur[idx] = isCore ? 0.36 : 0.26;
    this.deathKind[idx] = deathKind;
    this.deathScale[idx] = isCore ? 1.28 : isShard ? 1.04 : 0.98 + this.rand() * 0.14;
    if (!silent) {
      gameAudio.playDeath(deathKind, enemyKind);
    }
  }

  getKnockResist(index: number): number {
    const kind = this.kind[index];
    if (kind === ENEMY_SCRIB_CORE) return 0.12;
    if (kind === ENEMY_SCRIB_MOTHER || kind === ENEMY_SCRIB_SPIRAL) return 0.2;
    if (kind === ENEMY_SCRIB_CHARGER) return 0.28;
    if (kind === ENEMY_SCRIB_SLASH || kind === ENEMY_SCRIB_WEB) return 0.5;
    return 0.85;
  }

  applyKnock(index: number, dirX: number, dirY: number, force: number): void {
    if (this.active[index] === 0 || force === 0) return;
    const resist = this.getKnockResist(index);
    this.vx[index] += dirX * force * resist;
    this.vy[index] += dirY * force * resist;
  }

  queueMotherSplit(x: number, y: number): void {
    if (this.pendingSplitCount >= this.pendingSplitX.length) return;
    const si = this.pendingSplitCount++;
    this.pendingSplitX[si] = x;
    this.pendingSplitY[si] = y;
  }

  damage(index: number, amount: number, dirX: number, dirY: number, silentHit = false): boolean {
    if (this.active[index] === 0 || this.spawnInvuln[index] > 0) return false;
    this.hp[index] -= amount;
    this.hurtFlash[index] = 0.14;
    const kind = this.kind[index];

    if (this.hp[index] <= 0) {
      if (kind === ENEMY_SCRIB_CORE) {
        this.queueCoreBlast(this.x[index], this.y[index]);
      } else if (kind === ENEMY_SCRIB_MOTHER) {
        this.queueMotherSplit(this.x[index], this.y[index]);
      } else if (kind === ENEMY_SCRIB_CARRIER && this.pendingCarrierCount < 4) {
        const ci = this.pendingCarrierCount++;
        this.pendingCarrierX[ci] = this.x[index];
        this.pendingCarrierY[ci] = this.y[index];
      }
      this.spawnDeath(this.x[index], this.y[index], dirX, dirY, kind, this.vx[index], this.vy[index]);
      this.remove(index);
      return true;
    }
    if (!silentHit) {
      gameAudio.playHit(kind);
    }
    return false;
  }

  remove(index: number): void {
    if (index < 0 || index >= this.capacity || this.active[index] === 0) return;
    this.active[index] = 0;
    this.state[index] = 0;
    this.activeCount--;
  }

  // Elimina silenciosamente a todos los enemigos vivos (para el estallido blanco del gusano gigante)
  wipeAllSilent(stains: StainPool): void {
    for (let i = 0; i < this.capacity; i++) {
      if (this.active[i] === 0) continue;
      const ex = this.x[i];
      const ey = this.y[i];
      const kind = this.kind[i];
      const ang = this.rand() * Math.PI * 2;
      this.spawnDeath(ex, ey, Math.cos(ang), Math.sin(ang), kind, this.vx[i], this.vy[i], true);
      stains.spawn(ex, ey, Math.cos(ang), Math.sin(ang), kind === ENEMY_SCRIB_CORE ? 14 : 6.8, STAIN_PUDDLE);
      this.active[i] = 0;
      this.state[i] = 0;
    }
    this.activeCount = 0;
    this.pendingBlastCount = 0;
    this.pendingSplitCount = 0;
    this.pendingCarrierCount = 0;
  }

  spawnType(type: number, x: number, y: number, headingAngle: number): number {
    for (let i = 0; i < this.capacity; i++) {
      if (this.active[i] !== 0) continue;
      this.x[i] = x;
      this.y[i] = y;
      this.vx[i] = 0;
      this.vy[i] = 0;
      this.angle[i] = headingAngle;
      this.kind[i] = type;
      this.phase[i] = this.rand() * Math.PI * 2;
      this.flankSign[i] = this.rand() > 0.5 ? 1 : -1;
      this.hesitateTimer[i] = 0;
      this.rushTimer[i] = 0;
      this.rushDirX[i] = 0;
      this.rushDirY[i] = 0;
      this.chargeWindup[i] = 0;
      this.chargeCooldown[i] = 1.2 + this.rand() * 1.4;
      this.carrierLife[i] = type === ENEMY_SCRIB_CARRIER ? 36 : 0;
      this.spawnInvuln[i] = 0;
      this.hurtFlash[i] = 0;
      this.hitCooldown[i] = 0;
      this.legHitCooldown[i] = 0;
      this.stainSlow[i] = 0;
      this.stainDmgTimer[i] = 0;
      this.rimBurnTimer[i] = 0;
      this.state[i] = 0;
      this.rand();
      this.seed[i] = this.rngState;

      const r = getEnemyBaseRadius(type);
      const hp = getEnemyBaseHp(type);

      const typeScale = this.hpScaleByType[type] > 0 ? this.hpScaleByType[type] : this.hpScale;
      const scaledHp = Math.max(1, Math.round(hp * typeScale));
      this.radius[i] = r;
      this.hp[i] = scaledHp;
      this.maxHp[i] = scaledHp;

      // Inicializar segmentos de cola atrás de la cabeza
      const bx = Math.cos(headingAngle + Math.PI);
      const by = Math.sin(headingAngle + Math.PI);
      const segLen = 9.2;
      this.seg1X[i] = x + bx * segLen;
      this.seg1Y[i] = y + by * segLen;
      this.seg2X[i] = x + bx * segLen * 2;
      this.seg2Y[i] = y + by * segLen * 2;

      this.active[i] = 1;
      this.activeCount++;
      return i;
    }
    return -1;
  }

  seedOpening(cx: number, cy: number): void {
    this.reset();
    // Apertura ligera: 2 marañas asomando en el borde del aro de luz
    for (let k = 0; k < 2; k++) {
      const ang = (k / 2) * Math.PI * 2 + 0.55 + this.rand() * 0.45;
      const dist = 100 + this.rand() * 16;
      this.spawnType(
        ENEMY_SCRIB_TANGLE,
        cx + Math.cos(ang) * dist,
        cy + Math.sin(ang) * dist,
        ang + Math.PI
      );
    }
    this.rebuildSpatialGrid(cx, cy);
  }

  rebuildSpatialGrid(cx: number, cy: number): void {
    const cellHead = this.cellHead;
    const cellNext = this.cellNext;
    cellHead.fill(-1);
    const halfGridWorld = (SPATIAL_GRID_DIM * SPATIAL_CELL_SIZE) * 0.5;
    const originX = cx - halfGridWorld;
    const originY = cy - halfGridWorld;
    this.gridOriginX = originX;
    this.gridOriginY = originY;
    const invCell = 1 / SPATIAL_CELL_SIZE;

    for (let i = 0; i < this.capacity; i++) {
      if (this.active[i] === 0) continue;
      const gx = ((this.x[i] - originX) * invCell) | 0;
      const gy = ((this.y[i] - originY) * invCell) | 0;
      if (gx >= 0 && gx < SPATIAL_GRID_DIM && gy >= 0 && gy < SPATIAL_GRID_DIM) {
        const bucket = gy * SPATIAL_GRID_DIM + gx;
        cellNext[i] = cellHead[bucket];
        cellHead[bucket] = i;
      } else {
        cellNext[i] = -1;
      }
    }
  }

  findHitEnemy(px: number, py: number, padR: number, excludeIdx: number): number {
    const invCell = 1 / SPATIAL_CELL_SIZE;
    const gx = ((px - this.gridOriginX) * invCell) | 0;
    const gy = ((py - this.gridOriginY) * invCell) | 0;
    if (gx < 0 || gx >= SPATIAL_GRID_DIM || gy < 0 || gy >= SPATIAL_GRID_DIM) return -1;

    const minGX = gx > 0 ? gx - 1 : 0;
    const maxGX = gx < SPATIAL_GRID_DIM - 1 ? gx + 1 : SPATIAL_GRID_DIM - 1;
    const minGY = gy > 0 ? gy - 1 : 0;
    const maxGY = gy < SPATIAL_GRID_DIM - 1 ? gy + 1 : SPATIAL_GRID_DIM - 1;
    const cellHead = this.cellHead;
    const cellNext = this.cellNext;

    for (let cyCell = minGY; cyCell <= maxGY; cyCell++) {
      const rowBase = cyCell * SPATIAL_GRID_DIM;
      for (let cxCell = minGX; cxCell <= maxGX; cxCell++) {
        let j = cellHead[rowBase + cxCell];
        while (j !== -1) {
          if (j !== excludeIdx && this.active[j] === 1 && this.state[j] !== 1) {
            const dx = px - this.x[j];
            const dy = py - this.y[j];
            const hitR = this.radius[j] + padR;
            if (dx * dx + dy * dy <= hitR * hitR) {
              return j;
            }
          }
          j = cellNext[j];
        }
      }
    }
    return -1;
  }

  findRicochetTarget(px: number, py: number, maxRange: number, excludeIdx: number): number {
    const invCell = 1 / SPATIAL_CELL_SIZE;
    const gx = ((px - this.gridOriginX) * invCell) | 0;
    const gy = ((py - this.gridOriginY) * invCell) | 0;
    const cellSpan = Math.min(4, Math.ceil(maxRange * invCell));
    const minGX = Math.max(0, gx - cellSpan);
    const maxGX = Math.min(SPATIAL_GRID_DIM - 1, gx + cellSpan);
    const minGY = Math.max(0, gy - cellSpan);
    const maxGY = Math.min(SPATIAL_GRID_DIM - 1, gy + cellSpan);
    const cellHead = this.cellHead;
    const cellNext = this.cellNext;

    let bestIdx = -1;
    let bestDistSq = maxRange * maxRange;
    for (let cyCell = minGY; cyCell <= maxGY; cyCell++) {
      const rowBase = cyCell * SPATIAL_GRID_DIM;
      for (let cxCell = minGX; cxCell <= maxGX; cxCell++) {
        let j = cellHead[rowBase + cxCell];
        while (j !== -1) {
          if (j !== excludeIdx && this.active[j] === 1 && this.state[j] !== 1) {
            const dx = this.x[j] - px;
            const dy = this.y[j] - py;
            const dSq = dx * dx + dy * dy;
            if (dSq > 64 && dSq < bestDistSq) {
              bestDistSq = dSq;
              bestIdx = j;
            }
          }
          j = cellNext[j];
        }
      }
    }
    return bestIdx;
  }

  copySpawnWeights(weights: Uint8Array): void {
    const len = Math.min(ENEMY_ARCHETYPE_COUNT, weights.length);
    for (let t = 0; t < len; t++) {
      this.spawnWeights[t] = weights[t];
    }
  }

  copyHpScales(scales: Float32Array): void {
    const len = Math.min(ENEMY_ARCHETYPE_COUNT, scales.length);
    for (let t = 0; t < len; t++) {
      this.hpScaleByType[t] = scales[t];
    }
  }

  private pickType(allowedMask: number): number {
    let totalWeight = 0;
    let count = 0;
    for (let t = 0; t < ENEMY_ARCHETYPE_COUNT; t++) {
      if ((allowedMask & (1 << t)) !== 0) {
        this.allowedScratch[count++] = t;
        totalWeight += this.spawnWeights[t];
      }
    }
    if (count === 0) return ENEMY_SCRIB_TANGLE;
    if (totalWeight <= 0) {
      return this.allowedScratch[(this.rand() * count) | 0];
    }
    let roll = this.rand() * totalWeight;
    for (let i = 0; i < count; i++) {
      const t = this.allowedScratch[i];
      roll -= this.spawnWeights[t];
      if (roll <= 0) return t;
    }
    return this.allowedScratch[count - 1];
  }

  private pushOutsideTempRings(
    cx: number,
    cy: number,
    angle: number,
    dist: number,
    tempRings?: TempLightRingView
  ): number {
    if (!tempRings || tempRings.activeLightRingCount === 0) return dist;
    const cosA = Math.cos(angle);
    const sinA = Math.sin(angle);
    const arrAct = tempRings.lightRingActive;
    const arrX = tempRings.lightRingX;
    const arrY = tempRings.lightRingY;
    const arrR = tempRings.lightRingRadius;
    const len = arrAct.length;
    let d = dist;
    for (let attempt = 0; attempt < 3; attempt++) {
      const sx = cx + cosA * d;
      const sy = cy + sinA * d;
      let hit = false;
      for (let i = 0; i < len; i++) {
        if (arrAct[i] === 0) continue;
        const padR = arrR[i] + 30;
        const dx = sx - arrX[i];
        const dy = sy - arrY[i];
        if (dx * dx + dy * dy <= padR * padR) {
          hit = true;
          break;
        }
      }
      if (!hit) break;
      d += 56;
    }
    return d;
  }

  spawnEnemyAround(
    cx: number,
    cy: number,
    minR: number,
    maxR: number,
    allowedMask = 63,
    forcedAngle?: number,
    tempRings?: TempLightRingView
  ): number {
    const angle = forcedAngle !== undefined ? forcedAngle : this.rand() * Math.PI * 2;
    let dist = minR + this.rand() * (maxR - minR);
    dist = this.pushOutsideTempRings(cx, cy, angle, dist, tempRings);
    const type = this.pickType(allowedMask);
    return this.spawnType(
      type,
      cx + Math.cos(angle) * dist,
      cy + Math.sin(angle) * dist,
      angle + Math.PI
    );
  }

  // Ejecuta formaciones especiales del guion (1=anillo cerrado, 2=muralla, 3=estampida)
  spawnPatternEvent(
    kind: number,
    count: number,
    typeMask: number,
    cx: number,
    cy: number,
    ringRadius: number,
    tempRings?: TempLightRingView
  ): void {
    const baseDist = Math.max(ringRadius + 58, 138);

    if (kind === 1) {
      // Anillo que se cierra parejo alrededor del aro de luz
      const offset = this.rand() * Math.PI * 2;
      for (let k = 0; k < count; k++) {
        const a = offset + (k / count) * Math.PI * 2;
        const d = this.pushOutsideTempRings(cx, cy, a, baseDist, tempRings);
        const type = this.pickType(typeMask);
        this.spawnType(
          type,
          cx + Math.cos(a) * d,
          cy + Math.sin(a) * d,
          a + Math.PI
        );
      }
      return;
    }

    if (kind === 2) {
      // Muralla lineal entrando perpendicularmente desde un flanco
      const ang = this.rand() * Math.PI * 2;
      const nx = Math.cos(ang);
      const ny = Math.sin(ang);
      const perpX = -ny;
      const perpY = nx;
      const spacing = 16;
      const halfSpan = (count - 1) * 0.5 * spacing;
      for (let k = 0; k < count; k++) {
        const off = k * spacing - halfSpan;
        const sx = cx + nx * (baseDist + 16) + perpX * off;
        const sy = cy + ny * (baseDist + 16) + perpY * off;
        const type = this.pickType(typeMask);
        this.spawnType(type, sx, sy, ang + Math.PI);
      }
      return;
    }

    if (kind === 3) {
      // Estampida diagonal: fila compacta que cruza la pantalla en línea recta
      const ang = this.rand() * Math.PI * 2;
      const inX = -Math.cos(ang);
      const inY = -Math.sin(ang);
      const perpX = -inY;
      const perpY = inX;
      for (let k = 0; k < count; k++) {
        const row = (k / 2) | 0;
        const col = (k & 1) === 0 ? -1 : 1;
        const sx = cx + Math.cos(ang) * (baseDist + 12 + row * 12) + perpX * (col * 12 + (this.rand() - 0.5) * 6);
        const sy = cy + Math.sin(ang) * (baseDist + 12 + row * 12) + perpY * (col * 12 + (this.rand() - 0.5) * 6);
        const type = this.pickType(typeMask);
        const idx = this.spawnType(type, sx, sy, Math.atan2(inY, inX));
        if (idx !== -1) {
          this.rushTimer[idx] = 4.4;
          this.rushDirX[idx] = inX;
          this.rushDirY[idx] = inY;
        }
      }
    }
  }

  // Empuje radial limpio para despejar enemigos pegados al borde (p. ej., al tragar los ojos)
  pushAwayFrom(cx: number, cy: number, maxRadius: number, impulse: number): void {
    const rSq = maxRadius * maxRadius;
    for (let i = 0; i < this.capacity; i++) {
      if (this.active[i] === 0) continue;
      const dx = this.x[i] - cx;
      const dy = this.y[i] - cy;
      const d2 = dx * dx + dy * dy;
      if (d2 >= rSq) continue;
      const d = Math.sqrt(d2) || 1;
      const nx = dx / d;
      const ny = dy / d;
      const falloff = 0.55 + 0.45 * (1 - d / maxRadius);
      this.vx[i] += nx * impulse * falloff;
      this.vy[i] += ny * impulse * falloff;
      if (d < maxRadius * 0.88) {
        const targetD = maxRadius * 0.92;
        this.x[i] = cx + nx * targetD;
        this.y[i] = cy + ny * targetD;
      }
    }
  }

  private recycleEnemyAhead(
    i: number,
    cx: number,
    cy: number,
    ringRadius: number,
    creatureHeading: number,
    allowedMask: number,
    tempRings?: TempLightRingView
  ): void {
    const ang = creatureHeading + (this.rand() - 0.5) * 2.4;
    let dist = Math.max(ringRadius + 58, 138) + this.rand() * 38;
    dist = this.pushOutsideTempRings(cx, cy, ang, dist, tempRings);
    const nx = cx + Math.cos(ang) * dist;
    const ny = cy + Math.sin(ang) * dist;
    this.x[i] = nx;
    this.y[i] = ny;
    this.vx[i] = 0;
    this.vy[i] = 0;
    this.rushTimer[i] = 0;
    this.hesitateTimer[i] = 0;
    this.hitCooldown[i] = 0;
    const headAng = ang + Math.PI;
    this.angle[i] = headAng;

    // Si la receta del minuto cambió, actualiza su tipo suavemente al reciclarse
    if ((allowedMask & (1 << this.kind[i])) === 0) {
      const nextType = this.pickType(allowedMask);
      this.kind[i] = nextType;
      const baseHp = getEnemyBaseHp(nextType);
      const typeScale = this.hpScaleByType[nextType] > 0 ? this.hpScaleByType[nextType] : this.hpScale;
      const hp = Math.max(1, Math.round(baseHp * typeScale));
      this.hp[i] = hp;
      this.maxHp[i] = hp;
      this.radius[i] = getEnemyBaseRadius(nextType);
    }

    const bx = Math.cos(headAng + Math.PI);
    const by = Math.sin(headAng + Math.PI);
    const segLen = 9.2;
    this.seg1X[i] = nx + bx * segLen;
    this.seg1Y[i] = ny + by * segLen;
    this.seg2X[i] = nx + bx * segLen * 2;
    this.seg2Y[i] = ny + by * segLen * 2;
    this.recycledCount++;
  }

  update(
    dt: number,
    cx: number,
    cy: number,
    ringRadius: number,
    allowedMask: number,
    minEnemies: number,
    maxEnemies: number,
    spawnInterval: number,
    burstSize: number,
    spawnPattern: number,
    tideSpeedMul: number,
    onHit: (dirX: number, dirY: number) => void,
    creatureHeading: number,
    edibleRatio = ENEMY_EDIBLE_RATIO,
    tempRings?: TempLightRingView
  ): void {
    // 0. Actualizar piscina de animaciones de muerte con inercia direccional
    const deathDrag = Math.exp(-7.5 * dt);
    for (let d = 0; d < DEATH_POOL_SIZE; d++) {
      if (this.deathActive[d] === 0) continue;
      this.deathAge[d] += dt;
      if (this.deathAge[d] >= this.deathDur[d]) {
        this.deathActive[d] = 0;
        continue;
      }
      this.deathX[d] += this.deathVx[d] * dt;
      this.deathY[d] += this.deathVy[d] * dt;
      this.deathVx[d] *= deathDrag;
      this.deathVy[d] *= deathDrag;
      this.deathAng[d] += this.deathSpin[d] * dt;
    }

    const belowFloor = this.activeCount < minEnemies;
    const fastFill = belowFloor && minEnemies >= 10;
    const effInterval = fastFill ? Math.min(spawnInterval, 0.42) : spawnInterval;
    if (this.spawnTimer > effInterval) {
      this.spawnTimer = effInterval;
    }
    this.spawnTimer -= dt * (fastFill ? 1.85 : belowFloor ? 1.25 : 1.0);
    if (this.spawnTimer <= 0 && this.activeCount < maxEnemies) {
      this.spawnTimer = effInterval * (0.85 + this.rand() * 0.3);
      const spawnDist = Math.max(ringRadius + 34, 118);
      const maxDist = spawnDist + (spawnPattern === 0 ? 32 : 24);
      const baseAngle = this.rand() * Math.PI * 2;

      for (let b = 0; b < burstSize; b++) {
        if (this.activeCount >= maxEnemies) break;
        if (spawnPattern === 1) {
          // Marea en arco compacto empujando desde un frente oscuro
          const ang = baseAngle + (this.rand() - 0.5) * 1.1;
          this.spawnEnemyAround(cx, cy, spawnDist, maxDist, allowedMask, ang, tempRings);
        } else if (spawnPattern === 2) {
          // Pinza desde dos frentes opuestos
          const side = (b & 1) === 0 ? 0 : Math.PI;
          const ang = baseAngle + side + (this.rand() - 0.5) * 0.9;
          this.spawnEnemyAround(cx, cy, spawnDist, maxDist, allowedMask, ang, tempRings);
        } else {
          this.spawnEnemyAround(cx, cy, spawnDist, maxDist, allowedMask, undefined, tempRings);
        }
      }
    }

    // Spawn periódico raro del Portador de Esquirlas: cruza el aro de luz en línea recta lenta
    if (this.carrierSpawnTimer > 0) {
      this.carrierSpawnTimer -= dt;
    } else if (this.activeCount < this.capacity - 4) {
      this.carrierSpawnTimer = 54 + this.rand() * 20;
      const cAng = this.rand() * Math.PI * 2;
      const cDist = Math.max(92, ringRadius + 16);
      const crossAng = cAng + Math.PI + (this.rand() - 0.5) * 0.4;
      const ci = this.spawnType(
        ENEMY_SCRIB_CARRIER,
        cx + Math.cos(cAng) * cDist,
        cy + Math.sin(cAng) * cDist,
        crossAng
      );
      if (ci !== -1) {
        this.rushDirX[ci] = Math.cos(crossAng);
        this.rushDirY[ci] = Math.sin(crossAng);
        this.vx[ci] = this.rushDirX[ci] * 16;
        this.vy[ci] = this.rushDirY[ci] * 16;
      }
    }

    // 1. Reconstruir cuadrícula espacial centrada en el jugador (O(N), cero GC)
    this.rebuildSpatialGrid(cx, cy);
    const cellHead = this.cellHead;
    const cellNext = this.cellNext;
    const originX = this.gridOriginX;
    const originY = this.gridOriginY;
    const invCell = 1 / SPATIAL_CELL_SIZE;

    const drag = Math.exp(-3.4 * dt);

    // 2. Actualizar movimiento orgánico + separación entre vecinos + segmentos de cola
    for (let i = 0; i < this.capacity; i++) {
      if (this.active[i] === 0) continue;

      const type = this.kind[i];
      this.phase[i] +=
        dt * (type === ENEMY_SCRIB_SPIKE ? 7.8 : type === ENEMY_SCRIB_SPIRAL ? 4.6 : 6.2);
      if (this.hurtFlash[i] > 0) this.hurtFlash[i] -= dt;
      if (this.hitCooldown[i] > 0) this.hitCooldown[i] -= dt;
      if (this.legHitCooldown[i] > 0) this.legHitCooldown[i] -= dt;
      if (this.spawnInvuln[i] > 0) this.spawnInvuln[i] -= dt;

      // Portador: lógica mínima — solo cruza el aro de luz en línea recta lenta ignorando todo lo demás
      if (type === ENEMY_SCRIB_CARRIER && this.state[i] !== 1) {
        this.carrierLife[i] -= dt;
        const speed = 16;
        this.vx[i] = this.rushDirX[i] * speed;
        this.vy[i] = this.rushDirY[i] * speed;
        this.x[i] += this.vx[i] * dt;
        this.y[i] += this.vy[i] * dt;
        const cdx = cx - this.x[i];
        const cdy = cy - this.y[i];
        const cdSq = cdx * cdx + cdy * cdy;
        const exitDist = Math.max(260, ringRadius + 155);
        if (cdSq > exitDist * exitDist || (this.carrierLife[i] <= 0 && cdSq > ringRadius * ringRadius)) {
          this.remove(i);
        }
        continue;
      }

      // Atrapado por la lengua: completamente paralizado e inofensivo
      if (this.state[i] === 1) {
        this.updateTailSegments(i, type);
        continue;
      }

      const edible = this.hp[i] <= this.maxHp[i] * edibleRatio;
      const dx = cx - this.x[i];
      const dy = cy - this.y[i];
      const distSq = dx * dx + dy * dy;

      const recycleDist = Math.max(260, ringRadius + 155);
      if (distSq > recycleDist * recycleDist) {
        if (this.activeCount > maxEnemies) {
          this.remove(i);
        } else {
          // Reciclaje estilo Vampire Survivors: los rezagados reaparecen adelante en la sombra
          this.recycleEnemyAhead(i, cx, cy, ringRadius, creatureHeading, allowedMask, tempRings);
        }
        continue;
      }

      const dist = Math.sqrt(Math.max(distSq, 0.001));
      const nx = dx / dist;
      const ny = dy / dist;
      const perpX = -ny * this.flankSign[i];
      const perpY = nx * this.flankSign[i];

      // Pequeñas pausas/dudas breves para conservar vida orgánica sin regalar distancia
      if (this.hesitateTimer[i] > 0) {
        this.hesitateTimer[i] -= dt;
      } else if (dist > 34 && this.rand() < dt * 0.08) {
        this.hesitateTimer[i] = 0.14 + this.rand() * 0.18;
      }

      const insideLight = dist < ringRadius;

      if (this.chargeCooldown[i] > 0) this.chargeCooldown[i] -= dt;

      let accelX = 0;
      let accelY = 0;

      if (this.hitCooldown[i] <= 0) {
        if (type === ENEMY_SCRIB_CHARGER && this.chargeWindup[i] > 0) {
          // Solo vibra en sitio y luego salta en línea recta
          this.chargeWindup[i] -= dt;
          this.vx[i] *= Math.exp(-9.0 * dt);
          this.vy[i] *= Math.exp(-9.0 * dt);
          if (this.chargeWindup[i] <= 0) {
            this.rushTimer[i] = 0.44;
            this.chargeCooldown[i] = 3.0;
            this.vx[i] = this.rushDirX[i] * 94;
            this.vy[i] = this.rushDirY[i] * 94;
          }
        } else if (this.rushTimer[i] > 0) {
          // Estampida o salto recto
          this.rushTimer[i] -= dt;
          const dashForce = type === ENEMY_SCRIB_CHARGER ? 190 : 145;
          accelX += this.rushDirX[i] * dashForce;
          accelY += this.rushDirY[i] * dashForce;
        } else {
          // El Embistidor inicia su carga cuando entra en distancia media dentro o cerca de la luz
          if (
            type === ENEMY_SCRIB_CHARGER &&
            this.chargeCooldown[i] <= 0 &&
            !edible &&
            dist >= 44 &&
            dist <= Math.min(138, ringRadius + 16)
          ) {
            this.chargeWindup[i] = 0.56;
            this.rushDirX[i] = nx;
            this.rushDirY[i] = ny;
            this.angle[i] = Math.atan2(ny, nx);
          } else {
            const baseAccel = edible
              ? 32
              : type === ENEMY_SCRIB_CORE
                ? 42
                : type === ENEMY_SCRIB_MOTHER
                  ? 46
                  : type === ENEMY_SCRIB_PACK
                    ? 72
                    : type === ENEMY_SCRIB_SPIKE
                      ? 74
                      : type === ENEMY_SCRIB_WORM
                        ? 66
                        : type === ENEMY_SCRIB_TANGLE
                          ? 62
                          : type === ENEMY_SCRIB_CHARGER
                            ? 60
                            : type === ENEMY_SCRIB_SLASH
                              ? 58
                              : type === ENEMY_SCRIB_WEB
                                ? 52
                                : 50;

            // Fuera de la luz avanzan con decisión; dentro del aro aprietan fuerte para forzar movimiento
            const aggro = insideLight
              ? Math.min(1.38, 0.96 + 0.24 * tideSpeedMul)
              : Math.min(1.2, 0.78 * tideSpeedMul);
            const pauseMul = this.hesitateTimer[i] > 0 ? 0.45 : 1.0;

            // Sesgo lateral + onda orgánica según arquetipo
            let flankAmt = 0.26;
            let sway = 0;
            let burst = 1.0;
            if (type === ENEMY_SCRIB_WORM) {
              sway = Math.sin(this.phase[i] * 0.95) * 0.56;
              flankAmt = 0.18;
            } else if (type === ENEMY_SCRIB_PACK) {
              sway = Math.sin(this.phase[i] * 1.15) * 0.34;
              flankAmt = 0.14;
            } else if (type === ENEMY_SCRIB_SPIKE) {
              // Pequeñas sacudidas agresivas
              burst = Math.sin(this.phase[i] * 1.1) > 0.15 ? 1.25 : 0.52;
              flankAmt = 0.18;
            } else if (type === ENEMY_SCRIB_SPIRAL) {
              sway = Math.sin(this.phase[i] * 0.45) * 0.48;
              flankAmt = 0.38;
            } else if (type === ENEMY_SCRIB_SLASH) {
              sway = Math.sin(this.phase[i] * 0.65) * 0.32;
              flankAmt = 0.2;
            } else if (type === ENEMY_SCRIB_WEB) {
              sway = Math.sin(this.phase[i] * 0.38) * 0.44;
              flankAmt = 0.34;
            } else if (type === ENEMY_SCRIB_TANGLE) {
              sway = Math.sin(this.phase[i] * 0.72) * 0.5;
              flankAmt = 0.28;
            } else if (type === ENEMY_SCRIB_MOTHER) {
              sway = Math.sin(this.phase[i] * 0.4) * 0.24;
              flankAmt = 0.16;
            } else if (type === ENEMY_SCRIB_CHARGER) {
              sway = Math.sin(this.phase[i] * 0.6) * 0.18;
              flankAmt = 0.14;
            }

            accelX += (nx + perpX * (flankAmt + sway)) * baseAccel * aggro * burst * pauseMul;
            accelY += (ny + perpY * (flankAmt + sway)) * baseAccel * aggro * burst * pauseMul;
          }
        }
      }

      // 3. Separación justa: evita que se apilen en un solo punto pero deja que sus trazos se entrelacen
      const gx = ((this.x[i] - originX) * invCell) | 0;
      const gy = ((this.y[i] - originY) * invCell) | 0;
      let sepX = 0;
      let sepY = 0;
      if (gx >= 0 && gx < SPATIAL_GRID_DIM && gy >= 0 && gy < SPATIAL_GRID_DIM) {
        const minGX = gx > 0 ? gx - 1 : 0;
        const maxGX = gx < SPATIAL_GRID_DIM - 1 ? gx + 1 : SPATIAL_GRID_DIM - 1;
        const minGY = gy > 0 ? gy - 1 : 0;
        const maxGY = gy < SPATIAL_GRID_DIM - 1 ? gy + 1 : SPATIAL_GRID_DIM - 1;
        const rSelf = this.radius[i];

        for (let cyCell = minGY; cyCell <= maxGY; cyCell++) {
          const rowBase = cyCell * SPATIAL_GRID_DIM;
          for (let cxCell = minGX; cxCell <= maxGX; cxCell++) {
            let j = cellHead[rowBase + cxCell];
            while (j !== -1) {
              if (j !== i && this.active[j] === 1) {
                const odx = this.x[i] - this.x[j];
                const ody = this.y[i] - this.y[j];
                const minSep = rSelf + this.radius[j] - 1.0;
                const d2 = odx * odx + ody * ody;
                if (d2 < minSep * minSep && d2 > 0.001) {
                  const d = Math.sqrt(d2);
                  const push = (minSep - d) / minSep;
                  sepX += (odx / d) * push * 130;
                  sepY += (ody / d) * push * 130;
                }
              }
              j = cellNext[j];
            }
          }
        }
      }

      this.vx[i] += (accelX + sepX) * dt;
      this.vy[i] += (accelY + sepY) * dt;

      const spdSq = this.vx[i] * this.vx[i] + this.vy[i] * this.vy[i];
      const baseMax =
        type === ENEMY_SCRIB_PACK || type === ENEMY_SCRIB_SPIKE
          ? 30
          : type === ENEMY_SCRIB_CARRIER
            ? dist < 88 ? 31 : 20
            : type === ENEMY_SCRIB_WORM
              ? 27
              : type === ENEMY_SCRIB_SLASH || type === ENEMY_SCRIB_CHARGER
                ? 26
                : type === ENEMY_SCRIB_TANGLE
                  ? 24
                  : type === ENEMY_SCRIB_SPIRAL
                    ? 20
                    : type === ENEMY_SCRIB_WEB
                      ? 19
                      : type === ENEMY_SCRIB_MOTHER
                        ? 18
                        : type === ENEMY_SCRIB_CORE
                          ? 17
                          : 22;
      const maxSpd =
        this.hitCooldown[i] > 0
          ? 110
          : this.rushTimer[i] > 0
            ? (type === ENEMY_SCRIB_CHARGER ? 96 : 68)
            : (edible ? baseMax * 0.55 : baseMax) + Math.min(10, Math.max(0, (tideSpeedMul - 0.95) * 16));

      if (spdSq > maxSpd * maxSpd) {
        const s = maxSpd / Math.sqrt(spdSq);
        this.vx[i] *= s;
        this.vy[i] *= s;
      }

      this.vx[i] *= drag;
      this.vy[i] *= drag;
      this.x[i] += this.vx[i] * dt;
      this.y[i] += this.vy[i] * dt;

      // Orientación: todos los enemigos miran hacia la dirección en la que caminan
      if (spdSq > 1.2) {
        const targetAng = Math.atan2(this.vy[i], this.vx[i]);
        let diff = targetAng - this.angle[i];
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        this.angle[i] += diff * Math.min(1, dt * 9.5);
      }

      if (type === ENEMY_SCRIB_WORM) {
        this.updateTailSegments(i, type);
      }

      const hitRadius = this.radius[i] + 5.0;
      if (type !== ENEMY_SCRIB_CARRIER && this.hitCooldown[i] <= 0 && dist < hitRadius) {
        this.hitCooldown[i] = 1.05;
        this.vx[i] = -nx * 92;
        this.vy[i] = -ny * 92;
        onHit(nx, ny);
      }
    }
  }

  private updateTailSegments(i: number, _type: number): void {
    const segLen = 9.2;
    const wiggle = Math.sin(this.phase[i] * 1.35) * 1.85;
    const perpX = -Math.sin(this.angle[i]);
    const perpY = Math.cos(this.angle[i]);

    // Segmento 1 sigue a la cabeza
    let dx1 = this.seg1X[i] - this.x[i] + perpX * wiggle * 0.14;
    let dy1 = this.seg1Y[i] - this.y[i] + perpY * wiggle * 0.14;
    let d1 = Math.sqrt(dx1 * dx1 + dy1 * dy1) || 1;
    this.seg1X[i] = this.x[i] + (dx1 / d1) * segLen;
    this.seg1Y[i] = this.y[i] + (dy1 / d1) * segLen;

    // Segmento 2 sigue al segmento 1
    let dx2 = this.seg2X[i] - this.seg1X[i] - perpX * wiggle * 0.2;
    let dy2 = this.seg2Y[i] - this.seg1Y[i] - perpY * wiggle * 0.2;
    let d2 = Math.sqrt(dx2 * dx2 + dy2 * dy2) || 1;
    this.seg2X[i] = this.seg1X[i] + (dx2 / d2) * segLen;
    this.seg2Y[i] = this.seg1Y[i] + (dy2 / d2) * segLen;
  }

  reset(): void {
    this.active.fill(0);
    this.state.fill(0);
    this.rushTimer.fill(0);
    this.deathActive.fill(0);
    this.deathCursor = 0;
    this.activeCount = 0;
    this.recycledCount = 0;
    this.pendingBlastCount = 0;
    this.pendingSplitCount = 0;
    this.pendingCarrierCount = 0;
    this.chargeWindup.fill(0);
    this.chargeCooldown.fill(0);
    this.carrierLife.fill(0);
    this.spawnInvuln.fill(0);
    this.carrierSpawnTimer = 90;
    this.hpScale = 1;
    this.hpScaleByType.fill(1);
    this.spawnTimer = 2.0;
  }
}

export class PulsePool {
  readonly capacity: number;
  readonly x: Float32Array;
  readonly y: Float32Array;
  readonly radius: Float32Array;
  readonly maxRadius: Float32Array;
  readonly active: Uint8Array;
  private cursor = 0;

  constructor(capacity: number) {
    this.capacity = capacity;
    this.x = new Float32Array(capacity);
    this.y = new Float32Array(capacity);
    this.radius = new Float32Array(capacity);
    this.maxRadius = new Float32Array(capacity);
    this.active = new Uint8Array(capacity);
  }

  spawn(x: number, y: number, startR: number, maxR: number): void {
    const i = this.cursor;
    this.cursor = (i + 1) % this.capacity;
    this.x[i] = x;
    this.y[i] = y;
    this.radius[i] = startR;
    this.maxRadius[i] = maxR;
    this.active[i] = 1;
  }

  update(dt: number): void {
    for (let i = 0; i < this.capacity; i++) {
      if (this.active[i] === 0) continue;
      this.radius[i] += (this.maxRadius[i] - this.radius[i]) * Math.min(1, dt * 7.5) + dt * 28;
      if (this.radius[i] >= this.maxRadius[i]) {
        this.active[i] = 0;
      }
    }
  }

  reset(): void {
    this.active.fill(0);
    this.cursor = 0;
  }
}

// Ojos puramente estéticos que vigilan desde la oscuridad (píxel duro, sin superposición)
export class VoidEyePool {
  readonly capacity: number;
  readonly x: Float32Array;
  readonly y: Float32Array;
  readonly relAng: Float32Array; // ángulo anclado a la oscuridad de pantalla
  readonly relDist: Float32Array; // distancia desde el centro del aro (fija al moverse)
  readonly life: Float32Array;
  readonly maxLife: Float32Array;
  readonly rx: Float32Array;
  readonly ry: Float32Array;
  readonly blinkPhase: Float32Array;
  readonly openAmt: Float32Array;
  readonly closing: Uint8Array;
  readonly style: Uint8Array; // 0=punto/pequeño, 1=almendra compacta, 2=par doble diminuto
  readonly tilt: Int8Array;   // reservado (-1/0/1)
  readonly seed: Uint8Array;  // semilla 0..255
  readonly lookX: Float32Array; // dirección de reposo cuando aún no fijan al jugador
  readonly lookY: Float32Array;
  readonly active: Uint8Array;
  activeCount = 0;
  targetCount: number;
  swarmProgress = 0; // 0 = calma normal, 0..1 = masa acumulándose
  gazeLocked = 0;    // 0 = miran hacia otro lado, 1 = todos clavados en ti
  syncBlinkMul = 1;  // multiplicador breve del parpadeo colectivo previo a la erupción
  eyePx = 1;         // tamaño de píxel lógico de los ojos (1..3 según zoom, alta nitidez)
  ritualActive = false;
  ritualProgress = 0; // 0..1 durante los 20s previos a una oleada marcada
  ritualIntensity = 0; // 0 = 2:30, 0.5 = 5:00, 1.0 = 7:30

  private readonly initialTargetCount: number;
  private syncBlinkTimer = 0;
  private syncBlinkFired = 0;
  private lastEyePx = 1;
  private failedSpawnStreak = 0;
  private rngState = 0x9e3779b9;
  private spawnTimer = 1.6;

  constructor(capacity: number, initialTarget: number) {
    this.capacity = capacity;
    this.initialTargetCount = initialTarget;
    this.targetCount = initialTarget;
    this.x = new Float32Array(capacity);
    this.y = new Float32Array(capacity);
    this.relAng = new Float32Array(capacity);
    this.relDist = new Float32Array(capacity);
    this.life = new Float32Array(capacity);
    this.maxLife = new Float32Array(capacity);
    this.rx = new Float32Array(capacity);
    this.ry = new Float32Array(capacity);
    this.blinkPhase = new Float32Array(capacity);
    this.openAmt = new Float32Array(capacity);
    this.closing = new Uint8Array(capacity);
    this.style = new Uint8Array(capacity);
    this.tilt = new Int8Array(capacity);
    this.seed = new Uint8Array(capacity);
    this.lookX = new Float32Array(capacity);
    this.lookY = new Float32Array(capacity);
    this.active = new Uint8Array(capacity);
  }

  private getEyeBoundRadius(style: number, rx: number): number {
    const px = this.eyePx;
    if (style === 2) {
      // Par doble fino (15*px ancho total)
      return 8.0 * px;
    }
    if (style === 1) {
      // Almendra horizontal detallada (13*px + rabillos = 15*px)
      return 7.5 * px;
    }
    // Ojo pequeño detallado (9*px o 11*px)
    return (rx >= 3 ? 6.0 : 5.0) * px;
  }

  private rand(): number {
    let s = this.rngState;
    s ^= s << 13;
    s ^= s >>> 17;
    s ^= s << 5;
    this.rngState = s >>> 0;
    return (this.rngState & 0x00ffffff) / 0x01000000;
  }

  seedInitial(
    camX: number,
    camY: number,
    ringRadius: number,
    viewHalfW = 128,
    viewHalfH = 128
  ): void {
    this.reset();
    // Arranca con solo 2 ojos discretos en las esquinas oscuras de toda la pantalla
    const count = Math.min(2, this.targetCount);
    for (let k = 0; k < count; k++) {
      this.spawnOne(camX, camY, ringRadius, viewHalfW, viewHalfH);
    }
  }

  clearInstant(): void {
    this.active.fill(0);
    this.closing.fill(0);
    this.openAmt.fill(0);
    this.activeCount = 0;
    this.swarmProgress = 0;
    this.gazeLocked = 0;
    this.syncBlinkMul = 1;
    this.syncBlinkTimer = 0;
    this.syncBlinkFired = 0;
    this.ritualActive = false;
    this.ritualProgress = 0;
    this.ritualIntensity = 0;
  }

  // Consume instantáneamente todos los ojos activos y devuelve sus posiciones para partículas
  swallowAllInto(outX: Float32Array, outY: Float32Array): number {
    let count = 0;
    const cap = Math.min(outX.length, outY.length);
    for (let i = 0; i < this.capacity; i++) {
      if (this.active[i] === 0) continue;
      if (count < cap) {
        outX[count] = this.x[i];
        outY[count] = this.y[i];
        count++;
      }
      this.active[i] = 0;
      this.closing[i] = 0;
      this.openAmt[i] = 0;
    }
    this.activeCount = 0;
    this.swarmProgress = 0;
    this.gazeLocked = 0;
    this.syncBlinkMul = 1;
    this.syncBlinkTimer = 0;
    this.syncBlinkFired = 0;
    this.ritualActive = false;
    this.ritualProgress = 0;
    this.ritualIntensity = 0;
    this.spawnTimer = 2.6;
    return count;
  }

  private spawnOne(
    camX: number,
    camY: number,
    ringRadius: number,
    viewHalfW: number,
    viewHalfH: number
  ): boolean {
    const px = this.eyePx;
    const padX = Math.max(24, viewHalfW - 10 * px);
    const padY = Math.max(24, viewHalfH - 8 * px);
    const swarm = this.swarmProgress;
    const minDist = ringRadius + (swarm > 0.2 ? 12 : 16) + 5 * px;
    const minDistSq = minDist * minDist;

    // Elegir estilo y variante compactos ANTES de ubicar para garantizar cero superposición real
    const stRoll = this.rand();
    const style = stRoll < 0.46 ? 0 : stRoll < 0.78 ? 1 : 2;
    let eyeRx = 2;
    let eyeRy = 2;
    if (style === 0) {
      // Ojo pequeño detallado (9x5 o 11x7)
      eyeRx = this.rand() < 0.62 ? 2 : 3;
      eyeRy = eyeRx >= 3 ? 3 : 2;
    } else if (style === 1) {
      // Almendra horizontal entrecerrada (13x5 o 13x3)
      eyeRx = 3;
      eyeRy = this.rand() < 0.42 ? 1 : 2;
    } else {
      // Par doble fino simétrico (2×(5×5) o 2×(5×3))
      eyeRx = 2;
      eyeRy = this.rand() < 0.5 ? 2 : 1;
    }

    const newBoundR = this.getEyeBoundRadius(style, eyeRx);
    const spacingPad = this.ritualActive
      ? 1.15 * px
      : (swarm > 0.35 ? 2.6 : 6.0) * px;

    for (let i = 0; i < this.capacity; i++) {
      if (this.active[i] !== 0) continue;

      let ex = 0;
      let ey = 0;
      let relA = 0;
      let relD = 0;
      let placed = false;

      // En ritual repartimos los ojos progresivamente por toda la oscuridad (sin amontonarlos)
      const ringBias = !this.ritualActive && swarm > 0.12 && this.rand() < 0.65;
      for (let attempt = 0; attempt < 22; attempt++) {
        let rx: number;
        let ry: number;
        if (ringBias && attempt < 14) {
          const ang = this.rand() * Math.PI * 2;
          const dist = minDist + this.rand() * (46 + 14 * px);
          rx = Math.cos(ang) * dist;
          ry = Math.sin(ang) * dist;
          if (Math.abs(rx) > padX || Math.abs(ry) > padY) continue;
        } else {
          rx = (this.rand() * 2 - 1) * padX;
          ry = (this.rand() * 2 - 1) * padY;
          if (rx * rx + ry * ry < minDistSq) continue;
        }

        const candX = camX + rx;
        const candY = camY + ry;

        // Comprobación real por radio: nunca se pisan dos ojos
        let overlaps = false;
        for (let j = 0; j < this.capacity; j++) {
          if (this.active[j] === 0) continue;
          const dx = candX - this.x[j];
          const dy = candY - this.y[j];
          const otherR = this.getEyeBoundRadius(this.style[j], this.rx[j]);
          const minCenterDist = newBoundR + otherR + spacingPad;
          if (dx * dx + dy * dy < minCenterDist * minCenterDist) {
            overlaps = true;
            break;
          }
        }
        if (overlaps) continue;

        ex = candX;
        ey = candY;
        relA = Math.atan2(ry, rx);
        relD = Math.hypot(rx, ry);
        placed = true;
        break;
      }
      if (!placed) return false;

      this.x[i] = ex;
      this.y[i] = ey;
      this.relAng[i] = relA;
      this.relDist[i] = relD;
      this.maxLife[i] = this.ritualActive || swarm > 0.01 ? 30.0 : 4.6 + this.rand() * 5.2;
      this.life[i] = 0;
      this.style[i] = style;
      this.tilt[i] = 0;
      this.seed[i] = (this.rand() * 255) | 0;
      this.rx[i] = eyeRx;
      this.ry[i] = eyeRy;

      // En calma miran ligeramente a un lado en lugar de clavarse enseguida
      const idleAng = this.rand() * Math.PI * 2;
      this.lookX[i] = Math.cos(idleAng);
      this.lookY[i] = Math.sin(idleAng);

      this.blinkPhase[i] = this.ritualActive || swarm > 0.25 ? 99.0 : 1.6 + this.rand() * 2.6;
      this.openAmt[i] = 0;
      this.closing[i] = 0;
      this.active[i] = 1;
      this.activeCount++;
      return true;
    }
    return false;
  }

  update(
    dt: number,
    _cx: number,
    _cy: number,
    camX: number,
    camY: number,
    ringRadius: number,
    viewHalfW = 128,
    viewHalfH = 128,
    eyePx = 2
  ): void {
    const eyePxChanged = eyePx !== this.lastEyePx;
    this.lastEyePx = eyePx;
    this.eyePx = eyePx;
    // Mirada sincronizada: cuando sube la presión todos te fijan de golpe sin pestañear
    const targetLock = this.ritualActive || this.swarmProgress >= 0.18 ? 1 : 0;
    if (targetLock > this.gazeLocked) {
      this.gazeLocked = Math.min(1, this.gazeLocked + dt * 9.0);
    } else {
      this.gazeLocked = Math.max(0, this.gazeLocked - dt * 1.6);
    }

    // Parpadeo colectivo único justo antes de que reviente la olla de presión
    if (!this.ritualActive && this.swarmProgress >= 0.62 && this.syncBlinkFired === 0) {
      this.syncBlinkFired = 1;
      this.syncBlinkTimer = 0.22;
    } else if (this.swarmProgress < 0.24) {
      this.syncBlinkFired = 0;
    }
    if (this.syncBlinkTimer > 0) {
      this.syncBlinkTimer = Math.max(0, this.syncBlinkTimer - dt);
      const bp = 1 - this.syncBlinkTimer / 0.22;
      this.syncBlinkMul = bp < 0.45 ? 0.0 : 1.0;
    } else {
      this.syncBlinkMul = 1;
    }

    if ((this.ritualActive || this.swarmProgress > 0.01) && this.spawnTimer > 0.45) {
      this.spawnTimer = 0.45;
    }
    this.spawnTimer -= dt;
    if (this.spawnTimer <= 0) {
      if (this.ritualActive || this.swarmProgress > 0.01) {
        const p = this.ritualActive ? this.ritualProgress : this.swarmProgress;
        const bursts = this.ritualActive
          ? (p < 0.25 ? 2 : p < 0.55 ? 4 : 6)
          : (p < 0.45 ? 1 : p < 0.72 ? 2 : 3);
        let spawnedAny = false;
        for (let b = 0; b < bursts; b++) {
          if (this.activeCount >= this.targetCount) break;
          if (this.spawnOne(camX, camY, ringRadius, viewHalfW, viewHalfH)) {
            spawnedAny = true;
          } else {
            break;
          }
        }
        if (spawnedAny || this.activeCount >= this.targetCount) {
          this.failedSpawnStreak = 0;
          const interval = this.ritualActive
            ? Math.max(0.06, 0.34 - p * 0.28)
            : (p < 0.5 ? 0.95 - p * 0.95 : 0.46 - (p - 0.5) * 0.62);
          this.spawnTimer = Math.max(0.06, interval);
        } else {
          this.failedSpawnStreak = Math.min(5, this.failedSpawnStreak + 1);
          this.spawnTimer = 0.16 + this.failedSpawnStreak * 0.08;
        }
      } else {
        this.failedSpawnStreak = 0;
        this.spawnTimer = 1.6 + this.rand() * 1.9;
        if (this.activeCount < this.targetCount) {
          this.spawnOne(camX, camY, ringRadius, viewHalfW, viewHalfH);
        }
      }
    }

    const normalPad = 14 + 4 * this.eyePx;
    const minRingDist = ringRadius + (this.ritualActive ? 4.5 + 1.5 * this.eyePx : normalPad);
    let excessToClose = this.ritualActive ? 0 : Math.max(0, this.activeCount - this.targetCount);
    const bandStep = 10.5 * Math.max(1, this.eyePx * 0.74);
    for (let i = 0; i < this.capacity; i++) {
      if (this.active[i] === 0) continue;

      this.life[i] += dt;

      // Posición siempre fija a la oscuridad que rodea tu aro (nunca se quedan atrás al moverte)
      let ang = this.relAng[i];
      let d = this.relDist[i];

      // Si el aro crece normalmente, la oscuridad retrocede suavemente con los ojos (no se los come al caminar)
      if (!this.ritualActive && d < minRingDist) {
        d += (minRingDist - d) * Math.min(1, dt * 8.0);
      }

      // Durante el ritual de 20s, cada ojo inicia su acercamiento de forma escalonada y lenta
      if (this.ritualActive && this.closing[i] === 0) {
        const startAt = 0.14 + (this.seed[i] / 255) * 0.42;
        if (this.ritualProgress > startAt) {
          const localT = Math.min(1, (this.ritualProgress - startAt) / Math.max(0.28, 1 - startAt));
          const layer = this.seed[i] % 6; // 6 franjas concéntricas para que no se apelotonen
          const targetDist = ringRadius + 6 + layer * bandStep + (1 - localT) * 26;
          const pullSpeed = 4.2 + localT * localT * 16.5;
          if (d > targetDist) {
            d = Math.max(targetDist, d - pullSpeed * dt);
          } else if (d < ringRadius + 4.5) {
            d = ringRadius + 4.5;
          }
        } else if (d < minRingDist) {
          d = minRingDist;
        }
      }

      this.relAng[i] = ang;
      this.relDist[i] = d;
      this.x[i] = camX + Math.cos(ang) * d;
      this.y[i] = camY + Math.sin(ang) * d;

      if (excessToClose > 0 && this.closing[i] === 0 && this.life[i] > 1.2) {
        this.closing[i] = 1;
        excessToClose--;
      } else if (!this.ritualActive && eyePxChanged && this.closing[i] === 0) {
        const rI = this.getEyeBoundRadius(this.style[i], this.rx[i]);
        for (let j = 0; j < i; j++) {
          if (this.active[j] === 0 || this.closing[j] !== 0) continue;
          const rJ = this.getEyeBoundRadius(this.style[j], this.rx[j]);
          const minD = rI + rJ + 2.5 * this.eyePx;
          const dx = this.x[i] - this.x[j];
          const dy = this.y[i] - this.y[j];
          if (dx * dx + dy * dy < minD * minD) {
            this.closing[i] = 1;
            break;
          }
        }
      }

      if (this.closing[i] === 1 || (!this.ritualActive && this.swarmProgress <= 0.01 && this.life[i] >= this.maxLife[i])) {
        this.openAmt[i] -= dt * (this.closing[i] === 1 ? 6.5 : 1.45);
        if (this.openAmt[i] <= 0) {
          this.active[i] = 0;
          this.activeCount--;
        }
        continue;
      }

      // Apertura lenta al nacer; más seca cuando la presión aprieta
      const openDur = this.ritualActive
        ? 1.5 - this.ritualProgress * 1.15
        : this.swarmProgress > 0.01 ? Math.max(0.28, 0.8 - this.swarmProgress * 0.5) : 0.7;
      let desiredOpen = this.life[i] < openDur ? this.life[i] / Math.max(0.22, openDur) : 1;

      if (this.swarmProgress < 0.25) {
        this.blinkPhase[i] -= dt;
        if (this.blinkPhase[i] < 0 && this.blinkPhase[i] > -0.22) {
          const bp = -this.blinkPhase[i] / 0.22;
          const blinkMul = bp < 0.5 ? 1 - bp * 2 : (bp - 0.5) * 2;
          desiredOpen *= blinkMul;
        } else if (this.blinkPhase[i] <= -0.22) {
          this.blinkPhase[i] = 2.6 + this.rand() * 3.2;
        }
      }

      desiredOpen *= this.syncBlinkMul;
      this.openAmt[i] += (desiredOpen - this.openAmt[i]) * Math.min(1, dt * (this.syncBlinkTimer > 0 ? 22 : 9));
    }
  }

  reset(): void {
    this.active.fill(0);
    this.closing.fill(0);
    this.openAmt.fill(0);
    this.activeCount = 0;
    this.swarmProgress = 0;
    this.gazeLocked = 0;
    this.syncBlinkMul = 1;
    this.syncBlinkTimer = 0;
    this.syncBlinkFired = 0;
    this.failedSpawnStreak = 0;
    this.spawnTimer = 1.6;
    this.ritualActive = false;
    this.ritualProgress = 0;
    this.ritualIntensity = 0;
    this.targetCount = this.initialTargetCount;
  }
}
