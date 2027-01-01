import {resolveFan} from '../engine/operatingPoint';
import type {FanCalc} from '../types/hardware';
import type { JSX } from 'react';
import type { Cooler, Cpu, FanModel, Gpu, Locale, PcCase, Psu } from '../types/hardware';
import { fans as allFans } from '../data';
import { buildSelectedBuildOffers } from '../config/hardwareOffers';
import { track } from '../utils/analytics';
import { translate } from '../i18n/translations';

export interface SelectedPartsCardProps {
  pcCase: PcCase;
  cpu: Cpu;
  gpu: Gpu;
  cooler: Cooler;
  /** Selected case fan model; null = case-default profile (a matching recommended fan is shown instead). */
  slots?:FanCalc[];
  fan: FanModel | null;
  /** Selected power supply. */
  psu: Psu;
  locale: Locale;
}

/** Recommended fan when the visitor keeps the case-default fan profile: a value pick matching the case's dominant 120 / 140 mm slot size. */
export function recommendedFanForCase(pcCase: PcCase): FanModel | undefined {
  let n120 = 0;
  let n140 = 0;
  for (const s of pcCase.fan_slots) {
    if (s.size_mm === 120) n120++;
    else if (s.size_mm === 140) n140++;
  }
  const preferredId = n140 > n120 ? 'arctic_p14_pwm_pst' : 'arctic_p12_pwm_pst';
  return allFans.find((f) => f.id === preferredId) ?? allFans.find((f) => f.size_mm === (n140 > n120 ? 140 : 120)) ?? allFans[0];
}

/**
 * Full-width "Shop the selected parts" section pinned to the very bottom of the simulator page
 * (above the footer), so the purchase links for the currently selected case / cooler / CPU / GPU
 * stay easy to find on both desktop and mobile. Amazon Associates links — see
 * src/config/hardwareOffers.ts; hidden entirely when no tracking ID is configured.
 */
export default function SelectedPartsCard({ slots,pcCase, cpu, gpu, cooler, fan, psu, locale }: SelectedPartsCardProps): JSX.Element | null {
  const t = (key: string, params?: Record<string, string | number>): string => translate(locale, key, params);
  const shownFan = slots?recommendedFanForCase(pcCase):fan??recommendedFanForCase(pcCase);
  const parts: Array<{ category: 'case' | 'cooler' | 'cpu' | 'gpu' | 'fan' | 'psu'; id: string; name: string }> = [
    { category: 'case', id: pcCase.id, name: pcCase.name },
    { category: 'cooler', id: cooler.id, name: cooler.name },
    { category: 'cpu', id: cpu.id, name: cpu.name },
    { category: 'gpu', id: gpu.id, name: gpu.name },
  ];
  const counts=new Map<string,{model:FanModel;count:number}>();
  for(const fc of slots??[]){
    if(fc.disabled||fc.state==='none')continue;
    const model=resolveFan(fc.slot,fan,fc.is_radiator);
    if(!model)continue;
    counts.set(model.id,{model,count:(counts.get(model.id)?.count??0)+1});
  }
  for(const {model} of counts.values())parts.push({category:'fan',id:model.id,name:model.name});
  if(!counts.size&&shownFan&&(!slots||slots.some(s=>!s.is_radiator&&!s.disabled&&s.state!=='none')))parts.push({category:'fan',id:shownFan.id,name:shownFan.name});
  parts.push({ category: 'psu', id: psu.id, name: psu.name });
  const selectedOffers = buildSelectedBuildOffers(parts);
  if (selectedOffers.length === 0) return null;

  return (
    <section className="panel mt-4 p-4 sm:p-5" data-selected-parts-card aria-labelledby="selected-parts-title">
      <div className="flex items-center justify-between gap-2">
        <h2 id="selected-parts-title" className="text-[14px] font-extrabold tracking-tight text-slate-100 sm:text-[15px]">
          {t('buy.title')}
        </h2>
        <span className="rounded-full border border-amber-300/25 bg-amber-400/10 px-2 py-0.5 text-[9.5px] font-semibold uppercase tracking-wider text-amber-200/90">
          {t('buy.badge')}
        </span>
      </div>
      <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
        {selectedOffers.map((offer) => (
          <a
            key={offer.category+offer.hardwareId}
            href={offer.url}
            target="_blank"
            rel="sponsored nofollow noopener noreferrer"
            data-buy-link={offer.category}
            data-buy-kind={offer.kind}
            data-buy-id={offer.hardwareId}
            title={offer.kind === 'product' ? t('buy.productTitle') : t('buy.searchTitle')}
            onClick={() => track('buy_click', { category: offer.category, id: offer.hardwareId, kind: offer.kind, merchant: offer.merchant })}
            className="group flex items-center gap-2.5 rounded-xl border border-white/5 bg-black/15 px-3 py-2.5 transition hover:border-cyan-300/30 hover:bg-cyan-400/[0.06]"
          >
            <span className="grid w-[56px] shrink-0 place-items-center rounded-md border border-white/10 bg-white/[0.03] px-1.5 py-1 text-center text-[9.5px] font-semibold uppercase leading-none tracking-wide text-slate-400">
              {t(`buy.cat.${offer.category}`)}
              {offer.category==='fan'&&(counts.has(offer.hardwareId)?' ×'+counts.get(offer.hardwareId)!.count:
                ({en:' · Pick','zh-HK':' · 推薦',ja:' · 推奨',ko:' · 추천'})[locale])}
            </span>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-[12px] font-semibold text-slate-200 group-hover:text-cyan-50" title={offer.name}>
                {offer.name}
              </span>
              <span className="mt-0.5 block truncate text-[10px] text-slate-500">{t('affiliate.via', { merchant: offer.merchant })}</span>
            </span>
            <span className="shrink-0 font-mono text-[9.5px] uppercase tracking-wide text-cyan-200/80 group-hover:text-cyan-100">
              {t('buy.cta')} ↗
            </span>
          </a>
        ))}
      </div>
      <p className="mt-3 text-[10.5px] leading-relaxed text-slate-500">{t('buy.disclosure')}</p>
    </section>
  );
}
