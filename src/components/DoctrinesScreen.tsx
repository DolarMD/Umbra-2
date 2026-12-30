// Códice de Doctrinas en dos actos:
// 1. Portada con la catedral ladeada y los 4 sellos sobre el vacío negro.
// 2. Al elegir una doctrina, se eleva el telón negro dejando asomar su arte
//    superior, con salto directo entre los 4 sellos e iconos en fila.

import { useEffect, useMemo, useState } from 'react';
import {
  DOCTRINE_META,
  MUTATION_DEFS,
  type DoctrineId,
  type MutationId,
} from '../game/mutations';
import { MutationIcon } from './InkBlotCard';

interface DoctrinesScreenProps {
  transitioning: boolean;
  onBackToMenu: () => void;
  onInteractAudio: () => void;
}

interface DoctrinePageConfig {
  id: DoctrineId;
  bgUrl: string;
  peekPosition: string;
}

const DOCTRINE_ORDER: readonly DoctrineId[] = ['sangre', 'hueso', 'vacio', 'tormenta'];

const CATHEDRAL_BG_URL = '/assets/aistudio/288188325_1798467115694516_db282582.jpg';
const ACTIVE_STROKE_URL = '/assets/aistudio/945791870_1798490055387222_e7a173ce.png';
const HEADER_STROKE_URL = '/assets/aistudio/239601151_1798490094058741_868cdfe6.png';
const DIVIDER_IMG_URL = '/assets/aistudio/878389401_1798468731924028_e1db5501.png';
const CARD_BLOOD_URL = '/assets/ui/card_blood.png';
const CARD_INK_URL = '/assets/ui/card_ink.png';
const CARD_FRAME_URL = '/assets/ui/card_frame.png';

const DOCTRINE_PAGES: Record<DoctrineId, DoctrinePageConfig> = {
  sangre: {
    id: 'sangre',
    bgUrl: '/assets/aistudio/72634522_1798489646961588_f6a1cae8.jpg',
    peekPosition: '50% 14%',
  },
  hueso: {
    id: 'hueso',
    bgUrl: '/assets/aistudio/149061504_1798489708712232_e9b9415c.jpg',
    peekPosition: '50% 8%',
  },
  vacio: {
    id: 'vacio',
    bgUrl: '/assets/aistudio/990934594_1798489740224462_c74534a1.jpg',
    peekPosition: '50% 10%',
  },
  tormenta: {
    id: 'tormenta',
    bgUrl: '/assets/aistudio/1058585264_1798489958220625_16772cc1.jpg',
    peekPosition: '50% 26%',
  },
};

// Misma máscara selectiva de tinta rasgada que el menú principal del arco torii
const SELECTIVE_MASK_STYLE: React.CSSProperties = {
  maskImage:
    'linear-gradient(to bottom, transparent 0%, transparent 34%, rgba(0,0,0,0.82) 52%, rgba(0,0,0,1) 74%, rgba(0,0,0,0.48) 100%)',
  WebkitMaskImage:
    'linear-gradient(to bottom, transparent 0%, transparent 34%, rgba(0,0,0,0.82) 52%, rgba(0,0,0,1) 74%, rgba(0,0,0,0.48) 100%)',
};

const BLOOD_TINT_FILTER = 'sepia(1) hue-rotate(-48deg) saturate(4.2) brightness(0.76)';

function FourPointStar({ size = 10, className = '' }: { size?: number; className?: string }) {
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

const INK_BLOT_URLS: Record<DoctrineId, string> = {
  sangre: '/assets/aistudio/917488451_1798491832910965_256e4813.png',
  hueso: '/assets/aistudio/430136052_1798491913342507_e3e4abbf.png',
  vacio: '/assets/aistudio/12102123_1798491807843787_3cd4ff03.png',
  tormenta: '/assets/aistudio/314141553_1798492040452387_66702004.png',
};

function InkStampBlot({ id, active }: { id: DoctrineId; active: boolean }) {
  return (
    <img
      src={INK_BLOT_URLS[id]}
      alt=""
      aria-hidden="true"
      decoding="async"
      referrerPolicy="no-referrer"
      className={`pointer-events-none absolute left-1/2 top-1/2 h-[112px] w-[112px] max-w-none -translate-x-1/2 -translate-y-[53%] object-contain transition-opacity duration-200 select-none ${
        active ? 'opacity-[0.96]' : 'opacity-[0.78]'
      }`}
    />
  );
}

export function DoctrinesScreen({
  transitioning,
  onBackToMenu,
  onInteractAudio,
}: DoctrinesScreenProps) {
  const [activeDoctrine, setActiveDoctrine] = useState<DoctrineId | null>(null);
  const [selectedMutationId, setSelectedMutationId] = useState<MutationId | null>(null);
  const [dividerFailed, setDividerFailed] = useState(false);
  const [slabFailed, setSlabFailed] = useState(false);
  const [frameFailed, setFrameFailed] = useState(false);

  const isOpen = activeDoctrine !== null;
  const activeMeta = activeDoctrine ? DOCTRINE_META[activeDoctrine] : null;
  const activePage = activeDoctrine ? DOCTRINE_PAGES[activeDoctrine] : null;
  const isBlood = activeDoctrine === 'sangre';
  const currentBgUrl = activePage ? activePage.bgUrl : CATHEDRAL_BG_URL;
  const [prevBgUrl, setPrevBgUrl] = useState<string | null>(null);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setPrevBgUrl(null);
    }, 380);
    return () => window.clearTimeout(timer);
  }, [currentBgUrl]);

  const queueBgCrossfade = (nextUrl: string) => {
    if (nextUrl !== currentBgUrl) {
      setPrevBgUrl(currentBgUrl);
    }
  };

  const mutations = useMemo(
    () => (activeDoctrine ? MUTATION_DEFS.filter((def) => def.doctrine === activeDoctrine) : []),
    [activeDoctrine]
  );

  const selectedMutation = useMemo(
    () => mutations.find((m) => m.id === selectedMutationId) ?? null,
    [mutations, selectedMutationId]
  );

  const handleSelectDoctrine = (id: DoctrineId) => {
    onInteractAudio();
    if (activeDoctrine === id) {
      // Volver a tocar el sello activo recoge el telón hacia la catedral
      queueBgCrossfade(CATHEDRAL_BG_URL);
      setActiveDoctrine(null);
      setSelectedMutationId(null);
      return;
    }
    queueBgCrossfade(DOCTRINE_PAGES[id].bgUrl);
    setActiveDoctrine(id);
    setSelectedMutationId(null);
  };

  const handleCloseSheet = () => {
    onInteractAudio();
    queueBgCrossfade(CATHEDRAL_BG_URL);
    setActiveDoctrine(null);
    setSelectedMutationId(null);
  };

  const handleTopBack = () => {
    onInteractAudio();
    if (isOpen) {
      queueBgCrossfade(CATHEDRAL_BG_URL);
      setActiveDoctrine(null);
      setSelectedMutationId(null);
      return;
    }
    onBackToMenu();
  };

  const handleSelectMutation = (id: MutationId) => {
    onInteractAudio();
    setSelectedMutationId((prev) => (prev === id ? null : id));
  };

  return (
    <div
      onPointerDown={onInteractAudio}
      className="fixed inset-0 z-30 flex items-stretch justify-center overflow-hidden bg-[#060607] text-[#EAE4D8]"
    >
      {/* Filtro SVG de desplazamiento orgánico coherente con el arco torii */}
      <svg width="0" height="0" className="pointer-events-none absolute" aria-hidden="true">
        <defs>
          <filter
            id="umbra-doctrines-displace"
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

      {/* Lienzo vertical 9:16 */}
      <div className="relative h-full w-full max-w-[560px] overflow-hidden bg-[#060607]">
        {/* Fondo optimizado con fundido cruzado suave (saliente bajo entrante) y filtro SVG cacheado */}
        <div className="pointer-events-none absolute inset-0 overflow-hidden">
          <div className="menu-bg-drift absolute inset-0">
            <div className="absolute inset-0">
              {prevBgUrl && (
                <img
                  src={prevBgUrl}
                  alt=""
                  aria-hidden="true"
                  referrerPolicy="no-referrer"
                  className="pointer-events-none absolute inset-0 h-full w-full object-cover object-top brightness-[0.92] contrast-[1.06]"
                />
              )}
              <img
                key={`base-${activeDoctrine ?? 'cathedral'}`}
                src={currentBgUrl}
                alt=""
                aria-hidden="true"
                referrerPolicy="no-referrer"
                className={`pointer-events-none absolute inset-0 h-full w-full object-cover object-top ${
                  prevBgUrl ? 'bg-fade-in' : ''
                } ${
                  isOpen ? 'brightness-[0.95] contrast-[1.06]' : 'brightness-[0.9] contrast-[1.08]'
                }`}
              />
            </div>
            <div
              className="absolute inset-0 scale-[1.04]"
              style={{
                ...SELECTIVE_MASK_STYLE,
                filter: isOpen
                  ? 'url(#umbra-doctrines-displace) contrast(1.22) brightness(0.9)'
                  : 'url(#umbra-doctrines-displace) contrast(1.4) brightness(0.64)',
                contain: 'paint',
              }}
            >
              <img
                key={`raw-${activeDoctrine ?? 'cathedral'}`}
                src={currentBgUrl}
                alt=""
                aria-hidden="true"
                referrerPolicy="no-referrer"
                className="pointer-events-none absolute inset-0 h-full w-full object-cover object-top"
              />
            </div>
          </div>

          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0"
            style={{
              background: isOpen
                ? 'linear-gradient(to bottom, transparent 0%, transparent 48%, rgba(6,6,7,0.18) 64%, rgba(6,6,7,0.52) 86%, rgba(6,6,7,0.72) 100%)'
                : 'linear-gradient(to bottom, rgba(6,6,7,0.06) 0%, rgba(6,6,7,0.04) 36%, rgba(6,6,7,0.46) 52%, rgba(6,6,7,0.86) 68%, rgba(6,6,7,0.96) 86%, rgba(6,6,7,0.99) 100%)',
            }}
          />
        </div>

        {/* Degradados laterales en pantallas anchas */}
        <div
          aria-hidden="true"
          className="pointer-events-none hidden sm:block absolute inset-y-0 left-0 z-10 w-20 bg-gradient-to-r from-[#060607] to-transparent"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none hidden sm:block absolute inset-y-0 right-0 z-10 w-20 bg-gradient-to-l from-[#060607] to-transparent"
        />

        {/* Barra superior mínima en tinta oscura sobre el papel hueso */}
        <header className="absolute inset-x-0 top-0 z-30 flex items-center justify-between px-5 pt-[max(0.85rem,env(safe-area-inset-top))]">
          <button
            type="button"
            disabled={transitioning}
            onClick={handleTopBack}
            aria-label={isOpen ? 'Cerrar doctrina y volver a la catedral' : 'Volver al menú principal'}
            className="flex min-h-[44px] items-center gap-2 pr-3 font-umbra-ink-caps text-[12px] tracking-[0.16em] text-[#171615] transition-opacity duration-150 focus-visible:outline focus-visible:outline-1 focus-visible:outline-[#171615]/60 active:opacity-55 disabled:opacity-40"
          >
            <FourPointStar size={9} className="shrink-0 text-[#171615]" />
            <span>{isOpen ? 'Catedral' : 'Volver'}</span>
          </button>

          <span className="font-umbra-ink-caps text-[11px] tracking-[0.22em] text-[#171615]/84 uppercase select-none">
            {isOpen && activeMeta ? activeMeta.label : 'Doctrinas'}
          </span>
        </header>

        {/* Área táctil superior invisible para volver a la catedral tocando la ilustración */}
        {isOpen && (
          <button
            type="button"
            onClick={handleCloseSheet}
            aria-label="Cerrar detalle de doctrina"
            className="absolute inset-x-0 top-0 z-20 h-[42dvh] cursor-pointer bg-transparent focus:outline-none"
          />
        )}

        {/* ACTO 1: Portada con título y los 4 sellos sobre el vacío negro bajo la catedral */}
        <div
          className={`absolute inset-x-0 bottom-0 z-10 flex flex-col items-center px-6 pb-[max(2.1rem,env(safe-area-inset-bottom))] transition-[opacity,transform] duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] ${
            isOpen ? 'pointer-events-none translate-y-6 opacity-0' : 'translate-y-0 opacity-100'
          }`}
        >
          <div className="mb-7 flex w-full flex-col items-center text-center">
            <h1 className="font-umbra-menu text-[clamp(2.35rem,9vw,3rem)] font-normal leading-none tracking-[0.06em] text-[#EAE4D8] [text-shadow:0_4px_24px_rgba(0,0,0,0.95)]">
              Doctrinas
            </h1>

            {!dividerFailed ? (
              <div
                className="relative -mt-0.5 aspect-[16/3.2] w-[min(76%,268px)] overflow-visible"
                aria-hidden="true"
              >
                <img
                  src={DIVIDER_IMG_URL}
                  alt=""
                  referrerPolicy="no-referrer"
                  onError={() => setDividerFailed(true)}
                  className="pointer-events-none absolute inset-0 h-full w-full object-cover object-center opacity-88 brightness-[1.06] contrast-[1.1]"
                />
              </div>
            ) : (
              <div className="my-3 h-px w-[60%] bg-gradient-to-r from-transparent via-[#D8D2C6]/50 to-transparent" />
            )}
          </div>

          <nav
            aria-label="Las cuatro doctrinas"
            className="grid w-full max-w-[380px] grid-cols-4 items-end gap-2"
          >
            {DOCTRINE_ORDER.map((id) => {
              const meta = DOCTRINE_META[id];
              const isSangre = id === 'sangre';
              return (
                <button
                  key={id}
                  type="button"
                  disabled={transitioning}
                  onClick={() => handleSelectDoctrine(id)}
                  className="group flex min-h-[78px] flex-col items-center justify-end gap-2 pb-1 transition-transform duration-150 focus-visible:outline focus-visible:outline-1 focus-visible:outline-[#EAE4D8]/55 active:scale-92"
                >
                  <img
                    src={meta.sigilUrl}
                    alt=""
                    aria-hidden="true"
                    referrerPolicy="no-referrer"
                    className={`h-12 w-12 object-contain select-none ${
                      isSangre
                        ? 'drop-shadow-[0_0_14px_rgba(158,33,38,0.42)]'
                        : 'drop-shadow-[0_4px_14px_rgba(0,0,0,0.95)]'
                    }`}
                  />
                  <span
                    className="font-umbra-ink-caps text-[10.5px] leading-none tracking-[0.13em] whitespace-nowrap [text-shadow:0_2px_10px_rgba(0,0,0,0.95)]"
                    style={{ color: isSangre ? '#D24A4F' : '#EAE4D8' }}
                  >
                    {meta.label}
                  </span>
                </button>
              );
            })}
          </nav>
        </div>

        {/* ACTO 2: Contenido flotando sobre la tinta natural de la propia ilustración (sin bloque negro) */}
        <section
          aria-hidden={!isOpen}
          aria-label={activeMeta ? `Códice de ${activeMeta.label}` : 'Códice de doctrina'}
          className={`absolute inset-x-0 bottom-0 z-20 flex h-[56dvh] flex-col bg-transparent transition-transform duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] ${
            isOpen ? 'translate-y-0' : 'pointer-events-none translate-y-full'
          }`}
        >

          {/* Barra fija de los 4 sellos para saltar directamente entre doctrinas */}
          <nav
            aria-label="Cambiar de doctrina"
            className="relative z-10 grid shrink-0 grid-cols-4 items-end gap-1 px-4 pt-2 pb-1"
          >
            {DOCTRINE_ORDER.map((id) => {
              const meta = DOCTRINE_META[id];
              const isSelected = id === activeDoctrine;
              const isSangre = id === 'sangre';
              return (
                <button
                  key={id}
                  type="button"
                  aria-pressed={isSelected}
                  onClick={() => handleSelectDoctrine(id)}
                  className={`relative flex min-h-[70px] flex-col items-center justify-end gap-1.5 pb-3 transition-transform duration-200 focus-visible:outline focus-visible:outline-1 focus-visible:outline-[#EAE4D8]/55 active:scale-94 ${
                    isSelected ? 'scale-[1.05]' : 'scale-100'
                  }`}
                >
                  {/* Mancha real de tinta negra sumi-e bajo cada sello */}
                  <InkStampBlot id={id} active={isSelected} />

                  <img
                    src={meta.sigilUrl}
                    alt=""
                    aria-hidden="true"
                    referrerPolicy="no-referrer"
                    className={`relative z-10 h-8 w-8 object-contain transition-opacity duration-200 select-none ${
                      isSelected ? 'opacity-100' : 'opacity-68'
                    } ${
                      isSelected && isSangre
                        ? 'drop-shadow-[0_0_12px_rgba(158,33,38,0.48)]'
                        : 'drop-shadow-[0_2px_8px_rgba(0,0,0,0.9)]'
                    }`}
                  />
                  <span
                    className={`font-umbra-ink-caps relative z-10 text-[9.5px] leading-none tracking-[0.12em] whitespace-nowrap transition-opacity duration-200 ${
                      isSelected ? 'opacity-100' : 'opacity-72'
                    }`}
                    style={{
                      color: isSelected
                        ? isSangre
                          ? '#D24A4F'
                          : '#F2ECE1'
                        : '#D8D2C6',
                    }}
                  >
                    {meta.label}
                  </span>

                  {isSelected && (
                    <img
                      src={ACTIVE_STROKE_URL}
                      alt=""
                      aria-hidden="true"
                      referrerPolicy="no-referrer"
                      className="pointer-events-none absolute -bottom-1 left-1/2 z-20 h-5 w-[86%] -translate-x-1/2 object-contain opacity-95 brightness-[1.22] contrast-[1.16] select-none"
                      style={isSangre ? { filter: BLOOD_TINT_FILTER } : undefined}
                    />
                  )}
                </button>
              );
            })}
          </nav>

          {/* Contenido desplazable solo si crece en el futuro */}
          {activeMeta && activePage && (
            <div
              key={activeDoctrine}
              className="ink-blot-enter flex min-h-0 flex-1 flex-col items-center overflow-y-auto overscroll-y-contain touch-pan-y px-5 pt-2 pb-[max(1.5rem,env(safe-area-inset-bottom))] text-center"
            >
              {/* Título ceremonial con el trazo largo de pincel seco */}
              <div className="relative flex w-full flex-col items-center">
                <img
                  src={HEADER_STROKE_URL}
                  alt=""
                  aria-hidden="true"
                  referrerPolicy="no-referrer"
                  className="pointer-events-none absolute left-1/2 top-5 h-14 w-[78%] max-w-[300px] -translate-x-1/2 -translate-y-1/2 object-contain opacity-24 brightness-[1.2] select-none"
                  style={isBlood ? { filter: BLOOD_TINT_FILTER } : undefined}
                />

                <h2
                  className="font-umbra-menu relative z-10 text-[clamp(2rem,8vw,2.5rem)] font-normal leading-none tracking-[0.06em]"
                  style={{ color: isBlood ? '#E5D3D0' : '#F2ECE1' }}
                >
                  {activeMeta.label}
                </h2>

                {!dividerFailed ? (
                  <div
                    className="relative mt-1.5 aspect-[16/2.4] w-[min(74%,250px)] overflow-visible"
                    aria-hidden="true"
                  >
                    <img
                      src={DIVIDER_IMG_URL}
                      alt=""
                      referrerPolicy="no-referrer"
                      onError={() => setDividerFailed(true)}
                      className="pointer-events-none absolute inset-0 h-full w-full object-cover object-center opacity-76 brightness-[1.06] contrast-[1.1]"
                    />
                  </div>
                ) : (
                  <div className="my-2.5 h-px w-[60%] bg-gradient-to-r from-transparent via-[#D8D2C6]/40 to-transparent" />
                )}
              </div>

              {/* Fila limpia de iconos de mutación (uno al lado del otro, sin rectángulos) */}
              <div
                role="tablist"
                aria-label={`Mutaciones de ${activeMeta.label}`}
                className="mt-3 flex w-full max-w-[380px] flex-wrap items-center justify-center gap-x-4 gap-y-3"
              >
                {mutations.map((mutation) => {
                  const isPicked = selectedMutation?.id === mutation.id;
                  return (
                    <button
                      key={mutation.id}
                      type="button"
                      role="tab"
                      aria-selected={isPicked}
                      aria-label={mutation.name}
                      onClick={() => handleSelectMutation(mutation.id)}
                      className={`relative flex h-14 w-14 flex-col items-center justify-center transition-[opacity,transform] duration-150 focus-visible:outline focus-visible:outline-1 focus-visible:outline-[#EAE4D8]/60 active:scale-92 ${
                        isPicked
                          ? 'scale-110 opacity-100'
                          : selectedMutation
                            ? 'opacity-45'
                            : 'opacity-88'
                      }`}
                    >
                      <MutationIcon
                        id={mutation.id}
                        className={`h-11 w-11 ${
                          isPicked && isBlood
                            ? 'drop-shadow-[0_0_12px_rgba(158,33,38,0.5)]'
                            : 'drop-shadow-[0_3px_10px_rgba(0,0,0,0.95)]'
                        }`}
                      />
                      <span
                        aria-hidden="true"
                        className={`mt-1 h-[5px] w-[5px] rotate-45 transition-opacity duration-150 ${
                          isPicked
                            ? isBlood
                              ? 'bg-[#C94449] opacity-100'
                              : 'bg-[#F2ECE1] opacity-100'
                            : 'bg-[#D8D2C6]/40 opacity-0'
                        }`}
                      />
                    </button>
                  );
                })}
              </div>

              {/* Panel de detalle único: se despliega al tocar un icono */}
              <div className="mt-5 flex w-full max-w-[360px] flex-1 flex-col items-center justify-start">
                {selectedMutation ? (
                  <article
                    key={selectedMutation.id}
                    className="ink-blot-enter relative flex w-full items-center overflow-visible text-left text-[#EAE4D8]"
                  >
                    {!slabFailed ? (
                      <img
                        src={isBlood ? CARD_BLOOD_URL : CARD_INK_URL}
                        alt=""
                        referrerPolicy="no-referrer"
                        aria-hidden="true"
                        onError={() => setSlabFailed(true)}
                        className="pointer-events-none absolute -inset-x-2 -inset-y-2 h-[calc(100%+16px)] w-[calc(100%+16px)] object-fill select-none"
                      />
                    ) : (
                      <div
                        aria-hidden="true"
                        className={`pointer-events-none absolute inset-0 bg-[#0B0B0D] ${
                          isBlood ? 'border border-[#9E2126]/65' : 'border border-[#D8D2C6]/30'
                        }`}
                      />
                    )}

                    {!frameFailed && (
                      <img
                        src={CARD_FRAME_URL}
                        alt=""
                        referrerPolicy="no-referrer"
                        aria-hidden="true"
                        onError={() => setFrameFailed(true)}
                        className="pointer-events-none absolute -inset-x-1.5 -inset-y-1.5 h-[calc(100%+12px)] w-[calc(100%+12px)] object-fill opacity-55 select-none"
                      />
                    )}

                    <div
                      className={`relative z-10 flex w-full items-center gap-3.5 py-4 pr-6 ${
                        isBlood ? 'pl-10' : 'pl-6'
                      }`}
                    >
                      <MutationIcon id={selectedMutation.id} className="h-12 w-12 shrink-0" />

                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-2 text-[9.5px] tracking-[0.14em] uppercase">
                          <span style={{ color: isBlood ? '#C95A5E' : '#C7C1B6' }}>
                            {selectedMutation.category === 'active' ? 'Activa' : 'Pasiva'} ·{' '}
                            {activeMeta.label}
                          </span>
                          <span className="shrink-0 font-mono text-[9px] tabular-nums tracking-[0.06em] text-[#D8D2C6]/62">
                            Tope Nv. {selectedMutation.maxLevel}
                          </span>
                        </div>

                        <h3 className="font-umbra-caps mt-1 text-[16.5px] font-medium leading-tight tracking-[0.04em] text-[#F2ECE1]">
                          {selectedMutation.name}
                        </h3>

                        <p className="mt-1.5 text-[12px] leading-[1.4] text-[#D8D2C6]/86">
                          {selectedMutation.desc}
                        </p>

                        <div
                          className="mt-2.5 flex items-center gap-1.5"
                          aria-label={`Escala de ${selectedMutation.maxLevel} niveles`}
                        >
                          {Array.from({ length: selectedMutation.maxLevel }).map((_, i) => (
                            <span
                              key={i}
                              className={`inline-block h-[5px] w-[5px] rotate-45 ${
                                isBlood ? 'bg-[#B3282E]' : 'bg-[#EAE4D8]/85'
                              }`}
                            />
                          ))}
                        </div>
                      </div>
                    </div>
                  </article>
                ) : null}
              </div>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
