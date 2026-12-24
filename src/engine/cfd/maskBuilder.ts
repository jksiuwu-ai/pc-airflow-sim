import type { Cooler, Gpu, PcCase, SimConfig, ThermalResult } from '../../types/hardware';
import type { Geometry, Rect } from '../geometry';
import { fanFlowDirection } from '../airflowSim';
import type { CfdMask } from './cfdTypes';

/**
 * Convert the hardware geometry + selected fan states into CFD boundary/source cells:
 *   - solid walls / shroud / pump block (bounce-back)
 *   - open vent cells on case boundaries (reservoir: ambient pressure & temperature)
 *   - fan forcing regions (momentum + fresh-air cooling for intakes)
 *   - porous, heat-releasing GPU / air-cooler / radiator regions
 *
 * Temperature units are "lattice temperature rise" ??calibrated so typical gaming/stress builds
 * land inside the 0..1 visual heat scale (see CFD_HEAT_REF).
 */

/** Lattice temperature-rise units added per watt of heat (per step), at the reference resolution. */
export const CFD_HEAT_PER_WATT = 0.08;
/** Reference rows for CFD_HEAT_PER_WATT; heat input is scaled linearly with rows so that
 *  WebGPU (144 rows) and CPU worker (88 rows) produce comparable temperatures. */
export const CFD_HEAT_REF_ROWS = 144;
/** Background linear drag on all fluid cells (per step). Represents the out-of-plane 3D drag
 *  that a 2D slice omits and keeps flow speeds in a stable, realistic range. */
export const CFD_BG_DRAG = 0.02;
/** Per-step relaxation strength of fan forcing toward the target velocity. */
export const CFD_FAN_K = 0.26;
export const CFD_COOLER_FAN_K = 0.3;
/** Porous drag inside the GPU (anisotropic: flow-through upward is easier than sideways). */
export const CFD_GPU_DRAG_X = 0.11;
export const CFD_GPU_DRAG_Y = 0.02;
export const CFD_GPU_REAR_DRAG = 0.03;

export interface CfdMaskOptions {
  /** Grid resolution (rows). cols = round(rows ? aspect). */
  rows?: number;
}

interface CellRange {
  i0: number;
  i1: number;
  j0: number;
  j1: number;
}

export function buildCfdMask(
  geo: Geometry,
  thermal: ThermalResult,
  pcCase: PcCase,
  cooler: Cooler,
  gpu: Gpu,
  config: SimConfig,
  opts: CfdMaskOptions = {},
): CfdMask {
  const rows = Math.max(24, Math.round(opts.rows ?? 96));
  const aspect = geo.aspect;
  const cols = Math.max(24, Math.round(rows * aspect));
  const n = cols * rows;
  const cellW = aspect / cols;
  const cellH = 1 / rows;
  const Hmm = geo.heightMm;
  const heatPerWatt = CFD_HEAT_PER_WATT * (rows / CFD_HEAT_REF_ROWS);

  const solid = new Uint8Array(n);
  const open = new Uint8Array(n);
  const fanUx = new Float32Array(n);
  const fanUy = new Float32Array(n);
  const fanK = new Float32Array(n);
  const dragX = new Float32Array(n);
  const dragY = new Float32Array(n);
  const heat = new Float32Array(n);
  const cool = new Float32Array(n);
  let heatCells = 0;
  let totalHeatInput = 0;

  const rangeOfRect = (r: Rect): CellRange => ({
    i0: Math.max(0, Math.ceil(r.x / cellW - 0.5)),
    i1: Math.min(cols - 1, Math.floor((r.x + r.w) / cellW - 0.5)),
    j0: Math.max(0, Math.ceil(r.y / cellH - 0.5)),
    j1: Math.min(rows - 1, Math.floor((r.y + r.h) / cellH - 0.5)),
  });

  const eachFluidCellInRange = (r: CellRange, fn: (idx: number, px: number, py: number) => void): void => {
    for (let j = r.j0; j <= r.j1; j++) {
      const py = (j + 0.5) * cellH;
      for (let i = r.i0; i <= r.i1; i++) {
        const idx = j * cols + i;
        if (solid[idx]) continue;
        fn(idx, (i + 0.5) * cellW, py);
      }
    }
  };

  const addFanForce = (idx: number, tx: number, ty: number, k: number): void => {
    const ok = fanK[idx];
    const nk = ok + k;
    fanUx[idx] = (fanUx[idx] * ok + tx * k) / nk;
    fanUy[idx] = (fanUy[idx] * ok + ty * k) / nk;
    fanK[idx] = nk;
  };

  // -------------------------------------------------------------------------
  // 1) Closed case walls (boundary ring)
  // -------------------------------------------------------------------------
  for (let i = 0; i < cols; i++) {
    solid[i] = 1;
    solid[(rows - 1) * cols + i] = 1;
  }
  for (let j = 0; j < rows; j++) {
    solid[j * cols] = 1;
    solid[j * cols + cols - 1] = 1;
  }

  // -------------------------------------------------------------------------
  // 2) Interior solid obstacles: PSU shroud & AIO pump block
  // -------------------------------------------------------------------------
  if (geo.psuShroud) {
    const r = rangeOfRect(geo.psuShroud);
    for (let j = r.j0; j <= r.j1; j++) {
      for (let i = r.i0; i <= r.i1; i++) solid[j * cols + i] = 1;
    }
  }
  if (geo.cooler.kind === 'aio') {
    const r = rangeOfRect(geo.cooler.pump.rect);
    for (let j = Math.max(1, r.j0); j <= Math.min(rows - 2, r.j1); j++) {
      for (let i = Math.max(1, r.i0); i <= Math.min(cols - 2, r.i1); i++) solid[j * cols + i] = 1;
    }
  }

  // -------------------------------------------------------------------------
  // 3) Open vent cells on the boundary for every fan slot (passive vents included;
  //    top vents close in glass-top mode)
  // -------------------------------------------------------------------------
  const openBoundary = (side: 'left' | 'right' | 'top' | 'bottom', center: number, half: number): void => {
    if (side === 'top') {
      let lo = cols - 1;
      let hi = 0;
      for (let i = 0; i < cols; i++) {
        if (Math.abs((i + 0.5) * cellW - center) <= half) {
          open[i] = 1;
          solid[i] = 0;
          lo = Math.min(lo, i);
          hi = Math.max(hi, i);
        }
      }
      if (lo > hi) {
        const i = Math.min(cols - 2, Math.max(1, Math.round(center / cellW - 0.5)));
        open[i] = 1;
        solid[i] = 0;
      }
    } else if (side === 'bottom') {
      let lo = cols - 1;
      let hi = 0;
      for (let i = 0; i < cols; i++) {
        if (Math.abs((i + 0.5) * cellW - center) <= half) {
          const idx = (rows - 1) * cols + i;
          open[idx] = 1;
          solid[idx] = 0;
          lo = Math.min(lo, i);
          hi = Math.max(hi, i);
        }
      }
      if (lo > hi) {
        const i = Math.min(cols - 2, Math.max(1, Math.round(center / cellW - 0.5)));
        const idx = (rows - 1) * cols + i;
        open[idx] = 1;
        solid[idx] = 0;
      }
    } else if (side === 'left') {
      let lo = rows - 1;
      let hi = 0;
      for (let j = 0; j < rows; j++) {
        if (Math.abs((j + 0.5) * cellH - center) <= half) {
          const idx = j * cols;
          open[idx] = 1;
          solid[idx] = 0;
          lo = Math.min(lo, j);
          hi = Math.max(hi, j);
        }
      }
      if (lo > hi) {
        const j = Math.min(rows - 2, Math.max(1, Math.round(center / cellH - 0.5)));
        const idx = j * cols;
        open[idx] = 1;
        solid[idx] = 0;
      }
    } else {
      let lo = rows - 1;
      let hi = 0;
      for (let j = 0; j < rows; j++) {
        if (Math.abs((j + 0.5) * cellH - center) <= half) {
          const idx = j * cols + cols - 1;
          open[idx] = 1;
          solid[idx] = 0;
          lo = Math.min(lo, j);
          hi = Math.max(hi, j);
        }
      }
      if (lo > hi) {
        const j = Math.min(rows - 2, Math.max(1, Math.round(center / cellH - 0.5)));
        const idx = j * cols + cols - 1;
        open[idx] = 1;
        solid[idx] = 0;
      }
    }
  };

  for (const slot of pcCase.fan_slots) {
    if (config.topGlass && slot.zone === 'top') continue; // glass top: top vents are closed
    const halfSpan = (slot.size_mm / 2 / Hmm) * 0.88;
    if (slot.zone === 'top') openBoundary('top', slot.pos.x * aspect, halfSpan);
    else if (slot.zone === 'bottom') openBoundary('bottom', slot.pos.x * aspect, halfSpan);
    else if (slot.zone === 'rear') openBoundary('left', slot.pos.y, halfSpan);
    else openBoundary('right', slot.pos.y, halfSpan); // front, side, angled
  }

  // -------------------------------------------------------------------------
  // 4) Active fans: momentum forcing inside the case + fresh-air cooling for intakes
  // -------------------------------------------------------------------------
  const visualById = new Map(geo.fans.map((f) => [f.id, f]));
  for (const fc of thermal.fans) {
    if (fc.disabled || fc.state === 'none' || fc.effective_cfm <= 0.01) continue;
    const vis = visualById.get(fc.slot.id);
    if (!vis) continue;
    const d = fanFlowDirection(fc.slot.zone, fc.state, fc.slot.axis);
    const targetSpeed = Math.min(0.085, Math.max(0.018, fc.effective_cfm / 1100));
    const tx = d.x * targetSpeed;
    // Solver lattice +y is up-screen, while fanFlowDirection is in sim space (+y down).
    const ty = -d.y * targetSpeed;
    const isIntake = fc.state === 'intake';
    const coolRate = isIntake ? Math.min(0.05, Math.max(0.018, 0.012 + 0.03 * (fc.effective_cfm / 70))) : 0;

    if (vis.shape === 'circle') {
      const r = vis.rx * 1.08;
      const padv = 0.004;
      const rect: Rect = { x: vis.cx - r, y: vis.cy - r, w: r * 2, h: r * 2 };
      const rg = rangeOfRect({ x: rect.x - padv, y: rect.y - padv, w: rect.w + padv * 2, h: rect.h + padv * 2 });
      eachFluidCellInRange(rg, (idx, px, py) => {
        if (Math.hypot(px - vis.cx, py - vis.cy) <= r) {
          addFanForce(idx, tx, ty, CFD_FAN_K);
          if (coolRate > 0) cool[idx] = Math.max(cool[idx], coolRate);
        }
      });
    } else {
      const rg = rangeOfRect({
        x: vis.cx - vis.rx - 0.004,
        y: vis.cy - vis.ry - 0.004,
        w: vis.rx * 2 + 0.008,
        h: vis.ry * 2 + 0.008,
      });
      eachFluidCellInRange(rg, (idx) => {
        addFanForce(idx, tx, ty, CFD_FAN_K);
        if (coolRate > 0) cool[idx] = Math.max(cool[idx], coolRate);
      });
    }
  }

  // -------------------------------------------------------------------------
  // 5) GPU: porous, heat-releasing block (air rises through it = flow-through)
  // -------------------------------------------------------------------------
  const powerGpu = gpu.power_w[config.load] ?? 0;
  const gpuAirHeat = powerGpu * (1 - gpu.thermal_spec.rear_bracket_exhaust_ratio);
  const gRect = geo.gpu.rect;
  {
    const rg = rangeOfRect(gRect);
    const cells: number[] = [];
    for (let j = rg.j0; j <= rg.j1; j++) {
      for (let i = rg.i0; i <= rg.i1; i++) {
        const idx = j * cols + i;
        if (solid[idx] || open[idx]) continue;
        cells.push(idx);
      }
    }
    if (cells.length > 0 && gpuAirHeat > 0.01) {
      const per = (gpuAirHeat * heatPerWatt) / cells.length;
      for (const idx of cells) {
        heat[idx] += per;
        heatCells++;
      }
      totalHeatInput += gpuAirHeat;
    }
    const rearZoneX = gRect.x + gRect.w * 0.18;
    for (const idx of cells) {
      const i = idx % cols;
      const px = (i + 0.5) * cellW;
      dragX[idx] += px < rearZoneX ? CFD_GPU_REAR_DRAG : CFD_GPU_DRAG_X;
      dragY[idx] += CFD_GPU_DRAG_Y;
    }
  }

  // -------------------------------------------------------------------------
  // 6) CPU cooler: air tower (heat + jet) or AIO radiator (heat) / unbound pump ring
  // -------------------------------------------------------------------------
  const powerCpu = thermal.power_cpu_w;
  if (cooler.type === 'air' && geo.cooler.kind === 'air') {
    const r = geo.cooler.rect;
    const rg = rangeOfRect(r);
    const cells: number[] = [];
    for (let j = rg.j0; j <= rg.j1; j++) {
      for (let i = rg.i0; i <= rg.i1; i++) {
        const idx = j * cols + i;
        if (solid[idx]) continue;
        cells.push(idx);
      }
    }
    if (cells.length > 0 && powerCpu > 0.01) {
      const per = (powerCpu * heatPerWatt) / cells.length;
      for (const idx of cells) {
        heat[idx] += per;
        heatCells++;
      }
      totalHeatInput += powerCpu;
    }
    const dir = config.airDirection === 'right_to_left' ? -1 : 1;
    const uCool = Math.min(0.085, Math.max(0.04, 0.032 + 0.03 * (cooler.cooling_spec.max_cfm_total / 180)));
    // Fan jet over the tower (slightly extended along the blowing direction)
    const jetRect: Rect = {
      x: r.x - (dir < 0 ? 0.015 : 0),
      y: r.y + r.h * 0.08,
      w: r.w + 0.015,
      h: r.h * 0.84,
    };
    eachFluidCellInRange(rangeOfRect(jetRect), (idx) => {
      addFanForce(idx, dir * uCool, 0, CFD_COOLER_FAN_K);
    });
  } else if (cooler.type === 'aio') {
    if (thermal.aio_bound && geo.radiator) {
      const rg = rangeOfRect(geo.radiator.rect);
      const cells: number[] = [];
      for (let j = rg.j0; j <= rg.j1; j++) {
        for (let i = rg.i0; i <= rg.i1; i++) {
          const idx = j * cols + i;
          if (solid[idx]) continue;
          cells.push(idx);
        }
      }
      if (cells.length > 0 && powerCpu > 0.01) {
        const per = (powerCpu * heatPerWatt) / cells.length;
        for (const idx of cells) {
          heat[idx] += per;
          heatCells++;
        }
        totalHeatInput += powerCpu;
      }
    } else if (geo.cooler.kind === 'aio') {
      // Unbound AIO: pump block is solid, its heat warms the ring of air around it
      const p = geo.cooler.pump.rect;
      const ring: Rect = { x: p.x - 0.03, y: p.y - 0.03, w: p.w + 0.06, h: p.h + 0.06 };
      const rg = rangeOfRect(ring);
      const cells: number[] = [];
      for (let j = rg.j0; j <= rg.j1; j++) {
        for (let i = rg.i0; i <= rg.i1; i++) {
          const idx = j * cols + i;
          if (solid[idx] || open[idx]) continue;
          cells.push(idx);
        }
      }
      if (cells.length > 0 && powerCpu > 0.01) {
        const per = (powerCpu * heatPerWatt) / cells.length;
        for (const idx of cells) {
          heat[idx] += per;
          heatCells++;
        }
        totalHeatInput += powerCpu;
      }
    }
  }

  // -------------------------------------------------------------------------
  // 7) Background drag on every fluid cell (out-of-plane 3D momentum loss)
  // -------------------------------------------------------------------------
  for (let idx = 0; idx < n; idx++) {
    if (solid[idx]) continue;
    dragX[idx] += CFD_BG_DRAG;
    dragY[idx] += CFD_BG_DRAG;
  }

  return {
    cols,
    rows,
    aspect,
    solid,
    open,
    fanUx,
    fanUy,
    fanK,
    dragX,
    dragY,
    heat,
    cool,
    totalHeatInput,
    heatCells,
  };
}

/** Convert a solver's macro fields into simulation-space snapshot arrays for rendering / particles. */
export function packCfdSnapshot(
  cols: number,
  rows: number,
  aspect: number,
  ux: Float32Array,
  uy: Float32Array,
  theta: Float32Array,
  velToSim: number,
  heatRef: number,
  stats: { steps: number; maxSpeed: number; maxTheta: number; meanTheta: number; backend: 'webgpu' | 'cpu'; msPerStep: number },
  solid: Uint8Array | null = null,
): {
  cols: number;
  rows: number;
  aspect: number;
  vx: Float32Array;
  vy: Float32Array;
  heat: Float32Array;
  solid: Uint8Array | null;
  stats: { steps: number; maxSpeed: number; maxTheta: number; meanTheta: number; backend: 'webgpu' | 'cpu'; msPerStep: number };
} {
  const n = cols * rows;
  const vx = new Float32Array(n);
  const vy = new Float32Array(n);
  const heat = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    vx[i] = ux[i] * velToSim;
    vy[i] = -uy[i] * velToSim; // lattice +y is up, simulation +y is down
    const h = theta[i] / heatRef;
    heat[i] = h <= 0 ? 0 : h >= 1 ? 1 : h;
  }
  return { cols, rows, aspect, vx, vy, heat, solid, stats };
}
