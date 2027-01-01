import type {Locale,PcCase,SimConfig,ThermalResult} from '../types/hardware';
import {fanLabel} from '../i18n/translations';
import {hardwareData} from '../data';
import {optimizerLabels} from '../engine/optimizerLabels';
import {zones,resolveFan,speed} from '../engine/operatingPoint';

type Props={locale:Locale;pcCase:PcCase;config:SimConfig;change:(patch:Partial<SimConfig>)=>void};
export function Operating({locale,pcCase,config,change}:Props){
 const {l}=optimizerLabels(locale);
 const pc=hardwareData.cases.find(x=>x.id===pcCase.id)!;
 const global=hardwareData.fans.find(x=>x.id===config.fanModelId);
 const cooler=hardwareData.coolers.find(x=>x.id===config.coolerId)!;
 const names={top:l('Top','頂部','上部','상단'),side:l('Side','側面','側面','측면'),front:l('Front','前方','前面','전면'),rear:l('Rear','後方','背面','후면'),bottom:l('Bottom','底部','底面','하단')};
 const counts=pcCase.fan_slots.filter(s=>!s.override&&s.override!==null&&s.zone!==config.aioZone&&!(config.topGlass&&s.zone==='top')&&resolveFan(s,global)&&config.fans[s.id].state!=='none'&&config.fans[s.id].rpm_pct>0).length;
 const below=l('Matching active fans','生效中風扇','適用中','적용 팬');
 const auto=l('Automatic','自動','自動','자동');
 const slider=(k:'towerPct'|'gpuPct'|'pumpPct',name:string,initial:number)=><label className="grid gap-1">{name} · {config[k]===undefined?auto+' ':''}{k==='gpuPct'&&config[k]===undefined?'':(config[k]??initial)+'%'}
 <input data-drive={k} type="range" min="0" max="100" step="5" value={config[k]??initial} onChange={e=>change({[k]:+e.target.value})} className="w-full accent-cyan-400"/></label>;
 return <div className="mt-3 text-xs text-slate-300">
 {global&&<p data-fan-match className={counts?'text-cyan-300':'text-amber-300'}>{global.name} · {below} {counts}</p>}
 <details className="my-2 rounded-lg border border-slate-700 p-3" data-operating>
 <summary className="cursor-pointer font-medium text-cyan-300">{l('Fans, pump & measured power','分區風扇、水泵及實測功耗','ファン・ポンプ・実測電力','팬·펌프·실측 전력')}</summary>
 <div className="mt-4 grid min-w-0 gap-3">
 {zones.map(z=>{
   const group=pc.fan_slots.filter(s=>s.zone===z);
   if(!group.length||z===config.aioZone||(config.topGlass&&z==='top'))return null;
   const options=hardwareData.fans.filter(f=>group.some(s=>s.size_mm===f.size_mm)||(pc.id==='antec_c5_argb'&&(z==='top'||z==='side')&&f.size_mm===140));
   const real=pcCase.fan_slots.filter(s=>s.zone===z);
   const summary=real.filter(s=>config.fans[s.id].state!=='none').map(s=>{
     const model=resolveFan(s,global);
     const rpm=model?Math.round(speed(config.fans[s.id].rpm_pct,model)*model.max_rpm):null;
     return fanLabel(locale,s)+' · '+(model?model.name+' ≈ '+rpm+' RPM':l('Stock','原裝','標準','기본'));
   });
   return <label className="min-w-0" key={z}>{names[z]} · {real.length} × {real[0].size_mm} mm
    <select className="mt-1 block w-full min-w-0 rounded bg-slate-800 p-2" data-bank={z} value={config.zoneFans?.[z]??''} onChange={e=>change({zoneFans:{...config.zoneFans,[z]:e.target.value}})}>
     <option value="">{l('Follow main selection','跟隨全局設定','全体設定','전체 설정')}</option>
     <option value="stock">{l('Case default','機箱預設','ケース既定','케이스 기본')}</option>
     {options.map(f=><option key={f.id} value={f.id}>{f.size_mm} · {f.name}</option>)}
    </select>
    {summary.map((text,i)=><span className="mt-1 block text-slate-400" key={i}>{text}</span>)}</label>
 })}
 {cooler.type==='air'?slider('towerPct',l('CPU tower','CPU 塔散','CPU 空冷','CPU 타워'),80):slider('pumpPct',l('Pump','水泵','ポンプ','펌프'),100)}
 {slider('gpuPct',l('GPU fans','GPU 風扇','GPU ファン','GPU 팬'),60)}
 <div className="grid grid-cols-2 gap-2">
 {(['cpuW','gpuW'] as const).map(k=><label key={k}>{k==='cpuW'?'CPU':'GPU'} W
 <input className="mt-1 w-full rounded bg-slate-800 p-2" type="number" min="1" max={k==='cpuW'?600:1200} data-watts={k} placeholder={auto} value={config[k]??''} onChange={e=>change({[k]:e.target.value?+e.target.value:undefined})}/></label>)}</div>
 <p className="text-slate-400">{l('Optional power targets reset on load change. Fan curves use estimates. Zero stops the fan or pump.','可填入目標功耗，切換負載會重設。風扇曲線為估算，0 代表停轉。','負荷変更で指定電力を解除。曲線は推定、0は停止。','부하 변경 시 전력 초기화. 팬 곡선은 추정치이며 0은 정지입니다.')}</p>
 <button className="rounded border border-slate-600 p-2" onClick={()=>change({towerPct:undefined,pumpPct:undefined,gpuPct:undefined,cpuW:undefined,gpuW:undefined,slotFans:undefined,zoneFans:undefined})}>{l('Reset overrides','重設進階設定','設定を戻す','설정 초기화')}</button>
 </div></details></div>
}
export function Balance({locale,t}:{locale:Locale;t:ThermalResult}){
 const {l}=optimizerLabels(locale),p=t.physics;
 return <details data-balance className="mt-2 rounded-lg border border-slate-700 p-3 text-xs leading-6 text-slate-300">
 <summary className="cursor-pointer text-cyan-300">{l('Estimated operating point','估算工作點','推定動作点','추정 동작점')}</summary>
 <div>ΔP ≈ {p.pressure.toFixed(3)} mmH₂O</div>
 <div>CPU {p.requestedCpu} → {t.power_cpu_w.toFixed(1)} W</div>
 <div>GPU {p.requestedGpu} → {t.power_gpu_w.toFixed(1)} W</div>
 <div>GPU {Math.round(100*p.gpuSpeed)}% · {p.coolant===null?'CPU '+Math.round(p.tower*100)+'%':l('Coolant','冷卻液','冷却液','냉각수')+' '+p.coolant.toFixed(1)+'°C'}</div>
 <div>VRM {p.vrm} W · RAM {p.ram} W · SSD {p.ssd} W</div>
 <div>{l('Internal heat','機內熱源','内部発熱','내부 발열')} {p.systemHeat.toFixed(1)} W</div>
 </details>
}
