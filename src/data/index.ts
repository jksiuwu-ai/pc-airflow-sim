import casesRaw from './cases.json';
import coolersRaw from './coolers.json';
import cpusRaw from './cpus.json';
import gpusRaw from './gpus.json';
import type {
  AioCooler,
  AirCooler,
  CasesFile,
  Cooler,
  CoolersFile,
  Cpu,
  CpusFile,
  Gpu,
  GpusFile,
  PcCase,
} from '../types/hardware';

// All hardware lists are sorted by display name (A → Z) so every selector shows them alphabetically.
const sortByName = <T extends { name: string }>(list: T[]): T[] =>
  [...list].sort((a, b) => a.name.localeCompare(b.name, 'en', { sensitivity: 'base' }));

export const cases: PcCase[] = sortByName((casesRaw as unknown as CasesFile).cases);
export const coolers: Cooler[] = sortByName((coolersRaw as unknown as CoolersFile).coolers);
export const cpus: Cpu[] = sortByName((cpusRaw as unknown as CpusFile).cpus);
export const gpus: Gpu[] = sortByName((gpusRaw as unknown as GpusFile).gpus);

export const airCoolers: AirCooler[] = coolers.filter((c): c is AirCooler => c.type === 'air');
export const aioCoolers: AioCooler[] = coolers.filter((c): c is AioCooler => c.type === 'aio');

export const schemaVersions = {
  cases: (casesRaw as unknown as CasesFile).schema_version,
  coolers: (coolersRaw as unknown as CoolersFile).schema_version,
  cpus: (cpusRaw as unknown as CpusFile).schema_version,
  gpus: (gpusRaw as unknown as GpusFile).schema_version,
};

export interface HardwareData {
  cases: PcCase[];
  coolers: Cooler[];
  cpus: Cpu[];
  gpus: Gpu[];
}

export const hardwareData: HardwareData = { cases, coolers, cpus, gpus };

export const getCase = (id: string): PcCase | undefined => cases.find((c) => c.id === id);
export const getCooler = (id: string): Cooler | undefined => coolers.find((c) => c.id === id);
export const getCpu = (id: string): Cpu | undefined => cpus.find((c) => c.id === id);
export const getGpu = (id: string): Gpu | undefined => gpus.find((c) => c.id === id);

/**
 * Lightweight structural validation of the four data files.
 * Returns a list of human-readable problems (empty array = data is coherent).
 */
export function validateHardwareData(data: HardwareData = hardwareData): string[] {
  const issues: string[] = [];
  const expected: Array<[string, unknown[]]> = [
    ['cases', data.cases],
    ['coolers', data.coolers],
    ['cpus', data.cpus],
    ['gpus', data.gpus],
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
  return issues;
}
