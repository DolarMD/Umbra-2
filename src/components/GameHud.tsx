// Interfaz en partida de Umbra: barra de progreso, casillas de build, jefe Coloso,
// selección de mutaciones, menú de pausa y pantalla final con assets de pincel seco.

import { Music, Volume2, VolumeX } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type { HudSnapshot } from '../game/gameState';
import {
  DOCTRINE_META,
  MAX_ACTIVE_SLOTS,
  MAX_PASSIVE_SLOTS,
  MUTATION_BY_ID,
  type MutationId,
} from '../game/mutations';
import { HudFlightLayer, type HudFlightHandle } from './HudFlightLayer';
import { InkBlotCard, MutationIcon } from './InkBlotCard';

const BOSS_FRAME_URL = '/assets/ui/boss_frame.png';
const PANEL_FRAME_URL = '/assets/ui/panel_frame.png';
const ICON_PAUSE_URL = '/assets/ui/icon_pause.png';
const SHARD_ICON_URL = '/assets/aistudio/742435497_1798505910526463_e4fa1b28.png';

// Polígono exacto medido sobre el hueco interior del marco PNG del jefe
const BOSS_CAVITY_CLIP =
  'polygon(47.9% 15.0%, 57.2% 16.9%, 62.5% 19.2%, 63.0% 81.2%, 57.2% 83.2%, 47.9% 84.6%, 38.8% 83.2%, 33.2% 81.2%, 33.2% 19.2%, 38.8% 16.9%)';

interface GameHudProps {
  hud: HudSnapshot;
  touched: boolean;
  pickingId: MutationId | null;
  inspectedId: MutationId | null;
  sfxMuted: boolean;
  musicMuted: boolean;
  transitioning: boolean;
  flightRef: React.RefObject<HudFlightHandle | null>;
  onInspect: (id: MutationId | null) => void;
  onPickMutation: (id: MutationId) => void;
  onTogglePause: () => void;
  onResume: () => void;
  onRestart: () => void;
  onReturnToMenu: () => void;
  onToggleMusic: () => void;
  onToggleSfx: () => void;
  onCycleBaguaTest?: () => void;
  onSetDebugZoom?: (zoom: number | null) => void;
  onSetDebugEnemyTarget?: (count: number | null) => void;
  getDebugTestStats?: () => {
    zoom: number;
    zoomOverride: number | null;
    enemies: number;
    enemyTarget: number | null;
    maxEnemies: number;
  } | null;
}

function formatClock(totalSeconds: number): string {
  const sec = Math.max(0, Math.floor(totalSeconds));
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

function PanelShell({
  children,
  crimsonAccent = false,
}: {
  children: React.ReactNode;
  crimsonAccent?: boolean;
}) {
  const [frameFailed, setFrameFailed] = useState(false);

  return (
    <div className="relative w-full max-w-[316px] px-9 py-10 text-center text-[#EAE4D8]">
      {/* Velo mate de tinta bajo el marco rasgado */}
      <div
        aria-hidden="true"
        className={`pointer-events-none absolute inset-x-3 inset-y-4 bg-[#070709]/95 ${
          frameFailed
            ? crimsonAccent
              ? 'border border-[#9E2126]/60'
              : 'border border-[#D8D2C6]/35'
            : ''
        }`}
      />
      {!frameFailed && (
        <img
          src={PANEL_FRAME_URL}
          alt=""
          referrerPolicy="no-referrer"
          aria-hidden="true"
          onError={() => setFrameFailed(true)}
          className="pointer-events-none absolute inset-0 h-full w-full object-fill opacity-88 select-none"
        />
      )}
      <div className="relative z-10 flex flex-col items-center">{children}</div>
    </div>
  );
}

function OrnamentalRule({ crimson = false }: { crimson?: boolean }) {
  return (
    <div className="flex w-full items-center justify-center gap-2.5" aria-hidden="true">
      <div
        className={`h-px flex-1 bg-gradient-to-r from-transparent ${
          crimson ? 'to-[#9E2126]/75' : 'to-[#D8D2C6]/55'
        }`}
      />
      <span
        className={`h-1.5 w-1.5 rotate-45 ${
          crimson ? 'bg-[#9E2126]' : 'bg-[#D8D2C6]/80'
        }`}
      />
      <div
        className={`h-px flex-1 bg-gradient-to-l from-transparent ${
          crimson ? 'to-[#9E2126]/75' : 'to-[#D8D2C6]/55'
        }`}
      />
    </div>
  );
}

export function GameHud({
  hud,
  touched,
  pickingId,
  inspectedId,
  sfxMuted,
  musicMuted,
  transitioning,
  flightRef,
  onInspect,
  onPickMutation,
  onTogglePause,
  onResume,
  onRestart,
  onReturnToMenu,
  onToggleMusic,
  onToggleSfx,
  onCycleBaguaTest,
  onSetDebugZoom,
  onSetDebugEnemyTarget,
  getDebugTestStats,
}: GameHudProps) {
  const [bossFrameFailed, setBossFrameFailed] = useState(false);
  const [pauseIconFailed, setPauseIconFailed] = useState(false);
  const xpTargetRef = useRef<HTMLDivElement | null>(null);
  const shardTargetRef = useRef<HTMLDivElement | null>(null);
  const [enemyDraft, setEnemyDraft] = useState('');
  const [debugStats, setDebugStats] = useState({
    zoom: 0.58,
    zoomOverride: null as number | null,
    enemies: 0,
    enemyTarget: null as number | null,
    maxEnemies: 450,
  });

  const showTestControls =
    hud.phase === 'PLAYING' &&
    !hud.userPaused &&
    Boolean(onSetDebugZoom || onSetDebugEnemyTarget);

  useEffect(() => {
    if (!showTestControls || !getDebugTestStats) return;
    const sync = () => {
      const next = getDebugTestStats();
      if (next) setDebugStats(next);
    };
    sync();
    const id = window.setInterval(sync, 300);
    return () => window.clearInterval(id);
  }, [showTestControls, getDebugTestStats]);

  const progress = Math.min(1, hud.nextThreshold > 0 ? hud.eaten / hud.nextThreshold : 0);
  const bossRatio = Math.max(0, Math.min(1, hud.bossMaxHp > 0 ? hud.bossHp / hud.bossMaxHp : 0));
  const bossPhaseTwo = bossRatio <= 0.5;
  const rankDisplay = hud.mutationRank + 1;
  const showBuildRows = hud.phase === 'PLAYING' || hud.phase === 'MUTATION';

  return (
    <>
      {/* Partículas ligeras GPU/canvas que vuelan hacia la barra de XP y las esquirlas */}
      <HudFlightLayer ref={flightRef} xpTargetRef={xpTargetRef} shardTargetRef={shardTargetRef} />

      {/* Barra mínima de XP pegada al borde superior de la pantalla */}
      <div
        role="progressbar"
        aria-label="Experiencia hacia la siguiente mutación"
        aria-valuemin={0}
        aria-valuemax={hud.nextThreshold}
        aria-valuenow={hud.eaten}
        className="pointer-events-none fixed inset-x-0 top-0 z-10 bg-[#060607]/90 pt-[env(safe-area-inset-top)]"
      >
        <div className="relative h-[6px] w-full overflow-hidden border-b border-[#D8D2C6]/22 bg-[#060607]">
          <div
            ref={xpTargetRef}
            className="h-full origin-left bg-[#EAE4D8] transition-transform duration-150 ease-out"
            style={{ transform: `scaleX(${progress})` }}
          />
        </div>
      </div>

      {/* Cabecera limpia en una sola fila: Nv a la izquierda, reloj al centro, esquirlas + pausa a la derecha */}
      <div className="pointer-events-none fixed inset-x-0 top-0 z-10 flex flex-col gap-2 px-4 pt-[max(0.7rem,calc(env(safe-area-inset-top)+0.65rem))]">
        <div className="grid w-full grid-cols-3 items-center gap-2">
          <div className="flex items-center justify-self-start pl-0.5">
            <span className="font-umbra-caps text-[11px] leading-none tracking-[0.14em] text-[#EAE4D8]/88 [text-shadow:0_2px_8px_rgba(0,0,0,0.95)] whitespace-nowrap">
              Nv. <span className="font-mono text-[12px] tabular-nums">{rankDisplay}</span>
            </span>
          </div>

          <div className="flex flex-col items-center justify-self-center gap-1">
            <time
              aria-label={hud.waveActive ? 'Tiempo detenido durante la oleada' : 'Tiempo de partida'}
              className={`font-mono text-[15px] font-medium leading-none tracking-[0.09em] tabular-nums [text-shadow:0_2px_10px_rgba(0,0,0,0.95)] transition-colors duration-300 ${
                hud.waveActive ? 'animate-pulse text-[#C9787B]' : 'text-[#F2ECE1]'
              }`}
            >
              {formatClock(hud.elapsedSec)}
            </time>
            {hud.waveActive && (
              <div
                role="progressbar"
                aria-label="Enemigos restantes de la oleada"
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={Math.round(hud.waveProgress * 100)}
                className="h-[2px] w-14 overflow-hidden bg-[#9E2126]/28"
              >
                <div
                  className="h-full origin-center bg-[#A93539]/95 transition-transform duration-100 linear"
                  style={{ transform: `scaleX(${Math.max(0, Math.min(1, hud.waveProgress))})` }}
                />
              </div>
            )}
          </div>

          <div className="flex items-center justify-self-end gap-2">
            <div
              ref={shardTargetRef}
              aria-label={`${hud.runShards} esquirlas`}
              className="flex items-center gap-1.5"
            >
              <div className="relative flex h-5 w-[13px] shrink-0 items-center justify-center overflow-visible">
                <img
                  src={SHARD_ICON_URL}
                  alt=""
                  aria-hidden="true"
                  referrerPolicy="no-referrer"
                  className="h-9 w-9 max-w-none shrink-0 translate-x-[1px] object-contain brightness-[1.18] contrast-[1.08] drop-shadow-[0_1px_5px_rgba(0,0,0,0.95)] select-none"
                />
              </div>
              <span className="font-mono text-[13.5px] font-medium leading-none tracking-[0.05em] text-[#F2ECE1] tabular-nums [text-shadow:0_2px_8px_rgba(0,0,0,0.95)]">
                {hud.runShards}
              </span>
            </div>

            {hud.phase !== 'GAME_OVER' && (
              <button
                type="button"
                onPointerDown={(e) => e.stopPropagation()}
                onPointerMove={(e) => e.stopPropagation()}
                onPointerUp={(e) => e.stopPropagation()}
                onClick={onTogglePause}
                aria-label="Pausar partida"
                aria-pressed={hud.userPaused}
                className="pointer-events-auto relative flex h-11 w-11 shrink-0 items-center justify-center bg-[#060607]/50 transition-transform duration-150 focus:outline-none focus-visible:ring-1 focus-visible:ring-[#EAE4D8]/80 active:scale-92"
              >
                {!pauseIconFailed ? (
                  <img
                    src={ICON_PAUSE_URL}
                    alt=""
                    referrerPolicy="no-referrer"
                    aria-hidden="true"
                    onError={() => setPauseIconFailed(true)}
                    className="h-7 w-7 object-contain opacity-90 select-none"
                  />
                ) : (
                  <span className="flex items-center gap-1.5" aria-hidden="true">
                    <span className="h-4 w-[2.5px] bg-[#EAE4D8]" />
                    <span className="h-4 w-[2.5px] bg-[#EAE4D8]" />
                  </span>
                )}
              </button>
            )}
          </div>
        </div>

        {/* Filas discretas de build (activas y pasivas) */}
        {showBuildRows && (hud.activeSlots.length > 0 || hud.passiveSlots.length > 0) && (
          <div className="flex flex-col items-start gap-1.5 px-1" aria-label="Casillas de mutación">
            {/* Activas */}
            <div className="flex items-center gap-1.5" aria-label="Activas">
              {Array.from({ length: MAX_ACTIVE_SLOTS }).map((_, idx) => {
                const id = hud.activeSlots[idx];
                if (!id) {
                  // Mantener silueta muy sutil solo cuando ya hay activas para no saturar al inicio
                  return idx < hud.activeSlots.length + 1 ? (
                    <div
                      key={`a-${idx}`}
                      className="h-7 w-7 border border-[#D8D2C6]/12 bg-[#060607]/45"
                    />
                  ) : null;
                }
                const def = MUTATION_BY_ID[id];
                const lv = hud.mutationLevels[id];
                const isBlood = def.doctrine === 'sangre';
                const isSelected = inspectedId === id;
                return (
                  <button
                    key={`a-${idx}`}
                    type="button"
                    aria-label={`${def.name}, nivel ${lv}`}
                    aria-pressed={isSelected}
                    onPointerDown={(e) => e.stopPropagation()}
                    onPointerMove={(e) => e.stopPropagation()}
                    onPointerUp={(e) => e.stopPropagation()}
                    onClick={() => onInspect(isSelected ? null : id)}
                    className={`pointer-events-auto relative flex h-8 w-8 items-center justify-center border bg-[#060607]/85 transition-transform duration-150 active:scale-95 ${
                      isSelected
                        ? isBlood
                          ? 'border-[#C94449]'
                          : 'border-[#FAF7F4]'
                        : isBlood
                          ? 'border-[#9E2126]/70'
                          : 'border-[#D8D2C6]/45'
                    }`}
                  >
                    <MutationIcon id={id} className="h-[22px] w-[22px]" />
                    <span className="absolute right-[2px] bottom-[1px] font-mono text-[8px] leading-none tabular-nums text-[#FAF7F4]/95 [text-shadow:0_1px_2px_#000]">
                      {lv}
                    </span>
                  </button>
                );
              })}
            </div>

            {/* Pasivas (solo se muestra cuando ya hay al menos una pasiva equipada) */}
            {hud.passiveSlots.length > 0 && (
              <div className="flex items-center gap-1.5" aria-label="Pasivas">
                {Array.from({ length: MAX_PASSIVE_SLOTS }).map((_, idx) => {
                  const id = hud.passiveSlots[idx];
                  if (!id) return null;
                  const def = MUTATION_BY_ID[id];
                  const lv = hud.mutationLevels[id];
                  const isBlood = def.doctrine === 'sangre';
                  const isSelected = inspectedId === id;
                  return (
                    <button
                      key={`p-${idx}`}
                      type="button"
                      aria-label={`${def.name}, nivel ${lv}`}
                      aria-pressed={isSelected}
                      onPointerDown={(e) => e.stopPropagation()}
                      onPointerMove={(e) => e.stopPropagation()}
                      onPointerUp={(e) => e.stopPropagation()}
                      onClick={() => onInspect(isSelected ? null : id)}
                      className={`pointer-events-auto relative flex h-7 w-7 items-center justify-center border border-dashed bg-[#060607]/78 transition-transform duration-150 active:scale-95 ${
                        isSelected
                          ? isBlood
                            ? 'border-[#C94449]'
                            : 'border-[#FAF7F4]'
                          : isBlood
                            ? 'border-[#9E2126]/65'
                            : 'border-[#D8D2C6]/38'
                      }`}
                    >
                      <MutationIcon id={id} className="h-[20px] w-[20px]" />
                      <span className="absolute right-[2px] bottom-[1px] font-mono text-[7px] leading-none tabular-nums text-[#FAF7F4]/95 [text-shadow:0_1px_2px_#000]">
                        {lv}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Inspector de casilla con cierre en un solo toque fuera */}
      {inspectedId && hud.mutationLevels[inspectedId] > 0 && !hud.userPaused && hud.phase === 'PLAYING' && (() => {
        const def = MUTATION_BY_ID[inspectedId];
        const doctrine = DOCTRINE_META[def.doctrine];
        const isBlood = def.doctrine === 'sangre';
        const lv = hud.mutationLevels[inspectedId];
        return (
          <>
            <button
              type="button"
              aria-label="Cerrar detalle de mutación"
              onPointerDown={(e) => e.stopPropagation()}
              onClick={() => onInspect(null)}
              className="fixed inset-0 z-15 bg-transparent"
            />
            <div
              role="dialog"
              aria-label={def.name}
              onPointerDown={(e) => e.stopPropagation()}
              onClick={() => onInspect(null)}
              className={`fixed left-4 top-[max(8.75rem,calc(env(safe-area-inset-top)+7.75rem))] z-20 flex w-[256px] max-w-[calc(100vw-2rem)] items-start gap-3 border bg-[#070709]/95 px-3.5 py-2.5 text-[#EAE4D8] ${
                isBlood ? 'border-[#9E2126]/65' : 'border-[#D8D2C6]/40'
              }`}
            >
              <div className="mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center border border-[#D8D2C6]/20 bg-[#040405]">
                <MutationIcon id={inspectedId} className="h-8 w-8" />
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex items-center justify-between gap-2 text-[9px] tracking-[0.12em]">
                  <span
                    className="truncate uppercase"
                    style={{ color: isBlood ? '#C95A5E' : '#C7C1B6' }}
                  >
                    {def.category === 'active' ? 'Activa' : 'Pasiva'} · {doctrine.label}
                  </span>
                  <span className="shrink-0 font-mono tabular-nums text-[#D8D2C6]/75">
                    {lv}/{def.maxLevel}
                  </span>
                </div>
                <p className="font-umbra-caps mt-0.5 truncate text-[13px] text-[#F2ECE1]">
                  {def.name}
                </p>
                <p className="mt-0.5 text-[11px] leading-snug text-[#D8D2C6]/78">{def.desc}</p>
              </div>
            </div>
          </>
        );
      })()}

      {/* Relicario vertical del jefe Coloso (borde derecho, lejos del pulgar) */}
      {hud.phase === 'PLAYING' && !hud.userPaused && hud.bossVisible && (
        <div
          className="pointer-events-none fixed inset-y-0 right-0 z-10 flex items-center pr-[max(0.4rem,env(safe-area-inset-right))]"
          aria-label="Vida del jefe"
        >
          <div className="flex flex-col items-center gap-1.5">
            <span className="font-mono text-[10px] tabular-nums leading-none text-[#F2ECE1]/90">
              {hud.bossHp}
            </span>
            <div className="relative aspect-[96/520] h-[248px]">
              {/* Canal interior oscuro y relleno vertical recortados al arco gótico exacto */}
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 bg-[#060607]/90"
                style={{ clipPath: BOSS_CAVITY_CLIP }}
              >
                <div
                  className={`absolute inset-x-0 top-[15%] bottom-[15.4%] origin-bottom transition-transform duration-100 ${
                    hud.bossHurt
                      ? 'bg-[#FAF7F4]'
                      : bossPhaseTwo
                        ? 'bg-[#9E2126]'
                        : 'bg-[#D8D2C6]'
                  }`}
                  style={{ transform: `scaleY(${bossRatio})` }}
                />
                {/* Marca del 50% (cambio de fase) */}
                <div className="absolute inset-x-0 top-1/2 h-[1.5px] -translate-y-1/2 bg-[#060607]/90" />
              </div>

              {!bossFrameFailed ? (
                <img
                  src={BOSS_FRAME_URL}
                  alt=""
                  referrerPolicy="no-referrer"
                  aria-hidden="true"
                  onError={() => setBossFrameFailed(true)}
                  className={`pointer-events-none relative z-10 h-full w-full object-fill transition-opacity duration-75 select-none ${
                    hud.bossHurt ? 'opacity-100' : 'opacity-92'
                  }`}
                />
              ) : (
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-x-[33%] top-[15%] bottom-[15%] border border-[#D8D2C6]/60"
                />
              )}
            </div>
            <span className="font-umbra-caps text-[9px] tracking-[0.22em] uppercase text-[#EAE4D8]/80 [writing-mode:vertical-rl]">
              Coloso
            </span>
          </div>
        </div>
      )}

      {/* Indicación efímera del primer toque */}
      {hud.phase === 'PLAYING' && !hud.userPaused && (
        <p
          aria-hidden={touched}
          className={`pointer-events-none fixed inset-x-0 bottom-0 z-10 flex justify-center pb-[max(5.5rem,calc(env(safe-area-inset-bottom)+4.5rem))] font-umbra-serif text-[15px] tracking-[0.06em] text-[#EAE4D8]/60 transition-opacity duration-300 ${
            touched ? 'opacity-0' : 'opacity-100'
          }`}
        >
          Toca y arrastra para moverte
        </p>
      )}

      {/* Botón temporal de prueba para subir nivel de la Rueda del Bagua (0→1..5→0) */}
      {hud.phase === 'PLAYING' && !hud.userPaused && onCycleBaguaTest && (() => {
        const baguaLv = hud.mutationLevels.bagua_wheel ?? 0;
        const nextLabel = baguaLv >= 5 ? '↻0' : `+${baguaLv + 1}`;
        return (
          <button
            type="button"
            onPointerDown={(e) => e.stopPropagation()}
            onPointerMove={(e) => e.stopPropagation()}
            onPointerUp={(e) => e.stopPropagation()}
            onClick={onCycleBaguaTest}
            aria-label={`Probar Rueda del Bagua, nivel actual ${baguaLv}`}
            className="pointer-events-auto fixed bottom-[max(1rem,env(safe-area-inset-bottom))] left-4 z-15 flex h-9 items-center gap-2 border border-[#D8D2C6]/45 bg-[#060607]/85 px-2.5 text-[#EAE4D8] transition-transform duration-150 focus:outline-none focus-visible:ring-1 focus-visible:ring-[#EAE4D8]/80 active:scale-95"
          >
            <MutationIcon id="bagua_wheel" className="h-4 w-4" />
            <span className="font-umbra-caps text-[10px] tracking-[0.12em] uppercase">
              Bagua
            </span>
            <span className="font-mono text-[10px] tabular-nums text-[#C9C2B5]">
              {baguaLv}/5 {nextLabel}
            </span>
          </button>
        );
      })()}

      {/* Controles temporales de prueba: Zoom libre y cantidad orgánica de enemigos */}
      {showTestControls && (() => {
        const currentZoom = debugStats.zoomOverride ?? debugStats.zoom;
        const isZoomFixed = debugStats.zoomOverride !== null;
        const isEnemyFixed = debugStats.enemyTarget !== null;
        const stepZoom = (delta: number) => {
          if (!onSetDebugZoom) return;
          const next = Math.max(0.24, Math.min(0.85, Math.round((currentZoom + delta) * 100) / 100));
          onSetDebugZoom(next);
          setDebugStats((prev) => ({ ...prev, zoomOverride: next }));
        };
        const resetZoom = () => {
          onSetDebugZoom?.(null);
          setDebugStats((prev) => ({ ...prev, zoomOverride: null }));
        };
        const applyEnemyTarget = () => {
          if (!onSetDebugEnemyTarget) return;
          const raw = enemyDraft.trim();
          if (raw === '') {
            onSetDebugEnemyTarget(null);
            setDebugStats((prev) => ({ ...prev, enemyTarget: null }));
            return;
          }
          const parsed = Number(raw);
          if (!Number.isFinite(parsed)) return;
          const clamped = Math.max(0, Math.min(debugStats.maxEnemies, Math.round(parsed)));
          onSetDebugEnemyTarget(clamped);
          setEnemyDraft(String(clamped));
          setDebugStats((prev) => ({ ...prev, enemyTarget: clamped }));
        };
        const clearEnemyTarget = () => {
          onSetDebugEnemyTarget?.(null);
          setEnemyDraft('');
          setDebugStats((prev) => ({ ...prev, enemyTarget: null }));
        };
        return (
          <div
            onPointerDown={(e) => e.stopPropagation()}
            onPointerMove={(e) => e.stopPropagation()}
            onPointerUp={(e) => e.stopPropagation()}
            className="pointer-events-auto fixed right-4 bottom-[max(1rem,env(safe-area-inset-bottom))] z-15 flex flex-col items-end gap-1.5 text-[#EAE4D8]"
          >
            {onSetDebugZoom && (
              <div className="flex h-8 items-center border border-[#D8D2C6]/45 bg-[#060607]/85">
                <button
                  type="button"
                  onClick={() => stepZoom(-0.04)}
                  aria-label="Alejar cámara (ver más mapa)"
                  className="flex h-full w-8 items-center justify-center font-mono text-[14px] text-[#EAE4D8] active:bg-[#EAE4D8]/15"
                >
                  −
                </button>
                <button
                  type="button"
                  onClick={resetZoom}
                  aria-label={isZoomFixed ? 'Volver al zoom automático' : 'Zoom automático activo'}
                  className={`flex h-full items-center gap-1 border-x border-[#D8D2C6]/25 px-2 font-mono text-[10px] tabular-nums ${
                    isZoomFixed ? 'text-[#F2ECE1]' : 'text-[#C9C2B5]'
                  }`}
                >
                  <span>Z {currentZoom.toFixed(2)}</span>
                  <span className="text-[8px] tracking-[0.06em] uppercase opacity-70">
                    {isZoomFixed ? 'FIX' : 'AUTO'}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => stepZoom(0.04)}
                  aria-label="Acercar cámara (más claustrofóbico)"
                  className="flex h-full w-8 items-center justify-center font-mono text-[14px] text-[#EAE4D8] active:bg-[#EAE4D8]/15"
                >
                  +
                </button>
              </div>
            )}

            {onSetDebugEnemyTarget && (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  applyEnemyTarget();
                }}
                className="flex h-8 items-center border border-[#D8D2C6]/45 bg-[#060607]/85"
              >
                <span
                  aria-label={`${debugStats.enemies} enemigos activos`}
                  className="px-2 font-mono text-[10px] tabular-nums text-[#C9C2B5]"
                >
                  {debugStats.enemies}
                  {isEnemyFixed ? `/${debugStats.enemyTarget}` : ''}
                </span>
                <input
                  type="number"
                  inputMode="numeric"
                  min={0}
                  max={debugStats.maxEnemies}
                  value={enemyDraft}
                  placeholder={`0-${debugStats.maxEnemies}`}
                  aria-label="Cantidad objetivo de enemigos"
                  onKeyDown={(e) => e.stopPropagation()}
                  onChange={(e) => setEnemyDraft(e.target.value)}
                  className="h-full w-13 border-x border-[#D8D2C6]/25 bg-transparent px-1.5 text-center font-mono text-[11px] tabular-nums text-[#F2ECE1] placeholder:text-[#D8D2C6]/35 focus:outline-none [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
                />
                <button
                  type="submit"
                  aria-label="Aplicar cantidad de enemigos"
                  className="flex h-full items-center justify-center px-2 font-umbra-caps text-[9px] tracking-[0.12em] uppercase text-[#EAE4D8] active:bg-[#EAE4D8]/15"
                >
                  OK
                </button>
                {isEnemyFixed && (
                  <button
                    type="button"
                    onClick={clearEnemyTarget}
                    aria-label="Volver al spawn automático"
                    className="flex h-full items-center justify-center border-l border-[#D8D2C6]/25 px-2 font-mono text-[10px] text-[#C9787B] active:bg-[#9E2126]/20"
                  >
                    ×
                  </button>
                )}
              </form>
            )}
          </div>
        );
      })()}

      {/* Selección de mutación: 3 losas rasgadas de papel negro y tinta seca */}
      {hud.phase === 'MUTATION' && !hud.userPaused && (
        <div
          className="fixed inset-0 z-20 flex flex-col items-center justify-center bg-[#060607]/72 px-6 py-[max(1.5rem,env(safe-area-inset-top))]"
          onPointerDown={(e) => e.stopPropagation()}
        >
          <div className="mb-5 flex w-full max-w-[310px] flex-col items-center gap-2">
            <h2 className="font-umbra-caps text-[18px] tracking-[0.18em] uppercase text-[#F2ECE1]">
              Elige una mutación
            </h2>
            <OrnamentalRule />
          </div>

          <div className="flex w-full max-w-[356px] flex-col gap-5">
            {hud.choices.map((id, idx) => (
              <InkBlotCard
                key={`${hud.blotSeed}-${id}`}
                mutation={MUTATION_BY_ID[id]}
                currentLevel={hud.mutationLevels[id]}
                seed={hud.blotSeed + idx * 97 + id.length * 31}
                index={idx}
                selected={pickingId === id}
                dimmed={pickingId !== null && pickingId !== id}
                disabled={pickingId !== null}
                onSelect={onPickMutation}
              />
            ))}
          </div>
        </div>
      )}

      {/* Menú de Pausa con marco vertical de pincel seco */}
      {hud.userPaused && hud.phase !== 'GAME_OVER' && (
        <div
          className="fixed inset-0 z-30 flex items-center justify-center bg-[#060607]/78 px-6"
          onPointerDown={(e) => e.stopPropagation()}
        >
          <PanelShell>
            <h2 className="font-umbra-caps text-[22px] tracking-[0.22em] uppercase text-[#F2ECE1]">
              Pausa
            </h2>
            <div className="mt-3 w-full">
              <OrnamentalRule />
            </div>
            <p className="mt-3 font-mono text-[11px] tabular-nums tracking-[0.06em] text-[#D8D2C6]/70">
              {formatClock(hud.elapsedSec)}
              <span className="mx-1.5 opacity-45" aria-hidden="true">
                ·
              </span>
              {hud.totalEaten} {hud.totalEaten === 1 ? 'presa' : 'presas'}
              <span className="mx-1.5 opacity-45" aria-hidden="true">
                ·
              </span>
              Nv. {rankDisplay}
            </p>
            <p className="mt-1.5 flex items-center justify-center gap-1.5 font-mono text-[12px] tabular-nums text-[#F2ECE1]/90">
              <span className="relative flex h-4 w-[10px] items-center justify-center overflow-visible">
                <img
                  src={SHARD_ICON_URL}
                  alt=""
                  aria-hidden="true"
                  referrerPolicy="no-referrer"
                  className="h-7 w-7 max-w-none shrink-0 translate-x-[0.5px] object-contain brightness-[1.15] select-none"
                />
              </span>
              <span>+{hud.runShards}</span>
            </p>

            <button
              type="button"
              onClick={onResume}
              className="mt-6 flex h-12 w-full items-center justify-center bg-[#EAE4D8] font-umbra-caps text-[13px] tracking-[0.16em] uppercase text-[#060607] transition-transform duration-150 active:scale-[0.98]"
            >
              Reanudar
            </button>

            <div className="mt-3 grid w-full grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={onToggleMusic}
                aria-pressed={!musicMuted}
                className={`flex h-11 items-center justify-center gap-1.5 border text-[11px] tracking-[0.08em] uppercase transition-colors active:scale-[0.97] ${
                  musicMuted
                    ? 'border-[#D8D2C6]/20 text-[#D8D2C6]/45'
                    : 'border-[#D8D2C6]/45 text-[#EAE4D8]/90'
                }`}
              >
                <Music className="h-3.5 w-3.5 shrink-0" />
                <span>Música</span>
              </button>
              <button
                type="button"
                onClick={onToggleSfx}
                aria-pressed={!sfxMuted}
                className={`flex h-11 items-center justify-center gap-1.5 border text-[11px] tracking-[0.08em] uppercase transition-colors active:scale-[0.97] ${
                  sfxMuted
                    ? 'border-[#D8D2C6]/20 text-[#D8D2C6]/45'
                    : 'border-[#D8D2C6]/45 text-[#EAE4D8]/90'
                }`}
              >
                {sfxMuted ? (
                  <VolumeX className="h-3.5 w-3.5 shrink-0" />
                ) : (
                  <Volume2 className="h-3.5 w-3.5 shrink-0" />
                )}
                <span>Efectos</span>
              </button>
            </div>

            <button
              type="button"
              onClick={onRestart}
              className="mt-3 flex h-11 w-full items-center justify-center border border-[#D8D2C6]/35 font-umbra-caps text-[12px] tracking-[0.14em] uppercase text-[#EAE4D8]/85 transition-colors active:scale-[0.98]"
            >
              Reiniciar
            </button>

            <button
              type="button"
              disabled={transitioning}
              onClick={onReturnToMenu}
              className="mt-2 flex h-10 w-full items-center justify-center text-[11px] tracking-[0.16em] uppercase text-[#D8D2C6]/65 transition-colors active:scale-[0.98]"
            >
              Menú principal
            </button>
          </PanelShell>
        </div>
      )}

      {/* Pantalla final con el mismo panel de pincel seco */}
      {hud.phase === 'GAME_OVER' && (
        <div
          className="fixed inset-0 z-20 flex items-center justify-center bg-[#060607]/84 px-6"
          onPointerDown={(e) => e.stopPropagation()}
        >
          <PanelShell crimsonAccent>
            <h2 className="font-umbra-caps text-[22px] leading-snug tracking-[0.14em] uppercase text-[#F2ECE1] [text-wrap:balance]">
              La luz se apagó
            </h2>
            <div className="mt-3 w-full">
              <OrnamentalRule crimson />
            </div>
            <p className="mt-3.5 font-umbra-serif text-[17px] leading-snug text-[#D8D2C6]/88">
              <span className="font-mono text-[13px] tabular-nums">{formatClock(hud.elapsedSec)}</span>
              <span className="mx-2 opacity-45" aria-hidden="true">
                ·
              </span>
              <span className="tabular-nums">{hud.totalEaten}</span>{' '}
              {hud.totalEaten === 1 ? 'presa' : 'presas'}
            </p>
            <p className="mt-1 font-mono text-[11px] tabular-nums tracking-[0.08em] text-[#D8D2C6]/60">
              Nivel {rankDisplay}
            </p>
            <div className="mt-3.5 flex flex-col items-center gap-1">
              <p className="flex items-center justify-center gap-2 font-mono text-[15px] font-medium tabular-nums text-[#F2ECE1]">
                <span className="relative flex h-5 w-[13px] items-center justify-center overflow-visible">
                  <img
                    src={SHARD_ICON_URL}
                    alt=""
                    aria-hidden="true"
                    referrerPolicy="no-referrer"
                    className="h-9 w-9 max-w-none shrink-0 translate-x-[1px] object-contain brightness-[1.18] select-none"
                  />
                </span>
                <span>+{hud.runShards}</span>
              </p>
              <p className="font-mono text-[10px] tabular-nums tracking-[0.06em] text-[#D8D2C6]/55">
                Bajas {hud.runShardKills} · Tiempo {hud.runShardTime}
                {hud.runShardBoss > 0 ? ` · Jefe ${hud.runShardBoss}` : ''}
              </p>
            </div>

            <button
              type="button"
              onClick={onRestart}
              className="mt-7 flex h-12 w-full items-center justify-center bg-[#EAE4D8] font-umbra-caps text-[13px] tracking-[0.16em] uppercase text-[#060607] transition-transform duration-150 active:scale-[0.98]"
            >
              Reintentar
            </button>
            <button
              type="button"
              disabled={transitioning}
              onClick={onReturnToMenu}
              className="mt-3 flex h-11 w-full items-center justify-center border border-[#D8D2C6]/30 font-umbra-caps text-[12px] tracking-[0.16em] uppercase text-[#D8D2C6]/82 transition-colors active:scale-[0.98]"
            >
              Menú principal
            </button>
          </PanelShell>
        </div>
      )}
    </>
  );
}
