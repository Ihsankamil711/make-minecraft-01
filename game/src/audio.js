// Every sound in FALLUP is synthesised in the browser: no audio files, no network. Short envelopes
// on oscillators and filtered noise cover mining, building, the Sunshard chime, the gravity flip,
// the Emberflow sting and the win/restart cues.
export function createAudio() {
  let context = null;
  let master = null;
  let noiseBuffer = null;

  /** Browsers only allow audio after a gesture: call this from the first click or key press. */
  function unlock() {
    if (context === null) {
      const Ctor = window.AudioContext || window.webkitAudioContext;
      if (!Ctor) return;
      context = new Ctor();
      master = context.createGain();
      master.gain.value = 0.5;
      master.connect(context.destination);
      const length = Math.floor(context.sampleRate * 0.4);
      noiseBuffer = context.createBuffer(1, length, context.sampleRate);
      const data = noiseBuffer.getChannelData(0);
      for (let i = 0; i < length; i += 1) data[i] = Math.random() * 2 - 1;
    }
    if (context.state === 'suspended') context.resume();
  }

  function tone({ from, to = from, duration = 0.14, type = 'square', gain = 0.12, delay = 0 }) {
    if (context === null) return;
    const start = context.currentTime + delay;
    const osc = context.createOscillator();
    const env = context.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(from, start);
    osc.frequency.exponentialRampToValueAtTime(Math.max(1, to), start + duration);
    env.gain.setValueAtTime(0.0001, start);
    env.gain.exponentialRampToValueAtTime(gain, start + 0.012);
    env.gain.exponentialRampToValueAtTime(0.0001, start + duration);
    osc.connect(env).connect(master);
    osc.start(start);
    osc.stop(start + duration + 0.02);
  }

  function noise({ duration = 0.12, gain = 0.1, cutoff = 900, delay = 0 }) {
    if (context === null || noiseBuffer === null) return;
    const start = context.currentTime + delay;
    const src = context.createBufferSource();
    src.buffer = noiseBuffer;
    const filter = context.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(cutoff, start);
    filter.frequency.exponentialRampToValueAtTime(Math.max(80, cutoff * 0.35), start + duration);
    const env = context.createGain();
    env.gain.setValueAtTime(gain, start);
    env.gain.exponentialRampToValueAtTime(0.0001, start + duration);
    src.connect(filter).connect(env).connect(master);
    src.start(start);
    src.stop(start + duration + 0.02);
  }

  return {
    unlock,
    dig(kind = 'stone') {
      const base = kind === 'cloud' ? 240 : kind === 'loam' ? 150 : 110;
      noise({ duration: 0.1, gain: 0.14, cutoff: base * 8 });
      tone({ from: base, to: base * 0.55, duration: 0.09, type: 'triangle', gain: 0.08 });
    },
    place() {
      tone({ from: 190, to: 120, duration: 0.11, type: 'square', gain: 0.07 });
      noise({ duration: 0.06, gain: 0.06, cutoff: 700 });
    },
    shard() {
      tone({ from: 880, to: 880, duration: 0.16, type: 'sine', gain: 0.12 });
      tone({ from: 1320, to: 1320, duration: 0.22, type: 'sine', gain: 0.09, delay: 0.07 });
      tone({ from: 1760, to: 1760, duration: 0.25, type: 'sine', gain: 0.06, delay: 0.14 });
    },
    flip() {
      tone({ from: 80, to: 420, duration: 0.55, type: 'sawtooth', gain: 0.09 });
      noise({ duration: 0.5, gain: 0.1, cutoff: 1800 });
    },
    hurt() {
      tone({ from: 220, to: 42, duration: 0.45, type: 'sawtooth', gain: 0.15 });
      noise({ duration: 0.3, gain: 0.12, cutoff: 500 });
    },
    win() {
      [523, 659, 784, 1047].forEach((freq, i) => tone({ from: freq, to: freq, duration: 0.3, type: 'sine', gain: 0.11, delay: i * 0.12 }));
    },
    lose() {
      [330, 262, 196].forEach((freq, i) => tone({ from: freq, to: freq * 0.98, duration: 0.35, type: 'triangle', gain: 0.1, delay: i * 0.16 }));
    },
  };
}
