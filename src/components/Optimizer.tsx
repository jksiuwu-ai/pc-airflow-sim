import {useEffect,useRef,useState} from 'react';
import type {Locale,SimConfig} from '../types/hardware';
import type {ThermalInput} from '../engine/thermalCalc';
import {active,mean,defaults,goals,type Goal,type Limits,type Search,type Picked} from '../engine/optimizer';
import {optimizerLabels} from '../engine/optimizerLabels';
import {encodeShareHash} from '../utils/shareState';
import {LOCALE_HOME} from '../i18n/locales';
import {CONTACT_EMAIL,SITE_HOST} from '../config/site';
import './optimizer.css';

const fmt=(x:number)=>x.toFixed(1);
const delta=(x:number)=>(x>0?'+':'')+fmt(x);
function download(href:string,name:string){
 const a=document.createElement('a');a.href=href;a.download=name;a.click();
}
function poster(input:ThermalInput,b:Picked,r:Picked,title:string){
 const canvas=document.createElement('canvas');canvas.width=1080;canvas.height=1350;
 const c=canvas.getContext('2d')!;
 const bg=c.createLinearGradient(0,0,1080,1350);
 bg.addColorStop(0,'#102c44');bg.addColorStop(1,'#040914');c.fillStyle=bg;c.fillRect(0,0,1080,1350);
 function text(s:string,x:number,y:number,size:number,color='#edf7ff',max=934){
   c.fillStyle=color;c.font='bold '+size+'px system-ui';c.fillText(s,x,y,max);
 }
 const cyan='#53e6ef';
 text('PC   /   AIRFLOW LAB',74,112,34,cyan);
 text(title,74,232,78);
 text(input.pcCase.name,74,315,40);
 text(input.cpu.name+'   /   '+input.gpu.name,74,380,32,'#b8cddd');
 text('BEFORE',332,512,31);text('AFTER',568,512,31,cyan);text('CHANGE',805,512,31);
 const rows:[string,number,number][]=[['CPU',b.t.cpu_temp_c,r.t.cpu_temp_c],['GPU',b.t.gpu_temp_c,r.t.gpu_temp_c],['AVG',mean(b.t),mean(r.t)],['FANS',b.count,r.count]];
 rows.forEach(([name,x,y],i)=>{
   const top=550+124*i;
   c.fillStyle='#112538';c.fillRect(74,top,932,106);
   const val=(v:number)=>i===3?String(v):fmt(v)+'°C';
   text(name,104,top+70,40);text(val(x),332,top+70,43);text(val(y),568,top+70,43,cyan);
   text((y>x?'+':'')+val(y-x),805,top+70,35,y>x?'#ffbc89':cyan);
 });
 text(input.config.load.toUpperCase()+'    /    '+input.config.ambientC+'°C AMBIENT    /    CFD ESTIMATES',74,1124,31,cyan);
 text('Simulated temperatures • Actual hardware may differ',74,1198,29);
 text(SITE_HOST,74,1282,35);
 download(canvas.toDataURL('image/png'),'airflow-comparison.png');
}

function Measurements({base,result,locale}:{base:Picked;result:Picked;locale:Locale}){
 const {l}=optimizerLabels(locale);
 const [cpu,setCpu]=useState(''),[gpu,setGpu]=useState(''),[error,setError]=useState(false);
 const fields=['minutes','cpuRpm','gpuRpm','pumpRpm'] as const;
 const [readings,setReadings]=useState<Record<string,string>>({});
 const validExtra=(k:string,n:unknown)=>typeof n==='number'&&Number.isInteger(n)&&n>=(k==='minutes'?1:0)&&n<=100000;
 const extra=Object.fromEntries(fields.filter(k=>readings[k]).map(k=>[k,Number(readings[k])]));
 const build=encodeShareHash(base.config);
 const valid=(v:unknown)=>typeof v==='number'&&Number.isFinite(v)&&v>=base.config.ambientC&&v<=125;
 const ok=Object.entries(extra).every(([k,n])=>validExtra(k,n))&&valid(Number(cpu))&&valid(Number(gpu))&&!error;
 const dc=Number(cpu)-base.t.cpu_temp_c,dg=Number(gpu)-base.t.gpu_temp_c;
 const report=JSON.stringify({version:1,build,...extra,ambientC:base.config.ambientC,load:base.config.load,cpuC:Number(cpu),gpuC:Number(gpu)},null,2);
 return <details className="ao-cal"><summary>{l('Compare real temperatures','匯入實測溫度與校準','実測値で補正','실측 온도 보정')}</summary>
 <p>{l('Enter steady CPU package and GPU core averages for the original build at this load and room temperature. Local only.','填入原配置喺相同室溫及負載下穩定後嘅 CPU 封裝及 GPU 核心平均溫度。資料只喺本機處理。','元の構成で同室温・同負荷の安定時のCPUパッケージとGPUコア平均を入力。端末内で処理します。','기존 구성과 동일한 실내 온도와 부하에서 안정된 CPU 패키지 및 GPU 코어 평균을 입력하세요. 기기에서만 처리됩니다.')}</p>
 <div className="ao-flex">
 {(['CPU','GPU'] as const).map((s,i)=><label key={s}>{s} °C <input type="number" step="0.1" min={base.config.ambientC} max="125" value={i?gpu:cpu} onChange={e=>{setError(false);(i?setGpu:setCpu)(e.target.value)}}/></label>)}
 {fields.map((k,i)=><label key={k}>{[l('Minutes','分鐘','分','분'),'CPU RPM','GPU RPM',l('Pump RPM','水泵 RPM','ポンプ RPM','펌프 RPM')][i]} <input type="number" placeholder="—" min={i?0:1} max="100000" value={readings[k]??''} onChange={e=>{setReadings({...readings,[k]:e.target.value});setError(false)}}/></label>)}
 <label>{l('Import','匯入','取込','가져오기')} JSON <input type="file" accept=".json" onChange={async e=>{
   const f=e.target.files?.[0];if(!f)return;
   e.target.value='';
   try{
     if(f.size>16384)throw Error();
     const x=JSON.parse(await f.text());
     if(x.version!==1||x.build!==build||!valid(x.cpuC)||!valid(x.gpuC))throw Error();
     const optional:Record<string,string>={};
     for(const k of fields)if(k in x){if(!validExtra(k,x[k]))throw Error();optional[k]=String(x[k])}
     setReadings(optional);
     setCpu(String(x.cpuC));setGpu(String(x.gpuC));setError(false);
   }catch{setError(true);setCpu('');setGpu('')}
 }}/></label></div>
 {(error||((cpu||gpu)&&!ok))&&<p role="alert">{l('Use a matching build and valid readings.','請核對配置及兩項溫度。','構成と温度を確認してください。','구성 및 온도를 확인하세요.')} {base.config.ambientC}–125°C</p>}
 {ok&&<div data-calibrated>
 <p>Δ CPU {delta(dc)}°C · Δ GPU {delta(dg)}°C</p>
 <p>{l('Selected setup with fixed offsets','選取方案套用固定偏差後','固定補正後','고정 보정 결과')} · CPU {fmt(result.t.cpu_temp_c+dc)}°C · GPU {fmt(result.t.gpu_temp_c+dg)}°C</p>
 <p>{l('One sample cannot validate other layouts. Rankings stay unchanged.','單次偏差未必適用於其他風道，排名維持原始估算。','単一の補正は他の配置を保証しません。順位は変わりません。','단일 보정은 다른 배치를 보장하지 않으며 순위는 유지됩니다.')}</p>
 <div className="ao-flex"><button onClick={()=>download('data:application/json;charset=utf-8,'+encodeURIComponent(report),'airflow-measurement.json')}>JSON ↓</button>
 <a href={'mailto:'+CONTACT_EMAIL+'?subject=Airflow%20calibration&body='+encodeURIComponent(report)}>{l('Draft email with build & measurements','草擬電郵分享配置及實測值','構成と測定値のメールを作成','구성 및 측정값 이메일 작성')} ↗</a></div></div>}
 </details>;
}

export function Optimizer({input,locale,apply}:{input:ThermalInput;locale:Locale;apply:(c:SimConfig,id:string)=>void}){
 const w=optimizerLabels(locale),{l}=w;
 const [limits,set]=useState<Limits>(defaults);
 const [result,show]=useState<Search>();
 const [restore,remember]=useState<SimConfig>();
 const [goal,select]=useState<Goal>('overall');
 const [busy,spin]=useState(false),[failed,fail]=useState(false),[copied,copy]=useState('');
 const worker=useRef<Worker|null>(null),expected=useRef('');
 const current=encodeShareHash(input.config);
 function stop(){worker.current?.terminate();worker.current=null;spin(false)}
 function clear(){stop();show(undefined);fail(false);copy('')}
 useEffect(()=>{
   if(expected.current!==current){clear();remember(undefined)}
   expected.current=current;
   return ()=>{worker.current?.terminate();worker.current=null};
 },[current]);
 function start(){
   clear();spin(true);
   try{
     const job=new Worker(new URL('../engine/optimizerWorker.ts',import.meta.url),{type:'module'});
     worker.current=job;
     job.onmessage=({data}:MessageEvent<Search>)=>{
       if(worker.current!==job)return;
       stop();remember(undefined);show(data);select('overall');
     };
     job.onerror=()=>{if(worker.current===job){stop();fail(true)}};
     job.postMessage({input,limits});
   }catch{stop();fail(true)}
 }
 function update(patch:Partial<Limits>){clear();set({...limits,...patch})}
 function change(c:SimConfig,id:string){remember(id==='restore'?undefined:result?.base.config);expected.current=encodeShareHash(c);apply(c,id)}
 const r=result?.picks[goal],b=result?.base;
 const link=r?location.origin+LOCALE_HOME[locale]+'#'+encodeShareHash(r.config):'';
 const flags=[
   ['lockTower',l('Lock tower direction','鎖定塔散風向','空冷の向きを固定','공랭 방향 고정')],
   ['existing',l('Use existing fans only','只用現有風扇','手持ちのファンのみ','기존 팬만 사용')],
   ['positive',l('Positive pressure only','只限正壓','正圧のみ','양압만')],
   ['move',l('Allow radiator relocation','允許移動冷排','ラジエーター移動可','라디에이터 이동 허용')]
 ] as const;
 const line=(x:Picked)=><><span>{fmt(x.t.cpu_temp_c)}°</span><span>{fmt(x.t.gpu_temp_c)}°</span><span>{fmt(mean(x.t))}°</span><span>{x.count}</span></>;
 return <section className="ao" id="optimizer" data-optimizer>
 <div className="ao-flex ao-head"><div><small>AIRFLOW / OPTIMIZER</small><h2>{w.title}</h2></div>
 <button className="ao-action" data-search onClick={busy?stop:start}>{busy?l('Cancel','取消','中止','취소'):w.run} {busy?'×':'↗'}</button></div>
 {restore&&!result&&<button onClick={()=>{clear();change(restore,'restore')}}>{w.undo}</button>}
 <div className="ao-grid">
 <label>{l('Max fans incl. radiator','風扇上限（含冷排）','上限（ラジエーター込）','팬 상한 (라디에이터 포함)')}
 <select value={limits.budget} onChange={e=>update({budget:+e.target.value})}><option value={99}>Auto</option>
 {input.pcCase.fan_slots.map((s,i)=><option key={s.id}>{i+1}</option>)}</select></label>
 <label>{l('Speed limit','轉速上限','速度上限','속도 상한')} · {limits.speed}%<input type="range" min="30" max="100" step="5" value={limits.speed} onChange={e=>update({speed:+e.target.value})}/></label>
 {(['cpu','gpu'] as const).map(k=><label key={k}>{w.quiet} · {k.toUpperCase()} ≤ {limits[k]}°C<input type="range" min="45" max="100" value={limits[k]} onChange={e=>update({[k]:+e.target.value})}/></label>)}
 </div>
 <div className="ao-flex">{flags.map(([k,s])=>(k==='move'&&input.cooler.type!=='aio')||(k==='lockTower'&&input.cooler.type!=='air')?null:<label key={k}><input type="checkbox" checked={limits[k]} onChange={e=>update({[k]:e.target.checked})}/> {s}</label>)}</div>
 <p role="status">{busy?l('Testing layouts and refining with CFD…','正在比較配置及用 CFD 複算…','配置とCFDを計算中…','배치 및 CFD 계산 중…'):failed?l('Search failed. Retry with workers enabled.','搜尋失敗，請啟用 Worker 再試。','Workerを有効にして再試行してください。','Worker를 활성화하고 재시도하세요.'):result?w.projection+' · '+result.tested+' → CFD '+result.refined:l('Compare seven goals without changing your hardware.','保留原有硬件，一次比較七個目標。','同じ機材で7つの目的を比較。','같은 하드웨어로 7가지 목표를 비교하세요.')}</p>
 {result&&b&&<div className="ao-results">
 <div><div className="ao-row ao-muted"><span>°C</span><span>CPU</span><span>GPU</span><span>{w.avg}</span><span>{w.fans}</span></div>
 <div className="ao-row"><strong>{w.before}</strong>{line(b)}</div>
 {goals.map(g=>{
   const item=result.picks[g];
   return <button key={g} data-goal={g} className="ao-row" disabled={!item} aria-pressed={goal===g} onClick={()=>{select(g);copy('')}}><strong>{w[g]}</strong>{item?line(item):<span style={{gridColumn:'2/-1'}}>{l('No match','無符合方案','該当なし','일치 없음')}</span>}</button>
 })}
 <p>{l('Quiet uses summed cubed speed fractions, not measured dB. Value minimizes fans within 1°C of the best unthrottled average.','靜音以轉速比例三次方總和估算，非實測分貝。性價比會揀無降頻、平均溫度距最佳無降頻結果 1°C 內最少風扇嘅方案。','静音は回転率の3乗和で推定。コスパは非制限時の最低平均+1°C以内で最少台数。','저소음은 속도 비율 세제곱 합으로 추정합니다. 가성비는 스로틀링 없이 최저 평균 +1°C 이내 최소 팬 수입니다.')}</p></div>
 {r?<div className="ao-detail" data-preview>
 <h3>{w[goal]} · CPU {delta(r.t.cpu_temp_c-b.t.cpu_temp_c)}° · GPU {delta(r.t.gpu_temp_c-b.t.gpu_temp_c)}°</h3>
 {input.cooler.type==='air'&&<p data-tower>CPU {r.config.airDirection==='right_to_left'?'←':'→'} {r.config.airDirection!==b.config.airDirection&&l('Flip tower fans','需要反轉塔散風扇','空冷ファンを反転','타워 팬 반전 필요')}</p>}
 <p>PCIe → CPU · {fmt(b.t.bracket.impactC)} → {fmt(r.t.bracket.impactC)}°C</p>
 {r.config.aioZone&&<p>AIO · {r.config.aioZone} · {r.config.aioFanMode} · {r.config.aioRpmPct}%</p>}
 <div className="ao-flex"><svg viewBox="0 0 200 178" width="154" aria-hidden="true"><rect x="3" y="3" width="194" height="172" rx="12" fill="#091524" stroke="#354963"/>
 <text x="68" y="66" fill="#bdd2ef">CPU</text><text x={input.pcCase.layout.vertical_gpu_only?125:68} y="118" fill="#bdd2ef">GPU</text>
 {active(r.t).map(f=><circle key={f.slot.id} cx={10+180*f.slot.pos.x} cy={10+158*f.slot.pos.y} r="7" fill={f.state==='intake'?'#53e6ef':'#ffbc89'}/>)}</svg>
 <div style={{flex:'1 1 140px'}}>{(['intake','exhaust'] as const).map((s,i)=><p key={s} style={{color:i?'#ffbc89':'#53e6ef'}}>{i?l('Exhaust','排風','排気','배기'):l('Intake','入風','吸気','흡기')} · {active(r.t).filter(f=>f.state===s).map(f=>f.slot.id+(f.is_radiator?' (AIO)':'')+' '+f.rpm_pct+'%').join(' · ')||'—'}</p>)}</div></div>
 <p>{l('Extra fans','額外風扇','追加ファン','추가 팬')} +{r.extra} · {l('Dust index','積塵指數','粉塵指数','먼지 지수')} {fmt(b.t.dust_index)} → {fmt(r.t.dust_index)} · {l('Pressure','氣壓','気圧','압력')} {fmt(r.t.pressure_pct)}%</p>
 <p>GPU → CPU {fmt(b.t.gpu_plume_to_cpu_c)} → {fmt(r.t.gpu_plume_to_cpu_c)}°C · {l('Stagnation','積熱指數','滞留','정체')} {fmt(100*b.t.local_heat!.peak)} → {fmt(100*r.t.local_heat!.peak)}%</p>
 {(r.t.cpu_throttled||r.t.gpu_throttled)&&<p role="alert">⚠ {l('Thermal throttling','預計出現過熱降頻','熱制限','열 스로틀링')}</p>}
 <div className="ao-flex">
 <button className="ao-action" data-apply disabled={current===encodeShareHash(r.config)} onClick={()=>change(r.config,'optimizer-'+goal)}>{w.apply}</button>
 <button data-undo disabled={current===encodeShareHash(b.config)} onClick={()=>change(b.config,'restore')}>{w.undo}</button>
 <button data-png onClick={()=>poster(input,b,r,w[goal])}>PNG ↓</button>
 <button data-copy onClick={async()=>{try{await navigator.clipboard.writeText(link);copy('✓')}catch{copy(link)}}}>{l('Copy link','複製連結','リンクをコピー','링크 복사')} {copied==='✓'&&copied}</button>
 </div>{copied===link&&<input readOnly value={link} onFocus={e=>e.target.select()}/>}
 </div>:<p>{w.error}</p>}
 </div>}
 {b&&r&&<Measurements base={b} result={r} locale={locale}/>}
 </section>
}
