import casesRaw from './cases.json';
import coolersRaw from './coolers.json';
import cpusRaw from './cpus.json';
import fansRaw from './fans.json';
import gpusRaw from './gpus.json';
import psusRaw from './psus.json';
import { PSU_MOUNTS } from '../types/hardware';
import type {
  AioCooler,
  AirCooler,
  CasesFile,
  Cooler,
  CoolersFile,
  Cpu,
  CpusFile,
  FanModel,
  FansFile,
  Gpu,
  GpusFile,
  PcCase,
  Psu,
  PsusFile,
} from '../types/hardware';

// All hardware lists are sorted by display name (A → Z) so every selector shows them alphabetically.
const sortByName = <T extends { name: string }>(list: T[]): T[] =>
  [...list].sort((a, b) => a.name.localeCompare(b.name, 'en', { sensitivity: 'base' }));

export const cases: PcCase[] = sortByName((casesRaw as unknown as CasesFile).cases);
export const coolers: Cooler[] = sortByName((coolersRaw as unknown as CoolersFile).coolers);
export const cpus: Cpu[] = sortByName((cpusRaw as unknown as CpusFile).cpus);
export const gpus: Gpu[] = sortByName((gpusRaw as unknown as GpusFile).gpus);
export const fans: FanModel[] = sortByName((fansRaw as unknown as FansFile).fans);
export const psus: Psu[] = sortByName((psusRaw as unknown as PsusFile).psus);

export const airCoolers: AirCooler[] = coolers.filter((c): c is AirCooler => c.type === 'air');
export const aioCoolers: AioCooler[] = coolers.filter((c): c is AioCooler => c.type === 'aio');

export const schemaVersions = {
  cases: (casesRaw as unknown as CasesFile).schema_version,
  coolers: (coolersRaw as unknown as CoolersFile).schema_version,
  cpus: (cpusRaw as unknown as CpusFile).schema_version,
  gpus: (gpusRaw as unknown as GpusFile).schema_version,
  fans: (fansRaw as unknown as FansFile).schema_version,
  psus: (psusRaw as unknown as PsusFile).schema_version,
};

export interface HardwareData {
  cases: PcCase[];
  coolers: Cooler[];
  cpus: Cpu[];
  gpus: Gpu[];
  fans: FanModel[];
  psus: Psu[];
}

export const hardwareData: HardwareData = { cases, coolers, cpus, gpus, fans, psus };

export const getCase = (id: string): PcCase | undefined => cases.find((c) => c.id === id);
export const getCooler = (id: string): Cooler | undefined => coolers.find((c) => c.id === id);
export const getCpu = (id: string): Cpu | undefined => cpus.find((c) => c.id === id);
export const getGpu = (id: string): Gpu | undefined => gpus.find((c) => c.id === id);
export const getFan = (id: string): FanModel | undefined => fans.find((f) => f.id === id);
export const getPsu = (id: string): Psu | undefined => psus.find((p) => p.id === id);

/**
 * Lightweight structural validation of the hardware data files.
 * Returns a list of human-readable problems (empty array = data is coherent).
 */
export function validateHardwareData(data: HardwareData = hardwareData): string[] {
  const issues: string[] = [];
  const expected: Array<[string, unknown[]]> = [
    ['cases', data.cases],
    ['coolers', data.coolers],
    ['cpus', data.cpus],
    ['gpus', data.gpus],
    ['fans', data.fans],
    ['psus', data.psus],
  ];
  for (const [name, list] of expected) {
    if (!Array.isArray(list)) {
      issues.push(`${name}: not an array`);
      continue;
    }
    if (list.length !== 20) issues.push(`${name}: expected 20 entries, found ${list.length}`);
    const ids = new Set<string>();
    for (const item of list as Array<{ id?: string }>) {
      if (!item.id) issues.push(`${name}: entry without id`);
      else if (ids.has(item.id)) issues.push(`${name}: duplicate id ${item.id}`);
      else ids.add(item.id);
    }
  }

  for (const c of data.cases) {
    if (!PSU_MOUNTS.includes(c.layout.psu_mount)) issues.push(`case ${c.id}: invalid PSU mount`);
    const slotIds = new Set(c.fan_slots.map((s) => s.id));
    if (slotIds.size !== c.fan_slots.length) issues.push(`case ${c.id}: duplicate fan slot ids`);
    for (const m of c.radiator_mounts) {
      for (const id of m.slot_ids) {
        if (!slotIds.has(id)) issues.push(`case ${c.id}: mount ${m.zone} references missing slot ${id}`);
      }
      if (!(m.max_thickness_mm > 0)) issues.push(`case ${c.id}: mount ${m.zone} has invalid thickness`);
    }
    for (const s of c.fan_slots) {
      if (s.panel_impedance < 0 || s.panel_impedance >= 1) {
        issues.push(`case ${c.id}: slot ${s.id} panel_impedance out of range`);
      }
      if (!(s.max_cfm > 0)) issues.push(`case ${c.id}: slot ${s.id} max_cfm must be > 0`);
    }
  }

  for (const cooler of data.coolers) {
    if (cooler.type === 'air') {
      const height = cooler.dimensions_mm?.height_z;
      if (!(height > 0)) issues.push(`cooler ${cooler.id}: missing height_z`);
    } else {
      const r = cooler.radiator_spec;
      if (!r || !(r.size_mm > 0) || !(r.total_thickness_mm > 0) || !(r.fin_impedance >= 0)) {
        issues.push(`cooler ${cooler.id}: invalid radiator_spec`);
      }
    }
  }

  for (const cpu of data.cpus) {
    for (const mode of ['idle', 'gaming', 'stress'] as const) {
      if (typeof cpu.power_w?.[mode] !== 'number') issues.push(`cpu ${cpu.id}: missing power_w.${mode}`);
    }
  }
  for (const gpu of data.gpus) {
    for (const mode of ['idle', 'gaming', 'stress'] as const) {
      if (typeof gpu.power_w?.[mode] !== 'number') issues.push(`gpu ${gpu.id}: missing power_w.${mode}`);
    }
  }
  for (const fan of data.fans) {
    if (!(fan.size_mm === 120 || fan.size_mm === 140)) issues.push(`fan ${fan.id}: size_mm must be 120 or 140`);
    if (!(fan.airflow_cfm > 0)) issues.push(`fan ${fan.id}: airflow_cfm must be > 0`);
    if (!(fan.static_pressure_mmh2o > 0)) issues.push(`fan ${fan.id}: static_pressure_mmh2o must be > 0`);
    if (!(fan.max_rpm > 0)) issues.push(`fan ${fan.id}: max_rpm must be > 0`);
    if (!(fan.noise_dba >= 0)) issues.push(`fan ${fan.id}: noise_dba must be >= 0`);
  }
  for (const psu of data.psus) {
    if (!(psu.wattage_w >= 450 && psu.wattage_w <= 2000)) issues.push(`psu ${psu.id}: wattage_w out of range`);
    if (!(psu.efficiency_pct >= 80 && psu.efficiency_pct <= 96)) issues.push(`psu ${psu.id}: efficiency_pct out of range`);
    if (!psu.efficiency_rating.includes('80 PLUS')) issues.push(`psu ${psu.id}: missing 80 PLUS rating`);
    if (!['full', 'semi', 'none'].includes(psu.modular)) issues.push(`psu ${psu.id}: invalid modular value`);
    if (!(psu.length_mm > 0) || !(psu.fan_size_mm > 0)) issues.push(`psu ${psu.id}: invalid dimensions`);
  }
  return issues;
}
