import { buildGeometry, type Rect } from '../geometry';
import { computeThermal, type ThermalInput } from '../thermalCalc';
import type { ThermalResult } from '../../types/hardware';
import { CpuLbmSolver } from './lbmSolver';
import { buildCfdMask } from './maskBuilder';

const unit = (x: number) => Math.max(0, Math.min(1, x));
const empty = () => ({ n: 0, slow: 0, forward: 0, reverse: 0, plume: 0 });
type Sample = ReturnType<typeof empty>;

// Probe the air just upstream, never the heat source itself.
function upstream(r: Rect, dx: number, dy: number): Rect {
  const width = 0.105;
  return {
    x: dx > 0 ? r.x - width : dx < 0 ? r.x + r.w : r.x,
    y: dy > 0 ? r.y - width : dy < 0 ? r.y + r.h : r.y,
    w: dx ? width : r.w, h: dy ? width : r.h,
  };
}

function summarize(s: Sample) {
  // Opposing hot fluxes in the same inlet indicate local backflow. Pure
  // through-flow in either direction cannot by itself count as recirculation.
  const n = Math.max(1, s.n);
  return {
    stagnant: s.slow / n,
    returning: unit(2 * Math.min(s.forward, s.reverse) / n),
    plume: s.plume / n,
  };
}

/** Fixed horizon independent of display FPS, GPU backend and user dwell time.
 * Theta is a tracer concentration, NOT degrees. Only relative hot anomalies
 * outside source cells modify the zonal estimate. */
export function sampleLocalHeat(input: ThermalInput, base: ThermalResult) {
  const { pcCase, gpu, cooler, config, psu } = input;
  const geo = buildGeometry(pcCase, cooler, gpu, config.aioZone, config.topGlass, psu?.length_mm);
  const mask = buildCfdMask(geo, base, pcCase, cooler, gpu, config, { rows: 48 });
  const flow = new CpuLbmSolver(mask);
  const tower = geo.cooler.kind === 'air';
  const rad = base.aio_bound && config.aioFanMode === 'exhaust' ? geo.radiator : null;
  const dx = tower ? (config.airDirection === 'right_to_left' ? -1 : 1)
    : rad?.zone === 'front' || rad?.zone === 'side' ? 1 : 0;
  const dy = dx ? 0 : rad?.zone === 'bottom' ? 1 : -1;
  const cpu = geo.cooler.kind === 'air' ? upstream(geo.cooler.rect, dx, dy)
    : rad ? upstream(rad.rect, dx, dy) : null;
  const card = upstream(geo.gpu.rect, geo.gpu.vertical ? -1 : 0, geo.gpu.vertical ? 0 : -1);
  // Isolate GPU heating with identical fan forcing, including the tower jet.
  const tracer = cpu && !geo.gpu.vertical && base.power_gpu_w > 0
    ? new CpuLbmSolver(buildCfdMask(geo, { ...base, physics:{...base.physics,vrm:0,ram:0,ssd:0}, power_cpu_w: 0, psu_heat_w: 0, psu_case_heat_w: 0 },
        pcCase, cooler, gpu, config, { rows: mask.rows })) : null;
  const { bounds, cols, rows, aspect } = mask;
  const a = empty(), b = empty();
  const zones = Array.from({ length: 9 }, empty);
  const cells: number[] = [];
  const probes: { i: number; s: Sample; x: number; y: number }[] = [];
  for (let i = 0; i < flow.n; i++) {
    const x = bounds.xMin + (i % cols + 0.5) * (bounds.xMax - bounds.xMin) / cols;
    const y = bounds.yMin + (Math.floor(i / cols) + 0.5) * (bounds.yMax - bounds.yMin) / rows;
    if (x <= 0 || x >= aspect || y <= 0 || y >= 1 || mask.solid[i] || mask.heat[i] || mask.vent[i]) continue;
    cells.push(i);
    const inside = (r: Rect) => x >= r.x && x < r.x + r.w && y >= r.y && y < r.y + r.h;
    if (cpu && inside(cpu)) probes.push({ i, s: a, x: dx, y: dy });
    if (inside(card)) probes.push({ i, s: b, x: geo.gpu.vertical ? -1 : 0, y: geo.gpu.vertical ? 0 : -1 });
    probes.push({ i, s: zones[Math.floor(y * 3) * 3 + Math.floor(x * 3 / aspect)], x: 0, y: 0 });
  }
  for (let step = 1; step <= 400; step++) {
    flow.step();
    tracer?.step();
    if (step < 250 || step % 50) continue;
    let sum = 0, gpuSum = 0;
    for (const i of cells) {
      sum += flow.theta[i];
      gpuSum += tracer?.theta[i] ?? 0;
    }
    const mean = Math.max(1e-6, sum / Math.max(1, cells.length));
    const gpuMean = Math.max(1e-6, gpuSum / Math.max(1, cells.length));
    for (const { i, s, x, y } of probes) {
      const u = flow.ux[i], v = flow.uy[i];
      const hot = unit((flow.theta[i] / mean - 1) / 2);
      const flux = (u * x + v * y) / 0.02;
      s.n++;
      s.slow += hot * unit(1 - Math.hypot(u, v) / 0.018);
      s.forward += hot * unit(flux);
      s.reverse += hot * unit(-flux);
      if (tracer && s === a) s.plume += unit(tracer.theta[i] / gpuMean / 2) * unit(flux);
    }
  }
  const pockets = zones.map(s => s.n >= 24 ? summarize(s).stagnant : 0);
  const peak = Math.max(...pockets);
  return { cpu: summarize(a), gpu: summarize(b), pocket: peak >= 0.05 ? pockets.indexOf(peak) : -1, peak };
}

export function refineThermal(input: ThermalInput, base = computeThermal(input)) {
  const local = sampleLocalHeat(input, base);
  return computeThermal(input, local);
}
