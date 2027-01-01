import {optimizerLabels} from '../engine/optimizerLabels';
import type {SimConfig,ThermalResult,Locale} from '../types/hardware';
type Props={locale:Locale;config:SimConfig;change:(p:Partial<SimConfig>)=>void};
export function RearControls({locale,config,change}:Props){
 const {l}=optimizerLabels(locale);
 return <div className="my-3 grid gap-2 rounded-xl border border-slate-700 bg-slate-950/50 p-3 text-xs text-slate-300">
 <label>{l('GPU airflow preset','GPU 散熱方式','GPU 排気方式','GPU 냉각 방식')}
 <select data-route className="mt-1 w-full rounded-md bg-slate-800 p-2" value={config.gpuRoute??'auto'} onChange={e=>change({gpuRoute:e.target.value as SimConfig['gpuRoute']})}>
 <option value="auto">{l('Card default','顯示卡預設','既定値','카드 기본값')}</option>
 <option value="open">{l('Open air','開放式','開放型','개방형')}</option>
 <option value="through">{l('Flow through','穿透式','貫通型','관통형')}</option>
 <option value="dual">{l('Dual flow through','雙穿透式','両側貫通型','듀얼 관통형')}</option>
 <option value="blower">{l('Blower','渦輪式','外排気型','블로워')}</option>
 </select></label>
 <label>{l('Rear wall clearance','機尾離牆距離','背面と壁の間隔','후면 벽 간격')} · {config.rearGapMm??300} mm
 <input data-gap className="mt-2 w-full accent-cyan-400" type="range" min="20" max="600" step="10" value={config.rearGapMm??300} onChange={e=>change({rearGapMm:+e.target.value})}/></label>
 <p className="text-[11px] text-slate-400">{l('Estimated airflow and wall effects. Presets change heat routing only.','風量及牆距影響為估算。預設只改變廢熱分配。','風量と壁の影響は推定値。排熱経路のみ変更。','풍량과 벽의 영향은 추정치이며 열 분배만 변경합니다.')}</p>
 </div>
}
export function RearHeat({locale,t}:{locale:Locale;t:ThermalResult}){
 const {l}=optimizerLabels(locale),b=t.bracket;
 const rows=[
 [l('Inside case','機內','ケース内','케이스 내부'),b.internalW.toFixed(1)+' W'],
 [l('Of which upward','其中向上','うち上方向','상향분'),b.upW.toFixed(1)+' W'],
 [l('Rear outlet','機尾排出','背面排気','후면 배기'),b.rearW.toFixed(1)+' W'],
 ['PCIe',b.cfm.toFixed(1)+' CFM · '+b.outletC.toFixed(1)+'°C'],
 [l('Re-entering case','回流入機箱','再流入','재유입'),b.returnedW.toFixed(1)+' W'],
 ['PCIe → CPU', '+'+b.impactC.toFixed(2)+'°C']];
 return <div data-bracket className="mt-3 grid gap-1 rounded-xl border border-orange-300/20 bg-slate-950/60 p-3 text-xs text-slate-300">
 <strong className="text-orange-300">{l('GPU heat estimate','GPU 廢熱估算','GPU 排熱推定','GPU 발열 추정')} · {t.power_gpu_w} W</strong>
 {rows.map(([k,v])=><div key={k} className="flex flex-wrap justify-between gap-1"><span>{k}</span><span className="font-mono">{v}</span></div>)}
 {b.competition>0&&<p data-competition className="mt-1 text-amber-300">{l('Rear exhaust and tower compete for air. Try CPU ←.','後扇排風同塔散爭奪進氣，試下 CPU ←。','背面排気と空冷が吸気を奪い合います。CPU ← を試してください。','후면 배기와 타워가 흡기 경쟁 중입니다. CPU ← 방향을 시도하세요.')}</p>}
 </div>
}
