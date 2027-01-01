import {benchmarkReport} from '../benchmarks';
import { type HardwareData } from '../../src/data';
import { resolveBuild } from '../../src/engine/build';
import type { Locale, PcCase, ThermalResult } from '../../src/types/hardware';
import { LOCALES } from '../../src/i18n/locales';
import { esc, homePath, tr, tableHtml, renderPage, breadcrumbJsonLd, brandName } from './html';
import { experimentData, slugs, type Row } from './experiments';
import { stories } from './labCopy';
import { optimized } from './optimized';
import { caseNote } from './caseNotes';

const labels = (l:Locale) => (en:string,zh:string,ja:string,ko:string) => tr(l,en,zh,ja,ko);
const fmt = (v:number) => v.toFixed(1);
const delta = (v:number) => (v>0?'+':'')+fmt(v)+' °C';
const method = (l:Locale) => tr(l,'How we estimate temperatures','溫度估算方法','温度推定の仕組み','온도 추정 방법');

function compare(l:Locale, data:HardwareData, rows:Row[]) {
  const t=labels(l), home=homePath(l);
  const {pcCase,cpu,cooler,psu}=resolveBuild(data,rows[0].cfg);
  const intake=t('Intake','入風','吸気','흡기'), exhaust=t('Exhaust','排風','排気','배기');
  const loads={gaming:t('Gaming','遊戲','ゲーム','게임'),stress:t('Stress','壓力測試','高負荷','고부하'),idle:t('Idle','待機','アイドル','대기')};
  const ids='ABCD';
  const diagrams = rows.map(({t:r,cfg,hash},i)=>{
    const {gpu}=resolveBuild(data,cfg);
    const fans=r.fans.filter(f=>!f.disabled && f.state!=='none' && f.rpm_pct>0);
    const markers=fans.map(({slot:s,state,is_radiator})=>{
      const x=10+s.pos.x*180,y=10+s.pos.y*158;
      const sign=state==='intake'?1:-1;
      const symbol=s.zone==='side'?(sign>0?'⊙':'⊗'):s.zone==='top'||s.zone==='bottom'?((s.zone==='top')===(sign>0)?'↓':'↑'):((s.zone==='rear')===(sign>0)?'→':'←');
      return `<g transform="translate(${x},${y})"><circle r="12" fill="${sign>0?'#67e8f9':'#fdba74'}" ${is_radiator?'stroke="white" stroke-width="3"':''}/><text text-anchor="middle" y="6" font-size="18" font-weight="bold" fill="#081422">${symbol}</text></g>`;
    }).join('');
    const direction=cfg.aioZone?'AIO':cfg.airDirection==='right_to_left'?'← CPU':'CPU →';
    const count=fans.filter(f=>f.state==='intake').length;
    const detail=fans.map(f=>f.slot.id+' '+(f.state==='intake'?intake:exhaust)).join(', ');
    return `<a class="lab-run" href="${home}#${esc(hash)}" data-lab-run="${ids[i]}">
      <b>${ids[i]} · ${loads[cfg.load]} · ${cfg.ambientC}°C</b>
      <svg viewBox="0 0 200 178" role="img" aria-label="${esc(detail)}">
        <rect x="7" y="7" width="186" height="164" rx="9" fill="#06101e" stroke="#445773"/>
        <text x="76" y="63" text-anchor="middle" fill="#b5c6da" font-size="13">${direction}</text>
        <g transform="${pcCase.layout.vertical_gpu_only ? 'rotate(-90 84 106) translate(15 28)' : ''}">
        <rect x="30" y="94" width="108" height="25" rx="4" fill="#223650"/>
        <text x="84" y="111" text-anchor="middle" font-size="12" fill="#dbeafe">GPU</text></g>${markers}
      </svg>
      <strong>${esc(gpu.name.replace(/NVIDIA GeForce /,''))}${cfg.topGlass?' · '+t('Glass','玻璃頂','ガラス','유리'):''}</strong>
      <span><i>${count} ${intake}</i> · <em>${fans.length-count} ${exhaust}</em></span>
      <b>${t('Run layout','載入配置','構成を開く','구성 열기')} ↗</b></a>`;
  }).join('');
  const table=tableHtml([t('Run','組別','構成','구성'),'CPU °C','GPU °C','CPU / GPU W',t('In − out','入風 − 排風','吸気 − 排気','흡기 − 배기')+' CFM',t('Dust','入塵','ほこり','먼지')+' /100',t('GPU plume','GPU 熱流','GPU排熱','GPU 열류')+' °C'],
    rows.map(({t:r},i)=>({numeric:[1,2,3,4,5,6],cells:[ids[i],fmt(r.cpu_temp_c),fmt(r.gpu_temp_c),r.power_cpu_w+' / '+r.power_gpu_w,fmt(r.pressure_delta_cfm),fmt(r.dust_index),fmt(r.gpu_plume_to_cpu_c)]})));
  return `<p class="note">${esc([pcCase.name,cpu.name,cooler.name,psu.name].join(' · '))}</p>
  <p>${t('Simulated estimates. Active fans at 70% of their own speed range. Cyan marks intake, amber exhaust. Diagrams show slots, not physical clearances.','模擬估算。運作中嘅風扇各用本身轉速嘅 70%。青色入風、橙色排風。圖示只表示槽位，唔代表實際安裝空間。','シミュレーション推定値。各ファンは70%設定。水色は吸気、橙は排気。図は位置のみで干渉は表しません。','시뮬레이션 추정치입니다. 각 팬은 70% 설정이며 하늘색은 흡기, 주황색은 배기입니다. 그림은 위치만 나타냅니다.')}</p>
  <div class="lab-runs">${diagrams}</div>${table}
  <p class="note">${t('Open any layout to reproduce it. Wait for the local CFD reading. The simulator saves the loaded build in this browser.','撳配置重現結果，等局部 CFD 讀數出現。瀏覽器會自動儲存載入嘅配置。','構成を開き局所CFDの表示を待ちます。開いた構成はブラウザーに自動保存されます。','구성을 열고 국소 CFD 표시를 기다리세요. 열린 구성은 브라우저에 자동 저장됩니다.')} <a href="${home}methodology/">${method(l)} →</a></p>`;
}

export function caseLab(l:Locale,data:HardwareData,pc:PcCase) {
  const rows=experimentData(data).layouts(pc);
  const [a,b,c,d]=rows.map(r=>r.t), t=labels(l);
  const diff=(x:ThermalResult,y:ThermalResult)=>`CPU ${delta(y.cpu_temp_c-x.cpu_temp_c)} · GPU ${delta(y.gpu_temp_c-x.gpu_temp_c)}`;
  return `<section class="section" data-case-lab><h2 class="sec">${t('Airflow Lab · Three layouts','風道實驗室 · 三種配置','気流ラボ · 3つの配置','기류 실험실 · 세 가지 배치')}</h2>
  <p class="lead">${esc(caseNote(l,pc.id))}</p>
  <p>${t('A starts with two fans. B and C use identical slots at different loads. D fills all modelled slots. Compare A to B for gaming and C to D for stress.','A 由兩把起步，B 同 C 用同一套配置測試兩種負載，D 裝滿模型內所有槽位。遊戲比較 A 同 B，壓力測試比較 C 同 D。','Aは2基、BとCは同じ位置で負荷のみ変更、Dは全位置を使います。ゲームはAとB、高負荷はCとDを比較します。','A는 팬 두 개, B와 C는 같은 배치에 다른 부하, D는 모든 자리를 씁니다. 게임은 A와 B, 고부하는 C와 D를 비교하세요.')}</p>
  ${compare(l,data,rows)}
  <div class="panel"><strong>A → B</strong>　${diff(a,b)}<br><strong>C → D</strong>　${diff(c,d)}</div>
  ${optimized(l,data,rows[1].cfg)}
  <p><a href="${homePath(l)}lab/${pc.id==='fractal_design_north_xl'?'radiator':pc.layout.supports_top_glass_mode?'o11-vision':'pressure'}/">${t('Related experiment','延伸實驗','関連実験','관련 실험')} →</a></p></section>`;
}


export function labPages(l: Locale,data:HardwareData,siteUrl:string) {
  const t=labels(l),home=homePath(l),root=home+'lab/',name=t('Airflow Lab','風道實驗室','気流ラボ','기류 실험실');
  const tests=experimentData(data).tests;
  const pages = new Map<string,string>();
  function add(path:string,title:string,desc:string,body:string) {
    const trail=[{name:brandName(l),url:siteUrl+home}];
    if(path!==root && path.startsWith(root))trail.push({name,url:siteUrl+root});
    trail.push({name:title,url:siteUrl+path});
    pages.set(path,renderPage({locale:l,path,siteUrl,title:title+' | '+brandName(l),description:desc+' · '+brandName(l)+' · '+name,
      jsonLd:[breadcrumbJsonLd(trail)],ogType:path===root?'website':'article',
      body:`<article class="lab-story"><p class="kicker"><a href="${home}">${brandName(l)}</a> / <a href="${root}">${name}</a></p><h1>${esc(title)}</h1><p class="lead">${esc(desc)}</p>${body}</article>`}));
  }
  const copy=stories.map(s=>s[LOCALES.indexOf(l)]);
  const cards=copy.map(([title,desc,reading,next],i)=>{
    const path=root+slugs[i]+'/';
    const [a,b,c]=tests[i].map(v=>v.t);
    const change=(x:ThermalResult,y:ThermalResult)=>`CPU ${delta(y.cpu_temp_c-x.cpu_temp_c)} · GPU ${delta(y.gpu_temp_c-x.gpu_temp_c)}`;
    const j=(i+1)%copy.length;
    const example = ['B','C','C','C','A','B','C','C','B','C'][i];
    const caption=t('Simulator snapshot','模擬器畫面','シミュレーター画面','시뮬레이터 화면')+' · '+example;
    add(path,title,desc,`${compare(l,data,tests[i])}<div class="lab-reading"><figure>
      <img loading="lazy" src="/lab-${slugs[i]}.webp" alt="${esc(title)} · ${caption}" />
      <figcaption>${caption}</figcaption></figure><div class="prose"><h2>${t('What changed?','結果點睇？','結果の読み方','결과 해석')}</h2>
      <p class="panel">A → B　${change(a,b)}<br>B → C　${change(b,c)}</p><p>${esc(reading)}</p>
      <h2>${t('Try one change','下一步試咩？','次に試すこと','다음 실험')}</h2><p>${esc(next)}</p>
      <a href="${root+slugs[j]}/">${esc(copy[j][0])} →</a></div></div>`);
    return `<a class="card" href="${path}"><span class="pill pill-cyan">${String(i+1).padStart(2,'0')}</span><h2>${esc(title)}</h2><p>${esc(desc)}</p></a>`;
  }).join('');
  add(root,name,t('Ten cooling questions, thirty configurations. Open any run and change one setting at a time.','十條散熱問題，三十組配置。打開任何一組，每次只改一個設定，自己比較結果。','冷却に関する10の問いと30の構成。各構成を開き、設定を1つずつ変えて比較できます。','냉각 질문 10개와 구성 30개입니다. 구성을 열고 한 번에 설정 하나만 바꿔 보세요.'),`<p><a href="${home}methodology/">${method(l)} →</a></p><div class="cards">${cards}</div>`);
  add(home+'methodology/',method(l),t('We built this tool to compare fan layouts before buying parts. It predicts steady temperatures under a fixed load. Actual PC measurements can differ.','我哋開發呢個工具，方便大家買零件前比較風道。模型估算固定負載下嘅穩定溫度，實機量度可能有差異。','購入前にファン配置を比較するためのツールです。一定負荷での定常温度を推定するため実測とは差があります。','구매 전에 팬 배치를 비교하는 도구입니다. 일정 부하의 정상 상태를 추정하므로 실측과 다를 수 있습니다.'),methodBody(l,data));
  return pages;
}

function methodBody(l:Locale,data:HardwareData) {
  const t=labels(l),home=homePath(l);
  return `<div class="prose">
  <h2>${t('From watts to degrees','由功耗推算溫度','電力から温度へ','전력에서 온도까지')}</h2>
  <p>${t('The load preset sets CPU and GPU power. Panel resistance reduces each fan’s rated flow. Four connected zones share heat from the floor to the roof. We estimate chip temperature from local intake temperature, a chip offset and power times thermal resistance. Readings stop at the chip limit.','負載設定決定 CPU 同 GPU 功耗。面板阻力會降低風扇標稱風量。機箱由底到頂分四區交換熱量，晶片溫度由局部入風溫度、晶片溫差修正同功耗乘熱阻相加推算，讀數以晶片溫度上限為限。','負荷設定でCPUとGPUの電力を決め、パネル抵抗で風量を補正します。上下4領域で熱を交換し、吸気温度に補正値と電力×熱抵抗を加え、チップの上限で表示を止めます。','부하에 따라 CPU와 GPU 전력을 정하고 패널 저항으로 풍량을 보정합니다. 위아래 네 구역의 열 교환을 계산해 흡기 온도에 보정값과 전력×열저항을 더하고 칩 상한에서 표시를 제한합니다.')}</p>
  <h2>GPU · PCIe</h2>
  <p>${t('A share of GPU power exits through the rear bracket. The model estimates this flow from an assumed temperature rise, then routes some of the exhaust to nearby rear intakes. Below 200 mm, a wall progressively restricts the jet. These are scenarios without measured outlet flow. The 2D slice approximates vertical cards.','GPU 部分熱量經 PCIe 擋板排出。模型用假設溫升估算風量，再計算附近後扇吸回嘅熱風。機尾離牆少於 200 mm 時逐步增加阻力。呢啲係情境假設，未經出口風量實測，垂直顯示卡亦只作二維近似。','GPUの排熱の一部はPCIe背面から出ます。仮定した温度差から風量と再吸気を推定し、壁まで200 mm未満で抵抗を増やします。実測ではなく、縦置きも2次元近似です。','GPU 열 일부가 PCIe 후면으로 배출됩니다. 가정한 온도 차로 풍량과 재흡기를 추정하고 벽 간격 200 mm 미만에서 저항을 높입니다. 실측값이 아니며 수직 카드는 2차원 근사입니다.')}</p>
  <h2>${t('What the particles show','氣流粒子點睇','粒子の意味','입자가 보여 주는 것')}</h2>
  <p>${t('The animation shows a two-dimensional airflow field. Lab numbers use a separate 48-row, 400-step flow calculation. Four samples near the inlets flag slow hot air and opposing streams. GPU-only heat tracing estimates how much hot air reaches the CPU. The correction is capped at 4°C per inlet.','動畫顯示二維氣流。實驗另用 48 行網格計算 400 步，喺入風口附近取樣四次，估算滯留熱風同逆流。另追蹤 GPU 熱流到達 CPU 嘅程度，每個入風口最多額外修正 4°C。','動画は二次元の気流です。実験では別に48行・400ステップで計算し、吸気口付近で4回、滞留熱と逆流を調べます。GPU排熱も別に追跡し、吸気補正は最大4°Cです。','애니메이션은 2차원 기류입니다. 실험은 48행에서 400단계를 별도로 계산하고 흡기 주변을 네 번 표본 추출해 열 정체와 역류를 추정합니다. GPU 열을 따로 추적하며 흡기 보정은 최대 4°C입니다.')}</p>
  <h2>${t('Calibration and a known miss','校準同已知偏差','調整と既知の誤差','보정과 알려진 오차')}</h2>
  <p>${t('Fan pressure curves use rated endpoints and estimated losses. The model reduces power at thermal limits. Tests use substitute hardware. Rows 1–2 were fitted, row 3 checks the same panel, and rows 4–5 use a separate case held out from fitting.','風壓曲線由額定端點同估算阻力推算。到達溫度上限會降低功耗。測試使用替代硬件。頭兩行用作校準，第三行檢查同一面板，最後兩行用另一款未參與校準嘅機箱驗證。','風圧曲線は定格値から推定し、温度上限で電力を下げます。代替機材で最初の2行は調整、3行目は同じパネル、最後の2行は調整外のケースです。','정격값으로 풍압 곡선을 추정하고 온도 한계에서 전력을 낮춥니다. 대체 부품으로 첫 두 행은 보정, 세 번째는 같은 패널, 마지막 두 행은 별도 검증입니다.')}</p>
  ${tableHtml([t('Change','改動','変更','변경'),t('Published','公開實測','実測','실측'),t('Model','模型','モデル','모델'),t('Error','誤差','誤差','오차')],benchmarkReport(data).rows.map(r=>({cells:['<a href="'+r.source+'">'+r.label+'</a> · '+r.sensor.toUpperCase(),...[r.published,r.model,r.error].map(n=>(n>0?'+':'')+n+'°C')]})))}
  <a href="/benchmarks.json" download>${t('Download comparisons','下載測試條件同結果','比較データ','비교 데이터')} (JSON)</a>
  <p>${t('Compare like loads at the same room temperature. Small gaps can disappear with a different fan curve, panel or cable route. Dust is a relative index. We do not measure noise or time to warm up.','比較時固定室溫同負載。風扇曲線、面板、走線都可能抵消細微溫差。入塵只係相對指數，模型冇量度噪音同升溫時間。','室温と負荷を揃えてください。ファン制御や配線で小差は消えます。ほこりは相対値で騒音や昇温時間は測定しません。','실내 온도와 부하를 맞추세요. 팬 제어나 배선이 작은 차이를 없앨 수 있습니다. 먼지는 상대 지수이며 소음과 가열 시간은 측정하지 않습니다.')}</p>
  <a href="${home}lab/model-check/">${t('Repeat the room temperature test','重做室溫實驗','室温テストを再現','실내 온도 실험 재현')} →</a></div>`;
}
