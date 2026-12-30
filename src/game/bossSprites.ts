// Precarga y procesa los 3 sprites sumi-e del coloso blanco (cuerpo, cabeza con ojo hueco y cola):
// - Cuerpo (2048x512): cinta seamless horizontal con fundido cruzado en extremos.
// - Cabeza (<=768px): recorte ajustado + perforación automática del hueco del ojo para el iris móvil.
// - Cola (<=768px): recorte ajustado alineado al borde derecho (+X) para acoplarse al final del cuerpo.

const BOSS_BODY_URL = '/assets/aistudio/766110469_1798479414060649_92196c6b.png';
const BOSS_HEAD_URL = '/assets/aistudio/823525734_1798479472098405_ed7bacf7.png';
const BOSS_TAIL_URL = '/assets/aistudio/424133673_1798479314433332_9c0d2fbb.png';

export interface CustomBossAssets {
  bodyCanvas: HTMLCanvasElement;
  bodyVHalf: number;
  headCanvas: HTMLCanvasElement;
  headW: number;
  headH: number;
  eyeNormX: number; // Coordenada normalizada [0..1] del centro del ojo dentro de headCanvas
  eyeNormY: number;
  eyeHalfW: number; // Radio en px dentro de headCanvas para acotar el movimiento del iris
  eyeHalfH: number;
  tailCanvas: HTMLCanvasElement;
  tailW: number;
  tailH: number;
}

let cachedAssets: CustomBossAssets | null = null;
let loadStarted = false;
const waiters: Array<(assets: CustomBossAssets) => void> = [];

function findAlphaBounds(
  data: Uint8ClampedArray,
  w: number,
  h: number
): { minX: number; maxX: number; minY: number; maxY: number } | null {
  let minX = w;
  let maxX = -1;
  let minY = h;
  let maxY = -1;
  for (let y = 0; y < h; y++) {
    const rowOff = y * w * 4;
    for (let x = 0; x < w; x++) {
      if (data[rowOff + x * 4 + 3] >= 20) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }
  if (maxX < minX || maxY < minY) return null;
  return { minX, maxX, minY, maxY };
}

function buildBodyCanvas(img: HTMLImageElement): { canvas: HTMLCanvasElement; bodyVHalf: number } | null {
  const iw = img.naturalWidth;
  const ih = img.naturalHeight;
  if (!iw || !ih) return null;

  const scan = document.createElement('canvas');
  scan.width = iw;
  scan.height = ih;
  const sCtx = scan.getContext('2d', { willReadFrequently: true });
  if (!sCtx) return null;
  sCtx.drawImage(img, 0, 0);
  const srcData = sCtx.getImageData(0, 0, iw, ih).data;
  const bounds = findAlphaBounds(srcData, iw, ih);
  if (!bounds) return null;

  const cropTop = Math.max(0, bounds.minY - 4);
  const cropBottom = Math.min(ih - 1, bounds.maxY + 4);
  const cropH = Math.max(32, cropBottom - cropTop + 1);

  // Medir la fracción vertical del núcleo sólido del cuerpo (para casar con el grosor de la malla)
  let solidTop = -1;
  let solidBottom = -1;
  const threshold = Math.floor(iw * 0.72);
  for (let y = cropTop; y <= cropBottom; y++) {
    let solid = 0;
    const rowOff = y * iw * 4;
    for (let x = 0; x < iw; x++) {
      if (srcData[rowOff + x * 4 + 3] >= 200) solid++;
    }
    if (solid >= threshold) {
      if (solidTop === -1) solidTop = y;
      solidBottom = y;
    }
  }
  const bodyVHalf =
    solidTop !== -1 && solidBottom > solidTop
      ? Math.max(0.34, Math.min(0.68, (solidBottom - solidTop) / cropH))
      : 0.48;

  const outW = 2048;
  const outH = 512;
  const wrapPx = 56;
  const extW = outW + wrapPx;

  const tmp = document.createElement('canvas');
  tmp.width = extW;
  tmp.height = outH;
  const tCtx = tmp.getContext('2d', { willReadFrequently: true });
  if (!tCtx) return null;
  tCtx.imageSmoothingEnabled = true;
  tCtx.imageSmoothingQuality = 'high';
  tCtx.drawImage(img, 0, cropTop, iw, cropH, 0, 0, extW, outH);
  const td = tCtx.getImageData(0, 0, extW, outH).data;

  const out = document.createElement('canvas');
  out.width = outW;
  out.height = outH;
  const oCtx = out.getContext('2d');
  if (!oCtx) return null;
  const outImg = oCtx.createImageData(outW, outH);
  const od = outImg.data;

  for (let y = 0; y < outH; y++) {
    for (let x = 0; x < outW; x++) {
      const oi = (y * outW + x) * 4;
      if (x < wrapPx) {
        const w = x / wrapPx;
        const iL = (y * extW + x) * 4;
        const iR = (y * extW + (outW + x)) * 4;
        const aL = td[iL + 3];
        const aR = td[iR + 3];
        const outA = aR * (1 - w) + aL * w;
        if (outA > 0.5) {
          od[oi] = ((td[iR] * aR * (1 - w) + td[iL] * aL * w) / outA) | 0;
          od[oi + 1] = ((td[iR + 1] * aR * (1 - w) + td[iL + 1] * aL * w) / outA) | 0;
          od[oi + 2] = ((td[iR + 2] * aR * (1 - w) + td[iL + 2] * aL * w) / outA) | 0;
          od[oi + 3] = Math.min(255, outA | 0);
        }
      } else {
        const i = (y * extW + x) * 4;
        od[oi] = td[i];
        od[oi + 1] = td[i + 1];
        od[oi + 2] = td[i + 2];
        od[oi + 3] = td[i + 3];
      }
    }
  }
  oCtx.putImageData(outImg, 0, 0);
  return { canvas: out, bodyVHalf };
}

function buildHeadCanvas(img: HTMLImageElement): {
  canvas: HTMLCanvasElement;
  w: number;
  h: number;
  eyeNormX: number;
  eyeNormY: number;
  eyeHalfW: number;
  eyeHalfH: number;
} | null {
  const iw = img.naturalWidth;
  const ih = img.naturalHeight;
  if (!iw || !ih) return null;

  const scan = document.createElement('canvas');
  scan.width = iw;
  scan.height = ih;
  const sCtx = scan.getContext('2d', { willReadFrequently: true });
  if (!sCtx) return null;
  sCtx.drawImage(img, 0, 0);
  const srcData = sCtx.getImageData(0, 0, iw, ih).data;
  const bounds = findAlphaBounds(srcData, iw, ih);
  if (!bounds) return null;

  const cropX = Math.max(0, bounds.minX - 4);
  const cropY = Math.max(0, bounds.minY - 4);
  const cropW = Math.min(iw - cropX, bounds.maxX - bounds.minX + 9);
  const cropH = Math.min(ih - cropY, bounds.maxY - bounds.minY + 9);

  const maxDim = 768;
  const scale = Math.min(maxDim / cropW, maxDim / cropH, 1);
  const outW = Math.max(64, Math.round(cropW * scale));
  const outH = Math.max(64, Math.round(cropH * scale));

  const out = document.createElement('canvas');
  out.width = outW;
  out.height = outH;
  const oCtx = out.getContext('2d', { willReadFrequently: true });
  if (!oCtx) return null;
  oCtx.imageSmoothingEnabled = true;
  oCtx.imageSmoothingQuality = 'high';
  oCtx.drawImage(img, cropX, cropY, cropW, cropH, 0, 0, outW, outH);

  // Buscar el interior negro sólido de la cuenca del ojo (~60-78% X, ~35-65% Y) y perforarlo con BFS
  const imgData = oCtx.getImageData(0, 0, outW, outH);
  const d = imgData.data;

  const isDarkEyePx = (idx: number) =>
    d[idx + 3] >= 180 && d[idx] <= 42 && d[idx + 1] <= 42 && d[idx + 2] <= 42;

  const targetX = Math.round(outW * 0.68);
  const targetY = Math.round(outH * 0.5);
  let seedIdx = -1;
  let bestDist = Infinity;

  const sx0 = Math.max(0, Math.round(outW * 0.54));
  const sx1 = Math.min(outW - 1, Math.round(outW * 0.8));
  const sy0 = Math.max(0, Math.round(outH * 0.34));
  const sy1 = Math.min(outH - 1, Math.round(outH * 0.66));

  for (let y = sy0; y <= sy1; y++) {
    for (let x = sx0; x <= sx1; x++) {
      const i = (y * outW + x) * 4;
      if (isDarkEyePx(i)) {
        const dx = x - targetX;
        const dy = y - targetY;
        const dist = dx * dx + dy * dy;
        if (dist < bestDist) {
          bestDist = dist;
          seedIdx = y * outW + x;
        }
      }
    }
  }

  let eyeNormX = 0.68;
  let eyeNormY = 0.5;
  let eyeHalfW = Math.round(outW * 0.045);
  let eyeHalfH = Math.round(outH * 0.11);

  if (seedIdx !== -1) {
    const visited = new Uint8Array(outW * outH);
    const queue = new Int32Array(outW * outH);
    let qHead = 0;
    let qTail = 0;
    queue[qTail++] = seedIdx;
    visited[seedIdx] = 1;

    let sumX = 0;
    let sumY = 0;
    let count = 0;
    let minEX = outW;
    let maxEX = 0;
    let minEY = outH;
    let maxEY = 0;

    while (qHead < qTail) {
      const cur = queue[qHead++];
      const cx = cur % outW;
      const cy = (cur / outW) | 0;
      const pi = cur * 4;
      d[pi + 3] = 0; // Perforar a transparente real
      sumX += cx;
      sumY += cy;
      count++;
      if (cx < minEX) minEX = cx;
      if (cx > maxEX) maxEX = cx;
      if (cy < minEY) minEY = cy;
      if (cy > maxEY) maxEY = cy;

      if (cx > 0) {
        const nb = cur - 1;
        if (!visited[nb] && isDarkEyePx(nb * 4)) {
          visited[nb] = 1;
          queue[qTail++] = nb;
        }
      }
      if (cx + 1 < outW) {
        const nb = cur + 1;
        if (!visited[nb] && isDarkEyePx(nb * 4)) {
          visited[nb] = 1;
          queue[qTail++] = nb;
        }
      }
      if (cy > 0) {
        const nb = cur - outW;
        if (!visited[nb] && isDarkEyePx(nb * 4)) {
          visited[nb] = 1;
          queue[qTail++] = nb;
        }
      }
      if (cy + 1 < outH) {
        const nb = cur + outW;
        if (!visited[nb] && isDarkEyePx(nb * 4)) {
          visited[nb] = 1;
          queue[qTail++] = nb;
        }
      }
    }

    if (count > 24) {
      eyeNormX = sumX / count / outW;
      eyeNormY = sumY / count / outH;
      eyeHalfW = Math.max(4, Math.round((maxEX - minEX) * 0.5));
      eyeHalfH = Math.max(8, Math.round((maxEY - minEY) * 0.5));
    }
    oCtx.putImageData(imgData, 0, 0);
  }

  return { canvas: out, w: outW, h: outH, eyeNormX, eyeNormY, eyeHalfW, eyeHalfH };
}

function buildTailCanvas(img: HTMLImageElement): { canvas: HTMLCanvasElement; w: number; h: number } | null {
  const iw = img.naturalWidth;
  const ih = img.naturalHeight;
  if (!iw || !ih) return null;

  const scan = document.createElement('canvas');
  scan.width = iw;
  scan.height = ih;
  const sCtx = scan.getContext('2d', { willReadFrequently: true });
  if (!sCtx) return null;
  sCtx.drawImage(img, 0, 0);
  const srcData = sCtx.getImageData(0, 0, iw, ih).data;
  const bounds = findAlphaBounds(srcData, iw, ih);
  if (!bounds) return null;

  // Pegar la base gruesa exactamente al borde derecho (+X)
  const cropX = Math.max(0, bounds.minX - 4);
  const cropY = Math.max(0, bounds.minY - 4);
  const cropW = Math.max(32, bounds.maxX - cropX + 1);
  const cropH = Math.min(ih - cropY, bounds.maxY - bounds.minY + 9);

  const maxDim = 768;
  const scale = Math.min(maxDim / cropW, maxDim / cropH, 1);
  const outW = Math.max(64, Math.round(cropW * scale));
  const outH = Math.max(48, Math.round(cropH * scale));

  const out = document.createElement('canvas');
  out.width = outW;
  out.height = outH;
  const oCtx = out.getContext('2d');
  if (!oCtx) return null;
  oCtx.imageSmoothingEnabled = true;
  oCtx.imageSmoothingQuality = 'high';
  oCtx.drawImage(img, cropX, cropY, cropW, cropH, 0, 0, outW, outH);

  return { canvas: out, w: outW, h: outH };
}

function loadImage(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.decoding = 'async';
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = url;
  });
}

let bossLoadFinished = false;
const bossDoneWaiters: Array<() => void> = [];

function settleBossDone(): void {
  bossLoadFinished = true;
  const list = bossDoneWaiters.splice(0, bossDoneWaiters.length);
  for (let i = 0; i < list.length; i++) list[i]();
}

export function startBossSpritesPreload(onReady?: (assets: CustomBossAssets) => void): void {
  if (cachedAssets) {
    onReady?.(cachedAssets);
    return;
  }
  if (onReady) waiters.push(onReady);
  if (loadStarted || typeof Image === 'undefined' || typeof document === 'undefined') return;
  loadStarted = true;

  Promise.all([loadImage(BOSS_BODY_URL), loadImage(BOSS_HEAD_URL), loadImage(BOSS_TAIL_URL)])
    .then(([bodyImg, headImg, tailImg]) => {
      const body = buildBodyCanvas(bodyImg);
      const head = buildHeadCanvas(headImg);
      const tail = buildTailCanvas(tailImg);
      if (!body || !head || !tail) return;
      const assets: CustomBossAssets = {
        bodyCanvas: body.canvas,
        bodyVHalf: body.bodyVHalf,
        headCanvas: head.canvas,
        headW: head.w,
        headH: head.h,
        eyeNormX: head.eyeNormX,
        eyeNormY: head.eyeNormY,
        eyeHalfW: head.eyeHalfW,
        eyeHalfH: head.eyeHalfH,
        tailCanvas: tail.canvas,
        tailW: tail.w,
        tailH: tail.h,
      };
      cachedAssets = assets;
      const list = waiters.splice(0, waiters.length);
      for (let i = 0; i < list.length; i++) {
        list[i](assets);
      }
    })
    .catch(() => {
      // Mantiene el atlas procedural de respaldo si algún sprite falla
    })
    .finally(() => {
      settleBossDone();
    });
}

export function waitForBossSpritesPreload(): Promise<void> {
  if (cachedAssets || bossLoadFinished || typeof window === 'undefined') {
    return Promise.resolve();
  }
  startBossSpritesPreload();
  return new Promise((resolve) => {
    bossDoneWaiters.push(resolve);
  });
}

export function getCachedBossAssets(): CustomBossAssets | null {
  return cachedAssets;
}

if (typeof window !== 'undefined') {
  startBossSpritesPreload();
}
