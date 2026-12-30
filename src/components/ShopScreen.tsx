// Pantalla simple de Tienda de Umbra:
// altar sutil arriba con mayor espacio para la tienda, 4 pestañas con pincel seco,
// cuadrícula limpia de iconos y una sola carta rasgada de detalle al tocar un icono.

import { useState } from 'react';
import { DOCTRINE_META, MUTATION_DEFS, type MutationId } from '../game/mutations';
import { MutationIcon } from './InkBlotCard';

interface ShopScreenProps {
  transitioning: boolean;
  totalShards: number;
  onBackToMenu: () => void;
  onInteractAudio: () => void;
}

type ShopTab = 'personaje' | 'mutaciones' | 'reliquias' | 'pactos';

interface ShopItem {
  id: string;
  name: string;
  desc: string;
  meta: string;
  status: string;
  isBlood?: boolean;
  mutationId?: MutationId;
  iconKey?: string;
}

const SHOP_BG_URL = '/assets/aistudio/902987464_1798505694905894_3f632440.jpg';
const SHARD_ICON_URL = '/assets/aistudio/742435497_1798505910526463_e4fa1b28.png';
const ACTIVE_STROKE_URL = '/assets/aistudio/945791870_1798490055387222_e7a173ce.png';
const DIVIDER_IMG_URL = '/assets/aistudio/878389401_1798468731924028_e1db5501.png';
const CARD_INK_URL = '/assets/ui/card_ink.png';
const CARD_BLOOD_URL = '/assets/ui/card_blood.png';
const CARD_FRAME_URL = '/assets/ui/card_frame.png';

const TABS: readonly { id: ShopTab; label: string }[] = [
  { id: 'personaje', label: 'Personaje' },
  { id: 'mutaciones', label: 'Mutaciones' },
  { id: 'reliquias', label: 'Reliquias' },
  { id: 'pactos', label: 'Pactos' },
];

const CHARACTER_ITEMS: readonly ShopItem[] = [
  {
    id: 'base',
    name: 'Tinta original',
    desc: 'Silueta viva con ojo hueso y zarcillos negros.',
    meta: 'Aspecto',
    status: 'Equipada',
    iconKey: 'ink_core',
  },
  {
    id: 'eclipse_eye',
    name: 'Ojo de eclipse',
    desc: 'Mirada en rendija circular inspirada en el Vacío.',
    meta: 'Aspecto',
    status: 'Próximamente',
    iconKey: 'eclipse_eye',
  },
  {
    id: 'cracked_ring',
    name: 'Aro agrietado',
    desc: 'Borde de luz con fisuras de tinta seca.',
    meta: 'Aspecto',
    status: 'Próximamente',
    iconKey: 'cracked_ring',
  },
  {
    id: 'ash_trail',
    name: 'Rastro de ceniza',
    desc: 'Huellas y gotas con salpicaduras alargadas.',
    meta: 'Aspecto',
    status: 'Próximamente',
    iconKey: 'ash_trail',
  },
];

const MUTATION_ITEMS: readonly ShopItem[] = MUTATION_DEFS.map((m) => ({
  id: m.id,
  name: m.name,
  desc: m.desc,
  meta: `${m.category === 'active' ? 'Activa' : 'Pasiva'} · ${DOCTRINE_META[m.doctrine].label}`,
  status: 'En el mazo',
  isBlood: m.doctrine === 'sangre',
  mutationId: m.id,
}));

const RELIC_ITEMS: readonly ShopItem[] = [
  {
    id: 'relic_blood',
    name: 'Cáliz agrietado',
    desc: 'Reliquias rituales que alteran tu partida.',
    meta: 'Reliquia',
    status: 'Próximamente',
    iconKey: 'chalice',
  },
  {
    id: 'relic_bone',
    name: 'Vértebra pálida',
    desc: 'Efectos pasivos acumulables al encontrar reliquias.',
    meta: 'Reliquia',
    status: 'Próximamente',
    iconKey: 'vertebra',
  },
  {
    id: 'relic_void',
    name: 'Lente del abismo',
    desc: 'Objetos raros reservados para los altares.',
    meta: 'Reliquia',
    status: 'Próximamente',
    iconKey: 'lens',
  },
];

const PACT_ITEMS: readonly ShopItem[] = [
  {
    id: 'pact_ring',
    name: 'Radio inicial',
    desc: 'Amplía el aro de luz al comenzar cada partida.',
    meta: 'Mejora',
    status: 'Próximamente',
    iconKey: 'ring_up',
  },
  {
    id: 'pact_speed',
    name: 'Paso ligero',
    desc: 'Aumenta ligeramente la velocidad de la criatura.',
    meta: 'Mejora',
    status: 'Próximamente',
    iconKey: 'stride',
  },
  {
    id: 'pact_magnet',
    name: 'Alcance de presa',
    desc: 'Mejora la captura de luz y restos cercanos.',
    meta: 'Mejora',
    status: 'Próximamente',
    iconKey: 'reach',
  },
  {
    id: 'pact_reroll',
    name: 'Nueva tirada',
    desc: 'Permite cambiar las cartas al subir de nivel.',
    meta: 'Mejora',
    status: 'Próximamente',
    iconKey: 'reroll',
  },
];

function FourPointStar({ size = 9, className = '' }: { size?: number; className?: string }) {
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

function ShopGlyph({ iconKey, className = 'h-9 w-9' }: { iconKey?: string; className?: string }) {
  const strokeProps = {
    fill: 'none',
    stroke: '#EAE4D8',
    strokeWidth: 1.8,
    strokeLinecap: 'round' as const,
    strokeLinejoin: 'round' as const,
  };

  return (
    <svg viewBox="0 0 36 36" aria-hidden="true" className={className}>
      {iconKey === 'ink_core' && (
        <>
          <circle cx="18" cy="18" r="9.5" fill="#EAE4D8" fillOpacity="0.16" stroke="#EAE4D8" strokeWidth="1.8" />
          <path d="M18 11.5 L20.5 18 L18 24.5 L15.5 18 Z" fill="#EAE4D8" />
          <path d="M11 9 C13 11, 14 12, 13 13 M25 9 C23 11, 22 12, 23 13 M18 28 V32" {...strokeProps} />
        </>
      )}
      {iconKey === 'eclipse_eye' && (
        <>
          <circle cx="18" cy="18" r="10.5" {...strokeProps} />
          <path d="M18 9 C15.2 15, 15.2 21, 18 27 C20.8 21, 20.8 15, 18 9 Z" fill="#EAE4D8" />
        </>
      )}
      {iconKey === 'cracked_ring' && (
        <>
          <path d="M10 9 A12 12 0 1 1 8 23" {...strokeProps} />
          <path d="M6 16 L11 18 L8 22 M26 11 L22 14 L25 18" {...strokeProps} />
          <circle cx="18" cy="18" r="2.2" fill="#EAE4D8" />
        </>
      )}
      {iconKey === 'ash_trail' && (
        <>
          <path d="M8 26 C12 20, 17 17, 23 12" {...strokeProps} strokeDasharray="2.5 3.5" />
          <circle cx="26" cy="9" r="3" fill="#EAE4D8" />
          <circle cx="15" cy="14" r="1.6" fill="#EAE4D8" fillOpacity="0.7" />
          <circle cx="22" cy="22" r="1.8" fill="#EAE4D8" fillOpacity="0.55" />
        </>
      )}
      {iconKey === 'chalice' && (
        <>
          <path d="M11 8 H25 L23 18 C22.3 21, 13.7 21, 13 18 Z" {...strokeProps} />
          <path d="M18 20.5 V28 M12.5 28 H23.5" {...strokeProps} />
          <path d="M19 10 L17.5 14.5 L20 16" stroke="#C94449" strokeWidth="1.6" strokeLinecap="round" fill="none" />
        </>
      )}
      {iconKey === 'vertebra' && (
        <>
          <path d="M12 11 C15 8, 21 8, 24 11 L22 16 H14 Z" {...strokeProps} />
          <path d="M13 20 H23 L25 26 C21 28.5, 15 28.5, 11 26 Z" {...strokeProps} />
          <path d="M18 16 V20 M7 18 H12 M24 18 H29" {...strokeProps} />
        </>
      )}
      {iconKey === 'lens' && (
        <>
          <path d="M5 18 C9.5 11, 26.5 11, 31 18 C26.5 25, 9.5 25, 5 18 Z" {...strokeProps} />
          <path d="M18 12.5 L20.4 18 L18 23.5 L15.6 18 Z" fill="#EAE4D8" />
        </>
      )}
      {iconKey === 'ring_up' && (
        <>
          <circle cx="18" cy="18" r="11" {...strokeProps} strokeDasharray="3 3" />
          <circle cx="18" cy="18" r="5" {...strokeProps} />
          <path d="M18 4 V8 M18 28 V32 M4 18 H8 M28 18 H32" {...strokeProps} />
        </>
      )}
      {iconKey === 'stride' && (
        <>
          <path d="M7 26 L16 14 L22 19 L29 9" {...strokeProps} />
          <path d="M23 9 H29 V15" {...strokeProps} />
        </>
      )}
      {iconKey === 'reach' && (
        <>
          <circle cx="18" cy="24" r="3" fill="#EAE4D8" />
          <path d="M18 21 L18 7 M18 13 L10 9 M18 13 L26 9" {...strokeProps} />
          <path d="M8 16 C12 20, 24 20, 28 16" {...strokeProps} opacity="0.65" />
        </>
      )}
      {iconKey === 'reroll' && (
        <>
          <path d="M25 14 A9 9 0 1 0 26.5 20.5" {...strokeProps} />
          <path d="M25 8 V14 H19" {...strokeProps} />
          <path d="M18 14.5 L20 18 L18 21.5 L16 18 Z" fill="#EAE4D8" />
        </>
      )}
    </svg>
  );
}

export function ShopScreen({
  transitioning,
  totalShards,
  onBackToMenu,
  onInteractAudio,
}: ShopScreenProps) {
  const [tab, setTab] = useState<ShopTab>('personaje');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [dividerFailed, setDividerFailed] = useState(false);
  const [slabFailed, setSlabFailed] = useState(false);
  const [frameFailed, setFrameFailed] = useState(false);

  const items: readonly ShopItem[] =
    tab === 'personaje'
      ? CHARACTER_ITEMS
      : tab === 'mutaciones'
        ? MUTATION_ITEMS
        : tab === 'reliquias'
          ? RELIC_ITEMS
          : PACT_ITEMS;

  const selectedItem = items.find((item) => item.id === selectedId) ?? null;

  const handleSelectTab = (next: ShopTab) => {
    onInteractAudio();
    if (next === tab) return;
    setTab(next);
    setSelectedId(null);
  };

  const handleSelectItem = (id: string) => {
    onInteractAudio();
    setSelectedId((prev) => (prev === id ? null : id));
  };

  return (
    <div
      onPointerDown={onInteractAudio}
      className="fixed inset-0 z-30 flex items-stretch justify-center overflow-hidden bg-[#060607] text-[#EAE4D8]"
    >
      {/* Lienzo vertical 9:16 */}
      <div className="relative h-full w-full max-w-[560px] overflow-hidden bg-[#060607]">
        {/* Altar de fondo más compacto arriba para liberar espacio a la tienda */}
        <div className="pointer-events-none absolute inset-0 overflow-hidden">
          <div className="menu-bg-drift absolute inset-0">
            <img
              src={SHOP_BG_URL}
              alt=""
              aria-hidden="true"
              decoding="async"
              referrerPolicy="no-referrer"
              className="pointer-events-none absolute inset-0 h-full w-full object-cover object-[50%_10%] brightness-[0.82] contrast-[1.08]"
            />
          </div>

          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0"
            style={{
              background:
                'linear-gradient(to bottom, rgba(6,6,7,0.12) 0%, rgba(6,6,7,0.16) 18%, rgba(6,6,7,0.68) 32%, rgba(6,6,7,0.92) 48%, rgba(6,6,7,0.97) 72%, rgba(6,6,7,0.995) 100%)',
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

        {/* Barra superior mínima sobre el papel claro */}
        <header className="absolute inset-x-0 top-0 z-30 flex items-center justify-between px-5 pt-[max(0.85rem,env(safe-area-inset-top))]">
          <button
            type="button"
            disabled={transitioning}
            onClick={() => {
              onInteractAudio();
              onBackToMenu();
            }}
            aria-label="Volver al menú principal"
            className="flex min-h-[44px] items-center gap-2 pr-3 font-umbra-ink-caps text-[12px] tracking-[0.16em] text-[#171615] transition-opacity duration-150 focus-visible:outline focus-visible:outline-1 focus-visible:outline-[#171615]/60 active:opacity-55 disabled:opacity-40"
          >
            <FourPointStar size={9} className="shrink-0 text-[#171615]" />
            <span>Volver</span>
          </button>

          <div
            aria-label={`${totalShards} esquirlas`}
            className="flex min-h-[44px] items-center gap-2 pr-1"
          >
            <div className="relative flex h-7 w-[17px] shrink-0 items-center justify-center overflow-visible">
              <img
                src={SHARD_ICON_URL}
                alt=""
                aria-hidden="true"
                referrerPolicy="no-referrer"
                className="h-12 w-12 max-w-none shrink-0 translate-x-[1px] object-contain brightness-[0.16] contrast-[1.55] select-none"
              />
            </div>
            <span className="font-mono text-[15px] font-medium tracking-[0.06em] text-[#171615] tabular-nums">
              {totalShards}
            </span>
          </div>
        </header>

        {/* Cuerpo principal con espacio amplio (~76% de altura) */}
        <div className="relative z-10 flex h-full w-full flex-col items-center px-5 pt-[24dvh] pb-[max(1.25rem,env(safe-area-inset-bottom))]">
          {/* Título + divisor */}
          <div className="flex w-full max-w-[380px] shrink-0 flex-col items-center text-center">
            <h1 className="font-umbra-menu text-[clamp(2.1rem,8.4vw,2.6rem)] font-normal leading-none tracking-[0.06em] text-[#F2ECE1] [text-shadow:0_4px_20px_rgba(0,0,0,0.95)]">
              Tienda
            </h1>

            {!dividerFailed ? (
              <div
                className="relative mt-0.5 aspect-[16/2.1] w-[min(86%,310px)] overflow-visible"
                aria-hidden="true"
              >
                <img
                  src={DIVIDER_IMG_URL}
                  alt=""
                  referrerPolicy="no-referrer"
                  onError={() => setDividerFailed(true)}
                  className="pointer-events-none absolute inset-0 h-full w-full object-cover object-center opacity-78 brightness-[1.06] contrast-[1.1]"
                />
              </div>
            ) : (
              <div className="my-2 h-px w-[78%] bg-gradient-to-r from-transparent via-[#D8D2C6]/45 to-transparent" />
            )}
          </div>

          {/* 4 pestañas simples subrayadas con tu trazo de pincel seco */}
          <nav
            aria-label="Secciones de la tienda"
            className="mt-1.5 grid w-full max-w-[390px] shrink-0 grid-cols-4 items-center gap-1"
          >
            {TABS.map((item) => {
              const isSelected = tab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  aria-pressed={isSelected}
                  onClick={() => handleSelectTab(item.id)}
                  className={`relative flex min-h-[42px] items-center justify-center pb-2 font-umbra-ink-caps text-[10.5px] tracking-[0.11em] whitespace-nowrap transition-opacity duration-150 focus-visible:outline focus-visible:outline-1 focus-visible:outline-[#EAE4D8]/55 active:opacity-75 ${
                    isSelected ? 'text-[#F2ECE1] opacity-100' : 'text-[#D8D2C6] opacity-50'
                  }`}
                >
                  <span>{item.label}</span>
                  {isSelected && (
                    <img
                      src={ACTIVE_STROKE_URL}
                      alt=""
                      aria-hidden="true"
                      referrerPolicy="no-referrer"
                      className="pointer-events-none absolute -bottom-0.5 left-1/2 h-4 w-[90%] -translate-x-1/2 object-contain opacity-92 brightness-[1.22] contrast-[1.16] select-none"
                    />
                  )}
                </button>
              );
            })}
          </nav>

          {/* Cuadrícula limpia de iconos (sin barras horizontales) */}
          <div className="mt-5 flex w-full max-w-[390px] min-h-0 flex-1 flex-col items-center overflow-y-auto overscroll-y-contain touch-pan-y pb-3">
            <div
              key={tab}
              role="tablist"
              aria-label={`Artículos de ${tab}`}
              className="ink-blot-enter grid w-full grid-cols-4 justify-items-center gap-x-2 gap-y-4 px-1 pt-1"
            >
              {items.map((item) => {
                const isPicked = selectedItem?.id === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    role="tab"
                    aria-selected={isPicked}
                    aria-label={item.name}
                    onClick={() => handleSelectItem(item.id)}
                    className={`relative flex h-16 w-16 flex-col items-center justify-center transition-[opacity,transform] duration-150 focus-visible:outline focus-visible:outline-1 focus-visible:outline-[#EAE4D8]/60 active:scale-92 ${
                      isPicked
                        ? 'scale-110 opacity-100'
                        : selectedItem
                          ? 'opacity-46'
                          : 'opacity-90'
                    }`}
                  >
                    {item.mutationId ? (
                      <MutationIcon
                        id={item.mutationId}
                        className={`h-12 w-12 ${
                          isPicked && item.isBlood
                            ? 'drop-shadow-[0_0_12px_rgba(158,33,38,0.5)]'
                            : 'drop-shadow-[0_3px_10px_rgba(0,0,0,0.95)]'
                        }`}
                      />
                    ) : (
                      <ShopGlyph
                        iconKey={item.iconKey}
                        className="h-11 w-11 drop-shadow-[0_3px_10px_rgba(0,0,0,0.95)]"
                      />
                    )}
                    <span
                      aria-hidden="true"
                      className={`mt-1.5 h-[5px] w-[5px] rotate-45 transition-opacity duration-150 ${
                        isPicked
                          ? item.isBlood
                            ? 'bg-[#C94449] opacity-100'
                            : 'bg-[#F2ECE1] opacity-100'
                          : 'bg-[#D8D2C6]/40 opacity-0'
                      }`}
                    />
                  </button>
                );
              })}
            </div>
          </div>

          {/* Carta única de detalle fijada abajo de todo al tocar un icono */}
          {selectedItem && (
            <div className="w-full max-w-[380px] shrink-0 px-2 pt-3 pb-2">
              <article
                key={selectedItem.id}
                className="ink-blot-enter relative flex w-full items-center overflow-visible text-left text-[#EAE4D8]"
              >
                {!slabFailed ? (
                  <img
                    src={selectedItem.isBlood ? CARD_BLOOD_URL : CARD_INK_URL}
                    alt=""
                    aria-hidden="true"
                    referrerPolicy="no-referrer"
                    onError={() => setSlabFailed(true)}
                    className="pointer-events-none absolute -inset-x-2 -inset-y-2 h-[calc(100%+16px)] w-[calc(100%+16px)] object-fill select-none"
                  />
                ) : (
                  <div
                    aria-hidden="true"
                    className={`pointer-events-none absolute inset-0 bg-[#0B0B0D] ${
                      selectedItem.isBlood
                        ? 'border border-[#9E2126]/65'
                        : 'border border-[#D8D2C6]/30'
                    }`}
                  />
                )}

                {!frameFailed && (
                  <img
                    src={CARD_FRAME_URL}
                    alt=""
                    aria-hidden="true"
                    referrerPolicy="no-referrer"
                    onError={() => setFrameFailed(true)}
                    className="pointer-events-none absolute -inset-x-1.5 -inset-y-1.5 h-[calc(100%+12px)] w-[calc(100%+12px)] object-fill opacity-55 select-none"
                  />
                )}

                <div
                  className={`relative z-10 flex w-full items-center gap-3.5 py-4 pr-6 ${
                    selectedItem.isBlood ? 'pl-10' : 'pl-6'
                  }`}
                >
                  <div className="flex h-12 w-12 shrink-0 items-center justify-center">
                    {selectedItem.mutationId ? (
                      <MutationIcon id={selectedItem.mutationId} className="h-11 w-11" />
                    ) : (
                      <ShopGlyph iconKey={selectedItem.iconKey} className="h-10 w-10" />
                    )}
                  </div>

                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2 text-[9.5px] tracking-[0.13em] uppercase">
                      <span style={{ color: selectedItem.isBlood ? '#C95A5E' : '#BFB9AE' }}>
                        {selectedItem.meta}
                      </span>
                      <span
                        className={`shrink-0 font-umbra-ink-caps tracking-[0.1em] ${
                          selectedItem.status === 'Equipada' ||
                          selectedItem.status === 'En el mazo'
                            ? 'text-[#F2ECE1]/90'
                            : 'text-[#D8D2C6]/55'
                        }`}
                      >
                        {selectedItem.status}
                      </span>
                    </div>

                    <h3 className="font-umbra-caps mt-1 text-[16px] font-medium leading-tight tracking-[0.04em] text-[#F2ECE1]">
                      {selectedItem.name}
                    </h3>

                    <p className="mt-1 text-[12px] leading-[1.38] text-[#D8D2C6]/84">
                      {selectedItem.desc}
                    </p>
                  </div>
                </div>
              </article>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
