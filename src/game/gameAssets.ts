// Precarga integral de recursos de partida antes de iniciar el primer frame.
// Garantiza que suelo, borde sumi-e, sprites del Coloso y la pista inicial estén listos
// antes de liberar el control al jugador.

import { waitForBaguaSpritesPreload } from './baguaSprites';
import { waitForBossSpritesPreload } from './bossSprites';
import { waitForFloorPreload } from './floorAtlas';
import { gameMusic } from './music';
import { waitForRimBrushPreload } from './rimBrush';

export type GameLoadCallback = (ratio: number, label: string) => void;

function withTimeout(promise: Promise<void>, ms: number): Promise<void> {
  return Promise.race([
    promise,
    new Promise<void>((resolve) => {
      window.setTimeout(resolve, ms);
    }),
  ]);
}

export async function preloadGameAssets(onProgress?: GameLoadCallback): Promise<void> {
  const tasks: Array<{ label: string; promise: Promise<void> }> = [
    { label: 'Textura del suelo', promise: withTimeout(waitForFloorPreload(), 6000) },
    { label: 'Borde del aro', promise: withTimeout(waitForRimBrushPreload(), 6000) },
    { label: 'Silueta del coloso', promise: withTimeout(waitForBossSpritesPreload(), 7000) },
    { label: 'Sello del Bagua', promise: withTimeout(waitForBaguaSpritesPreload(), 6000) },
    { label: 'Atmósfera sonora', promise: gameMusic.preloadInitialTrack(2400) },
  ];

  let done = 0;
  onProgress?.(0.08, 'Preparando la partida');

  await Promise.all(
    tasks.map((task) =>
      task.promise
        .catch(() => {
          // Cualquier recurso fallido usa su respaldo procedural integrado
        })
        .finally(() => {
          done++;
          const ratio = 0.08 + (done / tasks.length) * 0.68; // 0.08 .. 0.76
          onProgress?.(ratio, task.label);
        })
    )
  );
}
