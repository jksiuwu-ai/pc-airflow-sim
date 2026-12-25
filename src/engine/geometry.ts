import type {
  AioCooler,
  Cooler,
  FanSlot,
  FanZone,
  Gpu,
  MountOption,
  PcCase,
  PsuMount,
  RadiatorZone,
} from '../types/hardware';
import { evaluateRadiatorMounts, getMountOption } from './compatibility';

/**
 * Geometry helpers shared by the 2D particle simulation and the canvas renderer.
 *
 * Simulation space ("sim space"):
 *   x ∈ [0, aspect], y ∈ [0, 1], where aspect = case depth / case height.
 *   1 unit = case height in millimetres, so distances are isotropic:
 *   a 120 mm fan is always `120 / height_mm` units in diameter.
 *   Canvas pixels = sim units × caseRectHeightPx.
 */

export interface Point {
  x: number;
  y: number;
}

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface FanVisual {
  id: string;
  zone: FanZone;
  shape: 'slab-x' | 'slab-y' | 'circle';
  cx: number;
  cy: number;
  rx: number;
  ry: number;
  slot: FanSlot;
  /** True when the slot is switched off by the glass-top panel mode. */
  disabled: boolean;
}

export interface GpuVisual {
  rect: Rect;
  vertical: boolean;
  fanCount: number;
}

export type CoolerVisual =
  | { kind: 'air'; rect: Rect; center: Point; widthU: number; heightU: number }
  | { kind: 'aio'; pump: { rect: Rect; center: Point } };

export interface RadiatorVisual {
  zone: RadiatorZone;
  /** Radiator plate footprint (behind the bound fans). */
  rect: Rect;
  center: Point;
  boundSlotIds: string[];
  totalThicknessU: number;
  coreThicknessU: number;
}

export interface Geometry {
  aspect: number;
  depthMm: number;
  heightMm: number;
  widthMm: number;
  fans: FanVisual[];
  mobo: Rect;
  shroudY: number | null;
  psuShroud: Rect | null;
  psu: PsuVisual;
  gpu: GpuVisual;
  cooler: CoolerVisual;
  radiator: RadiatorVisual | null;
  socket: Point;
}

export interface PsuVisual {
  rect: Rect;
  intakeFace: 'bottom' | 'front' | 'side';
  exhaust: Point;
  projected: boolean;
  /** Air immediately beyond an exhaust that opens into the main chamber. */
  heatRegion: Rect | null;
}

export function psuVentsIntoCase(mount: PsuMount): boolean {
  return mount === 'front-top' || mount === 'front-mid';
}

function buildPsuVisual(mount: PsuMount, aspect: number, heightMm: number, lengthMm: number): PsuVisual {
  const length = lengthMm / heightMm;
  if (psuVentsIntoCase(mount)) {
    const w = aspect * 0.19;
    const h = clamp(length * 0.48, 0.17, 0.29);
    const x = aspect - w - 0.024;
    const y = mount === 'front-mid' ? 0.28 : 0.18;
    return {
      rect: { x, y, w, h },
      intakeFace: 'front',
      exhaust: { x: x + w / 2, y },
      projected: false,
      heatRegion: { x, y: y - 0.09, w, h: 0.085 },
    };
  }

  const projected = mount === 'rear-chamber-high' || mount === 'rear-chamber-mid' || mount === 'rear-chamber-low';
  const w = clamp(length * 0.70, aspect * (projected ? 0.26 : 0.21), aspect * 0.32);
  const x = aspect * (projected ? 0.095 : 0.035);
  const h = projected ? 0.105 : 0.092;
  const y = mount === 'rear-chamber-high' ? 0.11 : mount === 'rear-chamber-mid' ? 0.405 : (projected ? 0.90 : 0.962) - h;
  return {
    rect: { x, y, w, h },
    intakeFace: projected || mount === 'rear-bottom-side' ? 'side' : 'bottom',
    exhaust: { x, y: y + h * 0.44 },
    projected,
    heatRegion: null,
  };
}

const clamp = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v));

function expandRect(rect: Rect, pad: number, aspect: number): Rect {
  const x = clamp(rect.x - pad, 0.003, aspect - 0.003);
  const y = clamp(rect.y - pad, 0.003, 0.997);
  const right = clamp(rect.x + rect.w + pad, 0.003, aspect - 0.003);
  const bottom = clamp(rect.y + rect.h + pad, 0.003, 0.997);
  return { x, y, w: Math.max(0.004, right - x), h: Math.max(0.004, bottom - y) };
}

export function buildGeometry(
  pcCase: PcCase,
  cooler: Cooler,
  gpu: Gpu,
  aioZone: RadiatorZone | null,
  topGlass: boolean,
  psuLengthMm = 160,
): Geometry {
  const heightMm = pcCase.dimensions_mm.height;
  const depthMm = pcCase.dimensions_mm.depth;
  const aspect = depthMm / heightMm;
  const slots = pcCase.fan_slots;
  const frameHalf = 14 / heightMm; // half of a ~28 mm fan frame thickness (units)

  // ---- Fan visuals ---------------------------------------------------------
  const fans: FanVisual[] = slots.map((slot) => {
    const cx = slot.pos.x * aspect;
    const cy = slot.pos.y;
    const half = slot.size_mm / 2 / heightMm;
    const others = slots.filter((o) => o.id !== slot.id && o.zone === slot.zone);
    const disabled = topGlass && slot.zone === 'top';

    if (slot.axis === 'vertical') {
      // Top / bottom fans: horizontal slabs (blowing up or down).
      let rx = half;
      for (const o of others) {
        if (Math.abs(o.pos.y - slot.pos.y) < 0.06) {
          rx = Math.min(rx, Math.abs(o.pos.x - slot.pos.x) * aspect * 0.47);
        }
      }
      rx = clamp(rx, 0.02, Math.max(0.02, Math.min(cx - 0.005, aspect - 0.005 - cx)));
      const ry = Math.min(frameHalf, Math.max(0.012, Math.min(cy - 0.004, 0.996 - cy)));
      return { id: slot.id, zone: slot.zone, shape: 'slab-y', cx, cy, rx, ry, slot, disabled };
    }

    if (slot.axis === 'horizontal') {
      // Front / rear fans: vertical slabs (blowing left or right).
      let ry = half;
      for (const o of others) {
        if (Math.abs(o.pos.x - slot.pos.x) * aspect < 0.06) {
          ry = Math.min(ry, Math.abs(o.pos.y - slot.pos.y) * 0.47);
        }
      }
      ry = clamp(ry, 0.02, Math.max(0.02, Math.min(cy - 0.005, 0.995 - cy)));
      const rx = Math.min(frameHalf, Math.max(0.012, Math.min(cx - 0.004, aspect - 0.004 - cx)));
      return { id: slot.id, zone: slot.zone, shape: 'slab-x', cx, cy, rx, ry, slot, disabled };
    }

    // z_plane / angled fans: round fans seen face-on.
    let r = half;
    for (const o of others) {
      const dx = (o.pos.x - slot.pos.x) * aspect;
      const dy = o.pos.y - slot.pos.y;
      const dist = Math.hypot(dx, dy);
      if (dist > 0.001) r = Math.min(r, dist * 0.46);
    }
    r = Math.min(r, cx - 0.006, aspect - 0.006 - cx, cy - 0.006, 0.994 - cy);
    r = Math.max(0.018, r);
    return { id: slot.id, zone: slot.zone, shape: 'circle', cx, cy, rx: r, ry: r, slot, disabled };
  });

  // ---- Motherboard ---------------------------------------------------------
  const moboX = 0.058 * aspect;
  const moboY = 0.052;
  const moboW = Math.min(0.6 * aspect, 250 / heightMm);
  let moboH = Math.min(0.84, 310 / heightMm);
  const shroudY = pcCase.layout.psu_shroud_y;
  if (shroudY != null) moboH = Math.min(moboH, Math.max(0.3, shroudY - 0.035 - moboY));
  const mobo: Rect = { x: moboX, y: moboY, w: moboW, h: Math.max(0.3, moboH) };
  const psuShroud: Rect | null =
    shroudY != null
      ? { x: 0.006 * aspect, y: shroudY, w: aspect - 0.012 * aspect, h: 0.996 - shroudY }
      : null;
  const psu = buildPsuVisual(pcCase.layout.psu_mount, aspect, heightMm, psuLengthMm);

  // ---- CPU socket + cooler -------------------------------------------------
  const socket: Point = { x: pcCase.layout.cpu_socket_xy.x * aspect, y: pcCase.layout.cpu_socket_xy.y };
  let coolerVisual: CoolerVisual;
  if (cooler.type === 'air') {
    const widthU = cooler.dimensions_mm.width_x / heightMm;
    const heightU = cooler.dimensions_mm.height_z / heightMm;
    let x = socket.x - widthU / 2;
    let y = socket.y - heightU * 0.56;
    x = clamp(x, 0.012, Math.max(0.012, aspect - 0.012 - widthU));
    y = clamp(y, 0.012, Math.max(0.012, 0.992 - heightU));
    const rect: Rect = { x, y, w: widthU, h: heightU };
    coolerVisual = {
      kind: 'air',
      rect,
      center: { x: x + widthU / 2, y: y + heightU / 2 },
      widthU,
      heightU,
    };
  } else {
    const w = cooler.radiator_spec.pump_block_mm.w / heightMm;
    const h = cooler.radiator_spec.pump_block_mm.h / heightMm;
    const x = clamp(socket.x - w / 2, 0.01, aspect - 0.01 - w);
    const y = clamp(socket.y - h / 2, 0.01, 0.99 - h);
    const rect: Rect = { x, y, w, h };
    coolerVisual = { kind: 'aio', pump: { rect, center: { x: x + w / 2, y: y + h / 2 } } };
  }

  // ---- GPU -----------------------------------------------------------------
  const coolerRight =
    coolerVisual.kind === 'air' ? coolerVisual.rect.x + coolerVisual.rect.w : coolerVisual.pump.rect.x + coolerVisual.pump.rect.w;
  const gpuLengthU = gpu.dimensions_mm.length / heightMm;
  // PCIe slot pitch is 20.32 mm — the rendered card thickness scales with `slots` (and never undercuts thickness_mm).
  const gpuThickU = Math.max(gpu.dimensions_mm.slots * 20.32, gpu.dimensions_mm.thickness_mm) / heightMm;
  const fanCount = gpu.dimensions_mm.length >= 310 ? 3 : 2;
  let gpuVisual: GpuVisual;

  if (pcCase.layout.vertical_gpu_only) {
    const h = Math.min(gpuLengthU, 0.78);
    const w = Math.min(gpuThickU, 0.2);
    const sideCircles = fans.filter((f) => f.zone === 'side' && f.shape === 'circle');
    const sideLeft =
      sideCircles.length > 0 ? Math.min(...sideCircles.map((f) => f.cx - f.rx)) : aspect - 0.03;
    let x = coolerRight + 0.006;
    if (x + w > sideLeft - 0.004) x = sideLeft - 0.004 - w;
    x = clamp(x, 0.03, aspect - 0.03 - w);
    const y = clamp(0.93 - h, 0.03, 0.97 - h);
    gpuVisual = { rect: { x, y, w, h }, vertical: true, fanCount };
  } else {
    const x = clamp(pcCase.layout.gpu_slot_xy.x * aspect, 0.02, aspect - 0.06);
    const w = Math.max(0.12, Math.min(gpuLengthU, aspect - x - 0.02));
    const h = Math.max(0.05, Math.min(gpuThickU, 0.35));
    const y = clamp(pcCase.layout.gpu_slot_xy.y, 0.05, 0.994 - h);
    gpuVisual = { rect: { x, y, w, h }, vertical: false, fanCount };
  }

  // ---- AIO radiator plate ---------------------------------------------------
  let radiator: RadiatorVisual | null = null;
  if (cooler.type === 'aio') {
    const options = evaluateRadiatorMounts(pcCase, cooler as AioCooler, topGlass);
    const option = getMountOption(options, aioZone);
    if (option && option.available) {
      const boundIds = option.bound_slot_ids;
      const boundFans = fans.filter((f) => boundIds.includes(f.id) && !f.disabled);
      if (boundFans.length > 0) {
        const minX = Math.min(...boundFans.map((f) => f.cx - f.rx));
        const maxX = Math.max(...boundFans.map((f) => f.cx + f.rx));
        const minY = Math.min(...boundFans.map((f) => f.cy - f.ry));
        const maxY = Math.max(...boundFans.map((f) => f.cy + f.ry));
        const rect = expandRect({ x: minX, y: minY, w: maxX - minX, h: maxY - minY }, 0.012, aspect);
        radiator = {
          zone: option.zone,
          rect,
          center: { x: rect.x + rect.w / 2, y: rect.y + rect.h / 2 },
          boundSlotIds: boundIds,
          totalThicknessU: cooler.radiator_spec.total_thickness_mm / heightMm,
          coreThicknessU: cooler.radiator_spec.radiator_thickness_mm / heightMm,
        };
      }
    }
  }

  return {
    aspect,
    depthMm,
    heightMm,
    widthMm: pcCase.dimensions_mm.width,
    fans,
    mobo,
    shroudY,
    psuShroud,
    psu,
    gpu: gpuVisual,
    cooler: coolerVisual,
    radiator,
    socket,
  };
}

// ---------------------------------------------------------------------------
// Radiator drag targets (available mount zones drawn/highlighted while dragging)
// ---------------------------------------------------------------------------

export interface RadiatorTarget {
  zone: RadiatorZone;
  rect: Rect;
  center: Point;
  boundSlotIds: string[];
}

/**
 * One drop target per available radiator mount: the union of that mount's bound fan visuals,
 * expanded slightly like the radiator plate. Unavailable mounts (wrong size, glass top, too few
 * slots…) are skipped, so dragging can only land on legal positions.
 */
export function buildRadiatorTargets(geo: Geometry, mountOptions: MountOption[]): RadiatorTarget[] {
  const targets: RadiatorTarget[] = [];
  for (const opt of mountOptions) {
    if (!opt.available) continue;
    const bound = geo.fans.filter((f) => opt.bound_slot_ids.includes(f.id) && !f.disabled);
    if (bound.length === 0) continue;
    const minX = Math.min(...bound.map((f) => f.cx - f.rx));
    const maxX = Math.max(...bound.map((f) => f.cx + f.rx));
    const minY = Math.min(...bound.map((f) => f.cy - f.ry));
    const maxY = Math.max(...bound.map((f) => f.cy + f.ry));
    const rect = expandRect({ x: minX, y: minY, w: maxX - minX, h: maxY - minY }, 0.012, geo.aspect);
    targets.push({
      zone: opt.zone,
      rect,
      center: { x: rect.x + rect.w / 2, y: rect.y + rect.h / 2 },
      boundSlotIds: opt.bound_slot_ids,
    });
  }
  return targets;
}

/** Shortest distance (sim units) from a point to a rect; 0 when the point is inside. */
export function distanceToRect(rect: Rect, x: number, y: number): number {
  const dx = Math.max(rect.x - x, 0, x - (rect.x + rect.w));
  const dy = Math.max(rect.y - y, 0, y - (rect.y + rect.h));
  return Math.hypot(dx, dy);
}

/** Nearest radiator mount target within `maxDistance` sim units of the pointer (null if none). */
export function nearestRadiatorTarget(
  targets: RadiatorTarget[],
  x: number,
  y: number,
  maxDistance: number,
): RadiatorTarget | null {
  let best: RadiatorTarget | null = null;
  let bestD = maxDistance;
  for (const t of targets) {
    const d = distanceToRect(t.rect, x, y);
    if (d <= bestD) {
      bestD = d;
      best = t;
    }
  }
  return best;
}

// ---------------------------------------------------------------------------
// Hit testing (sim-space coordinates)
// ---------------------------------------------------------------------------

export type HitTarget = { type: 'fan'; id: string } | { type: 'cooler' } | null;

export function hitTest(geo: Geometry, sx: number, sy: number, tolerance: number): HitTarget {
  // 1. Round fans are drawn on top → highest priority.
  for (const f of geo.fans) {
    if (f.disabled || f.shape !== 'circle') continue;
    const dx = sx - f.cx;
    const dy = sy - f.cy;
    const r = f.rx + tolerance;
    if (dx * dx + dy * dy <= r * r) return { type: 'fan', id: f.id };
  }
  // 2. Slab fans.
  for (const f of geo.fans) {
    if (f.disabled || f.shape === 'circle') continue;
    if (
      Math.abs(sx - f.cx) <= f.rx + tolerance &&
      Math.abs(sy - f.cy) <= f.ry + tolerance
    ) {
      return { type: 'fan', id: f.id };
    }
  }
  // 3. Air cooler tower (toggles airflow direction).
  if (geo.cooler.kind === 'air') {
    const r = geo.cooler.rect;
    if (sx >= r.x - tolerance && sx <= r.x + r.w + tolerance && sy >= r.y - tolerance && sy <= r.y + r.h + tolerance) {
      return { type: 'cooler' };
    }
  }
  return null;
}
