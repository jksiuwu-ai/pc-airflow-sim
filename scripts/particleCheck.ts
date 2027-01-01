import assert from 'node:assert/strict';
import {hardwareData as data} from '../src/data';
import {sanitizeConfig,resolveBuild,createDefaultConfig,changeCase} from '../src/engine/build';
import {buildGeometry} from '../src/engine/geometry';
import {computeThermal} from '../src/engine/thermalCalc';
import {AirflowSimulation,fluidSegment,isSolidAt} from '../src/engine/airflowSim';
import {buildCfdMask,packCfdSnapshot} from '../src/engine/cfd/maskBuilder';
import {CpuLbmSolver} from '../src/engine/cfd/lbmSolver';
import {CFD_HEAT_REF,CFD_VEL_TO_SIM} from '../src/engine/cfd/cfdTypes';
import type {SimConfig} from '../src/types/hardware';

const c5=changeCase(createDefaultConfig(data),data,'antec_c5_argb');
const photo:SimConfig={...c5,airDirection:'left_to_right',cpuId:'amd_9800x3d',gpuId:'rtx_5090',
 coolerId:'thermalright_ps120_se',fanModelId:'arctic_p12_max',load:'gaming',
 fans:Object.fromEntries(data.cases.find(p=>p.id===c5.caseId)!.fan_slots.map(s=>
 [s.id,{state:s.zone==='top'?'exhaust':'intake',rpm_pct:80}]))};
let seed=1132;
const original=Math.random;
Math.random=()=>((seed=Math.imul(1664525,seed)+1013904223>>>0)/4294967296);
function run(raw:SimConfig,rows:number,detail=false){
 const config=sanitizeConfig(raw,data);
 assert.equal(config.gpuId,raw.gpuId);
 const build=resolveBuild(data,config);
 const input={...build,config,fanModel:data.fans.find(m=>m.id===config.fanModelId)};
 const {pcCase,gpu,cooler,psu}=build;
 const thermal=computeThermal(input);
 const geo=buildGeometry(pcCase,cooler,gpu,config.aioZone,config.topGlass,psu.length_mm);
 const mask=buildCfdMask(geo,thermal,pcCase,cooler,gpu,config,{rows});
 const solver=new CpuLbmSolver(mask);
 for(let n=0;n<(detail?450:120);n++)solver.step();
 const f=packCfdSnapshot(mask.cols,rows,geo.aspect,solver.ux,solver.uy,solver.theta,CFD_VEL_TO_SIM,CFD_HEAT_REF,
  {...solver.stats(),backend:'cpu',msPerStep:1,steps:solver.steps},mask.solid,mask.bounds);
 const sim=new AirflowSimulation();
 sim.setModel({...input,geo,thermal});sim.setExternalField(f);
 let outward=0,returned=0,near=0,hot=0;
 const returns=thermal.fans.filter(f=>f.state==='intake'&&f.slot.zone==='rear'&&!f.disabled);
 const sources=new Set<string>();
 const crossing=new Set<string>();
 for(let frame=0;frame<(detail?220:24);frame++){
   sim.step(frame%3===0?.05:1/60);
   for(const p of sim.particles){
     if(!p.alive)continue;
     sources.add(p.source!);
     assert(!isSolidAt(f,p.x,p.y)&&Number.isFinite(p.x+p.y+p.heat)&&p.heat>=0&&p.heat<=1);
     assert(fluidSegment(f,p.px,p.py,p.x,p.y));
     if(p.trail)assert(fluidSegment(f,p.trail.x,p.trail.y,p.x,p.y));
     if(p.source==='pcie'&&config.rearGapMm===20)assert(p.x>=-20/geo.heightMm-.5*1.24/rows);
     if(config.topGlass)assert(!((p.py<0)!==(p.y<0)&&p.x>.01&&p.x<geo.aspect-.01));
     if(p.source==='pcie'){
       if(p.px>=0&&p.x<0)outward++;
       if(p.x<-.007){near++;if(p.heat>.35)hot++}
       if(p.px<0&&p.x>=0&&returns.some(f=>Math.abs(p.y-f.slot.pos.y)<.5*f.slot.size_mm/geo.heightMm))returned++;
     }
     if((p.px<0)!==(p.x<0)||(p.py<0)!==(p.y<0)||(p.px>geo.aspect)!==(p.x>geo.aspect)||(p.py>1)!==(p.y>1))crossing.add(p.source!);
   }
 }
 if(raw===photo){
   const alive=sim.particles.filter(p=>p.alive);
   const changed={...input,config:{...config,fans:{...config.fans,rear_1:{state:'exhaust' as const,rpm_pct:60}}}};
   sim.setModel({...changed,geo,thermal:computeThermal(changed)});
   assert(sim.field===f && alive.length>0 && alive.every(p=>p.alive));
   sim.setParticleCount(150);
   assert.equal(sim.particles.length,150);
   assert(sim.particles.some(p=>p.alive));
   sim.setParticleCount(600);
   sim.setExternalField({...f,vx:f.vx.map(v=>v*.8)});
   sim.step(1/120);
   assert.equal(sim.particles.length,600);
   for(const p of sim.particles){
     if(p.alive&&p.trail)assert(fluidSegment(f,p.trail.x,p.trail.y,p.x,p.y));
   }
   sim.setExternalField(null);
   assert(!sim.field?.solid);
 }
 if(detail){
   console.log(rows,config.gpuId,config.gpuRoute,config.rearGapMm,{outward,returned,near,hot},[...crossing].join(','));
   if(thermal.bracket.cfm>.01)assert(outward>0&&near>0&&hot>0);
   else assert(!sources.has('pcie'));
   if(raw===photo){
     assert(returned>0);
     for(const f of thermal.fans.filter(f=>!f.disabled&&f.state!=='none'))assert(crossing.has(f.slot.id),f.slot.id);
   }
   if(config.gpuPct===0)assert(!sources.has('gpu-through')&&!sources.has('gpu-core'));
 }
 if(config.topGlass)assert(![...sources].some(s=>s.startsWith('top_')));
}
try{
 for(const rows of [92,180])run(photo,rows,true);
 for(const gpuId of ['rtx_3080','rtx_4080_super','rtx_5090'])run({...photo,gpuId,gpuRoute:'blower',rearGapMm:20},92,true);
 run({...photo,gpuPct:0},92,true);
 run({...photo,gpuRoute:'open'},92,true);
 run({...photo,gpuRoute:'through'},92,true);
 run({...photo,load:'stress'},92,true);
 run({...photo,gpuRoute:'dual'},92,true);
 run({...photo,fans:{...photo.fans,rear_1:{state:'exhaust',rpm_pct:80}}},92,true);
 const off=Object.fromEntries(Object.keys(photo.fans).map(id=>[id,{state:'none' as const,rpm_pct:0}]));
 run({...photo,fans:off,towerPct:0,gpuPct:0},92,true);
 for(const pc of data.cases)run(changeCase(createDefaultConfig(data),data,pc.id),64);
 run({...createDefaultConfig(data),topGlass:true},92);
 // A one-cell wall between two fluid endpoints must block even a long step.
 const solid=new Uint8Array(100);solid[55]=1;
 const values=new Float32Array(100);
 const field={cols:10,rows:10,aspect:1,solid,vx:values,vy:values,heat:values};
 assert(!fluidSegment(field,.2,.55,.8,.55));
 assert(fluidSegment(field,.2,.35,.8,.35));
 console.log('All cases passed tracer checks');
}finally{Math.random=original}
