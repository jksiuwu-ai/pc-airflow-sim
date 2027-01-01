import type { Locale, ThermalResult } from '../types/hardware';
import { formatNumber } from '../i18n/translations';

const copy = {
  en: ['Local CFD · intake rise', 'Includes GPU → CPU', 'Hot pocket', 'upper left|upper centre|upper right|middle left|centre|middle right|lower left|lower centre|lower right', 'Zonal estimate'],
  'zh-HK': ['局部 CFD · 入風額外溫升', '當中 GPU → CPU', '最明顯積熱區', '左上|中上|右上|左中|中央|右中|左下|中下|右下', '分區模型估算'],
  ja: ['局所 CFD · 吸気温度の上昇分', 'うち GPU → CPU', '熱だまり', '左上|中央上|右上|左中央|中央|右中央|左下|中央下|右下', 'ゾーン別推定'],
  ko: ['국소 CFD · 추가 흡기 온도 상승', '포함된 GPU → CPU 영향', '열 정체 구역', '왼쪽 위|가운데 위|오른쪽 위|왼쪽 중앙|중앙|오른쪽 중앙|왼쪽 아래|가운데 아래|오른쪽 아래', '구역별 추정'],
};

export function LocalHeat({ locale, heat }: { locale: Locale; heat: ThermalResult['local_heat'] }) {
  const [title, plume, pocket, locations, fallback] = copy[locale];
  const rise = (c: number) => '+' + formatNumber(c, 1) + '°C';
  if (!heat) return <p className="mt-2 text-[11px] text-slate-400">{fallback}</p>;
  return (
    <div data-local-heat className="mt-2 rounded-lg border border-white/10 bg-black/20 px-2.5 py-2 text-[11px] leading-relaxed text-slate-300">
      <div className="font-semibold text-slate-200">{title}</div>
      <div className="flex flex-wrap gap-x-4 font-mono">
        <span className="text-cyan-200">CPU {rise(heat.cpu_c)}</span>
        <span className="text-orange-200">GPU {rise(heat.gpu_c)}</span>
      </div>
      {heat.plume_c >= 0.05 && <div>{plume} {rise(heat.plume_c)}</div>}
      {heat.pocket >= 0 && <div>{pocket} · {locations.split('|')[heat.pocket]}</div>}
    </div>
  );
}
