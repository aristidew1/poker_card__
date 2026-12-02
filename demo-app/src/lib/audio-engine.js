// Physically-modeled procedural Web Audio engine for Local Poker Speakeasy.
// Synthesizes wool-felt card friction, glossy cardstock snap, multi-modal clay
// chip clacks, subtle card-peek rustle, and warm filtered speakeasy ambience.

export class SpeakeasyAudio {
  constructor() {
    this.AudioCtx = window.AudioContext || window.webkitAudioContext;
    this.ctx = null;
    this.enabled = false;
    this.master = null;
    this.sfxGain = null;
    this.ambienceGain = null;
    this.noiseBuffer = null;
    this.pinkBuffer = null;
    this.ambienceDepth = 0;
    this.ambienceDucked = false;
  }

  get supported() {
    return Boolean(this.AudioCtx);
  }

  async toggle() {
    if (!this.supported) return false;
    this.enabled = !this.enabled;
    if (this.enabled) {
      if (!this.ctx) this._init();
      try {
        await this.ctx.resume();
      } catch {
        this.enabled = false;
      }
    }
    this._syncGains();
    if (this.enabled) this.playChipTap(0.15);
    return this.enabled;
  }

  setScrollAmbience(depth01) {
    this.ambienceDepth = depth01;
    this._syncAmbience();
  }

  duckAmbience(active) {
    this.ambienceDucked = active;
    this._syncAmbience();
  }

  _syncAmbience() {
    if (!this.ambienceGain || !this.ctx) return;
    const level = 0.032 + this.ambienceDepth * 0.022;
    const target = this.enabled ? level * (this.ambienceDucked ? 0.18 : 1) : 0;
    this.ambienceGain.gain.setTargetAtTime(target, this.ctx.currentTime, 0.14);
  }

  _init() {
    const ctx = new this.AudioCtx();
    this.ctx = ctx;

    this.master = ctx.createGain();
    this.master.gain.value = 0.85;
    this.master.connect(ctx.destination);

    this.sfxGain = ctx.createGain();
    this.sfxGain.gain.value = 0;
    this.sfxGain.connect(this.master);

    this.ambienceGain = ctx.createGain();
    this.ambienceGain.gain.value = 0;
    this.ambienceGain.connect(this.master);

    // White noise buffer (0.6s)
    this.noiseBuffer = ctx.createBuffer(1, Math.ceil(ctx.sampleRate * 0.6), ctx.sampleRate);
    const white = this.noiseBuffer.getChannelData(0);
    for (let i = 0; i < white.length; i++) white[i] = Math.random() * 2 - 1;

    // Pink-ish warm noise buffer (4s loop) for velvet room tone & felt friction
    this.pinkBuffer = ctx.createBuffer(1, ctx.sampleRate * 4, ctx.sampleRate);
    const pink = this.pinkBuffer.getChannelData(0);
    let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0;
    for (let i = 0; i < pink.length; i++) {
      const w = Math.random() * 2 - 1;
      b0 = 0.99886 * b0 + w * 0.0555179;
      b1 = 0.99332 * b1 + w * 0.0750759;
      b2 = 0.96900 * b2 + w * 0.1538520;
      b3 = 0.86650 * b3 + w * 0.3104856;
      b4 = 0.55000 * b4 + w * 0.5329522;
      b5 = -0.7616 * b5 - w * 0.0168980;
      pink[i] = (b0 + b1 + b2 + b3 + b4 + b5 + w * 0.5362) * 0.045;
    }

    // Warm speakeasy room ambience: filtered pink room air + very faint warm Rhodes Dm9 pad
    const room = ctx.createBufferSource();
    room.buffer = this.pinkBuffer;
    room.loop = true;
    const roomLP = ctx.createBiquadFilter();
    roomLP.type = 'lowpass';
    roomLP.frequency.value = 380;
    const roomHP = ctx.createBiquadFilter();
    roomHP.type = 'highpass';
    roomHP.frequency.value = 75;
    room.connect(roomLP).connect(roomHP).connect(this.ambienceGain);
    room.start();

    // Soft distant speakeasy chord drone (D3, F3, A3, C4, E4 ultra-lowpassed)
    const chordFreqs = [146.83, 174.61, 220.0, 261.63, 329.63];
    const padFilter = ctx.createBiquadFilter();
    padFilter.type = 'lowpass';
    padFilter.frequency.value = 420;
    const padGain = ctx.createGain();
    padGain.gain.value = 0.08;
    padFilter.connect(padGain).connect(this.ambienceGain);

    for (const freq of chordFreqs) {
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.value = freq;
      osc.connect(padFilter);
      osc.start();
    }
  }

  _syncGains() {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    this.sfxGain.gain.setTargetAtTime(this.enabled ? 1 : 0, now, 0.02);
    this._syncAmbience();
  }

  _panner(pan) {
    if (this.ctx.createStereoPanner) {
      const p = this.ctx.createStereoPanner();
      p.pan.value = Math.max(-0.9, Math.min(0.9, pan));
      p.connect(this.sfxGain);
      return p;
    }
    return this.sfxGain;
  }

  // Card sliding across wool felt
  playCardSlide(pan = 0, delay = 0) {
    if (!this.enabled || this.ctx?.state !== 'running') return;
    const now = this.ctx.currentTime + delay;
    const out = this._panner(pan);

    const src = this.ctx.createBufferSource();
    src.buffer = this.pinkBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(980, now);
    filter.frequency.exponentialRampToValueAtTime(340, now + 0.24);
    filter.Q.value = 1.1;

    const env = this.ctx.createGain();
    env.gain.setValueAtTime(0.0008, now);
    env.gain.exponentialRampToValueAtTime(0.24, now + 0.035);
    env.gain.exponentialRampToValueAtTime(0.0008, now + 0.25);

    src.connect(filter).connect(env).connect(out);
    src.start(now, Math.random() * 2, 0.28);
  }

  // Crisp glossy paper snap/flip
  playCardFlip(pan = 0, delay = 0) {
    if (!this.enabled || this.ctx?.state !== 'running') return;
    const now = this.ctx.currentTime + delay;
    const out = this._panner(pan);

    // High cardstock snap
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const hp = this.ctx.createBiquadFilter();
    hp.type = 'bandpass';
    hp.frequency.setValueAtTime(2400, now);
    hp.frequency.exponentialRampToValueAtTime(860, now + 0.065);
    hp.Q.value = 1.6;

    const env = this.ctx.createGain();
    env.gain.setValueAtTime(0.001, now);
    env.gain.exponentialRampToValueAtTime(0.16, now + 0.006);
    env.gain.exponentialRampToValueAtTime(0.001, now + 0.075);

    src.connect(hp).connect(env).connect(out);
    src.start(now, 0, 0.09);

    // Subtle table thump resonance
    const body = this.ctx.createOscillator();
    body.type = 'sine';
    body.frequency.setValueAtTime(165, now);
    body.frequency.exponentialRampToValueAtTime(68, now + 0.055);
    const bodyEnv = this.ctx.createGain();
    bodyEnv.gain.setValueAtTime(0.06, now);
    bodyEnv.gain.exponentialRampToValueAtTime(0.001, now + 0.06);
    body.connect(bodyEnv).connect(out);
    body.start(now);
    body.stop(now + 0.065);
  }

  // Soft rustle when peeking at hole cards
  playPeek() {
    if (!this.enabled || this.ctx?.state !== 'running') return;
    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.pinkBuffer;
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(1650, now);
    bp.Q.value = 2.0;

    const env = this.ctx.createGain();
    env.gain.setValueAtTime(0.001, now);
    env.gain.exponentialRampToValueAtTime(0.08, now + 0.02);
    env.gain.exponentialRampToValueAtTime(0.001, now + 0.11);

    src.connect(bp).connect(env).connect(this.sfxGain);
    src.start(now, Math.random() * 2, 0.12);
  }

  // Realistic clay casino chip clack using inharmonic modal partials
  playChipTap(pan = 0, delay = 0, weight = 1) {
    if (!this.enabled || this.ctx?.state !== 'running') return;
    const now = this.ctx.currentTime + delay;
    const out = this._panner(pan);

    const modes = [
      { f: 2780, a: 0.055, d: 0.038 },
      { f: 4190, a: 0.042, d: 0.028 },
      { f: 5940, a: 0.024, d: 0.019 },
    ];
    const jitter = 0.96 + Math.random() * 0.08;

    for (const m of modes) {
      const osc = this.ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.value = m.f * jitter * (1.09 - weight * 0.09);
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.0005, now);
      g.gain.linearRampToValueAtTime(m.a * weight, now + 0.0018);
      g.gain.exponentialRampToValueAtTime(0.0004, now + m.d);
      osc.connect(g).connect(out);
      osc.start(now);
      osc.stop(now + m.d + 0.005);
    }

    // Ceramic impact transient
    const click = this.ctx.createBufferSource();
    click.buffer = this.noiseBuffer;
    const f = this.ctx.createBiquadFilter();
    f.type = 'highpass';
    f.frequency.value = 2200;
    const cg = this.ctx.createGain();
    cg.gain.setValueAtTime(0.08 * weight, now);
    cg.gain.exponentialRampToValueAtTime(0.001, now + 0.014);
    click.connect(f).connect(cg).connect(out);
    click.start(now, 0, 0.02);
  }

  playChipsCascade(count = 4, pan = 0) {
    for (let i = 0; i < count; i++) {
      this.playChipTap(pan + (i - count / 2) * 0.06, i * 0.048 + Math.random() * 0.014);
    }
  }
}
