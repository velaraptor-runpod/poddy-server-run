export class AudioEngine {
  constructor() {
    this.enabled = true;
    this.context = null;
    this.master = null;
    this.musicTimer = null;
    this.step = 0;
    this.paused = false;
  }

  async unlock() {
    if (!this.enabled) return;
    if (!this.context) {
      const AudioContext = window.AudioContext || window.webkitAudioContext;
      if (!AudioContext) return;
      this.context = new AudioContext();
      this.master = this.context.createGain();
      this.master.gain.value = 0.22;
      this.master.connect(this.context.destination);
    }
    if (this.context.state === 'suspended') await this.context.resume();
  }

  async setEnabled(enabled) {
    this.enabled = enabled;
    if (!enabled) {
      this.stopMusic();
      if (this.master && this.context) this.master.gain.setTargetAtTime(0, this.context.currentTime, 0.02);
      return;
    }
    await this.unlock();
    if (this.master && this.context) this.master.gain.setTargetAtTime(0.22, this.context.currentTime, 0.02);
    this.click();
  }

  tone(frequency, duration = 0.12, type = 'sine', volume = 0.16, endFrequency = frequency) {
    if (!this.enabled || !this.context || !this.master || this.context.state !== 'running') return;
    const now = this.context.currentTime;
    const oscillator = this.context.createOscillator();
    const gain = this.context.createGain();
    oscillator.type = type;
    oscillator.frequency.setValueAtTime(frequency, now);
    oscillator.frequency.exponentialRampToValueAtTime(Math.max(20, endFrequency), now + duration);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(volume, now + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    oscillator.connect(gain);
    gain.connect(this.master);
    oscillator.start(now);
    oscillator.stop(now + duration + 0.02);
  }

  async startMusic() {
    if (!this.enabled || this.musicTimer) return;
    await this.unlock();
    if (!this.context || this.musicTimer) return;
    const bass = [55, 55, 82.41, 55, 65.41, 65.41, 98, 73.42];
    const lead = [220, 329.63, 440, 329.63, 261.63, 392, 523.25, 392];
    this.musicTimer = window.setInterval(() => {
      if (this.paused || !this.enabled) return;
      const index = this.step % bass.length;
      this.tone(bass[index], 0.22, 'triangle', 0.08, bass[index] * 0.98);
      if (index % 2 === 0) this.tone(lead[index], 0.1, 'sine', 0.026);
      if (index === 0 || index === 4) this.tone(45, 0.09, 'sine', 0.11, 30);
      this.step += 1;
    }, 230);
  }

  stopMusic() {
    window.clearInterval(this.musicTimer);
    this.musicTimer = null;
  }

  setPaused(paused) {
    this.paused = paused;
  }

  click() { this.tone(620, 0.045, 'square', 0.035, 720); }
  lane() { this.tone(150, 0.06, 'triangle', 0.05, 210); }
  jump() { this.tone(180, 0.18, 'sine', 0.13, 520); }
  slide() { this.tone(250, 0.15, 'sawtooth', 0.04, 70); }
  collect(multiplier = 1) {
    this.tone(520 + multiplier * 55, 0.11, 'sine', 0.12, 850 + multiplier * 70);
    window.setTimeout(() => this.tone(860 + multiplier * 55, 0.08, 'sine', 0.07), 55);
  }
  hit() {
    this.tone(130, 0.32, 'sawtooth', 0.17, 35);
    this.tone(70, 0.26, 'square', 0.08, 30);
  }
  overdrive() {
    [220, 330, 440, 660].forEach((note, index) => window.setTimeout(() => this.tone(note, 0.25, 'sawtooth', 0.06, note * 1.5), index * 70));
  }
  gameOver() {
    this.stopMusic();
    [260, 190, 120].forEach((note, index) => window.setTimeout(() => this.tone(note, 0.35, 'triangle', 0.1, note * 0.7), index * 180));
  }
}
