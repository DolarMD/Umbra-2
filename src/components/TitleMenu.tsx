// Menú principal y configuración de Umbra — composición centrada estilo sumi-e / Hollow Knight,
// con arco torii en el menú principal, eclipse enso en configuración, divisor de espina,
// desenfoque selectivo de tinta rasgada (mixto) y tipografía gótica orgánica.

import { useEffect, useRef, useState } from 'react';

interface TitleMenuProps {
  mode: 'menu' | 'settings';
  transitioning: boolean;
  musicMuted: boolean;
  sfxMuted: boolean;
  showProfiler: boolean;
  onStartPlay: () => void;
  onOpenDoctrines: () => void;
  onOpenShop: () => void;
  onOpenSettings: () => void;
  onBackToMenu: () => void;
  onToggleMusic: () => void;
  onToggleSfx: () => void;
  onToggleProfiler: () => void;
  onInteractAudio: () => void;
}

const MENU_BG_URL = '/assets/aistudio/552833794_1798466599375715_8c2024d0.jpg'; // Arco torii
const SETTINGS_BG_URL = '/assets/aistudio/829959065_1798467247843073_daa036a8.jpg'; // Eclipse enso y ramas
const TITLE_LOGO_URL = '/assets/aistudio/429408936_1798467992503292_004237d7.png';
const DIVIDER_IMG_URL = '/assets/aistudio/878389401_1798468731924028_e1db5501.png';

const MENU_ICON_URLS = {
  doctrines: '/assets/ui/menu_doctrines.png',
  shop: '/assets/ui/menu_shop.png',
  play: '/assets/ui/menu_play.png',
  bestiary: '/assets/ui/menu_bestiary.png',
  settings: '/assets/ui/menu_settings.png',
} as const;

type UpcomingSection = 'Bestiario';

// Máscara selectiva para mantener nítido el arco torii arriba y rasgar la tinta solo tras el título y el menú
const SELECTIVE_MASK_MENU_STYLE: React.CSSProperties = {
  maskImage:
    'linear-gradient(to bottom, transparent 0%, transparent 38%, rgba(0,0,0,0.78) 54%, rgba(0,0,0,1) 76%, rgba(0,0,0,0.48) 100%)',
  WebkitMaskImage:
    'linear-gradient(to bottom, transparent 0%, transparent 38%, rgba(0,0,0,0.78) 54%, rgba(0,0,0,1) 76%, rgba(0,0,0,0.48) 100%)',
};

const SELECTIVE_MASK_SETTINGS_STYLE: React.CSSProperties = {
  maskImage:
    'linear-gradient(to bottom, transparent 0%, rgba(0,0,0,0.08) 18%, rgba(0,0,0,0.92) 34%, rgba(0,0,0,1) 66%, rgba(0,0,0,0.45) 100%)',
  WebkitMaskImage:
    'linear-gradient(to bottom, transparent 0%, rgba(0,0,0,0.08) 18%, rgba(0,0,0,0.92) 34%, rgba(0,0,0,1) 66%, rgba(0,0,0,0.45) 100%)',
};

function FourPointStar({
  size = 14,
  className = '',
}: {
  size?: number;
  className?: string;
}) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="currentColor"
      aria-hidden="true"
      className={className}
    >
      <path d="M12 1.5C12.9 7.8 16.2 11.1 22.5 12C16.2 12.9 12.9 16.2 12 22.5C11.1 16.2 7.8 12.9 1.5 12C7.8 11.1 11.1 7.8 12 1.5Z" />
    </svg>
  );
}

function ThornDivider({ className = '' }: { className?: string }) {
  const [failed, setFailed] = useState(false);

  if (failed) {
    return (
      <div className={`flex items-center justify-center gap-2.5 ${className}`} aria-hidden="true">
        <div className="h-px flex-1 bg-gradient-to-r from-transparent via-[#D8D2C6]/65 to-[#D8D2C6]/85" />
        <FourPointStar size={9} className="shrink-0 text-[#E5DFD3]/90" />
        <div className="h-px flex-1 bg-gradient-to-l from-transparent via-[#D8D2C6]/65 to-[#D8D2C6]/85" />
      </div>
    );
  }

  return (
    <div
      className={`relative aspect-[16/4.6] overflow-visible ${className}`}
      aria-hidden="true"
    >
      <img
        src={DIVIDER_IMG_URL}
        alt=""
        referrerPolicy="no-referrer"
        onError={() => setFailed(true)}
        className="pointer-events-none absolute inset-0 h-full w-full object-cover object-center brightness-[1.06] contrast-[1.12] drop-shadow-[0_2px_10px_rgba(0,0,0,0.95)]"
      />
    </div>
  );
}

// Partículas ligeras de atmósfera (ceniza / polvo de tinta) sobre canvas 2D independiente
function AtmosphericParticles() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const prefersReduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (prefersReduced) return;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const COUNT = 52;
    let w = 0;
    let h = 0;
    let dpr = 1;
    let rafId = 0;
    let lastTs = performance.now();

    type ParticleKind = 'diamond' | 'sliver' | 'shard';

    interface Dust {
      x: number;
      y: number;
      w: number;
      h: number;
      kind: ParticleKind;
      angle: number;
      spin: number;
      vx: number;
      vy: number;
      alpha: number;
      phase: number;
      pulseSpeed: number;
      swayAmp: number;
    }

    const particles: Dust[] = [];

    const seed = () => {
      particles.length = 0;
      for (let i = 0; i < COUNT; i++) {
        const bright = Math.random() < 0.28;
        const roll = Math.random();
        const kind: ParticleKind = roll < 0.42 ? 'diamond' : roll < 0.78 ? 'sliver' : 'shard';
        const size = bright ? 1.5 + Math.random() * 1.1 : 0.9 + Math.random() * 1.0;
        particles.push({
          x: Math.random() * w,
          y: Math.random() * h,
          w: kind === 'sliver' ? size * 1.9 : size,
          h: kind === 'sliver' ? Math.max(0.75, size * 0.45) : size * (0.68 + Math.random() * 0.35),
          kind,
          angle: Math.random() * Math.PI * 2,
          spin: (Math.random() - 0.5) * 1.6,
          vx: (Math.random() - 0.5) * 7,
          vy: -(6 + Math.random() * 11),
          alpha: bright ? 0.56 + Math.random() * 0.34 : 0.24 + Math.random() * 0.28,
          phase: Math.random() * Math.PI * 2,
          pulseSpeed: 0.7 + Math.random() * 1.4,
          swayAmp: 6 + Math.random() * 14,
        });
      }
    };

    const resize = () => {
      w = canvas.clientWidth || window.innerWidth;
      h = canvas.clientHeight || window.innerHeight;
      dpr = Math.min(1.5, window.devicePixelRatio || 1);
      canvas.width = Math.max(1, Math.floor(w * dpr));
      canvas.height = Math.max(1, Math.floor(h * dpr));
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      if (particles.length === 0) seed();
    };

    resize();
    window.addEventListener('resize', resize);

    const tick = (now: number) => {
      rafId = window.requestAnimationFrame(tick);
      if (document.hidden) {
        lastTs = now;
        return;
      }
      const dt = Math.min(0.05, Math.max(0.001, (now - lastTs) * 0.001));
      lastTs = now;
      const t = now * 0.001;

      ctx.clearRect(0, 0, w, h);

      for (let i = 0; i < particles.length; i++) {
        const p = particles[i];
        p.x += (p.vx + Math.sin(t * 0.55 + p.phase) * p.swayAmp * 0.4) * dt;
        p.y += p.vy * dt;
        p.angle += p.spin * dt;

        if (p.y < -12) {
          p.y = h + 10 + Math.random() * 24;
          p.x = Math.random() * w;
        }
        if (p.x < -12) p.x = w + 10;
        if (p.x > w + 12) p.x = -10;

        const twinkle = 0.58 + 0.42 * Math.sin(t * p.pulseSpeed + p.phase);
        const a = p.alpha * twinkle;

        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.angle);
        ctx.fillStyle = `rgba(232, 226, 214, ${a.toFixed(3)})`;

        if (p.kind === 'sliver') {
          ctx.fillRect(-p.w * 0.5, -p.h * 0.5, p.w, p.h);
        } else if (p.kind === 'diamond') {
          ctx.beginPath();
          ctx.moveTo(0, -p.h * 0.85);
          ctx.lineTo(p.w * 0.6, 0);
          ctx.lineTo(0, p.h * 0.85);
          ctx.lineTo(-p.w * 0.6, 0);
          ctx.closePath();
          ctx.fill();
        } else {
          ctx.beginPath();
          ctx.moveTo(-p.w * 0.7, -p.h * 0.25);
          ctx.lineTo(p.w * 0.15, -p.h * 0.85);
          ctx.lineTo(p.w * 0.75, p.h * 0.1);
          ctx.lineTo(-p.w * 0.1, p.h * 0.7);
          ctx.closePath();
          ctx.fill();
        }

        ctx.restore();
      }
    };

    rafId = window.requestAnimationFrame(tick);

    return () => {
      window.cancelAnimationFrame(rafId);
      window.removeEventListener('resize', resize);
    };
  }, []);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 z-[5] h-full w-full"
      style={{ imageRendering: 'auto' }}
    />
  );
}

// Fondo dual optimizado: el filtro SVG se rasteriza una sola vez sobre una capa estática y el movimiento drift ocurre en GPU encima
function MixedBackgroundLayers({ mode }: { mode: 'menu' | 'settings' }) {
  const activeUrl = mode === 'menu' ? MENU_BG_URL : SETTINGS_BG_URL;

  return (
    <div className="pointer-events-none absolute inset-0 overflow-hidden">
      <div className="menu-bg-drift absolute inset-0">
        <div className="absolute inset-0">
          <img
            key={`base-${mode}`}
            src={activeUrl}
            alt=""
            aria-hidden="true"
            decoding="async"
            referrerPolicy="no-referrer"
            className="pointer-events-none absolute inset-0 h-full w-full object-cover object-top brightness-[0.8] contrast-[1.1]"
          />
        </div>
        <div
          className="absolute inset-0 scale-[1.05]"
          style={{
            ...(mode === 'menu' ? SELECTIVE_MASK_MENU_STYLE : SELECTIVE_MASK_SETTINGS_STYLE),
            filter: 'url(#umbra-mix-displace) contrast(1.4) brightness(0.66)',
            contain: 'paint',
          }}
        >
          <img
            key={`raw-${mode}`}
            src={activeUrl}
            alt=""
            aria-hidden="true"
            decoding="async"
            referrerPolicy="no-referrer"
            className="pointer-events-none absolute inset-0 h-full w-full object-cover object-top"
          />
        </div>
      </div>
    </div>
  );
}

export function TitleMenu({
  mode,
  transitioning,
  musicMuted,
  sfxMuted,
  showProfiler,
  onStartPlay,
  onOpenDoctrines,
  onOpenShop,
  onOpenSettings,
  onBackToMenu,
  onToggleMusic,
  onToggleSfx,
  onToggleProfiler,
  onInteractAudio,
}: TitleMenuProps) {
  const [logoFailed, setLogoFailed] = useState(false);
  const [failedIcons, setFailedIcons] = useState<Record<string, boolean>>({});
  const [upcomingToast, setUpcomingToast] = useState<UpcomingSection | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current !== null) {
        window.clearTimeout(toastTimerRef.current);
      }
    };
  }, []);

  const showUpcoming = (label: UpcomingSection) => {
    onInteractAudio();
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
    }
    setUpcomingToast(label);
    toastTimerRef.current = window.setTimeout(() => {
      toastTimerRef.current = null;
      setUpcomingToast(null);
    }, 2200);
  };

  const markIconFailed = (key: string) => {
    setFailedIcons((prev) => (prev[key] ? prev : { ...prev, [key]: true }));
  };

  return (
    <div
      onPointerDown={onInteractAudio}
      className="fixed inset-0 z-30 flex items-stretch justify-center overflow-hidden bg-[#060607] text-[#EAE4D8]"
    >
      {/* Filtro SVG de desplazamiento orgánico para el desenfoque selectivo de tinta húmeda */}
      <svg width="0" height="0" className="pointer-events-none absolute" aria-hidden="true">
        <defs>
          <filter
            id="umbra-mix-displace"
            x="-8%"
            y="-8%"
            width="116%"
            height="116%"
            filterUnits="objectBoundingBox"
          >
            <feTurbulence
              type="fractalNoise"
              baseFrequency="0.038 0.065"
              numOctaves="2"
              seed="11"
              result="noise"
            />
            <feDisplacementMap
              in="SourceGraphic"
              in2="noise"
              scale="5.5"
              xChannelSelector="R"
              yChannelSelector="G"
              result="displaced"
            />
            <feGaussianBlur in="displaced" stdDeviation="1.1" />
          </filter>
        </defs>
      </svg>

      {/* Lienzo vertical 9:16: arco torii en menú principal y eclipse enso en configuración */}
      <div className="relative h-full w-full max-w-[560px] overflow-hidden bg-[#060607]">
        <MixedBackgroundLayers mode={mode} />

        {/* Velo atmosférico global: deja respirar el torii arriba en el menú y asegura contraste total sobre el vacío negro */}
        <div
          aria-hidden="true"
          className={`pointer-events-none absolute inset-0 transition-opacity duration-500 ${
            mode === 'menu' ? 'opacity-100' : 'opacity-0'
          }`}
          style={{
            background:
              'linear-gradient(to bottom, rgba(6,6,7,0.12) 0%, rgba(6,6,7,0.06) 34%, rgba(6,6,7,0.42) 50%, rgba(6,6,7,0.82) 66%, rgba(6,6,7,0.95) 84%, rgba(6,6,7,0.99) 100%)',
          }}
        />
        <div
          aria-hidden="true"
          className={`pointer-events-none absolute inset-0 transition-opacity duration-500 ${
            mode === 'settings' ? 'opacity-100' : 'opacity-0'
          }`}
          style={{
            background:
              'linear-gradient(to bottom, rgba(6,6,7,0.44) 0%, rgba(6,6,7,0.42) 34%, rgba(6,6,7,0.68) 64%, rgba(6,6,7,0.92) 86%, rgba(6,6,7,0.98) 100%)',
          }}
        />

        {/* Velo sutil adicional en Configuración para contraste limpio manteniendo visible el círculo enso */}
        <div
          aria-hidden="true"
          className={`pointer-events-none absolute inset-0 bg-[#060607]/28 transition-opacity duration-500 ${
            mode === 'settings' ? 'opacity-100' : 'opacity-0'
          }`}
        />

        {/* Degradados laterales en pantallas anchas */}
        <div
          aria-hidden="true"
          className="pointer-events-none hidden sm:block absolute inset-y-0 left-0 w-20 bg-gradient-to-r from-[#060607] to-transparent"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none hidden sm:block absolute inset-y-0 right-0 w-20 bg-gradient-to-l from-[#060607] to-transparent"
        />

        {/* Partículas flotantes de polvo y ceniza monocroma */}
        <AtmosphericParticles />

        {/* Contenido centrado sobre el abismo de tinta */}
        <div className="relative z-10 flex h-full w-full flex-col items-center px-6 pt-[max(2rem,env(safe-area-inset-top))] pb-[max(2.25rem,env(safe-area-inset-bottom))]">
          {mode === 'menu' ? (
            <div className="flex h-full w-full flex-col items-center justify-end text-center">
              {/* Mitad superior libre para lucir íntegro el arco torii sobre el papel hueso */}

              {/* Umbral oscuro: logotipo caligráfico UMBRA + divisor de espina asentados en el vacío negro */}
              <header className="mb-[clamp(1.2rem,5vh,3.4rem)] flex w-full flex-col items-center">
                {logoFailed ? (
                  <h1 className="font-umbra-title text-[clamp(3.6rem,15vw,5rem)] font-normal leading-none tracking-[0.04em] text-[#EAE4D8] [text-shadow:0_6px_28px_rgba(0,0,0,0.95)]">
                    UMBRA
                  </h1>
                ) : (
                  <div className="relative aspect-[16/7] w-[min(86%,356px)] overflow-visible">
                    <img
                      src={TITLE_LOGO_URL}
                      alt="Umbra"
                      referrerPolicy="no-referrer"
                      onError={() => setLogoFailed(true)}
                      className="pointer-events-none absolute inset-0 h-full w-full object-cover object-center brightness-[1.08] contrast-[1.1] drop-shadow-[0_3px_14px_rgba(0,0,0,0.95)] drop-shadow-[0_8px_32px_rgba(0,0,0,0.9)]"
                    />
                  </div>
                )}

                <ThornDivider className="-mt-3 w-[min(82%,300px)]" />
              </header>

              {/* Zona inferior (pulgar): dock simétrico estilo Magic Survival */}
              <div className="mb-[max(0.5rem,env(safe-area-inset-bottom))] flex w-full max-w-[388px] flex-col items-center gap-3">
                {/* Aviso efímero al tocar secciones aún en preparación */}
                <p
                  role="status"
                  aria-live="polite"
                  className={`min-h-[20px] font-umbra-ink-caps text-[12px] tracking-[0.16em] text-[#EAE4D8]/88 transition-opacity duration-200 [text-shadow:0_2px_12px_rgba(0,0,0,0.95)] ${
                    upcomingToast ? 'opacity-100' : 'opacity-0'
                  }`}
                >
                  {upcomingToast ? `${upcomingToast} · Próximamente` : ''}
                </p>

                <nav
                  aria-label="Menú principal"
                  className="flex w-full items-end justify-between px-1"
                >
                  {/* Doctrinas */}
                  <button
                    type="button"
                    disabled={transitioning}
                    onClick={() => {
                      onInteractAudio();
                      onOpenDoctrines();
                    }}
                    aria-label="Doctrinas"
                    className="group flex min-h-[64px] w-[60px] shrink-0 flex-col items-center justify-end gap-1.5 opacity-92 transition-[transform,opacity] duration-150 focus-visible:outline focus-visible:outline-1 focus-visible:outline-[#E6E0D4]/55 active:scale-92 disabled:opacity-60"
                  >
                    {!failedIcons.doctrines ? (
                      <img
                        src={MENU_ICON_URLS.doctrines}
                        alt=""
                        referrerPolicy="no-referrer"
                        onError={() => markIconFailed('doctrines')}
                        className="h-10 w-10 object-contain drop-shadow-[0_3px_10px_rgba(0,0,0,0.95)] select-none"
                      />
                    ) : (
                      <span className="h-7 w-7 border border-[#D8D2C6]/80" />
                    )}
                    <span className="font-umbra-ink-caps text-[9.5px] leading-none tracking-[0.1em] text-[#EAE4D8]/92 whitespace-nowrap [text-shadow:0_2px_8px_rgba(0,0,0,0.95)]">
                      Doctrinas
                    </span>
                  </button>

                  {/* Tienda */}
                  <button
                    type="button"
                    disabled={transitioning}
                    onClick={() => {
                      onInteractAudio();
                      onOpenShop();
                    }}
                    aria-label="Tienda"
                    className="group flex min-h-[64px] w-[58px] shrink-0 flex-col items-center justify-end gap-1.5 opacity-92 transition-[transform,opacity] duration-150 focus-visible:outline focus-visible:outline-1 focus-visible:outline-[#E6E0D4]/55 active:scale-92 disabled:opacity-60"
                  >
                    {!failedIcons.shop ? (
                      <img
                        src={MENU_ICON_URLS.shop}
                        alt=""
                        referrerPolicy="no-referrer"
                        onError={() => markIconFailed('shop')}
                        className="h-10 w-10 object-contain drop-shadow-[0_3px_10px_rgba(0,0,0,0.95)] select-none"
                      />
                    ) : (
                      <span className="h-7 w-7 border border-[#D8D2C6]/80" />
                    )}
                    <span className="font-umbra-ink-caps text-[9.5px] leading-none tracking-[0.1em] text-[#EAE4D8]/92 whitespace-nowrap [text-shadow:0_2px_8px_rgba(0,0,0,0.95)]">
                      Tienda
                    </span>
                  </button>

                  {/* Jugar (héroe central) */}
                  <button
                    type="button"
                    disabled={transitioning}
                    onClick={() => {
                      onInteractAudio();
                      onStartPlay();
                    }}
                    aria-label="Jugar"
                    className="group flex min-h-[92px] w-[82px] shrink-0 flex-col items-center justify-end gap-1.5 pb-1 transition-transform duration-150 focus-visible:outline focus-visible:outline-1 focus-visible:outline-[#E6E0D4]/65 active:scale-92 disabled:opacity-70"
                  >
                    {!failedIcons.play ? (
                      <img
                        src={MENU_ICON_URLS.play}
                        alt=""
                        referrerPolicy="no-referrer"
                        onError={() => markIconFailed('play')}
                        className="h-[72px] w-[72px] object-contain drop-shadow-[0_4px_16px_rgba(0,0,0,0.95)] select-none"
                      />
                    ) : (
                      <span className="flex h-14 w-14 items-center justify-center rounded-full border border-[#F2ECE1]/80 font-umbra-menu text-xl text-[#F2ECE1]">
                        ▶
                      </span>
                    )}
                    <span className="font-umbra-ink-caps text-[11px] leading-none tracking-[0.16em] text-[#F2ECE1] whitespace-nowrap [text-shadow:0_2px_10px_rgba(0,0,0,0.95)]">
                      Jugar
                    </span>
                  </button>

                  {/* Bestiario (próximamente) */}
                  <button
                    type="button"
                    disabled={transitioning}
                    onClick={() => showUpcoming('Bestiario')}
                    aria-label="Bestiario, próximamente"
                    className="group flex min-h-[64px] w-[58px] shrink-0 flex-col items-center justify-end gap-1.5 opacity-58 transition-[transform,opacity] duration-150 focus-visible:outline focus-visible:outline-1 focus-visible:outline-[#E6E0D4]/55 active:scale-92 active:opacity-90 disabled:opacity-40"
                  >
                    {!failedIcons.bestiary ? (
                      <img
                        src={MENU_ICON_URLS.bestiary}
                        alt=""
                        referrerPolicy="no-referrer"
                        onError={() => markIconFailed('bestiary')}
                        className="h-10 w-10 object-contain drop-shadow-[0_3px_10px_rgba(0,0,0,0.95)] select-none"
                      />
                    ) : (
                      <span className="h-7 w-7 border border-[#D8D2C6]/60" />
                    )}
                    <span className="font-umbra-ink-caps text-[9.5px] leading-none tracking-[0.1em] text-[#D8D2C6]/82 whitespace-nowrap [text-shadow:0_2px_8px_rgba(0,0,0,0.95)]">
                      Bestiario
                    </span>
                  </button>

                  {/* Ajustes */}
                  <button
                    type="button"
                    disabled={transitioning}
                    onClick={() => {
                      onInteractAudio();
                      onOpenSettings();
                    }}
                    aria-label="Configuración"
                    className="group flex min-h-[64px] w-[60px] shrink-0 flex-col items-center justify-end gap-1.5 opacity-92 transition-[transform,opacity] duration-150 focus-visible:outline focus-visible:outline-1 focus-visible:outline-[#E6E0D4]/55 active:scale-92 disabled:opacity-60"
                  >
                    {!failedIcons.settings ? (
                      <img
                        src={MENU_ICON_URLS.settings}
                        alt=""
                        referrerPolicy="no-referrer"
                        onError={() => markIconFailed('settings')}
                        className="h-10 w-10 object-contain drop-shadow-[0_3px_10px_rgba(0,0,0,0.95)] select-none"
                      />
                    ) : (
                      <span className="h-7 w-7 border border-[#D8D2C6]/80" />
                    )}
                    <span className="font-umbra-ink-caps text-[9.5px] leading-none tracking-[0.1em] text-[#EAE4D8]/92 whitespace-nowrap [text-shadow:0_2px_8px_rgba(0,0,0,0.95)]">
                      Ajustes
                    </span>
                  </button>
                </nav>
              </div>
            </div>
          ) : (
            <div className="my-auto flex w-full max-w-[320px] flex-col items-center">
              <header className="flex w-full flex-col items-center text-center">
                <h1 className="font-umbra-ink-caps text-[clamp(1.55rem,6.2vw,2.05rem)] font-normal tracking-[0.14em] text-[#EAE4D8] [text-shadow:0_4px_20px_rgba(0,0,0,0.95)]">
                  Configuración
                </h1>
                <ThornDivider className="mt-1 w-[min(92%,280px)]" />
              </header>

              <section
                aria-label="Opciones de audio e interfaz"
                className="mt-6 flex w-full flex-col gap-1"
              >
                <button
                  type="button"
                  onClick={() => {
                    onInteractAudio();
                    onToggleMusic();
                  }}
                  aria-pressed={!musicMuted}
                  className="group flex min-h-[56px] w-full items-center gap-3.5 border-b border-[#D8D2C6]/18 px-1 text-left focus-visible:outline focus-visible:outline-1 focus-visible:outline-[#E6E0D4]/55"
                >
                  <span className="flex w-5 shrink-0 items-center justify-center" aria-hidden="true">
                    <FourPointStar
                      size={musicMuted ? 9 : 14}
                      className={musicMuted ? 'text-[#D8D2C6]/35' : 'text-[#F2ECE1]'}
                    />
                  </span>
                  <span className="font-umbra-menu flex-1 text-[1.48rem] tracking-[0.04em] text-[#EAE4D8] whitespace-nowrap">
                    Música
                  </span>
                  <span
                    className={`font-umbra-ink-caps text-[0.82rem] tracking-[0.14em] whitespace-nowrap ${
                      musicMuted ? 'text-[#D8D2C6]/45' : 'text-[#EAE4D8]/95'
                    }`}
                  >
                    {musicMuted ? 'Apagada' : 'Activa'}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    onInteractAudio();
                    onToggleSfx();
                  }}
                  aria-pressed={!sfxMuted}
                  className="group flex min-h-[56px] w-full items-center gap-3.5 border-b border-[#D8D2C6]/18 px-1 text-left focus-visible:outline focus-visible:outline-1 focus-visible:outline-[#E6E0D4]/55"
                >
                  <span className="flex w-5 shrink-0 items-center justify-center" aria-hidden="true">
                    <FourPointStar
                      size={sfxMuted ? 9 : 14}
                      className={sfxMuted ? 'text-[#D8D2C6]/35' : 'text-[#F2ECE1]'}
                    />
                  </span>
                  <span className="font-umbra-menu flex-1 text-[1.48rem] tracking-[0.04em] text-[#EAE4D8] whitespace-nowrap">
                    Efectos
                  </span>
                  <span
                    className={`font-umbra-ink-caps text-[0.82rem] tracking-[0.14em] whitespace-nowrap ${
                      sfxMuted ? 'text-[#D8D2C6]/45' : 'text-[#EAE4D8]/95'
                    }`}
                  >
                    {sfxMuted ? 'Apagados' : 'Activos'}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={onToggleProfiler}
                  aria-pressed={showProfiler}
                  className="group flex min-h-[56px] w-full items-center gap-3.5 border-b border-[#D8D2C6]/18 px-1 text-left focus-visible:outline focus-visible:outline-1 focus-visible:outline-[#E6E0D4]/55"
                >
                  <span className="flex w-5 shrink-0 items-center justify-center" aria-hidden="true">
                    <FourPointStar
                      size={showProfiler ? 14 : 9}
                      className={showProfiler ? 'text-[#F2ECE1]' : 'text-[#D8D2C6]/35'}
                    />
                  </span>
                  <span className="font-umbra-menu flex-1 text-[1.48rem] tracking-[0.04em] text-[#EAE4D8] whitespace-nowrap">
                    Profiler
                  </span>
                  <span
                    className={`font-umbra-ink-caps text-[0.82rem] tracking-[0.14em] whitespace-nowrap ${
                      showProfiler ? 'text-[#EAE4D8]/95' : 'text-[#D8D2C6]/45'
                    }`}
                  >
                    {showProfiler ? 'Visible' : 'Oculto'}
                  </span>
                </button>
              </section>

              <nav aria-label="Volver al menú" className="mt-9 flex w-full justify-center">
                <button
                  type="button"
                  disabled={transitioning}
                  onClick={() => {
                    onInteractAudio();
                    onBackToMenu();
                  }}
                  className="group flex min-h-[52px] items-center justify-center gap-3 px-6 focus-visible:outline focus-visible:outline-1 focus-visible:outline-[#E6E0D4]/55 disabled:opacity-70"
                >
                  <FourPointStar
                    size={11}
                    className="shrink-0 text-[#EAE4D8]/90 transition-transform duration-150 group-active:scale-125"
                  />
                  <span className="font-umbra-menu text-[clamp(1.55rem,5.8vw,1.88rem)] font-medium leading-none tracking-[0.06em] text-[#EAE4D8] group-hover:text-white whitespace-nowrap">
                    Volver
                  </span>
                  <FourPointStar
                    size={11}
                    className="shrink-0 text-[#EAE4D8]/90 transition-transform duration-150 group-active:scale-125"
                  />
                </button>
              </nav>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
