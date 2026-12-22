/** Procedural Web Audio micro-SFX (zero external files, muted by default). */

interface MinimalAudioParam {
  setValueAtTime(value: number, startTime: number): void;
  linearRampToValueAtTime(value: number, endTime: number): void;
  exponentialRampToValueAtTime(value: number, endTime: number): void;
}

interface MinimalOscillator {
  type: "sine" | "triangle";
  frequency: MinimalAudioParam;
  connect(dest: unknown): void;
  start(when: number): void;
  stop(when: number): void;
}

interface MinimalGain {
  gain: MinimalAudioParam;
  connect(dest: unknown): void;
}

interface MinimalAudioContext {
  state: string;
  currentTime: number;
  destination: unknown;
  resume(): Promise<void>;
  createOscillator(): MinimalOscillator;
  createGain(): MinimalGain;
}

let sharedCtx: MinimalAudioContext | null = null;

function isAudioCtor(value: unknown): value is new () => MinimalAudioContext {
  return typeof value === "function";
}

function getAudioCtx(): MinimalAudioContext | null {
  if (sharedCtx) {
    if (sharedCtx.state === "suspended") void sharedCtx.resume();
    return sharedCtx;
  }
  const maybeCtor: unknown = Reflect.get(globalThis, "AudioContext");
  if (!isAudioCtor(maybeCtor)) return null;
  sharedCtx = new maybeCtor();
  return sharedCtx;
}

function playTone(freq: number, endFreq: number, durSec: number, gainPeak: number, type: "sine" | "triangle"): void {
  const ctx = getAudioCtx();
  if (!ctx) return;
  const now = ctx.currentTime;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, now);
  osc.frequency.exponentialRampToValueAtTime(Math.max(40, endFreq), now + durSec);
  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.linearRampToValueAtTime(gainPeak, now + 0.015);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + durSec);
  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(now);
  osc.stop(now + durSec + 0.02);
}

export function playSfx(kind: "select" | "ping" | "zoom" | "revive" | "send", enabled: boolean): void {
  if (!enabled) return;
  if (kind === "select") playTone(520, 680, 0.08, 0.04, "sine");
  else if (kind === "ping") playTone(880, 440, 0.32, 0.06, "triangle");
  else if (kind === "zoom") playTone(260, 420, 0.16, 0.035, "sine");
  else if (kind === "revive") playTone(523, 784, 0.45, 0.05, "sine");
  else if (kind === "send") playTone(640, 960, 0.14, 0.045, "triangle");
}
