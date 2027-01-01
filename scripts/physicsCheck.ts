import assert from 'node:assert/strict';
import {hardwareData as data} from '../src/data';
import {resolveBuild,sanitizeConfig,createDefaultConfig,changeCase,changeCooler} from '../src/engine/build';
import {computeThermal} from '../src/engine/thermalCalc';
import {decodeShareHash,encodeShareHash} from '../src/utils/shareState';
import type {SimConfig} from '../src/types/hardware';

const base=createDefaultConfig(data);
let count=0,maxResidual=0,maxHeat=0;
function run(p:Partial<SimConfig>){
 const config=sanitizeConfig({...base,...p},data);
 const hash=encodeShareHash(config);
 assert.equal(encodeShareHash(decodeShareHash('#'+hash,data)!),hash);
 const build=resolveBuild(data,config);
 const t=computeThermal({...build,config,fanModel:data.fans.find(f=>f.id===config.fanModelId)});
 const x=t.physics;
 maxResidual=Math.max(maxResidual,Math.abs(x.residual));
 maxHeat=Math.max(maxHeat,Math.abs(x.heatError));
 for(const value of [t.cpu_temp_c,t.gpu_temp_c,t.dT_bulk_c,t.dT_cpu_intake_c,t.dT_gpu_intake_c,x.coolant??0,x.pressure])assert(Number.isFinite(value));
 assert(Math.abs(x.residual)<.1 && Math.abs(x.heatError)<1e-6);
 assert(t.power_cpu_w<=x.requestedCpu&&t.power_gpu_w<=x.requestedGpu);
 assert(t.cpu_temp_c<=build.cpu.thermal_spec.tj_max_c&&t.gpu_temp_c<=build.gpu.thermal_spec.tj_max_c);
 count++;
 return t;
}
for(const pc of data.cases)for(const load of ['idle','gaming','stress'] as const)
 for(const pct of [0,1,4,10,30,100])for(const aioFanMode of ['intake','exhaust'] as const){
 const t=run({...changeCase(base,data,pc.id),load,aioFanMode,aioRpmPct:pct,pumpPct:pct,gpuPct:pct});
 if(!pct)assert.equal(t.physics.gpuSpeed,0);
}
assert(run({pumpPct:0,cpuW:240}).power_cpu_w<run({pumpPct:100,cpuW:240}).power_cpu_w);
assert(run({gpuPct:0,gpuW:400}).power_gpu_w<run({gpuPct:100,gpuW:400}).power_gpu_w);
const c5={...changeCooler(changeCase(base,data,'antec_c5_argb'),data,'thermalright_ps120_se'),fanModelId:'arctic_p14_pwm_pst'};
const mixed=run({...c5,zoneFans:{top:'stock',bottom:'arctic_p12_max'},towerPct:45,cpuW:90,gpuW:350});
assert.equal(mixed.fans.filter(f=>f.slot.zone==='top').length,3);
assert.equal(mixed.fans.filter(f=>f.slot.zone==='side'&&f.slot.size_mm===140).length,2);
assert(run({...c5,towerPct:100}).cpu_temp_c<run({...c5,towerPct:25}).cpu_temp_c);
console.log({count,maxResidual,maxHeat});
