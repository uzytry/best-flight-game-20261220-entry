// Procedural sound: a puttering piston engine, slipstream wind, ring chimes
// and touchdown thumps, all synthesised with WebAudio — no audio files.
// Starts on the first user gesture, as browsers require.

export function createAudio() {
  let ctx = null, engineOsc = null, engineGain = null, windGain = null, muted = false;

  function ensure() {
    if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    ctx = new AC();
    // Engine: two detuned saws through a lowpass, pitch follows throttle.
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass'; filter.frequency.value = 420;
    engineGain = ctx.createGain(); engineGain.gain.value = 0;
    engineOsc = ctx.createOscillator(); engineOsc.type = 'sawtooth'; engineOsc.frequency.value = 55;
    const sub = ctx.createOscillator(); sub.type = 'square'; sub.frequency.value = 28;
    const subGain = ctx.createGain(); subGain.gain.value = 0.5;
    engineOsc.connect(filter); sub.connect(subGain); subGain.connect(filter);
    filter.connect(engineGain); engineGain.connect(ctx.destination);
    engineOsc.start(); sub.start();
    engineOsc._sub = sub; engineOsc._filter = filter;
    // Wind: looped filtered noise, loudness follows airspeed.
    const len = ctx.sampleRate * 2;
    const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    const noise = ctx.createBufferSource(); noise.buffer = buffer; noise.loop = true;
    const band = ctx.createBiquadFilter(); band.type = 'bandpass'; band.frequency.value = 700; band.Q.value = 0.6;
    windGain = ctx.createGain(); windGain.gain.value = 0;
    noise.connect(band); band.connect(windGain); windGain.connect(ctx.destination);
    noise.start();
  }

  function tone(freq, dur, type = 'sine', vol = 0.16, when = 0) {
    if (!ctx || muted) return;
    const t = ctx.currentTime + when;
    const osc = ctx.createOscillator(); osc.type = type; osc.frequency.value = freq;
    const g = ctx.createGain();
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    osc.connect(g); g.connect(ctx.destination);
    osc.start(t); osc.stop(t + dur + 0.02);
  }

  return {
    unlock: ensure,
    toggleMute() { muted = !muted; return muted; },
    isMuted: () => muted,
    update(plane, flying) {
      if (!ctx) return;
      const on = flying && !muted;
      const rpm = 52 + plane.throttle * 88 + plane.speed * 0.22;
      engineOsc.frequency.setTargetAtTime(rpm, ctx.currentTime, 0.08);
      engineOsc._sub.frequency.setTargetAtTime(rpm / 2, ctx.currentTime, 0.08);
      engineOsc._filter.frequency.setTargetAtTime(320 + plane.throttle * 700, ctx.currentTime, 0.1);
      engineGain.gain.setTargetAtTime(on ? 0.028 + plane.throttle * 0.05 : 0, ctx.currentTime, 0.12);
      windGain.gain.setTargetAtTime(on ? Math.min(0.09, plane.speed * 0.0011) : 0, ctx.currentTime, 0.2);
    },
    ringChime() { tone(880, 0.35); tone(1318, 0.5, 'sine', 0.14, 0.09); },
    thump() { tone(64, 0.32, 'sine', 0.4); },
    crash() { tone(48, 0.9, 'sawtooth', 0.3); tone(36, 1.2, 'square', 0.22, 0.08); },
    fanfare() { [523, 659, 784, 1046].forEach((f, i) => tone(f, 0.55, 'triangle', 0.18, i * 0.14)); },
    stallHorn() { tone(1240, 0.16, 'square', 0.045); },
  };
}
