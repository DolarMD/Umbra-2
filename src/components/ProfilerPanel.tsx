// Panel plegable del profiler móvil meticuloso: desglose JS/WebGL completo, GPU chip,
// forense del peor pico, 13 toggles A/B en vivo y barrido automático con tabla de deltas.

import { useEffect, useState } from 'react';
import { PROF_TOGGLE_DEFS, type ProfilerSnapshot } from '../game/profiler';

interface ProfilerPanelProps {
  getSnapshot: () => ProfilerSnapshot | null;
  onResetPeaks: () => void;
  onTogglePass: (bit: number, on: boolean) => void;
  onResetToggles: () => void;
  onStartSweep: () => void;
  onCancelSweep: () => void;
  onToggleInvulnerable: (on: boolean) => void;
}

async function copyTextSafe(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Continúa al respaldo con textarea temporal (útil dentro de iframes restringidos)
  }
  try {
    const area = document.createElement('textarea');
    area.value = text;
    area.setAttribute('readonly', '');
    area.style.position = 'fixed';
    area.style.opacity = '0';
    area.style.left = '-9999px';
    document.body.appendChild(area);
    area.select();
    area.setSelectionRange(0, text.length);
    const ok = document.execCommand('copy');
    document.body.removeChild(area);
    return ok;
  } catch {
    return false;
  }
}

function fmtShortClock(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${m}:${r < 10 ? '0' : ''}${r}`;
}

function fmtDelta(v: number): string {
  return `${v >= 0 ? '+' : ''}${v.toFixed(1)}`;
}

export function ProfilerPanel({
  getSnapshot,
  onResetPeaks,
  onTogglePass,
  onResetToggles,
  onStartSweep,
  onCancelSweep,
  onToggleInvulnerable,
}: ProfilerPanelProps) {
  const [open, setOpen] = useState(false);
  const [snap, setSnap] = useState<ProfilerSnapshot | null>(null);
  const [copied, setCopied] = useState<'idle' | 'ok' | 'err'>('idle');

  useEffect(() => {
    if (!open) return;
    setSnap(getSnapshot());
    const id = window.setInterval(() => {
      setSnap(getSnapshot());
    }, 300);
    return () => window.clearInterval(id);
  }, [open, getSnapshot]);

  // Al desmontar el panel, restaurar capas y cancelar cualquier barrido activo
  useEffect(() => {
    return () => {
      onCancelSweep();
      onResetToggles();
    };
  }, [onCancelSweep, onResetToggles]);

  const handleToggleOpen = () => {
    setOpen((prev) => {
      if (prev) {
        onCancelSweep();
        onResetToggles();
      }
      return !prev;
    });
  };

  const handleCopy = async () => {
    const latest = getSnapshot();
    if (!latest) return;
    setSnap(latest);
    const ok = await copyTextSafe(latest.reportText);
    setCopied(ok ? 'ok' : 'err');
    window.setTimeout(() => setCopied('idle'), 1600);
  };

  const handleReset = () => {
    onResetPeaks();
    setSnap(getSnapshot());
  };

  const handlePassClick = (bit: number, currentOn: boolean) => {
    onTogglePass(bit, !currentOn);
    setSnap(getSnapshot());
  };

  const handleAllOn = () => {
    onResetToggles();
    setSnap(getSnapshot());
  };

  const handleSweep = () => {
    if (snap?.sweepActive) {
      onCancelSweep();
    } else {
      onStartSweep();
    }
    setSnap(getSnapshot());
  };

  const handleToggleInv = () => {
    const next = !snap?.debugInvulnerable;
    onToggleInvulnerable(next);
    setSnap(getSnapshot());
  };

  const anyOff = snap ? PROF_TOGGLE_DEFS.some((d) => !snap.toggles[d.key]) : false;

  return (
    <div
      onPointerDown={(e) => e.stopPropagation()}
      onPointerMove={(e) => e.stopPropagation()}
      onPointerUp={(e) => e.stopPropagation()}
      className="fixed right-3 top-[max(3.15rem,calc(env(safe-area-inset-top)+2.4rem))] z-30 flex flex-col items-end gap-1.5 font-mono text-[10.5px] text-[#D8D2C6]"
    >
      <button
        type="button"
        onClick={handleToggleOpen}
        className="border border-[#D8D2C6]/45 bg-[#060607]/90 px-2.5 py-1 tracking-wider uppercase active:bg-[#D8D2C6] active:text-[#060607]"
      >
        {open ? 'Cerrar' : snap?.sweepActive ? 'Barrido...' : 'Profiler'}
      </button>

      {open && snap && (
        <section className="max-h-[72vh] w-[292px] max-w-[calc(100vw-1.5rem)] overflow-y-auto overscroll-contain border border-[#D8D2C6]/45 bg-[#060607]/95 p-2.5 leading-snug tabular-nums">
          <div className="flex items-baseline justify-between border-b border-[#D8D2C6]/20 pb-1">
            <span className="text-sm font-semibold">{snap.fpsAvg.toFixed(1)} FPS</span>
            <span className="text-[10px] text-[#D8D2C6]/65">
              mín {snap.fpsMin.toFixed(0)} · {snap.frameAvgMs.toFixed(1)}ms
            </span>
          </div>

          <div className="mt-1 truncate text-[9.5px] text-[#D8D2C6]/55" title={snap.glRendererName}>
            GPU: {snap.glRendererName}
          </div>

          {anyOff && snap.hasBaseline && (
            <div className="mt-1.5 border border-[#861A1E]/70 bg-[#861A1E]/18 px-1.5 py-1 text-[9.5px]">
              <div className="flex justify-between">
                <span className="text-[#D8D2C6]/75">Delta vs ON</span>
                <span>
                  f {fmtDelta(snap.frameAvgMs - snap.baselineFrameMs)} · gl{' '}
                  {fmtDelta(snap.glAvgMs - snap.baselineGlMs)} · w{' '}
                  {fmtDelta(snap.gapAvgMs - snap.baselineGapMs)}ms
                </span>
              </div>
            </div>
          )}

          <div className="mt-1.5 space-y-0.5 text-[9.5px]">
            <div className="flex justify-between">
              <span className="text-[#D8D2C6]/60">Frame p95 / max</span>
              <span>
                {snap.frameP95Ms.toFixed(1)} / {snap.frameMaxMs.toFixed(1)} ms
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-[#D8D2C6]/60">Upd / JS / GL / Wait</span>
              <span>
                {snap.updateAvgMs.toFixed(1)} / {Math.max(0, snap.renderAvgMs - snap.glAvgMs).toFixed(1)} /{' '}
                {snap.glAvgMs.toFixed(1)} / {snap.gapAvgMs.toFixed(1)}
              </span>
            </div>

            <div className="mt-1 border-t border-[#D8D2C6]/15 pt-1 text-[9px] text-[#D8D2C6]/55">
              Sub-etapas JS (ms)
            </div>
            <div className="grid grid-cols-3 gap-x-2 gap-y-0.5 text-[9.5px]">
              <div className="flex justify-between">
                <span className="text-[#D8D2C6]/55">msk</span>
                <span>{snap.maskAvgMs.toFixed(2)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#D8D2C6]/55">man</span>
                <span>{snap.stainsAvgMs.toFixed(2)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#D8D2C6]/55">pfx</span>
                <span>{snap.floorFxAvgMs.toFixed(2)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#D8D2C6]/55">ojo</span>
                <span>{snap.voidEyesAvgMs.toFixed(2)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#D8D2C6]/55">prs</span>
                <span>{snap.preyAvgMs.toFixed(2)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#D8D2C6]/55">jef</span>
                <span>{snap.bossAvgMs.toFixed(2)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#D8D2C6]/55">min</span>
                <span>{snap.minibossAvgMs.toFixed(2)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#D8D2C6]/55">hor</span>
                <span>{snap.hordeAvgMs.toFixed(2)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#D8D2C6]/55">mut</span>
                <span>{snap.mutFxAvgMs.toFixed(2)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#D8D2C6]/55">cri</span>
                <span>{snap.creatureAvgMs.toFixed(2)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#D8D2C6]/55">upl</span>
                <span>{snap.uploadAvgMs.toFixed(2)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#D8D2C6]/55">pjs</span>
                <span>{snap.postJsAvgMs.toFixed(2)}</span>
              </div>
            </div>

            <div className="flex justify-between border-t border-[#D8D2C6]/15 pt-1">
              <span className="text-[#D8D2C6]/60">DC · Tri · Aros</span>
              <span>
                {snap.drawCallsAvg} · {snap.trianglesAvg} · {snap.tempRingsActive}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-[#D8D2C6]/60">Tirones &gt;16/&gt;34/&gt;50/&gt;100</span>
              <span>
                {snap.slowFrames60}/{snap.slowFrames30}/{snap.slowFrames20}/{snap.slowFrames10}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-[#D8D2C6]/60">GPU real</span>
              <span>
                {snap.gpuBufW}×{snap.gpuBufH} (dpr {snap.dpr.toFixed(2)})
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-[#D8D2C6]/60">Enem a/d · Manch d/x</span>
              <span>
                {snap.enemiesActive}/{snap.enemiesDrawn} · {snap.stainsDrawn}/{snap.stainsCulled}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-[#D8D2C6]/60">Ritmo</span>
              <span>
                {fmtShortClock(snap.directorElapsed)} · {snap.directorPhase}
                {snap.bossVisibleOnScreen ? ' [J]' : ''}
                {snap.minibossVisible ? ' [M]' : ''}
              </span>
            </div>

            {snap.worstSpike && (
              <div className="border-t border-[#D8D2C6]/15 pt-1 text-[9px] text-[#D8D2C6]/80">
                <div className="flex justify-between">
                  <span className="text-[#D8D2C6]/60">
                    Peor pico [{fmtShortClock(snap.worstSpike.elapsed)}]
                  </span>
                  <span>{snap.worstSpike.frameMs.toFixed(1)}ms</span>
                </div>
                <div className="text-[#D8D2C6]/65">
                  upd {snap.worstSpike.updateMs.toFixed(1)} · gl {snap.worstSpike.glMs.toFixed(1)} · wait{' '}
                  {snap.worstSpike.gapMs.toFixed(1)} · hor {snap.worstSpike.hordeMs.toFixed(1)} · jef{' '}
                  {snap.worstSpike.bossMs.toFixed(1)} · upl {snap.worstSpike.uploadMs.toFixed(1)}
                </div>
              </div>
            )}

            {snap.worstBucket && (
              <div className="flex justify-between border-t border-[#D8D2C6]/15 pt-1">
                <span className="text-[#D8D2C6]/60">
                  Peor 2s [{fmtShortClock(snap.worstBucket.elapsed)}]
                </span>
                <span>
                  {snap.worstBucket.fps.toFixed(0)}fps · gl{snap.worstBucket.glMs.toFixed(1)} · st
                  {snap.worstBucket.stains}
                </span>
              </div>
            )}
          </div>

          <div className="mt-2 border-t border-[#D8D2C6]/20 pt-1.5">
            <div className="mb-1 flex items-center justify-between text-[9px] uppercase tracking-wider text-[#D8D2C6]/60">
              <span>Capas A/B (rojo = OFF)</span>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={handleToggleInv}
                  className={`border px-1.5 py-0.5 text-[8.5px] font-semibold ${
                    snap.debugInvulnerable
                      ? 'border-[#EAE4D8] bg-[#EAE4D8] text-[#060607]'
                      : 'border-[#D8D2C6]/35 text-[#D8D2C6] active:bg-[#D8D2C6]/20'
                  }`}
                >
                  {snap.debugInvulnerable ? 'INV ON' : 'INV'}
                </button>
                <button
                  type="button"
                  onClick={handleAllOn}
                  className="border border-[#D8D2C6]/35 px-1.5 py-0.5 text-[8.5px] text-[#D8D2C6] active:bg-[#D8D2C6]/20"
                >
                  Todo ON
                </button>
              </div>
            </div>
            <div className="grid grid-cols-5 gap-1">
              {PROF_TOGGLE_DEFS.map((def) => {
                const isOn = snap.toggles[def.key];
                return (
                  <button
                    key={def.key}
                    type="button"
                    disabled={snap.sweepActive}
                    onClick={() => handlePassClick(def.bit, isOn)}
                    className={`border py-1 text-[9px] font-semibold tracking-wide transition-colors ${
                      isOn
                        ? 'border-[#D8D2C6]/35 bg-[#D8D2C6]/10 text-[#D8D2C6]'
                        : 'border-[#9E2126] bg-[#861A1E] text-[#EAE4D8]'
                    } disabled:opacity-45`}
                  >
                    {def.label}
                  </button>
                );
              })}
            </div>
          </div>

          {snap.sweepActive && (
            <div className="mt-2 border border-[#D8D2C6]/35 bg-[#D8D2C6]/8 p-1.5">
              <div className="flex justify-between text-[9.5px]">
                <span>Barrido: {snap.sweepLabel}</span>
                <span>{Math.round(snap.sweepProgress * 100)}%</span>
              </div>
              <div className="mt-1 h-[3px] w-full bg-[#D8D2C6]/18">
                <div
                  className="h-full bg-[#D8D2C6]"
                  style={{ width: `${Math.round(snap.sweepProgress * 100)}%` }}
                />
              </div>
            </div>
          )}

          {snap.sweepResults.length > 0 && (
            <div className="mt-2 border-t border-[#D8D2C6]/20 pt-1.5 text-[9px]">
              <div className="mb-0.5 flex justify-between text-[#D8D2C6]/60">
                <span>Barrido (base {snap.sweepBaseFrameMs.toFixed(1)}ms)</span>
                <span>Δf / Δgl / Δwait</span>
              </div>
              <div className="space-y-0.5">
                {snap.sweepResults.map((r) => (
                  <div
                    key={r.label}
                    className={`flex justify-between ${
                      r.deltaFrameMs <= -1.5 ? 'text-[#EAE4D8] font-semibold' : 'text-[#D8D2C6]/75'
                    }`}
                  >
                    <span>OFF {r.label}</span>
                    <span>
                      {fmtDelta(r.deltaFrameMs)} / {fmtDelta(r.deltaGlMs)} / {fmtDelta(r.deltaGapMs)}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}

          <div className="mt-2.5 grid grid-cols-3 gap-1">
            <button
              type="button"
              onClick={handleSweep}
              className={`border py-1.5 text-[9.5px] font-semibold tracking-wider uppercase ${
                snap.sweepActive
                  ? 'border-[#9E2126] bg-[#861A1E] text-[#EAE4D8]'
                  : 'border-[#D8D2C6]/55 bg-[#D8D2C6]/12 text-[#EAE4D8] active:bg-[#D8D2C6]/25'
              }`}
            >
              {snap.sweepActive ? 'Parar' : 'Barrido'}
            </button>
            <button
              type="button"
              onClick={() => void handleCopy()}
              className="bg-[#D8D2C6] py-1.5 text-[9.5px] font-semibold tracking-wider uppercase text-[#060607] active:opacity-80"
            >
              {copied === 'ok' ? 'Copiado' : copied === 'err' ? 'Error' : 'Copiar'}
            </button>
            <button
              type="button"
              onClick={handleReset}
              className="border border-[#D8D2C6]/45 py-1.5 text-[9.5px] tracking-wider uppercase text-[#D8D2C6] active:bg-[#D8D2C6]/20"
            >
              Picos 0
            </button>
          </div>
        </section>
      )}
    </div>
  );
}
