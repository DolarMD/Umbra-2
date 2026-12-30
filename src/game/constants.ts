// Constantes globales: paleta monocromática, dimensiones del buffer y límites de piscinas.

export const GRID_SIZE = 256;
export const GRID_HALF = GRID_SIZE * 0.5;
export const GRID_PIXELS = GRID_SIZE * GRID_SIZE;

// Colores empaquetados en ABGR (little-endian para Uint32Array sobre ImageData).
// Oscuridad profunda #060607
export const COL_VOID = 0xff070606;
// Masa viva / tinta pura #040405
export const COL_INK = 0xff050404;
// Suelo piedra oscura neutra #6D6963 (contrasta con tinta #040405 y revienta con el coloso blanco)
export const COL_BONE = 0xff63696d;
// Grano / grieta sutil de suelo #58544F
export const COL_BONE_GRAIN = 0xff4f5458;
// Huella de tinta tenue #4A4642
export const COL_BONE_RESIDUE = 0xff42464a;
// Tinta seca plana para manchas #413D3A
export const COL_STAIN_DRY = 0xff3a3d41;
// Núcleo plano más denso para charcos de devorado #2E2B29
export const COL_STAIN_DARK = 0xff292b2e;
// Píxel de borde 1-bit en el corte de luz #C8C2B6
export const COL_RIM_STIPPLE = 0xffb6c2c8;
// Blanco hueso puro cegador del coloso #FAF7F4 (sin borde ni sombra)
export const COL_WORM_WHITE = 0xfff4f7fa;
// Rojo tinta apagado para acentos dramáticos (#861A1E / #480F12)
export const COL_INK_RED = 0xff1e1a86;
export const COL_INK_RED_DARK = 0xff120f48;

// Aro de luz de corte duro (en píxeles lógicos)
export const LIGHT_RING_RADIUS = 112;
export const LIGHT_RING_START = 98;
export const LIGHT_RING_MIN = 22;
export const LIGHT_RING_MAX = 118;
export const LIGHT_RING_SHRINK_RATE = 3.0;
export const LIGHT_RING_FOOD_GAIN = 13;
export const LIGHT_RING_DEVOUR_GAIN = 8;
export const LIGHT_RING_ENEMY_HIT = 26;
export const LIGHT_RING_BOSS_LASER_HIT = 20;
export const LIGHT_RING_BOSS_BODY_HIT = 26;
export const LIGHT_RING_BOSS_HEAD_HIT = 34;
export const LIGHT_KILL_STREAK_BASE = 8;
export const LIGHT_KILL_STREAK_PER_MIN = 3;
export const LIGHT_KILL_STREAK_MAX_REQ = 32;
export const LIGHT_KILL_STREAK_GAIN = 5;
export const RING_LUT_SIZE = 128;

// Física del personaje
export const CREATURE_MAX_SPEED = 72;
export const CREATURE_ACCEL = 420;
export const CREATURE_DRAG = 7.5;
export const CAMERA_FOLLOW_SPEED = 5.4;
export const CAMERA_LOOK_AHEAD = 20;
export const CAMERA_ZOOM_START = 0.58;
export const ZOOM_OUT_PER_TIER = 0.1252;
export const MAX_ZOOM_TIER = 6;
export const RING_BONUS_PER_ZOOM_TIER = 26;
export const RING_MAX_SCREEN_PCT_START = 0.62;
export const RING_MAX_SCREEN_PCT_END = 0.8;
export const CAMERA_ZOOM_MIN = 0.26;
export const CAMERA_ZOOM_MAX = 0.72;
export const CAMERA_DAMAGE_ZOOM_IN = 0.14;
export const CAMERA_ZOOM_SPEED = 3.8;

// Anatomía procedural
export const LEG_COUNT = 8;
export const LOBE_COUNT = 6;
export const BASE_SATELLITE_COUNT = 4;
export const SATELLITE_COUNT = 16;
export const BASE_TENDRIL_COUNT = 3;
export const TENDRIL_COUNT = 3;
export const TENDRIL_NODES = 6;

// Ataque básico (gotas vivas que se arrancan y escupen desde el frente)
export const SAT_FIRE_RANGE = 82;
export const SAT_FIRE_COOLDOWN = 0.80;
export const SAT_WINDUP_TIME = 0.22;
export const SAT_REGROW_TIME = 1.25;
export const SAT_PROJ_SPEED = 132;
export const SAT_PROJ_BOUNCES = 0;

// Enemigos: piscina escalable hasta 450 con cuadrícula espacial fija (escala base 100)
export const ENEMY_MAX_HP = 300;
export const ENEMY_EDIBLE_RATIO = 0.4;
export const SPATIAL_GRID_DIM = 20;
export const SPATIAL_CELL_SIZE = 24;

// Mecánica de comer (presas instantáneas + lengua depredadora con cooldown)
export const EAT_POOL_SIZE = 16;
export const BASE_GRAB_RANGE = 26;
export const ENEMY_GRAB_EXTRA_RANGE = 34;
export const ENEMY_TONGUE_COOLDOWN = 1.45;
export const MUTATION_RANGE_BONUS = 13;
export const BASE_GRAB_SPEED = 110;
export const FIRST_MUTATION_COST = 15;
export const MUTATION_COST_STEP = 14;

// Curva progresiva por capítulos estilo Magic Survival / Vampire Survivors:
// Primer nivel accesible (~15-20s), luego escala firme para frenar el snowball automático.
export function getNextMutationCost(rank: number): number {
  if (rank <= 0) return FIRST_MUTATION_COST;
  if (rank === 1) return 28;
  if (rank === 2) return 46;
  if (rank === 3) return 68;
  if (rank === 4) return 96;
  const extra = rank - 4;
  return Math.round(96 + extra * 36 + Math.pow(extra, 1.45) * 14);
}

// Tamaños fijos de piscinas de objetos (cero asignaciones en runtime)
export const FOOTPRINT_POOL_SIZE = 48;
export const PARTICLE_POOL_SIZE = 64;
export const PREY_POOL_SIZE = 18;
export const ENEMY_POOL_SIZE = 450;
export const DEATH_POOL_SIZE = 160;
export const PROJECTILE_POOL_SIZE = 420;
export const PULSE_POOL_SIZE = 8;
export const STAIN_POOL_SIZE = 160;
export const VOID_EYE_POOL_SIZE = 240;
export const VOID_EYE_INITIAL_COUNT = 3;
export const BOSS_SEGMENTS = 92;
export const BOSS_TRACK_RADIUS = 1280;
export const BOSS_SEG_SPACING = 80;
export const BOSS_MAX_HP = 140000;
export const BOSS_ENRAGED_RANK = 8;

// Control táctil móvil
export const TOUCH_DEAD_ZONE = 6;
export const TOUCH_MAX_RADIUS = 50;

// Umbral de tiempo máximo entre frames (evita saltos tras pausas)
export const MAX_DT = 0.05;
