import type {HardwareData} from '../../src/data';
import {resolveBuild} from '../../src/engine/build';
import {optimize, defaults, active, mean, type Search} from '../../src/engine/optimizer';
import {optimizerLabels} from '../../src/engine/optimizerLabels';
import {encodeShareHash} from '../../src/utils/shareState';
import type {Locale,SimConfig} from '../../src/types/hardware';
import {esc, homePath} from './html';

const cache=new WeakMap<HardwareData,Map<string,Search>>();
export function optimized(l:Locale,data:HardwareData,config:SimConfig){
 if(!cache.has(data))cache.set(data,new Map());
 const map=cache.get(data)!;
 const build=resolveBuild(data,config);
 const key=encodeShareHash(config);
 if(!map.has(key))map.set(key,optimize({...build,config},{...defaults,speed:70,budget:6},2));
 const {picks,tested,refined}=map.get(key)!;
 const w=optimizerLabels(l),tr=w.l;
 const cards=(['overall','cpu','gpu','mean','value'] as const).map(g=>{
   const r=picks[g];
   if(!r)return '';
   const slots=(inward:boolean)=>active(r.t).filter(f=>(f.state==='intake')===inward).map(f=>esc(f.slot.id)+' '+f.rpm_pct+'%').join(' · ')||'—';
   return `<a class="card" data-optimized="${g}" href="${homePath(l)}#${esc(encodeShareHash(r.config))}"><strong>${w[g]} ↗</strong><p>CPU ${r.config.airDirection==="right_to_left"?"←":"→"} ${r.t.cpu_temp_c.toFixed(1)}°C · GPU ${r.t.gpu_temp_c.toFixed(1)}°C · ${w.avg} ${mean(r.t).toFixed(1)}°C</p><p>${tr('Intake','入風','吸気','흡기')} · ${slots(true)}<br>${tr('Exhaust','排風','排気','배기')} · ${slots(false)}</p></a>`;
 }).join('');
 if(!cards)throw Error('No valid optimized layout for '+config.caseId);
 return `<h3 class="sec">${esc(build.pcCase.name)} · ${w.title}</h3>
 <p>${tr('Gaming at 24°C · up to six fans at ≤70% speed','遊戲負載 · 室溫 24°C · 最多 6 把風扇 · 轉速上限 70%','ゲーム 24°C · 最大6基 · 回転率70%以下','게임 24°C · 팬 최대 6개 · 속도 70% 이하')} · ${esc(build.cpu.name)} · ${esc(build.gpu.name)}</p>
 <p>${w.projection} ${tr('Layouts','候選','候補','후보')} ${tested} · CFD ${refined}</p>
 <div style="display:grid;gap:12px;grid-template-columns:repeat(auto-fit,minmax(min(100%,260px),1fr))">${cards}</div>`;
}
