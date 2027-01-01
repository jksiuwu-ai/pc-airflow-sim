import { FrameClock } from '../animation';
import type { Cooler, Gpu, PcCase, SimConfig, ThermalResult } from '../../types/hardware';
import type { Geometry } from '../geometry';
import { CFD_HEAT_REF, CFD_VEL_TO_SIM } from './cfdTypes';
import { CpuLbmSolver } from './lbmSolver';
import { buildCfdMask, packCfdSnapshot } from './maskBuilder';

/** Message protocol between the main thread and the CPU CFD worker. */

export interface CfdWorkerInit {
  type: 'init';
  runId: number;
  geo: Geometry;
  thermal: ThermalResult;
  pcCase: PcCase;
  cooler: Cooler;
  gpu: Gpu;
  config: SimConfig;
  rows?: number;
}

export interface CfdWorkerControl {
  type: 'stop' | 'pause' | 'resume';
}

export interface CfdWorkerSnapshot {
  type: 'snapshot';
  runId: number;
  field: ReturnType<typeof packCfdSnapshot>;
}

type CfdWorkerIn = CfdWorkerInit | CfdWorkerControl;

const ctx = self as unknown as {
  onmessage: ((ev: MessageEvent<CfdWorkerIn>) => void) | null;
  postMessage: (message: CfdWorkerSnapshot, transfer?: Transferable[]) => void;
};

let currentRun = -1;
let timer: ReturnType<typeof setTimeout> | null = null;
let paused = false;
let resumeTick: (() => void) | null = null;

function clearTimer(): void {
  if (timer !== null) {
    clearTimeout(timer);
    timer = null;
  }
}

ctx.onmessage = (ev: MessageEvent<CfdWorkerIn>) => {
  const msg = ev.data;
  if (msg.type === 'stop') {
    currentRun = -1;
    paused = false;
    resumeTick = null;
    clearTimer();
    return;
  }
  if (msg.type === 'pause') {
    // Go idle: no timers, no solver steps — the worker keeps its state ready for an instant resume.
    paused = true;
    clearTimer();
    return;
  }
  if (msg.type === 'resume') {
    if (!paused) return;
    paused = false;
    clearTimer();
    if (resumeTick && currentRun >= 0) resumeTick();
    return;
  }
  if (msg.type !== 'init') return;

  currentRun = msg.runId;
  paused = false;
  clearTimer();

  const mask = buildCfdMask(msg.geo, msg.thermal, msg.pcCase, msg.cooler, msg.gpu, msg.config, {
    rows: msg.rows ?? 92,
  });
  const solver = new CpuLbmSolver(mask);
  let stepsPerBatch = 5;
  let msPerStep = 2;

  const snapshots=new FrameClock(30);
  const tick = (): void => {
    if (paused || currentRun !== msg.runId) return;
    const t0 = performance.now();
    for (let s = 0; s < stepsPerBatch; s++) solver.step();
    const elapsed = performance.now() - t0;
    msPerStep = msPerStep * 0.7 + (elapsed / stepsPerBatch) * 0.3;

    // Adaptive batch size: keep the worker responsive (~10–16 ms per batch)
    if (elapsed > 20 && stepsPerBatch > 2) stepsPerBatch--;
    else if (elapsed < 7 && stepsPerBatch < 9) stepsPerBatch++;

    if(!snapshots.due(performance.now())){
      timer=setTimeout(tick,8);
      return;
    }
    const st = solver.stats();
    // The solver keeps using mask.solid for bounce-back, so hand the main thread a copy.
    const solidCopy = new Uint8Array(mask.solid);
    const packed = packCfdSnapshot(
      solver.cols,
      solver.rows,
      solver.aspect,
      solver.ux,
      solver.uy,
      solver.theta,
      CFD_VEL_TO_SIM,
      CFD_HEAT_REF,
      {
        steps: solver.steps,
        maxSpeed: st.maxSpeed,
        maxTheta: st.maxTheta,
        meanTheta: st.meanTheta,
        backend: 'cpu',
        msPerStep,
      },
      solidCopy,
      mask.bounds,
    );
    ctx.postMessage({ type: 'snapshot', runId: msg.runId, field: packed }, [
      packed.vx.buffer,
      packed.vy.buffer,
      packed.heat.buffer,
      solidCopy.buffer,
    ]);
    timer = setTimeout(tick, 8);
  };
  resumeTick = tick;
  tick();
};
