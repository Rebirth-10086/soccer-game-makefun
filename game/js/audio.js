// audio.js — every sound is synthesised with WebAudio: no audio files, no
// network, nothing to ship. Whistle, kick thump, crowd cheer and a goal horn,
// all built from oscillators and filtered noise.

export function createAudio() {
  let ctx = null;
  let enabled = true;
  let cheerNodes = null;

  function ensureContext() {
    if (!ctx) {
      try {
        ctx = new (window.AudioContext || window.webkitAudioContext)();
      } catch {
        ctx = null;
      }
    }
    if (ctx && ctx.state === 'suspended') ctx.resume().catch(() => {});
    return ctx;
  }

  function tone(freq, seconds, type, gainValue, when = 0) {
    const audio = ensureContext();
    if (!audio || !enabled) return;
    const t0 = audio.currentTime + when;
    const osc = audio.createOscillator();
    const gain = audio.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    gain.gain.setValueAtTime(0, t0);
    gain.gain.linearRampToValueAtTime(gainValue, t0 + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + seconds);
    osc.connect(gain).connect(audio.destination);
    osc.start(t0);
    osc.stop(t0 + seconds + 0.05);
  }

  function noise(seconds, filterFreq, gainValue, when = 0) {
    const audio = ensureContext();
    if (!audio || !enabled) return;
    const t0 = audio.currentTime + when;
    const len = Math.max(1, Math.floor(audio.sampleRate * seconds));
    const buffer = audio.createBuffer(1, len, audio.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    const source = audio.createBufferSource();
    source.buffer = buffer;
    const filter = audio.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = filterFreq;
    filter.Q.value = 0.8;
    const gain = audio.createGain();
    gain.gain.setValueAtTime(0, t0);
    gain.gain.linearRampToValueAtTime(gainValue, t0 + 0.05);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + seconds);
    source.connect(filter).connect(gain).connect(audio.destination);
    source.start(t0);
    source.stop(t0 + seconds);
  }

  return {
    /** Unlock the audio context from a user gesture (click or keypress). */
    unlock() {
      ensureContext();
    },

    toggleMuted() {
      enabled = !enabled;
      return enabled;
    },

    kick(power = 0.5) {
      tone(140 - power * 50, 0.09, 'sine', 0.35 + power * 0.3);
      noise(0.06, 900, 0.12);
    },

    pass() {
      tone(190, 0.06, 'sine', 0.18);
    },

    whistle(blasts = 1) {
      for (let i = 0; i < blasts; i++) {
        tone(2350, 0.28, 'square', 0.08, i * 0.36);
        tone(2480, 0.28, 'square', 0.05, i * 0.36);
      }
    },

    post() {
      tone(620, 0.35, 'triangle', 0.22);
      tone(930, 0.22, 'triangle', 0.1);
    },

    /** A rising crowd roar that swells and fades over a few seconds. */
    cheer() {
      if (cheerNodes) return;
      const audio = ensureContext();
      if (!audio || !enabled) return;
      const seconds = 2.8;
      const len = Math.floor(audio.sampleRate * seconds);
      const buffer = audio.createBuffer(1, len, audio.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
      const source = audio.createBufferSource();
      source.buffer = buffer;
      const filter = audio.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.value = 700;
      filter.Q.value = 0.6;
      const gain = audio.createGain();
      const t0 = audio.currentTime;
      gain.gain.setValueAtTime(0, t0);
      gain.gain.linearRampToValueAtTime(0.28, t0 + 0.25);
      gain.gain.exponentialRampToValueAtTime(0.0001, t0 + seconds);
      source.connect(filter).connect(gain).connect(audio.destination);
      source.start(t0);
      source.stop(t0 + seconds);
      cheerNodes = source;
      source.onended = () => {
        cheerNodes = null;
      };
    },

    goalHorn() {
      tone(220, 0.7, 'sawtooth', 0.1);
      tone(277, 0.7, 'sawtooth', 0.08);
      tone(330, 0.7, 'sawtooth', 0.07);
    },
  };
}
