// Procesa y precarga la pincelada seca del aro de luz como tira horizontal seamless (1024x128):
// - Recorta el aire vacío superior y el exceso de base sólida, conservando crestas y salpicaduras.
// - Aplica un fundido cruzado en los extremos para cerrar el círculo sin costura.
// - La convierte en tinta negra de vacío (#060607) con mayor resolución y presencia de cerdas.

const RIM_BRUSH_URL = '/assets/aistudio/103833156_1798478193604697_99844011.png';
const RIM_OUT_W = 2048;
const RIM_OUT_H = 256;
const RIM_WRAP_PX = 192;

let cachedRimCanvas: HTMLCanvasElement | null = null;
let rimLoadStarted = false;
const rimWaiters: Array<(canvas: HTMLCanvasElement) => void> = [];

function buildSeamlessRimCanvas(img: HTMLImageElement): HTMLCanvasElement | null {
  const iw = img.naturalWidth;
  const ih = img.naturalHeight;
  if (!iw || !ih) return null;

  // 1. Escanear filas para aislar solo la banda pintada y detectar el inicio de la base sólida
  const scanCanvas = document.createElement('canvas');
  scanCanvas.width = iw;
  scanCanvas.height = ih;
  const sCtx = scanCanvas.getContext('2d', { willReadFrequently: true });
  if (!sCtx) return null;
  sCtx.drawImage(img, 0, 0);

  const srcData = sCtx.getImageData(0, 0, iw, ih).data;
  let topY = -1;
  let bottomY = -1;
  let denseStartY = -1;
  const denseThreshold = Math.floor(iw * 0.52);

  for (let y = 0; y < ih; y++) {
    let visCount = 0;
    let solidCount = 0;
    const rowOff = y * iw * 4;
    for (let x = 0; x < iw; x++) {
      const a = srcData[rowOff + x * 4 + 3];
      if (a >= 18) visCount++;
      if (a >= 185) solidCount++;
    }
    if (visCount >= 3) {
      if (topY === -1) topY = y;
      bottomY = y;
    }
    if (denseStartY === -1 && solidCount >= denseThreshold) {
      denseStartY = y;
    }
  }

  if (topY === -1 || bottomY <= topY) return null;

  // Conservar todas las crestas/salpicaduras y solo un borde firme fino (~18%) de la base sólida
  const cropTop = Math.max(0, topY - 4);
  const cropBottom =
    denseStartY !== -1
      ? Math.min(bottomY, denseStartY + Math.max(12, Math.round((bottomY - denseStartY) * 0.18)))
      : bottomY;
  const cropH = Math.max(24, cropBottom - cropTop);

  // 2. Reescalar a alta resolución (1024 + RIM_WRAP_PX) x 128 para que las diagonales no se rompan
  const extW = RIM_OUT_W + RIM_WRAP_PX;
  const tmpCanvas = document.createElement('canvas');
  tmpCanvas.width = extW;
  tmpCanvas.height = RIM_OUT_H;
  const tCtx = tmpCanvas.getContext('2d', { willReadFrequently: true });
  if (!tCtx) return null;
  tCtx.imageSmoothingEnabled = true;
  tCtx.imageSmoothingQuality = 'high';
  tCtx.drawImage(img, 0, cropTop, iw, cropH, 0, 0, extW, RIM_OUT_H);

  const tmpImg = tCtx.getImageData(0, 0, extW, RIM_OUT_H);
  const td = tmpImg.data;

  // 3. Crear canvas final 1024x128 en tinta negra (#060607) con extremos seamless
  const outCanvas = document.createElement('canvas');
  outCanvas.width = RIM_OUT_W;
  outCanvas.height = RIM_OUT_H;
  const oCtx = outCanvas.getContext('2d');
  if (!oCtx) return null;

  const outImg = oCtx.createImageData(RIM_OUT_W, RIM_OUT_H);
  const od = outImg.data;

  for (let y = 0; y < RIM_OUT_H; y++) {
    for (let x = 0; x < RIM_OUT_W; x++) {
      let a: number;

      if (x < RIM_WRAP_PX) {
        const w = x / RIM_WRAP_PX;
        const aL = td[(y * extW + x) * 4 + 3];
        const aR = td[(y * extW + (RIM_OUT_W + x)) * 4 + 3];
        a = aR * (1 - w) + aL * w;
      } else {
        a = td[(y * extW + x) * 4 + 3];
      }

      const oi = (y * RIM_OUT_W + x) * 4;
      if (a <= 10) {
        od[oi] = 6;
        od[oi + 1] = 6;
        od[oi + 2] = 7;
        od[oi + 3] = 0;
      } else {
        // Reforzar ligeramente el alfa de las cerdas secas para evitar punteado al cuantizar
        const boosted = Math.pow(Math.min(1, a / 255), 0.72) * 255;
        od[oi] = 6;
        od[oi + 1] = 6;
        od[oi + 2] = 7;
        od[oi + 3] = Math.min(255, Math.max(0, boosted | 0));
      }
    }
  }

  oCtx.putImageData(outImg, 0, 0);
  return outCanvas;
}

let rimLoadFinished = false;
const rimDoneWaiters: Array<() => void> = [];

function settleRimDone(): void {
  rimLoadFinished = true;
  const list = rimDoneWaiters.splice(0, rimDoneWaiters.length);
  for (let i = 0; i < list.length; i++) list[i]();
}

export function startRimBrushPreload(onReady?: (canvas: HTMLCanvasElement) => void): void {
  if (cachedRimCanvas) {
    onReady?.(cachedRimCanvas);
    return;
  }
  if (onReady) rimWaiters.push(onReady);
  if (rimLoadStarted || typeof Image === 'undefined' || typeof document === 'undefined') return;
  rimLoadStarted = true;

  const img = new Image();
  img.decoding = 'async';
  img.onerror = () => settleRimDone();
  img.onload = () => {
    try {
      const processed = buildSeamlessRimCanvas(img);
      if (!processed) return;
      cachedRimCanvas = processed;
      const list = rimWaiters.splice(0, rimWaiters.length);
      for (let i = 0; i < list.length; i++) {
        list[i](processed);
      }
    } catch {
      // Mantiene el borde punteado de respaldo si el canvas no permite procesar píxeles
    } finally {
      settleRimDone();
    }
  };
  img.src = RIM_BRUSH_URL;
}

export function waitForRimBrushPreload(): Promise<void> {
  if (cachedRimCanvas || rimLoadFinished || typeof window === 'undefined') {
    return Promise.resolve();
  }
  startRimBrushPreload();
  return new Promise((resolve) => {
    rimDoneWaiters.push(resolve);
  });
}

export function getCachedRimCanvas(): HTMLCanvasElement | null {
  return cachedRimCanvas;
}

if (typeof window !== 'undefined') {
  startRimBrushPreload();
}
