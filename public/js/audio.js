// Procedural Web Audio API ambient soundscapes (zero external audio files).

export class AmbientSoundscape {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.nodes = [];
    this.mode = "off"; // "off" | "rain" | "lofi"
    this.volume = 0.35;
  }

  ensureContext() {
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return false;
      this.ctx = new AudioCtx();
      this.master = this.ctx.createGain();
      this.master.gain.value = 0.0001;
      this.master.connect(this.ctx.destination);
    }
    if (this.ctx.state === "suspended") {
      this.ctx.resume();
    }
    return true;
  }

  stopNodes() {
    for (const node of this.nodes) {
      try {
        if (typeof node.stop === "function") node.stop();
        if (typeof node.disconnect === "function") node.disconnect();
      } catch {
        // Ignore already-stopped nodes
      }
    }
    this.nodes = [];
  }

  setVolume(norm) {
    this.volume = Math.max(0, Math.min(1, Number(norm) || 0));
    if (this.ctx && this.master && this.mode !== "off") {
      const target = Math.max(0.0001, this.volume * 0.42);
      this.master.gain.setTargetAtTime(target, this.ctx.currentTime, 0.12);
    }
  }

  setMode(mode) {
    this.stopNodes();
    this.mode = mode;

    if (mode === "off") {
      if (this.ctx && this.master) {
        this.master.gain.setTargetAtTime(0.0001, this.ctx.currentTime, 0.15);
      }
      return this.mode;
    }

    if (!this.ensureContext()) {
      this.mode = "off";
      return this.mode;
    }

    if (mode === "rain") {
      this.startRain();
    } else if (mode === "lofi") {
      this.startLofi();
    }

    const target = Math.max(0.0001, this.volume * 0.42);
    this.master.gain.setTargetAtTime(target, this.ctx.currentTime, 0.35);
    return this.mode;
  }

  cycle() {
    const order = ["off", "rain", "lofi"];
    const next = order[(order.indexOf(this.mode) + 1) % order.length];
    return this.setMode(next);
  }

  startRain() {
    const ctx = this.ctx;
    const bufferSize = ctx.sampleRate * 3;
    const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
    const data = buffer.getChannelData(0);

    // Pink-ish noise for soft rain on glass
    let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
    for (let i = 0; i < bufferSize; i++) {
      const white = Math.random() * 2 - 1;
      b0 = 0.99886 * b0 + white * 0.0555179;
      b1 = 0.99332 * b1 + white * 0.0750759;
      b2 = 0.96900 * b2 + white * 0.1538520;
      b3 = 0.86650 * b3 + white * 0.3104856;
      b4 = 0.55000 * b4 + white * 0.5329522;
      b5 = -0.7616 * b5 - white * 0.0168980;
      data[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.055;
      b6 = white * 0.115926;
    }

    const src = ctx.createBufferSource();
    src.buffer = buffer;
    src.loop = true;

    const lowpass = ctx.createBiquadFilter();
    lowpass.type = "lowpass";
    lowpass.frequency.value = 1450;

    const highpass = ctx.createBiquadFilter();
    highpass.type = "highpass";
    highpass.frequency.value = 220;

    // Gentle LFO breathing on rain brightness
    const lfo = ctx.createOscillator();
    const lfoGain = ctx.createGain();
    lfo.frequency.value = 0.09;
    lfoGain.gain.value = 280;
    lfo.connect(lfoGain);
    lfoGain.connect(lowpass.frequency);

    src.connect(highpass);
    highpass.connect(lowpass);
    lowpass.connect(this.master);

    src.start();
    lfo.start();
    this.nodes.push(src, lfo, lfoGain, highpass, lowpass);
  }

  startLofi() {
    const ctx = this.ctx;
    // Warm midnight lo-fi chord drone (Cmaj9 low-volume pad)
    const freqs = [130.81, 196.0, 246.94, 293.66];
    const filter = ctx.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.value = 440;
    filter.connect(this.master);
    this.nodes.push(filter);

    freqs.forEach((f, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = idx % 2 === 0 ? "sine" : "triangle";
      osc.frequency.value = f + (idx - 1.5) * 0.25;
      gain.gain.value = idx === 0 ? 0.14 : 0.065;

      const lfo = ctx.createOscillator();
      const lfoGain = ctx.createGain();
      lfo.frequency.value = 0.06 + idx * 0.025;
      lfoGain.gain.value = 0.02;
      lfo.connect(lfoGain);
      lfoGain.connect(gain.gain);

      osc.connect(gain);
      gain.connect(filter);
      osc.start();
      lfo.start();
      this.nodes.push(osc, gain, lfo, lfoGain);
    });
  }
}
