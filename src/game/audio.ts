// Sintetizador procedural Web Audio API para Umbra (Lote 1: combate y movimiento).
// Diseño estrictamente orgánico, oscuro, viscoso y óseo:
// - Cero pitidos arcade ni frecuencias agudas estridentes (master low-pass cálido ~1.9 kHz).
// - Buffers de ruido marrón/rosa y modulación burbujeante prehorneados una sola vez.
// - Cooldowns por sonido y limitador dinámico para mezclar cientos de bajas sin saturar.

const MUTE_STORAGE_KEY = 'umbra_audio_muted';

class GameAudio {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private masterFilter: BiquadFilterNode | null = null;
  private compressor: DynamicsCompressorNode | null = null;
  private shaper: WaveShaperNode | null = null;
  private brownBuf: AudioBuffer | null = null;
  private pinkBuf: AudioBuffer | null = null;
  private whiteBuf: AudioBuffer | null = null;
  private paperRipBuf: AudioBuffer | null = null;
  private tapBuf: AudioBuffer | null = null;
  private softCurve: Float32Array<ArrayBuffer> | null = null;

  private muted = false;
  private unlocked = false;
  private rng = 0x51f2c9a3;
  private unlockListeners: Array<(ctx: AudioContext) => void> = [];

  // Cooldowns y densidad en ms (performance.now()) para fluidez continua en hordas masivas
  private lastShootMs = 0;
  private lastHitMs = 0;
  private lastDeathMs = 0;
  private lastCoreDeathMs = 0;
  private lastGrabMs = 0;
  private lastDevourMs = 0;
  private lastEatPreyMs = 0;
  private lastHurtMs = 0;
  private lastStepMs = 0;
  private hitHeat = 0;
  private deathHeat = 0;
  private shootStep = 0;
  private tongueStep = 0;

  constructor() {
    try {
      this.muted = window.localStorage.getItem(MUTE_STORAGE_KEY) === '1';
    } catch {
      this.muted = false;
    }
  }

  private rand(): number {
    let s = this.rng;
    s ^= s << 13;
    s ^= s >>> 17;
    s ^= s << 5;
    this.rng = s >>> 0;
    return (this.rng & 0x00ffffff) / 0x01000000;
  }

  private jitter(spread: number): number {
    return 1 + (this.rand() - 0.5) * spread;
  }

  private decayHeat(prevHeat: number, elapsedMs: number, halfLifeMs: number): number {
    if (prevHeat <= 0 || elapsedMs <= 0) return prevHeat;
    return prevHeat * Math.exp(-elapsedMs / halfLifeMs);
  }

  getContext(): AudioContext | null {
    return this.ctx;
  }

  onUnlock(cb: (ctx: AudioContext) => void): () => void {
    this.unlockListeners.push(cb);
    if (this.ctx) {
      cb(this.ctx);
    }
    return () => {
      const idx = this.unlockListeners.indexOf(cb);
      if (idx !== -1) this.unlockListeners.splice(idx, 1);
    };
  }

  isMuted(): boolean {
    return this.muted;
  }

  setMuted(value: boolean): void {
    this.muted = value;
    try {
      window.localStorage.setItem(MUTE_STORAGE_KEY, value ? '1' : '0');
    } catch {
      // Sin almacenamiento disponible
    }
    if (this.masterGain && this.ctx) {
      const now = this.ctx.currentTime;
      this.masterGain.gain.cancelScheduledValues(now);
      this.masterGain.gain.setTargetAtTime(value ? 0 : 0.8, now, 0.025);
    }
  }

  toggleMute(): boolean {
    this.setMuted(!this.muted);
    if (!this.muted) {
      this.unlock();
    }
    return this.muted;
  }

  unlock(): void {
    if (typeof window === 'undefined') return;
    if (!this.ctx) {
      const AudioCtor =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtor) return;

      const ctx = new AudioCtor();
      this.ctx = ctx;

      // Bus maestro cálido: low-pass suave que respira sin brillo estridente
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 2150;
      filter.Q.value = 0.55;

      // Compresor transparente: evita que explosiones ahoguen o corten disparos/pasos
      const comp = ctx.createDynamicsCompressor();
      comp.threshold.value = -14;
      comp.knee.value = 24;
      comp.ratio.value = 3.6;
      comp.attack.value = 0.008;
      comp.release.value = 0.18;

      const master = ctx.createGain();
      master.gain.value = this.muted ? 0 : 0.8;

      filter.connect(comp);
      comp.connect(master);
      master.connect(ctx.destination);

      this.masterFilter = filter;
      this.compressor = comp;
      this.masterGain = master;

      // Curva de saturación cálida tipo cinta/membrana
      const curve = new Float32Array(new ArrayBuffer(256 * 4));
      for (let i = 0; i < 256; i++) {
        const x = (i / 127.5) - 1;
        curve[i] = Math.tanh(x * 2.0) * 0.92;
      }
      this.softCurve = curve;
      const shaper = ctx.createWaveShaper();
      shaper.curve = curve;
      shaper.oversample = 'none';
      shaper.connect(filter);
      this.shaper = shaper;

      this.bakeNoiseBuffers(ctx);
      this.unlocked = true;
      for (let i = 0; i < this.unlockListeners.length; i++) {
        this.unlockListeners[i](ctx);
      }
    }

    if (this.ctx && this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => {});
    }
  }

  private bakeNoiseBuffers(ctx: AudioContext): void {
    const sr = ctx.sampleRate;
    const len = Math.floor(sr * 2.4);

    // Ruido marrón profundo (base de impactos, pasos, agua densa y golpes)
    const brown = ctx.createBuffer(1, len, sr);
    const bData = brown.getChannelData(0);
    let last = 0;
    for (let i = 0; i < len; i++) {
      const white = this.rand() * 2 - 1;
      last = (last + 0.055 * white) / 1.055;
      bData[i] = Math.max(-1, Math.min(1, last * 2.9));
    }
    this.brownBuf = brown;

    // Ruido rosa cálido (textura fibrosa / tinta / hueso seco)
    const pink = ctx.createBuffer(1, len, sr);
    const pData = pink.getChannelData(0);
    let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
    for (let i = 0; i < len; i++) {
      const white = this.rand() * 2 - 1;
      b0 = 0.99886 * b0 + white * 0.0555179;
      b1 = 0.99332 * b1 + white * 0.0750759;
      b2 = 0.96900 * b2 + white * 0.1538520;
      b3 = 0.86650 * b3 + white * 0.3104856;
      b4 = 0.55000 * b4 + white * 0.5329522;
      b5 = -0.7616 * b5 - white * 0.0168980;
      const sample = b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362;
      b6 = white * 0.115926;
      pData[i] = Math.max(-1, Math.min(1, sample * 0.14));
    }
    this.pinkBuf = pink;

    // Ruido blanco seco (chasquido cristalino y ráfagas de tinta/papel)
    const whiteLen = Math.floor(sr * 0.8);
    const white = ctx.createBuffer(1, whiteLen, sr);
    const wData = white.getChannelData(0);
    for (let i = 0; i < whiteLen; i++) {
      wData[i] = this.rand() * 2 - 1;
    }
    this.whiteBuf = white;

    // Textura prehorneada de papel rasgándose (picos irregulares fibrosos secos)
    const ripLen = Math.floor(sr * 0.75);
    const rip = ctx.createBuffer(1, ripLen, sr);
    const rData = rip.getChannelData(0);
    let env = 0;
    let hold = 0;
    for (let i = 0; i < ripLen; i++) {
      if (hold <= 0) {
        hold = 10 + Math.floor(this.rand() * 58);
        env = this.rand() < 0.36 ? 0.2 + this.rand() * 0.24 : 0.65 + this.rand() * 0.35;
      }
      hold--;
      const raw = this.rand() * 2 - 1;
      const grit = raw * raw * raw;
      rData[i] = (raw * 0.55 + grit * 0.85) * env;
    }
    this.paperRipBuf = rip;

    // Impulso prehorneado de "tap" suave en micrófono (volumen 100% consistente en cada disparo, sin azar de silencio)
    const tapLen = Math.floor(sr * 0.14);
    const tap = ctx.createBuffer(1, tapLen, sr);
    const tData = tap.getChannelData(0);
    let lp = 0;
    for (let i = 0; i < tapLen; i++) {
      const u = i / sr;
      // Envolvente orgánica de membrana: ataque muy rápido y caída suave y densa
      const env = Math.min(1, u / 0.0028) * Math.exp(-u * 38);
      const body = Math.sin(2 * Math.PI * (152 * u - 46 * u * u / 0.14));
      const thumpNoise = this.rand() * 2 - 1;
      lp = lp * 0.86 + thumpNoise * 0.14;
      tData[i] = Math.max(-1, Math.min(1, (body * 0.72 + lp * 1.15) * env * 1.12));
    }
    this.tapBuf = tap;
  }

  private getReadyCtx(): AudioContext | null {
    if (this.muted || !this.unlocked || !this.ctx || !this.masterFilter) return null;
    if (this.ctx.state !== 'running') return null;
    return this.ctx;
  }

  private playNoise(
    ctx: AudioContext,
    buf: AudioBuffer,
    dest: AudioNode,
    now: number,
    dur: number,
    filterType: BiquadFilterType,
    freqStart: number,
    freqEnd: number,
    q: number,
    gainPeak: number,
    attack = 0.005
  ): void {
    const safeDur = Math.max(0.012, Math.min(dur, buf.duration - 0.12));
    const maxOffset = Math.max(0, buf.duration - safeDur - 0.1);
    const offset = maxOffset > 0 ? this.rand() * maxOffset : 0;

    const src = ctx.createBufferSource();
    src.buffer = buf;

    const filter = ctx.createBiquadFilter();
    filter.type = filterType;
    filter.frequency.setValueAtTime(Math.max(45, freqStart), now);
    filter.frequency.exponentialRampToValueAtTime(Math.max(40, freqEnd), now + safeDur);
    filter.Q.value = q;

    const atk = Math.min(safeDur * 0.42, Math.max(0.002, attack));
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(Math.max(0.0002, gainPeak), now + atk);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + safeDur);
    gain.gain.linearRampToValueAtTime(0, now + safeDur + 0.014);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(dest);

    // Holgura extra en stop() para que ningún filtro resonante se corte a la mitad
    src.start(now, offset, safeDur + 0.085);
    src.stop(now + safeDur + 0.09);
  }

  private playTone(
    ctx: AudioContext,
    dest: AudioNode,
    now: number,
    dur: number,
    type: OscillatorType,
    freqStart: number,
    freqEnd: number,
    gainPeak: number,
    attack = 0.005
  ): void {
    const safeDur = Math.max(0.014, dur);
    const osc = ctx.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(Math.max(28, freqStart), now);
    osc.frequency.exponentialRampToValueAtTime(Math.max(24, freqEnd), now + safeDur);

    const atk = Math.min(safeDur * 0.42, Math.max(0.002, attack));
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(Math.max(0.0002, gainPeak), now + atk);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + safeDur);
    gain.gain.linearRampToValueAtTime(0, now + safeDur + 0.012);

    osc.connect(gain);
    gain.connect(dest);

    osc.start(now);
    osc.stop(now + safeDur + 0.045);
  }

  // 1. Disparo orgánico sincronizado y consistente: "tap" grave cálido en micrófono, sin ningún tic agudo ni disparos mudos
  playShoot(volleyCount = 1, gainMul = 1.0, heavyTone = false): void {
    const nowMs = performance.now();
    // Guard mínimo solo para evitar apilamiento exacto en el mismo instante; nunca silencia ráfagas normales
    if (gainMul >= 0.99 && nowMs - this.lastShootMs < 28) return;
    if (gainMul < 0.99 && nowMs - this.lastShootMs < 65) return;
    const ctx = this.getReadyCtx();
    if (!ctx || !this.tapBuf || !this.masterFilter || !this.shaper) {
      return;
    }
    this.lastShootMs = nowMs;

    const now = ctx.currentTime;
    const weight = Math.max(0, Math.min(1, (volleyCount - 1) / 7));
    const step = this.shootStep;
    this.shootStep = (this.shootStep + 1) & 3;
    const cycleTilt = step === 0 ? 1.0 : step === 1 ? 1.035 : step === 2 ? 0.97 : 1.015;
    const j = this.jitter(0.08) * cycleTilt;
    const pitchScale = (1.06 - weight * 0.18) * (heavyTone ? 0.88 : 1.0);
    const vol = (0.86 + weight * 0.28) * gainMul * (heavyTone ? 1.14 : 1.0);

    // A) Impulso prehorneado de "tap" en membrana/micrófono (reproducido siempre desde el segundo 0 = volumen exacto)
    const tapSrc = ctx.createBufferSource();
    tapSrc.buffer = this.tapBuf;
    tapSrc.playbackRate.setValueAtTime(Math.max(0.68, Math.min(1.22, j * pitchScale)), now);

    const tapFilter = ctx.createBiquadFilter();
    tapFilter.type = 'lowpass';
    tapFilter.frequency.setValueAtTime(Math.max(180, (440 + weight * 120) * j * (heavyTone ? 0.92 : 1)), now);
    tapFilter.frequency.exponentialRampToValueAtTime(heavyTone ? 95 : 115, now + 0.085);
    tapFilter.Q.value = 0.7;

    const tapGain = ctx.createGain();
    tapGain.gain.setValueAtTime(Math.max(0.05, 0.52 * vol), now);
    tapGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.115);
    tapGain.gain.linearRampToValueAtTime(0, now + 0.128);

    tapSrc.connect(tapFilter);
    tapFilter.connect(tapGain);
    tapGain.connect(this.shaper);
    tapSrc.start(now);
    tapSrc.stop(now + 0.14);

    // B) Golpe grave limpio para redondear presencia en altavoces de móvil y auriculares
    this.playTone(
      ctx,
      this.shaper,
      now,
      (0.082 + weight * 0.022) * (heavyTone ? 1.12 : 1.0),
      'sine',
      168 * j * pitchScale,
      heavyTone ? 40 : 46,
      0.34 * vol,
      0.003
    );
  }

  // 2. Impacto continuo y discreto: blando/pastoso (tinta) o seco/raspado (fibra/púas)
  // enemyKind: 0 maraña, 1 erizo, 2 espiral, 3 gusano, 4 tachón, 5 red, 6 núcleo
  playHit(enemyKind = 0): void {
    const nowMs = performance.now();
    const elapsed = nowMs - this.lastHitMs;
    if (elapsed < 44) return;
    const ctx = this.getReadyCtx();
    if (!ctx || !this.brownBuf || !this.pinkBuf || !this.masterFilter) return;

    this.hitHeat = this.decayHeat(this.hitHeat, elapsed, 130);
    const att = 1 / (1 + this.hitHeat * 0.32);
    this.hitHeat = Math.min(4, this.hitHeat + 1);
    this.lastHitMs = nowMs;

    const now = ctx.currentTime;
    const j = this.jitter(0.18);
    const isFiber = enemyKind === 1 || enemyKind === 3 || enemyKind === 4;
    const isCore = enemyKind === 6;

    if (isCore) {
      // Toque tenso y más hondo sobre el cuerpo rígido del núcleo rojo
      this.playTone(ctx, this.masterFilter, now, 0.056, 'sine', 132 * j, 54 * j, 0.095 * att, 0.003);
      this.playNoise(ctx, this.pinkBuf, this.masterFilter, now, 0.048, 'bandpass', 880 * j, 290 * j, 1.8, 0.14 * att, 0.003);
      return;
    }

    if (isFiber) {
      // Pellizco seco y raspado sobre papel/fibra/púas
      this.playTone(ctx, this.masterFilter, now, 0.046, 'triangle', 148 * j, 68 * j, 0.068 * att, 0.003);
      this.playNoise(ctx, this.pinkBuf, this.masterFilter, now, 0.048, 'bandpass', 1020 * j, 340 * j, 2.0, 0.15 * att, 0.003);
      return;
    }

    // Cuerpo de tinta blanda: toc húmedo pastoso y silencioso
    this.playTone(ctx, this.masterFilter, now, 0.058, 'sine', 112 * j, 48 * j, 0.088 * att, 0.004);
    this.playNoise(ctx, this.brownBuf, this.masterFilter, now, 0.056, 'lowpass', 520 * j, 175 * j, 0.9, 0.145 * att, 0.004);
  }

  // Explosión estilizada de garabato (núcleo rojo): rasgado de papel + ráfaga de tinta seca + pop lo-fi + sub filtrado
  playCoreExplosion(): void {
    const nowMs = performance.now();
    if (nowMs - this.lastCoreDeathMs < 110) return;
    const ctx = this.getReadyCtx();
    if (
      !ctx ||
      !this.brownBuf ||
      !this.pinkBuf ||
      !this.whiteBuf ||
      !this.paperRipBuf ||
      !this.masterFilter ||
      !this.shaper ||
      !this.compressor
    ) {
      return;
    }
    this.lastCoreDeathMs = nowMs;

    const now = ctx.currentTime;
    const j = this.jitter(0.14);

    // 1) Sub-thump filtrado seco y compacto
    this.playTone(ctx, this.shaper, now, 0.22, 'sine', 110 * j, 28, 0.44, 0.003);
    this.playNoise(ctx, this.brownBuf, this.shaper, now, 0.21, 'lowpass', 390 * j, 68, 1.1, 0.42, 0.003);

    // 2) Pop lo-fi tenso en el transitorio inicial (onda cuadrada filtrada)
    const popOsc = ctx.createOscillator();
    popOsc.type = 'square';
    popOsc.frequency.setValueAtTime(320 * j, now);
    popOsc.frequency.exponentialRampToValueAtTime(66 * j, now + 0.044);
    const popFilter = ctx.createBiquadFilter();
    popFilter.type = 'lowpass';
    popFilter.frequency.setValueAtTime(980 * j, now);
    popFilter.Q.value = 1.5;
    const popGain = ctx.createGain();
    popGain.gain.setValueAtTime(0.0001, now);
    popGain.gain.linearRampToValueAtTime(0.22, now + 0.003);
    popGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.048);
    popGain.gain.linearRampToValueAtTime(0, now + 0.06);
    popOsc.connect(popFilter);
    popFilter.connect(popGain);
    popGain.connect(this.compressor);
    popOsc.start(now);
    popOsc.stop(now + 0.085);

    // 3) Rasgado de papel estilizado (seco, sin reverb)
    this.playNoise(
      ctx,
      this.paperRipBuf,
      this.compressor,
      now + 0.004,
      0.12,
      'bandpass',
      2480 * j,
      800 * j,
      1.75,
      0.32,
      0.002
    );

    // 4) Estallido áspero de tinta/garabato: tres micro-rasguños secos escalonados
    this.playNoise(ctx, this.whiteBuf, this.compressor, now + 0.012, 0.036, 'bandpass', 3150 * j, 1080 * j, 2.3, 0.21, 0.002);
    this.playNoise(ctx, this.paperRipBuf, this.compressor, now + 0.042, 0.048, 'bandpass', 2080 * j, 730 * j, 2.0, 0.19, 0.003);
    this.playNoise(ctx, this.pinkBuf, this.compressor, now + 0.072, 0.084, 'bandpass', 1520 * j, 360 * j, 1.7, 0.21, 0.003);
  }

  // 4 & 5. Muerte de enemigo: familia líquida de tinta (0) y familia seca de fibra/garabato (1)
  // con gestos sutiles por cada enemigo para que nada suene repetido ni desconectado
  playDeath(deathKind: number, enemyKind = 0): void {
    if (deathKind === 2 || enemyKind === 6) {
      this.playCoreExplosion();
      return;
    }

    const nowMs = performance.now();
    const elapsed = nowMs - this.lastDeathMs;
    if (elapsed < 40) return;
    const ctx = this.getReadyCtx();
    if (!ctx || !this.brownBuf || !this.pinkBuf || !this.masterFilter) return;

    this.deathHeat = this.decayHeat(this.deathHeat, elapsed, 175);
    const att = 1 / (1 + this.deathHeat * 0.2);
    this.deathHeat = Math.min(3.5, this.deathHeat + 1);
    this.lastDeathMs = nowMs;

    const now = ctx.currentTime;
    const j = this.jitter(0.18);
    const dryDest = this.compressor ?? this.masterFilter;
    const ripBuf = this.paperRipBuf ?? this.pinkBuf;

    // Familia 5: astillas / fibra / papel seco (Erizo=1, Gusano=3, Tachón=4)
    if (deathKind === 1) {
      if (enemyKind === 3) {
        // Gusano: crujido cortito y escalonado como segmentos soltándose
        this.playTone(ctx, this.masterFilter, now, 0.075, 'triangle', 156 * j, 62 * j, 0.11 * att, 0.003);
        this.playNoise(ctx, ripBuf, dryDest, now, 0.056, 'bandpass', 1280 * j, 480 * j, 2.0, 0.16 * att, 0.003);
        this.playNoise(ctx, this.pinkBuf, this.masterFilter, now + 0.032, 0.058, 'bandpass', 960 * j, 340 * j, 2.1, 0.14 * att, 0.003);
        this.playNoise(ctx, this.brownBuf, this.masterFilter, now + 0.06, 0.065, 'bandpass', 520 * j, 190 * j, 1.4, 0.12 * att, 0.004);
        return;
      }

      if (enemyKind === 4) {
        // Tachón: un rasgón único y veloz como trazo fuerte de plumilla
        this.playTone(ctx, this.masterFilter, now, 0.092, 'triangle', 138 * j, 48 * j, 0.12 * att, 0.003);
        this.playNoise(ctx, ripBuf, dryDest, now, 0.105, 'bandpass', 1820 * j, 520 * j, 1.7, 0.21 * att, 0.003);
        this.playNoise(ctx, this.brownBuf, this.masterFilter, now + 0.012, 0.08, 'lowpass', 420 * j, 120 * j, 1.0, 0.15 * att, 0.004);
        return;
      }

      // Erizo / Púas (1): chasquido puntiagudo de varias astillas finas
      this.playTone(ctx, this.masterFilter, now, 0.082, 'triangle', 164 * j, 56 * j, 0.115 * att, 0.003);
      this.playNoise(ctx, ripBuf, dryDest, now, 0.064, 'bandpass', 2100 * j, 760 * j, 2.4, 0.165 * att, 0.002);
      this.playNoise(ctx, this.pinkBuf, this.masterFilter, now + 0.02, 0.088, 'bandpass', 720 * j, 230 * j, 2.2, 0.19 * att, 0.003);
      this.playNoise(ctx, this.brownBuf, this.masterFilter, now + 0.016, 0.072, 'bandpass', 360 * j, 130 * j, 1.3, 0.13 * att, 0.004);
      return;
    }

    // Familia 4: muerte líquida de tinta (Maraña=0, Espiral=2, Red=5)
    if (enemyKind === 2) {
      // Espiral: colapso curvo descendente como un resorte de tinta desenrollándose
      this.playTone(ctx, this.masterFilter, now, 0.13, 'sine', 182 * j, 46 * j, 0.155 * att, 0.005);
      this.playTone(ctx, this.masterFilter, now + 0.024, 0.095, 'sine', 136 * j, 62 * j, 0.085 * att, 0.006);
      this.playNoise(ctx, this.pinkBuf, this.masterFilter, now, 0.125, 'bandpass', 640 * j, 175 * j, 2.2, 0.19 * att, 0.006);
      this.playNoise(ctx, this.brownBuf, this.masterFilter, now + 0.008, 0.088, 'lowpass', 540 * j, 145, 0.95, 0.13 * att, 0.004);
      return;
    }

    if (enemyKind === 5) {
      // Red: más tensa y quebradiza, como grietas abriéndose en papel húmedo
      this.playTone(ctx, this.masterFilter, now, 0.105, 'sine', 124 * j, 44 * j, 0.14 * att, 0.004);
      this.playNoise(ctx, ripBuf, dryDest, now, 0.058, 'bandpass', 1420 * j, 480 * j, 2.1, 0.13 * att, 0.003);
      this.playNoise(ctx, this.pinkBuf, this.masterFilter, now + 0.012, 0.115, 'bandpass', 520 * j, 165 * j, 1.85, 0.2 * att, 0.005);
      this.playNoise(ctx, this.brownBuf, this.masterFilter, now, 0.085, 'lowpass', 560 * j, 155, 0.9, 0.14 * att, 0.004);
      return;
    }

    // Maraña (0): reventón pastoso de tinta con doble micro-burbuja fluida
    this.playTone(ctx, this.masterFilter, now, 0.11, 'sine', 130 * j, 48 * j, 0.165 * att, 0.005);
    this.playTone(ctx, this.masterFilter, now + 0.036, 0.072, 'sine', 158 * j, 78 * j, 0.07 * att, 0.006);
    this.playNoise(ctx, this.pinkBuf, this.masterFilter, now, 0.125, 'bandpass', 460 * j, 155 * j, 1.8, 0.205 * att, 0.005);
    this.playNoise(ctx, this.brownBuf, this.masterFilter, now, 0.09, 'lowpass', 600 * j, 155, 0.9, 0.15 * att, 0.004);
  }

  // 6. Enganche de lengua: dos sensaciones claras y fluidas
  // - Contra presa: latigazo elástico ligero y pellizco limpio
  // - Contra enemigo: tirón grave y tenso con roce húmedo que se siente que golpea y arranca
  playTongueGrab(isEnemy: boolean): void {
    const nowMs = performance.now();
    if (nowMs - this.lastGrabMs < 90) return;
    const ctx = this.getReadyCtx();
    if (!ctx || !this.pinkBuf || !this.brownBuf || !this.masterFilter) return;
    this.lastGrabMs = nowMs;

    const now = ctx.currentTime;
    const step = this.tongueStep;
    this.tongueStep = (this.tongueStep + 1) % 3;
    const tension = step === 0 ? 0.96 : step === 1 ? 1.04 : 1.0;
    const j = this.jitter(0.12) * tension;

    if (!isEnemy) {
      // Presa: elástica, liviana y limpia
      this.playTone(ctx, this.masterFilter, now, 0.068, 'sine', 148 * j, 250 * j, 0.1, 0.006);
      this.playTone(ctx, this.masterFilter, now + 0.048, 0.088, 'sine', 240 * j, 128 * j, 0.08, 0.005);
      this.playNoise(ctx, this.pinkBuf, this.masterFilter, now, 0.115, 'bandpass', 300 * j, 620 * j, 2.2, 0.15, 0.008);
      return;
    }

    // Enemigo: golpe tenso y tirón grave/húmedo
    this.playTone(ctx, this.shaper ?? this.masterFilter, now, 0.095, 'sine', 132 * j, 46 * j, 0.21, 0.004);
    this.playTone(ctx, this.masterFilter, now + 0.014, 0.085, 'triangle', 176 * j, 82 * j, 0.12, 0.004);
    this.playNoise(ctx, this.brownBuf, this.masterFilter, now, 0.12, 'lowpass', 480 * j, 130 * j, 1.1, 0.22, 0.005);
    this.playNoise(ctx, this.pinkBuf, this.masterFilter, now + 0.012, 0.135, 'bandpass', 240 * j, 540 * j, 2.3, 0.19, 0.007);
    this.playNoise(ctx, this.pinkBuf, this.masterFilter, now, 0.032, 'bandpass', 1080 * j, 360 * j, 1.8, 0.11, 0.003);
  }

  // Muerte del gusano gigante: trueno orgánico masivo partiendo el cielo (sincronizado con negativo -> explosión blanca en 0.48s)
  playBossDeath(): void {
    const ctx = this.getReadyCtx();
    if (
      !ctx ||
      !this.brownBuf ||
      !this.pinkBuf ||
      !this.whiteBuf ||
      !this.paperRipBuf ||
      !this.masterFilter ||
      !this.shaper ||
      !this.compressor
    ) {
      return;
    }

    const now = ctx.currentTime;
    const j = this.jitter(0.08);

    // 1) Fisura orgánica inicial (t=0s): el cielo y la masa colosal se resquebrajan durante la fase negativa
    this.playNoise(ctx, this.paperRipBuf, this.compressor, now, 0.26, 'bandpass', 1850 * j, 360, 1.25, 0.42, 0.006);
    this.playNoise(ctx, this.whiteBuf, this.compressor, now + 0.018, 0.11, 'bandpass', 2400 * j, 580, 1.4, 0.28, 0.004);
    this.playNoise(ctx, this.brownBuf, this.shaper, now, 0.56, 'lowpass', 320 * j, 82, 0.9, 0.54, 0.012);
    this.playTone(ctx, this.shaper, now, 0.54, 'sine', 96 * j, 34, 0.44, 0.014);

    // Crepitación eléctrica/ósea creciente justo antes del estallido blanco
    this.playNoise(ctx, this.paperRipBuf, this.compressor, now + 0.18, 0.16, 'bandpass', 1420 * j, 290, 1.4, 0.34, 0.006);
    this.playNoise(ctx, this.pinkBuf, this.masterFilter, now + 0.28, 0.24, 'bandpass', 780 * j, 190, 1.1, 0.32, 0.02);

    // 2) Estruendo principal (t=0.48s, sincronizado con el destello blanco que barre toda la pantalla)
    const blast = now + 0.48;
    // Latigazo seco y colosal del trueno partiendo el aire
    this.playNoise(ctx, this.paperRipBuf, this.compressor, blast, 0.22, 'bandpass', 2650 * j, 420, 1.1, 0.58, 0.003);
    this.playNoise(ctx, this.whiteBuf, this.compressor, blast + 0.005, 0.14, 'bandpass', 1900 * j, 340, 1.15, 0.42, 0.003);
    this.playNoise(ctx, this.pinkBuf, this.masterFilter, blast, 1.45, 'lowpass', 920 * j, 95, 0.75, 0.52, 0.008);

    // Golpe sub-atmosférico de pecho + retumbo profundo que sacude todo
    this.playTone(ctx, this.shaper, blast, 1.15, 'sine', 92 * j, 22, 0.68, 0.008);
    this.playNoise(ctx, this.brownBuf, this.shaper, blast, 1.95, 'lowpass', 410 * j, 48, 0.85, 0.78, 0.01);

    // 3) Réplicas rodantes de trueno real en la distancia (orgánicas, irregulares, sin reverb digital)
    this.playNoise(ctx, this.paperRipBuf, this.masterFilter, blast + 0.16, 0.22, 'bandpass', 980 * j, 240, 1.3, 0.32, 0.015);
    this.playNoise(ctx, this.brownBuf, this.shaper, blast + 0.34, 1.45, 'lowpass', 300 * j, 52, 0.8, 0.56, 0.05);
    this.playNoise(ctx, this.pinkBuf, this.masterFilter, blast + 0.56, 1.15, 'bandpass', 420 * j, 110, 1.1, 0.3, 0.06);
    this.playNoise(ctx, this.brownBuf, this.masterFilter, blast + 0.92, 1.2, 'lowpass', 240 * j, 44, 0.75, 0.36, 0.08);
    this.playTone(ctx, this.shaper, blast + 0.42, 0.95, 'sine', 64 * j, 24, 0.28, 0.04);
  }

  // 6b. Devorar enemigo: trago profundo visceral + leve expansión de aliento
  playDevour(): void {
    const nowMs = performance.now();
    if (nowMs - this.lastDevourMs < 105) return;
    const ctx = this.getReadyCtx();
    if (!ctx || !this.brownBuf || !this.masterFilter) return;
    this.lastDevourMs = nowMs;

    const now = ctx.currentTime;
    const j = this.jitter(0.14);

    // Doble "glug" grave orgánico
    this.playTone(ctx, this.masterFilter, now, 0.12, 'sine', 165 * j, 68 * j, 0.21, 0.008);
    this.playTone(ctx, this.masterFilter, now + 0.068, 0.15, 'sine', 124 * j, 48 * j, 0.19, 0.012);
    this.playNoise(ctx, this.brownBuf, this.masterFilter, now, 0.18, 'bandpass', 360 * j, 110, 1.35, 0.22, 0.012);
  }

  // 7. Comer presa luminosa: resonancia tibia de hueso hueco / aire (sin "coin" arcade)
  playEatPrey(): void {
    const nowMs = performance.now();
    if (nowMs - this.lastEatPreyMs < 85) return;
    const ctx = this.getReadyCtx();
    if (!ctx || !this.brownBuf || !this.masterFilter) return;
    this.lastEatPreyMs = nowMs;

    const now = ctx.currentTime;
    const j = this.jitter(0.1);

    // Acorde cálido y contenido de madera/hueso (quinta grave, sin brillo metálico)
    this.playTone(ctx, this.masterFilter, now, 0.19, 'sine', 216 * j, 204 * j, 0.155, 0.01);
    this.playTone(ctx, this.masterFilter, now + 0.03, 0.23, 'sine', 324 * j, 308 * j, 0.09, 0.014);
    this.playNoise(ctx, this.brownBuf, this.masterFilter, now, 0.14, 'bandpass', 280 * j, 140, 1.05, 0.13, 0.01);
  }

  // 8. Recibir golpe: impacto subterráneo denso + pérdida de aliento
  playPlayerHurt(heavy = false): void {
    const nowMs = performance.now();
    if (nowMs - this.lastHurtMs < 200) return;
    const ctx = this.getReadyCtx();
    if (!ctx || !this.brownBuf || !this.pinkBuf || !this.shaper || !this.masterFilter) return;
    this.lastHurtMs = nowMs;

    const now = ctx.currentTime;
    const j = this.jitter(0.1);
    const boost = heavy ? 1.18 : 1.0;

    this.playTone(ctx, this.shaper, now, 0.28, 'sine', 116 * j, 34, 0.4 * boost, 0.004);
    this.playTone(ctx, this.masterFilter, now + 0.015, 0.24, 'triangle', 74 * j, 30, 0.2 * boost, 0.008);
    this.playNoise(ctx, this.brownBuf, this.shaper, now, 0.27, 'lowpass', 480 * j, 95, 1.0, 0.38 * boost, 0.005);
    this.playNoise(ctx, this.pinkBuf, this.masterFilter, now, 0.2, 'bandpass', 520 * j, 140, 1.3, 0.17, 0.014);
  }

  // 9. Paso sutil de Umbra: toque húmedo de quitina/tinta sobre piedra
  playStep(speedRatio: number): void {
    const nowMs = performance.now();
    const minGap = 155 + (1 - Math.min(1, speedRatio)) * 95;
    if (nowMs - this.lastStepMs < minGap) return;
    const ctx = this.getReadyCtx();
    if (!ctx || !this.brownBuf || !this.masterFilter) return;
    this.lastStepMs = nowMs;

    const now = ctx.currentTime;
    const j = this.jitter(0.28);
    const vol = 0.045 + Math.min(1, speedRatio) * 0.045;
    this.playNoise(ctx, this.brownBuf, this.masterFilter, now, 0.042, 'bandpass', 300 * j, 140 * j, 1.5, vol, 0.005);
  }

  // 10. Ritual completado: el aro se traga todos los ojos y se abre al máximo
  playEyeSwallowWave(): void {
    const ctx = this.getReadyCtx();
    if (!ctx || !this.brownBuf || !this.pinkBuf || !this.shaper || !this.masterFilter) return;

    const now = ctx.currentTime;
    const j = this.jitter(0.05);

    // Succión profunda breve seguida de apertura grave tipo enso/campana apagada
    this.playNoise(ctx, this.brownBuf, this.masterFilter, now, 0.24, 'bandpass', 220 * j, 620 * j, 1.6, 0.24, 0.04);
    this.playTone(ctx, this.shaper, now + 0.14, 0.85, 'sine', 124 * j, 48 * j, 0.42, 0.015);
    this.playTone(ctx, this.masterFilter, now + 0.16, 0.92, 'sine', 186 * j, 168 * j, 0.18, 0.04);
    this.playNoise(ctx, this.pinkBuf, this.masterFilter, now + 0.14, 0.62, 'lowpass', 720 * j, 140, 0.8, 0.28, 0.012);
  }

  // 11. Cierre de oleada: exhalación cálida y eco sutil al cobrar premio
  playWaveClear(): void {
    const ctx = this.getReadyCtx();
    if (!ctx || !this.brownBuf || !this.masterFilter) return;

    const now = ctx.currentTime;
    const j = this.jitter(0.06);

    this.playTone(ctx, this.masterFilter, now, 0.55, 'sine', 196 * j, 184 * j, 0.18, 0.025);
    this.playTone(ctx, this.masterFilter, now + 0.08, 0.68, 'sine', 294 * j, 278 * j, 0.12, 0.04);
    this.playNoise(ctx, this.brownBuf, this.masterFilter, now, 0.46, 'bandpass', 420 * j, 130, 0.95, 0.16, 0.03);
  }

  destroy(): void {
    if (this.ctx) {
      void this.ctx.close().catch(() => {});
      this.ctx = null;
    }
    this.masterGain = null;
    this.masterFilter = null;
    this.compressor = null;
    this.shaper = null;
    this.brownBuf = null;
    this.pinkBuf = null;
    this.whiteBuf = null;
    this.paperRipBuf = null;
    this.tapBuf = null;
    this.unlocked = false;
  }
}

export const gameAudio = new GameAudio();
