// Motor de banda sonora dinámica para Umbra (violín y cuerdas) — Flujo continuo (Opción B).
// - Las pistas principales corren completas en secuencia (Monochrome -> Survival -> Dread Pursuer)
//   sin cortarse con las micro-fases de 6–20s del Director.
// - Las interrupciones responden solo a hitos reales:
//   * Coloso acercándose -> Eerie Dread (aviso)
//   * Coloso en combate -> Crimson Duel (con histéresis para no cortarse si patrulla lejos un momento)
//   * Derrota del Coloso -> retoma con crossfade la pista de la lista donde iba
//   * Muerte del jugador -> Dying Embers con fade-out suave entre 18.2s y 20.95s
// - Streaming ligero con <audio> para móvil, normalización -16.4 LUFS en disco y filtro paso-bajo
//   dinámico ligado al aro de luz y a la pantalla de mutaciones.

import { gameAudio } from './audio';
import { LIGHT_RING_MAX, LIGHT_RING_MIN } from './constants';
import type { GamePhase } from './gameState';

export type MusicTrackId = 'calm' | 'build' | 'tide' | 'omen' | 'boss' | 'gameover';

export type BossMusicMode = 'none' | 'omen' | 'combat';

interface TrackDef {
  id: MusicTrackId;
  url: string;
  trimStart: number;
  endPoint: number;
  isOneShot: boolean;
  mixGain: number;
  fadeOutStart?: number;
  fadeOutEnd?: number;
}

const MUSIC_MUTE_STORAGE_KEY = 'umbra_music_muted';
const MASTER_MUSIC_LEVEL = 0.44;

// Orden natural del viaje musical durante la partida (sin saltos por micro-oleadas)
const PLAYLIST_ORDER: MusicTrackId[] = ['calm', 'build', 'tide'];
const PRELOAD_ORDER: MusicTrackId[] = ['omen', 'gameover', 'build', 'tide', 'boss'];

// Margen antes del final real (ya recortando el silencio de cola) para encadenar crossfade
const PLAYLIST_HANDOFF_LEAD = 1.6;
// Tiempo que Crimson Duel se mantiene si el Coloso se aleja brevemente del rango
const BOSS_COMBAT_HOLD_SEC = 7.5;
// Cooldown mínimo antes de volver a disparar el susto de Eerie Dread
const OMEN_COOLDOWN_SEC = 45;

const TRACK_DEFS: Record<MusicTrackId, TrackDef> = {
  calm: {
    id: 'calm',
    url: '/assets/aistudio/Monochrome_Tension_820edbdd.mp3',
    trimStart: 0,
    endPoint: 180.55,
    isOneShot: false,
    mixGain: 0.94,
  },
  build: {
    id: 'build',
    url: '/assets/aistudio/Survival_Tension_577c3f89.mp3',
    trimStart: 0,
    endPoint: 105.15,
    isOneShot: false,
    mixGain: 0.92,
  },
  tide: {
    id: 'tide',
    url: '/assets/aistudio/Dread_Pursuer_635fd0bb.mp3',
    trimStart: 0,
    endPoint: 158.9,
    isOneShot: false,
    mixGain: 0.88,
  },
  omen: {
    id: 'omen',
    url: '/assets/aistudio/Eerie_Dread_a9fb452f.mp3',
    trimStart: 0.24,
    endPoint: 16.05,
    isOneShot: true,
    mixGain: 0.95,
  },
  boss: {
    id: 'boss',
    url: '/assets/aistudio/Crimson_Duel_5d80b463.mp3',
    trimStart: 0.38,
    endPoint: 210.7,
    isOneShot: false,
    mixGain: 0.85,
  },
  gameover: {
    id: 'gameover',
    url: '/assets/aistudio/Dying_Embers_3655c84d.mp3',
    trimStart: 0,
    endPoint: 21.1,
    isOneShot: true,
    mixGain: 0.98,
    fadeOutStart: 18.2,
    fadeOutEnd: 20.95,
  },
};

interface TrackSlot {
  def: TrackDef;
  audio: HTMLAudioElement;
  sourceNode: MediaElementAudioSourceNode | null;
  gainNode: GainNode | null;
  usingWebAudio: boolean;
  gain: number;
  targetGain: number;
  fadeSpeed: number;
  ended: boolean;
  playRequested: boolean;
  lastLoopRestartMs: number;
}

function clamp01(v: number): number {
  return v <= 0 ? 0 : v >= 1 ? 1 : v;
}

export class GameMusic {
  private ctx: AudioContext | null = null;
  private musicFilter: BiquadFilterNode | null = null;
  private musicMasterGain: GainNode | null = null;
  private slots = new Map<MusicTrackId, TrackSlot>();
  private unsubscribeUnlock: (() => void) | null = null;

  private muted = false;
  private unlocked = false;
  private paused = false;

  private playlistIdx = 0;
  private desiredTrackId: MusicTrackId = PLAYLIST_ORDER[0];
  private lastGamePhase: GamePhase = 'PLAYING';
  private activeBossMode: BossMusicMode = 'none';
  private bossHoldTimer = 0;
  private omenCooldown = 0;
  private omenPlayingFinished = false;
  private currentDuck = 1;
  private currentCutoff = 8400;
  private preloadTimer: number | null = null;
  private preloadIndex = 0;

  constructor() {
    try {
      this.muted = window.localStorage.getItem(MUSIC_MUTE_STORAGE_KEY) === '1';
    } catch {
      this.muted = false;
    }
    this.unsubscribeUnlock = gameAudio.onUnlock((ctx) => {
      this.attachContext(ctx);
    });
  }

  isMuted(): boolean {
    return this.muted;
  }

  preloadInitialTrack(timeoutMs = 2400): Promise<void> {
    if (typeof window === 'undefined') return Promise.resolve();
    const id = PLAYLIST_ORDER[0];
    const slot = this.getOrCreateSlot(id, 'auto');
    if (slot.audio.preload !== 'auto') {
      slot.audio.preload = 'auto';
    }
    if (slot.audio.readyState >= 3) {
      return Promise.resolve();
    }
    return new Promise((resolve) => {
      let settled = false;
      const finish = () => {
        if (settled) return;
        settled = true;
        window.clearTimeout(timer);
        slot.audio.removeEventListener('canplay', finish);
        slot.audio.removeEventListener('canplaythrough', finish);
        slot.audio.removeEventListener('error', finish);
        resolve();
      };
      const timer = window.setTimeout(finish, timeoutMs);
      slot.audio.addEventListener('canplay', finish, { once: true });
      slot.audio.addEventListener('canplaythrough', finish, { once: true });
      slot.audio.addEventListener('error', finish, { once: true });
      try {
        slot.audio.load();
      } catch {
        finish();
      }
    });
  }

  setMuted(value: boolean): void {
    this.muted = value;
    try {
      window.localStorage.setItem(MUSIC_MUTE_STORAGE_KEY, value ? '1' : '0');
    } catch {
      // Sin almacenamiento disponible
    }
    if (this.musicMasterGain && this.ctx) {
      const now = this.ctx.currentTime;
      this.musicMasterGain.gain.cancelScheduledValues(now);
      this.musicMasterGain.gain.setTargetAtTime(value ? 0 : MASTER_MUSIC_LEVEL, now, 0.08);
    }
    if (!value) {
      gameAudio.unlock();
      if (this.unlocked) {
        this.activateTrack(this.desiredTrackId, 1.0, false);
      }
    } else {
      for (const slot of this.slots.values()) {
        if (!slot.usingWebAudio) {
          slot.audio.volume = 0;
        }
      }
    }
  }

  toggleMute(): boolean {
    this.setMuted(!this.muted);
    return this.muted;
  }

  unlock(): void {
    gameAudio.unlock();
    const ctx = gameAudio.getContext();
    if (ctx) {
      this.attachContext(ctx);
    }
  }

  setPaused(paused: boolean): void {
    if (this.paused === paused) return;
    this.paused = paused;
    for (const slot of this.slots.values()) {
      if (paused) {
        if (!slot.audio.paused) {
          slot.audio.pause();
        }
      } else if (!this.muted && slot.playRequested && (slot.gain > 0.002 || slot.targetGain > 0.002)) {
        void slot.audio.play().catch(() => {});
      }
    }
  }

  resetForRestart(): void {
    this.playlistIdx = 0;
    this.desiredTrackId = PLAYLIST_ORDER[0];
    this.lastGamePhase = 'PLAYING';
    this.activeBossMode = 'none';
    this.bossHoldTimer = 0;
    this.omenCooldown = 0;
    this.omenPlayingFinished = false;

    const goSlot = this.slots.get('gameover');
    if (goSlot) {
      goSlot.ended = false;
      goSlot.targetGain = 0;
      goSlot.fadeSpeed = 1 / 0.9;
    }
    const omenSlot = this.slots.get('omen');
    if (omenSlot) {
      omenSlot.ended = false;
    }
    if (this.unlocked) {
      this.activateTrack(PLAYLIST_ORDER[0], 1.4, true);
    }
  }

  private attachContext(ctx: AudioContext): void {
    if (this.ctx !== ctx) {
      this.ctx = ctx;
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = this.currentCutoff;
      filter.Q.value = 0.55;

      const master = ctx.createGain();
      master.gain.value = this.muted ? 0 : MASTER_MUSIC_LEVEL;

      filter.connect(master);
      master.connect(ctx.destination);

      this.musicFilter = filter;
      this.musicMasterGain = master;
    }

    if (this.unlocked) return;
    this.unlocked = true;

    this.activateTrack(this.desiredTrackId, 1.5, false);
    this.scheduleNextPreload(1800);
  }

  private scheduleNextPreload(delayMs: number): void {
    if (typeof window === 'undefined') return;
    if (this.preloadTimer !== null) return;
    if (this.preloadIndex >= PRELOAD_ORDER.length) return;

    this.preloadTimer = window.setTimeout(() => {
      this.preloadTimer = null;
      if (this.preloadIndex >= PRELOAD_ORDER.length) return;
      const id = PRELOAD_ORDER[this.preloadIndex++];
      const slot = this.getOrCreateSlot(id, 'auto');
      if (slot.audio.preload !== 'auto') {
        slot.audio.preload = 'auto';
        slot.audio.load();
      }
      if (this.preloadIndex < PRELOAD_ORDER.length) {
        this.scheduleNextPreload(2200);
      }
    }, delayMs);
  }

  private getOrCreateSlot(id: MusicTrackId, preload: 'auto' | 'metadata' | 'none'): TrackSlot {
    const existing = this.slots.get(id);
    if (existing) return existing;

    const def = TRACK_DEFS[id];
    const audio = new Audio();
    audio.src = def.url;
    audio.preload = preload;
    audio.loop = false;
    audio.crossOrigin = 'anonymous';
    audio.setAttribute('playsinline', '');
    audio.volume = 1;

    let sourceNode: MediaElementAudioSourceNode | null = null;
    let gainNode: GainNode | null = null;
    let usingWebAudio = false;

    if (this.ctx && this.musicFilter) {
      try {
        sourceNode = this.ctx.createMediaElementSource(audio);
        gainNode = this.ctx.createGain();
        gainNode.gain.value = 0;
        sourceNode.connect(gainNode);
        gainNode.connect(this.musicFilter);
        usingWebAudio = true;
      } catch {
        usingWebAudio = false;
        audio.volume = 0;
      }
    } else {
      audio.volume = 0;
    }

    const slot: TrackSlot = {
      def,
      audio,
      sourceNode,
      gainNode,
      usingWebAudio,
      gain: 0,
      targetGain: 0,
      fadeSpeed: 1 / 2.0,
      ended: false,
      playRequested: false,
      lastLoopRestartMs: 0,
    };

    audio.addEventListener('ended', () => {
      if (def.isOneShot) {
        slot.ended = true;
        slot.playRequested = false;
        if (id === 'omen') {
          this.omenPlayingFinished = true;
        }
      } else if (id === PLAYLIST_ORDER[this.playlistIdx] && this.activeBossMode === 'none') {
        this.advancePlaylist(1.8);
      }
    });

    this.slots.set(id, slot);
    return slot;
  }

  private activateTrack(id: MusicTrackId, fadeDurationSec: number, restartFromStart: boolean): void {
    const fadeSpeed = 1 / Math.max(0.25, fadeDurationSec);
    const target = this.getOrCreateSlot(id, 'auto');
    if (target.audio.preload !== 'auto') {
      target.audio.preload = 'auto';
    }

    if (restartFromStart || target.ended || target.audio.currentTime >= target.def.endPoint - 1.0) {
      target.ended = false;
      try {
        target.audio.currentTime = target.def.trimStart;
      } catch {
        const onReady = () => {
          try {
            target.audio.currentTime = target.def.trimStart;
          } catch {
            // Ignora
          }
          target.audio.removeEventListener('loadedmetadata', onReady);
        };
        target.audio.addEventListener('loadedmetadata', onReady);
      }
    }

    for (const [otherId, slot] of this.slots.entries()) {
      if (otherId !== id) {
        slot.targetGain = 0;
        slot.fadeSpeed = fadeSpeed;
      }
    }

    target.targetGain = 1;
    target.fadeSpeed = fadeSpeed;
    target.playRequested = true;

    if (!this.paused && !this.muted) {
      if (this.ctx && this.ctx.state === 'suspended') {
        void this.ctx.resume().catch(() => {});
      }
      if (target.audio.paused) {
        void target.audio.play().catch(() => {});
      }
    }
  }

  private advancePlaylist(fadeSec: number): void {
    this.playlistIdx = (this.playlistIdx + 1) % PLAYLIST_ORDER.length;
    const nextId = PLAYLIST_ORDER[this.playlistIdx];
    this.desiredTrackId = nextId;
    if (this.unlocked) {
      this.activateTrack(nextId, fadeSec, true);
    }
  }

  update(
    dt: number,
    phase: GamePhase,
    bossMode: BossMusicMode,
    ringRadius: number,
    bossDeathActive: boolean
  ): void {
    if (this.paused) return;

    if (this.omenCooldown > 0) {
      this.omenCooldown = Math.max(0, this.omenCooldown - dt);
    }

    // Histéresis del jefe para que Crimson Duel no se corte si el Coloso se aleja brevemente
    if (phase === 'GAME_OVER') {
      this.activeBossMode = 'none';
      this.bossHoldTimer = 0;
    } else if (bossMode === 'combat') {
      this.activeBossMode = 'combat';
      this.bossHoldTimer = BOSS_COMBAT_HOLD_SEC;
      this.omenCooldown = OMEN_COOLDOWN_SEC;
    } else if (this.activeBossMode === 'combat') {
      if (bossDeathActive) {
        this.bossHoldTimer = Math.max(this.bossHoldTimer, 2.2);
      } else {
        this.bossHoldTimer -= dt;
        if (this.bossHoldTimer <= 0) {
          this.activeBossMode = 'none';
          this.bossHoldTimer = 0;
        }
      }
    } else if (bossMode === 'omen') {
      if (this.activeBossMode !== 'omen' && this.omenCooldown <= 0) {
        this.activeBossMode = 'omen';
        this.omenPlayingFinished = false;
        this.omenCooldown = OMEN_COOLDOWN_SEC;
      } else if (this.activeBossMode === 'omen' && this.omenPlayingFinished) {
        // Si Eerie Dread termina y el Coloso aún ronda cerca, vuelve suavemente a la lista
        this.activeBossMode = 'none';
      }
    } else if (this.activeBossMode === 'omen' && this.omenPlayingFinished) {
      this.activeBossMode = 'none';
    }

    // Resolver pista deseada: Muerte > Coloso > Aviso Coloso > Playlist continua
    let nextDesired: MusicTrackId;
    if (phase === 'GAME_OVER') {
      nextDesired = 'gameover';
    } else if (this.activeBossMode === 'combat') {
      nextDesired = 'boss';
    } else if (this.activeBossMode === 'omen') {
      nextDesired = 'omen';
    } else {
      nextDesired = PLAYLIST_ORDER[this.playlistIdx];
    }

    if (nextDesired !== this.desiredTrackId || (phase === 'GAME_OVER' && this.lastGamePhase !== 'GAME_OVER')) {
      const prevId = this.desiredTrackId;
      this.desiredTrackId = nextDesired;
      if (this.unlocked) {
        const isGameOver = nextDesired === 'gameover';
        const isBossEnter = nextDesired === 'boss' || nextDesired === 'omen';
        const isBossExit = prevId === 'boss' || prevId === 'omen';
        const fadeSec = isGameOver ? 1.2 : isBossEnter ? 1.05 : isBossExit ? 2.2 : 2.0;
        // Al volver de jefe a la playlist, reanuda donde iba en vez de reiniciar la canción desde 0
        const restart = isGameOver || nextDesired === 'omen';
        this.activateTrack(nextDesired, fadeSec, restart);
      }
    }
    this.lastGamePhase = phase;

    if (!this.unlocked) return;

    // Filtro paso-bajo y ducking suave ligados al aro de luz, mutación y explosión del Coloso
    const lightRatio = clamp01((ringRadius - LIGHT_RING_MIN) / Math.max(1, LIGHT_RING_MAX - LIGHT_RING_MIN));
    let targetDuck = 1;
    let targetCutoff = 2800 + lightRatio * 8800;

    if (phase === 'MUTATION') {
      targetDuck = 0.54;
      targetCutoff = 1100;
    } else if (phase === 'GAME_OVER') {
      targetDuck = 0.96;
      targetCutoff = 5400;
    } else if (bossDeathActive) {
      targetDuck = 0.32;
      targetCutoff = 2200;
    }

    const envLerp = 1 - Math.exp(-dt * 4.5);
    this.currentDuck += (targetDuck - this.currentDuck) * envLerp;
    this.currentCutoff += (targetCutoff - this.currentCutoff) * envLerp;

    if (this.musicFilter && this.ctx) {
      this.musicFilter.frequency.setTargetAtTime(this.currentCutoff, this.ctx.currentTime, 0.06);
    }

    const nowMs = performance.now();

    for (const slot of this.slots.values()) {
      const def = slot.def;

      // Crossfade suave hacia targetGain
      if (slot.gain < slot.targetGain) {
        slot.gain = Math.min(slot.targetGain, slot.gain + slot.fadeSpeed * dt);
      } else if (slot.gain > slot.targetGain) {
        slot.gain = Math.max(slot.targetGain, slot.gain - slot.fadeSpeed * dt);
      }

      let localEnv = 1;
      const t = slot.audio.currentTime;
      const isCurrentTarget = def.id === this.desiredTrackId;

      if (isCurrentTarget && !def.isOneShot && slot.audio.readyState >= 2) {
        if (def.id === 'boss') {
          // Loop limpio para Crimson Duel mientras dura el combate con el Coloso
          const lf = 0.35;
          if (t >= def.endPoint - 0.04) {
            if (nowMs - slot.lastLoopRestartMs > 900) {
              slot.lastLoopRestartMs = nowMs;
              try {
                slot.audio.currentTime = def.trimStart;
              } catch {
                // Ignora
              }
            }
            localEnv = 0.05;
          } else if (t > def.endPoint - lf) {
            localEnv = clamp01((def.endPoint - t) / lf);
          } else if (t < def.trimStart + lf && nowMs - slot.lastLoopRestartMs < 1200) {
            localEnv = clamp01((t - def.trimStart) / lf);
          }
        } else if (this.activeBossMode === 'none' && t >= def.endPoint - PLAYLIST_HANDOFF_LEAD) {
          // Encadena naturalmente la siguiente pista completa de la lista antes del silencio final
          this.advancePlaylist(2.0);
        }
      } else if (def.isOneShot && def.fadeOutStart !== undefined && def.fadeOutEnd !== undefined) {
        if (t >= def.fadeOutEnd) {
          localEnv = 0;
          slot.ended = true;
          slot.playRequested = false;
          if (!slot.audio.paused) {
            slot.audio.pause();
          }
        } else if (t > def.fadeOutStart) {
          const p = clamp01((t - def.fadeOutStart) / Math.max(0.05, def.fadeOutEnd - def.fadeOutStart));
          localEnv = Math.cos(p * Math.PI * 0.5);
        }
      } else if (def.isOneShot && def.id === 'omen' && t >= def.endPoint) {
        slot.ended = true;
        slot.playRequested = false;
        this.omenPlayingFinished = true;
      }

      const finalGain = slot.gain * localEnv * def.mixGain * this.currentDuck;

      if (slot.usingWebAudio && slot.gainNode && this.ctx) {
        slot.gainNode.gain.setTargetAtTime(finalGain, this.ctx.currentTime, 0.03);
      } else {
        slot.audio.volume = this.muted ? 0 : clamp01(finalGain * MASTER_MUSIC_LEVEL);
      }

      // Pausa pistas inactivas al llegar a 0 (preservando currentTime para retomar tras el jefe)
      if (slot.targetGain <= 0.0005 && slot.gain <= 0.002 && !slot.audio.paused) {
        slot.playRequested = false;
        slot.audio.pause();
      }
    }
  }

  destroy(): void {
    if (this.preloadTimer !== null) {
      window.clearTimeout(this.preloadTimer);
      this.preloadTimer = null;
    }
    if (this.unsubscribeUnlock) {
      this.unsubscribeUnlock();
      this.unsubscribeUnlock = null;
    }
    for (const slot of this.slots.values()) {
      slot.audio.pause();
      slot.audio.removeAttribute('src');
      slot.audio.load();
      try {
        slot.sourceNode?.disconnect();
        slot.gainNode?.disconnect();
      } catch {
        // Ignora
      }
    }
    this.slots.clear();
    try {
      this.musicFilter?.disconnect();
      this.musicMasterGain?.disconnect();
    } catch {
      // Ignora
    }
    this.musicFilter = null;
    this.musicMasterGain = null;
    this.ctx = null;
    this.unlocked = false;
  }
}

export const gameMusic = new GameMusic();
