/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useCallback, useEffect, useRef, useState } from 'react';
import { DoctrinesScreen } from './components/DoctrinesScreen';
import { FlowerTransition } from './components/FlowerTransition';
import { GameHud } from './components/GameHud';
import type { HudFlightHandle } from './components/HudFlightLayer';
import { ProfilerPanel } from './components/ProfilerPanel';
import { ShopScreen } from './components/ShopScreen';
import { TitleMenu } from './components/TitleMenu';
import { gameAudio } from './game/audio';
import { BOSS_MAX_HP, FIRST_MUTATION_COST, MUTATION_RANGE_BONUS } from './game/constants';
import { GameEngine } from './game/engine';
import { preloadGameAssets } from './game/gameAssets';
import type { HudSnapshot } from './game/gameState';
import { preloadMenuAssets } from './game/menuAssets';
import { gameMusic } from './game/music';
import { createEmptyMutationLevels, type MutationId } from './game/mutations';
import { loadTotalShards } from './game/wallet';

type AppScreen = 'menu' | 'settings' | 'doctrines' | 'shop' | 'game';

const PROFILER_STORAGE_KEY = 'umbra_show_profiler';

const INITIAL_HUD: HudSnapshot = {
  phase: 'PLAYING',
  userPaused: false,
  eaten: 0,
  totalEaten: 0,
  nextThreshold: FIRST_MUTATION_COST,
  mutationRank: 0,
  grabRangeBonus: MUTATION_RANGE_BONUS,
  choices: [],
  mutationLevels: createEmptyMutationLevels(),
  activeSlots: [],
  passiveSlots: [],
  blotSeed: 101,
  bossVisible: false,
  bossHp: BOSS_MAX_HP,
  bossMaxHp: BOSS_MAX_HP,
  bossHurt: false,
  elapsedSec: 0,
  runShards: 0,
  runShardKills: 0,
  runShardTime: 0,
  runShardBoss: 0,
  totalShards: 0,
  waveActive: false,
  waveProgress: 0,
};

export default function App() {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<GameEngine | null>(null);
  const flightRef = useRef<HudFlightHandle | null>(null);
  const pickTimerRef = useRef<number | null>(null);
  const pendingScreenRef = useRef<{ from: AppScreen; to: AppScreen } | null>(null);

  const [assetsReady, setAssetsReady] = useState(false);
  const [loadProgress, setLoadProgress] = useState(0);

  const [screen, setScreen] = useState<AppScreen>('menu');
  const [transitionKey, setTransitionKey] = useState(0);
  const [transitioning, setTransitioning] = useState(false);

  const [gameLoading, setGameLoading] = useState(false);
  const [gameLoadVisible, setGameLoadVisible] = useState(false);
  const [gameLoadProgress, setGameLoadProgress] = useState(0);
  const [gameLoadLabel, setGameLoadLabel] = useState('Preparando la partida');

  // Precarga y decodifica en memoria todas las imágenes de menú y doctrinas antes de abrir
  useEffect(() => {
    let active = true;
    void preloadMenuAssets((ratio) => {
      if (active) setLoadProgress(ratio);
    }).then(() => {
      if (!active) return;
      setLoadProgress(1);
      setAssetsReady(true);
    });
    return () => {
      active = false;
    };
  }, []);

  const [touched, setTouched] = useState(false);
  const [totalShards, setTotalShards] = useState(() => loadTotalShards());
  const [hud, setHud] = useState<HudSnapshot>(() => ({
    ...INITIAL_HUD,
    totalShards: loadTotalShards(),
  }));
  const [pickingId, setPickingId] = useState<MutationId | null>(null);
  const [inspectedId, setInspectedId] = useState<MutationId | null>(null);
  const [muted, setMuted] = useState(() => gameAudio.isMuted());
  const [musicMuted, setMusicMuted] = useState(() => gameMusic.isMuted());
  const [showProfiler, setShowProfiler] = useState(() => {
    try {
      const saved = window.localStorage.getItem(PROFILER_STORAGE_KEY);
      return saved === null ? true : saved === '1';
    } catch {
      return true;
    }
  });

  // Precarga todos los recursos de juego y prepara PixiJS antes de iniciar el primer frame
  useEffect(() => {
    if (screen !== 'game') {
      setGameLoading(false);
      setGameLoadVisible(false);
      return;
    }
    const container = containerRef.current;
    if (!container) return;

    let cancelled = false;
    let fadeTimer: number | null = null;
    let rafId: number | null = null;

    const saved = loadTotalShards();
    setTotalShards(saved);
    setTouched(false);
    setPickingId(null);
    setInspectedId(null);
    setHud({ ...INITIAL_HUD, totalShards: saved });

    setGameLoading(true);
    setGameLoadVisible(true);
    setGameLoadProgress(0.05);
    setGameLoadLabel('Preparando la partida');

    const engine = new GameEngine(
      container,
      () => setTouched(true),
      (snapshot) => {
        setPickingId(null);
        if (snapshot.phase === 'GAME_OVER') {
          setInspectedId(null);
        }
        setTotalShards(snapshot.totalShards);
        setHud(snapshot);
      }
    );
    engine.setFlightHandler((kind, sx, sy, crimson) => {
      flightRef.current?.spawn(kind, sx, sy, crimson);
    });
    engineRef.current = engine;

    void (async () => {
      await preloadGameAssets((ratio, label) => {
        if (cancelled) return;
        setGameLoadProgress(ratio);
        setGameLoadLabel(label);
      });
      if (cancelled) return;
      setGameLoadProgress(0.84);
      setGameLoadLabel('Iniciando arena');
      await engine.start();
      if (cancelled) return;
      setGameLoadProgress(1);
      // Espera un frame pintado para evitar cualquier tirón al desvanecer la barra
      rafId = requestAnimationFrame(() => {
        if (cancelled) return;
        setGameLoadVisible(false);
        fadeTimer = window.setTimeout(() => {
          if (!cancelled) setGameLoading(false);
        }, 260);
      });
    })();

    return () => {
      cancelled = true;
      if (fadeTimer !== null) window.clearTimeout(fadeTimer);
      if (rafId !== null) cancelAnimationFrame(rafId);
      if (pickTimerRef.current !== null) {
        window.clearTimeout(pickTimerRef.current);
      }
      flightRef.current?.clear();
      engineRef.current = null;
      engine.destroy();
      setTotalShards(loadTotalShards());
    };
  }, [screen]);

  const navigateWithFlowers = useCallback(
    (target: AppScreen) => {
      if (transitioning || target === screen) return;
      pendingScreenRef.current = { from: screen, to: target };
      setTransitioning(true);
      setTransitionKey((k) => k + 1);
    },
    [transitioning, screen]
  );

  const handleTransitionMidpoint = useCallback(() => {
    const pending = pendingScreenRef.current;
    if (!pending) return;
    pendingScreenRef.current = null;
    if (pending.to === 'menu' && pending.from === 'game') {
      gameMusic.resetForRestart();
    }
    if (pending.to === 'shop') {
      setTotalShards(loadTotalShards());
    }
    setScreen(pending.to);
  }, []);

  const handleTransitionComplete = useCallback(() => {
    setTransitioning(false);
  }, []);

  const handleToggleProfiler = useCallback(() => {
    setShowProfiler((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem(PROFILER_STORAGE_KEY, next ? '1' : '0');
      } catch {
        // Sin almacenamiento disponible
      }
      return next;
    });
  }, []);

  const handleUnlockAudio = useCallback(() => {
    gameAudio.unlock();
  }, []);

  const handlePickMutation = (id: MutationId) => {
    if (pickingId !== null) return;
    setPickingId(id);
    pickTimerRef.current = window.setTimeout(() => {
      pickTimerRef.current = null;
      engineRef.current?.applyMutation(id);
    }, 150);
  };

  const getProfilerSnapshot = useCallback(
    () => engineRef.current?.getProfilerSnapshot() ?? null,
    []
  );
  const handleResetProfilerPeaks = useCallback(() => {
    engineRef.current?.resetProfilerPeaks();
  }, []);
  const handleToggleProfilerPass = useCallback((bit: number, on: boolean) => {
    engineRef.current?.setProfilerToggle(bit, on);
  }, []);
  const handleResetProfilerToggles = useCallback(() => {
    engineRef.current?.resetProfilerToggles();
  }, []);
  const handleStartProfilerSweep = useCallback(() => {
    engineRef.current?.startProfilerSweep();
  }, []);
  const handleCancelProfilerSweep = useCallback(() => {
    engineRef.current?.cancelProfilerSweep();
  }, []);
  const handleToggleInvulnerable = useCallback((on: boolean) => {
    engineRef.current?.setDebugInvulnerable(on);
  }, []);
  const handleCycleBaguaTest = useCallback(() => {
    engineRef.current?.cycleBaguaTestLevel();
  }, []);
  const handleSetDebugZoom = useCallback((zoom: number | null) => {
    engineRef.current?.setDebugZoom(zoom);
  }, []);
  const handleSetDebugEnemyTarget = useCallback((count: number | null) => {
    engineRef.current?.setDebugEnemyTarget(count);
  }, []);
  const getDebugTestStats = useCallback(
    () => engineRef.current?.getDebugTestStats() ?? null,
    []
  );

  const handleTogglePause = useCallback(() => {
    setInspectedId(null);
    engineRef.current?.togglePause();
  }, []);

  const handleResume = useCallback(() => {
    engineRef.current?.setUserPaused(false);
  }, []);

  const handleRestart = useCallback(() => {
    setInspectedId(null);
    setPickingId(null);
    flightRef.current?.clear();
    engineRef.current?.restart();
  }, []);

  const handleReturnToMenu = useCallback(() => {
    setInspectedId(null);
    navigateWithFlowers('menu');
  }, [navigateWithFlowers]);

  if (!assetsReady) {
    return (
      <main className="fixed inset-0 flex h-dvh w-full flex-col items-center justify-center overflow-hidden bg-[#060607] text-[#EAE4D8] touch-none select-none">
        <svg
          width="18"
          height="18"
          viewBox="0 0 24 24"
          fill="currentColor"
          aria-hidden="true"
          className="menu-star-pulse text-[#EAE4D8]/85"
        >
          <path d="M12 1.5C12.9 7.8 16.2 11.1 22.5 12C16.2 12.9 12.9 16.2 12 22.5C11.1 16.2 7.8 12.9 1.5 12C7.8 11.1 11.1 7.8 12 1.5Z" />
        </svg>
        <div
          role="progressbar"
          aria-label="Cargando recursos de Umbra"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={Math.round(loadProgress * 100)}
          className="mt-6 h-px w-[min(62%,210px)] overflow-hidden bg-[#D8D2C6]/18"
        >
          <div
            className="h-full bg-[#EAE4D8]/85 transition-[width] duration-150 ease-out"
            style={{ width: `${Math.max(4, Math.round(loadProgress * 100))}%` }}
          />
        </div>
      </main>
    );
  }

  return (
    <main className="fixed inset-0 w-full h-dvh overflow-hidden bg-[#060607] touch-none select-none">
      {screen === 'game' ? (
        <>
          <div
            ref={containerRef}
            className="w-full h-full touch-none select-none"
            aria-label="Área de juego"
          />

          <GameHud
            hud={hud}
            touched={touched}
            pickingId={pickingId}
            inspectedId={inspectedId}
            sfxMuted={muted}
            musicMuted={musicMuted}
            transitioning={transitioning}
            flightRef={flightRef}
            onInspect={setInspectedId}
            onPickMutation={handlePickMutation}
            onTogglePause={handleTogglePause}
            onResume={handleResume}
            onRestart={handleRestart}
            onReturnToMenu={handleReturnToMenu}
            onToggleMusic={() => setMusicMuted(gameMusic.toggleMute())}
            onToggleSfx={() => setMuted(gameAudio.toggleMute())}
            onCycleBaguaTest={handleCycleBaguaTest}
            onSetDebugZoom={handleSetDebugZoom}
            onSetDebugEnemyTarget={handleSetDebugEnemyTarget}
            getDebugTestStats={getDebugTestStats}
          />

          {/* Profiler móvil plegable con reporte copiable (controlable desde Configuración) */}
          {showProfiler && !gameLoading && (
            <ProfilerPanel
              getSnapshot={getProfilerSnapshot}
              onResetPeaks={handleResetProfilerPeaks}
              onTogglePass={handleToggleProfilerPass}
              onResetToggles={handleResetProfilerToggles}
              onStartSweep={handleStartProfilerSweep}
              onCancelSweep={handleCancelProfilerSweep}
              onToggleInvulnerable={handleToggleInvulnerable}
            />
          )}

          {/* Barra de carga previa a iniciar la partida (precarga suelo, aro, coloso, música y WebGL) */}
          {gameLoading && (
            <div
              className={`fixed inset-0 z-30 flex h-dvh w-full flex-col items-center justify-center bg-[#060607] text-[#EAE4D8] transition-opacity duration-250 ease-out ${
                gameLoadVisible ? 'opacity-100 pointer-events-auto' : 'opacity-0 pointer-events-none'
              }`}
              aria-live="polite"
            >
              <svg
                width="18"
                height="18"
                viewBox="0 0 24 24"
                fill="currentColor"
                aria-hidden="true"
                className="menu-star-pulse text-[#EAE4D8]/85"
              >
                <path d="M12 1.5C12.9 7.8 16.2 11.1 22.5 12C16.2 12.9 12.9 16.2 12 22.5C11.1 16.2 7.8 12.9 1.5 12C7.8 11.1 11.1 7.8 12 1.5Z" />
              </svg>
              <div
                role="progressbar"
                aria-label="Cargando partida"
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={Math.round(gameLoadProgress * 100)}
                className="mt-6 h-[2px] w-[min(64%,220px)] overflow-hidden bg-[#D8D2C6]/18"
              >
                <div
                  className="h-full bg-[#EAE4D8]/90 transition-[width] duration-150 ease-out"
                  style={{ width: `${Math.max(4, Math.round(gameLoadProgress * 100))}%` }}
                />
              </div>
              <span className="mt-3 font-umbra-caps text-[10px] tracking-[0.2em] text-[#D8D2C6]/55">
                {gameLoadLabel}
              </span>
            </div>
          )}
        </>
      ) : screen === 'doctrines' ? (
        <DoctrinesScreen
          transitioning={transitioning}
          onBackToMenu={() => navigateWithFlowers('menu')}
          onInteractAudio={handleUnlockAudio}
        />
      ) : screen === 'shop' ? (
        <ShopScreen
          transitioning={transitioning}
          totalShards={totalShards}
          onBackToMenu={() => navigateWithFlowers('menu')}
          onInteractAudio={handleUnlockAudio}
        />
      ) : (
        <TitleMenu
          mode={screen}
          transitioning={transitioning}
          musicMuted={musicMuted}
          sfxMuted={muted}
          showProfiler={showProfiler}
          onStartPlay={() => navigateWithFlowers('game')}
          onOpenDoctrines={() => navigateWithFlowers('doctrines')}
          onOpenShop={() => navigateWithFlowers('shop')}
          onOpenSettings={() => navigateWithFlowers('settings')}
          onBackToMenu={() => navigateWithFlowers('menu')}
          onToggleMusic={() => setMusicMuted(gameMusic.toggleMute())}
          onToggleSfx={() => setMuted(gameAudio.toggleMute())}
          onToggleProfiler={handleToggleProfiler}
          onInteractAudio={handleUnlockAudio}
        />
      )}

      {/* Transición de escena con siluetas de flores negras (siempre pre-montada fuera de pantalla) */}
      <FlowerTransition
        triggerKey={transitionKey}
        onMidpoint={handleTransitionMidpoint}
        onComplete={handleTransitionComplete}
      />
    </main>
  );
}
