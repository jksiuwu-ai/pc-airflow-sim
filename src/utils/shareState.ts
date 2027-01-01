import type { HardwareData } from '../data';
import { DEFAULT_BUILD, createDefaultConfig, sanitizeConfig } from '../engine/build';
import type { FanState, LoadMode, RadiatorZone, SimConfig } from '../types/hardware';

/**
 * URL hash state codec for shareable builds.
 *
 * Format (v1, URLSearchParams-compatible):
 *   #v=1&case=...&cpu=...&gpu=...&cooler=...&fan=<fanModelId>&psu=<psuId>&amb=24&load=gaming&glass=0
 *    &dir=r2l|r2l &aio=<zone>.<x|i>.<rpm>&fans=<slot>:<n|i|e><rpm>,...
 *   `fan` is omitted when the case-default fan profile is active; `psu` is omitted for the default PSU.
 */

const FAN_STATE_TO_CODE: Record<FanState, string> = { none: 'n', intake: 'i', exhaust: 'e' };
const CODE_TO_FAN_STATE: Record<string, FanState> = { n: 'none', i: 'intake', e: 'exhaust' };

const VALID_LOADS: LoadMode[] = ['idle', 'gaming', 'stress'];

export function encodeShareHash(config: SimConfig): string {
  const params = new URLSearchParams();
  params.set('v', '1');
  params.set('case', config.caseId);
  params.set('cpu', config.cpuId);
  params.set('gpu', config.gpuId);
  params.set('cooler', config.coolerId);
  if (config.fanModelId) params.set('fan', config.fanModelId);
  if (config.psuId && config.psuId !== DEFAULT_BUILD.psuId) params.set('psu', config.psuId);
  for(const k of ['towerPct','gpuPct','pumpPct','cpuW','gpuW'] as const)if(config[k]!==undefined)params.set(k,String(config[k]));
  for(const [slot,id] of Object.entries(config.slotFans??{}).sort())params.set('slot_'+slot,id);
  for(const [z,id] of Object.entries(config.zoneFans??{}))params.set('fan_'+z,id);
  if(config.gpuRoute && config.gpuRoute!=='auto') params.set('route',config.gpuRoute);
  if(config.rearGapMm!==undefined && config.rearGapMm!==300) params.set('gap',String(config.rearGapMm));
  params.set('amb', String(config.ambientC));
  params.set('load', config.load);
  params.set('glass', config.topGlass ? '1' : '0');
  params.set('dir', config.airDirection === 'right_to_left' ? 'r2l' : 'l2r');
  if (config.aioZone) {
    params.set('aio', `${config.aioZone}.${config.aioFanMode === 'exhaust' ? 'x' : 'i'}.${Math.round(config.aioRpmPct)}`);
  }
  const fans = Object.entries(config.fans)
    .map(([id, s]) => `${id}:${FAN_STATE_TO_CODE[s.state]}${Math.round(s.rpm_pct)}`)
    .join(',');
  if (fans) params.set('fans', fans);
  return params.toString();
}

/**
 * Decode a hash (with or without leading '#') into a fully sanitized SimConfig.
 * Returns null for missing / unrecognised / corrupted payloads.
 */
export function decodeShareHash(hash: string, data: HardwareData): SimConfig | null {
  const raw = hash.startsWith('#') ? hash.slice(1) : hash;
  if (!raw) return null;
  let params: URLSearchParams;
  try {
    params = new URLSearchParams(raw);
  } catch {
    return null;
  }
  if (params.get('v') !== '1') return null;

  const base = createDefaultConfig(data);
  const num = (key: string): number | undefined => {
    const v = params.get(key);
    if (v === null || v.trim() === '') return undefined;
    const n = Number(v);
    return Number.isFinite(n) ? n : undefined;
  };

  const loadParam = params.get('load') as LoadMode | null;
  const aioParts = (params.get('aio') ?? '').split('.');
  const aioRpmParsed = aioParts.length >= 3 ? Number(aioParts[2]) : undefined;

  // First pass: hardware + environment (fans get the new case's defaults).
  const firstPass = sanitizeConfig(
    {
      caseId: params.get('case') ?? base.caseId,
      cpuId: params.get('cpu') ?? base.cpuId,
      gpuId: params.get('gpu') ?? base.gpuId,
      coolerId: params.get('cooler') ?? base.coolerId,
      fanModelId: params.get('fan'),
      psuId: params.get('psu') ?? base.psuId,
      slotFans:Object.fromEntries(Array.from(params).filter(([key])=>key.startsWith('slot_')).map(([key,id])=>[key.slice(5),id])),
      zoneFans:Object.fromEntries(['front','side','top','bottom','rear'].filter(z=>params.has('fan_'+z)).map(z=>[z,params.get('fan_'+z)])),
      ...Object.fromEntries(['towerPct','gpuPct','pumpPct','cpuW','gpuW'].filter(k=>params.has(k)).map(k=>[k,num(k)])),
      gpuRoute:(params.get('route')??'auto') as SimConfig['gpuRoute'],
      rearGapMm:params.has('gap')?num('gap')??300:300,
      ambientC: num('amb') ?? base.ambientC,
      load: loadParam && VALID_LOADS.includes(loadParam) ? loadParam : base.load,
      topGlass: params.get('glass') === '1',
      airDirection: params.get('dir') === 'l2r' ? 'left_to_right' : 'right_to_left',
      aioZone: aioParts[0] ? (aioParts[0] as RadiatorZone) : null,
      aioFanMode: aioParts[1] === 'i' || aioParts[1] === 'intake' ? 'intake' : 'exhaust',
      aioRpmPct: aioRpmParsed !== undefined && Number.isFinite(aioRpmParsed) ? aioRpmParsed : undefined,
    },
    data,
  );

  // Second pass: per-slot fan overrides.
  const fansParam = params.get('fans');
  if (!fansParam) return firstPass;

  const fans = { ...firstPass.fans };
  for (const entry of fansParam.split(',')) {
    const [id, code] = entry.split(':');
    if (!id || !code) continue;
    if (!(id in fans)) continue;
    const state = CODE_TO_FAN_STATE[code.charAt(0)];
    const rpm = Number(code.slice(1));
    if (!state || !Number.isFinite(rpm)) continue;
    fans[id] = { state, rpm_pct: Math.min(100, Math.max(0, Math.round(rpm))) };
  }
  return sanitizeConfig({ ...firstPass, fans }, data);
}
