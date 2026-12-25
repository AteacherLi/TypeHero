/* ============================================================
 *  暗域突击 · 程序化音效（WebAudio，无需任何音频文件）
 * ============================================================ */
(function (global) {
  'use strict';

  class SoundFX {
    constructor() {
      this.ctx = null;
      this.master = null;
      this.noiseBuf = null;
      this.ambient = null;
      this.muted = false;
    }

    init() {
      if (this.ctx) {
        if (this.ctx.state === 'suspended') { try { this.ctx.resume(); } catch (e) { /* ignore */ } }
        return;
      }
      const AC = global.AudioContext || global.webkitAudioContext;
      if (!AC) return;
      try {
        this.ctx = new AC();
        this.master = this.ctx.createGain();
        this.master.gain.value = this.muted ? 0 : 0.5;
        this.master.connect(this.ctx.destination);
        // 1 秒白噪声缓冲
        const len = Math.floor(this.ctx.sampleRate * 1.0);
        this.noiseBuf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
        const data = this.noiseBuf.getChannelData(0);
        for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
      } catch (e) {
        this.ctx = null;
      }
    }

    setMuted(m) {
      this.muted = !!m;
      if (this.master) {
        try { this.master.gain.setTargetAtTime(this.muted ? 0 : 0.5, this.ctx.currentTime, 0.02); } catch (e) { /* ignore */ }
      }
    }

    _ok() {
      if (!this.ctx || !this.master || this.muted) return false;
      if (this.ctx.state === 'suspended') { try { this.ctx.resume(); } catch (e) { /* ignore */ } }
      return true;
    }

    _tone(freq, freqEnd, dur, type, gain, delay) {
      if (!this._ok()) return;
      try {
        const t = this.ctx.currentTime + (delay || 0);
        const o = this.ctx.createOscillator();
        const g = this.ctx.createGain();
        o.type = type || 'sine';
        o.frequency.setValueAtTime(Math.max(20, freq), t);
        if (freqEnd && freqEnd !== freq) o.frequency.exponentialRampToValueAtTime(Math.max(20, freqEnd), t + dur);
        g.gain.setValueAtTime(Math.max(0.0001, gain), t);
        g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
        o.connect(g); g.connect(this.master);
        o.start(t); o.stop(t + dur + 0.03);
      } catch (e) { /* ignore */ }
    }

    _noise(dur, gain, filterType, freq, freqEnd, q, delay) {
      if (!this._ok() || !this.noiseBuf) return;
      try {
        const t = this.ctx.currentTime + (delay || 0);
        const src = this.ctx.createBufferSource();
        src.buffer = this.noiseBuf;
        const f = this.ctx.createBiquadFilter();
        f.type = filterType || 'lowpass';
        f.frequency.setValueAtTime(Math.max(30, freq || 1000), t);
        if (freqEnd) f.frequency.exponentialRampToValueAtTime(Math.max(30, freqEnd), t + dur);
        f.Q.value = q || 0.8;
        const g = this.ctx.createGain();
        g.gain.setValueAtTime(Math.max(0.0001, gain), t);
        g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
        src.connect(f); f.connect(g); g.connect(this.master);
        src.start(t, Math.random() * 0.4, dur + 0.04);
      } catch (e) { /* ignore */ }
    }

    shoot(weapon) {
      if (weapon === 'shotgun') {
        this._noise(0.24, 0.62, 'lowpass', 2100, 480, 0.7);
        this._tone(120, 38, 0.2, 'square', 0.2);
        this._noise(0.06, 0.25, 'highpass', 1400, 0, 0.5);
      } else if (weapon === 'sniper') {
        this._noise(0.32, 0.62, 'lowpass', 3200, 600, 0.6);
        this._tone(190, 42, 0.24, 'sawtooth', 0.2);
        this._noise(0.34, 0.14, 'lowpass', 900, 250, 0.5, 0.09);
        this._tone(920, 640, 0.05, 'square', 0.035);
      } else {
        this._noise(0.085, 0.36, 'lowpass', 2600, 900, 0.7);
        this._tone(160, 64, 0.075, 'sawtooth', 0.14);
        this._noise(0.035, 0.12, 'highpass', 1800, 0, 0.5);
      }
    }

    empty() {
      this._tone(280, 180, 0.035, 'square', 0.05);
      this._noise(0.025, 0.06, 'highpass', 2200, 0, 0.5);
    }

    reload() {
      this._tone(300, 220, 0.045, 'square', 0.05);
      this._noise(0.04, 0.08, 'bandpass', 1800, 0, 2.0, 0.02);
      this._tone(260, 200, 0.05, 'square', 0.055, 0.3);
      this._noise(0.05, 0.09, 'bandpass', 1300, 0, 2.0, 0.34);
      this._tone(420, 520, 0.04, 'square', 0.045, 0.46);
    }

    hit(kill, head) {
      if (kill) {
        this._tone(head ? 1500 : 1050, head ? 1700 : 1250, 0.07, 'square', 0.065);
        this._tone(head ? 2100 : 1550, 2200, 0.06, 'sine', 0.05, 0.045);
      } else {
        this._tone(head ? 1400 : 900, head ? 1500 : 1000, 0.035, 'square', 0.045);
      }
    }

    enemyShoot(type) {
      if (type === 'sniper') {
        this._tone(520, 180, 0.16, 'sawtooth', 0.055);
        this._noise(0.08, 0.06, 'bandpass', 1600, 0, 1.5);
      } else if (type === 'heavy' || type === 'boss') {
        this._tone(130, 55, 0.18, 'square', 0.07);
        this._noise(0.1, 0.08, 'lowpass', 700, 200, 0.8);
      } else {
        this._tone(300, 150, 0.09, 'triangle', 0.055);
        this._noise(0.05, 0.045, 'bandpass', 1200, 0, 1.2);
      }
    }

    playerHit() {
      this._noise(0.13, 0.26, 'lowpass', 520, 160, 0.8);
      this._tone(110, 55, 0.15, 'sawtooth', 0.15);
    }

    armorHit() {
      this._tone(820, 420, 0.08, 'triangle', 0.06);
      this._noise(0.05, 0.06, 'highpass', 1600, 0, 0.6);
    }

    pickup(kind) {
      const base = kind === 'health' ? 620 : kind === 'armor' ? 520 : 700;
      this._tone(base, base, 0.07, 'sine', 0.09);
      this._tone(base * 1.25, base * 1.25, 0.07, 'sine', 0.08, 0.07);
      this._tone(base * 1.6, base * 1.6, 0.11, 'sine', 0.085, 0.14);
    }

    explosion() {
      this._noise(0.42, 0.48, 'lowpass', 900, 90, 0.7);
      this._tone(82, 26, 0.36, 'sawtooth', 0.2);
    }

    death() {
      this._noise(0.25, 0.35, 'lowpass', 380, 90, 0.7);
      this._tone(170, 45, 0.4, 'sawtooth', 0.14);
    }

    bossRoar() {
      this._tone(75, 42, 0.9, 'sawtooth', 0.16);
      this._tone(112, 58, 0.8, 'square', 0.06, 0.05);
      this._noise(0.7, 0.2, 'lowpass', 420, 120, 0.9);
    }

    wave() {
      this._tone(330, 330, 0.13, 'triangle', 0.08);
      this._tone(440, 440, 0.16, 'triangle', 0.085, 0.14);
      this._noise(0.22, 0.06, 'lowpass', 600, 250, 0.7, 0.02);
    }

    victory() {
      const notes = [523, 659, 784, 1047, 1319];
      for (let i = 0; i < notes.length; i++) this._tone(notes[i], notes[i], 0.3, 'triangle', 0.1, i * 0.13);
      this._tone(523, 523, 0.8, 'sine', 0.06, 0.62);
      this._tone(784, 784, 0.8, 'sine', 0.05, 0.62);
    }

    defeat() {
      const notes = [392, 330, 262, 196];
      for (let i = 0; i < notes.length; i++) this._tone(notes[i], notes[i] * 0.97, 0.36, 'triangle', 0.09, i * 0.19);
    }

    footstep(vol) {
      this._noise(0.055, 0.075 * (vol === undefined ? 1 : vol), 'lowpass', 260, 90, 0.8);
      this._tone(75, 42, 0.06, 'sine', 0.035 * (vol === undefined ? 1 : vol));
    }

    jump() { this._noise(0.06, 0.05, 'lowpass', 500, 200, 0.7); }
    land() { this._noise(0.09, 0.11, 'lowpass', 240, 70, 0.8); }

    startAmbient() {
      if (!this.ctx || this.ambient) return;
      try {
        const src = this.ctx.createBufferSource();
        const len = Math.floor(this.ctx.sampleRate * 2.0);
        const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
        const d = buf.getChannelData(0);
        let last = 0;
        for (let i = 0; i < len; i++) { last = last * 0.985 + (Math.random() * 2 - 1) * 0.08; d[i] = last; }
        src.buffer = buf; src.loop = true;
        const f = this.ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 420;
        const g = this.ctx.createGain(); g.gain.value = 0.16;
        src.connect(f); f.connect(g); g.connect(this.master);
        src.start();
        this.ambient = src;
        // 低频环境底噪
        const o = this.ctx.createOscillator(); o.type = 'sine'; o.frequency.value = 55;
        const og = this.ctx.createGain(); og.gain.value = 0.025;
        o.connect(og); og.connect(this.master); o.start();
        this.ambientOsc = o;
      } catch (e) { /* ignore */ }
    }
  }

  global.SoundFX = SoundFX;
})(window);
