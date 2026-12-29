export class GameAudio {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private wind: GainNode | null = null;
  private music: GainNode | null = null;
  private started = false;
  private stepAt = 0;
  private birdAt = 0;
  private chordAt = 0;
  private chord = 0;

  start() {
    if (this.started) return;
    const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!Ctx) return;
    this.ctx = new Ctx();
    this.master = this.ctx.createGain();
    this.master.gain.value = 0.22;
    this.master.connect(this.ctx.destination);
    this.wind = this.ctx.createGain();
    this.wind.gain.value = 0.045;
    this.wind.connect(this.master);
    this.music = this.ctx.createGain();
    this.music.gain.value = 0.05;
    this.music.connect(this.master);
    this.startWind();
    this.started = true;
    void this.ctx.resume();
  }

  update(now: number, night: boolean, moving: boolean) {
    if (!this.ctx || !this.wind) return;
    this.wind.gain.value = night ? 0.03 : 0.05;
    if (moving && now > this.stepAt) {
      this.thump(140, 0.03, 0.05);
      this.stepAt = now + 0.38;
    }
    if (now > this.birdAt) {
      if (!night) this.chirp();
      this.birdAt = now + 2.4 + Math.random() * 3.5;
    }
    if (now > this.chordAt) {
      this.playChord(night);
      this.chordAt = now + 4.2;
    }
  }

  footstep(distance: number, mass: number) {
    if (!this.ctx || distance > 42 || mass <= 0) return;
    const falloff = Math.max(0, 1 - distance / 42);
    this.thump(48 + (1 - mass) * 30, 0.08 + mass * 0.16 * falloff, 0.16);
  }

  dispose() {
    void this.ctx?.close();
    this.ctx = null;
    this.started = false;
  }

  private startWind() {
    if (!this.ctx || !this.wind) return;
    const buffer = this.ctx.createBuffer(1, this.ctx.sampleRate * 2, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    const src = this.ctx.createBufferSource();
    src.buffer = buffer;
    src.loop = true;
    const filter = this.ctx.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.value = 480;
    src.connect(filter);
    filter.connect(this.wind);
    src.start();
  }

  private thump(freq: number, gain: number, dur: number) {
    if (!this.ctx || !this.master) return;
    const osc = this.ctx.createOscillator();
    const amp = this.ctx.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(freq, this.ctx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(Math.max(28, freq * 0.45), this.ctx.currentTime + dur);
    amp.gain.setValueAtTime(gain, this.ctx.currentTime);
    amp.gain.exponentialRampToValueAtTime(0.0001, this.ctx.currentTime + dur);
    osc.connect(amp);
    amp.connect(this.master);
    osc.start();
    osc.stop(this.ctx.currentTime + dur);
  }

  private chirp() {
    if (!this.ctx || !this.master) return;
    const osc = this.ctx.createOscillator();
    const amp = this.ctx.createGain();
    const t = this.ctx.currentTime;
    osc.type = "triangle";
    osc.frequency.setValueAtTime(1800 + Math.random() * 900, t);
    osc.frequency.exponentialRampToValueAtTime(1200, t + 0.12);
    amp.gain.setValueAtTime(0.0001, t);
    amp.gain.exponentialRampToValueAtTime(0.035, t + 0.02);
    amp.gain.exponentialRampToValueAtTime(0.0001, t + 0.16);
    osc.connect(amp);
    amp.connect(this.master);
    osc.start(t);
    osc.stop(t + 0.18);
  }

  private playChord(night: boolean) {
    if (!this.ctx || !this.music) return;
    const roots = night ? [110, 130.8, 98] : [146.8, 164.8, 130.8, 174.6];
    const root = roots[this.chord % roots.length];
    this.chord += 1;
    const tones = night ? [1, 1.5, 2] : [1, 1.25, 1.5, 2];
    const t = this.ctx.currentTime;
    for (const mul of tones) {
      const osc = this.ctx.createOscillator();
      const amp = this.ctx.createGain();
      osc.type = "sine";
      osc.frequency.value = root * mul;
      amp.gain.setValueAtTime(0.0001, t);
      amp.gain.exponentialRampToValueAtTime(0.18, t + 0.6);
      amp.gain.exponentialRampToValueAtTime(0.0001, t + 3.8);
      osc.connect(amp);
      amp.connect(this.music);
      osc.start(t);
      osc.stop(t + 4);
    }
  }
}
