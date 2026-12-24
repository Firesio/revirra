/**
 * What a running building gives off. Each kind has a sign of its own, taken from what it really does, so a viewer
 * tells them apart by how they move: a relay sends arcs up, a tower pulls motes in, lime runs out over the ground.
 * Only what works right now is drawn, and with reduced motion it stands as one still picture.
 */

import type { Canvas2DSink } from "../canvas-port.js";
import type { StructureTemplate, StructureView } from "../types.js";
import { type Frame, glow } from "./marks.js";

export interface FxSpot {
  /** The foot of the building. */
  readonly x: number;
  readonly y: number;
  /** Height on the screen of its highest point. */
  readonly top: number;
  readonly size: number;
  /** Half the width of its plate. */
  readonly rx: number;
}

type Fx = (frame: Frame, spot: FxSpot, st: StructureView) => void;

interface Effect {
  /** On the ground, behind the building. */
  readonly under?: Fx;
  /** In the air, in front of it. */
  readonly over?: Fx;
}

const FLAT = 0.46;
const TURN = Math.PI * 2;

/** Runs from 0 to 1 every `periodMs`; `offset` sets several apart. */
function cycle({ timeMs, still }: Frame, periodMs: number, offset = 0): number {
  return ((still ? 0.45 : timeMs / periodMs) + offset) % 1;
}

const wave = (frame: Frame, periodMs: number): number => (frame.still ? 0.7 : 0.5 + 0.5 * Math.sin((frame.timeMs / periodMs) * TURN));
/** Faint at both ends of its way. */
const inAndOut = (share: number): number => Math.sin(share * Math.PI);
/** Steady for one mote, another for the next. */
const scatter = (i: number): number => ((Math.sin(i * 127.1) * 43758.5) % 1 + 1) % 1;

function dot(ctx: Canvas2DSink, x: number, y: number, r: number, rgb: string, alpha: number): void {
  ctx.setFill(`rgba(${rgb}, ${Math.max(0, alpha).toFixed(3)})`);
  ctx.beginPath(); ctx.arc(x, y, Math.max(0.4, r), 0, TURN); ctx.fill();
}

function groundRing(ctx: Canvas2DSink, { x, y }: FxSpot, rx: number, rgb: string, alpha: number, width: number): void {
  ctx.setStroke(`rgba(${rgb}, ${Math.max(0, alpha).toFixed(3)})`, width);
  ctx.beginPath(); ctx.ellipse(x, y, rx, rx * FLAT, 0, 0, TURN); ctx.stroke();
}

/** Rings on the ground that run outwards, or inwards for what is drawn in. */
function ripples(rgb: string, periodMs: number, way: "out" | "in", strength: (st: StructureView) => number = () => 1): Fx {
  return (frame, spot, st) => {
    for (let i = 0; i < 3; i += 1) {
      const share = cycle(frame, periodMs, i / 3);
      groundRing(frame.ctx, spot, spot.rx * (1 + 0.75 * (way === "out" ? share : 1 - share)), rgb, 0.6 * inAndOut(share) * strength(st), 1.8);
    }
  };
}

/** Bits thrown up that fall back in an arc. */
function thrown(rgb: string, count: number, periodMs: number, from: number, height: number): Fx {
  return (frame, { x, y, size }) => {
    for (let i = 0; i < count; i += 1) {
      const share = cycle(frame, periodMs, i / count); const side = scatter(i) - 0.5;
      dot(frame.ctx, x + side * size * (0.2 + share * 0.9), y - size * (from + height * 4 * share * (1 - share)), size * (0.012 + 0.012 * scatter(i + 9)), rgb, 1 - share * 0.8);
    }
  };
}

/** Soft puffs or motes that rise and thin out. */
function rising(rgb: string, look: { readonly count: number; readonly periodMs: number; readonly from: number; readonly to: number; readonly grow: number; readonly spread: number; readonly alpha: number }): Fx {
  return ({ ctx, ...rest }, { x, y, size }) => {
    for (let i = 0; i < look.count; i += 1) {
      const share = cycle({ ctx, ...rest }, look.periodMs, i / look.count);
      const sway = Math.sin(share * 6 + i * 2.1) * look.spread * size * 0.35 + (scatter(i) - 0.5) * look.spread * size;
      const at = { x: x + sway, y: y - size * (look.from + (look.to - look.from) * share) };
      if (look.grow > 0.03) glow(ctx, at.x, at.y, size * look.grow * (0.4 + share), rgb, look.alpha * inAndOut(share));
      else dot(ctx, at.x, at.y, size * look.grow, rgb, look.alpha * inAndOut(share));
    }
  };
}

function lamp(rgb: string, periodMs: number, atX: number, atY: number): Fx {
  return (frame, { x, top, size }) => {
    const isLit = frame.still || cycle(frame, periodMs) < 0.35;
    if (isLit) glow(frame.ctx, x + atX * size, top + atY * size, size * 0.1, rgb, 0.95);
  };
}

function both(...effects: readonly Fx[]): Fx {
  return (frame, spot, st) => { for (const fx of effects) fx(frame, spot, st); };
}

/** A gleam that runs over glass, brightest in the middle of its way. */
function gleam(strength: number, periodMs: number): Fx {
  return (frame, { x, y, top, size }) => {
    const share = cycle(frame, periodMs); const lit = inAndOut(Math.min(1, share * 1.8)) * strength;
    if (share > 0.56) return;
    const at = { x: x + (share * 1.8 - 0.5) * size * 0.6, y: top + (y - top) * 0.35 };
    glow(frame.ctx, at.x, at.y, size * 0.2, "254, 243, 199", lit);
    frame.ctx.setStroke(`rgba(255, 251, 235, ${(lit * 0.9).toFixed(3)})`, 1.4);
    frame.ctx.beginPath(); frame.ctx.moveTo(at.x - size * 0.12, at.y); frame.ctx.lineTo(at.x + size * 0.12, at.y);
    frame.ctx.moveTo(at.x, at.y - size * 0.12); frame.ctx.lineTo(at.x, at.y + size * 0.12); frame.ctx.stroke();
  };
}

/** Air that streams past the blades. */
const drawGusts: Fx = (frame, { x, top, size }) => {
  const { ctx } = frame;
  for (let i = 0; i < 4; i += 1) {
    const share = cycle(frame, 1900, i / 4); const from = x + (share * 1.5 - 1) * size; const y = top + size * (0.06 + 0.13 * i);
    ctx.setStroke(`rgba(226, 240, 255, ${(0.55 * inAndOut(share)).toFixed(3)})`, 1.6);
    ctx.beginPath(); ctx.moveTo(from, y);
    for (let step = 1; step <= 6; step += 1) ctx.lineTo(from + step * size * 0.08, y + Math.sin(step * 0.9 + i) * size * 0.018);
    ctx.stroke();
  }
};

/** Ten lamps around the front of the plate, lit as far as the bank is full. */
const drawCharge: Fx = (frame, { x, y, rx, size }, { levelPct = 0 }) => {
  const lit = Math.round(levelPct / 10); const beat = wave(frame, 1600);
  for (let i = 0; i < 10; i += 1) {
    const angle = Math.PI * (0.94 - (i / 9) * 0.88); const isOn = i < lit;
    const at = { x: x + Math.cos(angle) * rx * 1.14, y: y + Math.sin(angle) * rx * FLAT * 1.14 };
    if (isOn && i === lit - 1) glow(frame.ctx, at.x, at.y, size * 0.09, "74, 222, 128", 0.4 + 0.5 * beat);
    dot(frame.ctx, at.x, at.y, size * 0.02, isOn ? lit <= 2 ? "251, 146, 60" : "74, 222, 128" : "71, 85, 105", 0.95);
  }
};

/** Arcs that leave the antenna and widen. */
const drawBroadcast: Fx = (frame, { x, top, size }) => {
  for (let i = 0; i < 4; i += 1) {
    const share = cycle(frame, 2400, i / 4); const r = size * (0.08 + 0.5 * share);
    frame.ctx.setStroke(`rgba(196, 181, 253, ${(0.85 * (1 - share)).toFixed(3)})`, 2.2 - share);
    frame.ctx.beginPath(); frame.ctx.arc(x, top, r, -Math.PI * 0.32, Math.PI * 0.32); frame.ctx.stroke();
    frame.ctx.beginPath(); frame.ctx.arc(x, top, r, Math.PI * 0.68, Math.PI * 1.32); frame.ctx.stroke();
  }
};

/** A beam that turns over the ground with its light trailing behind. */
const drawSweep: Fx = (frame, { x, y, rx }) => {
  const { ctx } = frame; const head = cycle(frame, 4200) * TURN; const reach = rx * 1.8;
  ctx.save(); ctx.translate(x, y); ctx.scale(1, FLAT);
  for (let i = 0; i < 9; i += 1) {
    ctx.setFill(`rgba(56, 189, 248, ${(0.34 * (1 - i / 9)).toFixed(3)})`);
    ctx.beginPath(); ctx.moveTo(0, 0); ctx.arc(0, 0, reach, head - (i + 1) * 0.12, head - i * 0.12); ctx.closePath(); ctx.fill();
  }
  ctx.restore();
};

/** A spark that jumps between the arms of the mast, a new way every moment. */
const drawArcing: Fx = (frame, { x, top, size }) => {
  const { ctx } = frame; const beat = frame.still ? 3 : Math.floor(frame.timeMs / 90);
  if (!frame.still && beat % 9 > 4) return;
  ctx.setStroke("rgba(254, 249, 195, 0.95)", 1.5);
  ctx.beginPath(); ctx.moveTo(x - size * 0.2, top + size * 0.12);
  for (let i = 1; i <= 6; i += 1) ctx.lineTo(x + size * (i / 6 - 0.5) * 0.4, top + size * (0.12 + (i < 6 ? (scatter(beat + i) - 0.5) * 0.1 : 0)));
  ctx.stroke();
  glow(ctx, x, top + size * 0.12, size * 0.2, "253, 224, 71", 0.55);
};

/** Acid motes that turn from sick green to clear blue as they spiral into the head of the tower. */
const drawPull: Fx = (frame, { x, y, top, size }, { levelPct = 0 }) => {
  const strength = levelPct / 100; const count = Math.round(4 + 12 * strength);
  for (let i = 0; i < count; i += 1) {
    const share = cycle(frame, 3400, i / count); const left = 1 - share; const angle = scatter(i) * TURN + share * 4;
    const at = { x: x + Math.cos(angle) * size * 0.62 * left, y: top + size * 0.1 + Math.sin(angle) * size * 0.26 * left + (y - top) * 0.45 * left };
    dot(frame.ctx, at.x, at.y, size * (0.012 + 0.012 * left), share < 0.55 ? "190, 214, 88" : "165, 243, 252", 0.9 * inAndOut(share));
  }
  glow(frame.ctx, x, top + size * 0.1, size * (0.12 + 0.12 * strength), "103, 232, 249", (0.35 + 0.35 * wave(frame, 2200)) * strength);
};

/** A thin dome that shimmers: what is under it is out of the weather. */
const drawDome: Fx = (frame, { x, y, rx, top }) => {
  const { ctx } = frame; const height = (y - top) * 1.12; const breath = wave(frame, 3600);
  ctx.save(); ctx.translate(x, y); ctx.scale(1, height / (rx * 1.08));
  ctx.setStroke(`rgba(147, 197, 253, ${(0.25 + 0.35 * breath).toFixed(3)})`, 1.8);
  ctx.beginPath(); ctx.arc(0, 0, rx * 1.08, Math.PI, TURN); ctx.stroke();
  const at = Math.PI * (1.1 + 0.8 * cycle(frame, 3600));
  ctx.setStroke("rgba(239, 246, 255, 0.75)", 2.4);
  ctx.beginPath(); ctx.arc(0, 0, rx * 1.08, at - 0.16, at + 0.16); ctx.stroke();
  ctx.restore();
};

/** Haze gathers at the head of the condenser, then runs down it as drops. */
const drawDew: Fx = (frame, { x, y, top, size }) => {
  for (let i = 0; i < 9; i += 1) {
    const share = cycle(frame, 2600, i / 9); const angle = scatter(i) * TURN;
    dot(frame.ctx, x + Math.cos(angle) * size * 0.36 * (1 - share), top + size * 0.1 + Math.sin(angle) * size * 0.16 * (1 - share), size * 0.012, "224, 242, 254", 0.7 * inAndOut(share));
  }
  for (let i = 0; i < 3; i += 1) {
    const share = cycle(frame, 1500, i / 3);
    dot(frame.ctx, x + (i - 1) * size * 0.07, top + size * 0.24 + (y - top - size * 0.2) * share * share, size * 0.02, "56, 189, 248", 0.95 * (1 - share * 0.5));
  }
};

/** Light of the fire inside, never quite steady. */
const drawFire: Fx = ({ ctx, timeMs, still }, { x, y, top, size }) => {
  const flicker = still ? 0.8 : 0.6 + 0.25 * Math.sin(timeMs / 83) * Math.sin(timeMs / 131) + 0.15 * Math.sin(timeMs / 47);
  glow(ctx, x, y - (y - top) * 0.3, size * 0.34, "249, 115, 22", 0.5 * flicker);
  glow(ctx, x, top + size * 0.05, size * 0.16, "253, 186, 116", 0.7 * flicker);
};

/** Lamps along the edge of the pad, lit one after the other. */
const drawPadLamps: Fx = (frame, { x, y, rx, size }) => {
  const head = cycle(frame, 1800) * 12;
  for (let i = 0; i < 12; i += 1) {
    const behind = (head - i + 12) % 12; const angle = (i / 12) * TURN;
    dot(frame.ctx, x + Math.cos(angle) * rx, y + Math.sin(angle) * rx * 0.57, size * 0.022, "253, 186, 116", behind < 4 ? 1 - behind * 0.2 : 0.25);
  }
};

const EFFECTS: Readonly<Record<StructureTemplate, Effect>> = {
  solar_pad: { over: gleam(0.9, 5200) },
  pod_shell: { over: both(gleam(0.45, 7600), lamp("248, 113, 113", 2600, 0.12, 0.05)) },
  wind_turbine: { over: drawGusts },
  geothermal_tap: { under: ripples("251, 113, 60", 4200, "out"), over: rising("226, 232, 240", { count: 6, periodMs: 3600, from: 0.35, to: 0.95, grow: 0.15, spread: 0.12, alpha: 0.5 }) },
  slag_burner: { over: both(drawFire, rising("253, 186, 116", { count: 9, periodMs: 2100, from: 0.45, to: 1.05, grow: 0.014, spread: 0.24, alpha: 1 })) },
  battery_bank: { over: drawCharge },
  power_line: { over: drawArcing },
  radio_relay: { over: drawBroadcast },
  sensor_mast: { under: drawSweep, over: lamp("248, 113, 113", 1700, 0, 0.02) },
  filter_tower: { under: ripples("103, 232, 249", 3600, "in", ({ levelPct = 0 }) => levelPct / 100), over: drawPull },
  soil_neutralizer: { under: ripples("236, 240, 190", 3200, "out"), over: thrown("240, 244, 214", 8, 1500, 0.08, 0.16) },
  seed_bed: { under: ripples("74, 222, 128", 5200, "out"), over: rising("187, 247, 128", { count: 11, periodMs: 5200, from: 0.1, to: 0.75, grow: 0.015, spread: 0.7, alpha: 0.95 }) },
  water_condenser: { over: drawDew },
  shelter_repair_bay: { over: drawDome },
  storage_depot: { over: both(lamp("251, 191, 36", 2400, -0.2, 0.12), lamp("251, 191, 36", 3100, 0.2, 0.12)) },
  auto_digger: { under: rising("180, 150, 110", { count: 6, periodMs: 1700, from: -0.05, to: 0.22, grow: 0.15, spread: 0.55, alpha: 0.42 }), over: thrown("146, 116, 82", 9, 900, 0.03, 0.3) },
  parts_workshop: { over: both(thrown("253, 224, 71", 10, 700, 0.2, 0.2), lamp("125, 211, 252", 520, 0, 0.3)) },
  landing_pad: { over: drawPadLamps },
};

export function drawFx(layer: "under" | "over", frame: Frame, spot: FxSpot, st: StructureView): void {
  const { ctx } = frame;
  const fx = EFFECTS[st.template][layer];
  if (!fx) return;
  ctx.save(); fx(frame, spot, st); ctx.restore();
}
