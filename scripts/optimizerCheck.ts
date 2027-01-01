import assert from 'node:assert/strict';
import {hardwareData as data} from '../src/data';
import {resolveBuild} from '../src/engine/build';
import {defaults, optimize, active, mean, goals, type Search} from '../src/engine/optimizer';
import {experimentData} from './content/experiments';
import {decodeShareHash,encodeShareHash} from '../src/utils/shareState';
import {refineThermal} from '../src/engine/cfd/localHeat';
const {tests}=experimentData(data);
function check(search:Search,budget:number,speed:number){
 const {picks}=search;
 assert(picks.overall && picks.cpu && picks.gpu && picks.mean);
 for(const g of goals){
   const r=picks[g];
   if(!r)continue;
   assert(r.count<=budget && active(r.t).every(f=>f.rpm_pct<=speed));
   assert(r.t.local_heat);
   assert(picks.cpu.t.cpu_temp_raw_c<=r.t.cpu_temp_raw_c);
   assert(picks.gpu.t.gpu_temp_raw_c<=r.t.gpu_temp_raw_c);
   assert(mean(picks.mean.t)<=mean(r.t));
   const hash=encodeShareHash(r.config);
   const saved=decodeShareHash('#'+hash,data)!;
   assert.equal(encodeShareHash(saved),hash);
   const t=refineThermal({...resolveBuild(data,saved),config:saved});
   assert.equal(t.cpu_temp_c,r.t.cpu_temp_c);
   assert.equal(t.gpu_temp_c,r.t.gpu_temp_c);
 }
}
const cfg=tests[0][0].cfg;
const input={...resolveBuild(data,cfg),config:cfg};
const picks=optimize(input,{...defaults,budget:6,speed:70});
check(picks,6,70);
assert(goals.every(g=>picks.picks[g]));
const capped=optimize(input,{...defaults,speed:60,existing:true,positive:true,cpu:45,gpu:45});
check(capped,3,60);
assert(!capped.picks.quiet);
for(const r of Object.values(capped.picks))if(r)assert(!r.extra && r.t.pressure==='positive');
const aio=tests[3][0].cfg;
const water={...resolveBuild(data,aio),config:aio};
const fixed=optimize(water,{...defaults,budget:5});
check(fixed,5,80);
for(const r of Object.values(fixed.picks))if(r)assert.equal(r.config.aioZone,aio.aioZone);
check(optimize(water,{...defaults,move:true,budget:6}),6,80);
assert(!optimize(water,{...defaults,budget:1}).picks.overall);
const glass=tests[6][1].cfg;
const roof=optimize({...resolveBuild(data,glass),config:glass},defaults);
for(const r of Object.values(roof.picks))if(r)assert(active(r.t).every(f=>f.slot.zone!=='top'));
console.log('Optimizer ranking, round trips, CFD, inventory, caps, pressure, glass and radiator checks passed');
