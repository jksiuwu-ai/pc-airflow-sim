/**
 * Hardware JSON schema + simulation state types.
 * Every field below mirrors the four JSON files in `src/data/` (schema_version 1.0.0).
 */

// ---------------------------------------------------------------------------
// Shared enums
// ---------------------------------------------------------------------------

export type FanState = 'none' | 'intake' | 'exhaust';
export type FanZone = 'top' | 'side' | 'bottom' | 'front' | 'rear';
export type RadiatorZone = 'top' | 'side' | 'front' | 'bottom';
export type FanSlotAxis = 'horizontal' | 'vertical' | 'z_plane' | 'angled';
export type LoadMode = 'idle' | 'gaming' | 'stress';
export type AirflowDirection = 'right_to_left' | 'left_to_right';
export type AioFanMode = 'exhaust' | 'intake';
export type CoolerType = 'air' | 'aio';

// ---------------------------------------------------------------------------
// cases.json
// ---------------------------------------------------------------------------

export interface CaseDimensionsMM {
  depth: number;
  width: number;
  height: number;
}

export interface CaseClearancesMM {
  max_gpu_length: number;
  max_cooler_height: number;
}

export const PSU_MOUNTS = ['rear-bottom', 'rear-bottom-side', 'rear-chamber-low', 'rear-chamber-mid', 'rear-chamber-high', 'front-top', 'front-mid'] as const;
export type PsuMount = (typeof PSU_MOUNTS)[number];

export interface CaseLayout {
  psu_mount: PsuMount;
  psu_shroud_y: number | null;
  vertical_gpu_only: boolean;
  supports_top_glass_mode: boolean;
  cpu_socket_xy: { x: number; y: number };
  gpu_slot_xy: { x: number; y: number };
}

export interface RadiatorMount {
  zone: RadiatorZone;
  sizes_mm: number[];
  max_thickness_mm: number;
  slot_ids: string[];
}

export interface FanSlot {
  override?:FanModel|null;
  id: string;
  zone: FanZone;
  label: string;
  size_mm: number;
  pos: { x: number; y: number };
  axis: FanSlotAxis;
  panel_impedance: number;
  default_state: FanState;
  default_rpm_pct: number;
  max_cfm: number;
}

export interface PcCase {
  converted?:FanZone[];
  id: string;
  name: string;
  brand: string;
  category: string;
  dimensions_mm: CaseDimensionsMM;
  volume_liters: number;
  clearances_mm: CaseClearancesMM;
  layout: CaseLayout;
  radiator_mounts: RadiatorMount[];
  fan_slots: FanSlot[];
}

export interface CasesFile {
  schema_version: string;
  cases: PcCase[];
}

// ---------------------------------------------------------------------------
// coolers.json
// ---------------------------------------------------------------------------

export interface CoolerDimensionsMM {
  width_x: number;
  depth_y: number;
  height_z: number;
}

export interface CoolerCoolingSpec {
  max_tdp_w: number;
  thermal_resistance_c_per_w: number;
  fan_count: number;
  fan_size_mm: number;
  max_cfm_total: number;
  airflow_blockage_factor: number;
}

export interface AirCoolerAirflowOptions {
  directions: AirflowDirection[];
  default_direction: AirflowDirection;
}

export interface AirCooler {
  id: string;
  name: string;
  brand: string;
  type: 'air';
  style: string;
  dimensions_mm: CoolerDimensionsMM;
  cooling_spec: CoolerCoolingSpec;
  airflow_options: AirCoolerAirflowOptions;
}

export interface RadiatorSpec {
  size_mm: number;
  radiator_thickness_mm: number;
  total_thickness_mm: number;
  fin_impedance: number;
  pump_block_mm: { w: number; h: number };
}

export interface AioCoolerAirflowOptions {
  mount_preference: RadiatorZone[];
  fan_modes: AioFanMode[];
  default_fan_mode: AioFanMode;
}

export interface AioCooler {
  id: string;
  name: string;
  brand: string;
  type: 'aio';
  style: string;
  radiator_spec: RadiatorSpec;
  cooling_spec: CoolerCoolingSpec;
  airflow_options: AioCoolerAirflowOptions;
}

export type Cooler = AirCooler | AioCooler;

export interface CoolersFile {
  schema_version: string;
  coolers: Cooler[];
}

// ---------------------------------------------------------------------------
// cpus.json
// ---------------------------------------------------------------------------

export type PowerByLoad = Record<LoadMode, number>;

export interface CpuThermalSpec {
  die_to_ihs_resistance_c_per_w: number;
  base_hotspot_offset_c: number;
  tj_max_c: number;
}

export interface Cpu {
  id: string;
  name: string;
  brand: string;
  socket: string;
  power_w: PowerByLoad;
  thermal_spec: CpuThermalSpec;
}

export interface CpusFile {
  schema_version: string;
  cpus: Cpu[];
}

// ---------------------------------------------------------------------------
// gpus.json
// ---------------------------------------------------------------------------

export interface GpuDimensionsMM {
  length: number;
  thickness_mm: number;
  slots: number;
}

export interface GpuThermalSpec {
  cooler_resistance_c_per_w: number;
  base_temp_offset_c: number;
  flow_through_ratio: number;
  rear_bracket_exhaust_ratio: number;
  tj_max_c: number;
}

export interface Gpu {
  id: string;
  name: string;
  brand: string;
  architecture: string;
  dimensions_mm: GpuDimensionsMM;
  power_w: PowerByLoad;
  thermal_spec: GpuThermalSpec;
}

export interface GpusFile {
  schema_version: string;
  gpus: Gpu[];
}

// ---------------------------------------------------------------------------
// fans.json (case fans — selectable for 120 / 140 mm case fan slots)
// ---------------------------------------------------------------------------

export interface FanModel {
  id: string;
  name: string;
  brand: string;
  category: string;
  /** Frame size in mm (120 or 140). Only case fan slots of the same size use this fan's airflow. */
  size_mm: number;
  max_rpm: number;
  /** Rated maximum airflow in CFM (used as the slot's rated CFM when this fan is selected). */
  airflow_cfm: number;
  static_pressure_mmh2o: number;
  noise_dba: number;
  connector: string;
  rgb: boolean;
}

export interface FansFile {
  schema_version: string;
  fans: FanModel[];
}

// ---------------------------------------------------------------------------
// psus.json (power supplies — rated wattage, efficiency class and waste heat)
// ---------------------------------------------------------------------------

export interface Psu {
  id: string;
  name: string;
  brand: string;
  category: string;
  /** Rated DC output power in watts. */
  wattage_w: number;
  /** Certification label, e.g. "80 PLUS Gold". */
  efficiency_rating: string;
  /** Typical efficiency in percent used by the heat model (e.g. 90 → 90%). */
  efficiency_pct: number;
  modular: 'full' | 'semi' | 'none';
  /** ATX 3.x / native 12V-2x6 (PCIe 5) support. */
  atx3: boolean;
  length_mm: number;
  fan_size_mm: number;
}

export interface PsusFile {
  schema_version: string;
  psus: Psu[];
}

// ---------------------------------------------------------------------------
// Simulation state
// ---------------------------------------------------------------------------

export interface FanSetting {
  state: FanState;
  /** Requested speed 0–100. Ignored (treated as 0 CFM) while state === 'none'. */
  rpm_pct: number;
}

export interface SimConfig {
  /** Physical case slot ID or rad_1..N on the moving radiator. */
  slotFans?: Record<string,string>;
  zoneFans?: Partial<Record<FanZone,string>>;
  towerPct?:number;
  gpuPct?:number;
  pumpPct?:number;
  cpuW?:number;
  gpuW?:number;
  gpuRoute?: import('../engine/rear').Route;
  rearGapMm?: number;
  caseId: string;
  cpuId: string;
  gpuId: string;
  coolerId: string;
  /** Selected case fan model for same-size (120 / 140 mm) case fan slots; null = each case slot's default fan. */
  fanModelId: string | null;
  /** Selected power supply. */
  psuId: string;
  /** Ambient temperature in °C, clamped to 15–35. */
  ambientC: number;
  load: LoadMode;
  /** Only meaningful when the case supports top-glass mode. */
  topGlass: boolean;
  airDirection: AirflowDirection;
  aioZone: RadiatorZone | null;
  aioFanMode: AioFanMode;
  aioRpmPct: number;
  /** Per-slot settings for non-radiator case fans (defaults follow the case). */
  fans: Record<string, FanSetting>;
}

export type Severity = 'ok' | 'warn' | 'danger';
export type PressureState = 'positive' | 'balanced' | 'negative' | 'none';
export type DustLevel = 'low' | 'moderate' | 'high';

export type MountStatus = 'ok' | 'tight' | 'conflict' | 'unavailable';
export type MountReason =
  | 'zone_not_supported'
  | 'top_glass_disabled'
  | 'size_unsupported'
  | 'too_thick';

export interface MountOption {
  zone: RadiatorZone;
  available: boolean;
  status: MountStatus;
  reason?: MountReason;
  /** Total radiator+fan thickness of the selected AIO. */
  thickness_mm: number;
  max_thickness_mm: number;
  /** How far the radiator exceeds the slot limit (0 when within limit). */
  over_mm: number;
  /** max_thickness_mm - thickness_mm (negative when over). */
  remaining_mm: number;
  size_mm: number;
  supported_sizes_mm: number[];
  /** Fan slots bound to the radiator (intersection of mount.slot_ids and case.fan_slots). */
  bound_slot_ids: string[];
}

export interface CompatibilityIssue {
  /** i18n key (compat.*). */
  code: string;
  severity: 'warning' | 'danger';
  params: Record<string, string | number>;
}

export interface Diagnostic {
  /** i18n key (diag.*). */
  code: string;
  severity: Severity;
  params?: Record<string, string | number>;
}

/** Fully resolved state of a single case fan slot after AIO binding / glass-top logic. */
export interface FanCalc {
  slot: FanSlot;
  state: FanState;
  rpm_pct: number;
  /** CFM_eff — see thermalCalc.ts */
  effective_cfm: number;
  /** Per-fan rated CFM used in the formula (fan-model airflow for same-size case slots; split radiator total for AIO slots). */
  max_cfm: number;
  is_radiator: boolean;
  radIndex?: number;
  disabled: boolean;
  panel_impedance: number;
  fin_impedance: number;
}

export interface DerateBreakdown {
  short_circuit: number;
  rear_collision: number;
  side_collision: number;
  top_steal: number;
}

export interface LocalFlow {
  cpu: { stagnant: number; returning: number; plume: number };
  gpu: { stagnant: number; returning: number; plume: number };
  /** Row-major 3×3 grid, -1 if no significant hot pocket. */
  pocket: number;
  peak: number;
}

export interface ThermalResult {
  physics:{
    requestedCpu:number; requestedGpu:number; pressure:number; residual:number; gap:number;
    vrm:number; ram:number; ssd:number; coolant:number|null; radiatorOut:number;
    tower:number; gpuSpeed:number; pump:number; systemHeat:number; heatError:number;
  };
  bracket: ReturnType<typeof import('../engine/rear').rearOutlet> & {
    outletC:number; returnedW:number; impactC:number; competition:number; feed:number;
  };
  local_heat?: LocalFlow & { cpu_c: number; gpu_c: number; plume_c: number };
  fans: FanCalc[];
  // Airflow & pressure
  total_intake_cfm: number;
  total_exhaust_cfm: number;
  pressure: PressureState;
  /** total_intake - total_exhaust (CFM) */
  pressure_delta_cfm: number;
  /** |delta| / max(intake, exhaust) * 100 */
  pressure_pct: number;
  derate_factor: number;
  derate_breakdown: DerateBreakdown;
  short_circuit_wasted_cfm: number;
  /** Airflow-weighted exchange rate after derating (CFM). */
  effective_exchange_cfm: number;
  radiator_cfm: number;
  // Power & heat
  power_cpu_w: number;
  power_gpu_w: number;
  ambient_c: number;
  dT_bulk_c: number;
  dT_cpu_intake_c: number;
  dT_gpu_intake_c: number;
  /** GPU flow-through heat contribution to CPU intake (°C). */
  gpu_plume_to_cpu_c: number;
  /** CPU waste heat routed into the GPU intake by an intake radiator (°C). */
  cpu_dump_to_gpu_c: number;
  dT_negative_recirc_c: number;
  // Predicted temperatures
  cpu_temp_c: number;
  gpu_temp_c: number;
  cpu_temp_raw_c: number;
  gpu_temp_raw_c: number;
  cpu_throttled: boolean;
  gpu_throttled: boolean;
  case_avg_temp_c: number;
  /** Estimated RAM (DIMM) temperature in °C and its rise above ambient. */
  ram_temp_c: number;
  ram_rise_c: number;
  // Power supply load & waste heat
  /** DC load drawn from the PSU (CPU + GPU + 40 W platform baseline), in watts. */
  psu_dc_load_w: number;
  /** AC power drawn from the wall: DC load / efficiency, in watts. */
  psu_input_w: number;
  /** Waste heat released inside the case: input − DC load, in watts. */
  psu_heat_w: number;
  /** Portion of PSU waste heat discharged into the main chamber with the modeled mounting. */
  psu_case_heat_w: number;
  /** DC load as a percentage of the PSU's rated wattage. */
  psu_load_pct: number;
  /** Rated wattage of the PSU used for this result. */
  psu_wattage_w: number;
  cpu_headroom_c: number;
  gpu_headroom_c: number;
  // Dust ingress estimate
  /** 0–100 (higher = more unfiltered dust pulled in through gaps). */
  dust_index: number;
  dust_level: DustLevel;
  /** Unfiltered airflow seeping in through gaps: max(0, exhaust − intake) in CFM. */
  gap_leak_cfm: number;
  // Heat retention / recirculation (closed-loop 1/(1−ρ) gain on intake rises)
  recirculation_ratio: number;
  recirculation_breakdown: {
    /** Top-panel intake fans blowing down (share of total intake × weight). */
    top_intake: number;
    /** Low effective exchange — air lingers inside. */
    stagnation: number;
  };
  /** Extra intake temperature rise caused by heat retention (°C, max of CPU / GPU intake). */
  retention_extra_c: number;
  // External exhaust recirculation (hot exhaust air pulled straight back in by nearby intake fans)
  /** Temperature rise (°C) on the worst-affected intake fan caused by recirculated exhaust air. */
  exhaust_recirc_rise_c: number;
  /** Share (0–1) of total intake airflow that is recirculated exhaust air. */
  exhaust_recirc_share: number;
  /** Recirculated exhaust airflow (CFM). */
  exhaust_recirc_cfm: number;
  /** Exhaust → intake vent pairs driving the recirculation, strongest first. */
  exhaust_recirc_pairs: Array<{
    exhaust_slot_id: string;
    intake_slot_id: string;
    /** 0–1 geometric proximity weight. */
    weight: number;
    /** Temperature rise (°C) of that exhaust stream above ambient. */
    exhaust_rise_c: number;
    /** Temperature rise (°C) this pair contributes to the intake fan's incoming air. */
    intake_rise_c: number;
  }>;
  /** Solved air-zone temperature rises above ambient (°C). */
  zone_rises_c: {
    top: number;
    cpu: number;
    gpu: number;
    bottom: number;
  };
  // Diagnostics
  diagnostics: Diagnostic[];
  // Resolved AIO binding
  aio_bound: boolean;
  bound_slot_ids: string[];
  aio_zone: RadiatorZone | null;
}

/** A single concrete change proposed by the fan-setup advisor. */
export type AdviceChange =
  | { type: 'state'; slotId: string; from: FanState; to: FanState }
  | { type: 'rpm'; slotId: string; from: number; to: number }
  | { type: 'airDirection'; from: AirflowDirection; to: AirflowDirection }
  | { type: 'aioMode'; from: AioFanMode; to: AioFanMode }
  | { type: 'aioRpm'; from: number; to: number }
  | { type: 'aioZone'; from: RadiatorZone; to: RadiatorZone };

export interface AdviceSuggestion {
  id: string;
  changes: AdviceChange[];
  /** Complete config after applying this suggestion. */
  nextConfig: SimConfig;
  /** Optional one-line headline for preset-style suggestions (e.g. "Max cooling"). */
  headlineKey?: string;
  headlineParams?: Record<string, string | number>;
  /** When true the UI shows only the headline (changes are implicit, e.g. every fan → 100%). */
  hideChanges?: boolean;
  predicted: {
    cpu_temp_c: number;
    gpu_temp_c: number;
    ram_temp_c: number;
    case_avg_temp_c: number;
    dust_index: number;
    dust_level: DustLevel;
    pressure: PressureState;
    pressure_pct: number;
    effective_exchange_cfm: number;
    derate_factor: number;
  };
  /** candidate − current (negative temperature / dust delta = improvement). */
  delta_cpu: number;
  delta_gpu: number;
  delta_ram: number;
  delta_case: number;
  delta_dust: number;
  /** Improvement in the advisor objective (higher is better). */
  improvement: number;
}

export type Locale = 'en' | 'zh-HK' | 'ja' | 'ko';
