import type { GameEvent } from '../sim/types';

// Every effect is synthesised here, so there are no audio files and nothing to license.
export type Cue =
  | 'throw' | 'splash' | 'pop' | 'kill' | 'crack' | 'pickup' | 'draft' | 'pick' | 'hurt' | 'dash'
  | 'fleaTell' | 'spitterTell' | 'lastCall' | 'passed' | 'lost'
  | 'bossTell' | 'valve' | 'burst' | 'sweep' | 'phase';

/** Shortest gap between two of the same cue, in seconds, so a crowd does not become a buzz. */
const GAP: Partial<Record<Cue, number>> = { splash: 0.05, pop: 0.03, kill: 0.05, crack: 0.05, pickup: 0.04, fleaTell: 0.12, spitterTell: 0.12, bossTell: 0.35, valve: 0.4, sweep: 1, phase: 0.5, burst: 0.15 };
const MUTE_KEY = 'potion-panic.muted';

let noise: AudioBuffer | undefined;
function noiseBuffer(ctx: BaseAudioContext) {
  if (noise?.sampleRate === ctx.sampleRate) return noise;
  noise = ctx.createBuffer(1, ctx.sampleRate / 2, ctx.sampleRate);
  const data = noise.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  return noise;
}

function envelope(ctx: BaseAudioContext, out: AudioNode, at: number, length: number, volume: number) {
  const gain = ctx.createGain();
  gain.gain.setValueAtTime(0.0001, at);
  gain.gain.exponentialRampToValueAtTime(volume, at + 0.005);
  gain.gain.exponentialRampToValueAtTime(0.0001, at + length);
  gain.connect(out);
  return gain;
}

/** `step` is how far along its chain a pop is: two semitones each, up to an octave. */
export function playCue(ctx: BaseAudioContext, out: AudioNode, cue: Cue, at: number, step = 0) {
  const tone = (type: OscillatorType, from: number, to: number, length: number, volume: number, delay = 0) => {
    const osc = ctx.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(from, at + delay);
    osc.frequency.exponentialRampToValueAtTime(to, at + delay + length);
    osc.connect(envelope(ctx, out, at + delay, length, volume));
    osc.start(at + delay);
    osc.stop(at + delay + length);
  };
  const hiss = (frequency: number, length: number, volume: number, delay = 0) => {
    const source = ctx.createBufferSource();
    source.buffer = noiseBuffer(ctx);
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = frequency;
    source.connect(filter).connect(envelope(ctx, out, at + delay, length, volume));
    source.start(at + delay);
    source.stop(at + delay + length);
  };
  const tune = (notes: number[], each: number, volume: number) =>
    notes.forEach((note, i) => tone('square', note, note, each * 1.6, volume, i * each));
  const vary = 0.94 + Math.random() * 0.12;
  switch (cue) {
    case 'throw': return tone('triangle', 300 * vary, 520 * vary, 0.07, 0.12);
    case 'splash': tone('sine', 260 * vary, 90, 0.1, 0.22); return hiss(900, 0.07, 0.12);
    case 'pop': {
      const note = 330 * 2 ** (Math.min(step, 6) / 6);
      tone('square', note, note * 1.02, 0.11, 0.13);
      tone('sine', note / 2, note / 4, 0.12, 0.25);
      // The top note repeats on a long chain, so the 8th and 12th pops get a bell.
      if (step === 7 || step === 11) tone('triangle', note * 3, note * 3, 0.4, 0.14);
      return;
    }
    case 'kill': tone('square', 210 * vary, 70, 0.09, 0.08); return hiss(1500, 0.06, 0.1);
    case 'crack': hiss(3200, 0.1, 0.35); return tone('square', 900, 220, 0.08, 0.1);
    case 'pickup': return tone('triangle', 880 * vary, 1320 * vary, 0.06, 0.07);
    case 'draft': return tune([523, 659, 784, 1047], 0.07, 0.1);
    case 'pick': return tune([659, 988], 0.06, 0.1);
    case 'hurt': tone('sawtooth', 320, 60, 0.32, 0.3); return hiss(500, 0.2, 0.4);
    case 'dash': return hiss(1800 * vary, 0.16, 0.3);
    case 'fleaTell': tone('square', 700, 1400, 0.07, 0.09); return tone('square', 700, 1400, 0.07, 0.09, 0.1);
    case 'spitterTell': return tone('sawtooth', 140, 330, 0.4, 0.1);
    case 'bossTell': tone('sawtooth', 80 * vary, 170 * vary, 0.45, 0.12); return hiss(700, 0.3, 0.1);
    case 'valve': return hiss(2600, 0.35, 0.28);
    case 'burst': tone('sine', 130, 45, 0.28, 0.35); return hiss(420, 0.2, 0.3);
    case 'sweep': return tone('triangle', 55, 115, 0.85, 0.12);
    case 'phase': return tune([392, 523], 0.16, 0.16);
    case 'lastCall': return tune([784, 622, 784, 622, 784], 0.13, 0.13);
    case 'passed': return tune([523, 659, 784, 659, 784, 1047], 0.11, 0.13);
    case 'lost': return tune([392, 330, 262, 196], 0.16, 0.13);
  }
}

export function createSound() {
  let ctx: AudioContext | undefined;
  let master: GainNode;
  let muted = false;
  try { muted = localStorage.getItem(MUTE_KEY) === '1'; } catch { /* storage may be blocked */ }
  const last = new Map<Cue, number>();

  // Browsers only allow sound after a press, and iPhones stop it again after an interruption.
  const wake = () => {
    if (!ctx) {
      if (!window.AudioContext) return;
      ctx = new AudioContext();
      master = ctx.createGain();
      master.gain.value = muted ? 0 : 0.6;
      // Evens out a big chain in a crowd instead of letting it clip.
      const limiter = ctx.createDynamicsCompressor();
      master.connect(limiter).connect(ctx.destination);
    }
    if (ctx.state !== 'running') ctx.resume().catch(() => {});
  };
  for (const type of ['pointerdown', 'pointerup', 'touchend', 'keydown']) window.addEventListener(type, wake);

  const play = (cue: Cue, step = 0) => {
    if (!ctx || ctx.state !== 'running' || muted) return;
    const now = ctx.currentTime;
    if (now - (last.get(cue) ?? -1) < (GAP[cue] ?? 0)) return;
    last.set(cue, now);
    playCue(ctx, master, cue, now, step);
  };
  return {
    play,
    event(e: GameEvent) {
      if (e.type === 'throw' || e.type === 'kill' || e.type === 'crack' || e.type === 'pickup' || e.type === 'draft' || e.type === 'hurt' || e.type === 'dash') play(e.type);
      if (e.type === 'patch') play('splash');
      if (e.type === 'pop') play('pop', e.index);
      if (e.type === 'tell') play(e.kind === 'flea' ? 'fleaTell' : 'spitterTell');
      if (e.type === 'bossWarn') play('bossTell');
      if (e.type === 'bossPhase') play('phase');
      if (e.type === 'valve') play('valve');
      if (e.type === 'sweepWarn') play('sweep');
      if (e.type === 'burst') play('burst');
      if (e.type === 'spill') play('splash');
    },
    get muted() { return muted; },
    toggle() {
      muted = !muted;
      if (ctx) master.gain.value = muted ? 0 : 0.6;
      try { localStorage.setItem(MUTE_KEY, muted ? '1' : '0'); } catch { /* storage may be blocked */ }
    },
  };
}
