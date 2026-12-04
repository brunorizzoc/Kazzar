export type SoundId =
  | 'shot'
  | 'empty'
  | 'reload'
  | 'hit'
  | 'die'
  | 'hurt'
  | 'pick'
  | 'growl'
  | 'step'
  | 'tick'
  | 'tink'
  | 'win'
  | 'lose'
  | 'efire'
  | 'explosion'
  | 'ui';

export class AudioEngine {
  private ctx: AudioContext | null = null;
  private noiseBuf: AudioBuffer | null = null;
  private master: GainNode | null = null;
  private muted = false;

  public unlock(): void {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') {
        void this.ctx.resume();
      }
      return;
    }
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;

    const ac = new AudioCtx();
    const master = ac.createGain();
    master.gain.value = this.muted ? 0 : 0.55;
    master.connect(ac.destination);

    const buf = ac.createBuffer(1, ac.sampleRate, ac.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < data.length; i++) {
      data[i] = Math.random() * 2 - 1;
    }

    // Subtle atmospheric wind bed
    const src = ac.createBufferSource();
    src.buffer = buf;
    src.loop = true;

    const filter = ac.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 300;

    const windGain = ac.createGain();
    windGain.gain.value = 0.045;

    src.connect(filter);
    filter.connect(windGain);
    windGain.connect(master);
    src.start();

    const lfo = ac.createOscillator();
    const lfoGain = ac.createGain();
    lfo.frequency.value = 0.14;
    lfoGain.gain.value = 0.025;
    lfo.connect(lfoGain);
    lfoGain.connect(windGain.gain);
    lfo.start();

    this.ctx = ac;
    this.noiseBuf = buf;
    this.master = master;
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public setMuted(muted: boolean): void {
    this.muted = muted;
    if (this.master && this.ctx) {
      this.master.gain.setTargetAtTime(this.muted ? 0 : 0.55, this.ctx.currentTime, 0.02);
    }
  }

  public toggleMute(): boolean {
    this.setMuted(!this.muted);
    return this.muted;
  }

  public play(id: SoundId): void {
    if (!this.ctx || !this.master || this.muted) return;
    switch (id) {
      case 'shot':
        this.noise(0.2, 5000, 260, 0.8);
        this.tone(170, 40, 0.15, 0.7);
        break;
      case 'empty':
        this.tone(900, 700, 0.04, 0.18, 'square');
        break;
      case 'reload':
        // Realistic multi-stage firearm reload:
        // 1. Mag release & slide-out (metallic latch friction + brass click)
        this.noise(0.08, 3400, 1100, 0.45);
        this.tone(1750, 850, 0.05, 0.28, 'triangle');
        // 2. Fresh magazine insertion & positive click-clack lock
        this.noise(0.09, 1800, 480, 0.55, 0.38);
        this.tone(420, 160, 0.07, 0.38, 'triangle', 0.4);
        this.tone(2100, 1100, 0.04, 0.32, 'sine', 0.44);
        // 3. Bolt release / slide rack chambering (heavy steel snap)
        this.noise(0.14, 2800, 750, 0.65, 0.82);
        this.tone(310, 95, 0.12, 0.5, 'sawtooth', 0.86);
        this.tone(1350, 480, 0.06, 0.3, 'triangle', 0.92);
        break;
      case 'hit':
        this.noise(0.09, 1600, 300, 0.45);
        this.tone(120, 60, 0.09, 0.3);
        break;
      case 'die':
        this.tone(210, 45, 0.45, 0.35, 'sawtooth');
        this.noise(0.25, 900, 100, 0.3);
        break;
      case 'hurt':
        this.tone(110, 55, 0.22, 0.5, 'square');
        this.noise(0.12, 700, 200, 0.4);
        break;
      case 'pick':
        this.tone(660, 990, 0.1, 0.25, 'triangle');
        this.tone(990, 1320, 0.1, 0.2, 'triangle', 0.08);
        break;
      case 'growl':
        this.tone(95, 55, 0.55, 0.18, 'sawtooth');
        break;
      case 'step':
        this.noise(0.05, 700, 200, 0.11);
        break;
      case 'tick':
        this.tone(880, 880, 0.07, 0.15, 'square');
        break;
      case 'tink':
        this.noise(0.04, 3000, 900, 0.2);
        break;
      case 'win':
        [392, 494, 587, 784].forEach((freq, idx) =>
          this.tone(freq, freq, 0.45, 0.25, 'triangle', idx * 0.16),
        );
        break;
      case 'lose':
        this.tone(220, 50, 1.0, 0.4, 'sawtooth');
        break;
      case 'efire':
        this.noise(0.12, 3000, 400, 0.35);
        this.tone(260, 90, 0.1, 0.3, 'square');
        break;
      case 'explosion':
        this.noise(0.65, 1800, 90, 0.9);
        this.tone(130, 32, 0.55, 0.8, 'sawtooth');
        break;
      case 'ui':
        this.tone(420, 560, 0.06, 0.14, 'triangle');
        break;
    }
  }

  private noise(dur: number, f0: number, f1: number, vol: number, delay = 0): void {
    if (!this.ctx || !this.noiseBuf || !this.master) return;
    const t = this.ctx.currentTime + delay;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuf;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(f0, t);
    filter.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(vol, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + dur);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.master);
    src.start(t, Math.random() * 0.4, dur);
  }

  private tone(
    f0: number,
    f1: number,
    dur: number,
    vol: number,
    type: OscillatorType = 'sine',
    delay = 0,
  ): void {
    if (!this.ctx || !this.master) return;
    const t = this.ctx.currentTime + delay;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();

    osc.type = type;
    osc.frequency.setValueAtTime(f0, t);
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);

    gain.gain.setValueAtTime(vol, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + dur);

    osc.connect(gain);
    gain.connect(this.master);
    osc.start(t);
    osc.stop(t + dur);
  }
}
