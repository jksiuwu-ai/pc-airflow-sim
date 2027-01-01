import assert from 'node:assert/strict';
import {hardwareData as data} from '../src/data';
import {resolveBuild,sanitizeConfig} from '../src/engine/build';
import {computeThermal} from '../src/engine/thermalCalc';
import {refineThermal} from '../src/engine/cfd/localHeat';
import {optimize,defaults} from '../src/engine/optimizer';
import {decodeShareHash,encodeShareHash} from '../src/utils/shareState';
import {routes,type Route} from '../src/engine/rear';
import type {SimConfig,FanState} from '../src/types/hardware';

const pc=data.cases.find(p=>p.id==='antec_c5_argb')!;
function setup(rear:FanState,dir:SimConfig['airDirection'],gpuRoute:Route='auto',rearGapMm=300){
 const fans:SimConfig['fans']={};
 for(const slot of pc.fan_slots){
   const state=slot.zone==='rear'?rear:slot.zone==='top'?slot.id==='top_1'?'exhaust':'none':'intake';
   fans[slot.id]={state,rpm_pct:state==='none'?0:80};
 }
 const config=sanitizeConfig({caseId:pc.id,cpuId:'amd_9800x3d',gpuId:'rtx_5090',fanModelId:'arctic_p14_pwm_pst',psuId:'corsair_rm1000x',coolerId:'thermalright_ps120_se',load:'gaming',ambientC:24,airDirection:dir,gpuRoute,rearGapMm,fans},data);
 const hash=encodeShareHash(config);
 assert.equal(encodeShareHash(decodeShareHash('#'+hash,data)!),hash);
 return {...resolveBuild(data,config),config,fanModel:data.fans.find(f=>f.id===config.fanModelId)};
}
const rev='left_to_right',std='right_to_left';
for(const route of Object.keys(routes) as Route[])for(const gap of [20,100,300,600]){
 for(const rear of ['none','intake','exhaust'] as const)for(const dir of [rev,std] as const){
   const input=setup(rear,dir,route,gap);
   const t=computeThermal(input),b=t.bracket;
   assert(Math.abs(b.rearW+b.internalW-t.power_gpu_w)<1e-6);
   assert(b.upW<=b.internalW && b.returnedW>=0 && b.returnedW<=b.cfm*0.569*(b.outletC-24)+0.01);
   assert(Math.abs(t.total_exhaust_cfm-b.cfm-t.fans.filter(f=>f.state==='exhaust').reduce((sum,f)=>sum+f.effective_cfm,0))<1e-6);
   assert.equal(b.competition>0,rear==='exhaust'&&dir===rev);
   assert.equal(b.feed>0,rear==='intake'&&dir===rev);
   assert.equal(b.returnedW>0,rear==='intake');
   assert.equal(b.impactC>0,rear==='intake');
   if(rear!=='intake')assert(!t.diagnostics.some(d=>d.code==='diag.tower_fresh_rear'));
 }
}
for(const [rear,dir,gap] of [['exhaust',rev,300],['exhaust',std,300],['intake',rev,300],['intake',rev,50]] as const){
 const input=setup(rear,dir,'auto',gap);
 const t=refineThermal(input);
 console.log(rear,dir,gap,'CPU GPU rearW CFM returnW impactC',...[t.cpu_temp_c,t.gpu_temp_c,t.bracket.rearW,t.bracket.cfm,t.bracket.returnedW,t.bracket.impactC].map(x=>x.toFixed(2)));
}
const near=computeThermal(setup('intake',rev,'auto',50));
const far=computeThermal(setup('intake',rev));
assert(near.bracket.cfm<far.bracket.cfm && near.bracket.returnedW>far.bracket.returnedW);
assert(near.bracket.impactC>far.bracket.impactC);
assert.equal(sanitizeConfig({rearGapMm:1},data).rearGapMm,20);
assert.equal(sanitizeConfig({rearGapMm:999},data).rearGapMm,600);
const original=setup('exhaust',rev);
const locked=optimize(original,{...defaults,lockTower:true},2);
const free=optimize(original,defaults,2);
assert(free.tested>locked.tested&&free.picks.overall&&locked.picks.overall);
for(const r of Object.values(locked.picks))if(r)assert.equal(r.config.airDirection,rev);
console.log('120 rear scenarios and tower lock passed. Recommended CPU direction',free.picks.overall.config.airDirection,free.picks.overall.config.fans.rear_1);
