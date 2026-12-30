// Minijefe procedural "El Arrastrado" (CrawlMiniboss) — cero GC:
// - Masa orgánica de tinta pura (~4.5–5× el jugador) con lóbulos, abdomen y cola Verlet pesada.
// - Dos brazos largos por cinemática inversa (IK de 2 huesos) que se clavan alternadamente para
//   arrastrar la masa y lanzan manotazos amplios que también empujan a la horda enemiga.
// - 5 ojos blancos asimétricos cuyas pupilas siguen de forma obsesiva al jugador.
// - Por la boca abre una grieta carmesí, marca una línea fija y dispara un rayo rojo gordo y derecho.

import { gameAudio } from './audio';
import { type Creature } from './creature';
import {
  type EnemyPool,
  STAIN_DRAG,
  STAIN_PUDDLE,
  type StainPool,
} from './entities';

export const MB_OFF = 0;
export const MB_CRAWL = 1;
export const MB_SWIPE_WINDUP = 2;
export const MB_SWIPE_ACTIVE = 3;
export const MB_SWIPE_RECOVER = 4;
export const MB_BEAM_WINDUP = 5;
export const MB_BEAM_FIRE = 6;
export const MB_BEAM_RECOVER = 7;
export const MB_DEAD = 8;

export const MINIBOSS_MAX_HP = 22000;
export const MINIBOSS_BODY_RADIUS = 38;
export const MINIBOSS_LOBE_COUNT = 5;
export const MINIBOSS_TAIL_NODES = 7;
export const MINIBOSS_TAIL_SEG_LEN = 14;
export const MINIBOSS_EYE_COUNT = 5;
export const MINIBOSS_ARM_SEG1 = 29;
export const MINIBOSS_ARM_SEG2 = 29;
export const MINIBOSS_SWIPE_REACH = 84;
export const MINIBOSS_SWIPE_HALF_ARC = 1.05; // ~120° de barrido total
export const MINIBOSS_BEAM_LENGTH = 640;
export const MINIBOSS_BEAM_HALF_W = 14;

const SWIPE_WINDUP_TIME = 0.42;
const SWIPE_ACTIVE_TIME = 0.22;
const SWIPE_RECOVER_TIME = 0.34;
const BEAM_WINDUP_TIME = 0.78;
const BEAM_FIRE_TIME = 0.85;
const BEAM_RECOVER_TIME = 0.38;
const ENRAGE_HP_RATIO = 0.45;

const BODY_HIT_LIGHT_LOSS = 22;
const SWIPE_HIT_LIGHT_LOSS = 24;
const BEAM_HIT_LIGHT_LOSS = 26;
const SWIPE_ENEMY_KNOCK = 310;
const SWIPE_ENEMY_DMG = 65;
const BEAM_ENEMY_KNOCK = 240;
const BEAM_ENEMY_DMG = 40;

// Posiciones relativas de los 5 ojos blancos desencajados a lo ancho de la frente chata
export const MB_EYE_FWD = new Float32Array([25.5, 24.0, 19.5, 18.0, 15.5]);
export const MB_EYE_LAT = new Float32Array([-7.5, 8.5, -17.5, 18.0, 1.5]);
export const MB_EYE_R = new Float32Array([5.4, 4.6, 3.6, 4.0, 3.0]);

export class CrawlMiniboss {
  state = MB_OFF;
  x = 0;
  y = 0;
  vx = 0;
  vy = 0;
  heading = 0;
  hp = MINIBOSS_MAX_HP;
  maxHp = MINIBOSS_MAX_HP;
  hurtFlash = 0;
  time = 0;
  breathPhase = 0;
  squash = 0;

  // Abdomen pesado que se arrastra detrás
  abdX = 0;
  abdY = 0;

  // Lóbulos orgánicos alrededor del núcleo
  readonly lobeAngle = new Float32Array(MINIBOSS_LOBE_COUNT);
  readonly lobeDist = new Float32Array(MINIBOSS_LOBE_COUNT);
  readonly lobeRadius = new Float32Array(MINIBOSS_LOBE_COUNT);
  readonly lobeWorldX = new Float32Array(MINIBOSS_LOBE_COUNT);
  readonly lobeWorldY = new Float32Array(MINIBOSS_LOBE_COUNT);

  // 2 brazos masivos (0 = izquierdo, 1 = derecho)
  readonly armShoulderX = new Float32Array(2);
  readonly armShoulderY = new Float32Array(2);
  readonly armElbowX = new Float32Array(2);
  readonly armElbowY = new Float32Array(2);
  readonly armHandX = new Float32Array(2);
  readonly armHandY = new Float32Array(2);
  readonly armTargetX = new Float32Array(2);
  readonly armTargetY = new Float32Array(2);
  readonly armStepStartX = new Float32Array(2);
  readonly armStepStartY = new Float32Array(2);
  readonly armStepProg = new Float32Array(2); // 0..1 mientras levanta y vuelve a clavar
  readonly armPlanted = new Uint8Array(2);
  private crawlTurn = 0; // 0 = izq, 1 = der
  private crawlTimer = 0.25;
  private stainDropTimer = 0.3;

  // Cola Verlet pesada
  readonly tailX = new Float32Array(MINIBOSS_TAIL_NODES);
  readonly tailY = new Float32Array(MINIBOSS_TAIL_NODES);
  readonly tailPrevX = new Float32Array(MINIBOSS_TAIL_NODES);
  readonly tailPrevY = new Float32Array(MINIBOSS_TAIL_NODES);

  // Mirada obsesiva hacia el jugador + parpadeo independiente por ojo (cero GC)
  lookX = 0;
  lookY = 0;
  eyeJitterX = 0;
  eyeJitterY = 0;
  readonly eyeBlinkTimer = new Float32Array(MINIBOSS_EYE_COUNT);
  readonly eyeBlinkDur = new Float32Array(MINIBOSS_EYE_COUNT);
  readonly eyeOpen = new Float32Array(MINIBOSS_EYE_COUNT);
  private readonly eyeBlinkElapsed = new Float32Array(MINIBOSS_EYE_COUNT);

  // Temporizadores y datos de ataques
  stateTimer = 0;
  stateDuration = 1;
  swipeCooldown = 1.8;
  beamCooldown = 5.2;
  swipeArm = 0;
  swipeStartAng = 0;
  swipeEndAng = 0;
  swipeCurrentAng = 0;
  swipePlayerHit = false;
  swipeEnemiesHitTick = false;

  beamAng = 0;
  beamDirX = 1;
  beamDirY = 0;
  beamMouthX = 0;
  beamMouthY = 0;
  beamOpenAmount = 0; // 0..1 apertura de la boca carmesí
  private beamEnemyTick = 0;
  private beamShakeTick = 0;

  // Muerte
  deathBlastTimer = 0;
  private rngState = 0x9e3779b9;

  constructor() {
    this.reset();
  }

  private rand(): number {
    let s = this.rngState;
    s ^= s << 13;
    s ^= s >>> 17;
    s ^= s << 5;
    this.rngState = s >>> 0;
    return (this.rngState & 0x00ffffff) / 0x01000000;
  }

  reset(): void {
    this.state = MB_OFF;
    this.x = 0;
    this.y = 0;
    this.vx = 0;
    this.vy = 0;
    this.heading = 0;
    this.hp = MINIBOSS_MAX_HP;
    this.maxHp = MINIBOSS_MAX_HP;
    this.hurtFlash = 0;
    this.time = 0;
    this.breathPhase = 0;
    this.squash = 0;
    this.abdX = 0;
    this.abdY = 0;
    this.crawlTurn = 0;
    this.crawlTimer = 0.25;
    this.stainDropTimer = 0.35;
    this.stateTimer = 0;
    this.stateDuration = 1;
    this.swipeCooldown = 1.3;
    this.beamCooldown = 3.8;
    this.swipeArm = 0;
    this.swipePlayerHit = false;
    this.swipeEnemiesHitTick = false;
    this.beamAng = 0;
    this.beamDirX = 1;
    this.beamDirY = 0;
    this.beamOpenAmount = 0;
    this.beamEnemyTick = 0;
    this.beamShakeTick = 0;
    this.deathBlastTimer = 0;

    for (let i = 0; i < MINIBOSS_LOBE_COUNT; i++) {
      this.lobeAngle[i] = (i / MINIBOSS_LOBE_COUNT) * Math.PI * 2;
      this.lobeDist[i] = 22 + (i % 2) * 8;
      this.lobeRadius[i] = 17 + (i % 3) * 3.5;
    }

    for (let i = 0; i < MINIBOSS_EYE_COUNT; i++) {
      this.eyeOpen[i] = 1;
      this.eyeBlinkDur[i] = 0;
      this.eyeBlinkElapsed[i] = 0;
      // Escalonar el primer parpadeo de cada ojo para que nunca cierren todos a la vez
      this.eyeBlinkTimer[i] = 0.8 + i * 0.92 + this.rand() * 1.6;
    }
  }

  isAlive(): boolean {
    return this.state !== MB_OFF && this.state !== MB_DEAD;
  }

  isEnraged(): boolean {
    return this.isAlive() && this.hp <= this.maxHp * ENRAGE_HP_RATIO;
  }

  spawnNearPlayer(px: number, py: number, angle = -0.82, dist = 138, maxHp = MINIBOSS_MAX_HP): void {
    this.reset();
    this.x = px + Math.cos(angle) * dist;
    this.y = py + Math.sin(angle) * dist;
    this.heading = Math.atan2(py - this.y, px - this.x);
    this.maxHp = maxHp;
    this.hp = maxHp;
    this.lookX = px;
    this.lookY = py;

    const backX = -Math.cos(this.heading);
    const backY = -Math.sin(this.heading);
    this.abdX = this.x + backX * 26;
    this.abdY = this.y + backY * 26;

    for (let n = 0; n < MINIBOSS_TAIL_NODES; n++) {
      const tx = this.abdX + backX * (n * MINIBOSS_TAIL_SEG_LEN + 4);
      const ty = this.abdY + backY * (n * MINIBOSS_TAIL_SEG_LEN + 4);
      this.tailX[n] = tx;
      this.tailY[n] = ty;
      this.tailPrevX[n] = tx;
      this.tailPrevY[n] = ty;
    }

    this.updateShouldersAndLobes(0);
    for (let side = 0; side < 2; side++) {
      const sign = side === 0 ? -1 : 1;
      const sideX = -Math.sin(this.heading) * sign;
      const sideY = Math.cos(this.heading) * sign;
      const hx = this.x + Math.cos(this.heading) * 34 + sideX * 52;
      const hy = this.y + Math.sin(this.heading) * 34 + sideY * 52;
      this.armHandX[side] = hx;
      this.armHandY[side] = hy;
      this.armTargetX[side] = hx;
      this.armTargetY[side] = hy;
      this.armStepStartX[side] = hx;
      this.armStepStartY[side] = hy;
      this.armStepProg[side] = 1;
      this.armPlanted[side] = 1;
      this.solveArmIK(side);
    }

    this.updateMouthPos();
    this.state = MB_CRAWL;
  }

  findHit(px: number, py: number, padR: number): boolean {
    if (!this.isAlive()) return false;
    const dx = px - this.x;
    const dy = py - this.y;
    const r = MINIBOSS_BODY_RADIUS + padR;
    if (dx * dx + dy * dy <= r * r) return true;
    const adx = px - this.abdX;
    const ady = py - this.abdY;
    const ar = 27 + padR;
    return adx * adx + ady * ady <= ar * ar;
  }

  damage(amount: number, stains: StainPool, onDefeat?: (x: number, y: number) => void): boolean {
    if (!this.isAlive() || amount <= 0) return false;
    this.hp -= amount;
    this.hurtFlash = 0.14;
    if (this.hp <= 0) {
      this.hp = 0;
      this.state = MB_DEAD;
      this.deathBlastTimer = 0.5;
      this.beamOpenAmount = 0;
      // Explosión de manchas al caer
      for (let k = 0; k < 7; k++) {
        const a = (k / 7) * Math.PI * 2 + this.rand() * 0.4;
        const d = 8 + this.rand() * 28;
        stains.spawn(
          this.x + Math.cos(a) * d,
          this.y + Math.sin(a) * d,
          Math.cos(a),
          Math.sin(a),
          14 + this.rand() * 10,
          STAIN_PUDDLE
        );
      }
      if (onDefeat) onDefeat(this.x, this.y);
      return true;
    }
    return false;
  }

  private solveArmIK(side: number): void {
    const sx = this.armShoulderX[side];
    const sy = this.armShoulderY[side];
    const tx = this.armHandX[side];
    const ty = this.armHandY[side];

    const dx = tx - sx;
    const dy = ty - sy;
    const rawDist = Math.sqrt(dx * dx + dy * dy) || 0.001;
    const maxReach = MINIBOSS_ARM_SEG1 + MINIBOSS_ARM_SEG2 - 2;
    const minReach = 14;
    const d = Math.max(minReach, Math.min(maxReach, rawDist));
    const nx = dx / rawDist;
    const ny = dy / rawDist;

    // Clampeo suave de la mano si el cuerpo se aleja mucho
    if (rawDist > maxReach) {
      this.armHandX[side] = sx + nx * maxReach;
      this.armHandY[side] = sy + ny * maxReach;
    }

    const l1 = MINIBOSS_ARM_SEG1;
    const l2 = MINIBOSS_ARM_SEG2;
    const cosA = Math.max(-1, Math.min(1, (l1 * l1 + d * d - l2 * l2) / (2 * l1 * d)));
    const sinA = Math.sqrt(Math.max(0, 1 - cosA * cosA));
    const bendSign = side === 0 ? -1 : 1;
    const px = -ny * bendSign;
    const py = nx * bendSign;

    this.armElbowX[side] = sx + (nx * cosA + px * sinA) * l1;
    this.armElbowY[side] = sy + (ny * cosA + py * sinA) * l1;
  }

  private updateShouldersAndLobes(dt: number): void {
    const cosH = Math.cos(this.heading);
    const sinH = Math.sin(this.heading);
    const sideX = -sinH;
    const sideY = cosH;

    // Hombros hundidos y anchos dentro de la masa para que el brazo nazca natural del cuerpo
    this.armShoulderX[0] = this.x + cosH * 8 - sideX * 26;
    this.armShoulderY[0] = this.y + sinH * 8 - sideY * 26;
    this.armShoulderX[1] = this.x + cosH * 8 + sideX * 26;
    this.armShoulderY[1] = this.y + sinH * 8 + sideY * 26;

    for (let i = 0; i < MINIBOSS_LOBE_COUNT; i++) {
      this.lobeAngle[i] += (i % 2 === 0 ? 0.52 : -0.44) * dt;
      const a = this.lobeAngle[i] + this.heading * 0.4;
      const r = this.lobeDist[i] + Math.sin(this.time * 2.1 + i * 1.9) * 3.5;
      this.lobeWorldX[i] = this.x + Math.cos(a) * r;
      this.lobeWorldY[i] = this.y + Math.sin(a) * r;
    }
  }

  private updateMouthPos(): void {
    this.beamMouthX = this.x + Math.cos(this.heading) * 33;
    this.beamMouthY = this.y + Math.sin(this.heading) * 33;
  }

  private updateTail(dt: number): void {
    const backX = -Math.cos(this.heading);
    const backY = -Math.sin(this.heading);
    const sideX = -backY;
    const sideY = backX;

    // Anclar la raíz de la cola bien dentro del abdomen para fusión continua
    this.tailX[0] = this.abdX + backX * 4;
    this.tailY[0] = this.abdY + backY * 4;
    this.tailPrevX[0] = this.tailX[0];
    this.tailPrevY[0] = this.tailY[0];

    const drag = Math.exp(-5.0 * dt);
    for (let i = 1; i < MINIBOSS_TAIL_NODES; i++) {
      const cx = this.tailX[i];
      const cy = this.tailY[i];
      const vx = (cx - this.tailPrevX[i]) * drag;
      const vy = (cy - this.tailPrevY[i]) * drag;
      this.tailPrevX[i] = cx;
      this.tailPrevY[i] = cy;
      const sway = Math.sin(this.time * 2.4 - i * 0.72) * (6 + i * 3.0) * dt;
      // Rigidez suave en los primeros nodos para que la cola salga alineada del cuerpo sin quebrarse
      const spineAlign = i === 1 ? 68 : i === 2 ? 32 : 12;
      this.tailX[i] = cx + vx + sideX * sway + backX * spineAlign * dt;
      this.tailY[i] = cy + vy + sideY * sway + backY * spineAlign * dt;
    }

    for (let iter = 0; iter < 3; iter++) {
      for (let i = 1; i < MINIBOSS_TAIL_NODES; i++) {
        const dx = this.tailX[i] - this.tailX[i - 1];
        const dy = this.tailY[i] - this.tailY[i - 1];
        const d = Math.sqrt(dx * dx + dy * dy) || 0.001;
        const diff = (d - MINIBOSS_TAIL_SEG_LEN) / d;
        if (i === 1) {
          this.tailX[i] -= dx * diff;
          this.tailY[i] -= dy * diff;
        } else {
          this.tailX[i - 1] += dx * diff * 0.25;
          this.tailY[i - 1] += dy * diff * 0.25;
          this.tailX[i] -= dx * diff * 0.75;
          this.tailY[i] -= dy * diff * 0.75;
        }
      }
    }
  }

  private turnHeadingToward(targetAng: number, maxRate: number, dt: number): void {
    let diff = targetAng - this.heading;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    const step = maxRate * dt;
    if (diff > step) diff = step;
    else if (diff < -step) diff = -step;
    this.heading += diff;
  }

  private startSwipe(creature: Creature): void {
    const toPlayerAng = Math.atan2(creature.y - this.y, creature.x - this.x);
    let rel = toPlayerAng - this.heading;
    while (rel > Math.PI) rel -= Math.PI * 2;
    while (rel < -Math.PI) rel += Math.PI * 2;
    const side = rel >= 0 ? 1 : 0; // derecho si está a la derecha
    this.swipeArm = side;
    const sign = side === 0 ? -1 : 1;
    // Se arma bien atrás/afuera y barre cruzando hacia adelante y el lado opuesto
    this.swipeStartAng = this.heading + sign * 2.05;
    this.swipeEndAng = this.heading - sign * 0.75;
    this.swipeCurrentAng = this.swipeStartAng;
    this.swipePlayerHit = false;
    this.swipeEnemiesHitTick = false;
    this.state = MB_SWIPE_WINDUP;
    this.stateTimer = 0;
    this.stateDuration = this.isEnraged() ? 0.31 : SWIPE_WINDUP_TIME;
    this.vx *= 0.25;
    this.vy *= 0.25;
    gameAudio.playHit(8);
  }

  private startBeam(creature: Creature): void {
    this.beamAng = Math.atan2(creature.y - this.y, creature.x - this.x);
    this.heading = this.beamAng;
    this.beamDirX = Math.cos(this.beamAng);
    this.beamDirY = Math.sin(this.beamAng);
    this.beamEnemyTick = 0;
    this.beamShakeTick = 0;
    this.state = MB_BEAM_WINDUP;
    this.stateTimer = 0;
    this.stateDuration = this.isEnraged() ? 0.62 : BEAM_WINDUP_TIME;
    this.vx *= 0.12;
    this.vy *= 0.12;
    creature.shake = Math.max(creature.shake, 0.26);
  }

  update(
    dt: number,
    creature: Creature,
    enemies: EnemyPool,
    stains: StainPool,
    onPlayerHit: (dirX: number, dirY: number, lightLoss: number, knockMul: number) => void
  ): void {
    if (this.state === MB_OFF) return;

    this.time += dt;
    this.breathPhase += dt * 2.4;
    if (this.hurtFlash > 0) this.hurtFlash = Math.max(0, this.hurtFlash - dt);
    if (this.squash > 0) this.squash = Math.max(0, this.squash - dt * 2.6);

    if (this.state === MB_DEAD) {
      if (this.deathBlastTimer > 0) {
        this.deathBlastTimer = Math.max(0, this.deathBlastTimer - dt);
      }
      return;
    }

    // Seguimiento enfermizo de los ojos blancos hacia el jugador
    this.lookX = creature.x;
    this.lookY = creature.y;
    const jAmp = this.state === MB_BEAM_WINDUP || this.state === MB_BEAM_FIRE ? 1.15 : 0.42;
    this.eyeJitterX = Math.sin(this.time * 43) * jAmp;
    this.eyeJitterY = Math.cos(this.time * 51) * jAmp;

    const dxP = creature.x - this.x;
    const dyP = creature.y - this.y;
    const distP = Math.sqrt(dxP * dxP + dyP * dyP) || 1;
    const toPX = dxP / distP;
    const toPY = dyP / distP;
    const angP = Math.atan2(dyP, dxP);

    if (this.swipeCooldown > 0) this.swipeCooldown -= dt;
    if (this.beamCooldown > 0) this.beamCooldown -= dt;

    const enraged = this.isEnraged();
    // Parpadeo asincrónico independiente (fijo y abierto al disparar el rayo)
    const forceWideOpen = this.state === MB_BEAM_FIRE;
    for (let i = 0; i < MINIBOSS_EYE_COUNT; i++) {
      if (forceWideOpen) {
        this.eyeOpen[i] = 1;
        this.eyeBlinkDur[i] = 0;
        this.eyeBlinkElapsed[i] = 0;
      } else if (this.eyeBlinkDur[i] > 0) {
        this.eyeBlinkElapsed[i] += dt;
        const u = this.eyeBlinkElapsed[i] / this.eyeBlinkDur[i];
        if (u >= 1) {
          this.eyeOpen[i] = 1;
          this.eyeBlinkDur[i] = 0;
          this.eyeBlinkElapsed[i] = 0;
          this.eyeBlinkTimer[i] =
            (enraged ? 1.15 : 1.85) + this.rand() * (enraged ? 2.6 : 4.1);
        } else {
          // Cierre rápido, breve pausa cerrada y reapertura brusca
          const tri = u < 0.45 ? u / 0.45 : u < 0.58 ? 1 : 1 - (u - 0.58) / 0.42;
          this.eyeOpen[i] = Math.max(0.06, 1 - tri * tri);
        }
      } else {
        this.eyeOpen[i] = 1;
        this.eyeBlinkTimer[i] -= dt;
        if (this.eyeBlinkTimer[i] <= 0) {
          this.eyeBlinkDur[i] = 0.14 + this.rand() * 0.08;
          this.eyeBlinkElapsed[i] = 0;
        }
      }
    }

    if (this.state === MB_CRAWL) {
      this.beamOpenAmount = Math.max(0, this.beamOpenAmount - dt * 3.5);
      this.turnHeadingToward(angP, enraged ? 2.35 : 1.85, dt);

      // Cadencia pesada: alterna brazo izq / der para arrastrarse con tirones
      this.crawlTimer -= dt;
      if (this.crawlTimer <= 0) {
        const side = this.crawlTurn;
        this.crawlTurn = 1 - this.crawlTurn;
        const sign = side === 0 ? -1 : 1;
        const sideX = -Math.sin(this.heading) * sign;
        const sideY = Math.cos(this.heading) * sign;

        this.armStepStartX[side] = this.armHandX[side];
        this.armStepStartY[side] = this.armHandY[side];
        this.armTargetX[side] = this.x + Math.cos(this.heading) * 44 + sideX * 36;
        this.armTargetY[side] = this.y + Math.sin(this.heading) * 44 + sideY * 36;
        this.armStepProg[side] = 0;
        this.armPlanted[side] = 0;
        this.crawlTimer = enraged ? 0.34 : 0.48;
      }

      // Avanzar los brazos en paso y jalar la masa cuando el brazo se clava en la piedra
      let pullForce = 0;
      const stepRate = enraged ? 3.2 : 2.7;
      for (let side = 0; side < 2; side++) {
        if (this.armStepProg[side] < 1) {
          this.armStepProg[side] = Math.min(1, this.armStepProg[side] + dt * stepRate);
          const u = this.armStepProg[side];
          const ease = 1 - (1 - u) * (1 - u);
          this.armHandX[side] =
            this.armStepStartX[side] + (this.armTargetX[side] - this.armStepStartX[side]) * ease;
          this.armHandY[side] =
            this.armStepStartY[side] + (this.armTargetY[side] - this.armStepStartY[side]) * ease;
          if (u >= 1 && this.armPlanted[side] === 0) {
            this.armPlanted[side] = 1;
            pullForce += 1;
            stains.spawn(this.armHandX[side], this.armHandY[side], toPX, toPY, 10, STAIN_PUDDLE);
            creature.shake = Math.max(creature.shake, enraged ? 0.22 : 0.16);
          }
        }
      }
      if (pullForce > 0) {
        const heave = enraged ? 116 : 92;
        this.vx += Math.cos(this.heading) * heave;
        this.vy += Math.sin(this.heading) * heave;
        this.squash = Math.min(0.28, this.squash + 0.18);
      }

      // Transiciones tácticas
      if (this.beamCooldown <= 0 && distP >= 56 && distP <= 265) {
        this.startBeam(creature);
      } else if (this.swipeCooldown <= 0 && distP <= MINIBOSS_SWIPE_REACH - 8) {
        this.startSwipe(creature);
      }
    } else if (this.state === MB_SWIPE_WINDUP) {
      this.stateTimer += dt;
      const u = Math.min(1, this.stateTimer / this.stateDuration);
      const side = this.swipeArm;
      const reach = 58 + u * 12;
      const ang = this.swipeStartAng;
      this.armHandX[side] += (this.x + Math.cos(ang) * reach - this.armHandX[side]) * Math.min(1, dt * 11);
      this.armHandY[side] += (this.y + Math.sin(ang) * reach - this.armHandY[side]) * Math.min(1, dt * 11);

      if (this.stateTimer >= this.stateDuration) {
        this.state = MB_SWIPE_ACTIVE;
        this.stateTimer = 0;
        this.stateDuration = SWIPE_ACTIVE_TIME;
        creature.shake = Math.max(creature.shake, 0.36);
        gameAudio.playDeath(1, 8);
      }
    } else if (this.state === MB_SWIPE_ACTIVE) {
      this.stateTimer += dt;
      const u = Math.min(1, this.stateTimer / this.stateDuration);
      const ease = 1 - (1 - u) * (1 - u) * (1 - u);
      const side = this.swipeArm;
      const ang = this.swipeStartAng + (this.swipeEndAng - this.swipeStartAng) * ease;
      this.swipeCurrentAng = ang;
      const handReach = MINIBOSS_SWIPE_REACH - 10;
      const hx = this.x + Math.cos(ang) * handReach;
      const hy = this.y + Math.sin(ang) * handReach;
      this.armHandX[side] = hx;
      this.armHandY[side] = hy;

      if (!this.swipeEnemiesHitTick && u >= 0.32) {
        this.swipeEnemiesHitTick = true;
        stains.spawn(hx, hy, -Math.sin(ang), Math.cos(ang), 14, STAIN_DRAG);
        // Empujar violentamente a todos los enemigos en el barrido del manotazo
        const midAng = this.heading;
        const reachSq = (MINIBOSS_SWIPE_REACH + 16) * (MINIBOSS_SWIPE_REACH + 16);
        for (let e = 0; e < enemies.capacity; e++) {
          if (enemies.active[e] === 0) continue;
          const ex = enemies.x[e] - this.x;
          const ey = enemies.y[e] - this.y;
          const dSq = ex * ex + ey * ey;
          if (dSq > reachSq || dSq < 1) continue;
          const ea = Math.atan2(ey, ex);
          let da = ea - midAng;
          while (da > Math.PI) da -= Math.PI * 2;
          while (da < -Math.PI) da += Math.PI * 2;
          if (Math.abs(da) <= MINIBOSS_SWIPE_HALF_ARC + 0.25) {
            const ed = Math.sqrt(dSq);
            const nx = ex / ed;
            const ny = ey / ed;
            const tangX = (side === 0 ? 1 : -1) * -ny;
            const tangY = (side === 0 ? 1 : -1) * nx;
            const kx = nx * 0.65 + tangX * 0.35;
            const ky = ny * 0.65 + tangY * 0.35;
            enemies.applyKnock(e, kx, ky, SWIPE_ENEMY_KNOCK);
            enemies.damage(e, SWIPE_ENEMY_DMG, kx, ky, true);
          }
        }
      }

      // Impacto contra el jugador si está dentro del barrido
      if (!this.swipePlayerHit && distP <= MINIBOSS_SWIPE_REACH + 6) {
        let da = angP - this.heading;
        while (da > Math.PI) da -= Math.PI * 2;
        while (da < -Math.PI) da += Math.PI * 2;
        if (Math.abs(da) <= MINIBOSS_SWIPE_HALF_ARC) {
          this.swipePlayerHit = true;
          onPlayerHit(toPX, toPY, SWIPE_HIT_LIGHT_LOSS, 1.35);
          creature.shake = Math.max(creature.shake, 0.62);
        }
      }

      if (this.stateTimer >= this.stateDuration) {
        this.state = MB_SWIPE_RECOVER;
        this.stateTimer = 0;
        this.stateDuration = enraged ? 0.24 : SWIPE_RECOVER_TIME;
        this.swipeCooldown = enraged ? 1.35 : 1.95;
      }
    } else if (this.state === MB_SWIPE_RECOVER) {
      this.stateTimer += dt;
      if (this.stateTimer >= this.stateDuration) {
        this.state = MB_CRAWL;
        this.crawlTimer = 0.2;
      }
    } else if (this.state === MB_BEAM_WINDUP) {
      this.stateTimer += dt;
      const u = Math.min(1, this.stateTimer / this.stateDuration);
      this.beamOpenAmount = Math.min(1, u * 1.15);
      // Plantar ambos brazos firmes hacia afuera para anclarse al disparar
      const sideX = -Math.sin(this.heading);
      const sideY = Math.cos(this.heading);
      for (let side = 0; side < 2; side++) {
        const s = side === 0 ? -1 : 1;
        const ax = this.x + Math.cos(this.heading) * 24 + sideX * s * 46;
        const ay = this.y + Math.sin(this.heading) * 24 + sideY * s * 46;
        this.armHandX[side] += (ax - this.armHandX[side]) * Math.min(1, dt * 8);
        this.armHandY[side] += (ay - this.armHandY[side]) * Math.min(1, dt * 8);
      }
      creature.shake = Math.max(creature.shake, 0.12 + u * 0.22);

      if (this.stateTimer >= this.stateDuration) {
        this.state = MB_BEAM_FIRE;
        this.stateTimer = 0;
        this.stateDuration = BEAM_FIRE_TIME;
        this.beamEnemyTick = 0;
        this.beamShakeTick = 0;
        // Pequeño retroceso por el fogonazo
        this.vx -= this.beamDirX * 42;
        this.vy -= this.beamDirY * 42;
        this.squash = 0.28;
        creature.shake = Math.max(creature.shake, 0.82);
        gameAudio.playEyeSwallowWave();
      }
    } else if (this.state === MB_BEAM_FIRE) {
      this.stateTimer += dt;
      this.beamOpenAmount = 1;
      this.beamShakeTick -= dt;
      if (this.beamShakeTick <= 0) {
        this.beamShakeTick = 0.08;
        creature.shake = Math.max(creature.shake, 0.56);
      }

      this.updateMouthPos();
      const bx = this.beamDirX;
      const by = this.beamDirY;
      const mx = this.beamMouthX;
      const my = this.beamMouthY;

      // Colisión recta del rayo con el jugador
      const relPX = creature.x - mx;
      const relPY = creature.y - my;
      const projP = relPX * bx + relPY * by;
      if (projP >= -6 && projP <= MINIBOSS_BEAM_LENGTH) {
        const perp = Math.abs(relPX * -by + relPY * bx);
        if (perp <= MINIBOSS_BEAM_HALF_W + 7.5) {
          const sideSign = relPX * -by + relPY * bx >= 0 ? 1 : -1;
          onPlayerHit(-by * sideSign, bx * sideSign, BEAM_HIT_LIGHT_LOSS, 1.25);
        }
      }

      // Barrer y apartar a los enemigos alcanzados por el rayo rojo
      this.beamEnemyTick -= dt;
      if (this.beamEnemyTick <= 0) {
        this.beamEnemyTick = 0.14;
        for (let e = 0; e < enemies.capacity; e++) {
          if (enemies.active[e] === 0) continue;
          const ex = enemies.x[e] - mx;
          const ey = enemies.y[e] - my;
          const proj = ex * bx + ey * by;
          if (proj < -4 || proj > MINIBOSS_BEAM_LENGTH) continue;
          const signedPerp = ex * -by + ey * bx;
          if (Math.abs(signedPerp) <= MINIBOSS_BEAM_HALF_W + enemies.radius[e] + 4) {
            const s = signedPerp >= 0 ? 1 : -1;
            enemies.applyKnock(e, -by * s + bx * 0.4, bx * s + by * 0.4, BEAM_ENEMY_KNOCK);
            enemies.damage(e, BEAM_ENEMY_DMG, bx, by, true);
          }
        }
      }

      if (this.stateTimer >= this.stateDuration) {
        this.state = MB_BEAM_RECOVER;
        this.stateTimer = 0;
        this.stateDuration = enraged ? 0.28 : BEAM_RECOVER_TIME;
        this.beamCooldown = enraged ? 3.4 : 4.8;
      }
    } else if (this.state === MB_BEAM_RECOVER) {
      this.stateTimer += dt;
      this.beamOpenAmount = Math.max(0, 1 - this.stateTimer / this.stateDuration);
      if (this.stateTimer >= this.stateDuration) {
        this.state = MB_CRAWL;
        this.crawlTimer = 0.25;
      }
    }

    // Física pesada del cuerpo
    const drag = Math.exp(-3.8 * dt);
    this.vx *= drag;
    this.vy *= drag;
    this.x += this.vx * dt;
    this.y += this.vy * dt;

    // Rastro sutil de tinta arrastrada
    this.stainDropTimer -= dt;
    if (this.stainDropTimer <= 0 && (Math.abs(this.vx) + Math.abs(this.vy) > 10)) {
      this.stainDropTimer = 0.42;
      stains.spawn(this.abdX, this.abdY, -Math.cos(this.heading), -Math.sin(this.heading), 9.5, STAIN_DRAG);
    }

    // Abdomen sigue con retraso elástico pesado
    const targetAbdX = this.x - Math.cos(this.heading) * 26;
    const targetAbdY = this.y - Math.sin(this.heading) * 26;
    const abdEase = Math.min(1, dt * 6.5);
    this.abdX += (targetAbdX - this.abdX) * abdEase;
    this.abdY += (targetAbdY - this.abdY) * abdEase;

    this.updateShouldersAndLobes(dt);
    this.solveArmIK(0);
    this.solveArmIK(1);
    this.updateTail(dt);
    this.updateMouthPos();

    // Suave empujón de la masa contra la horda enemiga
    const bodyPushR = MINIBOSS_BODY_RADIUS + 8;
    const bodyPushRSq = bodyPushR * bodyPushR;
    for (let e = 0; e < enemies.capacity; e++) {
      if (enemies.active[e] === 0) continue;
      const ex = enemies.x[e] - this.x;
      const ey = enemies.y[e] - this.y;
      const dSq = ex * ex + ey * ey;
      if (dSq < bodyPushRSq && dSq > 0.1) {
        const d = Math.sqrt(dSq);
        const push = (bodyPushR - d) * 3.8 * dt;
        const nx = ex / d;
        const ny = ey / d;
        enemies.x[e] += nx * push;
        enemies.y[e] += ny * push;
      }
    }

    // Colisión sólida suave del cuerpo con el jugador (evita traspasarlo)
    const minSep = MINIBOSS_BODY_RADIUS + 8.5;
    if (distP < minSep) {
      const overlap = minSep - distP;
      creature.x += toPX * overlap * 0.9;
      creature.y += toPY * overlap * 0.9;
      onPlayerHit(toPX, toPY, BODY_HIT_LIGHT_LOSS, 1.0);
    }
  }
}
