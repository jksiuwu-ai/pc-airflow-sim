import { DEFAULT_CFD_PARAMS, type CfdMask, type CfdSolverParams } from './cfdTypes';

/**
 * WebGPU compute backend for the 2D Lattice-Boltzmann solver.
 * Mirrors CpuLbmSolver's physics (D2Q9 BGK flow + D2Q5 thermal, bounce-back solids,
 * reservoir open cells, fan / drag / buoyancy forces) in a single WGSL compute pass.
 */

const PROPS_STRIDE = 10;

const WGSL = /* wgsl */ `
struct Params {
  tauF: f32,
  invTauF: f32,
  invTauT: f32,
  buoy: f32,
  uMax: f32,
  cols: f32,
  rows: f32,
  pad: f32,
};

@group(0) @binding(0) var<uniform> P: Params;
@group(0) @binding(1) var<storage, read> fIn: array<f32>;
@group(0) @binding(2) var<storage, read_write> fOut: array<f32>;
@group(0) @binding(3) var<storage, read> gIn: array<f32>;
@group(0) @binding(4) var<storage, read_write> gOut: array<f32>;
@group(0) @binding(5) var<storage, read> props: array<f32>;
@group(0) @binding(6) var<storage, read_write> macroOut: array<f32>;

@compute @workgroup_size(8, 8, 1)
fn main(@builtin(global_invocation_id) gid: vec3<u32>) {
  let cols = i32(P.cols);
  let rows = i32(P.rows);
  let i = i32(gid.x);
  let j = i32(gid.y);
  if (i >= cols || j >= rows) {
    return;
  }

  var ex9 = array<i32, 9>(0, 1, 0, -1, 0, 1, -1, -1, 1);
  var ey9 = array<i32, 9>(0, 0, 1, 0, -1, 1, 1, -1, -1);
  var w9 = array<f32, 9>(0.4444444444444444, 0.1111111111111111, 0.1111111111111111, 0.1111111111111111, 0.1111111111111111, 0.027777777777777776, 0.027777777777777776, 0.027777777777777776, 0.027777777777777776);
  var opp9 = array<i32, 9>(0, 3, 4, 1, 2, 7, 8, 5, 6);
  var ex5 = array<i32, 5>(0, 1, 0, -1, 0);
  var ey5 = array<i32, 5>(0, 0, 1, 0, -1);
  var w5 = array<f32, 5>(0.3333333333333333, 0.16666666666666666, 0.16666666666666666, 0.16666666666666666, 0.16666666666666666);
  var opp5 = array<i32, 5>(0, 3, 4, 1, 2);

  let idx = j * cols + i;
  let pb = idx * ${PROPS_STRIDE};
  let base9 = idx * 9;
  let base5 = idx * 5;
  let mb = idx * 4;

  if (props[pb] > 0.5) {
    for (var k = 0; k < 9; k = k + 1) {
      fOut[base9 + k] = 0.0;
    }
    for (var k = 0; k < 5; k = k + 1) {
      gOut[base5 + k] = 0.0;
    }
    macroOut[mb] = 0.0;
    macroOut[mb + 1] = 0.0;
    macroOut[mb + 2] = 0.0;
    macroOut[mb + 3] = 1.0;
    return;
  }
  let isOpen = props[pb + 1] > 0.5;

  // ---- Streaming (pull scheme with bounce-back & reservoir boundaries) ----
  var fs = array<f32, 9>(0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0);
  var gs = array<f32, 5>(0.0, 0.0, 0.0, 0.0, 0.0);
  for (var k = 0; k < 9; k = k + 1) {
    let si = i - ex9[k];
    let sj = j + ey9[k];
    if (si < 0 || si >= cols || sj < 0 || sj >= rows) {
      fs[k] = select(fIn[base9 + opp9[k]], w9[k], isOpen);
    } else {
      let sIdx = sj * cols + si;
      if (props[sIdx * ${PROPS_STRIDE}] > 0.5) {
        fs[k] = fIn[base9 + opp9[k]];
      } else {
        fs[k] = fIn[sIdx * 9 + k];
      }
    }
  }
  for (var k = 0; k < 5; k = k + 1) {
    let si = i - ex5[k];
    let sj = j + ey5[k];
    if (si < 0 || si >= cols || sj < 0 || sj >= rows) {
      gs[k] = select(gIn[base5 + opp5[k]], 0.0, isOpen);
    } else {
      let sIdx = sj * cols + si;
      if (props[sIdx * ${PROPS_STRIDE}] > 0.5) {
        gs[k] = gIn[base5 + opp5[k]];
      } else {
        gs[k] = gIn[sIdx * 5 + k];
      }
    }
  }

  // ---- Macroscopics ----
  var r = 0.0;
  var mx = 0.0;
  var my = 0.0;
  for (var k = 0; k < 9; k = k + 1) {
    let fk = fs[k];
    r = r + fk;
    mx = mx + f32(ex9[k]) * fk;
    my = my + f32(ey9[k]) * fk;
  }
  r = clamp(r, 0.25, 3.0);

  var th = 0.0;
  for (var k = 0; k < 5; k = k + 1) {
    th = th + gs[k];
  }
  let cool = props[pb + 8];
  let q = props[pb + 7];
  if (cool > 0.0 || q != 0.0) {
    let keep = 1.0 - cool;
    for (var k = 0; k < 5; k = k + 1) {
      gs[k] = gs[k] * keep + w5[k] * q;
    }
    th = th * keep + q;
  }
  th = max(th, 0.0);

  let vx = mx / r;
  let vy = my / r;

  // ---- Forces: buoyancy + fan forcing + linear porous drag ----
  var fx = 0.0;
  var fy = P.buoy * th;
  let kFan = props[pb + 4];
  if (kFan > 0.0) {
    fx = fx + kFan * (props[pb + 2] - vx);
    fy = fy + kFan * (props[pb + 3] - vy);
  }
  fx = fx - props[pb + 5] * vx;
  fy = fy - props[pb + 6] * vy;
  let fMag = sqrt(fx * fx + fy * fy);
  if (fMag > 0.035) {
    let sc = 0.035 / fMag;
    fx = fx * sc;
    fy = fy * sc;
  }

  var uxS = vx + (P.tauF * fx) / r;
  var uyS = vy + (P.tauF * fy) / r;
  let sp = sqrt(uxS * uxS + uyS * uyS);
  if (sp > P.uMax) {
    let sc = P.uMax / sp;
    uxS = uxS * sc;
    uyS = uyS * sc;
  }

  // ---- BGK flow collision ----
  let usq = uxS * uxS + uyS * uyS;
  for (var k = 0; k < 9; k = k + 1) {
    let cu = f32(ex9[k]) * uxS + f32(ey9[k]) * uyS;
    let feq = w9[k] * r * (1.0 + 3.0 * cu + 4.5 * cu * cu - 1.5 * usq);
    fOut[base9 + k] = fs[k] + (feq - fs[k]) * P.invTauF;
  }

  // ---- D2Q5 thermal collision ----
  for (var k = 0; k < 5; k = k + 1) {
    let cu = f32(ex5[k]) * uxS + f32(ey5[k]) * uyS;
    let geq = w5[k] * th * (1.0 + 3.0 * cu);
    gOut[base5 + k] = gs[k] + (geq - gs[k]) * P.invTauT;
  }

  macroOut[mb] = uxS;
  macroOut[mb + 1] = uyS;
  macroOut[mb + 2] = th;
  macroOut[mb + 3] = r;
}
`;

export interface WebGpuMacro {
  ux: Float32Array;
  uy: Float32Array;
  theta: Float32Array;
  rho: Float32Array;
}

export class WebGpuCfdSolver {
  readonly mask: CfdMask;
  readonly cols: number;
  readonly rows: number;
  readonly n: number;
  readonly params: CfdSolverParams;
  steps = 0;

  private readonly device: GPUDevice;
  private readonly pipeline: GPUComputePipeline;
  private readonly fA: GPUBuffer;
  private readonly fB: GPUBuffer;
  private readonly gA: GPUBuffer;
  private readonly gB: GPUBuffer;
  private readonly props: GPUBuffer;
  private readonly macro: GPUBuffer;
  private readonly staging: GPUBuffer;
  private readonly uniform: GPUBuffer;
  private readonly bindA: GPUBindGroup;
  private readonly bindB: GPUBindGroup;
  private parity = 0;
  private destroyed = false;

  static isSupported(): boolean {
    return typeof navigator !== 'undefined' && 'gpu' in navigator && !!navigator.gpu;
  }

  static async create(mask: CfdMask, params: Partial<CfdSolverParams> = {}): Promise<WebGpuCfdSolver | null> {
    if (!WebGpuCfdSolver.isSupported()) return null;
    try {
      const adapter = await navigator.gpu.requestAdapter();
      if (!adapter) return null;
      const device = await adapter.requestDevice();
      const module = device.createShaderModule({ code: WGSL });
      const info = await module.getCompilationInfo();
      if (info.messages.some((m) => m.type === 'error')) {
        console.warn('WebGPU shader compilation failed', info.messages);
        device.destroy();
        return null;
      }
      const pipeline = device.createComputePipeline({
        layout: 'auto',
        compute: { module, entryPoint: 'main' },
      });
      return new WebGpuCfdSolver(mask, { ...DEFAULT_CFD_PARAMS, ...params }, device, pipeline);
    } catch (err) {
      console.warn('WebGPU init failed, falling back to CPU worker', err);
      return null;
    }
  }

  private constructor(mask: CfdMask, params: CfdSolverParams, device: GPUDevice, pipeline: GPUComputePipeline) {
    this.mask = mask;
    this.cols = mask.cols;
    this.rows = mask.rows;
    this.n = mask.cols * mask.rows;
    this.params = params;
    this.device = device;
    this.pipeline = pipeline;
    const n = this.n;

    const makeStorage = (floats: number, withCopySrc = false): GPUBuffer =>
      device.createBuffer({
        size: Math.max(16, floats * 4),
        usage:
          GPUBufferUsage.STORAGE |
          GPUBufferUsage.COPY_DST |
          (withCopySrc ? GPUBufferUsage.COPY_SRC : 0),
      });

    this.fA = makeStorage(n * 9);
    this.fB = makeStorage(n * 9);
    this.gA = makeStorage(n * 5);
    this.gB = makeStorage(n * 5);
    this.props = makeStorage(n * PROPS_STRIDE);
    this.macro = makeStorage(n * 4, true);
    this.uniform = device.createBuffer({ size: 32, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
    this.staging = device.createBuffer({
      size: Math.max(16, n * 4 * 4),
      usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST,
    });

    // Initial populations: rest equilibrium rho=1, theta=0
    const fInit = new Float32Array(n * 9);
    const w9 = [4 / 9, 1 / 9, 1 / 9, 1 / 9, 1 / 9, 1 / 36, 1 / 36, 1 / 36, 1 / 36];
    for (let i = 0; i < n; i++) {
      for (let k = 0; k < 9; k++) fInit[i * 9 + k] = w9[k];
    }
    device.queue.writeBuffer(this.fA, 0, fInit);
    device.queue.writeBuffer(this.fB, 0, fInit);
    device.queue.writeBuffer(this.gA, 0, new Float32Array(n * 5));
    device.queue.writeBuffer(this.gB, 0, new Float32Array(n * 5));

    // Pack per-cell properties
    const propData = new Float32Array(n * PROPS_STRIDE);
    for (let i = 0; i < n; i++) {
      const off = i * PROPS_STRIDE;
      propData[off] = mask.solid[i];
      propData[off + 1] = mask.open[i];
      propData[off + 2] = mask.fanUx[i];
      propData[off + 3] = mask.fanUy[i];
      propData[off + 4] = mask.fanK[i];
      propData[off + 5] = mask.dragX[i];
      propData[off + 6] = mask.dragY[i];
      propData[off + 7] = mask.heat[i];
      propData[off + 8] = mask.cool[i];
    }
    device.queue.writeBuffer(this.props, 0, propData);

    const uni = new Float32Array([params.tauF, 1 / params.tauF, 1 / params.tauT, params.buoyancy, params.uMax, this.cols, this.rows, 0]);
    device.queue.writeBuffer(this.uniform, 0, uni);

    const layout = pipeline.getBindGroupLayout(0);
    const makeBind = (fin: GPUBuffer, fout: GPUBuffer, gin: GPUBuffer, gout: GPUBuffer): GPUBindGroup =>
      device.createBindGroup({
        layout,
        entries: [
          { binding: 0, resource: { buffer: this.uniform } },
          { binding: 1, resource: { buffer: fin } },
          { binding: 2, resource: { buffer: fout } },
          { binding: 3, resource: { buffer: gin } },
          { binding: 4, resource: { buffer: gout } },
          { binding: 5, resource: { buffer: this.props } },
          { binding: 6, resource: { buffer: this.macro } },
        ],
      });
    this.bindA = makeBind(this.fA, this.fB, this.gA, this.gB);
    this.bindB = makeBind(this.fB, this.fA, this.gB, this.gA);
  }

  /** Run `count` LBM steps (encoded into one command submission). */
  runSteps(count: number): void {
    if (this.destroyed || count <= 0) return;
    const encoder = this.device.createCommandEncoder();
    const wgX = Math.ceil(this.cols / 8);
    const wgY = Math.ceil(this.rows / 8);
    for (let s = 0; s < count; s++) {
      const pass = encoder.beginComputePass();
      pass.setPipeline(this.pipeline);
      pass.setBindGroup(0, this.parity === 0 ? this.bindA : this.bindB);
      pass.dispatchWorkgroups(wgX, wgY);
      pass.end();
      this.parity ^= 1;
    }
    this.device.queue.submit([encoder.finish()]);
    this.steps += count;
  }

  /** Read back the macroscopic fields (ux, uy, theta, rho). */
  async readMacro(): Promise<WebGpuMacro | null> {
    if (this.destroyed) return null;
    const size = this.n * 4 * 4;
    const encoder = this.device.createCommandEncoder();
    encoder.copyBufferToBuffer(this.macro, 0, this.staging, 0, size);
    this.device.queue.submit([encoder.finish()]);
    await this.staging.mapAsync(GPUMapMode.READ);
    const mapped = this.staging.getMappedRange();
    const data = new Float32Array(mapped.slice(0));
    this.staging.unmap();
    const ux = new Float32Array(this.n);
    const uy = new Float32Array(this.n);
    const theta = new Float32Array(this.n);
    const rho = new Float32Array(this.n);
    for (let i = 0; i < this.n; i++) {
      ux[i] = data[i * 4];
      uy[i] = data[i * 4 + 1];
      theta[i] = data[i * 4 + 2];
      rho[i] = data[i * 4 + 3];
    }
    return { ux, uy, theta, rho };
  }

  destroy(): void {
    if (this.destroyed) return;
    this.destroyed = true;
    try {
      for (const b of [this.fA, this.fB, this.gA, this.gB, this.props, this.macro, this.staging, this.uniform]) b.destroy();
      this.device.destroy();
    } catch {
      /* ignore */
    }
  }
}
