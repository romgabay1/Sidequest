/**
 * Original sound effects, synthesized with Web Audio: no audio files, nothing licensed.
 * Each sound is a short score of synth notes; vibration patterns go with them on Android.
 */

export type Sfx = "start" | "accept" | "complete" | "timeup" | "decline";

type Out = { ctx: BaseAudioContext; dest: AudioNode };
type Opt = {
  type?: OscillatorType;
  gain?: number;
  attack?: number;
  release?: number;
  cutoff?: number;
  cutoffEnd?: number;
  detune?: number;
  bendTo?: number;
};

const hz = (midi: number) => 440 * 2 ** ((midi - 69) / 12);

/** One synth note: 1–2 detuned oscillators → low-pass → envelope. */
function note(o: Out, freq: number, t: number, dur: number, opt: Opt = {}) {
  const { ctx, dest } = o;
  const { type = "sawtooth", gain = 0.15, attack = 0.008, release = 0.18, cutoff = 2400, cutoffEnd, detune = 0, bendTo } = opt;
  const env = ctx.createGain();
  env.gain.setValueAtTime(0.0001, t);
  env.gain.exponentialRampToValueAtTime(gain, t + attack);
  env.gain.setValueAtTime(gain, t + dur);
  env.gain.exponentialRampToValueAtTime(0.0001, t + dur + release);
  const lp = ctx.createBiquadFilter();
  lp.type = "lowpass";
  lp.Q.value = 0.8;
  lp.frequency.setValueAtTime(cutoff, t);
  if (cutoffEnd) lp.frequency.exponentialRampToValueAtTime(cutoffEnd, t + dur + release * 0.5);
  lp.connect(env).connect(dest);
  for (const cents of detune ? [-detune, detune] : [0]) {
    const osc = ctx.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t);
    osc.detune.value = cents;
    if (bendTo) osc.frequency.exponentialRampToValueAtTime(bendTo, t + dur + release);
    osc.connect(lp);
    osc.start(t);
    osc.stop(t + dur + release + 0.05);
  }
}

const chord = (o: Out, midis: number[], t: number, dur: number, opt: Opt) =>
  midis.forEach((m) => note(o, hz(m), t, dur, { ...opt, gain: (opt.gain ?? 0.15) / Math.sqrt(midis.length) }));

/** The scores. Times are seconds from t0. */
export const SOUNDS: Record<Sfx, (o: Out, t0: number) => number> = {
  // new quest: a sub drop, a quick rising arpeggio, then an opening minor chord
  start(o, t) {
    note(o, 58, t, 0.18, { type: "sine", gain: 0.55, release: 0.25, cutoff: 400, bendTo: 38 });
    [64, 69, 72, 76, 81].forEach((m, i) => note(o, hz(m), t + 0.06 + i * 0.065, 0.09, { gain: 0.12, detune: 7, cutoff: 2200, release: 0.2 }));
    chord(o, [45, 57, 64, 69, 71, 72], t + 0.42, 0.55, { gain: 0.34, detune: 9, cutoff: 420, cutoffEnd: 3600, attack: 0.05, release: 0.7 });
    return 1.8;
  },
  // accepted: two bright blips up
  accept(o, t) {
    note(o, hz(84), t, 0.05, { type: "square", gain: 0.2, cutoff: 4200, release: 0.06 });
    note(o, hz(91), t + 0.08, 0.08, { type: "square", gain: 0.2, cutoff: 4200, release: 0.12 });
    return 0.35;
  },
  // done: two stabs and a big major landing with a sparkle on top
  complete(o, t) {
    chord(o, [53, 65, 69, 72], t, 0.11, { gain: 0.32, detune: 8, cutoff: 2600, release: 0.08 });
    note(o, hz(41), t, 0.12, { type: "triangle", gain: 0.3, cutoff: 900, release: 0.08 });
    chord(o, [55, 67, 71, 74], t + 0.17, 0.11, { gain: 0.32, detune: 8, cutoff: 2800, release: 0.08 });
    note(o, hz(43), t + 0.17, 0.12, { type: "triangle", gain: 0.3, cutoff: 900, release: 0.08 });
    chord(o, [48, 60, 64, 67, 72, 76], t + 0.36, 0.75, { gain: 0.38, detune: 10, cutoff: 1400, cutoffEnd: 5200, attack: 0.02, release: 0.9 });
    note(o, hz(36), t + 0.36, 0.8, { type: "triangle", gain: 0.34, cutoff: 700, release: 0.6 });
    [84, 88, 91, 96, 100].forEach((m, i) => note(o, hz(m), t + 0.5 + i * 0.055, 0.05, { type: "square", gain: 0.04, cutoff: 6000, release: 0.15 }));
    return 2.1;
  },
  // time's up: a falling, slightly sour pair
  timeup(o, t) {
    note(o, hz(64), t, 0.35, { gain: 0.14, detune: 12, cutoff: 1600, cutoffEnd: 300, bendTo: hz(52), release: 0.3 });
    note(o, hz(61), t + 0.05, 0.35, { gain: 0.1, detune: 12, cutoff: 1400, cutoffEnd: 280, bendTo: hz(49), release: 0.3 });
    note(o, 70, t, 0.3, { type: "sine", gain: 0.35, cutoff: 300, bendTo: 40, release: 0.3 });
    return 1.1;
  },
  // not now: a soft two-note shrug
  decline(o, t) {
    note(o, hz(76), t, 0.08, { type: "sine", gain: 0.32, cutoff: 3000, release: 0.1 });
    note(o, hz(71), t + 0.12, 0.16, { type: "sine", gain: 0.32, cutoff: 3000, release: 0.25 });
    return 0.6;
  },
};

const BUZZ: Record<Sfx, number[]> = {
  start: [20, 40, 20],
  accept: [15],
  complete: [30, 40, 60, 40, 140],
  timeup: [220],
  decline: [12, 50, 12],
};

const MUTE_KEY = "sq.mute.v1";
let muted = (() => {
  try {
    return localStorage.getItem(MUTE_KEY) === "1";
  } catch {
    return false;
  }
})();
export const isMuted = () => muted;
export function setMuted(m: boolean) {
  muted = m;
  try {
    localStorage.setItem(MUTE_KEY, m ? "1" : "0");
  } catch {
    /* fine */
  }
}

let live: { ctx: AudioContext; master: AudioNode } | null = null;

/** Build the output chain: master gain → gentle compressor → speakers. */
export function chain(ctx: BaseAudioContext): AudioNode {
  const master = ctx.createGain();
  master.gain.value = 0.7;
  const comp = ctx.createDynamicsCompressor();
  comp.threshold.value = -14;
  comp.ratio.value = 4;
  master.connect(comp).connect(ctx.destination);
  return master;
}

/** Play a sound (call from a tap so phones allow audio). Haptics play even when muted. */
export function sfx(name: Sfx) {
  navigator.vibrate?.(BUZZ[name]);
  if (muted) return;
  try {
    if (!live) {
      const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!Ctor) return;
      const ctx = new Ctor();
      live = { ctx, master: chain(ctx) };
    }
    const { ctx, master } = live;
    if (ctx.state === "suspended") void ctx.resume();
    SOUNDS[name]({ ctx, dest: master }, ctx.currentTime + 0.03);
  } catch {
    /* audio is a nice-to-have */
  }
}
