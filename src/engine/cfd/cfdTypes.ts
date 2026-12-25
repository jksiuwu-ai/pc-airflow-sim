/** Types shared by the 2D LBM CFD mask, CPU solver, WebGPU backend and worker. */

/** Sim-space bounds of the CFD grid (the case itself spans x ∈ [0, aspect], y ∈ [0, 1]). */
export interface CfdBounds {
  xMin: number;
  xMax: number;
  yMin: number;
  yMax: number;
}

export interface CfdMask {
  cols: number;
  rows: number;
  aspect: number;
  /** Domain bounds: the case rectangle plus an exterior halo (see CFD_EXT_MARGIN). */
  bounds: CfdBounds;
  /** 1 = bounce-back solid cell (case walls, PSU shroud, pump block). */
  solid: Uint8Array;
  /** 1 = open reservoir cell (outer grid ring: ambient pressure & temperature). */
  open: Uint8Array;
  /** 1 = fan-slot vent opening in the case wall ring (fluid channel between interior and exterior). */
  vent: Uint8Array;
  /** Fan forcing target velocity (lattice units) and strength (per-step relaxation). */
  fanUx: Float32Array;
  fanUy: Float32Array;
  fanK: Float32Array;
  /** Linear drag coefficients (per-step velocity damping, anisotropic). */
  dragX: Float32Array;
  dragY: Float32Array;
  /** Temperature rise added per step (lattice temperature units). */
  heat: Float32Array;
  /** Fraction of local temperature rise removed per step (fresh-air intakes). */
  cool: Float32Array;
  /** Total electrical heat represented in the mask (for diagnostics/tests). */
  totalHeatInput: number;
  /** Number of cells carrying heat sources. */
  heatCells: number;
}

export interface CfdSolverParams {
  tauF: number;
  tauT: number;
  /** Buoyancy: fy = buoyancy * theta (lattice acceleration per step). */
  buoyancy: number;
  /** Velocity clamp in lattice units. */
  uMax: number;
}

export const DEFAULT_CFD_PARAMS: CfdSolverParams = {
  tauF: 0.62,
  tauT: 0.68,
  buoyancy: 0.00016,
  uMax: 0.16,
};

/** Normalised temperature scale used to map CFD theta to the 0..1 heat overlay. */
export const CFD_HEAT_REF = 15.5;

/** Convert lattice velocity magnitude to simulation units for the particle field. */
export const CFD_VEL_TO_SIM = 12;

export interface CfdSnapshot {
  cols: number;
  rows: number;
  aspect: number;
  /** Sim-space domain bounds covered by the grid (case + exterior halo). */
  bounds: CfdBounds;
  /** Simulation-space velocities (x right, y down) in case-heights per second. */
  vx: Float32Array;
  vy: Float32Array;
  /** Normalised temperature field 0..1 (ambient = 0). */
  heat: Float32Array;
  /** 1 = bounce-back solid cell (optional; lets particle tracers stay out of walls/blocks). */
  solid?: Uint8Array | null;
  /** Diagnostics. */
  stats: {
    steps: number;
    maxSpeed: number;
    maxTheta: number;
    meanTheta: number;
    backend: 'webgpu' | 'cpu';
    msPerStep: number;
  };
}

export function quietNaNCheck(values: Float32Array): boolean {
  for (let i = 0; i < values.length; i++) {
    if (!Number.isFinite(values[i])) return false;
  }
  return true;
}
