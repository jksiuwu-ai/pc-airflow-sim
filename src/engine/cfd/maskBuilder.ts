import type { Cooler, Gpu, PcCase, SimConfig, ThermalResult } from '../../types/hardware';
import type { Geometry, Rect } from '../geometry';
import { fanFlowDirection } from '../airflowSim';
import type { CfdBounds, CfdMask } from './cfdTypes';

/**
 * Convert the hardware geometry + selected fan states into CFD boundary/source cells:
 *   - the computational domain is the case rectangle PLUS an exterior halo (CFD_EXT_MARGIN on every
 *     side) so exhaust plumes leave the case, drift outside and can be pulled back into nearby intake
 *     vents (qualitative visual feedback for exhaust recirculation);
 *   - solid walls (1-cell case ring, PSU shroud, pump block) with vent openings at every fan slot;
 *   - outer grid ring = open ambient reservoir (still air at ambient temperature);
 *   - fan forcing regions (momentum) inside the fan slots + vent channels + a short exterior jet;
 *   - heat-releasing GPU / air-cooler / radiator / PSU regions.
 *
 * Temperature units are "lattice temperature rise" — calibrated so typical gaming/stress builds
 * land inside the 0..1 visual heat scale (see CFD_HEAT_REF).
 */

/** Exterior halo margin on every side of the case (sim units = fraction of case height). */
export const CFD_EXT_MARGIN = 0.12;
/** Lattice temperature-rise units added per watt of heat (per step), at the reference resolution. */
export const CFD_HEAT_PER_WATT = 0.08;
/** Reference INTERIOR rows (rows covering the case height, = 1) for CFD_HEAT_PER_WATT. Per-cell heat
 *  scales with (interiorRows / CFD_HEAT_REF_ROWS)² so that a cell receives the same lattice heat at any
 *  resolution — WebGPU (180 total rows → ~145 interior rows) and the CPU worker (92 total rows → ~74
 *  interior rows) then read the same temperature scale. */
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
/** Exterior cells just outside a vent that receive a weaker fan jet / suction (for visible plumes). */
export const CFD_VENT_JET_DEPTH = 3;
export const CFD_VENT_JET_K_SCALE = 0.55;

export interface CfdMaskOptions {
  /** Total grid resolution across the full domain height (case + exterior halo). cols follows the domain aspect. */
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
  const margin = CFD_EXT_MARGIN;
  const bounds: CfdBounds = { xMin: -margin, xMax: aspect + margin, yMin: -margin, yMax: 1 + margin };
  const domainW = bounds.xMax - bounds.xMin;
  const domainH = bounds.yMax - bounds.yMin;
  // Square cells: rows cover the domain height, cols (≈ rows for a square case) cover the width.
  const cellH = domainH / rows;
  const cols = Math.max(24, Math.round(domainW / cellH));
  const cellW = domainW / cols;
  const n = cols * rows;
  const Hmm = geo.heightMm;
  // Keep lattice heat per cell independent of resolution (interior rows per case height, squared).
  const heatPerWatt = CFD_HEAT_PER_WATT * Math.pow(rows / domainH / CFD_HEAT_REF_ROWS, 2);

  const solid = new Uint8Array(n);
  const open = new Uint8Array(n);
  const vent = new Uint8Array(n);
  const fanUx = new Float32Array(n);
  const fanUy = new Float32Array(n);
  const fanK = new Float32Array(n);
  const dragX = new Float32Array(n);
  const dragY = new Float32Array(n);
  const heat = new Float32Array(n);
  const cool = new Float32Array(n);
  let totalHeatInput = 0;

  // Grid ↔ sim-space mapping (cell centres at index + 0.5).
  const xToGrid = (x: number): number => (x - bounds.xMin) / cellW;
  const yToGrid = (y: number): number => (y - bounds.yMin) / cellH;
  const cellX = (i: number): number => bounds.xMin + (i + 0.5) * cellW;
  const cellY = (j: number): number => bounds.yMin + (j + 0.5) * cellH;
  const clampI = (i: number): number => Math.min(cols - 1, Math.max(0, i));
  const clampJ = (j: number): number => Math.min(rows - 1, Math.max(0, j));

  const rangeOfRect = (r: Rect): CellRange => ({
    i0: clampI(Math.ceil(xToGrid(r.x) - 0.5)),
    i1: clampI(Math.floor(xToGrid(r.x + r.w) - 0.5)),
    j0: clampJ(Math.ceil(yToGrid(r.y) - 0.5)),
    j1: clampJ(Math.floor(yToGrid(r.y + r.h) - 0.5)),
  });

  const eachFluidCellInRange = (r: CellRange, fn: (idx: number, px: number, py: number) => void): void => {
    for (let j = r.j0; j <= r.j1; j++) {
      const py = cellY(j);
      for (let i = r.i0; i <= r.i1; i++) {
        const idx = j * cols + i;
        if (solid[idx]) continue;
        fn(idx, cellX(i), py);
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
  // 1) Case geometry in grid coordinates: 1-cell wall ring + interior + exterior halo
  // -------------------------------------------------------------------------
  const wallL = Math.max(2, Math.ceil(xToGrid(0)) - 1);
  const wallR = Math.min(cols - 3, Math.floor(xToGrid(aspect)));
  const wallT = Math.max(2, Math.ceil(yToGrid(0)) - 1);
  const wallB = Math.min(rows - 3, Math.floor(yToGrid(1)));
  const iL = wallL + 1;
  const iR = wallR - 1;
  const jT = wallT + 1;
  const jB = wallB - 1;
  const inInterior = (i: number, j: number): boolean => i >= iL && i <= iR && j >= jT && j <= jB;

  // Outer grid ring: open ambient reservoir (still air, ambient temperature).
  for (let i = 0; i < cols; i++) {
    open[i] = 1;
    open[(rows - 1) * cols + i] = 1;
  }
  for (let j = 0; j < rows; j++) {
    open[j * cols] = 1;
    open[j * cols + cols - 1] = 1;
  }

  // Only place a real no-slip wall when the selected gap fits in the
  // exterior grid. Leave a fluid channel for the PCIe and rear PSU outlets.
  const gapCells=Math.max(2,Math.round(thermal.bracket.gap/Hmm/cellW));
  const barrier=wallL-gapCells;
  if(barrier>=1){
    for(let j=1;j<rows-1;j++)solid[j*cols+barrier]=1;
  }

  // Closed 1-cell case wall ring (vents are opened in step 2).
  for (let i = wallL; i <= wallR; i++) {
    solid[wallT * cols + i] = 1;
    solid[wallB * cols + i] = 1;
  }
  for (let j = wallT; j <= wallB; j++) {
    solid[j * cols + wallL] = 1;
    solid[j * cols + wallR] = 1;
  }

  // Interior solid obstacles: PSU shroud & AIO pump block (clamped to the case interior).
  if (geo.psuShroud) {
    const r = rangeOfRect(geo.psuShroud);
    for (let j = Math.max(jT, r.j0); j <= Math.min(jB, r.j1); j++) {
      for (let i = Math.max(iL, r.i0); i <= Math.min(iR, r.i1); i++) solid[j * cols + i] = 1;
    }
  }
  if (geo.cooler.kind === 'aio') {
    const r = rangeOfRect(geo.cooler.pump.rect);
    for (let j = Math.max(jT, r.j0); j <= Math.min(jB, r.j1); j++) {
      for (let i = Math.max(iL, r.i0); i <= Math.min(iR, r.i1); i++) solid[j * cols + i] = 1;
    }
  }

  // -------------------------------------------------------------------------
  // 2) Vent openings in the case wall for every fan slot (passive vents included; top vents close
  //    in glass-top mode). Vent cells stay fluid channels linking the interior to the exterior.
  // -------------------------------------------------------------------------
  const openVent = (side: 'left' | 'right' | 'top' | 'bottom', center: number, half: number): void => {
    const horizontal = side === 'top' || side === 'bottom';
    const wall = side === 'top' ? wallT : side === 'bottom' ? wallB : side === 'left' ? wallL : wallR;
    const cell = horizontal ? cellW : cellH;
    const lo = horizontal ? bounds.xMin : bounds.yMin;
    const loLimit = (horizontal ? wallL : wallT) + 1;
    const hiLimit = (horizontal ? wallR : wallB) - 1;
    let first = -1;
    for (let k = loLimit; k <= hiLimit; k++) {
      if (Math.abs(lo + (k + 0.5) * cell - center) <= half) {
        const idx = horizontal ? wall * cols + k : k * cols + wall;
        solid[idx] = 0;
        vent[idx] = 1;
        if (first < 0) first = k;
      }
    }
    if (first < 0) {
      // Guarantee at least one vent cell even at coarse resolutions.
      const k = Math.min(hiLimit, Math.max(loLimit, Math.round((center - lo) / cell - 0.5)));
      const idx = horizontal ? wall * cols + k : k * cols + wall;
      solid[idx] = 0;
      vent[idx] = 1;
    }
  };

  for (const slot of pcCase.fan_slots) {
    if (config.topGlass && slot.zone === 'top') continue; // glass top: top vents are closed
    const halfSpan = (slot.size_mm / 2 / Hmm) * 0.88;
    if (slot.zone === 'top') openVent('top', slot.pos.x * aspect, halfSpan);
    else if (slot.zone === 'bottom') openVent('bottom', slot.pos.x * aspect, halfSpan);
    else if (slot.zone === 'rear') openVent('left', slot.pos.y, halfSpan);
    else openVent('right', slot.pos.y, halfSpan); // front, side, angled
  }

  // -------------------------------------------------------------------------
  // 3) Active fans: momentum forcing inside the case, through the vent channel and a short distance
  //    outside the vent so exhaust plumes leave the case and intake fans draw exterior air.
  //    (No local intake cooling: fresh air comes from the exterior ambient reservoir, and warm
  //    exhaust air pulled back in stays warm — giving a qualitative recirculation visual.)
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

    if (vis.shape === 'circle') {
      const r = vis.rx * 1.08;
      const padv = 0.004;
      const rect: Rect = { x: vis.cx - r, y: vis.cy - r, w: r * 2, h: r * 2 };
      const rg = rangeOfRect({ x: rect.x - padv, y: rect.y - padv, w: rect.w + padv * 2, h: rect.h + padv * 2 });
      eachFluidCellInRange(rg, (idx, px, py) => {
        if (Math.hypot(px - vis.cx, py - vis.cy) <= r) addFanForce(idx, tx, ty, CFD_FAN_K);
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
      });
    }

    // Vent channel (depth 0) + exterior jet/suction (depths 1..CFD_VENT_JET_DEPTH).
    const side: 'left' | 'right' | 'top' | 'bottom' =
      fc.slot.zone === 'top' ? 'top' : fc.slot.zone === 'bottom' ? 'bottom' : fc.slot.zone === 'rear' ? 'left' : 'right';
    const halfSpan = (fc.slot.size_mm / 2 / Hmm) * 0.95;
    const center = side === 'top' || side === 'bottom' ? fc.slot.pos.x * aspect : fc.slot.pos.y;
    const horizontal = side === 'top' || side === 'bottom';
    const wall = side === 'top' ? wallT : side === 'bottom' ? wallB : side === 'left' ? wallL : wallR;
    const outward = side === 'top' || side === 'left' ? -1 : 1;
    const cell = horizontal ? cellW : cellH;
    const lo = horizontal ? bounds.xMin : bounds.yMin;
    const loLimit = (horizontal ? wallL : wallT) + 1;
    const hiLimit = (horizontal ? wallR : wallB) - 1;
    const limit = (horizontal ? rows : cols) - 1;
    for (let k = loLimit; k <= hiLimit; k++) {
      if (Math.abs(lo + (k + 0.5) * cell - center) > halfSpan) continue;
      for (let depth = 0; depth <= CFD_VENT_JET_DEPTH; depth++) {
        const wIdx = wall + outward * depth;
        if (wIdx <= 0 || wIdx >= limit) break;
        const idx = horizontal ? wIdx * cols + k : k * cols + wIdx;
        if (solid[idx]) break;
        addFanForce(idx, tx, ty, depth === 0 ? CFD_FAN_K : CFD_FAN_K * CFD_VENT_JET_K_SCALE);
      }
    }
  }

  // -------------------------------------------------------------------------
  // 4) GPU: porous, heat-releasing block (air rises through it = flow-through)
  // -------------------------------------------------------------------------
  const outlet=thermal.bracket;
  const gpuAirHeat=outlet.internalW;
  // The bracket is an outlet, not a second in-case heat source. Deposit only
  // the exported watts in the exterior halo, keeping the rest on the GPU.
  if(outlet.cfm>0.01){
    const half=Math.max(cellH*0.51,Math.min(0.06,gpu.dimensions_mm.thickness_mm*0.35/Hmm));
    openVent('left',outlet.y,half);
    const jet=Math.min(0.085,Math.min(1,outlet.cfm/3)*.018+0.002*outlet.cfm);
    const outside:number[]=[];
    for(let j=jT;j<=jB;j++){
      if(Math.abs(cellY(j)-outlet.y)>half)continue;
      for(let i=Math.max(1,barrier+1,wallL-2);i<=iL+1;i++){
        const idx=j*cols+i;
        if(open[idx]||solid[idx])continue;
        const turn=i<wallL?outlet.restriction*0.7+0.1:0;
        addFanForce(idx,-jet*(1-turn),jet*turn,CFD_FAN_K);
        if(i===wallL-1)outside.push(idx);
      }
    }
    if(outside.length){
      for(const idx of outside)heat[idx]+=outlet.rearW*heatPerWatt/outside.length;
      totalHeatInput+=outlet.rearW;
    }
  }
  const gRect = geo.gpu.rect;
  {
    const rg = rangeOfRect(gRect);
    const cells: number[] = [];
    for (let j = rg.j0; j <= rg.j1; j++) {
      for (let i = rg.i0; i <= rg.i1; i++) {
        if (!inInterior(i, j)) continue;
        const idx = j * cols + i;
        if (solid[idx] || open[idx]) continue;
        cells.push(idx);
      }
    }
    if (cells.length > 0 && gpuAirHeat > 0.01) {
      const per = (gpuAirHeat * heatPerWatt) / cells.length;
      for (const idx of cells) {
        heat[idx] += per;
      }
      totalHeatInput += gpuAirHeat;
    }
    const rearZoneX = gRect.x + gRect.w * 0.18;
    for (const idx of cells) {
      const i = idx % cols;
      const px = cellX(i);
      dragX[idx] += px < rearZoneX ? CFD_GPU_REAR_DRAG : CFD_GPU_DRAG_X;
      dragY[idx] += CFD_GPU_DRAG_Y;
      const drive=thermal.physics.gpuSpeed;
      if(drive>0){
        const through=0.05*drive*outlet.up;
        addFanForce(idx,geo.gpu.vertical?-through:0,geo.gpu.vertical?0:through,CFD_FAN_K*.6);
      }
    }
  }

  // -------------------------------------------------------------------------
  // 5) CPU cooler: air tower (heat + jet) or AIO radiator (heat) / unbound pump ring
  // -------------------------------------------------------------------------
  const powerCpu = thermal.power_cpu_w;
  if (cooler.type === 'air' && geo.cooler.kind === 'air') {
    const r = geo.cooler.rect;
    const rg = rangeOfRect(r);
    const cells: number[] = [];
    for (let j = rg.j0; j <= rg.j1; j++) {
      for (let i = rg.i0; i <= rg.i1; i++) {
        if (!inInterior(i, j)) continue;
        const idx = j * cols + i;
        if (solid[idx]) continue;
        cells.push(idx);
      }
    }
    if (cells.length > 0 && powerCpu > 0.01) {
      const per = (powerCpu * heatPerWatt) / cells.length;
      for (const idx of cells) {
        heat[idx] += per;
      }
      totalHeatInput += powerCpu;
    }
    const dir = config.airDirection === 'right_to_left' ? -1 : 1;
    const uCool = Math.min(.085,thermal.physics.tower*(.04+.03*cooler.cooling_spec.max_cfm_total/180));
    // Fan jet over the tower (slightly extended along the blowing direction)
    const jetRect: Rect = {
      x: r.x - (dir < 0 ? 0.015 : 0),
      y: r.y + r.h * 0.08,
      w: r.w + 0.015,
      h: r.h * 0.84,
    };
    eachFluidCellInRange(rangeOfRect(jetRect), (idx) => {
      if(uCool>0)addFanForce(idx, dir * uCool, 0, CFD_COOLER_FAN_K);
    });
  } else if (cooler.type === 'aio') {
    if (thermal.aio_bound && geo.radiator) {
      // Intake radiator: place the heat just downstream (inside the case) of the radiator
      // face, on non-vent interior cells, so the heated plume advects into the chamber
      // instead of being pinned/reset at the vent boundary. Exhaust keeps radiator cells.
      const radRect = geo.radiator.rect;
      const intakeZone = config.aioFanMode === 'intake' ? thermal.aio_zone : null;
      let heatRect = radRect;
      if (intakeZone) {
        const d = fanFlowDirection(intakeZone, 'intake');
        heatRect = { ...radRect, x: radRect.x + d.x * 0.05, y: radRect.y + d.y * 0.05 };
      }
      const collectCells = (rect: Rect, skipVent: boolean): number[] => {
        const rg = rangeOfRect(rect);
        const cells: number[] = [];
        for (let j = rg.j0; j <= rg.j1; j++) {
          for (let i = rg.i0; i <= rg.i1; i++) {
            if (!inInterior(i, j)) continue;
            const idx = j * cols + i;
            if (solid[idx] || open[idx] || (skipVent && vent[idx])) continue;
            cells.push(idx);
          }
        }
        return cells;
      };
      let cells = collectCells(heatRect, intakeZone !== null);
      if (cells.length === 0) cells = collectCells(radRect, false);
      if (cells.length > 0 && powerCpu > 0.01) {
        const per = (powerCpu * heatPerWatt) / cells.length;
        for (const idx of cells) {
          heat[idx] += per;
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
          if (!inInterior(i, j)) continue;
          const idx = j * cols + i;
          if (solid[idx] || open[idx]) continue;
          cells.push(idx);
        }
      }
      if (cells.length > 0 && powerCpu > 0.01) {
        const per = (powerCpu * heatPerWatt) / cells.length;
        for (const idx of cells) {
          heat[idx] += per;
        }
        totalHeatInput += powerCpu;
      }
    }
  }

  // -------------------------------------------------------------------------
  // Distribute the platform allowance across nearby fluid cells. Isolated
  // GPU tracer runs explicitly set these three source powers to zero.
  const {vrm,ram,ssd}=thermal.physics;
  const cpuX=pcCase.layout.cpu_socket_xy.x*aspect, cpuY=pcCase.layout.cpu_socket_xy.y;
  for(const [x,y,w] of [[cpuX-.14,cpuY-.12,vrm],[cpuX+.19,cpuY,ram],[cpuX,gRect.y-.04,ssd]]){
    if(!w)continue;
    const cells:number[]=[];
    eachFluidCellInRange(rangeOfRect({x:x-.065,y:y-.05,w:.13,h:.1}),idx=>{
      if(inInterior(idx%cols,Math.floor(idx/cols)))cells.push(idx);
    });
    if(!cells.length)continue;
    for(const idx of cells)heat[idx]+=w*heatPerWatt/cells.length;
    totalHeatInput+=w;
  }
  // Rear PSUs are projected from a separate chamber. Start their jet
  // outside the wall, never punch a second opening through the motherboard.
  if(!geo.psu.heatRegion && thermal.psu_heat_w>0){
    const cells:number[]=[];
    for(let j=jT;j<=jB;j++){
      if(Math.abs(cellY(j)-geo.psu.exhaust.y)>Math.max(.51*cellH,.32*geo.psu.rect.h))continue;
      for(let i=wallL-1;i>=Math.max(1,barrier+1,wallL-3);i--){
        const idx=j*cols+i;
        if(solid[idx])break;
        addFanForce(idx,-Math.min(.05,thermal.psu_heat_w*.00045),0,CFD_FAN_K);
        if(i===wallL-1)cells.push(idx);
      }
    }
    if(cells.length){
      for(const idx of cells)heat[idx]+=thermal.psu_heat_w*heatPerWatt/cells.length;
      totalHeatInput+=thermal.psu_heat_w;
    }
  }
  // Front PSU outlets discharge into the main chamber.
  // -------------------------------------------------------------------------
  if (geo.psu.heatRegion && thermal.psu_case_heat_w > 0) {
    const cells: number[] = [];
    eachFluidCellInRange(rangeOfRect(geo.psu.heatRegion), (idx) => {
      if (inInterior(idx % cols, Math.floor(idx / cols))) cells.push(idx);
    });
    if (cells.length > 0) {
      const per = (thermal.psu_case_heat_w * heatPerWatt) / cells.length;
      for (const idx of cells) heat[idx] += per;
      totalHeatInput += thermal.psu_case_heat_w;
    }
  }

  // -------------------------------------------------------------------------
  // 7) Background drag on every fluid cell (interior + exterior; out-of-plane 3D momentum loss)
  // -------------------------------------------------------------------------
  let heatCells = 0;
  for (let idx = 0; idx < n; idx++) {
    if (heat[idx] > 0) heatCells++;
    if (solid[idx]) continue;
    dragX[idx] += CFD_BG_DRAG;
    dragY[idx] += CFD_BG_DRAG;
  }

  return {
    cols,
    rows,
    aspect,
    bounds,
    solid,
    open,
    vent,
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
  bounds?: CfdBounds,
): {
  cols: number;
  rows: number;
  aspect: number;
  bounds: CfdBounds;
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
  return {
    cols,
    rows,
    aspect,
    bounds: bounds ?? { xMin: 0, xMax: aspect, yMin: 0, yMax: 1 },
    vx,
    vy,
    heat,
    solid,
    stats,
  };
}
