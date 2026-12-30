// Cartera local persistente de esquirlas y tabla de recompensas de Umbra.

const WALLET_STORAGE_KEY = 'umbra_wallet_v1';

export const BOSS_SHARD_REWARD = 45;
export const CARRIER_SHARD_REWARD = 12;
export const CARRIER_LIGHT_GAIN = 18;
export const TIME_MILESTONE_INTERVAL_SEC = 60;

export function loadTotalShards(): number {
  try {
    const raw = window.localStorage.getItem(WALLET_STORAGE_KEY);
    if (!raw) return 0;
    const parsed = Number(raw);
    if (!Number.isFinite(parsed) || parsed < 0) return 0;
    return Math.floor(parsed);
  } catch {
    return 0;
  }
}

export function saveTotalShards(total: number): number {
  const safe = Math.max(0, Math.floor(Number.isFinite(total) ? total : 0));
  try {
    window.localStorage.setItem(WALLET_STORAGE_KEY, String(safe));
  } catch {
    // Sin almacenamiento disponible
  }
  return safe;
}

export function addShardsToWallet(delta: number): number {
  if (!Number.isFinite(delta) || delta <= 0) return loadTotalShards();
  const next = loadTotalShards() + Math.floor(delta);
  return saveTotalShards(next);
}

// Recompensa en fracción de esquirla según el XP / rango del enemigo derrotado.
// Enemigos débiles acumulan progreso; medianos, tanques y élites otorgan esquirlas directas.
export function getShardCreditByXp(xp: number): number {
  if (xp >= 6) return 8;    // Núcleo Rojo (élite)
  if (xp >= 4) return 3;    // Espiral (baluarte)
  if (xp >= 2) return 1;    // Gusano / Erizo / Grieta / Tachón
  return 0.25;              // Maraña / presa (4 = 1 esquirla)
}

// Bono creciente por cada minuto sobrevivido (alineado con los capítulos del Director).
export function getTimeMilestoneBonus(minuteReached: number): number {
  if (minuteReached <= 0) return 0;
  return 5 + Math.floor((minuteReached - 1) / 3) * 3;
}
