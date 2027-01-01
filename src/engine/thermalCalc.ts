import type {
  AioCooler,
  Cooler,
  Cpu,
  Diagnostic,
  DustLevel,
  FanCalc,
  FanModel,
  FanState,
  FanZone,
  Gpu,
  MountOption,
  PcCase,
  PressureState,
  Psu,
  RadiatorZone,
  SimConfig,
  ThermalResult,
  LocalFlow,
} from '../types/hardware';
import { evaluateRadiatorMounts, getMountOption, pickDefaultMountZone } from './compatibility';
import {getFan} from '../data';
import { operatingPoint,resolveFan,speed } from './operatingPoint';
import { rearOutlet } from './rear';
import { psuVentsIntoCase } from './geometry';

/**
 * Zone thermal-balance, pressure, dust and rule-based diagnostic engine.
 *
 * Final temperature formulas (fixed by spec):
 *   T_GPU = min(tj_max, T_amb + dT_gpu_intake + base_temp_offset_c + P_GPU * cooler_resistance_c_per_w)
 *   T_CPU = min(tj_max, T_amb + dT_cpu_intake + base_hotspot_offset_c
 *                + P_CPU * (die_to_ihs_resistance_c_per_w + cooler.thermal_resistance_c_per_w))
 *
 * Air heat model (v2 — zonal + heat retention):
 *   - The case air is split into 4 stacked zones: bottom → gpu → cpu → top.
 *   - Each zone has its own heat sources (GPU heat split between GPU zone and the CPU zone above it,
 *     CPU heat for air coolers / intake radiators), advective flows from fans and a 1-D upward
 *     advection chain (a signed flow across each boundary derived from mass continuity), plus
 *     symmetric turbulent mixing between adjacent zones and a small passive ambient leak.
 *   - Hot air therefore pools in the top zone and is carried back down when lower zones exhaust
 *     harder than they are supplied — the top exhaust radiator literally breathes top-zone air.
 *   - A rule-based heat-retention / recirculation ratio ρ (top-panel intake blowing down +
 *     low-exchange stagnation) applies a closed-loop gain 1/(1−ρ) on the intake temperature rises.
 */

/**
 * Platform baseline DC load (motherboard, RAM, storage, case fans & pump) added on top of CPU + GPU
 * power when estimating the PSU's DC load, AC input and waste heat.
 */
export const PSU_BASE_LOAD_W = 40;

/** Volumetric heat capacity of air: 1 CFM ≈ 0.0004719 m³/s × 1206 J/(m³·K) ≈ 0.569 W/K. */
export const AIR_HEAT_CAPACITY_W_PER_CFM_K = 0.569;

/** Pressure is "balanced" when |intake − exhaust| / max(...) ≤ 8 %. */
export const PRESSURE_BALANCED_BAND = 0.08;

/** Passive ambient leak per zone (CFM) so the zone network stays solvable with no fans. */
export const PASSIVE_AMBIENT_CFM = 3;

/** Heat-retention rule constants. */
export const RETENTION_TOP_INTAKE_WEIGHT = 0.8;
export const RETENTION_STAGNATION_WEIGHT = 0.08;
export const RETENTION_STAGNATION_REF_CFM = 110;
export const RETENTION_MAX = 0.35;

/** Estimated RAM temperature thresholds (°C). */
export const RAM_WARN_TEMP_C = 60;
export const RAM_DANGER_TEMP_C = 72;

/**
 * External exhaust recirculation ("hot air blown out and sucked straight back in"):
 * an exhaust fan and an intake fan close together on the outside of the case exchange air.
 * - Same-panel vents: weight ramps from 1 at ≤ RECIRC_SAME_CORE_MM to 0 at ≥ RECIRC_SAME_REACH_MM.
 * - Around an in-plane corner (top/bottom/front/rear panels only): same idea with a longer ramp
 *   scaled by RECIRC_CORNER_FACTOR, because the plume has to turn the corner.
 * - Side-panel (z-plane) vents never pair across panels: the 2D slice does not model the outside
 *   of the side panel. Opposite faces (front↔rear, top↔bottom) are far too apart to recirculate.
 */
export const RECIRC_SAME_REACH_MM = 160;
export const RECIRC_SAME_CORE_MM = 85;
export const RECIRC_CORNER_REACH_MM = 160;
export const RECIRC_CORNER_CORE_MM = 90;
export const RECIRC_CORNER_FACTOR = 0.7;
/** At most this share of an intake fan's air can be recirculated exhaust, and the rise is capped. */
export const RECIRC_MAX_INTAKE_SHARE = 0.65;
export const RECIRC_MAX_RISE_C = 12;
/** Intake-air temperature-rise thresholds (°C) for the exhaust-recirculation diagnostic. */
export const EXHAUST_RECIRC_WARN_C = 0.4;
export const EXHAUST_RECIRC_DANGER_C = 2.5;

const OPPOSITE_FAN_ZONES: ReadonlyArray<readonly [FanZone, FanZone]> = [
  ['front', 'rear'],
  ['top', 'bottom'],
];

/**
 * Geometric coupling weight (0–1) for an exhaust vent and an intake vent. 0 means the two
 * openings are too far apart (or on faces that cannot share outside air).
 */
export function exhaustRecircWeight(
  exhaust: { zone: FanZone; pos: { x: number; y: number } },
  intake: { zone: FanZone; pos: { x: number; y: number } },
  aspect: number,
  heightMm: number,
): number {
  const sameZone = exhaust.zone === intake.zone;
  if (!sameZone) {
    if (exhaust.zone === 'side' || intake.zone === 'side') return 0;
    if (OPPOSITE_FAN_ZONES.some(([a, b]) => (exhaust.zone === a && intake.zone === b) || (exhaust.zone === b && intake.zone === a))) {
      return 0;
    }
  }
  const dx = (exhaust.pos.x - intake.pos.x) * aspect * heightMm;
  const dy = (exhaust.pos.y - intake.pos.y) * heightMm;
  const d = Math.hypot(dx, dy);
  if (sameZone) {
    return clamp((RECIRC_SAME_REACH_MM - d) / (RECIRC_SAME_REACH_MM - RECIRC_SAME_CORE_MM), 0, 1);
  }
  return RECIRC_CORNER_FACTOR * clamp((RECIRC_CORNER_REACH_MM - d) / (RECIRC_CORNER_REACH_MM - RECIRC_CORNER_CORE_MM), 0, 1);
}

const clamp = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v));
const round1 = (v: number): number => Math.round(v * 10) / 10;
const round0 = (v: number): number => Math.round(v);

// Zone indices: stacked bottom (0) → top (3)
const Z_BOTTOM = 0;
const Z_GPU = 1;
const Z_CPU = 2;
const Z_TOP = 3;

/** Map a fan slot to the air zone it blows into / draws from. */
export function fanSlotZone(zone: FanZone, posY: number): number {
  switch (zone) {
    case 'bottom':
      return Z_BOTTOM;
    case 'top':
      return Z_TOP;
    case 'rear':
      return Z_CPU;
    case 'side':
    case 'front':
      return posY >= 0.62 ? Z_GPU : Z_CPU;
    default:
      return Z_CPU;
  }
}

/** Solve a small dense linear system A x = b (Gaussian elimination with partial pivoting). */
function solveLinear(A: number[][], b: number[]): number[] {
  const n = b.length;
  const M = A.map((row, i) => [...row, b[i]]);
  for (let col = 0; col < n; col++) {
    let pivot = col;
    for (let r = col + 1; r < n; r++) {
      if (Math.abs(M[r][col]) > Math.abs(M[pivot][col])) pivot = r;
    }
    if (Math.abs(M[pivot][col]) < 1e-12) continue;
    if (pivot !== col) {
      const tmp = M[col];
      M[col] = M[pivot];
      M[pivot] = tmp;
    }
    const p = M[col][col];
    for (let c = col; c <= n; c++) M[col][c] /= p;
    for (let r = 0; r < n; r++) {
      if (r === col) continue;
      const factor = M[r][col];
      if (factor === 0) continue;
      for (let c = col; c <= n; c++) M[r][c] -= factor * M[col][c];
    }
  }
  return M.map((row) => row[n]);
}

export interface ThermalInput {
  pcCase: PcCase;
  cpu: Cpu;
  gpu: Gpu;
  cooler: Cooler;
  config: SimConfig;
  /** Selected case fan model (null / omitted = each case fan slot keeps its own rated CFM). */
  fanModel?: FanModel | null;
  /** Selected power supply (omitted = no PSU waste heat, e.g. legacy focused tests). */
  psu?: Psu | null;
}

interface ShortCircuitGroup {
  zone: string;
  wasted: number;
}

export function computeThermal(input: ThermalInput, local?: LocalFlow): ThermalResult {
  const {cpu,gpu,config:c}=input;
  const requestedCpu=c.cpuW??cpu.power_w[c.load], requestedGpu=c.gpuW??gpu.power_w[c.load];
  let cpuW=requestedCpu,gpuW=requestedGpu;
  let t=solve(input,local,cpuW,gpuW);
  const initial=t;
  // Fixed-load steady state with bounded power feedback. Re-solve the PSU,
  // exhaust and zones after every power adjustment, not just the readout.
  for(let n=0;n<12;n++){
    const dc=t.cpu_temp_raw_c-cpu.thermal_spec.tj_max_c;
    const dg=t.gpu_temp_raw_c-gpu.thermal_spec.tj_max_c;
    if((cpuW===requestedCpu?dc<=0:Math.abs(dc)<0.02)&&(gpuW===requestedGpu?dg<=0:Math.abs(dg)<0.02))break;
    const adjust=(w:number,target:number,d:number,temp:number)=>
      clamp(w*(1-0.82*d/Math.max(1,temp-c.ambientC)),0,target);
    cpuW=adjust(cpuW,requestedCpu,dc,t.cpu_temp_raw_c);
    gpuW=adjust(gpuW,requestedGpu,dg,t.gpu_temp_raw_c);
    t=solve(input,local,cpuW,gpuW);
  }
  t.physics.requestedCpu=requestedCpu;t.physics.requestedGpu=requestedGpu;
  t.cpu_temp_raw_c=initial.cpu_temp_raw_c;t.gpu_temp_raw_c=initial.gpu_temp_raw_c;
  return t;
}

function solve(input:ThermalInput,local:LocalFlow|undefined,powerCpu:number,powerGpu:number):ThermalResult {
  const { pcCase, cpu, gpu, cooler, config, fanModel } = input;
  const tower=speed(config.towerPct??80);
  const pump=config.pumpPct===0?0:Math.max(.25,(config.pumpPct??100)/100);
  const gpuSpeed=config.gpuPct===undefined?(powerGpu<=35&&config.ambientC<32?0:clamp(.32+.48*powerGpu/gpu.power_w.stress,.32,1)):speed(config.gpuPct);
  const outlet=rearOutlet(pcCase,gpu,config,powerGpu,gpuSpeed);
  // 1. Resolve AIO binding (glass-top mode may disable the top position)
  // -------------------------------------------------------------------------
  let boundOption: MountOption | null = null;
  if (cooler.type === 'aio') {
    const options = evaluateRadiatorMounts(pcCase, cooler, config.topGlass);
    let option = getMountOption(options, config.aioZone);
    if (!option || !option.available) {
      option = getMountOption(options, pickDefaultMountZone(options, cooler));
    }
    boundOption = option && option.available ? option : null;
  }
  const boundSlotIds: string[] = boundOption ? boundOption.bound_slot_ids : [];
  const boundSet = new Set(boundSlotIds);
  const boundCount = Math.max(1, boundSlotIds.length);
  const aioTotalCfm = cooler.type === 'aio' ? cooler.cooling_spec.max_cfm_total : 0;
  const aioFinImpedance = cooler.type === 'aio' ? cooler.radiator_spec.fin_impedance : 0;

  // -------------------------------------------------------------------------
  // 2. Per-slot effective CFM
  //    CFM_eff = max_cfm * (rpm_pct / 100) * (1 - panel_impedance) [* (1 - fin_impedance)]
  // -------------------------------------------------------------------------
  const fans: FanCalc[] = pcCase.fan_slots.map((slot) => {
    const disabled = config.topGlass && slot.zone === 'top';

    if (disabled) {
      return {
        slot,
        state: 'none',
        rpm_pct: 0,
        effective_cfm: 0,
        max_cfm: slot.max_cfm,
        is_radiator: false,
        disabled: true,
        panel_impedance: slot.panel_impedance,
        fin_impedance: 0,
      };
    }

    if (boundOption && boundSet.has(slot.id)) {
      // Radiator-bound slot: follows the AIO fan mode & RPM. Its own slot CFM is
      // replaced by a share of cooler.cooling_spec.max_cfm_total (counted once).
      const rpm = clamp(config.aioRpmPct, 0, 100);
      const index=boundSlotIds.indexOf(slot.id)+1;
      const choice=config.slotFans?.['rad_'+index];
      const model=choice?getFan(choice):undefined;
      const size=cooler.cooling_spec.fan_size_mm;
      const replacement=model?.size_mm===size?model:null;
      const state: FanState = choice==='none'?'none':config.aioFanMode;
      const maxCfm = replacement?.airflow_cfm??aioTotalCfm / boundCount;
      const cfm = 0; // Filled by the shared pressure solve below.
      return {
        slot:{...slot,size_mm:size,override:replacement},
        state,
        rpm_pct: state==='none'?0:rpm,
        effective_cfm: cfm,
        max_cfm: maxCfm,
        is_radiator: true,radIndex:index,
        disabled: false,
        panel_impedance: slot.panel_impedance,
        fin_impedance: aioFinImpedance,
      };
    }

    const setting = config.fans[slot.id];
    const state: FanState = setting ? setting.state : slot.default_state;
    const storedRpm = setting ? setting.rpm_pct : slot.default_rpm_pct;
    const rpm = state === 'none' ? 0 : clamp(storedRpm, 0, 100);
    const ratedCfm = resolveFan(slot,fanModel)?.airflow_cfm??slot.max_cfm;
    const cfm = 0;
    return {
      slot,
      state,
      rpm_pct: rpm,
      effective_cfm: cfm,
      max_cfm: ratedCfm,
      is_radiator: false,
      disabled: false,
      panel_impedance: slot.panel_impedance,
      fin_impedance: 0,
    };
  });

  const op=operatingPoint(fans,outlet.cfm,fanModel);
  let totalIntake = 0;
  let totalExhaust = 0;
  let radiatorCfm = 0;
  let topIntakeCfm = 0;
  for (const f of fans) {
    if (f.disabled) continue;
    if (f.is_radiator) radiatorCfm += f.effective_cfm;
    if (f.state === 'intake') {
      totalIntake += f.effective_cfm;
      if (f.slot.zone === 'top') topIntakeCfm += f.effective_cfm;
    } else if (f.state === 'exhaust') {
      totalExhaust += f.effective_cfm;
    }
  }

  // -------------------------------------------------------------------------
  // 3. Pressure state
  // -------------------------------------------------------------------------

  const fanExhaust=totalExhaust;
  totalExhaust+=outlet.cfm;
  const pressureDelta = totalIntake - totalExhaust;
  let pressure: PressureState = 'none';
  let pressurePct = 0;
  if (totalIntake > 0.01 || totalExhaust > 0.01) {
    const ratio = pressureDelta / Math.max(totalIntake, totalExhaust, 0.001);
    pressurePct = Math.abs(ratio) * 100;
    if (Math.abs(ratio) <= PRESSURE_BALANCED_BAND) pressure = 'balanced';
    else pressure = ratio > 0 ? 'positive' : 'negative';
  }

  // -------------------------------------------------------------------------
  // 4. Airflow derating: short circuits, rear collision, side collision, top steal
  // -------------------------------------------------------------------------
  const active = fans.filter((f) => !f.disabled && f.state !== 'none' && f.effective_cfm > 0.01);
  const aspect = pcCase.dimensions_mm.depth / pcCase.dimensions_mm.height;

  // 4a. Adjacent intake/exhaust pairs in the same zone waste ~50% of the smaller fan.
  let wastedCfm = 0;
  const shortGroups: ShortCircuitGroup[] = [];
  const zones = Array.from(new Set(active.map((f) => f.slot.zone)));
  for (const zone of zones) {
    const group = active.filter((f) => f.slot.zone === zone);
    if (group.length < 2) continue;
    const xs = group.map((f) => f.slot.pos.x * aspect);
    const ys = group.map((f) => f.slot.pos.y);
    const spreadX = Math.max(...xs) - Math.min(...xs);
    const spreadY = Math.max(...ys) - Math.min(...ys);
    const sorted = [...group].sort((a, b) =>
      spreadX >= spreadY
        ? a.slot.pos.x * aspect - b.slot.pos.x * aspect
        : a.slot.pos.y - b.slot.pos.y,
    );
    let zoneWaste = 0;
    for (let i = 0; i < sorted.length - 1; i++) {
      const a = sorted[i];
      const b = sorted[i + 1];
      const opposite =
        (a.state === 'intake' && b.state === 'exhaust') ||
        (a.state === 'exhaust' && b.state === 'intake');
      if (opposite) zoneWaste += 0.5 * Math.min(a.effective_cfm, b.effective_cfm);
    }
    if (zoneWaste > 0.01) {
      wastedCfm += zoneWaste;
      shortGroups.push({ zone, wasted: round1(zoneWaste) });
    }
  }
  const pShort = Math.min(0.35, wastedCfm / Math.max(totalIntake, totalExhaust, 1));

  const isAir = cooler.type === 'air';
  const isAio = cooler.type === 'aio';
  const airR2L = isAir && config.airDirection === 'right_to_left';
  const airL2R = isAir && config.airDirection === 'left_to_right';

  // 4b. Rear intake blowing against a right → left tower exhaust.
  let rearIntakeCfm = 0;
  let pRear = 0;
  if (airR2L) {
    const rearIntakes = active.filter((f) => f.slot.zone === 'rear' && f.state === 'intake');
    for (const f of rearIntakes) {
      rearIntakeCfm += f.effective_cfm;
      pRear += 0.12 * (f.rpm_pct / 100);
    }
    pRear = Math.min(0.24, pRear);
  }

  // Estimate coupling from the rear fan axis to the tower's intake/exhaust.
  const rearFans=active.filter(f=>f.slot.zone==='rear');
  const alignment=(f:FanCalc)=>1/(1+Math.pow((f.slot.pos.y-pcCase.layout.cpu_socket_xy.y)*pcCase.dimensions_mm.height/f.slot.size_mm,2));
  const rearFlow=(direction:'intake'|'exhaust')=>rearFans.reduce((sum,f)=>sum+(f.state===direction?f.effective_cfm*alignment(f):0),0);
  // Tower fans in series share flow and add static pressure.
  const series=cooler.type==='air'?Math.max(1,cooler.cooling_spec.fan_count):1;
  const towerFlow=Math.max(1,cooler.cooling_spec.max_cfm_total/series*tower*Math.sqrt(series/(series+0.6)));
  const competition=tower>0&&airL2R?Math.min(1,rearFlow('exhaust')/towerFlow):0;
  const feed=tower>0&&airL2R?Math.min(0.75,rearFlow('intake')/towerFlow):0;
  const extraction=tower>0&&airR2L?Math.min(1,rearFlow('exhaust')/towerFlow):0;
  // 4c. Left → right tower exhaust blowing against side (or horizontal front) intake fans.
  let sideIntakeCfm = 0;
  let pSide = 0;
  if (airL2R) {
    const opposingIntakes = active.filter(
      (f) =>
        f.state === 'intake' &&
        (f.slot.zone === 'side' || (f.slot.zone === 'front' && f.slot.axis === 'horizontal')),
    );
    for (const f of opposingIntakes) sideIntakeCfm += f.effective_cfm;
    pSide = totalIntake > 0 ? Math.min(0.15, 0.15 * (sideIntakeCfm / totalIntake)) : 0;
  }

  // 4d. Top-front exhaust stealing the cool intake stream of a right → left tower.
  let topStealCfm = 0;
  let pTop = 0;
  if (airR2L) {
    const socketX = pcCase.layout.cpu_socket_xy.x;
    const stealers = active.filter(
      (f) => f.slot.zone === 'top' && f.state === 'exhaust' && f.slot.pos.x > socketX + 0.05,
    );
    for (const f of stealers) topStealCfm += f.effective_cfm;
    pTop = totalIntake > 0 ? Math.min(0.18, 0.18 * (topStealCfm / totalIntake)) : 0;
  }

  const derate = clamp(1 - pShort - pRear - pSide - pTop - 0.12*competition, 0.3, 1);
  const effectiveExchange = ((totalIntake + fanExhaust) * derate + outlet.cfm) / 2;

  // -------------------------------------------------------------------------
  // 4e. Dust ingress estimate (0–100): unfiltered air pulled in through gaps
  //     by negative pressure. Positive pressure pushes air out → low dust.
  // -------------------------------------------------------------------------
  const gapLeakCfm = Math.max(0, totalExhaust - totalIntake);
  let dustIndex = 15;
  if (totalIntake > 0.01 || totalExhaust > 0.01) {
    const negRatio = gapLeakCfm / Math.max(totalIntake, totalExhaust, 0.001); // 0..1
    const flowFactor = Math.min(1, gapLeakCfm / 60);
    const raw =
      8 +
      Math.pow(negRatio, 0.85) * 80 * (0.35 + 0.65 * flowFactor) +
      (totalIntake < 0.5 && totalExhaust > 0.5 ? 6 : 0);
    dustIndex = Math.round(clamp(raw, 0, 100));
  }
  const dustLevel: DustLevel = dustIndex >= 60 ? 'high' : dustIndex >= 30 ? 'moderate' : 'low';

  // -------------------------------------------------------------------------
  // 5. Heat retention / recirculation ratio ρ (top-down intake + stagnation)
  // -------------------------------------------------------------------------
  const topDownShare = totalIntake > 0.01 ? topIntakeCfm / totalIntake : 0;
  const rTop = RETENTION_TOP_INTAKE_WEIGHT * topDownShare;
  const stagnation = clamp(1 - effectiveExchange / RETENTION_STAGNATION_REF_CFM, 0, 1);
  const rStagnation = RETENTION_STAGNATION_WEIGHT * stagnation;
  const rho = Math.min(RETENTION_MAX, rTop + rStagnation);
  const retentionGain = 1 / (1 - rho);

  // -------------------------------------------------------------------------
  // 6. Zonal heat balance (bottom → gpu → cpu → top)
  // -------------------------------------------------------------------------

  const ambient = config.ambientC;

  // Keep total waste heat separate from the portion that reaches the main chamber.
  //   DC load  = CPU + GPU + platform baseline (PSU_BASE_LOAD_W)
  //   AC input = DC load / efficiency
  //   heat     = AC input − DC load = DC load × (1 / efficiency − 1)
  const psu = input.psu ?? null;
  const psuWattageW = psu ? psu.wattage_w : 0;
  const psuEff = psu ? clamp(psu.efficiency_pct, 50, 100) / 100 : 1;
  // Partition the existing board allowance, without counting it twice.
  const vrm=PSU_BASE_LOAD_W*.5, ram=PSU_BASE_LOAD_W*.3, ssd=PSU_BASE_LOAD_W*.2;
  const psuDcLoadW = psu ? powerCpu + powerGpu + vrm+ram+ssd : 0;
  const psuInputW = psu ? psuDcLoadW / psuEff : 0;
  const psuHeatW = psu ? Math.max(0, psuInputW - psuDcLoadW) : 0;
  const psuCaseHeatW = psuVentsIntoCase(pcCase.layout.psu_mount) ? psuHeatW : 0;
  const psuLoadPct = psu && psuWattageW > 0 ? (psuDcLoadW / psuWattageW) * 100 : 0;

  const aioExhaust = isAio && config.aioFanMode === 'exhaust' && boundOption !== null;
  const aioIntake = isAio && config.aioFanMode === 'intake' && boundOption !== null;
  const aioZone: RadiatorZone | null = boundOption ? boundOption.zone : null;

  // Derated advective flows per zone (CFM)
  const zIn = [0, 0, 0, 0];
  const zOut = [0, 0, 0, 0];
  for (const f of fans) {
    if (f.disabled || f.state === 'none' || f.effective_cfm <= 0.01) continue;
    const z = fanSlotZone(f.slot.zone, f.slot.pos.y);
    const flow = f.effective_cfm * derate;
    if (f.state === 'intake') zIn[z] += flow;
    else zOut[z] += flow;
  }

  zOut[Z_GPU]+=outlet.cfm;
  // Laminar/turbulent mixing between adjacent zones (CFM); grows with airflow.
  const mixingK = 20 + 0.11 * effectiveExchange;

  // Zone that receives CPU waste heat when a radiator works in intake mode
  const boundFanSlots = boundSet.size > 0 ? pcCase.fan_slots.filter((s) => boundSet.has(s.id)) : [];
  const radiatorZoneIdx = boundFanSlots.length > 0 ? fanSlotZone(boundFanSlots[0].zone, boundFanSlots[0].pos.y) : Z_TOP;

  const gpuAirHeat = outlet.internalW;
  const gpuFtFrac = outlet.up;
  const boundFans = fans.filter((f) => f.is_radiator);
  const boundFansCfm = boundFans.reduce((sum, f) => sum + f.effective_cfm, 0);

  const airCapacity=AIR_HEAT_CAPACITY_W_PER_CFM_K*radiatorCfm;
  // Passive convection competes with forced transfer as the fan stalls.
  const forced=airCapacity/(airCapacity+4);
  const radiatorOut=aioExhaust?powerCpu*forced:0;
  const buildZoneHeat = (includeGpuPlume: boolean, includeCpuToAir: boolean): number[] => {
    const q = [0, 0, 0, 0];
    // Front-mounted units modeled here vent upwards into the main chamber.
    q[Z_TOP] += psuCaseHeatW;
    q[Z_CPU]+=vrm+ram;
    q[Z_GPU]+=ssd;
    // GPU: flow-through share rises into the CPU zone above the card; the rest heats the GPU zone.
    if (includeGpuPlume) q[Z_CPU] += gpuAirHeat * gpuFtFrac;
    q[Z_GPU] += gpuAirHeat * (1 - gpuFtFrac);
    if (includeCpuToAir) {
      if (isAir) {
        q[Z_CPU] += powerCpu;
      } else if (boundOption) {
        if (aioIntake) {
          // Intake radiator(s) dump CPU heat into the zone(s) they blow into, in proportion to airflow.
          if (boundFansCfm > 0.01) {
            for (const f of boundFans) {
              q[fanSlotZone(f.slot.zone, f.slot.pos.y)] += (powerCpu * f.effective_cfm) / boundFansCfm;
            }
          } else {
            q[Z_CPU] += powerCpu;
          }
        }
        if(aioExhaust)q[radiatorZoneIdx]+=powerCpu-radiatorOut;
      } else {
        // Unbound AIO (pump block only): its heat stays inside the CPU zone.
        q[Z_CPU] += powerCpu;
      }
    }
    return q;
  };

  // -------------------------------------------------------------------------
  // 6b. External exhaust recirculation: hot air blown out of the case is pulled
  //     straight back in by nearby intake fans.
  //     - Each exhaust → intake vent pair has a geometric coupling weight w.
  //     - The intake fan's recirculated share is min(cap, Σ w·min(CFM_e, CFM_i)) / CFM_i.
  //     - Exhaust air temperature rise = source-zone rise (+ CPU heat carried by an exhaust radiator).
  //     - The warmed intake air is injected as extra heat into the zone that intake blows into.
  //     - Because exhaust temperatures depend on zone temperatures, the solve iterates.
  // -------------------------------------------------------------------------
  const activeIntakes = fans.filter((f) => !f.disabled && f.state === 'intake' && f.effective_cfm > 0.01);
  const activeExhausts = fans.filter((f) => !f.disabled && f.state === 'exhaust' && f.effective_cfm > 0.01);
  const recircPairs: Array<{ e: FanCalc; i: FanCalc; w: number }> = [];
  // A virtual exhaust participates in the external mixing solver only.
  // Its mass has already left Z_GPU, and the bracket heat is absent from gpuAirHeat.
  const pciId='GPU PCIe';
  if(outlet.cfm>0.01 && activeIntakes.length){
    const ref=activeIntakes[0];
    const e:FanCalc={...ref,state:'exhaust',is_radiator:false,effective_cfm:outlet.cfm,
      slot:{...ref.slot,id:pciId,zone:'rear',pos:{x:0,y:outlet.y}}};
    activeExhausts.push(e);
  }
  if (activeIntakes.length > 0 && activeExhausts.length > 0) {
    for (const e of activeExhausts) {
      for (const i of activeIntakes) {
        const dy=(outlet.y-i.slot.pos.y)*pcCase.dimensions_mm.height;
        const w = e.slot.id===pciId
          ? i.slot.zone==='rear' ? (0.32+0.45*outlet.restriction)*Math.exp(-Math.abs(dy)/(dy>=0?190:85)) : 0
          : exhaustRecircWeight(e.slot, i.slot, aspect, pcCase.dimensions_mm.height);
        if (w > 0.001) recircPairs.push({ e, i, w });
      }
    }
  }
  interface ExhaustRecircState {
    /** Extra heat injected into each zone from recirculated intake air (°C·CFM). */
    zoneHeat: number[];
    /** Temperature rise (°C) of each intake fan's incoming air caused by recirculated exhaust. */
    riseByIntake: Map<string, number>;
    /** Recirculated exhaust airflow (CFM) drawn in by each intake fan. */
    cfmByIntake: Map<string, number>;
    pairs: ThermalResult['exhaust_recirc_pairs'];
  }
  const computeExhaustRecirc = (tauNow: number[]): ExhaustRecircState => {
    const zoneHeat = [0, 0, 0, 0];
    const riseByIntake = new Map<string, number>();
    const cfmByIntake = new Map<string, number>();
    const pairs: ThermalResult['exhaust_recirc_pairs'] = [];
    if (recircPairs.length === 0) return { zoneHeat, riseByIntake, cfmByIntake, pairs };

    // Temperature rise of the air each exhaust fan throws out (above ambient).
    const exhaustRise = new Map<string, number>();
    for (const e of activeExhausts) {
      const ze = fanSlotZone(e.slot.zone, e.slot.pos.y);
      let rise = e.slot.id===pciId ? tauNow[Z_GPU]+outlet.rearW/(outlet.cfm*AIR_HEAT_CAPACITY_W_PER_CFM_K) : tauNow[ze];
      if (e.is_radiator && aioExhaust && radiatorCfm > 0.01) {
        // An exhaust radiator adds the CPU heat it removes to the air leaving the case.
        rise += radiatorOut / airCapacity;
      }
      exhaustRise.set(e.slot.id, Math.max(0, rise));
    }

    const byIntake = new Map<string, Array<{ e: FanCalc; i: FanCalc; w: number }>>();
    for (const p of recircPairs) {
      const list = byIntake.get(p.i.slot.id) ?? [];
      list.push(p);
      byIntake.set(p.i.slot.id, list);
    }
    // Bound each exhaust's summed contributions to its available volume.
    const demand=new Map<FanCalc,number>();
    for(const {e,i,w} of recircPairs)demand.set(e,(demand.get(e)??0)+w*Math.min(e.effective_cfm,i.effective_cfm));
    const portion=(e:FanCalc,i:FanCalc,w:number)=>w*Math.min(e.effective_cfm,i.effective_cfm)*Math.min(1,e.effective_cfm/(demand.get(e)??Infinity));
    for (const i of activeIntakes) {
      const list = byIntake.get(i.slot.id);
      if (!list || list.length === 0) continue;
      let qSum = 0;
      let qRiseSum = 0;
      for (const { e, w } of list) {
        const q = portion(e,i,w);
        qSum += q;
        qRiseSum += q * (exhaustRise.get(e.slot.id) ?? 0);
      }
      if (qSum <= 1e-9) continue;
      const recircCfm = Math.min(RECIRC_MAX_INTAKE_SHARE * i.effective_cfm, qSum);
      const share = recircCfm / i.effective_cfm;
      const rise = Math.min(RECIRC_MAX_RISE_C, share * (qRiseSum / qSum));
      if (rise <= 1e-9) continue;
      riseByIntake.set(i.slot.id, rise);
      cfmByIntake.set(i.slot.id, recircCfm);
      zoneHeat[fanSlotZone(i.slot.zone, i.slot.pos.y)] += i.effective_cfm * derate * rise;
      for (const { e, w } of list) {
        const eRise = exhaustRise.get(e.slot.id) ?? 0;
        pairs.push({
          exhaust_slot_id: e.slot.id,
          intake_slot_id: i.slot.id,
          weight: w,
          exhaust_rise_c: eRise,
          intake_rise_c: rise * portion(e,i,w)*eRise/qRiseSum,
        });
      }
    }
    // Strongest coupling first (weight × exhaust temperature rise).
    pairs.sort((a, b) => b.weight * b.exhaust_rise_c - a.weight * a.exhaust_rise_c || b.weight - a.weight);
    return { zoneHeat, riseByIntake, cfmByIntake, pairs };
  };

  const solveZones = (q: number[], extraHeat: number[] = [0, 0, 0, 0]): number[] => {
    // Signed upward flow across each boundary: f[0] bottom→gpu, f[1] gpu→cpu, f[2] cpu→top,
    // f[3] top↔outside (positive = leaks out, negative = ambient leak-in).
    const f = [0, 0, 0, 0];
    let acc = 0;
    for (let i = 0; i < 4; i++) {
      acc += zIn[i] - zOut[i];
      f[i] = acc;
    }
    const A = [
      [0, 0, 0, 0],
      [0, 0, 0, 0],
      [0, 0, 0, 0],
      [0, 0, 0, 0],
    ];
    for (let i = 0; i < 4; i++) {
      // Exhaust out + passive ambient exchange (keeps the system solvable with no fans)
      A[i][i] += zOut[i] + PASSIVE_AMBIENT_CFM;
      if (i > 0) {
        A[i][i] += mixingK;
        A[i][i - 1] -= mixingK;
      }
      if (i < 3) {
        A[i][i] += mixingK;
        A[i][i + 1] -= mixingK;
      }
    }
    for (let i = 0; i < 3; i++) {
      const flow = f[i];
      if (flow >= 0) {
        A[i][i] += flow;
        A[i + 1][i] -= flow;
      } else {
        const g = -flow;
        A[i + 1][i + 1] += g;
        A[i][i + 1] -= g;
      }
    }
    // Top intake jets blow downwards across the CPU zone: carry a share of the top zone's
    // heat (e.g. from an intake radiator) down into the CPU zone instead of only mixing.
    if (topIntakeCfm > 0.01) {
      const down = 0.35 * topIntakeCfm * derate;
      A[Z_TOP][Z_TOP] += down;
      A[Z_CPU][Z_TOP] -= down;
      // The jet continues downwards through the CPU zone into the GPU zone.
      const down2 = 0.22 * topIntakeCfm * derate;
      A[Z_CPU][Z_CPU] += down2;
      A[Z_GPU][Z_CPU] -= down2;
    }
    if (f[3] > 0) A[Z_TOP][Z_TOP] += f[3];
    const rhs = q.map((v, idx) => v / AIR_HEAT_CAPACITY_W_PER_CFM_K + extraHeat[idx]);
    const tau = solveLinear(A, rhs);
    return tau.map((v) => clamp(Number.isFinite(v) ? v : 0, 0, 90));
  };

  const baseZoneHeat = buildZoneHeat(true, true);
  // Fixed-point iteration: zone temperatures ↔ exhaust temperatures ↔ recirculated intake heat.
  let exhaustRecirc = computeExhaustRecirc([0, 0, 0, 0]);
  let tau = solveZones(baseZoneHeat, exhaustRecirc.zoneHeat);
  for (let iter = 0; iter < 4; iter++) {
    exhaustRecirc = computeExhaustRecirc(tau);
    tau = solveZones(baseZoneHeat, exhaustRecirc.zoneHeat);
  }
  // Decomposition runs reuse the converged recirculation heat so plume / CPU-dump deltas stay clean.
  const tauNoPlume = solveZones(buildZoneHeat(false, true), exhaustRecirc.zoneHeat);
  const tauNoCpu = solveZones(buildZoneHeat(true, false), exhaustRecirc.zoneHeat);
  const meanZoneRise = (tau[0] + tau[1] + tau[2] + tau[3]) / 4;
  const dTBulk = meanZoneRise;

  // ---- Exhaust recirculation summary numbers ----
  // Rise = the worst-affected intake fan; share = recirculated CFM over total intake CFM.
  let exhaustRecircCfm = 0;
  let exhaustRecircRise = 0;
  for (const i of activeIntakes) {
    exhaustRecircCfm += exhaustRecirc.cfmByIntake.get(i.slot.id) ?? 0;
    exhaustRecircRise = Math.max(exhaustRecircRise, exhaustRecirc.riseByIntake.get(i.slot.id) ?? 0);
  }
  const exhaustRecircShare = totalIntake > 0.01 ? Math.min(1, exhaustRecircCfm / totalIntake) : 0;

  // Intake radiators pull outside air through their bound fans; any recirculated share warms that intake air.
  let boundIntakeRecirc = 0;
  if (isAio && aioIntake && boundFans.length > 0) {
    let cfmSum = 0;
    let riseSum = 0;
    for (const f of boundFans) {
      if (f.state !== 'intake' || f.effective_cfm <= 0.01) continue;
      cfmSum += f.effective_cfm;
      riseSum += f.effective_cfm * (exhaustRecirc.riseByIntake.get(f.slot.id) ?? 0);
    }
    boundIntakeRecirc = cfmSum > 0.01 ? riseSum / cfmSum : 0;
  }

  const returned=[0,0,0,0];
  let intakeRise=0, pciRise=0;
  for(const i of activeIntakes){
    const pci=exhaustRecirc.pairs.find(p=>p.exhaust_slot_id===pciId&&p.intake_slot_id===i.slot.id)?.intake_rise_c??0;
    returned[fanSlotZone(i.slot.zone,i.slot.pos.y)]+=pci*i.effective_cfm*derate;
    if(i.slot.zone==='rear'){
      const weight=i.effective_cfm*alignment(i)/Math.max(0.01,rearFlow('intake'));
      intakeRise+=weight*(exhaustRecirc.riseByIntake.get(i.slot.id)??0);
      pciRise+=weight*pci;
    }
  }
  const returnedW=returned.reduce((a,b)=>a+b,0)*AIR_HEAT_CAPACITY_W_PER_CFM_K;
  const towerMix=1-feed+0.3*competition-0.08*extraction;
  const zoneDelta=returnedW>0?solveZones([0,0,0,0],returned):[0,0,0,0];
  const impactC=(isAir?towerMix*zoneDelta[Z_CPU]+feed*pciRise:aioIntake?0.005*zoneDelta.reduce((a,b)=>a+b,0):boundOption?zoneDelta[radiatorZoneIdx]:0.5*zoneDelta[Z_CPU])*retentionGain;
  // ---- Intake temperature rises (above ambient) from the solved zones ----
  let rawCpuIntake: number;
  if (isAir) {
    if (airR2L) {
      rawCpuIntake = towerMix*tau[Z_CPU];
    } else {
      // Left → right draws from the rear edge of the CPU zone. A rear intake feeds it fresh air directly.
      rawCpuIntake = towerMix*tau[Z_CPU]+feed*intakeRise;
    }
  } else if (aioIntake) {
    // External air pulled through the radiator → CPU intake ≈ ambient (+ any recirculated exhaust).
    rawCpuIntake = 0.02 * meanZoneRise + boundIntakeRecirc;
  } else if (!boundOption) {
    // No radiator mounted: pump block only.
    rawCpuIntake = 0.5 * tau[Z_CPU];
  } else {
    // Exhaust radiator breathes the air of the zone it is mounted in.
    rawCpuIntake = tau[radiatorZoneIdx];
  }
  const rawGpuIntake = tau[Z_GPU];

  // Same formula for the decomposition runs (GPU flow-through effect, CPU-dump effect)
  let rawCpuNoPlume: number;
  if (isAir) rawCpuNoPlume = towerMix*tauNoPlume[Z_CPU]+feed*intakeRise;
  else if (aioIntake) rawCpuNoPlume = 0.02 * ((tauNoPlume[0] + tauNoPlume[1] + tauNoPlume[2] + tauNoPlume[3]) / 4) + boundIntakeRecirc;
  else if (!boundOption) rawCpuNoPlume = 0.5 * tauNoPlume[Z_CPU];
  else rawCpuNoPlume = tauNoPlume[radiatorZoneIdx];

  // Scale dimensionless CFD anomalies by the available heat. No extra watts
  // enter solveZones, and external radiator intakes bypass internal pockets.
  const negRatio =
    totalExhaust > totalIntake ? (totalExhaust - totalIntake) / Math.max(totalExhaust, 0.001) : 0;
  // Weak forced supply amplifies only the measured hot anomaly, independently
  // of the existing bulk leakage penalty. See the paired panel test.
  const excess = (probe?: LocalFlow['cpu']) => probe
    ? Math.min(4, 0.45 * (1 + negRatio) * meanZoneRise * clamp(probe.stagnant + probe.returning, 0, 1)) : 0;
  // Front-fed towers and cards lose directed supply when restricted intakes
  // are replaced by leakage. Calibrate only the GPU response, not CPU.
  const frontLoss=active.reduce((n,f)=>n+(f.slot.zone==='front'&&f.state==='intake'?
    f.effective_cfm*f.panel_impedance:0),0)/Math.max(1,totalIntake);
  const supplyLoss=Math.min(10,negRatio*frontLoss*gpuAirHeat/
    (AIR_HEAT_CAPACITY_W_PER_CFM_K*Math.max(40,totalExhaust)));
  const cpuPocket = isAir || (boundOption && !aioIntake) ? excess(local?.cpu) : 0;
  const gpuPocket = excess(local?.gpu);
  const zonePlume = Math.max(0, rawCpuIntake - rawCpuNoPlume) * retentionGain;
  // Additional directed stream above the diffuse 10% baseline. Fit only
  // the tower coefficient against the paired reference in scripts/localHeat.ts.
  const direct = local && (isAir || (boundOption && !aioIntake))
    ? Math.min(3, (isAir ? 4.2 : 0.5) * local.cpu.plume * gpuAirHeat * (gpuFtFrac - 0.1) /
        (AIR_HEAT_CAPACITY_W_PER_CFM_K * Math.max(40, isAir ? cooler.cooling_spec.max_cfm_total : radiatorCfm)))
    : 0;
  const plumeExtra = Math.max(0, direct - cpuPocket);
  const gpuPlumeToCpu = zonePlume + plumeExtra;
  // Heated-stream term: air leaving an intake radiator is warmer than ambient by
  // ΔT = P_cpu / (ρcp · CFM_rad). A zone-dependent share of that stream reaches the GPU
  // intake directly; only the part the zonal solve missed is added on top.
  const RAD_DUMP_FRACTION: Record<RadiatorZone, number> = { top: 0.3, front: 0.55, side: 0.45, bottom: 0.5 };
  const tauDumpToGpu = aioIntake ? Math.max(0, tau[Z_GPU] - tauNoCpu[Z_GPU]) : 0;
  const explicitDumpToGpu = aioIntake && aioZone
    ? powerCpu*forced/(airCapacity+4)*RAD_DUMP_FRACTION[aioZone]
    : 0;
  const dumpExtraToGpu = Math.max(0, explicitDumpToGpu - tauDumpToGpu);
  const cpuDumpToGpu = aioIntake ? (tauDumpToGpu + dumpExtraToGpu) * retentionGain : 0;

  // Negative pressure recirculation through gaps
  // Unmeasured makeup air enters at room temperature. Only counted exhaust
  // streams contribute to external recirculation, never pressure imbalance alone.
  const dTNegRecirc = 0;


  // Closed-loop retention gain 1/(1−ρ) on the zone-derived intake rises
  const retentionExtra = Math.max(rawCpuIntake, rawGpuIntake) * (retentionGain - 1);
  const dTCpuIntake = rawCpuIntake * retentionGain + (airR2L?supplyLoss:0) + cpuPocket + plumeExtra;
  const dTGpuIntake = rawGpuIntake * retentionGain + dumpExtraToGpu * retentionGain + gpuPocket + .72*supplyLoss;

  // ---- Estimated RAM temperature -------------------------------------------
  // The DIMMs sit right of the CPU socket in the CPU zone. They breathe the local
  // zone air (plus a little top-zone air), are heated by a left → right tower's
  // exhaust stream, and add a small load-dependent self-heating rise that grows
  // when case exchange is weak.
  const ramAirRise = (0.82 * tau[Z_CPU] + 0.18 * tau[Z_TOP]) * retentionGain;
  let ramExhaustHeat = 0;
  if (isAir && airL2R && tower>0) {
    const coolerCfm = Math.max(20, towerFlow);
    ramExhaustHeat = Math.min(7, (powerCpu / (AIR_HEAT_CAPACITY_W_PER_CFM_K * coolerCfm)) * 1.6);
  }
  const ramSelfByLoad: Record<typeof config.load, number> = { idle: 1.5, gaming: 3.5, stress: 5.5 };
  const ramStagnation = clamp(1 - effectiveExchange / 140, 0, 1);
  const ramSelfRise = ramSelfByLoad[config.load] * (0.55 + 0.55 * ramStagnation);
  const ramRiseRaw = ramAirRise + ramExhaustHeat + ramSelfRise;
  // DDR5 DIMMs throttle near ~85–95 °C, so the estimate is capped at 95 °C.
  const ramTemp = Math.min(95, ambient + ramRiseRaw);
  const ramRise = ramTemp - ambient;

  // ---- Final predicted temperatures ---------------------------------------
  // Airflow-dependent cooler resistance: the published resistance is the 100%-speed
  // reference; lower radiator airflow raises it with diminishing returns (exponent < 1).
  const rated=cooler.cooling_spec.thermal_resistance_c_per_w;
  const radSpeed=clamp(radiatorCfm/Math.max(1,cooler.cooling_spec.max_cfm_total*(1-aioFinImpedance)*.85),0,1);
  const liquidR=rated*.56*Math.pow(1/(.065+.935*radSpeed),.57);
  const coldPlateR=rated*.44/Math.sqrt(Math.max(.025,pump))+(pump===0?.65:0);
  const coolant=isAio&&boundOption?ambient+dTCpuIntake+powerCpu*liquidR:null;
  const coolerResistanceEff=isAio?boundOption?liquidR+coldPlateR:1.1:
    rated*Math.pow(.8/(.08+.9*tower),.51);
  const gpuResistanceEff=gpu.thermal_spec.cooler_resistance_c_per_w*
    Math.pow(.78/(.09+.91*gpuSpeed),.58);
  const cpuRaw =
    ambient +
    dTCpuIntake +
    cpu.thermal_spec.base_hotspot_offset_c +
    powerCpu * (cpu.thermal_spec.die_to_ihs_resistance_c_per_w + coolerResistanceEff);
  const gpuRaw =
    ambient +
    dTGpuIntake +
    gpu.thermal_spec.base_temp_offset_c +
    powerGpu * gpuResistanceEff;
  const cpuThrottled = powerCpu<(config.cpuW??cpu.power_w[config.load]) || cpuRaw>=cpu.thermal_spec.tj_max_c;
  const gpuThrottled = powerGpu<(config.gpuW??gpu.power_w[config.load]) || gpuRaw>=gpu.thermal_spec.tj_max_c;
  const cpuTemp = Math.min(cpu.thermal_spec.tj_max_c,cpuRaw);
  const gpuTemp = Math.min(gpu.thermal_spec.tj_max_c,gpuRaw);
  const caseAvgTemp = ambient + dTBulk;

  // -------------------------------------------------------------------------
  // 7. Rule-based diagnostics
  // -------------------------------------------------------------------------
  const diags: Diagnostic[] = [];
  const push = (code: string, severity: Diagnostic['severity'], params?: Diagnostic['params']): void => {
    if (params) diags.push({ code, severity, params });
    else diags.push({ code, severity });
  };

  if (isAio && !boundOption) {
    push('diag.aio_not_mounted', 'danger', { cooler: cooler.name });
  }

  if (active.length === 0) {
    push('diag.no_fans', 'danger');
  } else {
    if (totalIntake < 0.5) push('diag.no_intake', 'danger', { exhaust: round0(totalExhaust) });
    if (fanExhaust < 0.5 && totalIntake >= 0.5) push('diag.no_exhaust', 'warn', { intake: round0(totalIntake) });
  }

  for (const g of shortGroups) {
    push('diag.short_circuit', 'warn', { zone: g.zone, wasted: g.wasted });
  }
  if (pRear > 0) push('diag.rear_vs_tower', 'warn', { cfm: round0(rearIntakeCfm) });
  if (pSide > 0) push('diag.side_vs_tower', 'warn', { cfm: round0(sideIntakeCfm) });
  if (pTop > 0) push('diag.top_steal_tower', 'warn', { cfm: round0(topStealCfm) });

  // Heat retention / recirculation
  if (rTop >= 0.05 || rho >= 0.06) {
    const pct = round0(rho * 100);
    const delta = round1(Math.max(0, retentionExtra));
    if (rTop >= 0.05) {
      push('diag.heat_retention_top', rho >= 0.22 ? 'danger' : 'warn', { pct, delta });
    } else {
      push('diag.heat_retention', 'warn', { pct, delta });
    }
  }

  // External exhaust recirculation: hot air leaving an exhaust vent gets pulled back in by a nearby intake fan.
  if (exhaustRecircRise >= EXHAUST_RECIRC_WARN_C) {
    push('diag.exhaust_recirc', exhaustRecircRise >= EXHAUST_RECIRC_DANGER_C ? 'danger' : 'warn', {
      delta: round1(exhaustRecircRise),
      share: round0(exhaustRecircShare * 100),
    });
  }

  if (gpuPlumeToCpu >= 2.0 && powerGpu >= 180) {
    if (isAio && aioExhaust && aioZone === 'top') {
      push('diag.gpu_heat_top_rad', 'warn', { delta: round1(gpuPlumeToCpu), gpu: gpu.name });
    } else if (isAio && aioExhaust) {
      push('diag.gpu_heat_rad', 'warn', { delta: round1(gpuPlumeToCpu), zone: aioZone ?? 'top', gpu: gpu.name });
    } else if (airR2L) {
      push('diag.gpu_heat_to_tower', 'warn', { delta: round1(gpuPlumeToCpu), gpu: gpu.name });
    }
  }

  if (aioIntake && aioZone && cpuDumpToGpu >= 0.6) {
    push('diag.aio_intake_heats_gpu', 'warn', { zone: aioZone, delta: round1(cpuDumpToGpu) });
  }

  if (pressure === 'negative') {
    push('diag.negative_pressure', pressurePct >= 35 ? 'danger' : 'warn', { pct: round0(pressurePct) });
  } else if (pressure === 'positive') {
    push('diag.positive_pressure', 'ok', { pct: round0(pressurePct) });
  } else if (pressure === 'balanced') {
    push('diag.balanced_pressure', 'ok');
  }

  if (effectiveExchange < 35) {
    push('diag.airflow_critical', 'danger', { cfm: round0(effectiveExchange) });
  } else if (effectiveExchange < 65) {
    push('diag.airflow_low', 'warn', { cfm: round0(effectiveExchange) });
  }

  if ((config.cpuW??cpu.power_w[config.load]) > cooler.cooling_spec.max_tdp_w + 0.5) {
    push('diag.cooler_tdp_exceeded', 'warn', { pcpu: config.cpuW??cpu.power_w[config.load], tdp: cooler.cooling_spec.max_tdp_w });
  }

  if (psu && psuWattageW > 0 && psuDcLoadW > psuWattageW + 0.5) {
    push('diag.psu_overload', 'danger', { load: round0(psuDcLoadW), watt: psuWattageW });
  }

  if (cpuThrottled) push('diag.cpu_throttle', 'danger', { tjmax: cpu.thermal_spec.tj_max_c });
  else if (cpuTemp >= cpu.thermal_spec.tj_max_c - 6) {
    push('diag.cpu_near_limit', 'warn', { temp: round0(cpuTemp), tjmax: cpu.thermal_spec.tj_max_c });
  }

  if (gpuThrottled) push('diag.gpu_throttle', 'danger', { tjmax: gpu.thermal_spec.tj_max_c });
  else if (gpuTemp >= gpu.thermal_spec.tj_max_c - 6) {
    push('diag.gpu_near_limit', 'warn', { temp: round0(gpuTemp), tjmax: gpu.thermal_spec.tj_max_c });
  }

  if (ramTemp >= RAM_DANGER_TEMP_C) {
    push('diag.ram_hot', 'danger', { temp: round0(ramTemp), limit: RAM_DANGER_TEMP_C });
  } else if (ramTemp >= RAM_WARN_TEMP_C) {
    push('diag.ram_hot', 'warn', { temp: round0(ramTemp), limit: RAM_WARN_TEMP_C });
  }

  // Positive / informational findings
  if (competition>0) push('diag.rear_competition','warn');
  if (feed>0 && intakeRise<0.5 && !competition) push('diag.tower_fresh_rear', 'ok');
  if (aioIntake && aioZone) push('diag.aio_intake_fresh', 'ok', { zone: aioZone });
  if (config.topGlass && pcCase.layout.supports_top_glass_mode) push('diag.glass_top_mode', 'ok');

  const hasIssue = diags.some((d) => d.severity !== 'ok');
  if (!hasIssue) push('diag.all_good', 'ok');

  const order: Record<Diagnostic['severity'], number> = { danger: 0, warn: 1, ok: 2 };
  diags.sort((a, b) => order[a.severity] - order[b.severity]);

  return {
    fans,
    physics:{requestedCpu:powerCpu,requestedGpu:powerGpu,pressure:op.pressure,residual:op.residual,gap:op.gap,
      vrm,ram,ssd,coolant,radiatorOut,tower,gpuSpeed,pump,
      systemHeat:baseZoneHeat.reduce((a,b)=>a+b,0),
      heatError:baseZoneHeat.reduce((a,b)=>a+b,0)+radiatorOut+outlet.rearW-(powerCpu+powerGpu+vrm+ram+ssd+psuCaseHeatW)},
    bracket:{...outlet,competition,feed,returnedW,impactC,
      outletC:ambient+tau[Z_GPU]+(outlet.cfm>0?outlet.rearW/(outlet.cfm*AIR_HEAT_CAPACITY_W_PER_CFM_K):0)},
    total_intake_cfm: totalIntake,
    total_exhaust_cfm: totalExhaust,
    pressure,
    pressure_delta_cfm: pressureDelta,
    pressure_pct: pressurePct,
    derate_factor: derate,
    derate_breakdown: {
      short_circuit: pShort,
      rear_collision: pRear,
      side_collision: pSide,
      top_steal: pTop,
    },
    short_circuit_wasted_cfm: wastedCfm,
    effective_exchange_cfm: effectiveExchange,
    radiator_cfm: radiatorCfm,
    power_cpu_w: powerCpu,
    power_gpu_w: powerGpu,
    ambient_c: ambient,
    dT_bulk_c: dTBulk,
    dT_cpu_intake_c: dTCpuIntake,
    dT_gpu_intake_c: dTGpuIntake,
    ...(local && { local_heat: { ...local, cpu_c: cpuPocket + plumeExtra, gpu_c: gpuPocket, plume_c: plumeExtra } }),
    gpu_plume_to_cpu_c: gpuPlumeToCpu,
    cpu_dump_to_gpu_c: cpuDumpToGpu,
    dT_negative_recirc_c: dTNegRecirc,
    cpu_temp_c: cpuTemp,
    gpu_temp_c: gpuTemp,
    cpu_temp_raw_c: cpuRaw,
    gpu_temp_raw_c: gpuRaw,
    cpu_throttled: cpuThrottled,
    gpu_throttled: gpuThrottled,
    case_avg_temp_c: caseAvgTemp,
    ram_temp_c: ramTemp,
    ram_rise_c: ramRise,
    psu_dc_load_w: psuDcLoadW,
    psu_input_w: psuInputW,
    psu_heat_w: psuHeatW,
    psu_case_heat_w: psuCaseHeatW,
    psu_load_pct: psuLoadPct,
    psu_wattage_w: psuWattageW,
    cpu_headroom_c: cpu.thermal_spec.tj_max_c - cpuTemp,
    gpu_headroom_c: gpu.thermal_spec.tj_max_c - gpuTemp,
    dust_index: dustIndex,
    dust_level: dustLevel,
    gap_leak_cfm: gapLeakCfm,
    recirculation_ratio: rho,
    recirculation_breakdown: {
      top_intake: rTop,
      stagnation: rStagnation,
    },
    retention_extra_c: retentionExtra,
    exhaust_recirc_rise_c: exhaustRecircRise,
    exhaust_recirc_share: exhaustRecircShare,
    exhaust_recirc_cfm: exhaustRecircCfm,
    exhaust_recirc_pairs: exhaustRecirc.pairs,
    zone_rises_c: {
      top: tau[Z_TOP],
      cpu: tau[Z_CPU],
      gpu: tau[Z_GPU],
      bottom: tau[Z_BOTTOM],
    },
    diagnostics: diags,
    aio_bound: boundOption !== null,
    bound_slot_ids: boundSlotIds,
    aio_zone: aioZone,
  };
}

/** Unused type guard kept for downstream modules that narrow AIO configs. */
export function isAioCooler(cooler: Cooler): cooler is AioCooler {
  return cooler.type === 'aio';
}
