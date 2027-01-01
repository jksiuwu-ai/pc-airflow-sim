import type {
  AdviceChange,
  AdviceSuggestion,
  AirflowDirection,
  AioFanMode,
  FanState,
  FanZone,
  SimConfig,
  ThermalResult,
} from '../types/hardware';
import {changesFanLayout} from './operatingPoint';
import { evaluateRadiatorMounts } from './compatibility';
import { computeThermal, type ThermalInput } from './thermalCalc';

/**
 * Rule-based fan-setup advisor.
 *
 * Generates candidate fan / radiator modifications from the current config, simulates every
 * candidate with the same thermal engine, scores them on predicted CPU & GPU temperatures,
 * dust ingress and total fan RPM (a proxy for noise), and returns the best distinct suggestions.
 */

export const ADVICE_WEIGHTS = {
  cpuTemp: 1,
  gpuTemp: 1,
  ramTemp: 0.25,
  caseTemp: 0.05,
  dust: 0.06,
  /** Per active fan-RPM percent (sum of rpm_pct over active slots, including AIO-bound slots). */
  rpmWork: 0.0025,
} as const;

/** Minimum objective improvement for a candidate to be offered. */
export const ADVICE_MIN_IMPROVEMENT = 0.2;
/** Up to 6 ranked suggestions (was 3 — three extra options for the user to choose from). */
export const ADVICE_MAX_SUGGESTIONS = 6;

/** Higher is better. */
export function scoreThermal(t: ThermalResult): number {
  let rpmWork = 0;
  for (const f of t.fans) {
    if (!f.disabled && f.state !== 'none') rpmWork += f.rpm_pct;
  }
  return (
    -ADVICE_WEIGHTS.cpuTemp * t.cpu_temp_c -
    ADVICE_WEIGHTS.gpuTemp * t.gpu_temp_c -
    ADVICE_WEIGHTS.ramTemp * t.ram_temp_c -
    ADVICE_WEIGHTS.caseTemp * t.case_avg_temp_c -
    ADVICE_WEIGHTS.dust * t.dust_index -
    ADVICE_WEIGHTS.rpmWork * rpmWork
  );
}

function cloneConfig(c: SimConfig): SimConfig {
  const fans: SimConfig['fans'] = {};
  for (const [id, s] of Object.entries(c.fans)) fans[id] = { ...s };
  return { ...c, fans };
}

function configKey(c: SimConfig): string {
  return JSON.stringify([
    c.airDirection,
    c.aioZone,
    c.aioFanMode,
    c.aioRpmPct,
    Object.entries(c.fans)
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([id, s]) => [id, s.state, s.rpm_pct]),
  ]);
}

function changeKey(ch: AdviceChange): string {
  return JSON.stringify(ch);
}

export function adviseFanConfigs(input: ThermalInput, currentThermal: ThermalResult): AdviceSuggestion[] {
  const { pcCase, cooler, config } = input;

  const calcById = new Map(currentThermal.fans.map((f) => [f.slot.id, f]));
  const candidates: Array<{
    id: string;
    changes: AdviceChange[];
    config: SimConfig;
    headlineKey?: string;
    headlineParams?: Record<string, string | number>;
    hideChanges?: boolean;
  }> = [];

  const add = (
    id: string,
    changes: AdviceChange[],
    mutate: (c: SimConfig) => void,
    meta?: { headlineKey?: string; headlineParams?: Record<string, string | number>; hideChanges?: boolean },
  ): void => {
    if (changes.length === 0) return;
    const c = cloneConfig(config);
    mutate(c);
    candidates.push({ id, changes, config: c, ...meta });
  };

  const fanSetting = (slotId: string): { state: FanState; rpm_pct: number } => {
    const slot = pcCase.fan_slots.find((s) => s.id === slotId);
    const fallback = slot ? { state: slot.default_state, rpm_pct: slot.default_rpm_pct } : { state: 'none' as FanState, rpm_pct: 0 };
    return config.fans[slotId] ?? fallback;
  };

  // -------------------------------------------------------------------------
  // A. Single-slot mutations (state flips / off / on / RPM changes)
  // -------------------------------------------------------------------------
  for (const slot of pcCase.fan_slots) {
    const fc = calcById.get(slot.id);
    if (!fc || fc.disabled || fc.is_radiator) continue;
    const cur = fanSetting(slot.id);

    if (cur.state === 'none') {
      const rpm = slot.default_rpm_pct > 0 ? slot.default_rpm_pct : 60;
      for (const st of ['intake', 'exhaust'] as FanState[]) {
        add(`s:${slot.id}:${st}`, [{ type: 'state', slotId: slot.id, from: 'none', to: st }], (c) => {
          c.fans[slot.id] = { state: st, rpm_pct: rpm };
        });
      }
    } else {
      const other: FanState = cur.state === 'intake' ? 'exhaust' : 'intake';
      add(`s:${slot.id}:${other}`, [{ type: 'state', slotId: slot.id, from: cur.state, to: other }], (c) => {
        c.fans[slot.id] = { state: other, rpm_pct: cur.rpm_pct };
      });
      add(`s:${slot.id}:off`, [{ type: 'state', slotId: slot.id, from: cur.state, to: 'none' }], (c) => {
        c.fans[slot.id] = { state: 'none', rpm_pct: cur.rpm_pct };
      });
      if (cur.rpm_pct < 100) {
        add(`r:${slot.id}:100`, [{ type: 'rpm', slotId: slot.id, from: cur.rpm_pct, to: 100 }], (c) => {
          c.fans[slot.id] = { state: cur.state, rpm_pct: 100 };
        });
      }
      if (cur.rpm_pct > 45) {
        const to = Math.max(30, cur.rpm_pct - 20);
        add(`r:${slot.id}:${to}`, [{ type: 'rpm', slotId: slot.id, from: cur.rpm_pct, to }], (c) => {
          c.fans[slot.id] = { state: cur.state, rpm_pct: to };
        });
      }
    }
  }

  // -------------------------------------------------------------------------
  // B. Composite candidates
  // -------------------------------------------------------------------------
  // B1. Air-cooler direction flip
  if (cooler.type === 'air') {
    const to: AirflowDirection = config.airDirection === 'right_to_left' ? 'left_to_right' : 'right_to_left';
    add('air:dir', [{ type: 'airDirection', from: config.airDirection, to }], (c) => {
      c.airDirection = to;
    });
  }

  // Pair the tower and rear fans as a single change when neither edit alone wins.
  if(cooler.type==='air') for(const dir of cooler.airflow_options.directions){
    const to=dir==='right_to_left'?'exhaust':'intake';
    const rear=currentThermal.fans.filter(f=>!f.disabled&&f.slot.zone==='rear'&&f.state!=='none'&&f.state!==to);
    if(dir===config.airDirection||!rear.length)continue;
    const changes:AdviceChange[]=[{type:'airDirection',from:config.airDirection,to:dir}];
    for(const f of rear)changes.push({type:'state',slotId:f.slot.id,from:f.state,to});
    add('rear:'+dir,changes,c=>{
      c.airDirection=dir;
      for(const f of rear)c.fans[f.slot.id]={state:to,rpm_pct:f.rpm_pct};
    });
  }

  // B2. AIO fan mode / RPM / alternative mount positions
  if (cooler.type === 'aio' && currentThermal.aio_bound && config.aioZone) {
    const otherMode: AioFanMode = config.aioFanMode === 'exhaust' ? 'intake' : 'exhaust';
    add('aio:mode', [{ type: 'aioMode', from: config.aioFanMode, to: otherMode }], (c) => {
      c.aioFanMode = otherMode;
    });
    if (config.aioRpmPct < 100) {
      add('aio:rpm:100', [{ type: 'aioRpm', from: config.aioRpmPct, to: 100 }], (c) => {
        c.aioRpmPct = 100;
      });
    }
    const options = evaluateRadiatorMounts(pcCase, cooler, config.topGlass);
    for (const opt of options) {
      if (!opt.available || opt.zone === config.aioZone || pcCase.converted?.includes(opt.zone) || changesFanLayout(pcCase,config,input.fanModel)) continue;
      const toZone = opt.zone;
      add(`aio:zone:${toZone}`, [{ type: 'aioZone', from: config.aioZone, to: toZone }], (c) => {
        c.aioZone = toZone;
      });
    }
  }

  // B3. Flip an entire zone when all of its editable fans blow the same way
  const zones: FanZone[] = ['top', 'side', 'bottom', 'front', 'rear'];
  for (const zone of zones) {
    const editable = pcCase.fan_slots.filter((s) => {
      const f = calcById.get(s.id);
      return s.zone === zone && f && !f.disabled && !f.is_radiator;
    });
    if (editable.length === 0) continue;
    const states = new Set(editable.map((s) => fanSetting(s.id).state));
    if (states.size !== 1 || states.has('none')) continue;
    const from = [...states][0] as FanState;
    const to: FanState = from === 'intake' ? 'exhaust' : 'intake';
    const changes: AdviceChange[] = editable.map((s) => ({ type: 'state', slotId: s.id, from, to }));
    add(`zone:${zone}:${to}`, changes, (c) => {
      for (const s of editable) {
        const cur = c.fans[s.id] ?? { state: s.default_state, rpm_pct: s.default_rpm_pct };
        c.fans[s.id] = { state: to, rpm_pct: cur.rpm_pct > 0 ? cur.rpm_pct : 60 };
      }
    });
  }

  // B4. Air cooler (right → left) with top-front exhaust stealing its cool intake
  if (cooler.type === 'air' && config.airDirection === 'right_to_left') {
    const socketX = pcCase.layout.cpu_socket_xy.x;
    const stealers = pcCase.fan_slots.filter((s) => {
      const f = calcById.get(s.id);
      return !!f && !f.disabled && !f.is_radiator && s.zone === 'top' && f.state === 'exhaust' && s.pos.x > socketX + 0.05;
    });
    if (stealers.length > 0) {
      add(
        'steal:off',
        stealers.map((s) => ({ type: 'state', slotId: s.id, from: 'exhaust' as FanState, to: 'none' as FanState })),
        (c) => {
          for (const s of stealers) {
            const cur = c.fans[s.id];
            c.fans[s.id] = { state: 'none', rpm_pct: cur?.rpm_pct ?? 0 };
          }
        },
      );
      add(
        'steal:intake',
        stealers.map((s) => ({ type: 'state', slotId: s.id, from: 'exhaust' as FanState, to: 'intake' as FanState })),
        (c) => {
          for (const s of stealers) {
            const cur = c.fans[s.id];
            c.fans[s.id] = { state: 'intake', rpm_pct: cur && cur.rpm_pct > 0 ? cur.rpm_pct : 60 };
          }
        },
      );
    }
  }

  // B4b. Top-panel case fans blowing down (heat-retention / recirculation):
  //      offer turning them off, or flipping the whole editable top row to exhaust.
  const editableTop = pcCase.fan_slots.filter((s) => {
    const f = calcById.get(s.id);
    return s.zone === 'top' && !!f && !f.disabled && !f.is_radiator;
  });
  const topIntakes = editableTop.filter((s) => fanSetting(s.id).state === 'intake');
  if (topIntakes.length > 0) {
    add(
      'topintake:off',
      topIntakes.map((s) => ({ type: 'state', slotId: s.id, from: 'intake' as FanState, to: 'none' as FanState })),
      (c) => {
        for (const s of topIntakes) {
          const cur = c.fans[s.id];
          c.fans[s.id] = { state: 'none', rpm_pct: cur?.rpm_pct ?? 0 };
        }
      },
    );
  }
  const topNonExhaust = editableTop.filter((s) => fanSetting(s.id).state !== 'exhaust');
  if (topNonExhaust.length > 0) {
    add(
      'top:exhaust',
      topNonExhaust.map((s) => ({
        type: 'state',
        slotId: s.id,
        from: fanSetting(s.id).state,
        to: 'exhaust' as FanState,
      })),
      (c) => {
        for (const s of topNonExhaust) {
          const cur = fanSetting(s.id);
          c.fans[s.id] = {
            state: 'exhaust',
            rpm_pct: cur.state === 'none' ? (s.default_rpm_pct > 0 ? s.default_rpm_pct : 65) : cur.rpm_pct,
          };
        }
      },
    );
  }

  // B5. Activate every empty editable slot at its default direction / RPM
  const emptySlots = pcCase.fan_slots.filter((s) => {
    const f = calcById.get(s.id);
    if (!f || f.disabled || f.is_radiator) return false;
    return fanSetting(s.id).state === 'none';
  });
  if (emptySlots.length > 0) {
    const targetState = (slotId: string): FanState => {
      const slot = pcCase.fan_slots.find((s) => s.id === slotId);
      return slot && slot.default_state !== 'none' ? slot.default_state : 'intake';
    };
    const changes: AdviceChange[] = emptySlots.map((s) => ({
      type: 'state',
      slotId: s.id,
      from: 'none',
      to: targetState(s.id),
    }));
    add('fill:all', changes, (c) => {
      for (const s of emptySlots) {
        c.fans[s.id] = {
          state: targetState(s.id),
          rpm_pct: s.default_rpm_pct > 0 ? s.default_rpm_pct : 60,
        };
      }
    });
  }

  // Compare a moderate speed increase before suggesting full speed.
  for(const boost of [20,10]) {
    const changes: AdviceChange[] = [];
    for (const s of pcCase.fan_slots) {
      const f = calcById.get(s.id);
      if (!f || f.disabled || f.is_radiator) continue;
      const cur = fanSetting(s.id);
      if (cur.state === 'none') continue;
      const to = Math.min(100, cur.rpm_pct + boost);
      if (to > cur.rpm_pct) changes.push({ type: 'rpm', slotId: s.id, from: cur.rpm_pct, to });
    }
    if (changes.length > 0) {
      add('rpm:boost'+boost, changes, (c) => {
        for (const s of pcCase.fan_slots) {
          const f = calcById.get(s.id);
          if (!f || f.disabled || f.is_radiator) continue;
          const cur = c.fans[s.id];
          if (!cur || cur.state === 'none') continue;
          c.fans[s.id] = { state: cur.state, rpm_pct: Math.min(100, cur.rpm_pct + boost) };
        }
        if (cooler.type === 'aio' && currentThermal.aio_bound) {
          c.aioRpmPct = Math.min(100, c.aioRpmPct + boost);
        }
      });
    }
  }

  // B7. Max cooling preset: every active editable fan + AIO radiator fans at 100 %
  {
    const changes: AdviceChange[] = [];
    for (const s of pcCase.fan_slots) {
      const f = calcById.get(s.id);
      if (!f || f.disabled || f.is_radiator) continue;
      const cur = fanSetting(s.id);
      if (cur.state === 'none') continue;
      if (cur.rpm_pct < 100) changes.push({ type: 'rpm', slotId: s.id, from: cur.rpm_pct, to: 100 });
    }
    if (cooler.type === 'aio' && currentThermal.aio_bound && config.aioRpmPct < 100) {
      changes.push({ type: 'aioRpm', from: config.aioRpmPct, to: 100 });
    }
    if (changes.length > 0) {
      add(
        'preset:max',
        changes,
        (c) => {
          for (const s of pcCase.fan_slots) {
            const f = calcById.get(s.id);
            if (!f || f.disabled || f.is_radiator) continue;
            const cur = c.fans[s.id];
            if (!cur || cur.state === 'none') continue;
            c.fans[s.id] = { state: cur.state, rpm_pct: 100 };
          }
          if (cooler.type === 'aio' && currentThermal.aio_bound) c.aioRpmPct = 100;
        },
        { headlineKey: 'advice.headline.max', hideChanges: true },
      );
    }
  }

  // -------------------------------------------------------------------------
  // C. Simulate, score & select
  // -------------------------------------------------------------------------
  return rankCandidates(input, currentThermal, candidates, computeThermal);
}

/** Re-score only the zonal shortlist with the same CFD estimator as the current build. */
export function refineAdvice(input: ThermalInput, current: ThermalResult, shortlist: AdviceSuggestion[],
  estimate: (candidate: ThermalInput) => ThermalResult) {
  return rankCandidates(input, current, shortlist.map(s => ({ ...s, config: s.nextConfig })), estimate);
}

function rankCandidates(input: ThermalInput, currentThermal: ThermalResult,
  candidates: (Pick<AdviceSuggestion, 'id' | 'changes' | 'headlineKey' | 'headlineParams' | 'hideChanges'> & { config: SimConfig })[],
  estimate: (candidate: ThermalInput) => ThermalResult): AdviceSuggestion[] {
  const baseScore = scoreThermal(currentThermal);
  const seen = new Set<string>([configKey(input.config)]);
  const scored: AdviceSuggestion[] = [];
  for (const cand of candidates) {
    const key = configKey(cand.config);
    if (seen.has(key)) continue;
    seen.add(key);
    const t = estimate({ ...input, config: cand.config });
    const score = scoreThermal(t);
    const improvement = score - baseScore;
    if (!Number.isFinite(improvement) || improvement < ADVICE_MIN_IMPROVEMENT) continue;
    const deltaCpu = t.cpu_temp_c - currentThermal.cpu_temp_c;
    const deltaGpu = t.gpu_temp_c - currentThermal.gpu_temp_c;
    const deltaRam = t.ram_temp_c - currentThermal.ram_temp_c;
    const deltaCase = t.case_avg_temp_c - currentThermal.case_avg_temp_c;
    const deltaDust = t.dust_index - currentThermal.dust_index;
    const meaningful = Math.abs(deltaCpu) >= 0.3 || Math.abs(deltaGpu) >= 0.3 || Math.abs(deltaDust) >= 6;
    if (!meaningful) continue;
    scored.push({
      id: cand.id,
      changes: cand.changes,
      nextConfig: cand.config,
      ...(cand.headlineKey ? { headlineKey: cand.headlineKey, headlineParams: cand.headlineParams, hideChanges: cand.hideChanges } : {}),
      predicted: {
        cpu_temp_c: t.cpu_temp_c,
        gpu_temp_c: t.gpu_temp_c,
        ram_temp_c: t.ram_temp_c,
        case_avg_temp_c: t.case_avg_temp_c,
        dust_index: t.dust_index,
        dust_level: t.dust_level,
        pressure: t.pressure,
        pressure_pct: t.pressure_pct,
        effective_exchange_cfm: t.effective_exchange_cfm,
        derate_factor: t.derate_factor,
      },
      delta_cpu: deltaCpu,
      delta_gpu: deltaGpu,
      delta_ram: deltaRam,
      delta_case: deltaCase,
      delta_dust: deltaDust,
      improvement,
    });
  }

  scored.sort((a, b) => b.improvement - a.improvement);
  const picked: AdviceSuggestion[] = [];
  for (const s of scored) {
    if (picked.length >= ADVICE_MAX_SUGGESTIONS) break;
    const sKeys = s.changes.map(changeKey);
    // Skip a suggestion whose changes are a strict subset of an already-picked (stronger) one.
    const redundant = picked.some((p) => {
      const pSet = new Set(p.changes.map(changeKey));
      return pSet.size > sKeys.length && sKeys.every((k) => pSet.has(k));
    });
    if (redundant) continue;
    picked.push(s);
  }
  return picked;
}
