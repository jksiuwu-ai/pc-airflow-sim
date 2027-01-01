import * as React from 'react';
import type { Locale } from '../types/hardware';
import { LOCALE_HOME, LOCALES } from '../i18n/locales';

export function Learn({locale}: {locale:Locale}): React.JSX.Element {
  const t=(en:string,zh:string,ja:string,ko:string)=>[en,zh,ja,ko][LOCALES.indexOf(locale)];
  const root=LOCALE_HOME[locale];
  const steps=[
    t('Match your hardware','揀選硬件','パーツを選ぶ','부품 선택'),
    t('Trace the airflow','追蹤氣流','気流を追う','기류 확인'),
    t('Change one thing','每次改一項','1つずつ変更','한 번에 하나씩 변경'),
  ];
  const notes=[
    t('Choose your case, cooler and graphics card. Set room temperature and workload first so both runs start on equal terms.','揀機箱、散熱器同顯示卡。先設定室溫同負載，確保兩次模擬嘅條件一致。','ケース、クーラー、GPUを選び、比較する室温と負荷を揃えます。','케이스, 쿨러, GPU를 선택하고 실내 온도와 부하를 동일하게 맞추세요.'),
    t('Follow outside air to the GPU and CPU cooler. Air that exits through a nearby vent before reaching either part does little cooling.','跟住外面嘅冷風睇佢點去到顯示卡同塔散。如果啲風太早由附近出口排走，就幫唔到零件散熱。','外気がGPUとCPUクーラーまで届くか追います。途中で排出されると冷却に活かせません。','외기가 GPU와 CPU 쿨러까지 닿는지 확인하세요. 바로 옆으로 빠지는 공기는 냉각에 도움이 적습니다.'),
    t('Copy the first setup with Share. Flip one fan, wait for local CFD, then compare both chip temperatures and the dust index.','用分享功能複製第一組配置。反轉一把風扇，等局部 CFD 更新，再比較兩粒晶片溫度同入塵指數。','最初の構成を共有リンクで保存。1基を反転し局所CFD更新後に両方の温度とほこり指数を比較します。','공유 링크로 첫 구성을 저장하세요. 팬 하나를 뒤집고 국소 CFD가 갱신되면 두 온도와 먼지 지수를 비교하세요.'),
  ];
  const tests=[
    ['fan-count',t('3, 6 or 9 fans?','3、6 定 9 把風扇？','3基、6基、9基？','팬 3개, 6개, 9개?')],
    ['gpu-plume',t('GPU heat near the CPU','GPU 廢熱點影響 CPU？','CPUに届くGPU排熱','CPU로 향하는 GPU 열기')],
    ['radiator',t('Top or front radiator?','冷排裝頂定裝前？','天面と前面の冷却比較','상단 또는 전면 라디에이터?')],
  ];
  const link='text-cyan-300 underline decoration-cyan-500/40 underline-offset-4 hover:text-white';
  return <section data-learn="" className="panel mx-auto my-5 w-full max-w-[1280px] p-5 text-sm leading-6 text-slate-300 sm:p-8">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <h2 className="text-xl font-bold text-white">{t('How to test a fan layout','點樣比較機箱風道','ファン配置の比較方法','팬 배치 비교 방법')}</h2>
      <a className={link} href={root+'guides/'}>{t('Cooling guides','散熱指南','冷却ガイド','냉각 가이드')} →</a>
    </div>
    <div className="my-5 grid gap-5 md:grid-cols-3">{steps.map((s,i)=><div key={s}>
      <h3 className="mb-1 font-semibold text-white"><span className="mr-2 font-mono text-cyan-300">0{i+1}</span>{s}</h3>
      <p>{notes[i]}</p></div>)}</div>
    <div className="border-y border-white/10 py-4">
      <a href={root+'lab/'} className="text-base font-semibold text-white hover:text-cyan-200">{t('Airflow Lab · 10 experiments','風道實驗室 · 10 個實驗','気流ラボ · 10の実験','기류 실험실 · 실험 10개')} →</a>
      <div className="mt-3 grid gap-2 md:grid-cols-3">{tests.map(([slug,label])=><a key={slug} className="rounded-lg bg-cyan-400/5 px-3 py-3 font-medium text-cyan-200 hover:bg-cyan-400/10" href={root+'lab/'+slug+'/'}>{label} ↗</a>)}</div>
    </div>
    <div className="mt-4 grid gap-4 md:grid-cols-2">
      <div><h3 className="font-semibold text-white">{t('How close to my PC?','同實機有幾接近？','実機との差は？','실제 PC와 얼마나 비슷할까요?')}</h3>
      <p>{t('These are estimates. A restricted front panel can heat the CPU more than predicted. Use the same room temperature and compare trends.','數字係估算。密封前板可能令 CPU 升溫高過預測，建議喺相同室溫下比較趨勢。','推定値です。密閉パネルではCPUが予測以上に熱くなる場合があります。同じ室温で傾向を比べてください。','추정값입니다. 막힌 전면에서는 CPU가 예상보다 뜨거워질 수 있습니다. 같은 실내 온도에서 경향을 비교하세요.')}</p>
      <a className={link} href={root+'methodology/'}>{t('Method and calibration','計算方法同校準結果','計算方法と調整結果','계산 방법과 보정 결과')} →</a></div>
      <div><h3 className="font-semibold text-white">{t('Does more intake keep dust out?','入風多啲就唔會入塵？','吸気を増やすと防塵できる？','흡기가 많으면 먼지가 줄까요?')}</h3>
      <p>{t('It can help when the intake is filtered. Extra intake through an open grille still brings dust in. Compare airflow, not just the fan count.','有濾網先有助減少入塵。冇過濾嘅開口仍然會帶入塵埃，記得比較風量，唔好只數風扇。','フィルター付き吸気なら有効です。開口部からはほこりが入るため台数と風量を確認します。','필터가 있어야 도움이 됩니다. 열린 그릴에서는 먼지가 들어오니 팬 수와 풍량을 함께 확인하세요.')}</p>
      <a className={link} href={root+'lab/pressure/'}>{t('Compare four fans','比較四把風扇嘅方向','4基で比較','팬 4개로 비교')} →</a></div>
    </div>
  </section>;
}
