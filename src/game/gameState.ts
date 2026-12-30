// Tipos ligeros de estado de juego y instantánea de interfaz (sin asignaciones por frame).

import type { MutationId, MutationLevels } from './mutations';

export type GamePhase = 'PLAYING' | 'MUTATION' | 'GAME_OVER';

export interface HudSnapshot {
  phase: GamePhase;
  userPaused: boolean;
  eaten: number;
  totalEaten: number;
  nextThreshold: number;
  mutationRank: number;
  grabRangeBonus: number;
  choices: MutationId[];
  mutationLevels: MutationLevels;
  activeSlots: MutationId[];
  passiveSlots: MutationId[];
  blotSeed: number;
  bossVisible: boolean;
  bossHp: number;
  bossMaxHp: number;
  bossHurt: boolean;
  elapsedSec: number;
  runShards: number;
  runShardKills: number;
  runShardTime: number;
  runShardBoss: number;
  totalShards: number;
  waveActive: boolean;
  waveProgress: number;
}
