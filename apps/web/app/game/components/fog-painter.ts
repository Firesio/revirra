/** Banks of acid fog on a canvas of their own, which the overlay lays under and over what stands in them. */

import { placeAlong } from "@revirra/kernel";
import { project, type View } from "../camera.js";
import { FOG_COVERS, FOG_NOISE_SHADER, FOG_NOISE_SIZE, FOG_SHADER } from "../earth/shader-fog.js";
import { VERTEX_SHADER } from "../earth/shader.js";
import { clamp, distanceKm, type LatLon, RAD, toLocal } from "../geo.js";
import { bankBox, type Box, coverNear, type FogBank, fogHeightKm, fogSeed } from "../overlay/fog.js";
import type { GroundView } from "../types.js";
import { sunInFrame } from "../sun.js";
import { bindScreen, linkProgram } from "./gl-program.js";

/** Vapour has no hard edges: fewer pixels than the page has are enough. */
const SCALE = 0.66;
const LEAST_SCALE = 0.25;
/** While the camera rests the slow billows need no more than this. */
const REST_FRAME_MS = 62;
const STEPS = 48;
const MAX_BANKS = 4;
/** The land under a bank, so many points a side: the terrain is no finer than that. */
const LAND_POINTS = 20;
/** The bank reaches a little past its radius. */
const LAND_REACH = 1.35;
/** The picture of the land is laid anew when the bank has crept this far. */
const LAND_STALE_KM = 0.5;

/** Metres a place stands over the land around it; undefined while its terrain is not here. */
export type ReliefLookup = (at: LatLon) => number | undefined;

interface Land {
  readonly picture: WebGLTexture;
  readonly at: LatLon;
  readonly isWhole: boolean;
}

export class FogPainter {
  private readonly gl: WebGL2RenderingContext;
  private readonly program: WebGLProgram;
  private readonly uniforms = new Map<string, WebGLUniformLocation | null>();
  private readonly lands = new Map<string, Land>();
  private lastDrawMs = Number.NEGATIVE_INFINITY;
  private scale = SCALE;

  private constructor(private readonly canvas: HTMLCanvasElement, gl: WebGL2RenderingContext) {
    this.gl = gl;
    bindScreen(gl);
    this.buildNoise(FOG_NOISE_SIZE);
    this.program = linkProgram(gl, "Fog", VERTEX_SHADER, FOG_SHADER);
    gl.useProgram(this.program);
    gl.uniform1i(this.at("uNoise"), 0); gl.uniform1i(this.at("uLie"), 1);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.enable(gl.SCISSOR_TEST);
  }

  /** `null` where a second WebGL context is not to be had: the ground still shows where the fog is. */
  static create(): FogPainter | null {
    const canvas = document.createElement("canvas");
    const gl = canvas.getContext("webgl2", { antialias: false, alpha: true, depth: false, premultipliedAlpha: true, preserveDrawingBuffer: true, powerPreference: "low-power" });
    return gl ? new FogPainter(canvas, gl) : null;
  }

  private at(name: string): WebGLUniformLocation | null {
    const known = this.uniforms.get(name);
    if (known !== undefined) return known;
    const found = this.gl.getUniformLocation(this.program, name);
    this.uniforms.set(name, found);
    return found;
  }

  /** Painted once, slice by slice, by the graphics card itself. */
  private buildNoise(size: number): void {
    const { gl } = this;
    const program = linkProgram(gl, "Fog noise", VERTEX_SHADER, FOG_NOISE_SHADER);
    gl.useProgram(program);
    const block = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_3D, block);
    gl.texStorage3D(gl.TEXTURE_3D, Math.log2(size) + 1, gl.RGBA8, size, size, size);
    const target = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, target);
    gl.viewport(0, 0, size, size);
    const slice = gl.getUniformLocation(program, "uSlice");
    for (let z = 0; z < size; z += 1) {
      gl.framebufferTextureLayer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, block, 0, z);
      gl.uniform1f(slice, (z + 0.5) / size);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.deleteFramebuffer(target); gl.deleteProgram(program);
    gl.generateMipmap(gl.TEXTURE_3D);
    gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
  }

  private resize(view: View): void {
    const { canvas } = this;
    const w = Math.max(1, Math.round(view.width * this.scale)); const h = Math.max(1, Math.round(view.height * this.scale));
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
  }

  /** How much of the bank lies over each point of the ground under it: the law of the kernel, `fogDensity`. */
  private landUnder(bank: FogBank, reliefAt: ReliefLookup): Land {
    const { gl } = this; const known = this.lands.get(bank.id);
    if (known?.isWhole && distanceKm(known.at, bank) < LAND_STALE_KM) return known;
    const half = bank.radiusKm * LAND_REACH; const depthM = bank.depthM ?? Number.POSITIVE_INFINITY; let isWhole = true;
    const shares = Uint8Array.from({ length: LAND_POINTS * LAND_POINTS }, (_, i) => {
      const east = (((i % LAND_POINTS) + 0.5) / LAND_POINTS) * 2 - 1; const north = ((Math.floor(i / LAND_POINTS) + 0.5) / LAND_POINTS) * 2 - 1;
      const reliefM = reliefAt(placeAlong(bank, Math.atan2(east, north) / RAD, Math.hypot(east, north) * half));
      if (reliefM === undefined) isWhole = false;
      return Math.round(255 * clamp(1 - (reliefM ?? 0) / depthM, 0, 1));
    });
    const picture = known?.picture ?? gl.createTexture();
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, picture);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, LAND_POINTS, LAND_POINTS, 0, gl.RED, gl.UNSIGNED_BYTE, shares);
    for (const [name, value] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]] as const) gl.texParameteri(gl.TEXTURE_2D, name, value);
    const land = { picture, at: { lat: bank.lat, lon: bank.lon }, isWhole };
    this.lands.set(bank.id, land);
    return land;
  }

  /** Pictures of banks that are gone. */
  private forget(banks: readonly FogBank[]): void {
    for (const [id, { picture }] of this.lands) if (!banks.some((bank) => bank.id === id)) { this.gl.deleteTexture(picture); this.lands.delete(id); }
  }

  private drawBank(view: View, bank: FogBank, box: Box, living: readonly GroundView[], reliefAt: ReliefLookup): void {
    const { gl } = this; const k = this.scale; const middle = toLocal(view.frame, bank); const course = (bank.towardDeg ?? 90) * RAD;
    gl.scissor(Math.floor(box.x * k), Math.floor((view.height - box.y - box.h) * k), Math.ceil(box.w * k) + 1, Math.ceil(box.h * k) + 1);
    gl.uniform4f(this.at("uBank"), middle[0], middle[1], middle[2], bank.radiusKm);
    gl.uniform4f(this.at("uCourse"), Math.sin(course), Math.cos(course), fogHeightKm(bank.radiusKm), fogSeed(bank.id));
    const land = this.landUnder(bank, reliefAt); const landAt = toLocal(view.frame, land.at);
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, land.picture);
    gl.uniform3f(this.at("uLand"), landAt[0], landAt[1], bank.radiusKm * LAND_REACH);
    const cover = coverNear(bank, living, FOG_COVERS);
    gl.uniform1i(this.at("uCovers"), cover.length);
    if (cover.length > 0) gl.uniform3fv(this.at("uCover"), cover.flatMap(({ cell, caught }) => { const at = toLocal(view.frame, cell); return [at[0], at[1], caught]; }));
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  /** The picture of all banks in view, as large as the page, or null when there are none. */
  draw(view: View, banks: readonly FogBank[], living: readonly GroundView[], light: { readonly epochMin: number; readonly nowMs: number; readonly moved: boolean; readonly still: boolean }, reliefAt: ReliefLookup): HTMLCanvasElement | null {
    const seen = banks.flatMap((bank) => { const box = bankBox(view, bank); return box ? [{ bank, box, y: project(view, bank).y }] : []; }).sort((a, b) => a.y - b.y).slice(-MAX_BANKS);
    this.forget(banks);
    if (seen.length === 0) { this.lastDrawMs = Number.NEGATIVE_INFINITY; return null; }
    if (!light.moved && light.nowMs - this.lastDrawMs < REST_FRAME_MS) return this.canvas;
    this.lastDrawMs = light.nowMs;
    this.resize(view);
    const { gl } = this; const sun = sunInFrame(light.epochMin, view.frame);
    gl.viewport(0, 0, this.canvas.width, this.canvas.height);
    gl.scissor(0, 0, this.canvas.width, this.canvas.height);
    gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
    gl.uniform2f(this.at("uHalf"), view.width / 2 / view.focal, view.height / 2 / view.focal);
    gl.uniform2f(this.at("uPitch"), view.sinPitch, view.cosPitch);
    gl.uniform1f(this.at("uDist"), view.camera.distKm);
    gl.uniform3f(this.at("uSun"), sun[0], sun[1], sun[2]);
    gl.uniform1f(this.at("uTime"), light.still ? 0 : (light.nowMs / 1000) % 36_000);
    gl.uniform1f(this.at("uSteps"), STEPS);
    for (const { bank, box } of seen) this.drawBank(view, bank, box, living, reliefAt);
    return this.canvas;
  }

  /** Fewer pixels for machines that cannot keep up. */
  lighten(): void {
    this.scale = Math.max(LEAST_SCALE, this.scale * 0.75);
  }
}
