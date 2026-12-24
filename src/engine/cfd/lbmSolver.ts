import { EX5, EX9, EY5, EY9, OPP5, OPP9, W5, W9 } from './lattice';
import { DEFAULT_CFD_PARAMS, type CfdMask, type CfdSolverParams } from './cfdTypes';

/**
 * Pure TypeScript (CPU) 2D Lattice-Boltzmann solver:
 *   - D2Q9 BGK flow with forcing (fans, drag, Boussinesq buoyancy), bounce-back solids,
 *     reservoir open boundaries.
 *   - D2Q5 passive-scalar temperature with equilibrium advection, heat sources & fresh-air cooling.
 *
 * This is a real numerical PDE solver (not a heuristic field), small enough to run in a Web Worker
 * and deterministic enough to unit-test in Node.
 */
export class CpuLbmSolver {
  readonly mask: CfdMask;
  readonly params: CfdSolverParams;
  readonly cols: number;
  readonly rows: number;
  readonly n: number;
  readonly aspect: number;

  /** Post-collision populations (flow D2Q9, thermal D2Q5). */
  readonly f: Float32Array;
  readonly g: Float32Array;
  /** Streamed populations for the current step. */
  readonly f2: Float32Array;
  readonly g2: Float32Array;
  /** Macroscopic fields. */
  readonly rho: Float32Array;
  readonly ux: Float32Array;
  readonly uy: Float32Array;
  readonly theta: Float32Array;
  steps = 0;

  constructor(mask: CfdMask, params: Partial<CfdSolverParams> = {}) {
    this.mask = mask;
    this.cols = mask.cols;
    this.rows = mask.rows;
    this.n = mask.cols * mask.rows;
    this.aspect = mask.aspect;
    this.params = { ...DEFAULT_CFD_PARAMS, ...params };
    this.f = new Float32Array(this.n * 9);
    this.f2 = new Float32Array(this.n * 9);
    this.g = new Float32Array(this.n * 5);
    this.g2 = new Float32Array(this.n * 5);
    this.rho = new Float32Array(this.n);
    this.ux = new Float32Array(this.n);
    this.uy = new Float32Array(this.n);
    this.theta = new Float32Array(this.n);
    // Initial equilibrium: rest fluid, rho = 1, theta = 0
    for (let idx = 0; idx < this.n; idx++) {
      const base = idx * 9;
      for (let k = 0; k < 9; k++) this.f[base + k] = W9[k];
      this.rho[idx] = 1;
    }
  }

  step(): void {
    const { cols, rows, mask, params, f, f2, g, g2, rho, ux, uy, theta } = this;
    const { solid, open, fanUx, fanUy, fanK, dragX, dragY, heat, cool } = mask;

    // ---- 1) Streaming (pull scheme with bounce-back & open reservoirs) ----------
    for (let j = 0; j < rows; j++) {
      for (let i = 0; i < cols; i++) {
        const idx = j * cols + i;
        const base = idx * 9;
        const gb = idx * 5;
        if (solid[idx]) {
          for (let k = 0; k < 9; k++) f2[base + k] = 0;
          for (let k = 0; k < 5; k++) g2[gb + k] = 0;
          continue;
        }
        const isOpen = open[idx] === 1;
        for (let k = 0; k < 9; k++) {
          const si = i - EX9[k];
          const sj = j + EY9[k];
          if (si < 0 || si >= cols || sj < 0 || sj >= rows) {
            // Reservoir at rest (rho = 1, u = 0): equilibrium populations = weights
            f2[base + k] = isOpen ? W9[k] : f[base + OPP9[k]];
          } else {
            const sIdx = sj * cols + si;
            if (solid[sIdx]) f2[base + k] = f[base + OPP9[k]];
            else f2[base + k] = f[sIdx * 9 + k];
          }
        }
        for (let k = 0; k < 5; k++) {
          const si = i - EX5[k];
          const sj = j + EY5[k];
          if (si < 0 || si >= cols || sj < 0 || sj >= rows) {
            g2[gb + k] = isOpen ? 0 : g[gb + OPP5[k]];
          } else {
            const sIdx = sj * cols + si;
            if (solid[sIdx]) g2[gb + k] = g[gb + OPP5[k]];
            else g2[gb + k] = g[sIdx * 5 + k];
          }
        }
      }
    }

    // ---- 2) Macroscopics, forces, collision (flow + thermal) -------------------
    const invTauF = 1 / params.tauF;
    const invTauT = 1 / params.tauT;
    const buoy = params.buoyancy;
    const tauF = params.tauF;
    const uMax = params.uMax;
    const FMAX = 0.035;

    for (let idx = 0; idx < this.n; idx++) {
      if (solid[idx]) {
        rho[idx] = 1;
        ux[idx] = 0;
        uy[idx] = 0;
        theta[idx] = 0;
        continue;
      }
      const base = idx * 9;
      const gb = idx * 5;

      let r = 0;
      let mx = 0;
      let my = 0;
      for (let k = 0; k < 9; k++) {
        const fk = f2[base + k];
        r += fk;
        mx += EX9[k] * fk;
        my += EY9[k] * fk;
      }
      if (!(r > 0.25) || !Number.isFinite(r)) r = 0.25;
      else if (r > 3) r = 3;

      let th = 0;
      for (let k = 0; k < 5; k++) th += g2[gb + k];
      const c = cool[idx];
      const q = heat[idx];
      if (c > 0 || q !== 0) {
        const keep = 1 - c;
        for (let k = 0; k < 5; k++) g2[gb + k] = g2[gb + k] * keep + W5[k] * q;
        th = th * keep + q;
      }
      if (!(th > 0) || !Number.isFinite(th)) th = 0;

      const vx = mx / r;
      const vy = my / r;

      // Forces: buoyancy + fan forcing + linear porous drag
      let fx = 0;
      let fy = buoy * th;
      const kFan = fanK[idx];
      if (kFan > 0) {
        fx += kFan * (fanUx[idx] - vx);
        fy += kFan * (fanUy[idx] - vy);
      }
      const dx = dragX[idx];
      const dy = dragY[idx];
      if (dx > 0) fx -= dx * vx;
      if (dy > 0) fy -= dy * vy;
      const fMag = Math.hypot(fx, fy);
      if (fMag > FMAX) {
        const sc = FMAX / fMag;
        fx *= sc;
        fy *= sc;
      }

      let uxS = vx + (tauF * fx) / r;
      let uyS = vy + (tauF * fy) / r;
      const sp = Math.hypot(uxS, uyS);
      if (sp > uMax) {
        const sc = uMax / sp;
        uxS *= sc;
        uyS *= sc;
      }

      // BGK flow collision
      const usq = uxS * uxS + uyS * uyS;
      for (let k = 0; k < 9; k++) {
        const cu = EX9[k] * uxS + EY9[k] * uyS;
        const feq = W9[k] * r * (1 + 3 * cu + 4.5 * cu * cu - 1.5 * usq);
        f[base + k] = f2[base + k] + (feq - f2[base + k]) * invTauF;
      }
      // D2Q5 thermal collision
      for (let k = 0; k < 5; k++) {
        const cu = EX5[k] * uxS + EY5[k] * uyS;
        const geq = W5[k] * th * (1 + 3 * cu);
        g[gb + k] = g2[gb + k] + (geq - g2[gb + k]) * invTauT;
      }

      rho[idx] = r;
      ux[idx] = uxS;
      uy[idx] = uyS;
      theta[idx] = th;
    }

    this.steps++;
  }

  stats(): { maxSpeed: number; maxTheta: number; meanTheta: number } {
    let maxSpeed = 0;
    let maxTheta = 0;
    let sumTheta = 0;
    let fluid = 0;
    for (let i = 0; i < this.n; i++) {
      if (this.mask.solid[i]) continue;
      const s = Math.hypot(this.ux[i], this.uy[i]);
      if (s > maxSpeed) maxSpeed = s;
      if (this.theta[i] > maxTheta) maxTheta = this.theta[i];
      sumTheta += this.theta[i];
      fluid++;
    }
    return { maxSpeed, maxTheta, meanTheta: fluid > 0 ? sumTheta / fluid : 0 };
  }
}
