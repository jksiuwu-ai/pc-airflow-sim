import type {
  AioCooler,
  CompatibilityIssue,
  Cooler,
  Gpu,
  MountOption,
  MountReason,
  PcCase,
  RadiatorMount,
  RadiatorZone,
} from '../types/hardware';

/** A radiator may exceed a slot's thickness limit by this much and still count as a (conflict-marked) mount. */
export const RADIATOR_THICKNESS_TOLERANCE_MM = 8;
/** Within-limit clearance below this value is flagged as a tight fit. */
export const TIGHT_RADIATOR_CLEARANCE_MM = 5;
/** GPU length within this distance of the case limit is flagged as tight. */
export const GPU_TIGHT_CLEARANCE_MM = 10;
/** Air-cooler height violations above this value escalate from warning to danger. */
export const COOLER_DANGER_OVER_MM = 10;
/** Radiator thickness overruns above this value escalate from warning to danger. */
export const RADIATOR_DANGER_OVER_MM = 4;

function unavailable(
  base: Omit<MountOption, 'available' | 'status' | 'reason'>,
  reason: MountReason,
): MountOption {
  return { ...base, available: false, status: 'unavailable', reason };
}

/**
 * Evaluate every radiator mount declared by the case for the selected AIO.
 *
 * - Hard failures (zone missing, glass-top mode, unsupported size, thickness over limit + tolerance)
 *   are `available: false` with a machine-readable `reason` (greyed out in the UI).
 * - Thickness overruns within tolerance are mountable but flagged `conflict`.
 * - Within-limit clearances under 5 mm are flagged `tight`.
 */
export function evaluateRadiatorMounts(
  pcCase: PcCase,
  cooler: AioCooler,
  topGlassMode: boolean,
): MountOption[] {
  const preference = cooler.airflow_options.mount_preference;
  const rank = (zone: RadiatorZone): number => {
    const idx = preference.indexOf(zone);
    return idx === -1 ? 99 : idx;
  };
  const mounts: RadiatorMount[] = [...pcCase.radiator_mounts].sort((a, b) => rank(a.zone) - rank(b.zone));
  const existingSlotIds = new Set(pcCase.fan_slots.map((s) => s.id));
  const spec = cooler.radiator_spec;
  const thickness = spec.total_thickness_mm;

  return mounts.map((mount): MountOption => {
    const supported = [...mount.sizes_mm].sort((a, b) => a - b);
    const over = Math.max(0, thickness - mount.max_thickness_mm);
    const remaining = mount.max_thickness_mm - thickness;
    const base: Omit<MountOption, 'available' | 'status' | 'reason'> = {
      zone: mount.zone,
      thickness_mm: thickness,
      max_thickness_mm: mount.max_thickness_mm,
      over_mm: over,
      remaining_mm: remaining,
      size_mm: spec.size_mm,
      supported_sizes_mm: supported,
      bound_slot_ids: mount.slot_ids.filter((id) => existingSlotIds.has(id)),
    };

    if (topGlassMode && mount.zone === 'top') return unavailable(base, 'top_glass_disabled');
    if (!mount.sizes_mm.includes(spec.size_mm)) return unavailable(base, 'size_unsupported');
    if (over > RADIATOR_THICKNESS_TOLERANCE_MM) return unavailable(base, 'too_thick');

    if (over > 0) return { ...base, available: true, status: 'conflict' };
    if (remaining < TIGHT_RADIATOR_CLEARANCE_MM) return { ...base, available: true, status: 'tight' };
    return { ...base, available: true, status: 'ok' };
  });
}

export function getMountOption(options: MountOption[], zone: RadiatorZone | null | undefined): MountOption | undefined {
  if (!zone) return undefined;
  return options.find((o) => o.zone === zone);
}

/**
 * Pick the default radiator position for a case + AIO:
 * 1. first available mount (no thickness overrun) in the cooler's preference order;
 * 2. otherwise the available mount with the smallest thickness overrun (tie → preference order).
 */
export function pickDefaultMountZone(options: MountOption[], cooler: AioCooler): RadiatorZone | null {
  const preference = cooler.airflow_options.mount_preference;
  const rank = (zone: RadiatorZone): number => {
    const idx = preference.indexOf(zone);
    return idx === -1 ? 99 : idx;
  };
  const available = options.filter((o) => o.available);
  if (available.length === 0) return null;
  const withinLimit = available.filter((o) => o.over_mm <= 0);
  if (withinLimit.length > 0) {
    withinLimit.sort((a, b) => rank(a.zone) - rank(b.zone) || a.over_mm - b.over_mm);
    return withinLimit[0].zone;
  }
  available.sort((a, b) => a.over_mm - b.over_mm || rank(a.zone) - rank(b.zone));
  return available[0].zone;
}

/**
 * Dimensional & radiator compatibility checks for the selected build.
 * Returned issues carry i18n codes (`compat.*`) rendered as yellow / red alert cards.
 */
export function checkCompatibility(
  pcCase: PcCase,
  cooler: Cooler,
  gpu: Gpu,
  mountOptions: MountOption[],
  aioZone: RadiatorZone | null,
): CompatibilityIssue[] {
  const issues: CompatibilityIssue[] = [];
  const clearances = pcCase.clearances_mm;

  // 1. Air cooler height vs case clearance
  if (cooler.type === 'air') {
    const height = cooler.dimensions_mm.height_z;
    const over = height - clearances.max_cooler_height;
    if (over > 0) {
      issues.push({
        code: 'compat.cooler_height',
        severity: over > COOLER_DANGER_OVER_MM ? 'danger' : 'warning',
        params: {
          cooler: cooler.name,
          caseName: pcCase.name,
          height,
          max: clearances.max_cooler_height,
          over,
        },
      });
    }
  }

  // 2. GPU length vs case clearance
  const gpuLength = gpu.dimensions_mm.length;
  const gpuOver = gpuLength - clearances.max_gpu_length;
  if (gpuOver > 0) {
    issues.push({
      code: 'compat.gpu_length',
      severity: 'danger',
      params: {
        gpu: gpu.name,
        caseName: pcCase.name,
        length: gpuLength,
        max: clearances.max_gpu_length,
        over: gpuOver,
      },
    });
  } else if (clearances.max_gpu_length - gpuLength < GPU_TIGHT_CLEARANCE_MM) {
    issues.push({
      code: 'compat.gpu_length_tight',
      severity: 'warning',
      params: {
        gpu: gpu.name,
        caseName: pcCase.name,
        length: gpuLength,
        max: clearances.max_gpu_length,
        remaining: clearances.max_gpu_length - gpuLength,
      },
    });
  }

  // 3. AIO radiator vs the selected mount
  if (cooler.type === 'aio') {
    const option = getMountOption(mountOptions, aioZone);
    const anyAvailable = mountOptions.some((o) => o.available);
    if (!option && !anyAvailable) {
      // None of the case's mounts accepts this radiator size at all
      issues.push({
        code: 'compat.aio_no_mount',
        severity: 'danger',
        params: {
          cooler: cooler.name,
          caseName: pcCase.name,
          size: cooler.radiator_spec.size_mm,
        },
      });
    } else if (!option || !option.available) {
      issues.push({
        code: 'compat.aio_unavailable',
        severity: 'danger',
        params: {
          cooler: cooler.name,
          caseName: pcCase.name,
          zone: option?.zone ?? aioZone ?? 'top',
        },
      });
    } else if (option.over_mm > 0) {
      issues.push({
        code: 'compat.rad_conflict',
        severity: option.over_mm > RADIATOR_DANGER_OVER_MM ? 'danger' : 'warning',
        params: {
          cooler: cooler.name,
          zone: option.zone,
          thickness: option.thickness_mm,
          max: option.max_thickness_mm,
          over: option.over_mm,
        },
      });
    } else if (option.status === 'tight') {
      issues.push({
        code: 'compat.rad_tight',
        severity: 'warning',
        params: {
          cooler: cooler.name,
          zone: option.zone,
          thickness: option.thickness_mm,
          max: option.max_thickness_mm,
          remaining: option.remaining_mm,
        },
      });
    }
  }

  // Dangers first, warnings after.
  const order: Record<CompatibilityIssue['severity'], number> = { danger: 0, warning: 1 };
  return issues.sort((a, b) => order[a.severity] - order[b.severity]);
}
