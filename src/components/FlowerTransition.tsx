// Transición de escena con cortina de siluetas de flores completamente negras.
// Se mantiene pre-montada fuera de pantalla (GPU-ready) para que el primer fotograma
// de subida jamás se salte ni se quede colgado al cambiar de escena.

import { memo, useEffect, useRef } from 'react';

interface FlowerSpec {
  x: number;
  y: number;
  scale: number;
  petals: number;
  rot: number;
  stemDx: number;
  hasRim: boolean;
  kind: 'bloom' | 'bell' | 'bud';
}

function seededRand(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s ^= s << 13;
    s ^= s >>> 17;
    s ^= s << 5;
    return (s >>> 0) / 4294967296;
  };
}

function buildFlowerSpecs(seed: number, count: number): FlowerSpec[] {
  const r = seededRand(seed);
  const items: FlowerSpec[] = [];
  for (let i = 0; i < count; i++) {
    const base = (i / (count - 1)) * 1000;
    const x = Math.max(-20, Math.min(1020, base + (r() - 0.5) * 44));
    const wave = Math.sin(i * 0.85 + seed * 0.1) * 18;
    const y = 78 + wave + (r() - 0.5) * 52;
    const scale = 0.72 + r() * 0.75;
    const roll = r();
    const kind: FlowerSpec['kind'] = roll < 0.62 ? 'bloom' : roll < 0.82 ? 'bell' : 'bud';
    items.push({
      x,
      y,
      scale,
      petals: r() < 0.55 ? 5 : r() < 0.82 ? 6 : 7,
      rot: r() * 360,
      stemDx: (r() - 0.5) * 54,
      hasRim: r() < 0.68,
      kind,
    });
  }
  return items;
}

const TOP_BACK_FLOWERS = buildFlowerSpecs(4099, 24);
const TOP_FRONT_FLOWERS = buildFlowerSpecs(9217, 28);
const BOT_BACK_FLOWERS = buildFlowerSpecs(6133, 24);
const BOT_FRONT_FLOWERS = buildFlowerSpecs(2741, 28);

function renderPetalFlower(f: FlowerSpec, key: string, fill: string, rimOpacity: number) {
  const { x, y, scale, petals, rot, stemDx, kind } = f;
  const stemCurveX = x + stemDx * 0.45;
  const stemEndX = x + stemDx;
  const strokeColor = rimOpacity > 0 ? `rgba(216,210,198,${rimOpacity})` : 'none';

  return (
    <g key={key}>
      <path
        d={`M ${x} ${y + 6} Q ${stemCurveX} ${y + 58} ${stemEndX} 210`}
        stroke={fill}
        strokeWidth={3.6 * scale}
        fill="none"
        strokeLinecap="round"
      />
      <path
        d={`M ${x + stemDx * 0.22} ${y + 42} Q ${x - 24 * scale} ${y + 28 * scale} ${x - 30 * scale} ${y + 52 * scale} Q ${x - 10 * scale} ${y + 56 * scale} ${x + stemDx * 0.22} ${y + 42}`}
        fill={fill}
        stroke={strokeColor}
        strokeWidth={rimOpacity > 0 ? 0.7 : 0}
      />
      <path
        d={`M ${x + stemDx * 0.34} ${y + 64} Q ${x + 26 * scale} ${y + 48 * scale} ${x + 32 * scale} ${y + 72 * scale} Q ${x + 12 * scale} ${y + 78 * scale} ${x + stemDx * 0.34} ${y + 64}`}
        fill={fill}
        stroke={strokeColor}
        strokeWidth={rimOpacity > 0 ? 0.65 : 0}
      />

      {kind === 'bloom' && (
        <g transform={`translate(${x} ${y}) rotate(${rot}) scale(${scale})`}>
          {Array.from({ length: petals }).map((_, p) => {
            const ang = (p * 360) / petals;
            return (
              <path
                key={p}
                transform={`rotate(${ang})`}
                d="M 0 0 C -11 -10, -14 -28, 0 -36 C 14 -28, 11 -10, 0 0 Z"
                fill={fill}
                stroke={strokeColor}
                strokeWidth={rimOpacity > 0 ? 0.85 : 0}
              />
            );
          })}
          <circle cx="0" cy="0" r="6.5" fill={fill} />
        </g>
      )}

      {kind === 'bell' && (
        <g transform={`translate(${x} ${y}) rotate(${(rot % 36) - 18}) scale(${scale})`}>
          <path
            d="M 0 -22 C -16 -12, -20 6, -24 18 C -14 14, -7 20, 0 14 C 7 20, 14 14, 24 18 C 20 6, 16 -12, 0 -22 Z"
            fill={fill}
            stroke={strokeColor}
            strokeWidth={rimOpacity > 0 ? 0.85 : 0}
          />
        </g>
      )}

      {kind === 'bud' && (
        <g transform={`translate(${x} ${y}) rotate(${(rot % 42) - 21}) scale(${scale})`}>
          <path
            d="M 0 -30 C -12 -14, -14 4, 0 12 C 14 4, 12 -14, 0 -30 Z"
            fill={fill}
            stroke={strokeColor}
            strokeWidth={rimOpacity > 0 ? 0.8 : 0}
          />
        </g>
      )}
    </g>
  );
}

function buildCanopyPath(seed: number): string {
  const r = seededRand(seed);
  const pts: string[] = ['M -20 210', 'L -20 126'];
  const steps = 40;
  for (let i = 0; i <= steps; i++) {
    const x = (i / steps) * 1040 - 20;
    const y = 118 + Math.sin(i * 0.72) * 18 + (r() - 0.5) * 26;
    pts.push(`L ${x.toFixed(1)} ${y.toFixed(1)}`);
  }
  pts.push('L 1020 210', 'Z');
  return pts.join(' ');
}

const TOP_BACK_CANOPY = buildCanopyPath(103);
const TOP_FRONT_CANOPY = buildCanopyPath(211);
const BOT_BACK_CANOPY = buildCanopyPath(307);
const BOT_FRONT_CANOPY = buildCanopyPath(401);

const FlowerGarland = memo(function FlowerGarland({
  flip = false,
  backFlowers,
  frontFlowers,
  backCanopy,
  frontCanopy,
}: {
  flip?: boolean;
  backFlowers: FlowerSpec[];
  frontFlowers: FlowerSpec[];
  backCanopy: string;
  frontCanopy: string;
}) {
  return (
    <svg
      viewBox="0 0 1000 200"
      preserveAspectRatio="xMidYMax slice"
      aria-hidden="true"
      className={`block h-[190px] w-full ${flip ? 'rotate-180' : ''}`}
    >
      <g transform="translate(0 -14)">
        <path d={backCanopy} fill="#09090b" />
        {backFlowers.map((f, i) =>
          renderPetalFlower(f, `b-${i}`, '#09090b', f.hasRim ? 0.22 : 0.08)
        )}
      </g>
      <g>
        <path d={frontCanopy} fill="#020203" />
        {frontFlowers.map((f, i) =>
          renderPetalFlower(f, `f-${i}`, '#020203', f.hasRim ? 0.13 : 0.03)
        )}
      </g>
    </svg>
  );
});

interface FlowerTransitionProps {
  /** Incrementa este contador para disparar un barrido completo de flores negras */
  triggerKey: number;
  /** Callback ejecutado exactamente cuando toda la pantalla está cubierta de negro */
  onMidpoint: () => void;
  onComplete?: () => void;
}

export function FlowerTransition({ triggerKey, onMidpoint, onComplete }: FlowerTransitionProps) {
  const overlayRef = useRef<HTMLDivElement | null>(null);
  const curtainRef = useRef<HTMLDivElement | null>(null);
  const midpointRef = useRef(onMidpoint);
  const completeRef = useRef(onComplete);
  const lastKeyRef = useRef(0);

  useEffect(() => {
    midpointRef.current = onMidpoint;
  }, [onMidpoint]);

  useEffect(() => {
    completeRef.current = onComplete;
  }, [onComplete]);

  useEffect(() => {
    if (triggerKey <= 0 || triggerKey === lastKeyRef.current) return;
    lastKeyRef.current = triggerKey;

    const overlay = overlayRef.current;
    const curtain = curtainRef.current;
    if (!overlay || !curtain) {
      midpointRef.current();
      completeRef.current?.();
      return;
    }

    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

    let cancelled = false;
    let timer = 0;
    let holdTimer = 0;
    let safetyTimer = 0;
    let currentAnim: Animation | null = null;

    const finish = () => {
      if (cancelled) return;
      cancelled = true;
      window.clearTimeout(timer);
      window.clearTimeout(holdTimer);
      window.clearTimeout(safetyTimer);
      curtain.style.transform = 'translate3d(0, 100dvh, 0)';
      overlay.style.visibility = 'hidden';
      overlay.style.pointerEvents = 'none';
      completeRef.current?.();
    };

    overlay.style.visibility = 'visible';
    overlay.style.pointerEvents = 'auto';

    if (prefersReduced) {
      curtain.style.transform = 'translate3d(0, -190px, 0)';
      timer = window.setTimeout(() => {
        if (cancelled) return;
        midpointRef.current();
        finish();
      }, 140);
      return () => {
        cancelled = true;
        window.clearTimeout(timer);
      };
    }

    // Fuerza la posición inicial abajo y arranca con Web Animations API (inmune a frames agrupados)
    curtain.style.transform = 'translate3d(0, 100dvh, 0)';
    void curtain.offsetHeight;

    const enterAnim = curtain.animate(
      [
        { transform: 'translate3d(0, 100dvh, 0)' },
        { transform: 'translate3d(0, -190px, 0)' },
      ],
      {
        duration: 460,
        easing: 'cubic-bezier(0.25, 0.9, 0.35, 1)',
        fill: 'forwards',
      }
    );
    currentAnim = enterAnim;

    // Respaldo por si el navegador pausa la pestaña durante el barrido
    safetyTimer = window.setTimeout(() => {
      if (cancelled) return;
      midpointRef.current();
      finish();
    }, 1800);

    enterAnim.onfinish = () => {
      if (cancelled) return;
      midpointRef.current();

      // Breve pausa de 2 frames (~90ms) para que la nueva pantalla ya esté lista antes de descubrir
      holdTimer = window.setTimeout(() => {
        if (cancelled) return;
        const exitAnim = curtain.animate(
          [
            { transform: 'translate3d(0, -190px, 0)' },
            { transform: 'translate3d(0, calc(-100dvh - 390px), 0)' },
          ],
          {
            duration: 460,
            easing: 'cubic-bezier(0.4, 0, 0.2, 1)',
            fill: 'forwards',
          }
        );
        currentAnim = exitAnim;
        exitAnim.onfinish = () => {
          finish();
        };
      }, 90);
    };

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
      window.clearTimeout(holdTimer);
      window.clearTimeout(safetyTimer);
      currentAnim?.cancel();
      overlay.style.visibility = 'hidden';
      overlay.style.pointerEvents = 'none';
    };
  }, [triggerKey]);

  return (
    <div
      ref={overlayRef}
      aria-hidden="true"
      className="fixed inset-0 z-50 overflow-hidden"
      style={{
        visibility: 'hidden',
        pointerEvents: 'none',
        contain: 'strict',
      }}
    >
      <div
        ref={curtainRef}
        className="absolute inset-x-0 top-0 flex flex-col will-change-transform"
        style={{
          height: 'calc(100dvh + 380px)',
          transform: 'translate3d(0, 100dvh, 0)',
          backfaceVisibility: 'hidden',
        }}
      >
        <FlowerGarland
          backFlowers={TOP_BACK_FLOWERS}
          frontFlowers={TOP_FRONT_FLOWERS}
          backCanopy={TOP_BACK_CANOPY}
          frontCanopy={TOP_FRONT_CANOPY}
        />
        <div className="h-[100dvh] w-full shrink-0 bg-[#020203]" />
        <FlowerGarland
          flip
          backFlowers={BOT_BACK_FLOWERS}
          frontFlowers={BOT_FRONT_FLOWERS}
          backCanopy={BOT_BACK_CANOPY}
          frontCanopy={BOT_FRONT_CANOPY}
        />
      </div>
    </div>
  );
}
