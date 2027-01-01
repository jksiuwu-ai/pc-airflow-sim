import {computeThermal} from './engine/thermalCalc';
import { useEffect, useState } from 'react';
import { adviseFanConfigs } from './engine/advisor';
import type { HeatJob, HeatResult } from './engine/cfd/localHeatWorker';

export function useLocalHeat(job:HeatJob,paused:boolean){
  const [done,setDone]=useState<{job:HeatJob;result:HeatResult}>();
  const current=done?.job===job?done.result:undefined;
  const [history,setHistory]=useState<{job:HeatJob;previous?:HeatJob['thermal'];instant:HeatJob['thermal']}>({job,instant:job.thermal});
  if(history.job!==job){
    const sameRig=(a:HeatJob,b:HeatJob)=>(
      ['caseId','cpuId','gpuId','coolerId','psuId','load','ambientC','cpuW','gpuW'] as const
    ).every(key=>a.input.config[key]===b.input.config[key]);
    const previous=done?.job===history.job?done.result.thermal:history.instant;
    let instant=job.thermal;
    // Use the last compatible local samples as an initial guess. Recompute
    // pressure, inlet corrections and both chip powers for the new fan setup.
    if(done?.result.thermal.local_heat&&sameRig(done.job,job)&&sameRig(history.job,job)){
      instant=computeThermal(job.input,done.result.thermal.local_heat);
      delete instant.local_heat;
    }
    setHistory({job,previous:sameRig(history.job,job)?previous:undefined,instant});
  }
  useEffect(()=>{
    // A completed job can remain on screen through a pause/resume cycle.
    if(current?.advice&&(paused||current.thermal.local_heat))return;
    let cancelled=false;
    let worker:Worker|undefined;
    const fallback=()=>{
      worker?.terminate();
      const thermal=current?.thermal??history.instant;
      if(!cancelled)setDone({job,result:{thermal,advice:adviseFanConfigs(job.input,thermal)}});
    };
    const timer=window.setTimeout(()=>{
      if(paused||typeof Worker==='undefined'){fallback();return}
      try{
        worker=new Worker(new URL('./engine/cfd/localHeatWorker.ts',import.meta.url),{type:'module'});
        worker.onmessage=({data}:MessageEvent<HeatResult>)=>{
          if(!cancelled)setDone({job,result:data});
          if(data.advice)worker?.terminate();
        };
        worker.onerror=fallback;
        worker.postMessage(job);
      }catch{fallback()}
    },0);
    return ()=>{cancelled=true;window.clearTimeout(timer);worker?.terminate()};
  },[job,paused,history.instant]);
  const result=current?.thermal??history.instant;
  const before=history.previous;
  const after=result;
  const diff=(a:number,b:number)=>(Math.round(a*10)-Math.round(b*10))/10;
  const delta=before?{cpu:diff(after.cpu_temp_c,before.cpu_temp_c),gpu:diff(after.gpu_temp_c,before.gpu_temp_c)}:undefined;
  return {thermal:result,delta,advice:current?.advice??[],pending:!current?.advice};
}
