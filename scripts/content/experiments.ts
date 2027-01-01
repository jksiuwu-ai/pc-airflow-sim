import { type HardwareData } from '../../src/data';
import { resolveBuild, sanitizeConfig } from '../../src/engine/build';
import { refineThermal } from '../../src/engine/cfd/localHeat';
import { evaluateRadiatorMounts } from '../../src/engine/compatibility';
import { encodeShareHash, decodeShareHash } from '../../src/utils/shareState';
import type { PcCase, SimConfig, ThermalResult } from '../../src/types/hardware';

type Row = { cfg: SimConfig; t: ThermalResult; hash: string };
const cache = new WeakMap<HardwareData, Map<string, Row>>();
export const slugs = ['fan-count','gpu-plume','pressure','radiator','all-intake','bottom-intake','o11-vision','rtx-5090','fan-mistakes','model-check'] as const;

export function experimentData(data: HardwareData) {
  if (!cache.has(data)) cache.set(data, new Map());
  const memo = cache.get(data)!;
  const o11 = 'lian_li_o11_vision_compact';
  function run(intake: string, exhaust: string, patch: Partial<SimConfig> = {}): Row {
    const pc = data.cases.find(c => c.id === (patch.caseId ?? o11))!;
    const inside = intake.split(' ').filter(Boolean), outside = exhaust.split(' ').filter(Boolean);
    const fans: SimConfig['fans'] = {};
    for (const slot of pc.fan_slots) {
      const state = inside.includes(slot.id) ? 'intake' : outside.includes(slot.id) ? 'exhaust' : 'none';
      fans[slot.id] = { state, rpm_pct: state === 'none' ? 0 : 70 };
    }
    if ([...inside,...outside].some(id => !fans[id] || (inside.includes(id) && outside.includes(id)))) throw Error(pc.id);
    const cfg = sanitizeConfig({ caseId: pc.id, cpuId: 'amd_9800x3d', gpuId: 'rtx_5090',
      coolerId: 'thermalright_ps120_se', ambientC: 24, load: 'gaming', fans, ...patch }, data);
    const hash = encodeShareHash(cfg);
    const saved = memo.get(hash);
    if (saved) return saved;
    const decoded = decodeShareHash('#' + hash, data);
    if (!decoded || encodeShareHash(decoded) !== hash) throw Error('Invalid lab link: ' + hash);
    const build = resolveBuild(data, decoded);
    const { cooler, gpu } = build;
    const fits = cooler.type === 'air' ? cooler.dimensions_mm.height_z <= pc.clearances_mm.max_cooler_height
      : cfg.aioZone === patch.aioZone && evaluateRadiatorMounts(pc, cooler, false).some(m => m.zone === cfg.aioZone && m.available && m.over_mm <= 0);
    if (!fits || gpu.dimensions_mm.length > pc.clearances_mm.max_gpu_length || gpu.id !== (patch.gpuId ?? 'rtx_5090') || cooler.id !== (patch.coolerId ?? 'thermalright_ps120_se')) throw Error('Invalid hardware: ' + hash);
    const t = refineThermal({ ...build, config: decoded });
    if (!Number.isFinite(t.cpu_temp_c + t.gpu_temp_c)) throw Error(hash);
    const row = { cfg, t, hash };
    memo.set(hash, row);
    return row;
  }
  const side = 'side_2 side_3', bottom = 'bot_1 bot_2 bot_3', top = 'top_1 top_2 top_3', rear = 'rear_1';
  const both = side + ' ' + bottom;
  const tower = (patch: Partial<SimConfig> = {}) => run(side, rear, patch);
  const rad = (aioZone: 'top'|'front', aioFanMode: 'exhaust'|'intake') =>
    run(aioZone === 'top' ? 'front_1 front_2' : '', aioZone === 'top' ? rear : rear + ' top_1 top_2',
      { caseId:'fractal_design_north_xl', coolerId:'nzxt_kraken_elite_360', gpuId:'rtx_5070', aioZone, aioFanMode, aioRpmPct:70 });
  const tests = [
    [tower(),run(both,rear),run(both,rear+' '+top)],
    ['rtx_5070','rtx_5080','rtx_5090'].map(gpuId=>tower({gpuId})),
    [run(side+' bot_2',rear),run(side,rear+' bot_2'),run('side_2',rear+' bot_2 side_3')],
    [rad('top','exhaust'),rad('top','intake'),rad('front','intake')],
    [run(both+' '+rear,''),run(both,rear),run(side+' bot_1 bot_2',rear+' bot_3')],
    [tower(),run(side+' bot_2',rear),run(both,rear)],
    [run(both,rear),run(both,rear,{topGlass:true}),run(both,rear+' rear_2',{topGlass:true})],
    (['idle','gaming','stress'] as const).map(load=>run(both,rear,{load,psuId:'asus_rog_thor_1200p2'})),
    [tower(),tower({airDirection:'left_to_right'}),run('side_2 side_3 rear_1','',{airDirection:'left_to_right'})],
    [19,24,29].map(ambientC=>tower({ambientC})),
  ];
  function layouts(pc: PcCase) {
    const slots = (z:string) => pc.fan_slots.filter(s=>s.zone===z).map(s=>s.id);
    const supply = [...slots('front'),...slots('side'),...slots('bottom')];
    const out = [...slots('rear'),...slots('top')];
    const selected = [...supply.slice(0,2)];
    if (slots('bottom').length && !selected.some(s=>s.startsWith('bot'))) selected.push(slots('bottom')[0]);
    const combo = (ins:string[],outs:string[],load:SimConfig['load']) =>
      run(ins.join(' '),outs.join(' '),{caseId:pc.id,gpuId:'rtx_5070',load});
    return [combo(supply.slice(0,1),out.slice(0,1),'gaming'),combo(selected,[out[0],slots('top')[0]],'gaming'),
      combo(selected,[out[0],slots('top')[0]],'stress'),combo(supply,out,'stress')];
  }
  return { tests, layouts };
}
export type { Row };
