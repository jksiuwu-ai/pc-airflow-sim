import {Sheet} from './Sheet';
import {translate} from '../i18n/translations';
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
 summary:string;desktop:boolean;onSelect:(id:string)=>void;
 onSpeed:(id:string,n:number)=>void;onAioSpeed:(n:number)=>void;
 onDirection:(id:string,d:'none'|'intake'|'exhaust')=>void;onAioDirection:(d:'intake'|'exhaust')=>void;
 onChoose:(fc:FanCalc,value:string)=>void};
const keyFor=(f:FanCalc)=>f.is_radiator?'rad_'+f.radIndex:f.slot.id;
const clamp=(v:number,a:number,b:number)=>Math.max(a,Math.min(b,v));

export default function SlotMenus(props:Props){
 const {geo,thermal,locale,config,fanModel,onChoose,desktop}=props;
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

 // Reserve fan centres for direction changes. Hardware controls have their own rails.
 useLayoutEffect(()=>{
   const root=wrap.current!;

   const place=()=>{
     const rect=root.getBoundingClientRect();
     if(!rect.width)return;
     const layout=computeCanvasLayout(root.clientWidth,geo.aspect);
     const occupied:{x:number;y:number;w:number;h:number}[]=[];
     const centres=geo.fans.filter(v=>!v.disabled).map(v=>({v,x:layout.caseX+v.cx*layout.scale,y:layout.caseY+v.cy*layout.scale}));
     for(const {v,x,y} of centres){
       const el=trigger(v.id);
       if(!el)continue;
       const rx=v.rx*layout.scale,ry=v.ry*layout.scale;
       const candidates=v.shape==='slab-y'?[[rx-10,0],[rx-7,-15],[rx-7,16],[rx+3,0],[rx-14,-23],[rx-14,23],[rx+22,0],[rx-9,-32],[rx-9,32]]:
         v.shape==='circle'?[[rx,0],[rx*.88,-ry*.52],[rx*.88,ry*.52],[rx+10,0]]:
         [[rx+9,-ry*.6],[rx+9,ry*.6],[rx+10,0],[rx+18,-ry*.65],[rx+19,ry*.65],[rx+32,0]];
       candidates.push([-rx-9,0],[-rx-9,ry*.55],[-rx-9,-ry*.55]);
       // Keep the rotor centre free to change direction. Compact only where the
       // neighbouring slots leave no room for the preferred touch target.
       let placed=false;
       for(const pad of desktop?[15,13,12]:[22,19,16,14,12]){
         const offsets=v.shape==='slab-x'
           ?[[0,-Math.min(ry-2,pad+12)],[0,Math.min(ry-2,pad+12)],...candidates]
           :[[Math.max(pad+10,rx-6),0],...candidates];
         for(let d=0;d<=48;d+=4)for(const side of [1,-1]){
           offsets.push([side*(pad+6),d],[side*(pad+6),-d],[side*d,pad+6],[side*d,-pad-6],
             [side*d,pad+12],[side*d,-pad-12],[side*(pad+12),d],[side*(pad+12),-d]);
         }
         for(const [dx,dy] of offsets){
           const u=clamp(x+dx,pad,rect.width-pad),w=clamp(y+dy,54+pad,rect.height-pad);
           if(occupied.some(r=>u+pad>r.x&&u-pad<r.x+r.w&&w+pad>r.y&&w-pad<r.y+r.h))continue;
           if(centres.some(p=>Math.abs(p.x-u)<pad+6&&Math.abs(p.y-w)<pad+6))continue;
           Object.assign(el.style,{left:u+'px',top:w+'px',width:2*pad+'px',height:2*pad+'px'});
           occupied.push({x:u-pad,y:w-pad,w:2*pad,h:2*pad});
           placed=true;break;
         }
         if(placed)break;
       }
     }
   };
   place();
   const ro=new ResizeObserver(place);
   ro.observe(root);
   return ()=>ro.disconnect();
 },[geo,desktop,thermal.fans.map(f=>f.disabled?'':f.slot.id).join(',')]);
 useLayoutEffect(()=>{
   if(!open||!desktop)return;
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
 },[open,active?.slot.id,desktop]);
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
    return <button key={id} data-slot-fan={id} aria-label={name} title={name} aria-haspopup={desktop?"listbox":"dialog"} aria-expanded={open===id}
      onClick={()=>{props.onSelect(id);setOpen(open===id?'':id)}} type="button"
      onKeyDown={e=>{if(e.key==='ArrowDown'){e.preventDefault();setOpen(id)}}}
      className="pointer-events-auto absolute grid size-7 -translate-x-1/2 -translate-y-1/2 touch-manipulation place-items-center rounded-lg focus-visible:outline-cyan-300">
      <span className={'grid size-[18px] place-items-center rounded-md border shadow-md hover:border-cyan-300 '+(special||id===open?'border-cyan-300 bg-cyan-950 text-cyan-200':'border-slate-500/70 bg-[#07101f]/95 text-slate-200')}>
        <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true"><path d="M2.5 4.3 6 7.8 9.5 4.3" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" fill="none"/></svg>
      </span>
    </button>
  })}
  {active&&!desktop&&<Sheet open={true} summary={props.summary} title={label(active)+' · '+active.slot.size_mm+' mm'+(active.is_radiator?' · AIO':'')} close={close}>
    <div className="slot-editor" data-slot-menu={open}>
      <label>{l('Fan model','風扇型號','モデル','팬 모델')}
        <select value={selected(active)} onChange={e=>onChoose(active,e.target.value)}>
          {options.map(o=><option key={o.value} value={o.value}>{o.name}{o.info?' · '+o.info:''}</option>)}
        </select>
      </label>
      <div className="mode-switch">
        {(['intake','exhaust','none'] as const).map(state=>
          <button key={state} aria-pressed={active.state===state}
            onClick={()=>{
              if(state==='none')onChoose(active,'none');
              else if(active.is_radiator){
                if(active.state==='none')onChoose(active,'');
                props.onAioDirection(state);
              }else props.onDirection(open,state);
            }}>{translate(locale,'fanState.'+state)}</button>)}
      </div>
      <label>{l('Speed','轉速','回転速度','속도')} · {active.rpm_pct}%
        <input className="slider" type="range" min={0} max={100} disabled={active.state==='none'} value={active.rpm_pct}
          onChange={e=>active.is_radiator?props.onAioSpeed(+e.target.value):props.onSpeed(open,+e.target.value)}/>
      </label>
      <div className="font-mono text-sm text-cyan-200">{model&&Math.round(model.max_rpm*speed(active.rpm_pct,model))+' RPM · '}{active.effective_cfm.toFixed(1)} CFM</div>
      {active.is_radiator?<p>{translate(locale,'fans.linked')}</p>:<button className="btn-ghost" onClick={()=>{
        for(const other of list){
          if(other.slot.zone!==active.slot.zone||other.is_radiator||other.slot.size_mm!==active.slot.size_mm||other===active)continue;
          onChoose(other,selected(active));
          props.onDirection(other.slot.id,active.state);
          props.onSpeed(other.slot.id,active.rpm_pct);
        }
      }}>{l('Apply to same-size fans in zone','套用至同區同尺寸風扇','同じ位置・サイズに適用','같은 영역 및 크기에 적용')}</button>}
      <button className="btn-primary" onClick={close}>{l('Done','完成','完了','완료')}</button>
    </div>
  </Sheet>}
  {active&&desktop&&createPortal(<div ref={menu} data-slot-menu={open}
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
