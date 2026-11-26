// Original two-bar phrases played on a synthetic detuned upright and a bass pulse.
const melody = [69, 0, 72, 74, 76, 0, 74, 72, 69, 0, 64, 67, 69, 0, 0, 0,
  72, 0, 76, 77, 79, 0, 77, 76, 74, 0, 72, 71, 69, 0, 0, 0];
const bass = [45, 52, 45, 52, 48, 55, 47, 52];
const frequency = note => 440 * 2 ** ((note - 69) / 12);

export class GameAudio {
  constructor(music, effects) {
    this.music = music;
    this.effects = effects;
    this.beat = 0;
  }

  unlock() {
    if (!this.ctx) {
      const Context = window.AudioContext ?? window.webkitAudioContext;
      if (!Context) return;
      this.ctx = new Context();
      this.musicGain = this.ctx.createGain();
      this.effectGain = this.ctx.createGain();
      this.musicGain.connect(this.ctx.destination);
      this.effectGain.connect(this.ctx.destination);
      this.noise = this.ctx.createBuffer(1, Math.floor(this.ctx.sampleRate * .22), this.ctx.sampleRate);
      const channel = this.noise.getChannelData(0);
      for (let i = 0; i < channel.length; i++) channel[i] = Math.random() * 2 - 1;
      this.levels();
      this.next = 0;
      this.loop = setInterval(() => this.schedule(), 65);
    }
    if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
  }

  levels() {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    this.musicGain.gain.setTargetAtTime(this.music ? .31 : 0, now, .012);
    this.effectGain.gain.setTargetAtTime(this.effects ? .28 : 0, now, .012);
  }

  tone(note, t, duration, level, detune = 0) {
    const osc = this.ctx.createOscillator();
    const envelope = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.value = frequency(note);
    osc.detune.value = detune;
    envelope.gain.setValueAtTime(.001, t);
    envelope.gain.linearRampToValueAtTime(level, t + .006);
    envelope.gain.exponentialRampToValueAtTime(.001, t + duration);
    osc.connect(envelope).connect(this.musicGain);
    osc.start(t);
    osc.stop(t + duration);
  }

  schedule() {
    if (this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    if (this.next < now) this.next = now + .02;
    while (this.next < now + .14) {
      if (this.music) {
        const note = melody[this.beat % melody.length];
        if (note) {
          this.tone(note, this.next, .35, .13, -7);
          this.tone(note + 12, this.next, .18, .026, 9);
        }
        if (this.beat % 4 === 0) this.tone(bass[Math.floor(this.beat / 4) % bass.length], this.next, .5, .18);
        if (this.beat % 8 === 2 || this.beat % 8 === 6) {
          const root = this.beat < 16 ? 57 : 60;
          for (const shift of [0, 3, 7]) this.tone(root + shift, this.next, .24, .04, shift - 3);
        }
      }
      this.next += .29;
      this.beat = (this.beat + 1) % melody.length;
    }
  }

  play(effect) {
    if (!this.ctx || !this.effects || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    const sample = this.ctx.createBufferSource();
    const filter = this.ctx.createBiquadFilter();
    const envelope = this.ctx.createGain();
    const shot = effect === 'shot';
    const duration = shot ? .17 : .10;
    sample.buffer = this.noise;
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(shot ? 3900 : 1450, now);
    filter.frequency.exponentialRampToValueAtTime(270, now + duration);
    envelope.gain.setValueAtTime(shot ? .42 : .21, now);
    envelope.gain.exponentialRampToValueAtTime(.001, now + duration);
    sample.connect(filter).connect(envelope).connect(this.effectGain);
    sample.start(now);
    sample.stop(now + duration);
  }
}
