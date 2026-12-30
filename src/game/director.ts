// Director modular de hordas basado en Créditos de Amenaza + Ramas + Recetas de Encuentro (cero GC):
// - No usa horarios rígidos ni IDs fijos de enemigos: lee todo desde enemyRegistry.ts.
// - Combina una curva psicológica de diente de sierra (ACECHO -> PRESIÓN -> MAREA -> COSECHA)
//   con economía de créditos reactiva al poder real del jugador (mutationRank, bajas/s y luz).
// - Cuando la pantalla se acerca al tope sano móvil, convierte créditos en enemigos caros
//   (Baluartes y Élites) en vez de saturar el pool con relleno barato.
// - Cada rama escala su vida por separado: el Enjambre siempre cae rápido y se disfruta barrer;
//   los Tanques y Élites son los que exigen respeto y maniobra.

import { BOSS_DEFEATED, ScarWormBoss } from './boss';
import { LIGHT_RING_MIN, VOID_EYE_INITIAL_COUNT } from './constants';
import { Creature } from './creature';
import {
  BRANCH_BRUISER,
  BRANCH_COUNT,
  BRANCH_ELITE,
  BRANCH_FLANK,
  BRANCH_SWARM,
  BRANCH_ZONING,
  buildBranchMask,
  buildTimeAllowedMask,
  computeEnemyTypeHpScale,
  ENCOUNTER_RECIPES,
  ENEMY_ARCHETYPE_COUNT,
  ENEMY_ARCHETYPES,
  ENEMY_UNLOCK_TIME_BY_ID,
} from './enemyRegistry';

export const DIR_CALM = 0;     // Acecho inicial
export const DIR_BUILD_1 = 1;  // Presión media
export const DIR_TIDE_1 = 2;   // Marea media
export const DIR_BREATHER = 3; // Cosecha / alivio breve
export const DIR_BUILD_2 = 4;  // Presión alta
export const DIR_TIDE_2 = 5;   // Marea alta
export const DIR_OMEN = 6;
export const DIR_BOSS = 7;

export const SPAWN_SCATTER = 0;
export const SPAWN_CLUSTER = 1;
export const SPAWN_PINCER = 2;

export const EVT_NONE = 0;
export const EVT_RING = 1;     // Círculo cerrado alrededor del aro de luz
export const EVT_WALL = 2;     // Muralla recta avanzando desde un lado
export const EVT_STAMPEDE = 3; // Estampida rápida cruzando la luz

const STATE_STALK = 0;    // Entrada orgánica, viva pero justa
const STATE_PRESSURE = 1; // Presión creciente con temas de 2 ramas
const STATE_SURGE = 2;    // Clímax de marea + receta de encuentro
const STATE_HARVEST = 3;  // Cosecha corta para recuperar luz y cobrar XP

// Temas de presión rotativos (pares de ramas complementarias)
const THEME_PRIMARY = new Uint8Array([BRANCH_SWARM, BRANCH_SWARM, BRANCH_FLANK, BRANCH_SWARM, BRANCH_ZONING]);
const THEME_SECONDARY = new Uint8Array([BRANCH_FLANK, BRANCH_ZONING, BRANCH_ZONING, BRANCH_BRUISER, BRANCH_BRUISER]);
const THEME_COUNT = THEME_PRIMARY.length;

// Hitos de oleada (2:30, 5:00, 7:30) — Luna Sangrienta (10:00) queda pendiente para la siguiente fase
const WAVE_TIMES = [150, 300, 450] as const;
const WAVE_KILL_TARGETS = [1200, 1800, 2600] as const;
const WAVE_RITUAL_LEAD_SEC = 20.0;
const WAVE_EYE_TARGETS = [120, 150, 180] as const;

export class PacingDirector {
  elapsed = 0;
  phase = DIR_CALM;
  cycle = 0;
  tier = 0;
  threat = 0;

  // Parámetros activos leídos cada frame por EnemyPool / VoidEyePool (cero GC)
  allowedMask = 1;
  readonly spawnWeights = new Uint8Array(ENEMY_ARCHETYPE_COUNT);
  readonly hpScalesByType = new Float32Array(ENEMY_ARCHETYPE_COUNT);
  private readonly branchBias = new Float32Array(BRANCH_COUNT);
  minEnemies = 10;
  maxEnemies = 26;
  spawnInterval = 1.05;
  burstSize = 1;
  spawnPattern = SPAWN_SCATTER;
  tideSpeedMul = 0.96;
  hpScale = 1.0;
  ambientEyeTarget = VOID_EYE_INITIAL_COUNT;

  // Receta / evento de patrón pendiente para que Engine lo ejecute en EnemyPool (cero GC)
  pendingEventKind = EVT_NONE;
  pendingEventCount = 0;
  pendingEventMask = 1;

  // Presión tipo "olla de presión" por permanecer demasiado tiempo en la misma zona
  campPressure = 0; // 0..1
  campErupting = false;
  eyeSwarmProgress = 0; // 0..1 controlado directamente por el Director
  eyeSwarmTarget = VOID_EYE_INITIAL_COUNT; // Presupuesto de ojos ajustado al rendimiento/enemigos activos
  private campAnchorX = 0;
  private campAnchorY = 0;
  private campInitialized = false;
  private campTime = 0;
  private campHoldTimer = 0;
  private campRingCooldown = 0;

  // Control de debuts por capítulo (un enemigo nuevo cada ~30-45s con su presentación)
  private lastUnlockedMask = 1;
  private debutEnemyId = -1;
  private debutTimer = 0;

  // Ritual de 20s con los ojos del vacío + oleadas marcadas (2:30 / 5:00 / 7:30)
  waveRitualActive = false;
  waveRitualIndex = -1;
  waveRitualProgress = 0;
  waveRitualJustCompleted = false;
  waveEventActive = false;
  waveEventIndex = -1;
  waveEventProgress = 0; // 1 -> 0 según bajas restantes de la oleada
  waveBossActive = false;
  waveBossJustSpawned = false;
  waveEventJustEnded = false;
  waveEventEndIndex = -1;
  waveCompletedCount = 0;
  waveKills = 0;
  waveKillTarget = 45;
  private nextWaveCursor = 0;

  // Economía y memoria reactiva (cero GC)
  private state = STATE_STALK;
  private stateTimer = 0;
  private creditPool = 0;
  private killMomentum = 0;
  private recentHurtTimer = 0;
  private bossCombatTimer = 0;
  private recipeCooldown = 18;
  private themeIdx = 0;
  private recipeCursor = 0;
  private rngState = 0x51c7b9d3;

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
    this.elapsed = 0;
    this.phase = DIR_CALM;
    this.cycle = 0;
    this.tier = 0;
    this.threat = 0;

    this.allowedMask = buildTimeAllowedMask(0);
    this.spawnWeights.fill(0);
    this.spawnWeights[0] = 100;
    this.hpScalesByType.fill(1);
    this.branchBias.fill(1);

    this.minEnemies = 2;
    this.maxEnemies = 4;
    this.spawnInterval = 2.6;
    this.burstSize = 1;
    this.spawnPattern = SPAWN_SCATTER;
    this.tideSpeedMul = 0.92;
    this.hpScale = 1.0;
    this.ambientEyeTarget = VOID_EYE_INITIAL_COUNT;

    this.pendingEventKind = EVT_NONE;
    this.pendingEventCount = 0;
    this.pendingEventMask = this.allowedMask;

    this.campPressure = 0;
    this.campErupting = false;
    this.eyeSwarmProgress = 0;
    this.eyeSwarmTarget = VOID_EYE_INITIAL_COUNT;
    this.campAnchorX = 0;
    this.campAnchorY = 0;
    this.campInitialized = false;
    this.campTime = 0;
    this.campHoldTimer = 0;
    this.campRingCooldown = 0;

    this.lastUnlockedMask = 1;
    this.debutEnemyId = -1;
    this.debutTimer = 0;

    this.state = STATE_STALK;
    this.stateTimer = 0;
    this.creditPool = 3;
    this.killMomentum = 0;
    this.recentHurtTimer = 0;
    this.bossCombatTimer = 0;
    this.recipeCooldown = 22;
    this.themeIdx = 0;
    this.recipeCursor = 0;

    this.waveRitualActive = false;
    this.waveRitualIndex = -1;
    this.waveRitualProgress = 0;
    this.waveRitualJustCompleted = false;
    this.waveEventActive = false;
    this.waveEventIndex = -1;
    this.waveEventProgress = 0;
    this.waveBossActive = false;
    this.waveBossJustSpawned = false;
    this.waveEventJustEnded = false;
    this.waveEventEndIndex = -1;
    this.waveCompletedCount = 0;
    this.waveKills = 0;
    this.waveKillTarget = 45;
    this.nextWaveCursor = 0;
  }

  consumeWaveTriggers(): void {
    this.waveRitualJustCompleted = false;
    this.waveBossJustSpawned = false;
    this.waveEventJustEnded = false;
    this.waveEventEndIndex = -1;
  }

  registerKill(weight = 1): void {
    this.killMomentum = Math.min(28, this.killMomentum + weight);
    if (this.waveEventActive && !this.waveBossActive && weight >= 1) {
      this.waveKills++;
      const target = Math.max(1, this.waveKillTarget);
      this.waveEventProgress = Math.max(0, 1 - this.waveKills / target);
      if (this.waveKills >= target) {
        // Cuota completada: entra el minijefe como cierre discreto de la oleada
        this.waveEventProgress = 0;
        this.waveBossActive = true;
        this.waveBossJustSpawned = true;
      }
    }
  }

  completeWaveBoss(): void {
    if (!this.waveBossActive) return;
    this.waveBossActive = false;
    this.waveBossJustSpawned = false;
    this.waveEventActive = false;
    this.waveEventJustEnded = true;
    this.waveEventEndIndex = this.waveEventIndex;
    this.waveCompletedCount++;
    this.waveEventIndex = -1;
    this.waveEventProgress = 0;
    this.state = STATE_HARVEST;
    this.stateTimer = 0;
  }

  registerPlayerHit(): void {
    this.recentHurtTimer = 2.6;
    this.killMomentum = Math.max(0, this.killMomentum - 1.8);
  }

  consumePendingEvent(): void {
    this.pendingEventKind = EVT_NONE;
    this.pendingEventCount = 0;
  }

  private queueEncounterRecipe(creature: Creature, threat: number): void {
    const countRecipes = ENCOUNTER_RECIPES.length;
    let chosenIdx = -1;

    // Elegir la siguiente receta compatible con la amenaza actual (sin repetir siempre la misma)
    for (let attempt = 0; attempt < countRecipes; attempt++) {
      const idx = (this.recipeCursor + attempt) % countRecipes;
      if (threat >= ENCOUNTER_RECIPES[idx].minThreat) {
        chosenIdx = idx;
        this.recipeCursor = (idx + 1) % countRecipes;
        break;
      }
    }
    if (chosenIdx === -1) return;

    const recipe = ENCOUNTER_RECIPES[chosenIdx];
    const desiredCount = Math.min(
      46,
      Math.round(recipe.baseCount + recipe.threatBonus * Math.min(1.2, threat))
    );
    const mask = buildBranchMask(recipe.primaryBranch, recipe.secondaryBranch, this.elapsed);

    // Gastar parte de los créditos acumulados al lanzar la receta
    this.creditPool = Math.max(0, this.creditPool - desiredCount * 1.4);
    this.pendingEventKind = recipe.eventKind;
    this.pendingEventCount = desiredCount;
    this.pendingEventMask = mask;
    this.cycle++;

    creature.shake = Math.max(creature.shake, recipe.eventKind === EVT_RING ? 0.46 : 0.34);
    creature.pulses.spawn(creature.x, creature.y, 11, creature.ringRadius * 0.95);
  }

  private updateWeights(
    elapsed: number,
    saturation: number,
    inCrisis: boolean,
    bossActive: boolean
  ): void {
    const bias = this.branchBias;
    if (this.state === STATE_STALK) {
      bias[BRANCH_SWARM] = 2.0;
      bias[BRANCH_FLANK] = 0.9;
      bias[BRANCH_ZONING] = 0.4;
      bias[BRANCH_BRUISER] = 0.2;
      bias[BRANCH_ELITE] = 0.0;
    } else if (this.state === STATE_HARVEST) {
      bias[BRANCH_SWARM] = 2.0;
      bias[BRANCH_FLANK] = 0.95;
      bias[BRANCH_ZONING] = 0.5;
      bias[BRANCH_BRUISER] = 0.35;
      bias[BRANCH_ELITE] = 0.1;
    } else {
      const pBranch = THEME_PRIMARY[this.themeIdx];
      const sBranch = THEME_SECONDARY[this.themeIdx];
      const isSurge = this.state === STATE_SURGE;
      bias[BRANCH_SWARM] = 0.95;
      bias[BRANCH_FLANK] = 0.78;
      bias[BRANCH_ZONING] = 0.72;
      bias[BRANCH_BRUISER] = isSurge ? 0.85 : 0.56;
      bias[BRANCH_ELITE] = isSurge ? 0.52 : 0.3;
      bias[pBranch] += isSurge ? 1.1 : 0.8;
      bias[sBranch] += isSurge ? 0.85 : 0.6;
    }

    if (inCrisis) {
      bias[BRANCH_SWARM] += 0.55;
      bias[BRANCH_BRUISER] *= 0.7;
      bias[BRANCH_ELITE] *= 0.25;
    } else if (bossActive) {
      bias[BRANCH_SWARM] += 0.35;
      bias[BRANCH_ELITE] *= 0.5;
    }

    if (saturation > 0.72) {
      const shift = Math.min(1, (saturation - 0.72) / 0.28);
      bias[BRANCH_SWARM] *= 1 - shift * 0.55;
      bias[BRANCH_BRUISER] *= 1 + shift * 1.15;
      bias[BRANCH_ELITE] *= 1 + shift * 1.4;
    }

    // Asignar pesos finales respetando exclusivamente el reloj de capítulos
    const budgetFactor = Math.max(0.35, Math.min(1.65, this.creditPool / 22));
    for (let i = 0; i < ENEMY_ARCHETYPE_COUNT; i++) {
      const def = ENEMY_ARCHETYPES[i];
      if (elapsed < def.unlockTime) {
        this.spawnWeights[def.id] = 0;
        continue;
      }
      const afford = def.cost <= 3 ? 1.0 : Math.min(1.25, (budgetFactor * 10) / def.cost);
      let raw = def.baseWeight * bias[def.branch] * afford;
      if (def.id === 3) {
        // El Gusano entra de forma gradual para dar margen de escalar antes de verlo seguido
        const introT = Math.min(1, Math.max(0, (elapsed - def.unlockTime) / 45));
        raw *= 0.55 + introT * 0.45;
      }
      // Foco suave en el debut: presenta el tipo nuevo sin inundar la pantalla
      if (this.debutTimer > 0 && def.id === this.debutEnemyId) {
        raw *= 1.45;
      }
      this.spawnWeights[def.id] = raw <= 0 ? 0 : Math.min(255, Math.max(1, Math.round(raw)));
    }
  }

  update(dt: number, creature: Creature, boss: ScarWormBoss, activeEnemies = 0): void {
    if (!this.waveEventActive) {
      this.elapsed += dt;
    }
    this.stateTimer += dt;
    this.killMomentum = Math.max(0, this.killMomentum - dt * 0.85);
    if (this.recentHurtTimer > 0) this.recentHurtTimer = Math.max(0, this.recentHurtTimer - dt);
    if (this.recipeCooldown > 0) this.recipeCooldown = Math.max(0, this.recipeCooldown - dt);

    const bossAlive = boss.state !== BOSS_DEFEATED;
    if (bossAlive && (boss.proximity > 0.35 || boss.hurtFlash > 0)) {
      this.bossCombatTimer = 3.5;
    } else if (this.bossCombatTimer > 0) {
      this.bossCombatTimer = Math.max(0, this.bossCombatTimer - dt);
    }

    const t = this.elapsed;
    const rank = creature.mutationRank;
    const bossActive = this.bossCombatTimer > 0;

    // 1. Nivel continuo de amenaza impulsado principalmente por el reloj de capítulos
    const timeThreat = Math.min(1.25, t / 620);
    const rankThreat = Math.min(0.28, rank * 0.018);
    const dpsThreat = Math.min(0.16, this.killMomentum * 0.008);
    const threat = Math.min(1.6, timeThreat + rankThreat * 0.45 + dpsThreat * 0.4);
    this.threat = threat;
    this.tier = t >= 500 ? 3 : t >= 285 ? 2 : t >= 90 ? 1 : 0;

    // 1a. Ritual progresivo de 20s con ojos y oleadas programadas (2:30, 5:00, 7:30)
    const bossQuiet = boss.deathSeqActive === 1 || boss.transcendPauseTimer > 0;
    if (!bossQuiet && !this.waveEventActive && this.nextWaveCursor < WAVE_TIMES.length) {
      const targetTime = WAVE_TIMES[this.nextWaveCursor];
      const ritualStart = targetTime - WAVE_RITUAL_LEAD_SEC;
      if (t >= ritualStart && t < targetTime) {
        this.waveRitualActive = true;
        this.waveRitualIndex = this.nextWaveCursor;
        this.waveRitualProgress = Math.max(0, Math.min(1, (t - ritualStart) / WAVE_RITUAL_LEAD_SEC));
      } else if (t >= targetTime) {
        const idx = this.nextWaveCursor;
        this.nextWaveCursor++;
        this.elapsed = targetTime;
        this.waveRitualActive = false;
        this.waveRitualIndex = idx;
        this.waveRitualProgress = 0;
        this.waveRitualJustCompleted = true;
        this.waveEventActive = true;
        this.waveEventIndex = idx;
        this.waveKillTarget = WAVE_KILL_TARGETS[idx];
        this.waveKills = 0;
        this.waveEventProgress = 1;
        this.state = STATE_SURGE;
        this.stateTimer = 0;
        this.campPressure = 0;
        this.campErupting = false;
      } else {
        this.waveRitualActive = false;
        this.waveRitualIndex = -1;
        this.waveRitualProgress = 0;
      }
    }

    // 1b. Desbloqueo estricto por capítulos + pequeño evento de debut al presentar cada enemigo
    if (this.debutTimer > 0) this.debutTimer = Math.max(0, this.debutTimer - dt);
    const timeMask = buildTimeAllowedMask(t);
    const newlyUnlocked = timeMask & ~this.lastUnlockedMask;
    if (newlyUnlocked !== 0) {
      for (let i = 0; i < ENEMY_ARCHETYPE_COUNT; i++) {
        const def = ENEMY_ARCHETYPES[i];
        if ((newlyUnlocked & (1 << def.id)) !== 0) {
          this.debutEnemyId = def.id;
          this.debutTimer = 4.0;
          if (this.pendingEventKind === EVT_NONE && !bossActive && !this.waveRitualActive && !this.waveEventActive) {
            this.pendingEventKind = def.branch === BRANCH_FLANK ? EVT_STAMPEDE : EVT_RING;
            this.pendingEventCount =
              def.id === 3 ? 2 :
              def.branch === BRANCH_ELITE ? 2 :
              def.branch === BRANCH_BRUISER ? 3 :
              4;
            this.pendingEventMask = 1 << def.id;
            creature.shake = Math.max(creature.shake, 0.32);
            creature.pulses.spawn(creature.x, creature.y, 10, creature.ringRadius * 0.9);
          }
          break;
        }
      }
      this.lastUnlockedMask = timeMask;
    }

    // 1c. Evento de ojos por quietud desactivado por el momento
    this.campTime = 0;
    this.campHoldTimer = 0;
    this.campPressure = 0;
    this.campErupting = false;
    this.campRingCooldown = 0;
    this.campAnchorX = creature.x;
    this.campAnchorY = creature.y;
    this.campInitialized = true;

    // 2. Señales de salud del jugador
    const maxR = Math.max(LIGHT_RING_MIN + 1, creature.getMaxRingRadius());
    const lightRatio = Math.max(0, Math.min(1, (creature.ringRadius - LIGHT_RING_MIN) / (maxR - LIGHT_RING_MIN)));
    const inCrisis = lightRatio < 0.18 && this.recentHurtTimer > 1.0 && !this.campErupting;
    const comfortable = lightRatio >= 0.4 && this.recentHurtTimer <= 0.4;

    // 3. Economía de créditos (se adapta a tu nivel, ritmo, luz y presión de quietud)
    const creditRate =
      (2.4 + threat * 17.5 + rank * 1.15 + this.killMomentum * 0.55) *
      (inCrisis ? 0.85 : comfortable ? 1.18 : 1.0) *
      (bossActive ? 0.88 : 1.0) *
      (1 + this.campPressure * 0.75);
    this.creditPool = Math.min(200, this.creditPool + creditRate * dt);

    // 4. Máquina de 4 fases fluida (solo avanza a presión tras el capítulo 1 de Marañas)
    if (this.state === STATE_STALK) {
      if (t >= 90) {
        this.state = STATE_PRESSURE;
        this.stateTimer = 0;
        this.themeIdx = (this.themeIdx + 1) % THEME_COUNT;
      }
    } else if (this.state === STATE_PRESSURE) {
      const readyForSurge =
        !this.waveRitualActive &&
        this.stateTimer >= 14 &&
        !inCrisis &&
        ((comfortable && this.killMomentum >= 2.5) || this.stateTimer >= 24);
      if (readyForSurge) {
        this.state = STATE_SURGE;
        this.stateTimer = 0;
        if (this.recipeCooldown <= 0 && !bossActive && this.pendingEventKind === EVT_NONE) {
          this.queueEncounterRecipe(creature, threat);
          this.recipeCooldown = Math.max(18, 28 - threat * 6);
        }
      }
    } else if (this.state === STATE_SURGE) {
      if (!this.waveEventActive) {
        const surgeDur = bossActive ? 15 : 20;
        if (inCrisis && this.recentHurtTimer > 1.8) {
          this.state = STATE_HARVEST;
          this.stateTimer = 0;
        } else if (this.stateTimer >= surgeDur) {
          this.state = STATE_HARVEST;
          this.stateTimer = 0;
        }
      }
    } else if (this.state === STATE_HARVEST) {
      const harvestDur = inCrisis ? 6.5 : 5.0;
      if (this.stateTimer >= harvestDur && (lightRatio >= 0.25 || this.stateTimer >= 8.0)) {
        this.state = STATE_PRESSURE;
        this.stateTimer = 0;
        this.themeIdx = (this.themeIdx + 1 + ((this.rand() * 2) | 0)) % THEME_COUNT;
      }
    }

    // Receta extra en mitad de una Marea larga si hay créditos y no está el Jefe
    if (
      this.state === STATE_SURGE &&
      !this.waveRitualActive &&
      !this.waveEventActive &&
      this.recipeCooldown <= 0 &&
      !inCrisis &&
      !bossActive &&
      this.creditPool >= 24 &&
      this.pendingEventKind === EVT_NONE
    ) {
      this.queueEncounterRecipe(creature, threat);
      this.recipeCooldown = Math.max(18, 28 - threat * 6);
    }

    // 5. Límites de población progresivos y más ligeros (transición suave sin salto brusco a los 30s)
    const minuteProgress = Math.min(2.6, Math.max(0, (t - 20) / 140));
    const baseMin = 5 + minuteProgress * 26;
    const baseMax = 11 + minuteProgress * 50;

    if (this.state === STATE_STALK) {
      // Capítulo 0 (0:00 - 1:30): solo Marañas, arranque ligero y progresivo sin salto brusco
      const stalkT = Math.min(1, t / 90);
      this.minEnemies = Math.round(2 + stalkT * 15);
      this.maxEnemies = Math.round(4 + stalkT * 30);
      this.spawnInterval = Math.max(1.26, 2.6 - stalkT * 1.34);
      this.burstSize = stalkT >= 0.65 ? 2 : 1;
      this.spawnPattern = SPAWN_SCATTER;
      this.tideSpeedMul = 0.92 + stalkT * 0.1;
      this.phase = DIR_CALM;
    } else if (this.state === STATE_HARVEST) {
      this.minEnemies = Math.max(6, Math.round(baseMin * 0.78));
      this.maxEnemies = Math.min(160, Math.max(14, Math.round(baseMax * 0.8)));
      this.spawnInterval = Math.max(0.42, 1.55 - minuteProgress * 0.48);
      this.burstSize = Math.min(6, Math.max(1, Math.round(1.1 + minuteProgress * 1.7)));
      this.spawnPattern = SPAWN_SCATTER;
      this.tideSpeedMul = 0.98 + minuteProgress * 0.09;
      this.phase = DIR_BREATHER;
    } else if (this.state === STATE_SURGE) {
      const surgeMul = bossActive ? 1.0 : 1.22;
      this.minEnemies = Math.min(170, Math.round(baseMin * surgeMul));
      this.maxEnemies = Math.min(250, Math.round((baseMax + 10) * surgeMul));
      this.spawnInterval = Math.max(0.22, 1.18 - minuteProgress * 0.42);
      this.burstSize = Math.min(9, Math.max(2, Math.round(1.6 + minuteProgress * 2.5)));
      this.spawnPattern = (this.recipeCursor & 1) === 0 ? SPAWN_PINCER : SPAWN_CLUSTER;
      this.tideSpeedMul = bossActive ? 1.18 : 1.2 + minuteProgress * 0.12;
      this.phase = this.tier >= 3 ? DIR_TIDE_2 : DIR_TIDE_1;
    } else {
      this.minEnemies = Math.min(140, Math.round(baseMin));
      this.maxEnemies = Math.min(210, Math.round(baseMax));
      this.spawnInterval = Math.max(0.3, 1.48 - minuteProgress * 0.48);
      this.burstSize = Math.min(7, Math.max(1, Math.round(1.2 + minuteProgress * 2.0)));
      this.spawnPattern = t >= 185 ? SPAWN_CLUSTER : SPAWN_SCATTER;
      this.tideSpeedMul = 1.0 + minuteProgress * 0.09;
      this.phase = this.tier >= 2 ? DIR_BUILD_2 : DIR_BUILD_1;
    }

    // 5b. Sobrecarga de la olla de presión: estampida marcada pero proporcionada al ritmo más ligero
    if (this.campPressure > 0.25) {
      const pNorm = (this.campPressure - 0.25) / 0.75;
      const boostMin = this.campErupting ? 18 + pNorm * 34 : pNorm * 8;
      const boostMax = this.campErupting ? 34 + pNorm * 58 : pNorm * 14;
      this.minEnemies = Math.min(240, Math.round(this.minEnemies + boostMin));
      this.maxEnemies = Math.min(320, Math.round(this.maxEnemies + boostMax));
      this.spawnInterval = Math.max(
        0.16,
        this.spawnInterval * (this.campErupting ? 0.5 : 1 - pNorm * 0.24)
      );
      this.burstSize = Math.min(
        12,
        this.burstSize + (this.campErupting ? Math.round(2 + pNorm * 4) : Math.round(pNorm * 1.5))
      );
      this.tideSpeedMul *= this.campErupting ? 1.18 : 1 + pNorm * 0.07;
      if (this.campErupting) {
        this.spawnPattern = SPAWN_PINCER;
      }
    }

    // 5c. Ajustes específicos durante la oleada activa o los últimos segundos del ritual de ojos
    if (this.waveRitualActive && this.waveRitualProgress > 0.78) {
      const calm = (this.waveRitualProgress - 0.78) / 0.22; // 0..1 en los últimos ~4.4s
      this.spawnInterval = Math.max(this.spawnInterval, 0.9 + calm * 1.4);
      this.burstSize = Math.max(1, Math.round(this.burstSize * (1 - calm * 0.65)));
      this.tideSpeedMul *= 1 - calm * 0.16;
    } else if (this.waveEventActive && this.waveBossActive) {
      // Cierre con minijefe: sigue saliendo horda pero en menor cantidad y ritmo más contenido
      const wi = Math.max(0, this.waveEventIndex);
      this.minEnemies = Math.min(85, Math.round(this.minEnemies * 0.72 + 12 + wi * 6));
      this.maxEnemies = Math.min(135, Math.round(this.maxEnemies * 0.75 + 24 + wi * 10));
      this.spawnInterval = Math.max(0.45, this.spawnInterval * 1.12);
      this.burstSize = Math.min(6, Math.max(2, Math.round(this.burstSize * 0.7)));
      this.spawnPattern = SPAWN_SCATTER;
      this.tideSpeedMul *= 1.02;
      this.phase = wi >= 2 ? DIR_TIDE_2 : DIR_TIDE_1;
    } else if (this.waveEventActive) {
      const wi = Math.max(0, this.waveEventIndex);
      const boost = 1.65 + wi * 0.2;
      this.minEnemies = Math.min(310, Math.round(this.minEnemies * boost + 48 + wi * 20));
      this.maxEnemies = Math.min(410, Math.round(this.maxEnemies * boost + 75 + wi * 28));
      this.spawnInterval = Math.max(0.09, this.spawnInterval * (0.42 - wi * 0.04));
      this.burstSize = Math.min(18, this.burstSize + 7 + wi * 2);
      this.spawnPattern = wi === 1 ? SPAWN_PINCER : SPAWN_CLUSTER;
      this.tideSpeedMul *= 1.22 + wi * 0.06;
      this.phase = wi >= 2 ? DIR_TIDE_2 : DIR_TIDE_1;
    }

    // 6. Actualizar máscaras por reloj, pesos (con foco en debut / oleada) y escala de vida sin techo rígido
    const saturation = this.maxEnemies > 0 ? Math.min(1, activeEnemies / this.maxEnemies) : 0;
    this.allowedMask = timeMask;
    this.updateWeights(t, saturation, inCrisis, bossActive);

    if (this.waveEventActive) {
      const wi = this.waveEventIndex;
      // Enfatizar el carácter de cada oleada respetando el nuevo calendario espaciado
      if (wi === 0) {
        // 2:30: solo Marañas + Sombra de Manada (limpio y legible)
        this.spawnWeights[0] = Math.min(255, Math.round(this.spawnWeights[0] * 1.35));
        if (t >= ENEMY_UNLOCK_TIME_BY_ID[7]) this.spawnWeights[7] = Math.max(this.spawnWeights[7], 76);
      } else if (wi === 1) {
        // 5:00: Embistidores + Manada + Incubadores
        if (t >= ENEMY_UNLOCK_TIME_BY_ID[7]) this.spawnWeights[7] = Math.max(this.spawnWeights[7], 58);
        if (t >= ENEMY_UNLOCK_TIME_BY_ID[8]) this.spawnWeights[8] = Math.max(this.spawnWeights[8], 38);
        if (t >= ENEMY_UNLOCK_TIME_BY_ID[10]) this.spawnWeights[10] = Math.max(this.spawnWeights[10], 30);
      } else if (wi >= 2) {
        // 7:30: Espiral (tanque) + Embistidores + Incubadores + Grieta/Red + Manada
        if (t >= ENEMY_UNLOCK_TIME_BY_ID[7]) this.spawnWeights[7] = Math.max(this.spawnWeights[7], 48);
        if (t >= ENEMY_UNLOCK_TIME_BY_ID[8]) this.spawnWeights[8] = Math.max(this.spawnWeights[8], 36);
        if (t >= ENEMY_UNLOCK_TIME_BY_ID[10]) this.spawnWeights[10] = Math.max(this.spawnWeights[10], 32);
        if (t >= ENEMY_UNLOCK_TIME_BY_ID[5]) this.spawnWeights[5] = Math.max(this.spawnWeights[5], 28);
        if (t >= ENEMY_UNLOCK_TIME_BY_ID[2]) this.spawnWeights[2] = Math.max(this.spawnWeights[2], 34);
      }
    }

    let maxHpSeen = 1.0;
    for (let i = 0; i < ENEMY_ARCHETYPE_COUNT; i++) {
      const s = computeEnemyTypeHpScale(i, threat, t);
      this.hpScalesByType[i] = s;
      if (s > maxHpSeen) maxHpSeen = s;
    }
    this.hpScale = maxHpSeen;

    this.ambientEyeTarget = Math.min(
      14,
      VOID_EYE_INITIAL_COUNT + this.tier + (this.state === STATE_SURGE ? 3 : 0) + (bossActive ? 1 : 0)
    );

    // El Director controla directamente el enjambre de ojos respetando el presupuesto de rendimiento
    if (this.waveRitualActive && !bossQuiet) {
      const ri = Math.max(0, Math.min(WAVE_EYE_TARGETS.length - 1, this.waveRitualIndex));
      const rp = this.waveRitualProgress;
      const peakEyes = WAVE_EYE_TARGETS[ri];
      this.eyeSwarmProgress = Math.max(0.1, rp);
      this.eyeSwarmTarget = Math.round(
        this.ambientEyeTarget + (peakEyes - this.ambientEyeTarget) * Math.pow(rp, 0.92)
      );
    } else if (this.campPressure > 0.08 && !bossQuiet) {
      const eyeSwarm = Math.min(1, (this.campPressure - 0.08) / 0.85);
      const enemyLoad = Math.min(1, activeEnemies / 320);
      const extraCap = Math.round(62 - enemyLoad * 24); // Tope dinámico: menos ojos si hay horda masiva
      this.eyeSwarmProgress = eyeSwarm;
      this.eyeSwarmTarget = Math.min(
        72,
        Math.round(this.ambientEyeTarget + eyeSwarm * extraCap)
      );
    } else {
      this.eyeSwarmProgress = 0;
      this.eyeSwarmTarget = this.ambientEyeTarget;
    }
  }
}
