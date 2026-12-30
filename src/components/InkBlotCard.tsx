// Tarjeta de mutación con papel negro rasgado, sellos de Doctrina y tipografía gótica.

import { useEffect, useRef, useState } from 'react';
import { DOCTRINE_META, type MutationDef, type MutationId } from '../game/mutations';

interface InkBlotCardProps {
  mutation: MutationDef;
  currentLevel: number;
  seed: number;
  index: number;
  selected: boolean;
  dimmed: boolean;
  disabled: boolean;
  onSelect: (id: MutationId) => void;
}

const CARD_BLOOD_URL = '/assets/ui/card_blood.png';
const CARD_INK_URL = '/assets/ui/card_ink.png';
const CARD_FRAME_URL = '/assets/ui/card_frame.png';

const MUTATION_ICON_URLS: Record<MutationId, string> = {
  abyssal_tongues: '/assets/ui/icon_abyssal_tongues.png',
  spindle_legs: '/assets/ui/icon_spindle_legs.png',
  frenzy_spasm: '/assets/ui/icon_frenzy_spasm.png',
  chain_bolt: '/assets/ui/icon_chain_bolt.png',
  neural_strike: '/assets/ui/icon_neural_strike.png',
  shadow_pulse: '/assets/ui/icon_shadow_pulse.png',
  saw_orbit: '/assets/ui/icon_saw_orbit.png',
  rib_eruption: '/assets/ui/icon_rib_eruption.png',
  abyss_maw: '/assets/ui/icon_abyss_maw.png',
  ink_vortex: '/assets/ui/icon_ink_vortex.png',
  sentinel_eye: '/assets/ui/icon_sentinel_eye.png',
  twin_echo: '/assets/ui/icon_twin_echo.png',
  seeker_larvae: '/assets/ui/icon_seeker_larvae.png',
  blood_pact: '',
  bone_reach: '',
  void_tempo: '',
  storm_edge: '',
  bagua_wheel: '/assets/ui/bagua_lv4.png',
};

export function drawMutationIcon(canvas: HTMLCanvasElement, id: MutationId): void {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  ctx.clearRect(0, 0, 14, 14);
  ctx.fillStyle = '#EAE4D8';

  const px = (x: number, y: number, w = 1, h = 1) => {
    ctx.fillRect(x, y, w, h);
  };

  if (id === 'abyssal_tongues') {
    px(1, 4, 3, 6);
    px(2, 3, 2, 1);
    px(2, 10, 2, 1);
    px(4, 6, 8, 2);
    px(11, 5, 2, 4);
    px(4, 5, 2, 1);
    px(6, 3, 2, 2);
    px(8, 1, 3, 2);
    px(11, 1, 2, 2);
    px(4, 8, 2, 1);
    px(6, 9, 2, 2);
    px(8, 11, 3, 2);
    px(11, 11, 2, 2);
  } else if (id === 'spindle_legs') {
    px(5, 5, 4, 3);
    px(3, 3, 2, 1);
    px(1, 1, 2, 2);
    px(9, 3, 2, 1);
    px(11, 1, 2, 2);
    px(3, 8, 2, 1);
    px(1, 9, 2, 3);
    px(9, 8, 2, 1);
    px(11, 9, 2, 3);
  } else if (id === 'frenzy_spasm') {
    px(4, 4, 6, 6);
    ctx.clearRect(5, 5, 4, 4);
    px(6, 6, 2, 2);
    px(6, 0, 2, 3);
    px(6, 11, 2, 3);
    px(0, 6, 3, 2);
    px(11, 6, 3, 2);
    px(1, 1, 2, 2);
    px(11, 1, 2, 2);
    px(1, 11, 2, 2);
    px(11, 11, 2, 2);
  } else if (id === 'chain_bolt') {
    px(1, 10, 2, 2);
    px(11, 2, 2, 2);
    px(2, 8, 2, 2);
    px(3, 6, 3, 2);
    px(5, 5, 3, 2);
    px(7, 6, 2, 2);
    px(8, 4, 2, 2);
    px(9, 2, 2, 3);
    px(6, 1, 2, 2);
    px(7, 9, 2, 2);
  } else if (id === 'neural_strike') {
    px(6, 0, 2, 3);
    px(5, 3, 2, 3);
    px(7, 5, 2, 3);
    px(6, 8, 2, 3);
    px(3, 4, 2, 1);
    px(9, 6, 2, 1);
    px(4, 11, 6, 2);
    px(2, 12, 2, 1);
    px(10, 12, 2, 1);
  } else if (id === 'shadow_pulse') {
    px(5, 5, 4, 4);
    px(4, 1, 6, 2);
    px(4, 11, 6, 2);
    px(1, 4, 2, 6);
    px(11, 4, 2, 6);
    px(2, 2, 2, 2);
    px(10, 2, 2, 2);
    px(2, 10, 2, 2);
    px(10, 10, 2, 2);
  } else if (id === 'saw_orbit') {
    px(5, 5, 4, 4);
    px(9, 2, 3, 3);
    px(7, 2, 2, 1);
    px(6, 3, 1, 1);
    px(2, 9, 3, 3);
    px(5, 11, 2, 1);
    px(7, 10, 1, 1);
  } else if (id === 'rib_eruption') {
    px(1, 11, 12, 2);
    px(2, 6, 2, 5);
    px(3, 4, 1, 2);
    px(6, 2, 2, 9);
    px(7, 1, 1, 2);
    px(10, 5, 2, 6);
    px(10, 3, 1, 2);
  } else if (id === 'abyss_maw') {
    px(2, 2, 3, 2);
    px(5, 1, 4, 2);
    px(9, 2, 3, 2);
    px(4, 3, 1, 2);
    px(7, 3, 1, 3);
    px(10, 4, 1, 1);
    px(2, 10, 3, 2);
    px(5, 11, 4, 2);
    px(9, 10, 3, 2);
    px(3, 9, 1, 1);
    px(6, 8, 1, 3);
    px(9, 9, 1, 1);
    px(1, 4, 1, 1);
    px(12, 9, 1, 1);
  } else if (id === 'ink_vortex') {
    px(3, 1, 7, 1);
    px(10, 2, 2, 3);
    px(11, 5, 1, 5);
    px(8, 10, 3, 2);
    px(3, 11, 5, 1);
    px(1, 7, 2, 4);
    px(2, 4, 1, 3);
    px(4, 3, 5, 1);
    px(8, 4, 1, 4);
    px(5, 7, 3, 2);
    px(4, 5, 1, 2);
  } else if (id === 'sentinel_eye') {
    px(4, 3, 6, 1);
    px(2, 4, 10, 1);
    px(1, 5, 12, 4);
    px(2, 9, 10, 1);
    px(4, 10, 6, 1);
    ctx.clearRect(6, 5, 2, 4);
    px(6, 12, 2, 1);
  } else if (id === 'twin_echo') {
    px(2, 5, 5, 5);
    px(3, 4, 3, 1);
    px(1, 10, 2, 2);
    px(6, 10, 2, 2);
    px(8, 3, 4, 4);
    px(7, 2, 2, 1);
    px(12, 7, 1, 2);
    px(8, 8, 1, 1);
    px(10, 8, 1, 1);
  } else if (id === 'seeker_larvae') {
    px(2, 2, 3, 3);
    px(5, 4, 2, 2);
    px(7, 5, 2, 1);
    px(9, 4, 1, 1);
    px(4, 9, 3, 3);
    px(7, 10, 2, 2);
    px(9, 9, 2, 1);
    px(11, 8, 1, 1);
  } else if (id === 'blood_pact') {
    // Gota ritual de Sangre atravesada por una aguja
    px(6, 1, 2, 2);
    px(5, 3, 4, 2);
    px(4, 5, 6, 3);
    px(3, 8, 8, 2);
    px(4, 10, 6, 2);
    px(5, 12, 4, 1);
    ctx.clearRect(6, 7, 2, 2);
    px(1, 7, 2, 1);
    px(11, 7, 2, 1);
    px(6, 7, 2, 1);
  } else if (id === 'bone_reach') {
    // Hueso/diamante expansivo de alcance
    px(6, 1, 2, 2);
    px(6, 11, 2, 2);
    px(1, 6, 2, 2);
    px(11, 6, 2, 2);
    px(5, 3, 4, 1);
    px(5, 10, 4, 1);
    px(3, 5, 1, 4);
    px(10, 5, 1, 4);
    px(6, 5, 2, 4);
    px(5, 6, 4, 2);
  } else if (id === 'void_tempo') {
    // Reloj de arena del Vacío (CDR)
    px(3, 1, 8, 2);
    px(3, 11, 8, 2);
    px(4, 3, 6, 2);
    px(5, 5, 4, 1);
    px(6, 6, 2, 2);
    px(5, 8, 4, 1);
    px(4, 9, 6, 2);
    ctx.clearRect(5, 3, 4, 1);
    ctx.clearRect(5, 10, 4, 1);
  } else if (id === 'storm_edge') {
    // Filo / chispa crítica de Tormenta
    px(7, 1, 2, 3);
    px(5, 3, 4, 2);
    px(3, 5, 5, 2);
    px(6, 7, 5, 2);
    px(5, 9, 4, 2);
    px(4, 11, 2, 2);
    px(10, 2, 2, 2);
    px(2, 10, 2, 2);
  } else if (id === 'bagua_wheel') {
    // Sello octogonal Bagua
    px(4, 1, 6, 1);
    px(4, 12, 6, 1);
    px(1, 4, 1, 6);
    px(12, 4, 1, 6);
    px(2, 2, 2, 1);
    px(10, 2, 2, 1);
    px(2, 11, 2, 1);
    px(10, 11, 2, 1);
    px(5, 4, 4, 1);
    px(5, 9, 4, 1);
    px(4, 5, 1, 4);
    px(9, 5, 1, 4);
  }
}

export function InkBlotCard({
  mutation,
  currentLevel,
  seed,
  index,
  selected,
  dimmed,
  disabled,
  onSelect,
}: InkBlotCardProps) {
  const [slabFailed, setSlabFailed] = useState(false);
  const [frameFailed, setFrameFailed] = useState(false);
  const [sigilFailed, setSigilFailed] = useState(false);

  const doctrine = DOCTRINE_META[mutation.doctrine];
  const isBlood = mutation.doctrine === 'sangre';
  const isUpgrade = currentLevel > 0;
  const slabUrl = isBlood ? CARD_BLOOD_URL : CARD_INK_URL;
  // Ligera variación orgánica de inclinación por semilla para look analógico de papel colocado a mano
  const tiltDeg = ((seed % 7) - 3) * 0.22;

  const pips = [];
  for (let p = 0; p < mutation.maxLevel; p++) {
    const filled = p < currentLevel;
    const next = p === currentLevel;
    pips.push(
      <span
        key={p}
        className={`inline-block h-[6px] w-[6px] rotate-45 transition-colors ${
          filled
            ? isBlood
              ? 'bg-[#B3282E]'
              : 'bg-[#EAE4D8]'
            : next
              ? isBlood
                ? 'border border-[#C94449] bg-[#9E2126]/30'
                : 'border border-[#FAF7F4]/90 bg-[#D8D2C6]/20'
              : 'bg-[#D8D2C6]/18'
        }`}
      />
    );
  }

  return (
    <button
      type="button"
      disabled={disabled}
      onClick={() => onSelect(mutation.id)}
      style={{
        animationDelay: `${index * 60}ms`,
        transform: selected
          ? 'scale(1.03)'
          : dimmed
            ? 'scale(0.95)'
            : `rotate(${tiltDeg}deg)`,
      }}
      className={`ink-blot-enter group relative flex w-full min-h-[122px] items-center overflow-visible text-left text-[#EAE4D8] transition-[transform,opacity] duration-150 focus:outline-none focus-visible:ring-1 focus-visible:ring-[#EAE4D8]/80 active:scale-[0.97] ${
        dimmed ? 'opacity-0' : 'opacity-100'
      }`}
    >
      {/* Fondo de papel negro rasgado real (con trazo carmesí en Doctrina de Sangre) */}
      {!slabFailed ? (
        <img
          src={slabUrl}
          alt=""
          referrerPolicy="no-referrer"
          aria-hidden="true"
          onError={() => setSlabFailed(true)}
          className="pointer-events-none absolute -inset-x-3 -inset-y-2.5 h-[calc(100%+20px)] w-[calc(100%+24px)] object-fill select-none"
        />
      ) : (
        <div
          aria-hidden="true"
          className={`pointer-events-none absolute inset-0 bg-[#0B0B0D] ${
            isBlood ? 'border border-[#9E2126]/65' : 'border border-[#D8D2C6]/35'
          }`}
        />
      )}

      {/* Marco fino de pincel seco hueso (destacado en mejoras equipadas o al pulsar) */}
      {!frameFailed && (selected || (!isBlood && isUpgrade)) && (
        <img
          src={CARD_FRAME_URL}
          alt=""
          referrerPolicy="no-referrer"
          aria-hidden="true"
          onError={() => setFrameFailed(true)}
          className={`pointer-events-none absolute -inset-x-2 -inset-y-1.5 h-[calc(100%+12px)] w-[calc(100%+16px)] object-fill transition-opacity duration-150 select-none ${
            selected ? 'opacity-95' : 'opacity-45'
          }`}
        />
      )}

      {/* Destello sutil en el borde cuando la carta se elige */}
      {selected && (
        <span
          aria-hidden="true"
          className={`pointer-events-none absolute inset-1 border transition-opacity ${
            isBlood ? 'border-[#C94449]/70' : 'border-[#FAF7F4]/55'
          }`}
        />
      )}

      {/* Contenido de la carta con aire generoso (esquiva el trazo rojo de la izquierda en Sangre) */}
      <div
        className={`relative z-10 flex w-full items-center gap-3.5 py-3.5 pr-6 ${
          isBlood ? 'pl-11' : 'pl-6'
        }`}
      >
        <div className="relative flex h-12 w-12 shrink-0 items-center justify-center">
          <MutationIcon id={mutation.id} className="h-11 w-11" />
        </div>

        <div className="min-w-0 flex-1">
          {/* Etiqueta superior sin cápsula (cero pills): categoría · Doctrina | estado */}
          <div className="flex items-center justify-between gap-2 text-[10px] tracking-[0.12em]">
            <span className="flex min-w-0 items-center gap-1.5 whitespace-nowrap">
              {!sigilFailed && (
                <img
                  src={doctrine.sigilUrl}
                  alt=""
                  referrerPolicy="no-referrer"
                  aria-hidden="true"
                  onError={() => setSigilFailed(true)}
                  className="h-3.5 w-3.5 shrink-0 object-contain opacity-90"
                />
              )}
              <span
                className="truncate uppercase"
                style={{ color: isBlood ? '#C95A5E' : '#C7C1B6' }}
              >
                {mutation.category === 'active' ? 'Activa' : 'Pasiva'} · {doctrine.label}
              </span>
            </span>

            <span
              className={`shrink-0 whitespace-nowrap font-mono text-[9px] tabular-nums tracking-[0.06em] ${
                isUpgrade ? 'text-[#FAF7F4]/90' : 'text-[#D8D2C6]/65'
              }`}
            >
              {isUpgrade ? `Nv. ${currentLevel}→${currentLevel + 1}` : 'Nueva'}
            </span>
          </div>

          <h3 className="font-umbra-caps mt-1 truncate text-[16px] font-medium leading-tight tracking-[0.04em] text-[#F2ECE1]">
            {mutation.name}
          </h3>

          <p className="mt-1 line-clamp-2 text-[11.5px] leading-[1.35] text-[#D8D2C6]/82">
            {mutation.desc}
          </p>

          {/* Indicadores de nivel en rombos afilados */}
          <div
            className="mt-2 flex items-center gap-1.5"
            aria-label={`Nivel ${currentLevel + 1} de ${mutation.maxLevel}`}
          >
            {pips}
          </div>
        </div>
      </div>
    </button>
  );
}

interface MutationIconProps {
  id: MutationId;
  className?: string;
}

export function MutationIcon({ id, className = 'h-4 w-4' }: MutationIconProps) {
  const ref = useRef<HTMLCanvasElement | null>(null);
  const [imgFailed, setImgFailed] = useState(false);
  const iconUrl = MUTATION_ICON_URLS[id];

  useEffect(() => {
    setImgFailed(false);
  }, [id]);

  useEffect(() => {
    if ((!iconUrl || imgFailed) && ref.current) {
      drawMutationIcon(ref.current, id);
    }
  }, [id, iconUrl, imgFailed]);

  if (iconUrl && !imgFailed) {
    return (
      <img
        src={iconUrl}
        alt=""
        referrerPolicy="no-referrer"
        aria-hidden="true"
        onError={() => setImgFailed(true)}
        className={`block shrink-0 object-contain select-none ${
          id === 'bagua_wheel' ? 'invert opacity-92' : ''
        } ${className}`}
      />
    );
  }

  return (
    <canvas
      ref={ref}
      width={14}
      height={14}
      aria-hidden="true"
      className={`block shrink-0 [image-rendering:pixelated] ${className}`}
    />
  );
}
