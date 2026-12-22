/** The WebGL side of the ground picture: textures in, one triangle out. */

import type { View } from "../camera.js";
import type { StormPatch } from "../fronts.js";
import { type LatLon, RAD, toLocal, type Vec3 } from "../geo.js";
import { buildNoise, NOISE_SIZE } from "../earth/noise.js";
import { FRAGMENT_SHADER, MAX_FRONTS, VERTEX_SHADER } from "../earth/shader.js";
import { HEIGHT_SLOT, SLOTS, slotOf, SURFACE_SLOT, TILE_DIST_KM, type TilePos } from "../earth/tile-atlas.js";

export interface GlobeImages {
  readonly land: ImageBitmap;
  readonly height: ImageBitmap;
  readonly dry: ImageBitmap;
}

export interface EarthScene {
  /** Towards the sun, in the axes of `view.frame`. */
  readonly sun: Vec3;
  readonly storms: readonly StormPatch[];
  /** Drives clouds and storms; stands still for viewers who asked for less motion. */
  readonly timeMs: number;
  readonly nowMs: number;
  readonly chart: { readonly centre: LatLon; readonly halfKm: number; readonly strength: number } | null;
}

/** Part of the canvas to draw into, in canvas pixels from the bottom left. */
export interface Viewport {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
  /** Only the disc inside is drawn. */
  readonly round?: boolean;
}

const UNITS = ["uLand", "uHeight", "uDry", "uNoise", "uSurfaceTiles", "uHeightTiles", "uChart"] as const;
type UnitName = (typeof UNITS)[number];
const FADE_MS = 450;

function compile(gl: WebGL2RenderingContext): WebGLProgram {
  const program = gl.createProgram();
  for (const [kind, source] of [[gl.VERTEX_SHADER, VERTEX_SHADER], [gl.FRAGMENT_SHADER, FRAGMENT_SHADER]] as const) {
    const shader = gl.createShader(kind);
    if (!shader) throw new Error("WebGL context lost");
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
  }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    const logs = (gl.getAttachedShaders(program) ?? []).map((s) => gl.getShaderInfoLog(s)).join("\n");
    throw new Error(`Earth shader: ${logs}${gl.getProgramInfoLog(program) ?? ""}`);
  }
  return program;
}

export class EarthGl {
  private readonly gl: WebGL2RenderingContext;
  private readonly program: WebGLProgram;
  private readonly uniforms = new Map<string, WebGLUniformLocation | null>();
  private readonly slots: ({ pos: TilePos; sinceMs: number } | null)[] = Array.from({ length: SLOTS * SLOTS }, () => null);

  constructor(gl: WebGL2RenderingContext) {
    this.gl = gl;
    this.program = compile(gl);
    gl.useProgram(this.program);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const at = gl.getAttribLocation(this.program, "aAt");
    gl.enableVertexAttribArray(at);
    gl.vertexAttribPointer(at, 2, gl.FLOAT, false, 0, 0);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    UNITS.forEach((name, i) => { this.texture(name, gl.LINEAR, gl.CLAMP_TO_EDGE); gl.uniform1i(this.at(name), i); });
    this.setNoise();
    gl.activeTexture(gl.TEXTURE0 + UNITS.indexOf("uSurfaceTiles"));
    gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA8, SURFACE_SLOT * SLOTS, SURFACE_SLOT * SLOTS);
    gl.activeTexture(gl.TEXTURE0 + UNITS.indexOf("uHeightTiles"));
    gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA16F, HEIGHT_SLOT * SLOTS, HEIGHT_SLOT * SLOTS);
  }

  private at(name: string): WebGLUniformLocation | null {
    const known = this.uniforms.get(name);
    if (known !== undefined) return known;
    const found = this.gl.getUniformLocation(this.program, name);
    this.uniforms.set(name, found);
    return found;
  }

  private texture(name: UnitName, minFilter: number, wrap: number): void {
    const { gl } = this;
    gl.activeTexture(gl.TEXTURE0 + UNITS.indexOf(name));
    gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, minFilter);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrap);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, wrap === gl.REPEAT ? gl.REPEAT : gl.CLAMP_TO_EDGE);
  }

  private setNoise(): void {
    const { gl } = this;
    this.texture("uNoise", gl.LINEAR_MIPMAP_LINEAR, gl.REPEAT);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, NOISE_SIZE, NOISE_SIZE, 0, gl.RGBA, gl.UNSIGNED_BYTE, buildNoise());
    gl.generateMipmap(gl.TEXTURE_2D);
  }

  setGlobe(images: GlobeImages): void {
    const { gl } = this;
    for (const [name, image] of [["uLand", images.land], ["uHeight", images.height], ["uDry", images.dry]] as const) {
      this.texture(name, gl.LINEAR_MIPMAP_LINEAR, gl.REPEAT);
      // The poles must not wrap onto each other.
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, gl.RED, gl.UNSIGNED_BYTE, image);
      gl.generateMipmap(gl.TEXTURE_2D);
      image.close();
    }
  }

  /** `heights` is null for open sea. */
  setTile(pos: TilePos, surface: Uint8Array, heights: Float32Array | null, nowMs: number): void {
    const { gl } = this;
    const x = pos.col % SLOTS; const y = pos.row % SLOTS;
    gl.activeTexture(gl.TEXTURE0 + UNITS.indexOf("uSurfaceTiles"));
    gl.texSubImage2D(gl.TEXTURE_2D, 0, x * SURFACE_SLOT, y * SURFACE_SLOT, SURFACE_SLOT, SURFACE_SLOT, gl.RGBA, gl.UNSIGNED_BYTE, surface);
    if (heights) {
      gl.activeTexture(gl.TEXTURE0 + UNITS.indexOf("uHeightTiles"));
      gl.texSubImage2D(gl.TEXTURE_2D, 0, x * HEIGHT_SLOT, y * HEIGHT_SLOT, HEIGHT_SLOT, HEIGHT_SLOT, gl.RGBA, gl.FLOAT, heights);
    }
    const held = this.slots[slotOf(pos)];
    const same = held?.pos.col === pos.col && held.pos.row === pos.row;
    this.slots[slotOf(pos)] = { pos, sinceMs: same ? held.sinceMs : nowMs };
  }

  setChart(picture: TexImageSource): void {
    const { gl } = this;
    gl.activeTexture(gl.TEXTURE0 + UNITS.indexOf("uChart"));
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, picture);
  }

  /** True while a tile is still fading in, so the next frame must be drawn too. */
  isFading(nowMs: number): boolean {
    return this.slots.some((s) => s !== null && nowMs - s.sinceMs < FADE_MS);
  }

  private setStorms(view: View, storms: readonly StormPatch[]): void {
    const { gl } = this;
    const near = storms.slice(0, MAX_FRONTS);
    gl.uniform1i(this.at("uFronts"), near.length);
    if (near.length === 0) return;
    gl.uniform4fv(this.at("uFront[0]"), near.flatMap((s) => [...toLocal(view.frame, s), s.radiusKm]));
    gl.uniform2fv(this.at("uFrontKind[0]"), near.flatMap((s) => [s.kind, s.strength]));
  }

  draw(view: View, scene: EarthScene, port: Viewport): void {
    const { gl } = this;
    const { camera } = view;
    gl.viewport(port.x, port.y, port.w, port.h);
    gl.uniform2f(this.at("uHalf"), view.width / 2 / view.focal, view.height / 2 / view.focal);
    gl.uniform1f(this.at("uRound"), port.round === true ? 1 : 0);
    gl.uniform2f(this.at("uPitch"), view.sinPitch, view.cosPitch);
    gl.uniform1f(this.at("uDist"), camera.distKm);
    gl.uniform1f(this.at("uPixel"), view.width / view.focal / port.w);
    gl.uniform3f(this.at("uPlace"), Math.sin(camera.lat * RAD), Math.cos(camera.lat * RAD), camera.lon);
    gl.uniform3f(this.at("uSun"), scene.sun[0], scene.sun[1], scene.sun[2]);
    gl.uniform1f(this.at("uTime"), (scene.timeMs / 1000) % 36_000);
    gl.uniform1f(this.at("uTiles"), Math.max(0, Math.min(1, (TILE_DIST_KM - camera.distKm) / 700)));
    gl.uniform3fv(this.at("uSlot[0]"), this.slots.flatMap((s) => (s ? [s.pos.col, s.pos.row, Math.min(1, (scene.nowMs - s.sinceMs) / FADE_MS)] : [0, 0, 0])));
    const chart = scene.chart ? toLocal(view.frame, scene.chart.centre) : null;
    gl.uniform4f(this.at("uGround"), chart?.[0] ?? 0, chart?.[1] ?? 0, scene.chart?.halfKm ?? 1, scene.chart?.strength ?? 0);
    this.setStorms(view, scene.storms);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
}
