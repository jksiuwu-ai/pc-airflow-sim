import { FrameClock } from '../animation';
import type { Cooler, Gpu, PcCase, SimConfig, ThermalResult } from '../../types/hardware';
import type { FlowField } from '../airflowSim';
import type { Geometry } from '../geometry';
import type { CfdWorkerControl, CfdWorkerInit, CfdWorkerSnapshot } from './cfdWorker';
import { CFD_HEAT_REF, CFD_VEL_TO_SIM, type CfdMask } from './cfdTypes';
import { buildCfdMask, packCfdSnapshot } from './maskBuilder';
import { WebGpuCfdSolver } from './webgpuSolver';

export interface CfdSceneInput {
  geo: Geometry;
  thermal: ThermalResult;
  pcCase: PcCase;
  cooler: Cooler;
  gpu: Gpu;
  config: SimConfig;
}

export type CfdBackend = 'init' | 'webgpu' | 'cpu' | 'heuristic';

export interface CfdStatus {
  backend: CfdBackend;
  cols: number;
  rows: number;
  msPerStep: number;
  steps: number;
}

export interface CfdClientOptions {
  onSnapshot: (field: FlowField, status: CfdStatus) => void;
  onStatus: (status: CfdStatus) => void;
}

// Total grid rows across the full domain (case + exterior halo, see CFD_EXT_MARGIN = 0.12):
// WebGPU 180 total rows ≈ 145 interior rows (same case resolution as before); the CPU worker uses
// 92 total rows ≈ 74 interior rows, keeping the cell count (~9k) similar to the old 88×88 grid.
const GPU_ROWS = 180;
const CPU_ROWS = 92;
const GPU_STEPS_PER_FRAME = 8;
const STATUS_INTERVAL_MS = 700;
const SCENE_DEBOUNCE_MS = 90;

/**
 * Main-thread coordinator for the 2D CFD pipeline:
 *   WebGPU compute (preferred) → CPU Lattice-Boltzmann Web Worker fallback → heuristic field.
 * Emits FlowField snapshots consumed by the particle system and canvas renderer.
 */
export class CfdClient {
  private readonly opts: CfdClientOptions;
  private runId = 0;
  private worker: Worker | null = null;
  private solver: WebGpuCfdSolver | null = null;
  private raf = 0;
  private stopped = true;
  private paused = false;
  private scenePending = false;
  private gpuScene: { id: number; solver: WebGpuCfdSolver; mask: CfdMask } | null = null;
  private sceneTimer: ReturnType<typeof setTimeout> | null = null;
  private lastInput: CfdSceneInput | null = null;
  private lastStatusAt = 0;

  constructor(opts: CfdClientOptions) {
    this.opts = opts;
  }

  /** Schedule (debounced) a new CFD scene for the given hardware / fan configuration. */
  setScene(input: CfdSceneInput): void {
    if(!this.stopped)this.stopInternal();
    this.lastInput = input;
    if (this.sceneTimer !== null) {
      clearTimeout(this.sceneTimer);
      this.sceneTimer = null;
    }
    if (this.paused) {
      // Paused: remember the latest build and rebuild the scene only when the visitor resumes.
      this.scenePending = true;
      return;
    }
    this.sceneTimer = setTimeout(() => {
      this.sceneTimer = null;
      if (!this.paused && this.lastInput) void this.startScene(this.lastInput);
    }, SCENE_DEBOUNCE_MS);
  }

  /**
   * Pause (true) / resume (false) every piece of CFD work to save CPU / GPU:
   *   - WebGPU: the requestAnimationFrame tick is cancelled (no steps, no readbacks);
   *   - CPU worker: told to go idle (its timer is cleared, solver state is kept);
   *   - a debounced scene start is deferred until resume.
   * The last flow field stays in place so resuming continues without a visual restart.
   */
  setPaused(paused: boolean): void {
    if (this.paused === paused) return;
    this.paused = paused;
    if (paused) {
      if (this.sceneTimer !== null) {
        clearTimeout(this.sceneTimer);
        this.sceneTimer = null;
        this.scenePending = true;
      }
      if (this.raf) {
        cancelAnimationFrame(this.raf);
        this.raf = 0;
      }
      if (this.worker) {
        const ctrl: CfdWorkerControl = { type: 'pause' };
        this.worker.postMessage(ctrl);
      }
      return;
    }
    // Resume: a build queued while paused replaces the old solver; otherwise continue where we stopped.
    if (this.scenePending && this.lastInput) {
      this.scenePending = false;
      void this.startScene(this.lastInput);
    } else if (this.gpuScene && this.solver === this.gpuScene.solver && !this.stopped) {
      this.runWebGpu(this.gpuScene.id, this.gpuScene.solver, this.gpuScene.mask);
    } else if (this.worker) {
      const ctrl: CfdWorkerControl = { type: 'resume' };
      this.worker.postMessage(ctrl);
    }
  }

  private async startScene(input: CfdSceneInput): Promise<void> {
    if (this.paused) {
      this.scenePending = true;
      return;
    }
    this.scenePending = false;
    this.stopInternal();
    this.stopped = false;
    const id = ++this.runId;
    this.opts.onStatus({ backend: 'init', cols: 0, rows: 0, msPerStep: 0, steps: 0 });

    // 1) Preferred: WebGPU compute
    if (WebGpuCfdSolver.isSupported()) {
      try {
        const mask = buildCfdMask(input.geo, input.thermal, input.pcCase, input.cooler, input.gpu, input.config, {
          rows: GPU_ROWS,
        });
        const solver = await WebGpuCfdSolver.create(mask);
        if (id !== this.runId || this.stopped) {
          solver?.destroy();
          return;
        }
        if (this.paused) {
          // Paused while the GPU device was initialising: defer until resume.
          solver?.destroy();
          this.scenePending = true;
          return;
        }
        if (solver) {
          this.solver = solver;
          this.gpuScene = { id, solver, mask };
          this.runWebGpu(id, solver, mask);
          return;
        }
      } catch (err) {
        console.warn('WebGPU CFD unavailable, falling back to CPU worker', err);
      }
    }
    // 2) Fallback: CPU LBM in a Web Worker
    if (id === this.runId && !this.stopped && !this.paused) this.startWorker(id, input);
    else if (this.paused) this.scenePending = true;
  }

  private runWebGpu(id: number, solver: WebGpuCfdSolver, mask: CfdMask): void {
    // Per-scene guard: an old scene's pending mapAsync must never block or unblock this scene's readback.
    let readPending = false;
    const compute = new FrameClock(60);
    const snapshots = new FrameClock(30);
    const tick = (now:number): void => {
      if (id !== this.runId || this.stopped || this.paused || this.solver !== solver) return;
      this.raf = requestAnimationFrame(tick);
      if(!compute.due(now))return;
      const t0 = performance.now();
      solver.runSteps(GPU_STEPS_PER_FRAME);
      const msPerStep = (performance.now() - t0) / GPU_STEPS_PER_FRAME;
      if (readPending || !snapshots.due(now)) return;
      readPending = true;
      void (async () => {
        try {
          const m = await solver.readMacro();
          if (!m || id !== this.runId || this.stopped || this.paused || this.solver !== solver) return;
          let maxSpeed = 0;
          let maxTheta = 0;
          let sumTheta = 0;
          let fluid = 0;
          for (let i = 0; i < solver.n; i++) {
            if (mask.solid[i]) continue;
            const s = m.ux[i]*m.ux[i]+m.uy[i]*m.uy[i];
            if (s > maxSpeed) maxSpeed = s;
            const th = m.theta[i];
            if (th > maxTheta) maxTheta = th;
            sumTheta += th;
            fluid++;
          }
          const packed = packCfdSnapshot(
            mask.cols,
            mask.rows,
            mask.aspect,
            m.ux,
            m.uy,
            m.theta,
            CFD_VEL_TO_SIM,
            CFD_HEAT_REF,
            {
              steps: solver.steps,
              maxSpeed: Math.sqrt(maxSpeed),
              maxTheta,
              meanTheta: fluid > 0 ? sumTheta / fluid : 0,
              backend: 'webgpu',
              msPerStep,
            },
            mask.solid,
            mask.bounds,
          );
          const field: FlowField = {
            cols: packed.cols,
            rows: packed.rows,
            aspect: packed.aspect,
            bounds: packed.bounds,
            vx: packed.vx,
            vy: packed.vy,
            heat: packed.heat,
            solid: packed.solid,
          };
          const status: CfdStatus = {
            backend: 'webgpu',
            cols: mask.cols,
            rows: mask.rows,
            msPerStep,
            steps: solver.steps,
          };
          this.opts.onSnapshot(field, status);
          const now = performance.now();
          if (now - this.lastStatusAt > STATUS_INTERVAL_MS) {
            this.lastStatusAt = now;
            this.opts.onStatus(status);
          }
        } catch (err) {
          console.warn('WebGPU CFD readback failed; falling back to CPU worker', err);
          if (id === this.runId && !this.stopped && !this.paused && this.solver === solver) {
            if (this.raf) {
              cancelAnimationFrame(this.raf);
              this.raf = 0;
            }
            this.destroyGpu();
            if (this.lastInput) this.startWorker(id, this.lastInput);
          }
        } finally {
          readPending = false;
        }
      })();
    };
    this.raf = requestAnimationFrame(tick);
  }

  private startWorker(id: number, input: CfdSceneInput): void {
    try {
      const worker = new Worker(new URL('./cfdWorker.ts', import.meta.url), { type: 'module' });
      this.worker = worker;
      worker.onmessage = (ev: MessageEvent<CfdWorkerSnapshot>) => {
        const msg = ev.data;
        if (!msg || msg.type !== 'snapshot' || msg.runId !== this.runId || this.stopped || this.paused) return;
        const f = msg.field;
        const field: FlowField = {
          cols: f.cols,
          rows: f.rows,
          aspect: f.aspect,
          bounds: f.bounds,
          vx: f.vx,
          vy: f.vy,
          heat: f.heat,
          solid: f.solid,
        };
        const status: CfdStatus = {
          backend: 'cpu',
          cols: f.cols,
          rows: f.rows,
          msPerStep: f.stats.msPerStep,
          steps: f.stats.steps,
        };
        this.opts.onSnapshot(field, status);
        const now = performance.now();
        if (now - this.lastStatusAt > STATUS_INTERVAL_MS) {
          this.lastStatusAt = now;
          this.opts.onStatus(status);
        }
      };
      worker.onerror = (err) => {
        console.warn('CPU CFD worker failed; using heuristic field', err);
        if (id === this.runId && !this.stopped) {
          this.terminateWorker();
          this.opts.onStatus({ backend: 'heuristic', cols: 0, rows: 0, msPerStep: 0, steps: 0 });
        }
      };
      const init: CfdWorkerInit = {
        type: 'init',
        runId: id,
        geo: input.geo,
        thermal: input.thermal,
        pcCase: input.pcCase,
        cooler: input.cooler,
        gpu: input.gpu,
        config: input.config,
        rows: CPU_ROWS,
      };
      worker.postMessage(init);
    } catch (err) {
      console.warn('CFD worker unavailable; using heuristic field', err);
      this.opts.onStatus({ backend: 'heuristic', cols: 0, rows: 0, msPerStep: 0, steps: 0 });
    }
  }

  private terminateWorker(): void {
    if (!this.worker) return;
    this.worker.onmessage = null;
    this.worker.onerror = null;
    this.worker.terminate();
    this.worker = null;
  }

  private destroyGpu(): void {
    this.gpuScene = null;
    if (!this.solver) return;
    this.solver.destroy();
    this.solver = null;
  }

  private stopInternal(): void {
    this.stopped = true;
    this.runId++;
    if (this.raf) {
      cancelAnimationFrame(this.raf);
      this.raf = 0;
    }
    this.terminateWorker();
    this.destroyGpu();
  }

  /** Stop everything (unmount / teardown). */
  stop(): void {
    if (this.sceneTimer !== null) {
      clearTimeout(this.sceneTimer);
      this.sceneTimer = null;
    }
    this.scenePending = false;
    this.stopInternal();
  }
}
