// Capa visual GPU/canvas ultra ligera de partículas en curva hacia la barra de XP y el contador de esquirlas.
// Sin colisiones, sin física pesada, pool fijo de typed arrays y fusión automática cuando se llena (cero GC).

import { forwardRef, useEffect, useImperativeHandle, useRef } from 'react';

export type FlightKind = 'xp' | 'shard';

export interface HudFlightHandle {
  spawn: (kind: FlightKind, sx: number, sy: number, crimson?: boolean) => void;
  clear: () => void;
}

interface HudFlightLayerProps {
  xpTargetRef: React.RefObject<HTMLElement | null>;
  shardTargetRef: React.RefObject<HTMLElement | null>;
}

const MAX_FLIGHTS = 48;

function pulseElement(el: HTMLElement | null, isBar = false): void {
  if (!el || typeof el.animate !== 'function') return;
  try {
    el.animate(
      isBar
        ? [
            { filter: 'brightness(1)' },
            { filter: 'brightness(1.75)' },
            { filter: 'brightness(1)' },
          ]
        : [
            { transform: 'scale(1)', filter: 'brightness(1)' },
            { transform: 'scale(1.18)', filter: 'brightness(1.45)' },
            { transform: 'scale(1)', filter: 'brightness(1)' },
          ],
      { duration: isBar ? 160 : 190, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' }
    );
  } catch {
    // Fallback silencioso si la animación no está disponible
  }
}

export const HudFlightLayer = forwardRef<HudFlightHandle, HudFlightLayerProps>(
  function HudFlightLayer({ xpTargetRef, shardTargetRef }, ref) {
    const canvasRef = useRef<HTMLCanvasElement | null>(null);
    const rafRef = useRef(0);
    const activeCountRef = useRef(0);
    const lastTsRef = useRef(0);
    const lastXpPulseRef = useRef(0);
    const lastShardPulseRef = useRef(0);

    // Pool fijo plano (cero asignaciones por frame)
    const poolRef = useRef({
      active: new Uint8Array(MAX_FLIGHTS),
      kind: new Uint8Array(MAX_FLIGHTS), // 0 = xp, 1 = shard
      crimson: new Uint8Array(MAX_FLIGHTS),
      t: new Float32Array(MAX_FLIGHTS),
      dur: new Float32Array(MAX_FLIGHTS),
      startX: new Float32Array(MAX_FLIGHTS),
      startY: new Float32Array(MAX_FLIGHTS),
      ctrlX: new Float32Array(MAX_FLIGHTS),
      ctrlY: new Float32Array(MAX_FLIGHTS),
      targetX: new Float32Array(MAX_FLIGHTS),
      targetY: new Float32Array(MAX_FLIGHTS),
      size: new Float32Array(MAX_FLIGHTS),
      seed: 1,
    });

    const stopLoop = () => {
      if (rafRef.current !== 0) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = 0;
      }
    };

    const drawFrame = (now: number) => {
      const canvas = canvasRef.current;
      if (!canvas) {
        rafRef.current = 0;
        return;
      }
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        rafRef.current = 0;
        return;
      }

      const dt = Math.min(0.05, Math.max(0.001, (now - lastTsRef.current) * 0.001));
      lastTsRef.current = now;

      const dpr = Math.min(2, window.devicePixelRatio || 1);
      const w = canvas.clientWidth || window.innerWidth;
      const h = canvas.clientHeight || window.innerHeight;
      const targetW = Math.max(1, Math.round(w * dpr));
      const targetH = Math.max(1, Math.round(h * dpr));
      if (canvas.width !== targetW || canvas.height !== targetH) {
        canvas.width = targetW;
        canvas.height = targetH;
      }

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, w, h);

      const p = poolRef.current;
      let alive = 0;
      let xpHit = false;
      let shardHit = false;

      for (let i = 0; i < MAX_FLIGHTS; i++) {
        if (p.active[i] === 0) continue;

        const nt = p.t[i] + dt / p.dur[i];
        if (nt >= 1) {
          p.active[i] = 0;
          if (p.kind[i] === 0) xpHit = true;
          else shardHit = true;
          continue;
        }

        p.t[i] = nt;
        alive++;

        // Ease-in cúbico suave para sensación magnética de absorción
        const e = nt * nt * (1.8 - 0.8 * nt);
        const inv = 1 - e;

        const x =
          inv * inv * p.startX[i] +
          2 * inv * e * p.ctrlX[i] +
          e * e * p.targetX[i];
        const y =
          inv * inv * p.startY[i] +
          2 * inv * e * p.ctrlY[i] +
          e * e * p.targetY[i];

        // Punto anterior en la curva para estela nítida orientada
        const ep = Math.max(0, e - 0.085);
        const invp = 1 - ep;
        const px =
          invp * invp * p.startX[i] +
          2 * invp * ep * p.ctrlX[i] +
          ep * ep * p.targetX[i];
        const py =
          invp * invp * p.startY[i] +
          2 * invp * ep * p.ctrlY[i] +
          ep * ep * p.targetY[i];

        const fade = nt > 0.84 ? (1 - nt) / 0.16 : Math.min(1, nt * 6 + 0.35);
        const sz = p.size[i] * (0.85 + 0.25 * (1 - nt));
        const isCrimson = p.crimson[i] === 1;
        const isShard = p.kind[i] === 1;

        // Estela corta
        ctx.strokeStyle = isCrimson
          ? `rgba(201, 68, 73, ${(fade * 0.65).toFixed(3)})`
          : isShard
            ? `rgba(242, 236, 225, ${(fade * 0.72).toFixed(3)})`
            : `rgba(216, 210, 198, ${(fade * 0.48).toFixed(3)})`;
        ctx.lineWidth = isShard ? Math.max(1.2, sz * 0.52) : Math.max(0.9, sz * 0.42);
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(px, py);
        ctx.lineTo(x, y);
        ctx.stroke();

        // Rombo hueso / carmesí
        const ang = Math.atan2(y - py, x - px);
        ctx.save();
        ctx.translate(x, y);
        ctx.rotate(ang);
        ctx.fillStyle = isCrimson
          ? `rgba(235, 112, 117, ${fade.toFixed(3)})`
          : isShard
            ? `rgba(250, 247, 244, ${fade.toFixed(3)})`
            : `rgba(234, 228, 216, ${(fade * 0.88).toFixed(3)})`;
        ctx.beginPath();
        if (isShard) {
          ctx.moveTo(sz * 1.45, 0);
          ctx.lineTo(0, sz * 0.72);
          ctx.lineTo(-sz * 1.25, 0);
          ctx.lineTo(0, -sz * 0.72);
        } else {
          ctx.moveTo(sz * 1.05, 0);
          ctx.lineTo(0, sz * 0.62);
          ctx.lineTo(-sz * 0.9, 0);
          ctx.lineTo(0, -sz * 0.62);
        }
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      }

      if (xpHit && now - lastXpPulseRef.current > 95) {
        lastXpPulseRef.current = now;
        pulseElement(xpTargetRef.current, true);
      }
      if (shardHit && now - lastShardPulseRef.current > 90) {
        lastShardPulseRef.current = now;
        pulseElement(shardTargetRef.current, false);
      }

      activeCountRef.current = alive;
      if (alive > 0) {
        rafRef.current = requestAnimationFrame(drawFrame);
      } else {
        ctx.clearRect(0, 0, w, h);
        rafRef.current = 0;
      }
    };

    const ensureLoop = () => {
      if (rafRef.current !== 0) return;
      lastTsRef.current = performance.now();
      rafRef.current = requestAnimationFrame(drawFrame);
    };

    useImperativeHandle(
      ref,
      () => ({
        spawn: (kind: FlightKind, sx: number, sy: number, crimson = false) => {
          const w = window.innerWidth || 390;
          const h = window.innerHeight || 844;
          const clampedX = Math.max(12, Math.min(w - 12, sx));
          const clampedY = Math.max(24, Math.min(h - 24, sy));

          const targetEl = kind === 'xp' ? xpTargetRef.current : shardTargetRef.current;
          let tx = kind === 'xp' ? w * 0.2 : w - 76;
          let ty = kind === 'xp' ? 4 : 34;
          if (targetEl) {
            const rect = targetEl.getBoundingClientRect();
            if (kind === 'xp') {
              tx = Math.max(12, Math.min(w - 12, rect.right));
              ty = rect.top + Math.max(2, rect.height * 0.5);
            } else if (rect.width > 0 && rect.height > 0) {
              tx = rect.left + rect.width * 0.45;
              ty = rect.top + rect.height * 0.5;
            }
          }

          const p = poolRef.current;
          const kByte = kind === 'xp' ? 0 : 1;

          // Buscar hueco libre
          let slot = -1;
          for (let i = 0; i < MAX_FLIGHTS; i++) {
            if (p.active[i] === 0) {
              slot = i;
              break;
            }
          }

          // Si el pool está lleno, fusionar en una partícula activa del mismo tipo (estilo shatAAAAp!)
          if (slot === -1) {
            let mergeIdx = -1;
            let smallestT = 2;
            for (let i = 0; i < MAX_FLIGHTS; i++) {
              if (p.kind[i] === kByte && p.t[i] < smallestT) {
                smallestT = p.t[i];
                mergeIdx = i;
              }
            }
            if (mergeIdx !== -1) {
              p.size[mergeIdx] = Math.min(5.2, p.size[mergeIdx] + 0.45);
              if (crimson) p.crimson[mergeIdx] = 1;
              return;
            }
            return;
          }

          p.seed = (p.seed * 1664525 + 1013904223) >>> 0;
          const r1 = ((p.seed & 0xffff) / 0xffff) * 2 - 1;
          p.seed = (p.seed * 1664525 + 1013904223) >>> 0;
          const r2 = (p.seed & 0xffff) / 0xffff;

          const midX = (clampedX + tx) * 0.5;
          const midY = (clampedY + ty) * 0.5;
          const sideSpread = (kind === 'shard' ? 74 : 58) * (r1 >= 0 ? 1 : -1) * (0.45 + Math.abs(r1) * 0.55);

          p.active[slot] = 1;
          p.kind[slot] = kByte;
          p.crimson[slot] = crimson ? 1 : 0;
          p.t[slot] = 0;
          p.dur[slot] = kind === 'shard' ? 0.52 + r2 * 0.16 : 0.4 + r2 * 0.14;
          p.startX[slot] = clampedX;
          p.startY[slot] = clampedY;
          p.ctrlX[slot] = midX + sideSpread;
          p.ctrlY[slot] = midY + Math.min(48, 22 + r2 * 34);
          p.targetX[slot] = tx;
          p.targetY[slot] = ty;
          p.size[slot] = kind === 'shard' ? (crimson ? 4.2 : 3.2) : 2.3;

          activeCountRef.current++;
          ensureLoop();
        },
        clear: () => {
          poolRef.current.active.fill(0);
          activeCountRef.current = 0;
          stopLoop();
          const canvas = canvasRef.current;
          if (canvas) {
            const ctx = canvas.getContext('2d');
            ctx?.clearRect(0, 0, canvas.width, canvas.height);
          }
        },
      }),
      [xpTargetRef, shardTargetRef]
    );

    useEffect(() => {
      return () => stopLoop();
    }, []);

    return (
      <canvas
        ref={canvasRef}
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 z-[15] h-full w-full"
      />
    );
  }
);
