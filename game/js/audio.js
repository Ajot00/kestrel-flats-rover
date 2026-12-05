// audio.js — every sound is synthesized with WebAudio: an engine hum
// that follows rover speed, a drill buzz, a scan ping, a discovery chime
// and storm wind. No audio files, no network. The context is created on
// the first user gesture (a click or keypress) so browsers allow it.

export function createAudio() {
  return {
    ctx: null,
    master: null,
    engineOsc: null,
    engineGain: null,
    windSrc: null,
    windGain: null,
    muted: false,
    started: false,
  };
}

// Must be called from a user gesture at least once.
export function ensureAudio(audio) {
  if (audio.started) {
    // A suspended context (autoplay policy) resumes on the next gesture.
    if (audio.ctx && audio.ctx.state === 'suspended') audio.ctx.resume().catch(() => {});
    return;
  }
  try {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    audio.ctx = new AC();
    audio.master = audio.ctx.createGain();
    audio.master.gain.value = 0.5;
    audio.master.connect(audio.ctx.destination);

    // Engine hum: a low sawtooth whose pitch follows speed.
    audio.engineOsc = audio.ctx.createOscillator();
    audio.engineOsc.type = 'sawtooth';
    audio.engineOsc.frequency.value = 42;
    const engineFilter = audio.ctx.createBiquadFilter();
    engineFilter.type = 'lowpass';
    engineFilter.frequency.value = 220;
    audio.engineGain = audio.ctx.createGain();
    audio.engineGain.gain.value = 0;
    audio.engineOsc.connect(engineFilter);
    engineFilter.connect(audio.engineGain);
    audio.engineGain.connect(audio.master);
    audio.engineOsc.start();

    // Storm wind: looped filtered noise, gain 0 until a storm blows.
    const len = audio.ctx.sampleRate * 2;
    const buf = audio.ctx.createBuffer(1, len, audio.ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    audio.windSrc = audio.ctx.createBufferSource();
    audio.windSrc.buffer = buf;
    audio.windSrc.loop = true;
    const windFilter = audio.ctx.createBiquadFilter();
    windFilter.type = 'bandpass';
    windFilter.frequency.value = 420;
    windFilter.Q.value = 0.6;
    audio.windGain = audio.ctx.createGain();
    audio.windGain.gain.value = 0;
    audio.windSrc.connect(windFilter);
    windFilter.connect(audio.windGain);
    audio.windGain.connect(audio.master);
    audio.windSrc.start();

    audio.started = true;
  } catch (err) {
    // No audio on this machine: the game plays silently, never crashes.
    audio.started = false;
  }
}

function tone(audio, freq, dur, type, vol, when = 0) {
  if (!audio.ctx || audio.muted) return;
  try {
    const t0 = audio.ctx.currentTime + when;
    const osc = audio.ctx.createOscillator();
    osc.type = type;
    osc.frequency.value = freq;
    const gain = audio.ctx.createGain();
    gain.gain.setValueAtTime(0, t0);
    gain.gain.linearRampToValueAtTime(vol, t0 + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.001, t0 + dur);
    osc.connect(gain);
    gain.connect(audio.master);
    osc.start(t0);
    osc.stop(t0 + dur + 0.05);
  } catch (err) { /* silent */ }
}

// Per-frame: engine pitch/volume follow speed, wind follows the storm.
export function updateAudio(audio, speed, stormActive, drilling) {
  if (!audio.ctx || audio.muted) return;
  try {
    const target = Math.min(0.09, 0.02 + (speed / 210) * 0.07) + (drilling ? 0.05 : 0);
    audio.engineGain.gain.setTargetAtTime(target, audio.ctx.currentTime, 0.1);
    audio.engineOsc.frequency.setTargetAtTime(42 + (speed / 210) * 46 + (drilling ? 30 : 0), audio.ctx.currentTime, 0.1);
    audio.windGain.gain.setTargetAtTime(stormActive ? 0.16 : 0, audio.ctx.currentTime, 0.4);
  } catch (err) { /* silent */ }
}

export function playScanPing(audio) {
  tone(audio, 880, 0.5, 'sine', 0.22);
  tone(audio, 1320, 0.6, 'sine', 0.12, 0.08);
}

export function playDiscovery(audio) {
  tone(audio, 523, 0.25, 'sine', 0.2);
  tone(audio, 784, 0.4, 'sine', 0.2, 0.09);
}

export function playDrillDone(audio) {
  tone(audio, 330, 0.18, 'triangle', 0.2);
  tone(audio, 494, 0.3, 'triangle', 0.18, 0.07);
}

export function playBump(audio) {
  tone(audio, 90, 0.16, 'square', 0.22);
}

export function playBuy(audio) {
  tone(audio, 660, 0.2, 'sine', 0.18);
  tone(audio, 990, 0.35, 'sine', 0.16, 0.06);
}

export function playStormHorn(audio) {
  tone(audio, 196, 0.7, 'triangle', 0.2);
  tone(audio, 147, 0.9, 'triangle', 0.18, 0.12);
}

export function setMuted(audio, muted) {
  audio.muted = muted;
  if (audio.master) audio.master.gain.value = muted ? 0 : 0.5;
}
