import type {FanCalc,FanModel,FanSlot,PcCase,SimConfig,FanZone} from '../types/hardware';

export const zones:FanZone[]=['front','side','top','bottom','rear'];
export function layouts(pc:PcCase,c:SimConfig,models:FanModel[]):PcCase {
  if(!c.fanModelId&&!c.zoneFans&&!c.slotFans)return pc;
  const converted=new Set<FanZone>();
  const slots=pc.fan_slots.flatMap(s=>{
    const override=c.zoneFans?.[s.zone];
    const model=models.find(m=>m.id===(override??c.fanModelId));
    const selected=c.slotFans?.[s.id];
    const convert=pc.id==='antec_c5_argb'&&model?.size_mm===140&&['top','side'].includes(s.zone)&&s.zone!==c.aioZone;
    const size=convert?140:s.size_mm;
    const custom=models.find(m=>m.id===selected&&m.size_mm===size);
    const slot={...s,override:selected==='global'?undefined:selected==='stock'?null:
      custom??(override!==undefined?model??null:undefined)};
    if(!convert)return [slot];
    converted.add(s.zone);
    const group=pc.fan_slots.filter(x=>x.zone===s.zone);
    const index=group.indexOf(s);
    if(index>1)return [];
    const axis=s.zone==='top'?'x':'y';
    const mid=group[1].pos[axis];
    const length=axis==='x'?pc.dimensions_mm.depth:pc.dimensions_mm.height;
    return [{...slot,size_mm:140,pos:{...slot.pos,[axis]:mid+(index===0?-70:70)/length}}];
  });
  // Keep mount definitions so switching to an AIO can restore its native slots.
  return {...pc,fan_slots:slots,converted:[...converted]};
}

// Releasing a C5 bank to 140 mm fans changes its geometry and slot count.
// Searches evaluate a fixed geometry, so skip those moves until remounted.
export function changesFanLayout(pc:PcCase,c:SimConfig,global?:FanModel|null){
  return pc.id==='antec_c5_argb'&&c.aioZone&&['top','side'].includes(c.aioZone)&&
    pc.fan_slots.some(s=>s.zone===c.aioZone&&(s.override===undefined?global:s.override)?.size_mm===140);
}

export function speed(pct:number,model?:FanModel|null){
  if(pct<=0)return 0;
  const min=model?.id==='arctic_p14_pwm_pst'?200/1700:model?.id==='noctua_nf_a12x25_pwm'?450/2000:0.15;
  return Math.max(min,Math.min(1,pct/100));
}

// Endpoint-derived approximation: P=P0*(s²-(Q/Q0)²), system loss=KQ².
// Parallel fans share plenum pressure. Opposite banks act in series through it.
// The leakage path closes mass balance. Pressure is modelled, not a sensor reading.
export function operatingPoint(fans:FanCalc[],gpuCfm:number,global?:FanModel|null){
 const paths=fans.filter(f=>!f.disabled&&f.state!=='none'&&f.rpm_pct>0).map(f=>{
   const model=resolveFan(f.slot,global,f.is_radiator);
   const p0=model?.static_pressure_mmh2o??2.2;
   const s=speed(f.rpm_pct,model);
   const open=Math.max(.05,(1-f.panel_impedance)*(1-f.fin_impedance));
   const k=2.2*(1/(open*open)-1)/(f.slot.max_cfm**2);
   return {f,s,p0,k,sign:f.state==='intake'?1:-1};
 });
 const leakage=150+fans.filter(f=>!f.disabled&&(f.state==='none'||!f.rpm_pct)).reduce((a,f)=>a+f.slot.max_cfm*.55,0);
 const gap=(p:number)=>Math.sign(p)*leakage*Math.sqrt(Math.abs(p));
 function net(p:number){
   let flow=-gpuCfm;
   for(const {f,s,p0,k,sign} of paths){
     const available=Math.max(0,p0*s*s-sign*p);
     f.effective_cfm=Math.min(f.max_cfm*s,Math.sqrt(available/(p0/(f.max_cfm**2)+k)));
     flow+=sign*f.effective_cfm;
   }
   return flow-gap(p);
 }
 let lo=-16,hi=16;
 for(let n=0;n<32;n++){
   const mid=(lo+hi)/2;
   if(net(mid)>0)lo=mid;else hi=mid;
 }
 const pressure=(lo+hi)/2;
 return {pressure,residual:net(pressure),gap:gap(pressure)};
}
export function resolveFan(slot:FanSlot,global?:FanModel|null,radiator=false){
 const candidate=slot.override===undefined?(radiator?null:global):slot.override;
 return candidate?.size_mm===slot.size_mm?candidate:null;
}
