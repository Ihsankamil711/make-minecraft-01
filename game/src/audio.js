// FALLUP makes all of its own sound: no files, no downloads. A tiny synth over Web Audio builds each
// cue from an oscillator envelope and, where a cue wants grit, one filtered noise burst. The palette
// is deliberately hollow: square and sawtooth for work, pure sines for anything gold.

/** The shortest ramp the synth will ever take, so an exponential ramp never asks for zero. */
const SILENCE = 0.0001;

export function createAudio() {
  let context = null;
  let output = null;
  let grit = null;

  /**
   * Browsers keep audio silent until a gesture, so every entry point calls this. Building the graph
   * lazily also means a page that is only looked at (a screenshot scene) never opens an audio device.
   */
  function unlock() {
    if (context === null) {
      const Ctor = window.AudioContext || window.webkitAudioContext;
      if (!Ctor) return;
      context = new Ctor();
      output = context.createGain();
      output.gain.value = 0.5;
      output.connect(context.destination);
      // One second of white noise, reused by every burst that wants grit.
      const frames = Math.floor(context.sampleRate * 0.4);
      grit = context.createBuffer(1, frames, context.sampleRate);
      const samples = grit.getChannelData(0);
      for (let i = 0; i < frames; i += 1) samples[i] = Math.random() * 2 - 1;
    }
    if (context.state === 'suspended') context.resume();
  }

  /** One pitched note: a ramp from `from` to `to` under a short attack/release envelope. */
  function note({ from, to = from, duration = 0.14, wave = 'square', level = 0.12, delay = 0 }) {
    if (context === null) return;
    const at = context.currentTime + delay;
    const osc = context.createOscillator();
    const env = context.createGain();
    osc.type = wave;
    osc.frequency.setValueAtTime(from, at);
    osc.frequency.exponentialRampToValueAtTime(Math.max(1, to), at + duration);
    env.gain.setValueAtTime(SILENCE, at);
    env.gain.exponentialRampToValueAtTime(level, at + 0.012);
    env.gain.exponentialRampToValueAtTime(SILENCE, at + duration);
    osc.connect(env).connect(output);
    osc.start(at);
    osc.stop(at + duration + 0.02);
  }

  /** One noise burst through a closing low-pass filter: earth, fire, air. */
  function burst({ duration = 0.12, level = 0.1, cutoff = 900, delay = 0 }) {
    if (context === null || grit === null) return;
    const at = context.currentTime + delay;
    const source = context.createBufferSource();
    source.buffer = grit;
    const filter = context.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(cutoff, at);
    filter.frequency.exponentialRampToValueAtTime(Math.max(80, cutoff * 0.35), at + duration);
    const env = context.createGain();
    env.gain.setValueAtTime(level, at);
    env.gain.exponentialRampToValueAtTime(SILENCE, at + duration);
    source.connect(filter).connect(env).connect(output);
    source.start(at);
    source.stop(at + duration + 0.02);
  }

  /** A short rising or falling run of notes, one per entry, spaced by `step` seconds. */
  function run(freqs, { wave, level, duration, step, sag = false, rise = false }) {
    freqs.forEach((freq, i) => {
      note({
        from: freq,
        to: rise ? freq * rise : sag ? freq * 0.98 : freq,
        duration,
        wave,
        level,
        delay: i * step,
      });
    });
  }

  return {
    unlock,
    /** A mined block: soft earth, harder stone, wood, a glassy ring for cloudstone or crystal. */
    dig(kind = 'stone') {
      const base = kind === 'crystal' ? 430 : kind === 'cloud' ? 240 : kind === 'wood' ? 185
        : kind === 'loam' ? 150 : 110;
      burst({ duration: 0.1, level: 0.14, cutoff: base * 8 });
      note({ from: base, to: base * 0.55, duration: 0.09, wave: kind === 'crystal' ? 'sine' : 'triangle', level: 0.08 });
    },
    /** One tap of the pick while a block cracks: quieter with each stage. */
    chip(stage = 0) {
      note({ from: 360 + stage * 80, to: 300 + stage * 60, duration: 0.045, wave: 'square', level: 0.025 });
      burst({ duration: 0.04, level: 0.025, cutoff: 1500 + stage * 200 });
    },
    /** A block set down: a short square thunk with a breath of dust. */
    place() {
      note({ from: 190, to: 120, duration: 0.11, wave: 'square', level: 0.07 });
      burst({ duration: 0.06, level: 0.06, cutoff: 700 });
    },
    /** A Sunshard banked: a small rising triad of pure tones. */
    shard() {
      note({ from: 880, duration: 0.16, wave: 'sine', level: 0.12 });
      note({ from: 1320, duration: 0.22, wave: 'sine', level: 0.09, delay: 0.07 });
      note({ from: 1760, duration: 0.25, wave: 'sine', level: 0.06, delay: 0.14 });
    },
    /** Gravity turning over: a long upward sweep behind a rush of air. */
    flip() {
      note({ from: 80, to: 420, duration: 0.55, wave: 'sawtooth', level: 0.09 });
      burst({ duration: 0.5, level: 0.1, cutoff: 1800 });
    },
    /** Touching the Emberflow: a falling roar, brief and unpleasant. */
    hurt() {
      note({ from: 220, to: 42, duration: 0.45, wave: 'sawtooth', level: 0.15 });
      burst({ duration: 0.3, level: 0.12, cutoff: 500 });
    },
    /** Every Sunshard found: an arpeggio that resolves upward. */
    win() {
      run([523, 659, 784, 1047], { wave: 'sine', level: 0.11, duration: 0.3, step: 0.12 });
    },
    /** A run over: three descending triangle notes, the last one sagging. */
    lose() {
      run([330, 262, 196], { wave: 'triangle', level: 0.1, duration: 0.35, step: 0.16, sag: true });
    },
  };
}
