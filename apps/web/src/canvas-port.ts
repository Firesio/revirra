export interface GradientStop {
  readonly offset: number;
  readonly color: string;
}

export interface CanvasGradientLike {
  addColorStop(offset: number, color: string): void;
}

export interface Canvas2DSink {
  setFill(color: string): void;
  setLinearGradientFill?(x0: number, y0: number, x1: number, y1: number, stops: readonly GradientStop[]): void;
  setRadialGradientFill?(x0: number, y0: number, r0: number, x1: number, y1: number, r1: number, stops: readonly GradientStop[]): void;
  setStroke(color: string, width: number): void;
  setFont(font: string): void;
  setAlpha?(alpha: number): void;
  setLineDash?(segments: readonly number[]): void;
  save?(): void;
  restore?(): void;
  clip?(): void;
  translate?(x: number, y: number): void;
  scale?(x: number, y: number): void;
  rotate?(radians: number): void;
  /** Hard-edged when `blur` is 0, which traces a sprite's silhouette. */
  setShadow?(color: string, blur: number, dx: number, dy: number): void;
  setPatternFill?(source: unknown): void;
  drawCanvasImage?(source: unknown, dx: number, dy: number, dw: number, dh: number): void;
  clearRect(x: number, y: number, w: number, h: number): void;
  fillRect(x: number, y: number, w: number, h: number): void;
  strokeRect(x: number, y: number, w: number, h: number): void;
  beginPath(): void;
  closePath(): void;
  moveTo(x: number, y: number): void;
  lineTo(x: number, y: number): void;
  arc(x: number, y: number, r: number, startAngle: number, endAngle: number): void;
  ellipse(x: number, y: number, rx: number, ry: number, rot: number, start: number, end: number): void;
  roundRect(x: number, y: number, w: number, h: number, radii: number): void;
  fill(): void;
  stroke(): void;
  fillText(text: string, x: number, y: number): void;
  measureTextWidth(text: string): number;
}

export interface Canvas2DRawContext {
  fillStyle: unknown;
  strokeStyle: unknown;
  lineWidth: number;
  font: string;
  globalAlpha: number;
  shadowColor: string;
  shadowBlur: number;
  shadowOffsetX: number;
  shadowOffsetY: number;
  setLineDash(segments: number[]): void;
  save(): void;
  restore(): void;
  clip(): void;
  translate(x: number, y: number): void;
  scale(x: number, y: number): void;
  rotate(radians: number): void;
  createPattern(source: unknown, repetition: string): unknown;
  createLinearGradient(x0: number, y0: number, x1: number, y1: number): CanvasGradientLike;
  createRadialGradient(x0: number, y0: number, r0: number, x1: number, y1: number, r1: number): CanvasGradientLike;
  drawImage(source: unknown, dx: number, dy: number, dw: number, dh: number): void;
  clearRect(x: number, y: number, w: number, h: number): void;
  fillRect(x: number, y: number, w: number, h: number): void;
  strokeRect(x: number, y: number, w: number, h: number): void;
  beginPath(): void;
  closePath(): void;
  moveTo(x: number, y: number): void;
  lineTo(x: number, y: number): void;
  arc(x: number, y: number, r: number, startAngle: number, endAngle: number): void;
  ellipse(x: number, y: number, rx: number, ry: number, rot: number, start: number, end: number): void;
  roundRect(x: number, y: number, w: number, h: number, radii: number): void;
  fill(): void;
  stroke(): void;
  fillText(text: string, x: number, y: number): void;
  measureText(text: string): { readonly width: number };
}

const PATTERN_CACHE = new WeakMap<object, unknown>();

function createPatternSetter(ctx: Canvas2DRawContext): (source: unknown) => void {
  return (source) => {
    if (typeof source !== "object" || source === null) return;
    let pat = PATTERN_CACHE.get(source);
    if (pat === undefined) {
      pat = ctx.createPattern(source, "repeat");
      if (pat !== null && pat !== undefined) PATTERN_CACHE.set(source, pat);
    }
    if (pat !== null && pat !== undefined) ctx.fillStyle = pat;
  };
}

function wrapStyleHelpers(ctx: Canvas2DRawContext) {
  return {
    setFill: (color: string) => { ctx.fillStyle = color; },
    setPatternFill: createPatternSetter(ctx),
    setLinearGradientFill: (x0: number, y0: number, x1: number, y1: number, stops: readonly GradientStop[]) => {
      const g = ctx.createLinearGradient(x0, y0, x1, y1);
      for (const s of stops) g.addColorStop(s.offset, s.color);
      ctx.fillStyle = g;
    },
    setRadialGradientFill: (x0: number, y0: number, r0: number, x1: number, y1: number, r1: number, stops: readonly GradientStop[]) => {
      const g = ctx.createRadialGradient(x0, y0, r0, x1, y1, r1);
      for (const s of stops) g.addColorStop(s.offset, s.color);
      ctx.fillStyle = g;
    },
    setStroke: (color: string, width: number) => { ctx.strokeStyle = color; ctx.lineWidth = width; },
    setFont: (font: string) => { ctx.font = font; },
    setAlpha: (alpha: number) => { ctx.globalAlpha = Math.max(0, Math.min(1, alpha)); },
    setShadow: (color: string, blur: number, dx: number, dy: number) => {
      ctx.shadowColor = color; ctx.shadowBlur = blur; ctx.shadowOffsetX = dx; ctx.shadowOffsetY = dy;
    },
    setLineDash: (segments: readonly number[]) => { ctx.setLineDash([...segments]); },
  };
}

export function wrapCanvas2D(ctx: Canvas2DRawContext): Canvas2DSink {
  return {
    ...wrapStyleHelpers(ctx),
    save: () => { ctx.save(); },
    restore: () => { ctx.restore(); },
    clip: () => { ctx.clip(); },
    translate: (x, y) => { ctx.translate(x, y); },
    scale: (x, y) => { ctx.scale(x, y); },
    rotate: (radians) => { ctx.rotate(radians); },
    drawCanvasImage: (source, dx, dy, dw, dh) => { ctx.drawImage(source, dx, dy, dw, dh); },
    clearRect: (x, y, w, h) => ctx.clearRect(x, y, w, h),
    fillRect: (x, y, w, h) => ctx.fillRect(x, y, w, h),
    strokeRect: (x, y, w, h) => ctx.strokeRect(x, y, w, h),
    beginPath: () => ctx.beginPath(),
    closePath: () => ctx.closePath(),
    moveTo: (x, y) => ctx.moveTo(x, y),
    lineTo: (x, y) => ctx.lineTo(x, y),
    arc: (x, y, r, s, e) => ctx.arc(x, y, r, s, e),
    ellipse: (x, y, rx, ry, rot, s, e) => ctx.ellipse(x, y, rx, ry, rot, s, e),
    roundRect: (x, y, w, h, rad) => ctx.roundRect(x, y, w, h, rad),
    fill: () => ctx.fill(),
    stroke: () => ctx.stroke(),
    fillText: (text, x, y) => ctx.fillText(text, x, y),
    measureTextWidth: (text) => ctx.measureText(text).width,
  };
}
