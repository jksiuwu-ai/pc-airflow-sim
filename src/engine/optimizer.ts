import type { SimConfig, ThermalResult, FanCalc } from '../types/hardware';
import { computeThermal, type ThermalInput } from './thermalCalc';
import {changesFanLayout,resolveFan} from './operatingPoint';
import { checkCompatibility, evaluateRadiatorMounts } from './compatibility';
import { refineThermal } from './cfd/localHeat';
import { scoreThermal } from './advisor';

export const goals = ['overall','cpu','gpu','mean','quiet','value','dust'] as const;
export type Goal = typeof goals[number];
export interface Limits {
  lockTower:boolean; budget:number; speed:number; existing:boolean; move:boolean; positive:boolean;
  cpu:number; gpu:number;
}
export const defaults:Limits = {lockTower:false,budget:99,speed:80,existing:false,move:false,positive:false,cpu:85,gpu:80};
export const active = (t:ThermalResult) => t.fans.filter(f=>!f.disabled && f.state!=='none' && f.rpm_pct>0);
export const mean = (t:ThermalResult) => (t.cpu_temp_c+t.gpu_temp_c)/2;
export type Picked = {config:SimConfig; t:ThermalResult; count:number; work:number; extra:number};
export type Search = {base:Picked; picks:Partial<Record<Goal,Picked>>; tested:number; refined:number};
function stock(fans:FanCalc[],global:ThermalInput['fanModel']) {
  const sizes = new Map<string,number>();
  for(const f of fans) if(!f.is_radiator){
    const key=resolveFan(f.slot,global)?.id??'stock:'+f.slot.size_mm;
    sizes.set(key,(sizes.get(key)??0)+1);
  }
  return sizes;
}
export function optimize(input:ThermalInput, limits:Limits, depth=4):Search {
  const {pcCase,config,cooler,gpu,cpu}=input;
  const original = refineThermal(input);
  const inventory=stock(original.fans.filter(f=>!f.disabled && f.state!=='none'),input.fanModel);
  function row(c:SimConfig,t:ThermalResult):Picked {
    const fans=active(t);
    let extra=0;
    for(const [size,n] of stock(fans,input.fanModel)) extra+=Math.max(0,n-(inventory.get(size)??0));
    return {config:c,t,count:fans.length,extra,work:fans.reduce((s,f)=>s+(f.rpm_pct/100)**3,0)};
  }
  const base=row(config,original);
  const mounts=cooler.type==='aio'?evaluateRadiatorMounts(pcCase,cooler,config.topGlass):[];
  // A moved AIO must not leave a different count of 140 mm fan slots after applying the pick.
  const resizeOnMove=changesFanLayout(pcCase,config,input.fanModel);
  const zones=cooler.type==='aio'?mounts.filter(m=>m.available && !pcCase.converted?.includes(m.zone) && m.over_mm<=0 && ((limits.move&&!resizeOnMove)||m.zone===config.aioZone)).map(m=>m.zone):[null];
  const pool:Picked[]=[];
  const seen=new Set<string>();
  const valid=(r:Picked)=>r.count<=limits.budget && (!limits.existing||!r.extra) &&
    (!limits.positive||r.t.pressure==='positive') && active(r.t).every(f=>f.rpm_pct<=limits.speed);
  function add(c:SimConfig) {
    const dirs=cooler.type==='air'&&!limits.lockTower?cooler.airflow_options.directions:[c.airDirection];
    for(const airDirection of dirs)evaluate({...c,airDirection});
  }
  function evaluate(c:SimConfig) {
    const k=JSON.stringify([c.aioZone,c.aioFanMode,c.aioRpmPct,c.airDirection,c.fans]);
    if(seen.has(k))return;
    seen.add(k);
    const r=row(c,computeThermal({...input,config:c}));
    if(valid(r))pool.push(r);
  }
  let includeBase=false;
  for(const zone of zones) {
    if(cooler.type==="air" && cooler.dimensions_mm.height_z>pcCase.clearances_mm.max_cooler_height)continue;
    if(checkCompatibility(pcCase,cooler,gpu,mounts,zone).some(x=>x.severity==='danger'))continue;
    if(zone===config.aioZone && valid(base))includeBase=true;
    const mount={...config,aioZone:zone};
    const state=computeThermal({...input,config:mount});
    const free=state.fans.filter(f=>!f.disabled&&!f.is_radiator).map(f=>f.slot);
    const slots=Math.min(free.length,limits.budget-state.fans.filter(f=>!f.disabled&&f.is_radiator&&f.state!=='none').length);
    if(slots<0)continue;
    const speeds=[...new Set([limits.speed,Math.min(55,limits.speed),Math.min(35,limits.speed)])];
    const modes=zone?cooler.type==='aio'?cooler.airflow_options.fan_modes:[]:[config.aioFanMode];
    for(const aioFanMode of modes){
      const seed={...mount,aioFanMode,aioRpmPct:zone?Math.min(config.aioRpmPct,limits.speed):config.aioRpmPct,
        fans:Object.fromEntries(Object.entries(config.fans).map(([id,f])=>[id,{...f,rpm_pct:Math.min(f.rpm_pct,limits.speed)}]))};
      add(seed);
      for(const slot of free) for(const direction of ['intake','exhaust','none'] as const)
        add({...seed,fans:{...seed.fans,[slot.id]:{state:direction,rpm_pct:direction==='none'?0:limits.speed}}});
      // Interleave zones so a small budget can still supply both intake and exhaust.
      for(const order of [['front','side','rear','bottom','top'],['bottom','rear','front','side','top'],['rear','top','front','side','bottom'],['side','bottom','front','top','rear']]){
        const queue=order.flatMap(z=>free.filter(s=>s.zone===z).map((s,i)=>({s,i}))).sort((a,b)=>a.i-b.i).map(x=>x.s);
        for(const speed of speeds)for(let n=zone?0:1;n<=slots;n++){
          const fans={...seed.fans};
          for(const [i,s] of queue.entries())fans[s.id]={state:i>=n?'none':['top','rear'].includes(s.zone)?'exhaust':'intake',rpm_pct:i>=n?0:speed};
          const c={...seed,fans,aioRpmPct:zone?speed:seed.aioRpmPct};
          add(c);
          if(speed===limits.speed){
            for(const s of queue.slice(0,n))add({...c,fans:{...fans,[s.id]:{state:fans[s.id].state==='intake'?'exhaust':'intake',rpm_pct:speed}}});
          }
        }
      }
    }
  }
  const safe=(r:Picked)=>!r.t.cpu_throttled&&!r.t.gpu_throttled;
  const quiet=(r:Picked)=>safe(r)&&r.t.cpu_temp_c<=limits.cpu&&r.t.gpu_temp_c<=limits.gpu;
  function rank(rows:Picked[],goal:Goal) {
    let list=rows;
    if(['cpu','gpu','mean','overall'].includes(goal)&&rows.some(safe))list=rows.filter(safe);
    if(goal==='quiet')list=rows.filter(quiet);
    if(goal==='value'||goal==='dust')list=rows.filter(safe);
    if(goal==='value'){
      const best=list.reduce((a,r)=>Math.min(a,mean(r.t)),Infinity);
      list=list.filter(r=>mean(r.t)<=best+1);
    }
    const cost=(r:Picked)=>{
      const t=r.t;
      switch(goal){
        case 'cpu':return t.cpu_temp_raw_c;
        case 'gpu':return t.gpu_temp_raw_c;
        case 'mean':return (t.cpu_temp_raw_c+t.gpu_temp_raw_c)/2;
        case 'quiet':return r.work;
        case 'dust':return t.dust_index;
        case 'value':return r.count;
        case 'overall':return -scoreThermal(t)+4*(Math.max(0,t.cpu_temp_raw_c-cpu.thermal_spec.tj_max_c+3)+Math.max(0,t.gpu_temp_raw_c-gpu.thermal_spec.tj_max_c+3));
      }
    };
    return [...list].sort((a,b)=>cost(a)-cost(b)||mean(a.t)-mean(b.t)||a.work-b.work||a.extra-b.extra);
  }
  const shortlist=new Set(goals.flatMap(g=>rank(pool,g).slice(0,depth)));
  // Preserve low-cost alternatives that may fall inside the 1°C window after CFD.
  for(const count of new Set(pool.map(r=>r.count))){
    const best=rank(pool.filter(r=>r.count===count),'mean')[0];
    if(best && depth>2)shortlist.add(best);
  }
  // Pair the best layouts with the other permitted tower direction before final ranking.
  if(cooler.type==='air'&&!limits.lockTower && depth>2){
    for(const r of [...shortlist]){
      const other=pool.find(p=>p.config.fans===r.config.fans && p.config.airDirection!==r.config.airDirection);
      if(other)shortlist.add(other);
    }
  }
  const refined=Array.from(shortlist,r=>row(r.config,refineThermal({...input,config:r.config},r.t))).filter(valid);
  if(includeBase)refined.push(base);
  const picks:Search['picks']={};
  for(const g of goals) picks[g]=rank(refined,g)[0];
  return {base,picks,tested:pool.length,refined:refined.length};
}
