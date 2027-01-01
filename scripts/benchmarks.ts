import assert from 'node:assert/strict';
import type { HardwareData } from '../src/data';
import { createDefaultConfig, resolveBuild, changeCase, changeCooler, sanitizeConfig } from '../src/engine/build';
import { refineThermal } from '../src/engine/cfd/localHeat';

export function fixtures(data:HardwareData){
function tower(caseId: string) {
  const preset = changeCooler(changeCase(createDefaultConfig(data), data, caseId), data, 'noctua_nh_d15');
  const config = sanitizeConfig({ ...preset, gpuId: 'rtx_3080', load: 'gaming' }, data);
  assert.equal(config.caseId, caseId);
  return structuredClone({ ...resolveBuild(data, config), config });
}

// Calibration fixtures, NOT independent validation. No direct inlet probes were published.
// https://www.comptoir-hardware.com/articles/cartes-graphiques/42399-test-nvidia-geforce-rtx-3080.html?start=20
// Cosmos II, NH-D15 SE, loaded 3080 FE vs 2080 Ti FE: CPU +2 C.
// North XL geometry, fixed RPM, CFM, CPU, previous GPU power and through-flow
// are proxies. Vary just the card power and directed fraction to isolate the effect.
const newer = tower('fractal_design_north_xl');
for (const slot of newer.pcCase.fan_slots) {
  const id = slot.id;
  newer.config.fans[id] = {
    state: id === 'front_2' ? 'intake' : ['top_1', 'top_2', 'rear_1'].includes(id) ? 'exhaust' : 'none',
    rpm_pct: 70,
  };
  if (slot.zone === 'top') Object.assign(slot, { size_mm: 140, max_cfm: 84 });
  if (id === 'front_2') Object.assign(slot, { size_mm: 200, max_cfm: 145 });
}
const older = structuredClone(newer);
older.gpu.power_w.gaming = 260;
older.gpu.thermal_spec.flow_through_ratio = 0.1;
const a = refineThermal(newer);
const b = refineThermal(older);
const cpuDelta = a.cpu_temp_c - b.cpu_temp_c;
// https://gamersnexus.net/hwreviews/3624-corsair-4000d-airflow-case-review-vs-solid-panel
// Two stock fans, GPU delta +4 C, CPU +9 C. Fit ONLY GPU response.
// Different heat sources and estimated solid-panel impedance; report CPU residual.
const mesh = tower('corsair_4000d_airflow');
for (const slot of mesh.pcCase.fan_slots) {
  mesh.config.fans[slot.id] = {
    state: slot.id === 'front_2' ? 'intake' : slot.zone === 'rear' ? 'exhaust' : 'none',
    rpm_pct: 100,
  };
}
const solid = structuredClone(mesh);
for (const slot of solid.pcCase.fan_slots) if (slot.zone === 'front') slot.panel_impedance = 0.65;
const open = refineThermal(mesh);
const closed = refineThermal(solid);
const gpuDelta = closed.gpu_temp_c - open.gpu_temp_c;
return {tower,a,b,newer,older,mesh,solid,open,closed,cpuDelta,gpuDelta};
}

function calculate(data:HardwareData) {
 const {tower,a,b,newer,older,mesh,solid,open,closed}=fixtures(data);
 const gpu=tower('lian_li_lancool_217');
 gpu.config.load='stress';
 for(const s of gpu.pcCase.fan_slots) {
   const intake=s.zone==='front'||['bot_1','bot_2'].includes(s.id);
   gpu.config.fans[s.id]={state:intake?'intake':s.zone==='rear'?'exhaust':'none',rpm_pct:100};
 }
 const cpu=structuredClone(gpu);
 for(const s of cpu.pcCase.fan_slots) if(s.zone==='front')s.pos.y-=.065;
 const high=refineThermal(cpu),low=refineThermal(gpu);
 const gn='https://gamersnexus.net/';
 const panel=gn+'hwreviews/3624-corsair-4000d-airflow-case-review-vs-solid-panel';
 const lancool=gn+'cases/lian-li-lancool-217-case-review-thermal-benchmarks-noise-cable-management';
 const snapshot=(i:typeof gpu,r:typeof high)=>({
   config:i.config,slots:i.pcCase.fan_slots,throughFlow:i.gpu.thermal_spec.flow_through_ratio,
   watts:[r.power_cpu_w,r.power_gpu_w],cpu:r.cpu_temp_c,gpu:r.gpu_temp_c
 });
 function row(role:string,label:string,source:string,conditions:string,sensor:'cpu'|'gpu',published:number,
   before:ReturnType<typeof snapshot>,after:ReturnType<typeof snapshot>,aboveAmbient:number[]|null=null){
   const model=after[sensor]-before[sensor];
   return {role,label,source,conditions,sensor,aboveAmbient,published,model:+model.toFixed(2),
     error:+(model-published).toFixed(2),before,after};
 }
 return [
 row('calibration','2080 Ti FE → 3080 FE','https://www.comptoir-hardware.com/articles/cartes-graphiques/42399-test-nvidia-geforce-rtx-3080.html?start=20','Imported Cosmos II reference. North XL proxy with modified fans and GPU power.','cpu',2,snapshot(older,b),snapshot(newer,a)),
 ...(['gpu','cpu'] as const).map((s,i)=>row(i?'diagnostic':'calibration','4000D Airflow → 4000D',panel,'Two stock fans. Solid front resistance estimated.',s,i?9:4,snapshot(mesh,open),snapshot(solid,closed),i?[50,59]:[51,55])),
 ...(['gpu','cpu'] as const).map((s,i)=>row('holdout','Lancool 217 CPU → GPU',lancool,'Full speed. Proxy front fans move down 6.5% of case height. CPU difference rounded.',s,i?0:-3,snapshot(cpu,high),snapshot(gpu,low),i?null:[43,40]))
 ];
}
const cache=new WeakMap<HardwareData,ReturnType<typeof calculate>>();
export function benchmarkReport(data:HardwareData){
 if(!cache.has(data))cache.set(data,calculate(data));
 return {units:'°C, after minus before. Error = model minus published. Watts in CPU/GPU order.',
   scope:'Surrogate builds only. Config and slots describe the simulation. Unreported test conditions are unknown.',
   rows:cache.get(data)!};
}
