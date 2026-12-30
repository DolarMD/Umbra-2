// Registro modular de ramas enemigas, fichas de costo/amenaza y recetas de encuentro.
// Permite añadir nuevos enemigos o ramas completas (p. ej. tiradores, drenadores de luz)
// editando solo estas tablas estáticas, sin reescribir la lógica del Director (cero GC).

export const BRANCH_SWARM = 0;   // Enjambre barato: cae rápido, da ritmo y dopamina
export const BRANCH_FLANK = 1;   // Caza / Flanco: rápidos, rodean o lanzan estampidas
export const BRANCH_ZONING = 2;  // Cerco / Control: cierran salidas y forman murallas
export const BRANCH_BRUISER = 3; // Baluarte / Tanque: absorben daño y empujan el frente
export const BRANCH_ELITE = 4;   // Élite / Hito: peligro prioritario y gran recompensa
export const BRANCH_COUNT = 5;

export interface EnemyArchetypeDef {
  readonly id: number;
  readonly branch: number;
  readonly cost: number;       // Costo en créditos de amenaza
  readonly minThreat: number;  // Amenaza mínima (referencia de recetas/pesos)
  readonly unlockTime: number; // Segundo de partida en el que se presenta este enemigo
  readonly hpMaxScale: number; // Escala de vida base por minuto/capítulo
  readonly baseWeight: number; // Peso relativo dentro de su rama
}

export interface EncounterRecipeDef {
  readonly primaryBranch: number;
  readonly secondaryBranch: number;
  readonly eventKind: number;   // 1 = anillo, 2 = muralla, 3 = estampida
  readonly minThreat: number;
  readonly baseCount: number;
  readonly threatBonus: number; // Enemigos extra a threat = 1.0
}

// IDs alineados con ENEMY_SCRIB_* en entities.ts.
// Desbloqueo escalonado por capítulos largos (~90-120s por tipo) para que cada enemigo tenga su fase propia.
export const ENEMY_ARCHETYPES: readonly EnemyArchetypeDef[] = [
  { id: 0,  branch: BRANCH_SWARM,   cost: 1.0,  minThreat: 0.00, unlockTime: 0,   hpMaxScale: 2.15, baseWeight: 100 }, // Maraña (0:00)
  { id: 7,  branch: BRANCH_SWARM,   cost: 1.1,  minThreat: 0.05, unlockTime: 75,  hpMaxScale: 2.05, baseWeight: 76 },  // Sombra de Manada (1:15)
  { id: 9,  branch: BRANCH_ELITE,   cost: 0.0,  minThreat: 0.00, unlockTime: 90,  hpMaxScale: 2.40, baseWeight: 0 },   // Portador (spawn especial desde 1:30)
  { id: 10, branch: BRANCH_BRUISER, cost: 5.5,  minThreat: 0.14, unlockTime: 180, hpMaxScale: 4.40, baseWeight: 48 },  // Incubador / Maraña Madre (3:00)
  { id: 3,  branch: BRANCH_FLANK,   cost: 3.5,  minThreat: 0.18, unlockTime: 240, hpMaxScale: 3.15, baseWeight: 28 },  // Gusano (4:00)
  { id: 8,  branch: BRANCH_FLANK,   cost: 3.8,  minThreat: 0.24, unlockTime: 300, hpMaxScale: 3.60, baseWeight: 54 },  // Embistidor (5:00 — Oleada II)
  { id: 1,  branch: BRANCH_FLANK,   cost: 2.2,  minThreat: 0.30, unlockTime: 360, hpMaxScale: 3.55, baseWeight: 56 },  // Erizo (6:00)
  { id: 5,  branch: BRANCH_ZONING,  cost: 3.0,  minThreat: 0.38, unlockTime: 420, hpMaxScale: 4.10, baseWeight: 60 },  // Grieta / Red (7:00)
  { id: 2,  branch: BRANCH_BRUISER, cost: 6.5,  minThreat: 0.44, unlockTime: 450, hpMaxScale: 5.80, baseWeight: 82 },  // Espiral (7:30 — Oleada III)
  { id: 4,  branch: BRANCH_ZONING,  cost: 4.0,  minThreat: 0.48, unlockTime: 465, hpMaxScale: 4.60, baseWeight: 56 },  // Tachón (7:45)
  { id: 6,  branch: BRANCH_ELITE,   cost: 16.0, minThreat: 0.56, unlockTime: 525, hpMaxScale: 6.60, baseWeight: 96 },  // Núcleo Rojo (8:45)
];

export const ENEMY_ARCHETYPE_COUNT = ENEMY_ARCHETYPES.length;

// Recetas declarativas por RAMA (nunca por ID fijo de enemigo):
export const ENCOUNTER_RECIPES: readonly EncounterRecipeDef[] = [
  { primaryBranch: BRANCH_SWARM,  secondaryBranch: BRANCH_FLANK,   eventKind: 1, minThreat: 0.12, baseCount: 12, threatBonus: 18 }, // Pinza / Anillo inicial
  { primaryBranch: BRANCH_FLANK,  secondaryBranch: BRANCH_SWARM,   eventKind: 3, minThreat: 0.24, baseCount: 12, threatBonus: 18 }, // Estampida rápida
  { primaryBranch: BRANCH_SWARM,  secondaryBranch: BRANCH_ZONING,  eventKind: 1, minThreat: 0.36, baseCount: 16, threatBonus: 22 }, // Marea cerrada
  { primaryBranch: BRANCH_ZONING, secondaryBranch: BRANCH_BRUISER, eventKind: 2, minThreat: 0.48, baseCount: 14, threatBonus: 20 }, // La Jaula / Muralla
  { primaryBranch: BRANCH_ELITE,  secondaryBranch: BRANCH_SWARM,   eventKind: 1, minThreat: 0.62, baseCount: 12, threatBonus: 16 }, // Escolta de Élite
];

// Tablas planas precomputadas para acceso O(1) sin GC en el tick
export const ENEMY_BRANCH_BY_ID = new Uint8Array(ENEMY_ARCHETYPE_COUNT);
export const ENEMY_COST_BY_ID = new Float32Array(ENEMY_ARCHETYPE_COUNT);
export const ENEMY_MIN_THREAT_BY_ID = new Float32Array(ENEMY_ARCHETYPE_COUNT);
export const ENEMY_UNLOCK_TIME_BY_ID = new Float32Array(ENEMY_ARCHETYPE_COUNT);
export const ENEMY_HP_MAX_SCALE_BY_ID = new Float32Array(ENEMY_ARCHETYPE_COUNT);
export const ENEMY_BASE_WEIGHT_BY_ID = new Uint8Array(ENEMY_ARCHETYPE_COUNT);

for (let i = 0; i < ENEMY_ARCHETYPE_COUNT; i++) {
  const def = ENEMY_ARCHETYPES[i];
  ENEMY_BRANCH_BY_ID[def.id] = def.branch;
  ENEMY_COST_BY_ID[def.id] = def.cost;
  ENEMY_MIN_THREAT_BY_ID[def.id] = def.minThreat;
  ENEMY_UNLOCK_TIME_BY_ID[def.id] = def.unlockTime;
  ENEMY_HP_MAX_SCALE_BY_ID[def.id] = def.hpMaxScale;
  ENEMY_BASE_WEIGHT_BY_ID[def.id] = def.baseWeight;
}

// Máscara de bits de enemigos desbloqueados por RELOJ DE PARTIDA (capítulos claros)
export function buildTimeAllowedMask(elapsedSeconds: number): number {
  let mask = 0;
  for (let i = 0; i < ENEMY_ARCHETYPE_COUNT; i++) {
    const def = ENEMY_ARCHETYPES[i];
    if (def.baseWeight <= 0) continue;
    if (elapsedSeconds >= def.unlockTime) {
      mask |= 1 << def.id;
    }
  }
  return mask !== 0 ? mask : 1;
}

// Máscara de bits de enemigos desbloqueados según amenaza (respaldo)
export function buildThreatAllowedMask(threat: number): number {
  let mask = 0;
  for (let i = 0; i < ENEMY_ARCHETYPE_COUNT; i++) {
    const def = ENEMY_ARCHETYPES[i];
    if (def.baseWeight <= 0) continue;
    if (threat >= def.minThreat) {
      mask |= 1 << def.id;
    }
  }
  return mask !== 0 ? mask : 1;
}

// Máscara de bits de una o dos ramas respetando los enemigos ya presentados por reloj
export function buildBranchMask(branchA: number, branchB: number, elapsedSeconds: number): number {
  let mask = 0;
  for (let i = 0; i < ENEMY_ARCHETYPE_COUNT; i++) {
    const def = ENEMY_ARCHETYPES[i];
    if (def.baseWeight <= 0) continue;
    if (elapsedSeconds < def.unlockTime) continue;
    if (def.branch === branchA || def.branch === branchB) {
      mask |= 1 << def.id;
    }
  }
  return mask !== 0 ? mask : buildTimeAllowedMask(elapsedSeconds);
}

// Escala de vida progresiva por arquetipo y reloj (escala base 100):
// En 0:00–1:30 las Marañas caen de 1 golpe; desde 2:30 el enjambre exige fuego sostenido
// y el aporte global de reloj garantiza que flancos, baluartes y élites entren siempre más duros.
export function computeEnemyTypeHpScale(type: number, threat: number, elapsedSeconds = 0): number {
  const maxScale = ENEMY_HP_MAX_SCALE_BY_ID[type] || 2.2;
  const unlockT = ENEMY_UNLOCK_TIME_BY_ID[type] || 0;
  const ageMin = Math.max(0, (elapsedSeconds - unlockT) / 60);
  const elapsedMin = Math.max(0, elapsedSeconds / 60);
  const branch = ENEMY_BRANCH_BY_ID[type] || 0;

  const linAge =
    branch === BRANCH_SWARM ? 0.56 :
    branch === BRANCH_FLANK ? 0.68 :
    branch === BRANCH_ZONING ? 0.74 :
    branch === BRANCH_BRUISER ? 0.85 :
    0.95;

  const quadAge =
    branch === BRANCH_SWARM ? 0.055 :
    branch === BRANCH_FLANK ? 0.075 :
    branch === BRANCH_ZONING ? 0.085 :
    branch === BRANCH_BRUISER ? 0.095 :
    0.11;

  const globalClock =
    elapsedMin * (
      branch === BRANCH_SWARM ? 0.08 :
      branch === BRANCH_FLANK ? 0.22 :
      branch === BRANCH_ZONING ? 0.28 :
      branch === BRANCH_BRUISER ? 0.34 :
      0.42
    );

  const threatFactor =
    branch === BRANCH_SWARM ? 0.35 :
    branch === BRANCH_FLANK ? 0.40 :
    branch === BRANCH_ZONING ? 0.38 :
    branch === BRANCH_BRUISER ? 0.36 :
    0.34;

  const timeScale = 1.0 + ageMin * linAge + ageMin * ageMin * quadAge + globalClock;
  const threatBonus = Math.max(0, threat) * (maxScale - 1.0) * threatFactor;
  return timeScale + threatBonus;
}
