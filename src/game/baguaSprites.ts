// Precarga las 5 texturas limpias de la Rueda del Bagua (niveles 1 a 5, 384x384 RGBA sin halo blanco).
// Permite dibujar el sello ritual rotando con 1 solo Sprite GPU y transiciones cruzadas fluidas.

export const BAGUA_SPRITE_URLS: readonly string[] = [
  '/assets/ui/bagua_lv1.png',
  '/assets/ui/bagua_lv2.png',
  '/assets/ui/bagua_lv3.png',
  '/assets/ui/bagua_lv4.png',
  '/assets/ui/bagua_lv5.png',
];

const cachedImages: Array<HTMLImageElement | null> = [null, null, null, null, null];
let loadStarted = false;
let loadFinished = false;
const doneWaiters: Array<() => void> = [];
const readyWaiters: Array<(imgs: ReadonlyArray<HTMLImageElement | null>) => void> = [];

function settleDone(): void {
  loadFinished = true;
  const waiters = doneWaiters.splice(0, doneWaiters.length);
  for (let i = 0; i < waiters.length; i++) waiters[i]();
  const rWaiters = readyWaiters.splice(0, readyWaiters.length);
  for (let i = 0; i < rWaiters.length; i++) rWaiters[i](cachedImages);
}

export function startBaguaSpritesPreload(
  onReady?: (imgs: ReadonlyArray<HTMLImageElement | null>) => void
): void {
  if (loadFinished) {
    onReady?.(cachedImages);
    return;
  }
  if (onReady) readyWaiters.push(onReady);
  if (loadStarted || typeof Image === 'undefined') return;
  loadStarted = true;

  let remaining = BAGUA_SPRITE_URLS.length;
  for (let i = 0; i < BAGUA_SPRITE_URLS.length; i++) {
    const idx = i;
    const img = new Image();
    img.decoding = 'async';
    img.onload = () => {
      cachedImages[idx] = img;
      remaining--;
      if (remaining <= 0) settleDone();
    };
    img.onerror = () => {
      cachedImages[idx] = null;
      remaining--;
      if (remaining <= 0) settleDone();
    };
    img.src = BAGUA_SPRITE_URLS[idx];
  }
}

export function waitForBaguaSpritesPreload(): Promise<void> {
  if (loadFinished || typeof window === 'undefined') {
    return Promise.resolve();
  }
  startBaguaSpritesPreload();
  return new Promise((resolve) => {
    doneWaiters.push(resolve);
  });
}

export function getCachedBaguaImages(): ReadonlyArray<HTMLImageElement | null> {
  return cachedImages;
}

if (typeof window !== 'undefined') {
  startBaguaSpritesPreload();
}
