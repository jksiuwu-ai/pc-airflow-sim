import {useLayoutEffect,useRef,useState} from 'react';
import {createPortal} from 'react-dom';
import {fans} from '../data';
import {fanLabel} from '../i18n/translations';
import {optimizerLabels} from '../engine/optimizerLabels';
import type {Geometry} from '../engine/geometry';
import {resolveFan,speed} from '../engine/operatingPoint';
import type {ThermalResult,SimConfig,FanCalc,Locale,FanModel} from '../types/hardware';
import {computeCanvasLayout} from './canvas/renderer';

type Props={geo:Geometry;config:SimConfig;thermal:ThermalResult;locale:Locale;fanModel:FanModel|null;
 onChoose:(fc:FanCalc,value:string)=>void};
const keyFor=(f:FanCalc)=>f.is_radiator?'rad_'+f.radIndex:f.slot.id;
const clamp=(v:number,a:number,b:number)=>Math.max(a,Math.min(b,v));

export default function SlotMenus({geo,thermal,locale,config,fanModel,onChoose}:Props){
 const {l}=optimizerLabels(locale);
 const wrap=useRef<HTMLDivElement>(null);
 const menu=useRef<HTMLDivElement>(null);
 const [open,setOpen]=useState('');
 const list=thermal.fans.filter(f=>!f.disabled);
 const active=list.find(f=>f.slot.id===open);
 const label=(f:FanCalc)=>fanLabel(locale,f.slot);
 const trigger=(id:string)=>wrap.current?.querySelector<HTMLButtonElement>('[data-slot-fan="'+id+'"]');
 const close=()=>{setOpen('');trigger(open)?.focus({preventScroll:true})};
 const original=l('Original fan','原裝風扇','標準ファン','기본 팬');
 const none=l('No fan','無風扇','ファンなし','팬 없음');
 const global=l('Follow main selection','跟隨全局設定','全体設定','전체 설정');
 const zone=l('Follow zone','跟隨分區設定','ゾーン設定','구역 설정');
 const modelName=(f:FanCalc)=>resolveFan(f.slot,fanModel,f.is_radiator)?.name??original;
 const selected=(f:FanCalc)=>{
   const value=config.slotFans?.[keyFor(f)];
   if(f.state==='none')return 'none';
   return value&&(value==='global'||value==='stock'||fans.some(m=>m.id===value&&m.size_mm===f.slot.size_mm))?value:'';
 };

 // Measure the other hardware buttons as well as the canvas. Try the right
 // edge first, then move along the rim to keep the fan centre clickable.
 useLayoutEffect(()=>{
   const root=wrap.current!;
   const siblings=root.parentElement!;
   const place=()=>{
     const rect=root.getBoundingClientRect();
     if(!rect.width)return;
     const layout=computeCanvasLayout(root.clientWidth,geo.aspect);
     const occupied=[...siblings.querySelectorAll<HTMLElement>('[data-hw-btn]')].map(el=>{
       const r=el.getBoundingClientRect();
       return {x:r.left-rect.left,y:r.top-rect.top,w:r.width,h:r.height};
     });
     const centres=geo.fans.filter(v=>!v.disabled).map(v=>({v,x:layout.caseX+v.cx*layout.scale,y:layout.caseY+v.cy*layout.scale}));
     for(const {v,x,y} of centres){
       const el=trigger(v.id);
       if(!el)continue;
       const rx=v.rx*layout.scale,ry=v.ry*layout.scale;
       const candidates=v.shape==='slab-y'?[[rx-10,0],[rx-7,-15],[rx-7,16],[rx+3,0],[rx-14,-23],[rx-14,23],[rx+22,0],[rx-9,-32],[rx-9,32]]:
         v.shape==='circle'?[[rx,0],[rx*.88,-ry*.52],[rx*.88,ry*.52],[rx+10,0]]:
         [[rx+9,-ry*.6],[rx+9,ry*.6],[rx+10,0],[rx+18,-ry*.65],[rx+19,ry*.65],[rx+32,0]];
       // Some dual-rear layouts have a pump selector directly on the rim.
       // Search nearby clear points before accepting an overlap.
       for(let range=18;range<=68;range+=8){
         for(const dx of [Math.max(16,rx-8),rx+9,rx+20]){
           candidates.push([dx,range],[dx,-range]);
         }
       }
       candidates.push([-rx-9,0],[-rx-9,ry*.55],[-rx-9,-ry*.55]);
       const points=candidates.map(([dx,dy])=>[clamp(x+dx,14,rect.width-14),clamp(y+dy,14,rect.height-14)]);
       const clear=(u:number,w:number,pad:number)=>!occupied.some(r=>u+pad>r.x&&u-pad<r.x+r.w&&w+pad>r.y&&w-pad<r.y+r.h);
       const [cx,cy]=points.find(([u,w])=>clear(u,w,14)
        &&!centres.some(p=>Math.abs(p.x-u)<16&&Math.abs(p.y-w)<16))??points.find(([u,w])=>clear(u,w,9))??points[0];
       el.style.left=cx+'px';el.style.top=cy+'px';
       occupied.push({x:cx-13,y:cy-13,w:26,h:26});
     }
   };
   place();
   const mo=new MutationObserver(place);
   mo.observe(siblings.querySelector('[data-hw-overlay]')??siblings,{childList:true,subtree:true});
   const ro=new ResizeObserver(place);
   ro.observe(root);
   siblings.querySelectorAll('[data-hw-btn]').forEach(el=>ro.observe(el));
   return ()=>{ro.disconnect();mo.disconnect()};
 },[geo,locale]);
 useLayoutEffect(()=>{
   if(!open)return;
   const el=trigger(open),panel=menu.current;
   if(!el||!panel){setOpen('');return}
   const position=()=>{
     const r=el.getBoundingClientRect();
     const below=window.innerHeight-r.bottom-14,above=r.top-14;
     const up=below<300&&above>below;
     const width=Math.min(290,window.innerWidth-20);
     Object.assign(panel.style,{width:width+'px',maxHeight:Math.min(385,Math.max(90,up?above:below))+'px',
      left:clamp(r.right-width,10,window.innerWidth-width-10)+'px',
      top:up?'auto':r.bottom+5+'px',bottom:up?window.innerHeight-r.top+5+'px':'auto'});
   };
   const outside=(e:PointerEvent)=>{if(!panel.contains(e.target as Node)&&!el.contains(e.target as Node))setOpen('')};
   position();
   const first=panel.querySelector<HTMLElement>('[aria-selected=true]')??panel.querySelector<HTMLElement>('[role=option]');
   first?.focus({preventScroll:true});
   if(first&&first.parentElement){
     const box=first.parentElement;
     box.scrollTop=Math.max(0,first.offsetTop-box.offsetTop-box.clientHeight/2);
   }
   document.addEventListener('pointerdown',outside,true);
   window.addEventListener('resize',position);
   window.addEventListener('scroll',position,true);
   return ()=>{
     document.removeEventListener('pointerdown',outside,true);
     window.removeEventListener('resize',position);
     window.removeEventListener('scroll',position,true);
   };
 },[open,active?.slot.id]);
 const options:{value:string;name:string;info?:string}[]=[];
 if(active){
   const size=active.slot.size_mm;
   if(active.is_radiator)options.push({value:'',name:original+' · AIO'});
   else{
     const bank=config.zoneFans?.[active.slot.zone];
     const base=fanModel?.size_mm===size?fanModel.name:original;
     options.push({value:'',name:zone,info:bank?fans.find(m=>m.id===bank&&m.size_mm===size)?.name??original:base},
       {value:'global',name:global,info:base},{value:'stock',name:original});
   }
   options.push({value:'none',name:none});
   for(const m of fans.filter(m=>m.size_mm===size))options.push({value:m.id,name:m.name,
    info:`${m.max_rpm} RPM · ${m.airflow_cfm} CFM · ${m.static_pressure_mmh2o} mmH₂O`});
 }
 const model=active&&resolveFan(active.slot,fanModel,active.is_radiator);
 return <div ref={wrap} className="pointer-events-none absolute inset-0 z-10">
  {list.map(f=>{
    const id=f.slot.id;
    const special=!!selected(f)&&f.state!=='none';
    const name=label(f)+' · '+(f.state==='none'?none:modelName(f));
    return <button key={id} data-slot-fan={id} aria-label={name} title={name} aria-haspopup="listbox" aria-expanded={open===id}
      onClick={()=>setOpen(open===id?'':id)} type="button"
      onKeyDown={e=>{if(e.key==='ArrowDown'){e.preventDefault();setOpen(id)}}}
      className="pointer-events-auto absolute grid size-7 -translate-x-1/2 -translate-y-1/2 touch-manipulation place-items-center rounded-lg focus-visible:outline-cyan-300">
      <span className={'grid size-[18px] place-items-center rounded-md border shadow-md hover:border-cyan-300 '+(special||id===open?'border-cyan-300 bg-cyan-950 text-cyan-200':'border-slate-500/70 bg-[#07101f]/95 text-slate-200')}>
        <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true"><path d="M2.5 4.3 6 7.8 9.5 4.3" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" fill="none"/></svg>
      </span>
    </button>
  })}
  {active&&createPortal(<div ref={menu} data-slot-menu={open}
   className="fixed z-[100] flex flex-col overflow-hidden rounded-xl border border-cyan-300/30 bg-[#07101f] text-slate-100 shadow-2xl shadow-black/70"
   onKeyDown={e=>{
     if(e.key==='Escape'||e.key==='Tab'){e.preventDefault();close();return}
     const items=[...e.currentTarget.querySelectorAll<HTMLButtonElement>('[role=option]')];
     const i=items.indexOf(document.activeElement as HTMLButtonElement);
     const next=({ArrowUp:i-1,ArrowDown:i+1,Home:0,End:items.length-1} as Record<string,number>)[e.key];
     if(next!==undefined){e.preventDefault();items[(next+items.length)%items.length].focus()}
   }}>
    <div className="border-b border-white/10 px-3 py-2 text-xs font-bold text-cyan-200">{label(active)} · {active.slot.size_mm} mm {active.is_radiator?'· AIO':''}
      <div className="mt-1 font-mono text-[10px] text-slate-300">{active.rpm_pct}% · {model?Math.round(model.max_rpm*speed(active.rpm_pct,model))+' RPM · ':''}{active.effective_cfm.toFixed(1)} CFM</div>
    </div>
    <div className="nice-scroll min-h-0 overflow-y-auto overscroll-contain p-1.5" role="listbox" aria-label={label(active)}>
     {options.map(o=><button type="button" key={o.value} data-slot-value={o.value} role="option" aria-selected={selected(active)===o.value} tabIndex={-1}
       onClick={()=>{onChoose(active,o.value);close()}}
       className="flex min-h-9 w-full items-center justify-between rounded-lg px-2 py-1.5 text-left text-xs hover:bg-white/10 focus-visible:outline-cyan-400 aria-selected:bg-cyan-400/10 aria-selected:text-cyan-200">
       <span>{o.name}{o.info&&<span className="block font-mono text-[10px] text-slate-400">{o.info}</span>}</span>
       {selected(active)===o.value&&<span aria-hidden="true">✓</span>}
     </button>)}
    </div>
  </div>,document.body)}
 </div>
}
