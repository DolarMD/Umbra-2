// Definición de las 18 mutaciones de Zona 1: 12 activas + 6 pasivas (todas con tope nivel 5).

export type MutationId =
  | 'abyssal_tongues'
  | 'spindle_legs'
  | 'frenzy_spasm'
  | 'chain_bolt'
  | 'neural_strike'
  | 'shadow_pulse'
  | 'saw_orbit'
  | 'rib_eruption'
  | 'abyss_maw'
  | 'ink_vortex'
  | 'sentinel_eye'
  | 'twin_echo'
  | 'seeker_larvae'
  | 'blood_pact'
  | 'bone_reach'
  | 'void_tempo'
  | 'storm_edge'
  | 'bagua_wheel';

export type MutationCategory = 'active' | 'passive';
export type DoctrineId = 'sangre' | 'hueso' | 'vacio' | 'tormenta';

export interface DoctrineMeta {
  id: DoctrineId;
  label: string;
  sigilUrl: string;
  accentHex: string;
}

export const DOCTRINE_META: Record<DoctrineId, DoctrineMeta> = {
  sangre: {
    id: 'sangre',
    label: 'Sangre',
    sigilUrl: '/assets/ui/sigil_sangre.png',
    accentHex: '#9E2126',
  },
  hueso: {
    id: 'hueso',
    label: 'Hueso',
    sigilUrl: '/assets/ui/sigil_hueso.png',
    accentHex: '#EDE7DC',
  },
  vacio: {
    id: 'vacio',
    label: 'Vacío',
    sigilUrl: '/assets/ui/sigil_vacio.png',
    accentHex: '#C7C1B6',
  },
  tormenta: {
    id: 'tormenta',
    label: 'Tormenta',
    sigilUrl: '/assets/ui/sigil_tormenta.png',
    accentHex: '#DDD7CB',
  },
};

export const MAX_ACTIVE_SLOTS = 6;
export const MAX_PASSIVE_SLOTS = 6;

export interface MutationDef {
  id: MutationId;
  name: string;
  desc: string;
  maxLevel: number;
  category: MutationCategory;
  doctrine: DoctrineId;
}

export type MutationLevels = Record<MutationId, number>;

export const MUTATION_DEFS: readonly MutationDef[] = [
  {
    id: 'abyssal_tongues',
    name: 'Lenguas abisales',
    desc: 'Hasta 14 lenguas, más alcance, daño y menor enfriamiento.',
    maxLevel: 5,
    category: 'active',
    doctrine: 'hueso',
  },
  {
    id: 'spindle_legs',
    name: 'Patas de aguja',
    desc: 'Más velocidad y patas largas que perforan al caminar.',
    maxLevel: 5,
    category: 'passive',
    doctrine: 'hueso',
  },
  {
    id: 'frenzy_spasm',
    name: 'Espasmo sombrío',
    desc: 'Al recibir golpe estallas en hasta 30 gotas radiales.',
    maxLevel: 5,
    category: 'passive',
    doctrine: 'sangre',
  },
  {
    id: 'chain_bolt',
    name: 'Rayo negro',
    desc: 'Al impactar salta en cadena hasta a 10 enemigos.',
    maxLevel: 5,
    category: 'active',
    doctrine: 'tormenta',
  },
  {
    id: 'neural_strike',
    name: 'Descarga neural',
    desc: 'Caen hasta 5 arcos del vacío en cadencia sobre grupos densos.',
    maxLevel: 5,
    category: 'active',
    doctrine: 'tormenta',
  },
  {
    id: 'shadow_pulse',
    name: 'Pulso de sombra',
    desc: 'Libera un anillo rítmico que empuja y barre hordas.',
    maxLevel: 5,
    category: 'active',
    doctrine: 'vacio',
  },
  {
    id: 'saw_orbit',
    name: 'Órbita cortante',
    desc: 'Hasta 9 masas viscosas negras que arrastran hordas.',
    maxLevel: 5,
    category: 'active',
    doctrine: 'hueso',
  },
  {
    id: 'rib_eruption',
    name: 'Erupción de costillas',
    desc: 'Hasta 6 filas de púas óseas atraviesan las olas.',
    maxLevel: 5,
    category: 'active',
    doctrine: 'hueso',
  },
  {
    id: 'abyss_maw',
    name: 'Fauces abisales',
    desc: 'Fauces de sombra desgarrada se cierran al frente.',
    maxLevel: 5,
    category: 'active',
    doctrine: 'hueso',
  },
  {
    id: 'ink_vortex',
    name: 'Agujero de tinta',
    desc: 'Abre vórtices que arrastran hordas y las aplastan.',
    maxLevel: 5,
    category: 'active',
    doctrine: 'vacio',
  },
  {
    id: 'sentinel_eye',
    name: 'Ojo centinela',
    desc: 'Hasta 5 ojos flotantes fijan y perforan amenazas.',
    maxLevel: 5,
    category: 'active',
    doctrine: 'vacio',
  },
  {
    id: 'twin_echo',
    name: 'Eco gemelo',
    desc: 'Hasta 3 sombras te siguen repitiendo tus disparos.',
    maxLevel: 5,
    category: 'active',
    doctrine: 'vacio',
  },
  {
    id: 'seeker_larvae',
    name: 'Parásitos buscadores',
    desc: 'Tus bajas sueltan larvas negras que estallan en cadena.',
    maxLevel: 5,
    category: 'active',
    doctrine: 'sangre',
  },
  {
    id: 'blood_pact',
    name: 'Pacto carmesí',
    desc: '+18% daño global por nivel y +1 luz por racha de bajas.',
    maxLevel: 5,
    category: 'passive',
    doctrine: 'sangre',
  },
  {
    id: 'bone_reach',
    name: 'Alcance óseo',
    desc: '+12% área y alcance global; perforación básica en Nv. 3 y 5.',
    maxLevel: 5,
    category: 'passive',
    doctrine: 'hueso',
  },
  {
    id: 'void_tempo',
    name: 'Eco de sombra',
    desc: '-8% enfriamiento en todas tus habilidades y disparo básico.',
    maxLevel: 5,
    category: 'passive',
    doctrine: 'vacio',
  },
  {
    id: 'storm_edge',
    name: 'Filo voltaico',
    desc: '+10% probabilidad de crítico y +20% daño crítico por nivel.',
    maxLevel: 5,
    category: 'passive',
    doctrine: 'tormenta',
  },
  {
    id: 'bagua_wheel',
    name: 'Rueda del Bagua',
    desc: 'Sello ritual giratorio que se expande, acelera y pulsa para repeler.',
    maxLevel: 5,
    category: 'active',
    doctrine: 'vacio',
  },
];

export const MUTATION_BY_ID: Record<MutationId, MutationDef> = {
  abyssal_tongues: MUTATION_DEFS[0],
  spindle_legs: MUTATION_DEFS[1],
  frenzy_spasm: MUTATION_DEFS[2],
  chain_bolt: MUTATION_DEFS[3],
  neural_strike: MUTATION_DEFS[4],
  shadow_pulse: MUTATION_DEFS[5],
  saw_orbit: MUTATION_DEFS[6],
  rib_eruption: MUTATION_DEFS[7],
  abyss_maw: MUTATION_DEFS[8],
  ink_vortex: MUTATION_DEFS[9],
  sentinel_eye: MUTATION_DEFS[10],
  twin_echo: MUTATION_DEFS[11],
  seeker_larvae: MUTATION_DEFS[12],
  blood_pact: MUTATION_DEFS[13],
  bone_reach: MUTATION_DEFS[14],
  void_tempo: MUTATION_DEFS[15],
  storm_edge: MUTATION_DEFS[16],
  bagua_wheel: MUTATION_DEFS[17],
};

export function createEmptyMutationLevels(): MutationLevels {
  return {
    abyssal_tongues: 0,
    spindle_legs: 0,
    frenzy_spasm: 0,
    chain_bolt: 0,
    neural_strike: 0,
    shadow_pulse: 0,
    saw_orbit: 0,
    rib_eruption: 0,
    abyss_maw: 0,
    ink_vortex: 0,
    sentinel_eye: 0,
    twin_echo: 0,
    seeker_larvae: 0,
    blood_pact: 0,
    bone_reach: 0,
    void_tempo: 0,
    storm_edge: 0,
    bagua_wheel: 0,
  };
}

function pickWeightedDef(candidates: readonly MutationDef[], weights: readonly number[]): number {
  let total = 0;
  for (let i = 0; i < candidates.length; i++) {
    total += weights[i];
  }
  if (total <= 0) return Math.floor(Math.random() * candidates.length);
  let roll = Math.random() * total;
  for (let i = 0; i < candidates.length; i++) {
    roll -= weights[i];
    if (roll <= 0) return i;
  }
  return candidates.length - 1;
}

export function pickMutationChoices(
  levels: MutationLevels,
  count = 3,
  lastSkipped: readonly MutationId[] = []
): MutationId[] {
  let activeUsed = 0;
  let passiveUsed = 0;
  let totalLevels = 0;
  for (let i = 0; i < MUTATION_DEFS.length; i++) {
    const def = MUTATION_DEFS[i];
    const lv = levels[def.id];
    if (lv > 0) {
      totalLevels += lv;
      if (def.category === 'active') activeUsed++;
      else passiveUsed++;
    }
  }

  const eligible = MUTATION_DEFS.filter((def) => {
    const lv = levels[def.id];
    if (lv >= def.maxLevel) return false;
    if (lv > 0) return true;
    return def.category === 'active'
      ? activeUsed < MAX_ACTIVE_SLOTS
      : passiveUsed < MAX_PASSIVE_SLOTS;
  });

  // Respaldo si las casillas ocupadas ya están todas al máximo
  const pool =
    eligible.length > 0
      ? eligible.slice()
      : MUTATION_DEFS.filter((def) => levels[def.id] > 0);
  const remaining = pool.length > 0 ? pool : MUTATION_DEFS.slice();

  const targetCount = Math.min(count, remaining.length);
  const chosen: MutationId[] = [];
  let chosenPassives = 0;
  let chosenActives = 0;

  while (chosen.length < targetCount && remaining.length > 0) {
    const slotsLeft = targetCount - chosen.length;
    const mustPickActive = totalLevels <= 2 && chosenActives === 0 && slotsLeft === 1;
    const hasActiveLeft = remaining.some((d) => d.category === 'active');

    let candidates = remaining;
    if (mustPickActive && hasActiveLeft) {
      candidates = remaining.filter((d) => d.category === 'active');
    } else if (chosenPassives >= 1 && hasActiveLeft) {
      // Limita a máximo 1 pasiva por elección cuando aún hay activas disponibles
      const onlyActives = remaining.filter((d) => d.category === 'active');
      if (onlyActives.length > 0) candidates = onlyActives;
    }

    const weights: number[] = new Array(candidates.length);
    for (let i = 0; i < candidates.length; i++) {
      const def = candidates[i];
      const lv = levels[def.id];
      let w = 10;

      // Priorizar mejoras de cartas ya equipadas para armar picos de poder reales
      if (lv >= 1 && lv <= 3) w *= 2.2;
      else if (lv === 4) w *= 1.55;

      // Empujón equilibrado a las 6 pasivas para construir sinergias de Doctrina desde pronto
      if (def.category === 'passive' && passiveUsed < 3) {
        w *= 1.5;
      }

      // Evita repetir inmediatamente cartas ignoradas en la subida anterior
      if (lastSkipped.includes(def.id)) {
        w *= 0.45;
      }

      weights[i] = w;
    }

    const pickIdx = pickWeightedDef(candidates, weights);
    const picked = candidates[pickIdx];
    chosen.push(picked.id);
    if (picked.category === 'active') chosenActives++;
    else chosenPassives++;

    const remIdx = remaining.indexOf(picked);
    if (remIdx >= 0) remaining.splice(remIdx, 1);
  }

  return chosen;
}
