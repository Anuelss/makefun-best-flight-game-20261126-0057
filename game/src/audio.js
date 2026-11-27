// Synthesised sound: no audio files, everything is built with WebAudio —
// engine hum that follows the throttle, wind that follows the speed,
// and short cues for rings, landings and crashes.
export function createAudio() {
  let ctx = null;
  let engineOsc = null;
  let engineGain = null;
  let engineFilter = null;
  let windSource = null;
  let windGain = null;
  let windFilter = null;
  let muted = false;
  let started = false;

  function ensure() {
    if (ctx) return true;
    const AudioContext = window.AudioContext || window.webkitAudioContext;
    if (!AudioContext) return false;
    ctx = new AudioContext();
    // Engine: two detuned sawtooths through a low-pass, like a small prop engine.
    engineOsc = ctx.createOscillator();
    engineOsc.type = 'sawtooth';
    engineOsc.frequency.value = 55;
    const engineOsc2 = ctx.createOscillator();
    engineOsc2.type = 'sawtooth';
    engineOsc2.frequency.value = 55 * 1.5;
    engineFilter = ctx.createBiquadFilter();
    engineFilter.type = 'lowpass';
    engineFilter.frequency.value = 320;
    engineGain = ctx.createGain();
    engineGain.gain.value = 0;
    engineOsc.connect(engineFilter);
    engineOsc2.connect(engineFilter);
    engineFilter.connect(engineGain);
    engineGain.connect(ctx.destination);
    engineOsc.start();
    engineOsc2.start();
    // Wind: looped noise through a band-pass that opens with speed.
    const length = ctx.sampleRate * 2;
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i += 1) data[i] = Math.random() * 2 - 1;
    windSource = ctx.createBufferSource();
    windSource.buffer = buffer;
    windSource.loop = true;
    windFilter = ctx.createBiquadFilter();
    windFilter.type = 'bandpass';
    windFilter.frequency.value = 500;
    windFilter.Q.value = 0.6;
    windGain = ctx.createGain();
    windGain.gain.value = 0;
    windSource.connect(windFilter);
    windFilter.connect(windGain);
    windGain.connect(ctx.destination);
    windSource.start();
    started = true;
    return true;
  }

  // Call from the first user gesture; browsers block audio before one.
  function unlock() {
    if (!ensure()) return;
    if (ctx.state === 'suspended') ctx.resume();
  }

  function update(throttle, speed, flying) {
    if (!ctx || muted) return;
    const t = ctx.currentTime;
    const targetEngine = flying ? 0.05 + throttle * 0.11 : 0.0;
    engineGain.gain.setTargetAtTime(targetEngine, t, 0.1);
    engineOsc.frequency.setTargetAtTime(48 + throttle * 75, t, 0.1);
    engineFilter.frequency.setTargetAtTime(280 + throttle * 900, t, 0.1);
    const wind = flying ? Math.min(1, speed / 90) : 0;
    windGain.gain.setTargetAtTime(wind * 0.14, t, 0.15);
    windFilter.frequency.setTargetAtTime(350 + speed * 9, t, 0.15);
  }

  function blip(frequency, duration, type, volume, when = 0) {
    if (!ctx || muted) return;
    const t = ctx.currentTime + when;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.value = frequency;
    gain.gain.setValueAtTime(0, t);
    gain.gain.linearRampToValueAtTime(volume, t + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + duration);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(t);
    osc.stop(t + duration + 0.05);
  }

  function ring() {
    blip(880, 0.18, 'sine', 0.22);
    blip(1318, 0.3, 'sine', 0.18, 0.09);
  }

  function pickup() {
    blip(659, 0.15, 'triangle', 0.22);
    blip(988, 0.25, 'triangle', 0.2, 0.08);
  }

  function thud() {
    if (!ctx || muted) return;
    const t = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(120, t);
    osc.frequency.exponentialRampToValueAtTime(45, t + 0.18);
    gain.gain.setValueAtTime(0.5, t);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.22);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(t);
    osc.stop(t + 0.25);
  }

  function crash() {
    if (!ctx || muted) return;
    const t = ctx.currentTime;
    const length = ctx.sampleRate * 0.6;
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i += 1) data[i] = (Math.random() * 2 - 1) * (1 - i / length);
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 900;
    const gain = ctx.createGain();
    gain.gain.value = 0.6;
    source.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    source.start(t);
    blip(70, 0.7, 'sawtooth', 0.25);
  }

  function fanfare() {
    [523, 659, 784, 1047].forEach((f, i) => blip(f, 0.35, 'triangle', 0.2, i * 0.11));
  }

  function setMuted(value) {
    muted = value;
    if (ctx) {
      const t = ctx.currentTime;
      if (engineGain) engineGain.gain.setTargetAtTime(0, t, 0.05);
      if (windGain) windGain.gain.setTargetAtTime(0, t, 0.05);
    }
    return muted;
  }

  return { unlock, update, ring, pickup, thud, crash, fanfare, setMuted, isMuted: () => muted, isStarted: () => started };
}
