import type {
  Cooler,
  FanSlotAxis,
  FanState,
  FanZone,
  Gpu,
  PcCase,
  SimConfig,
  ThermalResult,
} from '../types/hardware';
import type { FanVisual, Geometry, Point, Rect } from './geometry';
import type { CfdBounds } from './cfd/cfdTypes';

/**
 * 2D airflow vector field + particle physics (60 fps oriented).
 * Coordinates are "sim space" (see geometry.ts): the case spans x ∈ [0, aspect], y ∈ [0, 1].
 * 2D CFD fields may cover a larger domain (case + exterior halo) via `bounds`.
 */

export interface SimModelInput {
  geo: Geometry;
  thermal: ThermalResult;
  pcCase: PcCase;
  cooler: Cooler;
  gpu: Gpu;
  config: SimConfig;
}

export interface FlowField {
  cols: number;
  rows: number;
  aspect: number;
  vx: Float32Array;
  vy: Float32Array;
  /** Normalised temperature field 0..1 for the heatmap overlay & particle heating. */
  heat: Float32Array;
  /** Optional 1 = solid cell mask (2D CFD fields): tracer particles are absorbed by solids/walls. */
  solid?: Uint8Array | null;
  /** Sim-space domain covered by the grid; defaults to the case rectangle [0, aspect] × [0, 1]. */
  bounds?: CfdBounds | null;
}

/** Sim-space bounds of a flow field (case rectangle unless the CFD field includes an exterior halo). */
export function fieldBounds(field: FlowField): CfdBounds {
  return field.bounds ?? { xMin: 0, xMax: field.aspect, yMin: 0, yMax: 1 };
}

export const FLOW_ROWS = 44;
export const PARTICLE_COUNT = 360;

const clamp = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v));
const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;

function inv(x: number, y: number): Point {
  const l = Math.hypot(x, y) || 1;
  return { x: x / l, y: y / l };
}

/** Direction an active fan blows towards, in sim space. */
export function fanFlowDirection(zone: FanZone, state: FanState, axis?: FanSlotAxis): Point {
  if (state === 'none') return { x: 0, y: 0 };
  const intake = state === 'intake';
  if (axis === 'angled') return intake ? inv(-0.94, 0.28) : inv(0.94, -0.28);
  switch (zone) {
    case 'rear':
      return { x: intake ? 1 : -1, y: 0 };
    case 'front':
      return { x: intake ? -1 : 1, y: 0 };
    case 'top':
      return { x: 0, y: intake ? 1 : -1 };
    case 'bottom':
      return { x: 0, y: intake ? -1 : 1 };
    case 'side':
      return intake ? inv(-1, 0.08) : inv(1, -0.05);
    default:
      return { x: 0, y: 0 };
  }
}

/** Thermal colour ramp: cold cyan-blue → warm orange-yellow → hot red. */
const HEAT_STOPS: Array<[number, [number, number, number]]> = [
  [0.0, [56, 189, 248]],
  [0.28, [34, 211, 238]],
  [0.48, [250, 204, 21]],
  [0.7, [251, 146, 60]],
  [1.0, [248, 66, 66]],
];

export function heatColor(t: number): [number, number, number] {
  const c = clamp(t, 0, 1);
  for (let i = 0; i < HEAT_STOPS.length - 1; i++) {
    const [t0, c0] = HEAT_STOPS[i];
    const [t1, c1] = HEAT_STOPS[i + 1];
    if (c <= t1) {
      const k = (c - t0) / (t1 - t0 || 1);
      return [
        Math.round(lerp(c0[0], c1[0], k)),
        Math.round(lerp(c0[1], c1[1], k)),
        Math.round(lerp(c0[2], c1[2], k)),
      ];
    }
  }
  return HEAT_STOPS[HEAT_STOPS.length - 1][1];
}

// ---------------------------------------------------------------------------
// Vector field synthesis
// ---------------------------------------------------------------------------

function addPointJet(
  vx: Float32Array,
  vy: Float32Array,
  cols: number,
  rows: number,
  aspect: number,
  fx: number,
  fy: number,
  dx: number,
  dy: number,
  len: number,
  spread0: number,
  strength: number,
  halfSpan: number,
): void {
  const cellW = aspect / cols;
  const cellH = 1 / rows;
  for (let j = 0; j < rows; j++) {
    const py = (j + 0.5) * cellH - fy;
    for (let i = 0; i < cols; i++) {
      const px = (i + 0.5) * cellW - fx;
      const a = px * dx + py * dy;
      if (a <= -0.1 || a >= len) continue;
      const lat = -px * dy + py * dx;
      const idx = j * cols + i;
      if (a >= 0) {
        const t = a / len;
        const s = spread0 * (1 + 1.25 * t);
        const w = Math.pow(1 - t, 1.15) * Math.exp((-(lat * lat) / (s * s)) * 1.15);
        vx[idx] += dx * strength * w;
        vy[idx] += dy * strength * w;
      } else {
        // Suction towards the fan face from upstream (mostly matters for exhaust fans).
        const s = halfSpan * 0.95 + 0.02;
        const w = Math.exp(-(a * a) / (0.045 * 0.045)) * Math.exp(-(lat * lat) / (s * s));
        vx[idx] += dx * strength * 0.55 * w;
        vy[idx] += dy * strength * 0.55 * w;
      }
    }
  }
}

function addExhaustSuction(
  vx: Float32Array,
  vy: Float32Array,
  cols: number,
  rows: number,
  aspect: number,
  fx: number,
  fy: number,
  dx: number,
  dy: number,
  depth: number,
  halfSpan: number,
  strength: number,
): void {
  // Cone-shaped pull towards an exhaust fan from inside the case (upstream side, a < 0).
  const cellW = aspect / cols;
  const cellH = 1 / rows;
  for (let j = 0; j < rows; j++) {
    const relY = (j + 0.5) * cellH - fy;
    for (let i = 0; i < cols; i++) {
      const relX = (i + 0.5) * cellW - fx;
      const a = relX * dx + relY * dy;
      if (a > 0.04 || a < -depth) continue;
      const lat = -relX * dy + relY * dx;
      const t = clamp(-a / depth, 0, 1); // 0 at the fan face, 1 at the far edge of the cone
      const spread = halfSpan * (0.95 + 0.9 * t);
      const w = Math.pow(1 - t, 0.65) * Math.exp((-(lat * lat) / (spread * spread)) * 1.25);
      const idx = j * cols + i;
      vx[idx] += dx * strength * w;
      vy[idx] += dy * strength * w;
    }
  }
}

export function buildFlowField(input: SimModelInput): FlowField {
  const { geo, thermal, cooler, config } = input;
  const aspect = geo.aspect;
  const rows = FLOW_ROWS;
  const cols = Math.max(8, Math.round(rows * aspect));
  const n = rows * cols;
  const vx = new Float32Array(n);
  const vy = new Float32Array(n);
  const heat = new Float32Array(n);
  const cellW = aspect / cols;
  const cellH = 1 / rows;

  const visualById = new Map<string, FanVisual>(geo.fans.map((f) => [f.id, f]));
  const powerGpu = thermal.power_gpu_w;
  const powerCpu = thermal.power_cpu_w;
  const powerNormGpu = clamp(powerGpu / 575, 0, 1.15);
  const ftrNorm = clamp(thermal.bracket.up / 0.6, 0.2, 1.1);
  const flowPow = clamp(powerNormGpu * ftrNorm * Math.min(1,thermal.physics.gpuSpeed/.6), 0, 1.2);
  const rearPow = clamp(thermal.bracket.rearW / (575 * 0.15), 0, 1.2);

  // ---- 1. Fan jets ---------------------------------------------------------
  for (const fc of thermal.fans) {
    if (fc.disabled || fc.state === 'none' || fc.effective_cfm <= 0.01) continue;
    const vis = visualById.get(fc.slot.id);
    if (!vis) continue;
    const d = fanFlowDirection(fc.slot.zone, fc.state, fc.slot.axis);
    const cfmNorm = clamp(fc.effective_cfm / 70, 0, 1.6);
    const strength = (0.5 + 0.5 * cfmNorm) * 1.75;
    const isCircle = vis.shape === 'circle';
    const halfSpan = Math.max(0.014, Math.abs(d.y) * vis.rx + Math.abs(d.x) * vis.ry);
    const jetLen = isCircle ? 0.46 : 0.42;
    const spread0 = Math.max(0.045, halfSpan * 0.8);
    addPointJet(vx, vy, cols, rows, aspect, vis.cx, vis.cy, d.x, d.y, jetLen, spread0, strength, halfSpan);
    if (fc.state === 'exhaust') {
      // Exhaust fans also pull a visible stream of air from inside the case towards the fan face.
      const depth = clamp(halfSpan * 1.4, 0.13, 0.22);
      const suction = 1.05 + 0.5 * Math.min(1.2, cfmNorm);
      addExhaustSuction(vx, vy, cols, rows, aspect, vis.cx, vis.cy, d.x, d.y, depth, halfSpan, suction);
    }
  }

  // ---- 2. Air cooler stream (tower pushes air through → strong directed jet) --
  if (cooler.type === 'air' && geo.cooler.kind === 'air') {
    const r = geo.cooler.rect;
    const dir = config.airDirection === 'right_to_left' ? -1 : 1;
    const cyC = r.y + r.h / 2;
    const centerX = r.x + r.w / 2;
    const strength = (0.52 + 0.38 * (cooler.cooling_spec.max_cfm_total / 180))*thermal.physics.tower/.8;
    const span = r.h * 0.42;
    const len = r.w * 0.55 + 0.36;
    const intakeX = centerX + dir * r.w * 0.62;
    for (let j = 0; j < rows; j++) {
      const py = (j + 0.5) * cellH;
      for (let i = 0; i < cols; i++) {
        const px = (i + 0.5) * cellW;
        const idx = j * cols + i;
        const lat = py - cyC;
        const g = Math.exp(-(lat * lat) / (span * span));

        // Suction into the intake face
        const sx = intakeX - px;
        const sw =
          Math.exp(-(sx * sx) / (2 * 0.1 * 0.1)) *
          Math.exp(-(lat * lat) / (2 * span * span));
        if (sw > 0.02) {
          const sl = Math.hypot(sx, lat * 0.6) || 1;
          vx[idx] += (sx / sl) * 0.42 * strength * sw;
          vy[idx] += ((lat * 0.6) / sl) * 0.42 * strength * sw;
        }

        // Main jet through the tower and downstream
        const a = (px - centerX) * dir;
        if (a >= -r.w * 0.55 && a <= len) {
          const fadeStart = r.w * 0.3;
          const shape =
            a <= fadeStart ? 1 : Math.pow(Math.max(0, 1 - (a - fadeStart) / (len - fadeStart)), 1.1);
          const upstream = a < -r.w * 0.2 ? clamp(1 - (-a - r.w * 0.2) / (r.w * 0.35), 0, 1) : 1;
          const w = shape * upstream * g * strength * 1.85;
          vx[idx] += dir * w;
        }
      }
    }
  }

  // ---- 3. GPU through-flow, plume & rear exhaust ---------------------------
  const gRect = geo.gpu.rect;
  const vertical = geo.gpu.vertical;
  for (let j = 0; j < rows; j++) {
    const py = (j + 0.5) * cellH;
    for (let i = 0; i < cols; i++) {
      const px = (i + 0.5) * cellW;
      const idx = j * cols + i;
      if (!vertical) {
        const inX = px > gRect.x && px < gRect.x + gRect.w;
        const inY = py > gRect.y - 0.012 && py < gRect.y + gRect.h + 0.012;
        if (inX && inY) {
          const lx = clamp((px - gRect.x) / (gRect.w * 0.12), 0, 1);
          const cxMid = gRect.x + gRect.w * 0.5;
          const prof = 0.45 + 0.55 * Math.exp(-Math.pow((px - cxMid) / (gRect.w * 0.42), 2));
          vy[idx] -= 0.5 * flowPow * prof * lx;
        }
        if (py < gRect.y) {
          const dxp = px - (gRect.x + gRect.w * 0.5);
          const dyp = gRect.y - py;
          const w =
            Math.exp(-Math.pow(dxp / (gRect.w * 0.42), 2)) * Math.exp(-dyp / 0.34);
          vy[idx] -= 0.5 * flowPow * w * 1.15;
        }
        if (inY) {
          const dxr = px - (gRect.x + gRect.w * 0.1);
          const w = Math.exp(-Math.pow(dxr / (gRect.w * 0.22), 2)) * rearPow;
          vx[idx] -= 0.35 * w;
        }
      } else {
        const inside =
          px > gRect.x && px < gRect.x + gRect.w && py > gRect.y && py < gRect.y + gRect.h;
        if (inside) {
          vy[idx] -= 0.25 * flowPow;
          vx[idx] -= 0.08 * flowPow;
        }
        if (py < gRect.y) {
          const dxp = px - (gRect.x + gRect.w * 0.5);
          const dyp = gRect.y - py;
          const w =
            Math.exp(-Math.pow(dxp / (gRect.w * 1.2 + 0.045), 2)) * Math.exp(-dyp / 0.32);
          vy[idx] -= 0.5 * flowPow * w * 1.1;
        }
      }
    }
  }

  // ---- 4. Heat field --------------------------------------------------------
  // Soft, diffusing heat sources: components release heat into the surrounding air
  // (halos / widening plumes), then a short 3×3 diffusion pass lets heat bleed
  // sideways so the overlay shows warm air around the components, not hard rectangles.
  const gHeat = clamp(0.12 + powerNormGpu * 0.8, 0.12, 0.92);
  const gCx = gRect.x + gRect.w * 0.5;
  const gCy = gRect.y + gRect.h * 0.5;
  for (let j = 0; j < rows; j++) {
    const py = (j + 0.5) * cellH;
    for (let i = 0; i < cols; i++) {
      const px = (i + 0.5) * cellW;
      const idx = j * cols + i;
      // inside GPU (softened so the card itself is not one solid red block)
      const inside =
        px > gRect.x - 0.012 &&
        px < gRect.x + gRect.w + 0.012 &&
        py > gRect.y - 0.012 &&
        py < gRect.y + gRect.h + 0.012;
      if (inside) heat[idx] += gHeat * (0.36 + 0.26 * ftrNorm);
      const dxp = px - gCx;
      // rising plume above the card (wider & taller)
      if (py < gRect.y + 0.01) {
        const dyp = Math.max(0, gRect.y - py);
        const wx = vertical ? gRect.w * 1.35 + 0.06 : gRect.w * 0.56;
        const w = Math.exp(-Math.pow(dxp / wx, 2)) * Math.exp(-dyp / 0.4);
        heat[idx] += gHeat * 0.6 * (0.55 + 0.45 * ftrNorm) * w;
      }
      if (!vertical) {
        // warm skirt below the card (recirculating air under the GPU)
        if (py > gRect.y + gRect.h - 0.01) {
          const dyb = py - (gRect.y + gRect.h);
          const w = Math.exp(-Math.pow(dxp / (gRect.w * 0.54), 2)) * Math.exp(-dyb / 0.12);
          heat[idx] += gHeat * 0.34 * w;
        }
        // lateral halos on both sides of the card
        const outsideX = Math.max(gRect.x - px, px - (gRect.x + gRect.w), 0);
        if (outsideX > 0) {
          const dyv = (py - gCy) / (gRect.h * 0.85);
          heat[idx] += gHeat * 0.3 * Math.exp(-outsideX / 0.055) * Math.exp(-(dyv * dyv));
        }
      } else {
        const outsideX = Math.max(gRect.x - px, px - (gRect.x + gRect.w), 0);
        const dyv = (py - gCy) / (gRect.h * 0.6);
        if (outsideX > 0 && Math.abs(dyv) < 1.35) {
          heat[idx] += gHeat * 0.2 * Math.exp(-outsideX / 0.05) * Math.exp(-(dyv * dyv));
        }
        if (py > gRect.y + gRect.h - 0.01) {
          const dyb = py - (gRect.y + gRect.h);
          const w = Math.exp(-Math.pow(dxp / (gRect.w * 1.6 + 0.05), 2)) * Math.exp(-dyb / 0.1);
          heat[idx] += gHeat * 0.25 * w;
        }
      }
    }
  }

  // CPU heat
  const cHeat = clamp(0.18 + (powerCpu / 125) * 0.65, 0.18, 0.9);
  if (cooler.type === 'air' && geo.cooler.kind === 'air') {
    const r = geo.cooler.rect;
    const dir = config.airDirection === 'right_to_left' ? -1 : 1;
    const cyC = r.y + r.h / 2;
    const exX = r.x + r.w / 2 + dir * r.w * 0.42;
    const span0 = r.h * 0.46;
    for (let j = 0; j < rows; j++) {
      const py = (j + 0.5) * cellH;
      for (let i = 0; i < cols; i++) {
        const px = (i + 0.5) * cellW;
        const idx = j * cols + i;
        const inCooler = px > r.x && px < r.x + r.w && py > r.y && py < r.y + r.h;
        const lat = py - cyC;
        // soft warm halo around the tower (heat soaking into the surrounding air on every side)
        const dxOut = Math.max(r.x - px, 0, px - (r.x + r.w));
        const dyOut = Math.max(r.y - py, 0, py - (r.y + r.h));
        const dOut = Math.hypot(dxOut, dyOut);
        if (dOut < 0.14) {
          heat[idx] += cHeat * 0.34 * Math.exp(-dOut / 0.05) * Math.exp(-(lat * lat) / (r.h * r.h * 0.9));
        }
        if (inCooler) {
          const g = Math.exp(-(lat * lat) / (span0 * span0));
          heat[idx] += cHeat * 0.58 * g;
        }
        // exhaust plume: widens with distance so heat fans out into the chamber
        const a = (px - exX) * dir;
        if (a > 0 && a < 0.66) {
          const spanT = span0 * (1 + 0.95 * (a / 0.66));
          const w = Math.exp(-a / 0.3) * Math.exp(-(lat * lat) / (spanT * spanT));
          heat[idx] += cHeat * 0.72 * w;
        }
      }
    }
  } else if (thermal.aio_bound && config.aioFanMode === 'intake') {
    // Intake radiator dumps CPU heat into the case along its blowing direction.
    const zone = thermal.aio_zone;
    const rad = geo.radiator;
    if (zone && rad) {
      const d = fanFlowDirection(zone, 'intake');
      const rc = rad.center;
      const span0 = Math.max(0.09, Math.min(rad.rect.w, rad.rect.h) * 0.55);
      for (let j = 0; j < rows; j++) {
        const py = (j + 0.5) * cellH - rc.y;
        for (let i = 0; i < cols; i++) {
          const px = (i + 0.5) * cellW - rc.x;
          const a = px * d.x + py * d.y;
          if (a <= 0 || a >= 0.72) continue;
          const lat = -px * d.y + py * d.x;
          const spanT = span0 * (1 + 1.0 * (a / 0.72));
          const w = Math.exp(-a / 0.3) * Math.exp(-(lat * lat) / (spanT * spanT));
          heat[j * cols + i] += cHeat * 0.78 * w;
        }
      }
    }
  }

  // Heat from an internal PSU outlet rises away from its mounting position.
  if (geo.psu.heatRegion && thermal.psu_case_heat_w > 0) {
    const region = geo.psu.heatRegion;
    const centerX = region.x + region.w / 2;
    const centerY = region.y + region.h / 2;
    const strength = Math.min(0.65, thermal.psu_case_heat_w / 145);
    for (let j = 0; j < rows; j++) {
      const py = (j + 0.5) * cellH;
      if (py < region.y - 0.20 || py > region.y + region.h) continue;
      const dy = (py - centerY) / region.h;
      for (let i = 0; i < cols; i++) {
        const dx = ((i + 0.5) * cellW - centerX) / (region.w * 0.55);
        heat[j * cols + i] += strength * Math.exp(-(dx * dx + dy * dy));
      }
    }
  }

  // ---- 4b. Diffuse heat sideways / around corners (two 3×3 smoothing passes) --
  for (let pass = 0; pass < 2; pass++) {
    const src = heat.slice();
    for (let j = 0; j < rows; j++) {
      for (let i = 0; i < cols; i++) {
        const idx = j * cols + i;
        const l = src[j * cols + Math.max(0, i - 1)];
        const r = src[j * cols + Math.min(cols - 1, i + 1)];
        const u = src[Math.max(0, j - 1) * cols + i];
        const d = src[Math.min(rows - 1, j + 1) * cols + i];
        heat[idx] = src[idx] * 0.52 + (l + r + u + d) * 0.12;
      }
    }
  }

  // ---- 5. Buoyancy + clamp --------------------------------------------------
  for (let j = 0; j < rows; j++) {
    for (let i = 0; i < cols; i++) {
      const idx = j * cols + i;
      const h = clamp(heat[idx], 0, 1);
      heat[idx] = h;
      vy[idx] -= 0.16 * h; // rising warm air
      // clamp extreme velocities
      vx[idx] = clamp(vx[idx], -2.6, 2.6);
      vy[idx] = clamp(vy[idx], -2.6, 2.6);
    }
  }

  return { cols, rows, aspect, vx, vy, heat };
}

// ---------------------------------------------------------------------------
// Field sampling (bilinear)
// ---------------------------------------------------------------------------

function bilinear(field: Float32Array, cols: number, rows: number, gx: number, gy: number): number {
  const x0 = Math.floor(gx);
  const y0 = Math.floor(gy);
  const x1 = Math.min(cols - 1, x0 + 1);
  const y1 = Math.min(rows - 1, y0 + 1);
  const tx = gx - x0;
  const ty = gy - y0;
  const a = f_lerp(field[y0 * cols + x0], field[y0 * cols + x1], tx);
  const b = f_lerp(field[y1 * cols + x0], field[y1 * cols + x1], tx);
  return f_lerp(a, b, ty);
}

function f_lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

export function sampleFlow(field: FlowField, x: number, y: number): [number, number] {
  const b = fieldBounds(field);
  const gx = clamp(((x - b.xMin) / (b.xMax - b.xMin)) * field.cols - 0.5, 0, field.cols - 1);
  const gy = clamp(((y - b.yMin) / (b.yMax - b.yMin)) * field.rows - 0.5, 0, field.rows - 1);
  return [
    bilinear(field.vx, field.cols, field.rows, gx, gy),
    bilinear(field.vy, field.cols, field.rows, gx, gy),
  ];
}

export function sampleHeat(field: FlowField, x: number, y: number): number {
  const b = fieldBounds(field);
  const gx = clamp(((x - b.xMin) / (b.xMax - b.xMin)) * field.cols - 0.5, 0, field.cols - 1);
  const gy = clamp(((y - b.yMin) / (b.yMax - b.yMin)) * field.rows - 0.5, 0, field.rows - 1);
  return bilinear(field.heat, field.cols, field.rows, gx, gy);
}

/** True when (x, y) falls inside a solid CFD cell (bounce-back walls / blocks). */
export function isSolidAt(field: FlowField, x: number, y: number): boolean {
  const solid = field.solid;
  if (!solid) return false;
  const b = fieldBounds(field);
  const i = clamp(Math.floor(((x - b.xMin) / (b.xMax - b.xMin)) * field.cols), 0, field.cols - 1);
  const j = clamp(Math.floor(((y - b.yMin) / (b.yMax - b.yMin)) * field.rows), 0, field.rows - 1);
  return solid[j * field.cols + i] === 1;
}

/** Find the nearest non-solid point to (x, y), spiralling outwards; null if none within reach. */
function nearestFluidPoint(field: FlowField, x: number, y: number): Point | null {
  if (!isSolidAt(field, x, y)) return { x, y };
  const b = fieldBounds(field);
  for (let rad = 0.012; rad <= 0.21; rad += 0.012) {
    for (let a = 0; a < 12; a++) {
      const ang = (a / 12) * Math.PI * 2 + rad * 13;
      const nx = clamp(x + Math.cos(ang) * rad, b.xMin + 0.014, b.xMax - 0.014);
      const ny = clamp(y + Math.sin(ang) * rad, b.yMin + 0.014, b.yMax - 0.014);
      if (nx <= b.xMin + 0.015 || nx >= b.xMax - 0.015 || ny <= b.yMin + 0.015 || ny >= b.yMax - 0.015) continue;
      if (!isSolidAt(field, nx, ny)) return { x: nx, y: ny };
    }
  }
  return null;
}

// ---------------------------------------------------------------------------
// Particle system
// ---------------------------------------------------------------------------

interface SpawnSource {
  kind: 'fan' | 'gap' | 'wisp' | 'psu';
  x: number;
  y: number;
  dx: number;
  dy: number;
  halfSpan: number;
  weight: number;
  baseSpeed: number;
  sourceId: string;
}

interface CaptureZone {
  shape: 'rect' | 'circle';
  x: number;
  y: number;
  dx: number;
  dy: number;
  /** Rect (slab fans): half extents perpendicular to / along the blowing direction. */
  halfPerp: number;
  halfAlong: number;
  /** Circle fans only. */
  r: number;
}

export interface Particle {
  x: number;
  y: number;
  px: number;
  py: number;
  vx: number;
  vy: number;
  heat: number;
  age: number;
  life: number;
  size: number;
  source?:string;
  trail?:{x:number;y:number;age:number};
  seed: number;
  alive: boolean;
}

// Seeds are visual samples, never extra mass, heat or momentum. Stratify across
// openings and the chamber so fast, narrow outlets do not vanish between frames.
interface TracerRegion extends Rect {
  id:string;
  weight:number;
  life:number;
  warmth:number;
}

function tracerRegions({geo,thermal:t,gpu,config}:SimModelInput,field:FlowField) {
  const regions:TracerRegion[]=[];
  const add=(id:string,x:number,y:number,w:number,h:number,weight:number,life:number,warmth=0)=>{
    if(weight>0) regions.push({id,x,y,w,h,weight,life,warmth});
  };
  const cell=(fieldBounds(field).yMax-fieldBounds(field).yMin)/field.rows;
  const a=geo.aspect;
  const rearSpace=Math.min(.1,t.bracket.gap/geo.heightMm);
  const fans=t.fans.filter(f=>!f.disabled&&f.state!=='none'&&f.effective_cfm>.01);
  const sum=fans.reduce((s,f)=>s+f.effective_cfm,0);
  for(const f of fans){
    const s=f.slot,z=s.zone;
    const horizontal=z==='top'||z==='bottom';
    const width=.79*s.size_mm/geo.heightMm;
    const intake=f.state==='intake';
    const offset=intake?-(z==='rear'?Math.min(.034,rearSpace*.5):.036):.016;
    const x=horizontal?s.pos.x*a-width/2:z==='rear'?offset:a-offset;
    const y=horizontal?(z==='top'?offset:1-offset):s.pos.y-width/2;
    add(s.id,x,y,horizontal?width:0,horizontal?0:width,
      (intake?42:25)*(f.effective_cfm/sum)+.65,intake?3.8:1.15);
  }
  // Sample both the interior and exterior. These points can reveal passive
  // flow through unpowered vents, including flow opposite to a nearby fan.
  add('air',.012,.012,a-.024,.976,16,3.4);
  add('rear-air',-rearSpace*.9,0,rearSpace*.8,1,3,2);
  add('top-air',0,-.095,a,.085,2,2);
  add('bottom-air',0,1.01,a,.085,2,2);
  add('front-air',a+.01,0,.085,1,2,2);
  const br=t.bracket;
  if(br.cfm>.01){
    const half=Math.max(cell*.51,Math.min(.06,gpu.dimensions_mm.thickness_mm*.35/geo.heightMm));
    const warmth=clamp((br.outletC-config.ambientC)/32,0,1);
    add('pcie',cell*.55,br.y-half*.76,0,half*1.52,Math.min(9,1.6+.46*br.cfm),.76,warmth);
  }
  const g=geo.gpu.rect;
  const drive=t.physics.gpuSpeed;
  if(drive>0){
    const split=clamp(br.up,0,1);
    if(!geo.gpu.vertical){
      add('gpu-through',g.x+g.w*.5,g.y+.25*g.h,g.w*.44,0,drive*split*12,1.95);
      add('gpu-core',g.x+g.w*.1,g.y+g.h*.82,g.w*.75,0,drive*(1-split)*9,1.8);
    }else add('gpu-vertical',g.x+g.w*.9,g.y,0,g.h,drive*7,1.8);
  }
  if(geo.cooler.kind==='air'){
    const r=geo.cooler.rect;
    add('tower',r.x+r.w*(config.airDirection==='right_to_left'?.88:.12),r.y+.1*r.h,0,r.h*.8,7*t.physics.tower,1.95);
  }
  const psu=geo.psu;
  if(psu.heatRegion){
    const r=psu.heatRegion;
    add('psu',r.x,r.y,r.w,r.h,Math.min(4,t.psu_case_heat_w/18),2);
  }else add('psu-out',-1.45*cell,psu.exhaust.y-.025,0,.05,Math.min(5,t.psu_heat_w/16),.8);
  return regions;
}

// Conservative segment test including diagonal corner contacts. A thin panel
// cannot be skipped even if the renderer misses frames.
export function fluidSegment(f:FlowField,x:number,y:number,x1:number,y1:number){
  if(!f.solid)return true;
  const b=fieldBounds(f);
  const sx=f.cols/(b.xMax-b.xMin),sy=f.rows/(b.yMax-b.yMin);
  const steps=Math.max(1,Math.ceil(2*Math.max(Math.abs(x1-x)*sx,Math.abs(y1-y)*sy)));
  let i=Math.floor((x-b.xMin)*sx),j=Math.floor((y-b.yMin)*sy);
  if(steps===1 && i===Math.floor((x1-b.xMin)*sx) && j===Math.floor((y1-b.yMin)*sy))
    return i>=1&&i<f.cols-1&&j>=1&&j<f.rows-1&&!f.solid[j*f.cols+i];
  for(let n=1;n<=steps;n++){
    const u=Math.floor((x-b.xMin+(x1-x)*n/steps)*sx);
    const v=Math.floor((y-b.yMin+(y1-y)*n/steps)*sy);
    if(u<1||u>=f.cols-1||v<1||v>=f.rows-1||f.solid[v*f.cols+u])return false;
    if(i!==u&&j!==v&&(f.solid[v*f.cols+i]||f.solid[j*f.cols+u]))return false;
    i=u;j=v;
  }
  return true;
}

export class AirflowSimulation {
  private regions:TracerRegion[]=[];
  private assignments:TracerRegion[]=[];

  private previous:FlowField|null=null;
  private receivedAt=0;
  private interval=1/30;

  private assignTracers(field:FlowField, preserve=false){
    this.regions=tracerRegions(this.model!,field);
    const sum=this.regions.reduce((n,r)=>n+r.weight,0);
    this.assignments=this.particles.map((p,i)=>{
      if(!preserve || !this.regions.some(r=>r.id===p.source)) p.alive=false;
      let w=(i+.5)*sum/this.particles.length;
      for(const region of this.regions){
        w-=region.weight;
        if(w<=0)return region;
      }
      return this.regions[0];
    });
  }

  private trace(field:FlowField,dt:number){
    // Colour only. Apply the same exterior contrast as the heatmap, and
    // compress the interior range so diluted plumes remain distinguishable.
    const colour=(x:number,y:number)=>{
      const v=sampleHeat(field,x,y);
      return x<0||x>field.aspect||y<0||y>1 ? Math.min(1,Math.pow(v,.45)*1.9) : Math.sqrt(v);
    };
    const b=fieldBounds(field);
    const cell=Math.min((b.xMax-b.xMin)/field.cols,(b.yMax-b.yMin)/field.rows);
    const mix=clamp((this.time-this.receivedAt)/this.interval,0,1);
    const prev=mix<1?this.previous:null;
    const {cols,rows}=field;
    const sx=cols/(b.xMax-b.xMin),sy=rows/(b.yMax-b.yMin);
    let vx=0,vy=0;
    const velocity=(x:number,y:number)=>{
      const gx=clamp((x-b.xMin)*sx-.5,0,cols-1);
      const gy=clamp((y-b.yMin)*sy-.5,0,rows-1);
      vx=bilinear(field.vx,cols,rows,gx,gy);
      vy=bilinear(field.vy,cols,rows,gx,gy);
      if(prev){
        vx=f_lerp(bilinear(prev.vx,cols,rows,gx,gy),vx,mix);
        vy=f_lerp(bilinear(prev.vy,cols,rows,gx,gy),vy,mix);
      }
    };
    const follow=1-Math.exp(-dt/.03);
    for(let i=0;i<this.particles.length;i++){
      const p=this.particles[i],region=this.assignments[i];
      if(!p.alive||p.age+dt>=p.life||isSolidAt(field,p.x,p.y)){
        p.alive=false;
        for(let n=0;n<16;n++){
          const r=n<8?region:this.regions.find(s=>s.id==='air')!;
          const x=r.x+Math.random()*r.w,y=r.y+Math.random()*r.h;
          if(!fluidSegment(field,x,y,x,y))continue;
          p.source=r.id;
          p.trail=undefined;
          p.x=p.px=x;p.y=p.py=y;p.age=0;
          p.heat=Math.max(colour(x,y),r.warmth);
          p.size=(r.id==='pcie'?1.85:1.22)+Math.random()*1.12;
          p.life=r.life*(.65+.7*Math.random());
          p.alive=true;
          break;
        }
        if(!p.alive)continue;
      }
      p.age+=dt;
      const trail=p.trail;
      if(!trail)p.trail={x:p.x,y:p.y,age:p.age};
      else {
        trail.x+=(p.x-trail.x)*follow;
        trail.y+=(p.y-trail.y)*follow;
        trail.age=p.age;
      }
      p.px=p.x;p.py=p.y;
      // Second-order midpoint integration. No artificial velocity, jitter or
      // inertia in CFD mode. The grid already supplies turbulence and heat.
      let left=dt;
      while(left>1e-7){
        velocity(p.x,p.y);
        const ux=vx,uy=vy;
        const h=Math.min(left,.65*cell/Math.max(.001,Math.abs(ux),Math.abs(uy)));
        const mx=p.x+ux*h*.5,my=p.y+uy*h*.5;
        if(!fluidSegment(field,p.x,p.y,mx,my)){p.life=0;break}
        velocity(mx,my);
        const x=p.x+vx*h,y=p.y+vy*h;
        if(!fluidSegment(field,p.x,p.y,x,y)){p.life=0;break}
        p.x=x;p.y=y;p.vx=vx;p.vy=vy;
        p.heat+=(colour(x,y)-p.heat)*(1-Math.exp(-h*7));
        left-=h;
      }
      // Also protect the straight line used to draw a curved substep path.
      if(!fluidSegment(field,p.px,p.py,p.x,p.y)){p.px=p.x;p.py=p.y}
      if(p.trail&&!fluidSegment(field,p.trail.x,p.trail.y,p.x,p.y))p.trail=undefined;
    }
  }


  field: FlowField | null = null;
  readonly particles: Particle[] = [];
  private model: SimModelInput | null = null;
  private spawns: SpawnSource[] = [];
  private spawnTotal = 0;
  private exhausts: CaptureZone[] = [];
  private gpuRect: Rect | null = null;
  private gpuHeat = 0;
  private gpuFlowPow = 0;
  private gpuVertical = false;
  private coolerRect: Rect | null = null;
  private coolerHeat = 0;
  private time = 0;
  private baseHeat = 0.1;
  private sourceKey = '';
  private externalField = false;


  get elapsed(): number {
    return this.time;
  }

  constructor(count: number = PARTICLE_COUNT) {
    this.setParticleCount(count);
  }

  setParticleCount(count:number) {
    const old=this.particles.length;
    if(count===old)return;
    if(count<old){
      for(let i=0;i<count;i++)this.particles[i]=this.particles[Math.floor((i+.5)*old/count)];
      this.particles.length=count;
    }
    for (let i = old; i < count; i++) {
      this.particles.push({
        x: 0,
        y: 0,
        px: 0,
        py: 0,
        vx: 0,
        vy: 0,
        heat: 0,
        age: 0,
        life: 0,
        size: 1.6,
        seed: ((i + 1) * 0.6180339887 * 97) % 61,
        alive: false,
      });
    }
    if(this.model&&this.externalField&&this.field?.solid)this.assignTracers(this.field,true);
  }

  /** Feed an externally computed field (2D CFD solver). Pass null to go back to the built-in field. */
  setExternalField(field: FlowField | null): void {
    if (field) {
      const old=this.field;
      this.previous=this.externalField&&old?.solid&&field.solid&&old.rows===field.rows&&old.cols===field.cols&&old.aspect===field.aspect?old:null;
      this.interval=clamp(this.time-this.receivedAt,1/60,.05);
      this.receivedAt=this.time;
      if(this.model&&field.solid&&!this.previous)this.assignTracers(field);
      this.field = field;
      this.externalField = true;
    } else if (this.model) {
      this.externalField=false;
      this.setModel(this.model);
    }
  }

  /** Rebuild the flow field and sources for a new scene (call when config/geometry changes). */
  setModel(input: SimModelInput): void {
    const old=this.model;
    this.model = input;
    // Geometry is memoized independently of fan speed, direction and model.
    if(this.externalField && this.field?.solid && old?.geo===input.geo &&
       old.thermal.bracket.gap===input.thermal.bracket.gap){
      this.assignTracers(this.field,true);
      return;
    }
    this.previous=null;
    const field = buildFlowField(input);
    const aspectChanged = !this.field || Math.abs(this.field.aspect - field.aspect) > 0.002;
    this.field = field;

    this.externalField = false;
    this.baseHeat = clamp((input.config.ambientC - 15) / 20, 0, 1) * 0.26;
    this.buildSources(input);

    const powerNormGpu = clamp((input.thermal.power_gpu_w) / 575, 0, 1.15);
    this.gpuHeat = clamp(0.35 + powerNormGpu * 0.6, 0.3, 0.95);
    this.gpuFlowPow = powerNormGpu * Math.min(1,input.thermal.physics.gpuSpeed/.6) * clamp(input.thermal.bracket.up / 0.6, 0.2, 1.1);
    this.gpuVertical = input.geo.gpu.vertical;
    this.gpuRect = input.geo.gpu.rect;
    this.coolerHeat = clamp(0.2 + (input.thermal.power_cpu_w / 125) * 0.55, 0.2, 0.9);
    this.coolerRect = input.geo.cooler.kind === 'air' ? input.geo.cooler.rect : null;

    // Discard incompatible traces on geometry changes and transitions to heuristic flow.
    const nextKey = `${this.spawns.map((s) => `${s.kind}:${s.sourceId}`).join(',')}|${this.exhausts.map((e) => `${e.x.toFixed(3)}:${e.y.toFixed(3)}`).join(',')}`;
    const sourcesChanged = this.sourceKey !== '' && this.sourceKey !== nextKey;
    this.sourceKey = nextKey;
    if (aspectChanged || sourcesChanged || this.assignments.length) {
      this.assignments=[];
      for (const p of this.particles) p.alive = false;
    }
  }

  private buildSources(input: SimModelInput): void {
    const spawns: SpawnSource[] = [];
    const exhausts: CaptureZone[] = [];
    const visMap = new Map(input.geo.fans.map((f) => [f.id, f]));
    const aspect = input.geo.aspect;

    for (const fc of input.thermal.fans) {
      if (fc.disabled || fc.state === 'none' || fc.effective_cfm <= 0.01) continue;
      const vis = visMap.get(fc.slot.id);
      if (!vis) continue;
      const d = fanFlowDirection(fc.slot.zone, fc.state, fc.slot.axis);
      const cfmNorm = clamp(fc.effective_cfm / 70, 0.08, 1.8);
      const halfSpan = Math.max(0.012, Math.abs(d.y) * vis.rx + Math.abs(d.x) * vis.ry);
      if (fc.state === 'intake') {
        spawns.push({
          kind: 'fan',
          x: vis.cx - d.x * Math.min(vis.rx, 0.03) * 0.8,
          y: vis.cy - d.y * Math.min(vis.ry, 0.03) * 0.8,
          dx: d.x,
          dy: d.y,
          halfSpan: halfSpan * 0.86,
          weight: Math.max(0.05, fc.effective_cfm),
          baseSpeed: 0.2 + 0.42 * Math.min(1.4, cfmNorm),
          sourceId: fc.slot.id,
        });
      } else if (vis.shape === 'circle') {
        // Round fans (side / angled): small circular capture zone around the rotor.
        exhausts.push({
          shape: 'circle',
          x: vis.cx,
          y: vis.cy,
          dx: d.x,
          dy: d.y,
          halfPerp: 0,
          halfAlong: 0,
          r: vis.rx * 0.88,
        });
      } else {
        // Slab fans (top / bottom / front / rear): capture only at the fan face itself,
        // NOT a big circle below it (which used to delete particles far from the fan).
        const alongX = Math.abs(d.x) > 0.5;
        exhausts.push({
          shape: 'rect',
          x: vis.cx,
          y: vis.cy,
          dx: d.x,
          dy: d.y,
          halfPerp: alongX ? vis.ry : vis.rx,
          halfAlong: alongX ? vis.rx : vis.ry,
          r: 0,
        });
      }
    }

    if (spawns.length === 0 && exhausts.length > 0) {
      // Negative pressure: air seeps in through gaps around the panels.
      const gaps: Array<[number, number, number, number]> = [
        [aspect - 0.008, 0.16, -1, 0.06],
        [aspect - 0.008, 0.46, -1, 0],
        [aspect - 0.008, 0.8, -1, -0.06],
        [0.24 * aspect, 0.992, 0.06, -1],
        [0.5 * aspect, 0.992, 0, -1],
        [0.78 * aspect, 0.992, -0.06, -1],
      ];
      for (const [gx, gy, dx, dy] of gaps) {
        const d = inv(dx, dy);
        spawns.push({
          kind: 'gap',
          x: gx,
          y: gy,
          dx: d.x,
          dy: d.y,
          halfSpan: 0.05,
          weight: 1,
          baseSpeed: 0.1,
          sourceId: 'gap',
        });
      }
    }

    if (spawns.length === 0 && exhausts.length === 0) {
      // No active fans: faint ambient wisps drifting on natural convection.
      const wisps: Array<[number, number, number, number]> = [
        [0.16 * aspect, 0.985, 0.04, -1],
        [0.32 * aspect, 0.985, -0.04, -1],
        [0.48 * aspect, 0.985, 0.03, -1],
        [0.64 * aspect, 0.985, -0.03, -1],
        [0.8 * aspect, 0.985, 0.02, -1],
      ];
      for (const [gx, gy, dx, dy] of wisps) {
        const d = inv(dx, dy);
        spawns.push({
          kind: 'wisp',
          x: gx,
          y: gy,
          dx: d.x,
          dy: d.y,
          halfSpan: 0.08,
          weight: 1,
          baseSpeed: 0.035,
          sourceId: 'wisp',
        });
      }
    }

    if (input.geo.psu.heatRegion && input.thermal.psu_case_heat_w > 0) {
      const { exhaust, heatRegion } = input.geo.psu;
      const airWeight = spawns.reduce((sum, s) => sum + s.weight, 0);
      spawns.push({
        kind: 'psu',
        x: exhaust.x,
        y: exhaust.y - 0.025,
        dx: 0,
        dy: -1,
        halfSpan: heatRegion.w * 0.30,
        weight: Math.max(1, airWeight) * (0.025 + Math.min(0.10, input.thermal.psu_case_heat_w / 650)),
        baseSpeed: 0.26,
        sourceId: `psu:${exhaust.x.toFixed(3)}:${exhaust.y.toFixed(3)}`,
      });
    }
    this.spawns = spawns;
    this.spawnTotal = spawns.reduce((sum, s) => sum + s.weight, 0);
    this.exhausts = exhausts;
  }

  private respawn(p: Particle): void {
    const field = this.field;
    if (!field || this.spawns.length === 0 || this.spawnTotal <= 0) {
      p.alive = false;
      return;
    }
    let r = Math.random() * this.spawnTotal;
    let src = this.spawns[this.spawns.length - 1];
    for (const s of this.spawns) {
      r -= s.weight;
      if (r <= 0) {
        src = s;
        break;
      }
    }
    const lateral = (Math.random() * 2 - 1) * src.halfSpan;
    const perpX = -src.dy;
    const perpY = src.dx;
    const b = fieldBounds(field);
    p.x = clamp(src.x + perpX * lateral, b.xMin + 0.004, b.xMax - 0.004);
    p.y = clamp(src.y + perpY * lateral, b.yMin + 0.004, b.yMax - 0.004);
    if (field.solid) {
      // CFD fields carry obstacles (walls, pump block, shroud): snap the spawn into open air.
      const fluid = nearestFluidPoint(field, p.x, p.y);
      if (!fluid) {
        p.alive = false;
        return;
      }
      p.x = fluid.x;
      p.y = fluid.y;
    }
    p.px = p.x;
    p.py = p.y;
    const speed = src.baseSpeed * (0.75 + Math.random() * 0.5);
    p.vx = src.dx * speed + perpX * (Math.random() - 0.5) * 0.12;
    p.vy = src.dy * speed + perpY * (Math.random() - 0.5) * 0.12;
    p.trail=undefined;
    p.source=src.sourceId;
    p.heat = src.kind === 'psu'
      ? 0.44 + Math.min(0.35, (this.model?.thermal.psu_case_heat_w ?? 0) / 170)
      : this.baseHeat * (0.7 + Math.random() * 0.5);
    p.age = 0;
    p.life = 3.4 + Math.random() * 3.6;
    p.size = 1.25 + Math.random() * 1.5;
    p.trail=undefined;
    p.alive = true;
  }

  private isCaptured(x: number, y: number): boolean {
    for (const e of this.exhausts) {
      const rx = x - e.x;
      const ry = y - e.y;
      if (e.shape === 'circle') {
        if (rx * rx + ry * ry <= e.r * e.r) return true;
        continue;
      }
      const a = rx * e.dx + ry * e.dy;
      const lat = -rx * e.dy + ry * e.dx;
      // Must actually reach the fan slab (slightly upstream of it) while inside its width.
      if (Math.abs(lat) <= e.halfPerp * 0.95 && a >= -e.halfAlong * 0.6 && a <= e.halfAlong + 0.035) {
        return true;
      }
    }
    return false;
  }

  private isNearExhaust(x: number, y: number): boolean {
    for (const e of this.exhausts) {
      const rx = x - e.x;
      const ry = y - e.y;
      if (e.shape === 'circle') {
        if (rx * rx + ry * ry <= e.r * e.r * 1.6) return true;
        continue;
      }
      const a = rx * e.dx + ry * e.dy;
      const lat = -rx * e.dy + ry * e.dx;
      if (Math.abs(lat) <= e.halfPerp * 1.15 && a >= -e.halfAlong * 1.3 && a <= e.halfAlong + 0.08) {
        return true;
      }
    }
    return false;
  }

  step(dt: number): void {
    const field = this.field;
    if (!field || !this.model) return;
    const step = Math.min(Math.max(dt, 0), 0.05);
    if (step <= 0) return;
    this.time += step;
    if(this.externalField&&field.solid){
      if(!this.assignments.length)this.assignTracers(field);
      this.trace(field,step);
      return;
    }
    const b = fieldBounds(field);
    const margin = 0.004;
    const gRect = this.gpuRect;
    // CFD mode: tracers may leave the case through vents and drift in the exterior halo, so they are
    // only recycled when they hit a solid, leave the whole domain, or reach the end of their life.
    // The heuristic field keeps exhaust-face capture (no exterior domain).


    for (const p of this.particles) {
      if (!p.alive) {
        this.respawn(p);
        continue;
      }
      p.age += step;
      if (p.age > p.life) {
        this.respawn(p);
        continue;
      }

      const [fx, fy] = sampleFlow(field, p.x, p.y);
      const k = 1 - Math.exp(-step * 4.2);
      p.vx += (fx - p.vx) * k;
      p.vy += (fy - p.vy) * k;

      // Subtle turbulence so streams wobble organically
      const turb = this.externalField ? 0.05 : 0.22;
      p.vx += Math.sin(this.time * 2.3 + p.seed * 1.7 + p.y * 9) * turb * step;
      p.vy += Math.cos(this.time * 1.9 + p.seed * 2.3 + p.x * 7) * turb * step;

      const gridHeat = sampleHeat(field, p.x, p.y);
      if (this.externalField) {
        // CFD mode: the solver already encodes velocity forcing and heat sources;
        // particles simply exchange heat with the CFD temperature field.
        p.heat += gridHeat * 2.6 * step - p.heat * 0.24 * step;
      } else {
        // Heuristic mode: direct heating & forces from hot components (core + warm transition band)
        let insideHeat = 0;
        let nearHeat = 0;
        if (gRect) {
          const gdx = Math.max(gRect.x - p.x, 0, p.x - (gRect.x + gRect.w));
          const gdy = Math.max(gRect.y - p.y, 0, p.y - (gRect.y + gRect.h));
          if (gdx === 0 && gdy === 0) {
            insideHeat += this.gpuHeat;
            if (!this.gpuVertical) p.vy -= 0.5 * this.gpuFlowPow * step;
            else p.vx -= 0.08 * this.gpuFlowPow * step;
          } else {
            const gd = Math.hypot(gdx, gdy);
            if (gd < 0.075) nearHeat += this.gpuHeat * 0.62 * Math.exp(-gd / 0.03);
          }
        }
        const cRect = this.coolerRect;
        if (cRect) {
          const cdx = Math.max(cRect.x - p.x, 0, p.x - (cRect.x + cRect.w));
          const cdy = Math.max(cRect.y - p.y, 0, p.y - (cRect.y + cRect.h));
          if (cdx === 0 && cdy === 0) {
            insideHeat += this.coolerHeat * 0.75;
          } else {
            const cd = Math.hypot(cdx, cdy);
            if (cd < 0.075) nearHeat += this.coolerHeat * 0.55 * Math.exp(-cd / 0.03);
          }
        }
        p.heat += (insideHeat * 2.5 + nearHeat * 2.3 + gridHeat * 1.7) * step - p.heat * 0.27 * step;
      }
      p.heat = clamp(p.heat, 0, 1);

      // Integrate
      p.px = p.x;
      p.py = p.y;
      p.x += p.vx * step;
      p.y += p.vy * step;

      if (this.isCaptured(p.x, p.y)) {
        this.respawn(p);
        continue;
      }

      // Walls (heuristic field only; CFD fields handle solids above)
      if ((p.x < b.xMin + margin || p.x > b.xMax - margin || p.y < b.yMin + margin || p.y > b.yMax - margin)) {
        if (this.isNearExhaust(p.x, p.y)) {
          this.respawn(p);
          continue;
        }
        if (p.x < b.xMin + margin) {
          p.x = b.xMin + margin;
          p.px = p.x;
          p.vx = Math.abs(p.vx) * 0.45;
        } else if (p.x > b.xMax - margin) {
          p.x = b.xMax - margin;
          p.px = p.x;
          p.vx = -Math.abs(p.vx) * 0.45;
        }
        if (p.y < b.yMin + margin) {
          p.y = b.yMin + margin;
          p.py = p.y;
          p.vy = Math.abs(p.vy) * 0.45;
        } else if (p.y > b.yMax - margin) {
          p.y = b.yMax - margin;
          p.py = p.y;
          p.vy = -Math.abs(p.vy) * 0.45;
        }
      }
    }
  }
}
