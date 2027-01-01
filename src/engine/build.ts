import { layouts,zones } from './operatingPoint';
import type { HardwareData } from '../data';
import type {
  AirCooler,
  AioCooler,
  Cooler,
  Cpu,
  FanSetting,
  FanState,
  Gpu,
  LoadMode,
  PcCase,
  Psu,
  SimConfig,
} from '../types/hardware';
import { evaluateRadiatorMounts, getMountOption, pickDefaultMountZone } from './compatibility';

export const AMBIENT_MIN_C = 15;
export const AMBIENT_MAX_C = 35;
export const AMBIENT_DEFAULT_C = 24;
export const AIO_DEFAULT_RPM_PCT = 70;

const clamp = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v));

export interface ResolvedBuild {
  pcCase: PcCase;
  cpu: Cpu;
  gpu: Gpu;
  cooler: Cooler;
  psu: Psu;
}

export function defaultFansForCase(pcCase: PcCase): Record<string, FanSetting> {
  const fans: Record<string, FanSetting> = {};
  for (const s of pcCase.fan_slots) {
    fans[s.id] = { state: s.default_state, rpm_pct: s.default_rpm_pct };
  }
  return fans;
}

/**
 * Default demo build IDs (also used as safe fallbacks when a URL carries an unknown id):
 * Lian Li O11 Vision Compact + Ryzen 7 9800X3D + Arctic LF3 360 (top) + RTX 5080.
 */
export const DEFAULT_BUILD = {
  caseId: 'lian_li_o11_vision_compact',
  cpuId: 'amd_9800x3d',
  gpuId: 'rtx_5080',
  coolerId: 'arctic_lf3_360',
  psuId: 'corsair_rm850x',
} as const;

/** Resolve IDs to hardware objects, falling back to the default build if missing. */
export function resolveBuild(data: HardwareData, config: SimConfig): ResolvedBuild {
  return {
    pcCase: layouts(data.cases.find((c) => c.id === config.caseId) ?? data.cases.find((c) => c.id === DEFAULT_BUILD.caseId) ?? data.cases[0],config,data.fans),
    cpu: data.cpus.find((c) => c.id === config.cpuId) ?? data.cpus.find((c) => c.id === DEFAULT_BUILD.cpuId) ?? data.cpus[0],
    gpu: data.gpus.find((g) => g.id === config.gpuId) ?? data.gpus.find((g) => g.id === DEFAULT_BUILD.gpuId) ?? data.gpus[0],
    cooler: data.coolers.find((c) => c.id === config.coolerId) ?? data.coolers.find((c) => c.id === DEFAULT_BUILD.coolerId) ?? data.coolers[0],
    psu: data.psus.find((p) => p.id === config.psuId) ?? data.psus.find((p) => p.id === DEFAULT_BUILD.psuId) ?? data.psus[0],
  };
}

/**
 * Coerce any (possibly URL-sourced) partial config into a valid SimConfig:
 * valid hardware IDs, default fan map for the case, valid AIO mount for the case,
 * glass-top only when supported, ambient clamped 15–35.
 */
export function sanitizeConfig(candidate: Partial<SimConfig> | null | undefined, data: HardwareData): SimConfig {
  const raw: Partial<SimConfig> = candidate && typeof candidate === 'object' ? candidate : {};
  const zoneFans:NonNullable<SimConfig['zoneFans']>={};
  for(const z of zones){
    const id=raw.zoneFans?.[z];
    if(id==='stock'||data.fans.some(m=>m.id===id))zoneFans[z]=id;
  }
  const controls:Partial<SimConfig>={};
  for(const k of ['towerPct','gpuPct','pumpPct','cpuW','gpuW'] as const){
    const v=raw[k];
    if(typeof v==='number'&&Number.isFinite(v))controls[k]=clamp(Math.round(v),k.endsWith('W')?1:0,k==='cpuW'?600:k==='gpuW'?1200:100);
  }
  const rear = {
    ...controls,...(Object.keys(zoneFans).length?{zoneFans}:{}),
    ...(raw.gpuRoute && ['open','through','dual','blower'].includes(raw.gpuRoute)?{gpuRoute:raw.gpuRoute}:{}),
    ...(typeof raw.rearGapMm==='number' && Number.isFinite(raw.rearGapMm) && raw.rearGapMm!==300?
      {rearGapMm:clamp(Math.round(raw.rearGapMm),20,600)}:{}),
  };

  const pcCase = data.cases.find((c) => c.id === raw.caseId) ?? data.cases.find((c) => c.id === DEFAULT_BUILD.caseId) ?? data.cases[0];
  const cpu = data.cpus.find((c) => c.id === raw.cpuId) ?? data.cpus.find((c) => c.id === DEFAULT_BUILD.cpuId) ?? data.cpus[0];
  const gpu = data.gpus.find((g) => g.id === raw.gpuId) ?? data.gpus.find((g) => g.id === DEFAULT_BUILD.gpuId) ?? data.gpus[0];
  const cooler = data.coolers.find((c) => c.id === raw.coolerId) ?? data.coolers.find((c) => c.id === DEFAULT_BUILD.coolerId) ?? data.coolers[0];
  const fanModelId =
    typeof raw.fanModelId === 'string' && data.fans.some((f) => f.id === raw.fanModelId) ? raw.fanModelId : null;
  const psuId =
    typeof raw.psuId === 'string' && data.psus.some((p) => p.id === raw.psuId)
      ? raw.psuId
      : data.psus.some((p) => p.id === DEFAULT_BUILD.psuId)
        ? DEFAULT_BUILD.psuId
        : data.psus[0].id;

  const ambient =
    typeof raw.ambientC === 'number' && Number.isFinite(raw.ambientC)
      ? clamp(Math.round(raw.ambientC), AMBIENT_MIN_C, AMBIENT_MAX_C)
      : AMBIENT_DEFAULT_C;

  const load: LoadMode = raw.load === 'idle' || raw.load === 'gaming' || raw.load === 'stress' ? raw.load : 'gaming';
  const topGlass = raw.topGlass === true && pcCase.layout.supports_top_glass_mode;

  // Fan map: always exactly the slots of the selected case.
  const slotFans:Record<string,string>={};
  for(const id of [...pcCase.fan_slots.map(s=>s.id),...Array.from({length:cooler.type==='aio'?cooler.cooling_spec.fan_count:0},(_,i)=>'rad_'+(i+1))]){
    const value=raw.slotFans?.[id];
    const rad=id.startsWith('rad_');
    if(value&&((rad?value==='none':value==='stock'||value==='global')||
      data.fans.some(m=>m.id===value&&(!rad||m.size_mm===cooler.cooling_spec.fan_size_mm))))slotFans[id]=value;
  }
  const individual=Object.keys(slotFans).length?{slotFans}:{};
  const rawFans: Record<string, unknown> =
    raw.fans && typeof raw.fans === 'object' ? (raw.fans as Record<string, unknown>) : {};
  const fans: Record<string, FanSetting> = {};
  for (const slot of pcCase.fan_slots) {
    let state: FanState = slot.default_state;
    let rpm = slot.default_rpm_pct;
    const entry = rawFans[slot.id];
    if (entry && typeof entry === 'object') {
      const e = entry as { state?: unknown; rpm_pct?: unknown };
      if (e.state === 'none' || e.state === 'intake' || e.state === 'exhaust') state = e.state;
      if (typeof e.rpm_pct === 'number' && Number.isFinite(e.rpm_pct)) {
        rpm = clamp(Math.round(e.rpm_pct), 0, 100);
      }
    }
    fans[slot.id] = { state, rpm_pct: rpm };
  }

  if (cooler.type === 'air') {
    const allowed = cooler.airflow_options.directions;
    const airDirection = allowed.includes(raw.airDirection as SimConfig['airDirection'])
      ? (raw.airDirection as SimConfig['airDirection'])
      : cooler.airflow_options.default_direction;
    return {
      ...rear,...individual,
      caseId: pcCase.id,
      cpuId: cpu.id,
      gpuId: gpu.id,
      coolerId: cooler.id,
      fanModelId,
      psuId,
      ambientC: ambient,
      load,
      topGlass,
      airDirection,
      aioZone: null,
      aioFanMode: 'exhaust',
      aioRpmPct: AIO_DEFAULT_RPM_PCT,
      fans,
    };
  }

  // AIO cooler
  const options = evaluateRadiatorMounts(pcCase, cooler, topGlass);
  let option = getMountOption(options, raw.aioZone);
  if (!option || !option.available) {
    option = getMountOption(options, pickDefaultMountZone(options, cooler));
  }
  const aioFanMode = cooler.airflow_options.fan_modes.includes(raw.aioFanMode as SimConfig['aioFanMode'])
    ? (raw.aioFanMode as SimConfig['aioFanMode'])
    : cooler.airflow_options.default_fan_mode;
  const aioRpmPct =
    typeof raw.aioRpmPct === 'number' && Number.isFinite(raw.aioRpmPct)
      ? clamp(Math.round(raw.aioRpmPct), 0, 100)
      : AIO_DEFAULT_RPM_PCT;

  return {
    ...rear,...individual,
    caseId: pcCase.id,
    cpuId: cpu.id,
    gpuId: gpu.id,
    coolerId: cooler.id,
    fanModelId,
    psuId,
    ambientC: ambient,
    load,
    topGlass,
    airDirection: 'right_to_left',
    aioZone: option ? option.zone : null,
    aioFanMode,
    aioRpmPct,
    fans,
  };
}

/** Default demo build: explicit IDs so alphabetical data sorting never changes the initial build. */
export function createDefaultConfig(data: HardwareData): SimConfig {
  const pcCase = data.cases.find((c) => c.id === DEFAULT_BUILD.caseId) ?? data.cases[0];
  const cpu = data.cpus.find((c) => c.id === DEFAULT_BUILD.cpuId) ?? data.cpus[0];
  const gpu = data.gpus.find((g) => g.id === DEFAULT_BUILD.gpuId) ?? data.gpus[0];
  const cooler = data.coolers.find((c) => c.id === DEFAULT_BUILD.coolerId) ?? data.coolers[0];
  return sanitizeConfig(
    {
      caseId: pcCase.id,
      cpuId: cpu.id,
      gpuId: gpu.id,
      coolerId: cooler.id,
      ambientC: AMBIENT_DEFAULT_C,
      load: 'gaming',
      topGlass: false,
    },
    data,
  );
}

/** Switch case: fan layout resets to the new case defaults; an AIO is remounted to the best legal slot. */
export function changeCase(config: SimConfig, data: HardwareData, caseId: string): SimConfig {
  const pcCase = data.cases.find((c) => c.id === caseId);
  if (!pcCase) return config;
  const topGlass = pcCase.layout.supports_top_glass_mode ? config.topGlass : false;
  const cooler = data.coolers.find((c) => c.id === config.coolerId);
  let aioZone = config.aioZone;
  if (cooler && cooler.type === 'aio') {
    const options = evaluateRadiatorMounts(pcCase, cooler, topGlass);
    aioZone = pickDefaultMountZone(options, cooler);
  }
  return sanitizeConfig(
    {
      ...config,zoneFans:undefined,slotFans:undefined,
      caseId,
      topGlass,
      aioZone,
      fans: defaultFansForCase(pcCase),
    },
    data,
  );
}

/** Switch cooler: direction / mount / fan mode reset to the cooler defaults. */
export function changeCooler(config: SimConfig, data: HardwareData, coolerId: string): SimConfig {
  const cooler: Cooler | undefined = data.coolers.find((c) => c.id === coolerId);
  if (!cooler) return config;
  if (cooler.type === 'air') {
    const air: AirCooler = cooler;
    return sanitizeConfig(
      { ...config, coolerId, airDirection: air.airflow_options.default_direction, aioZone: null },
      data,
    );
  }
  config={...config,slotFans:Object.fromEntries(Object.entries(config.slotFans??{}).filter(([id])=>!id.startsWith('rad_')))};
  const aio: AioCooler = cooler;
  // Keep the current radiator position when it still fits cleanly; otherwise pick the best mount.
  let aioZone = config.aioZone;
  const pcCase = data.cases.find((c) => c.id === config.caseId);
  if (pcCase) {
    const options = evaluateRadiatorMounts(pcCase, aio, config.topGlass);
    const current = getMountOption(options, aioZone);
    if (!current || !current.available || current.over_mm > 0) {
      aioZone = pickDefaultMountZone(options, aio);
    }
  }
  return sanitizeConfig(
    {
      ...config,
      coolerId,
      aioZone,
      aioFanMode: aio.airflow_options.default_fan_mode,
      aioRpmPct: AIO_DEFAULT_RPM_PCT,
    },
    data,
  );
}

/** Toggle top glass panel mode; an AIO mounted at the top is automatically remounted. */
export function setTopGlassMode(config: SimConfig, data: HardwareData, on: boolean): SimConfig {
  const pcCase = data.cases.find((c) => c.id === config.caseId);
  if (!pcCase || !pcCase.layout.supports_top_glass_mode) return config;
  return sanitizeConfig({ ...config, topGlass: on }, data);
}

/** Reset user fan tweaks to the case defaults (AIO speed / mode go back to defaults too). */
export function resetFansToDefaults(config: SimConfig, data: HardwareData): SimConfig {
  const pcCase = data.cases.find((c) => c.id === config.caseId);
  if (!pcCase) return config;
  const cooler = data.coolers.find((c) => c.id === config.coolerId);
  const base: SimConfig = { ...config, slotFans:undefined, fans: defaultFansForCase(pcCase) };
  if (cooler && cooler.type === 'aio') {
    base.aioFanMode = cooler.airflow_options.default_fan_mode;
    base.aioRpmPct = AIO_DEFAULT_RPM_PCT;
  }
  return sanitizeConfig(base, data);
}

export function selectSlotFan(config:SimConfig,data:HardwareData,fc:import('../types/hardware').FanCalc,value:string):SimConfig{
  if(fc.disabled)return config;
  const id=fc.slot.id;
  const key=fc.is_radiator?'rad_'+fc.radIndex:id;
  if(value&&!['stock','none','global'].includes(value)&&!data.fans.some(m=>m.id===value&&m.size_mm===fc.slot.size_mm))return config;
  const slotFans={...config.slotFans};
  if(!value)delete slotFans[key];
  else if(value!=='none'||fc.is_radiator)slotFans[key]=value;
  const fans={...config.fans};
  if(!fc.is_radiator){
    const current=fans[id];
    if(value==='none')fans[id]={...current,state:'none'};
    else if(current.state==='none'){
      const state=fc.slot.default_state!=='none'?fc.slot.default_state:
        fc.slot.zone==='top'||fc.slot.zone==='rear'?'exhaust':'intake';
      fans[id]={state,rpm_pct:current.rpm_pct||fc.slot.default_rpm_pct||70};
    }
  }
  return sanitizeConfig({...config,slotFans,fans},data);
}
