import type { JSX } from 'react';
import type { Cooler, Cpu, Gpu, Locale, PcCase } from '../types/hardware';
import { buildSelectedBuildOffers } from '../config/hardwareOffers';
import { track } from '../utils/analytics';
import { translate } from '../i18n/translations';

export interface SelectedPartsCardProps {
  pcCase: PcCase;
  cpu: Cpu;
  gpu: Gpu;
  cooler: Cooler;
  locale: Locale;
}

/**
 * Full-width "Shop the selected parts" section pinned to the very bottom of the simulator page
 * (above the footer), so the purchase links for the currently selected case / cooler / CPU / GPU
 * stay easy to find on both desktop and mobile. Amazon Associates links — see
 * src/config/hardwareOffers.ts; hidden entirely when no tracking ID is configured.
 */
export default function SelectedPartsCard({ pcCase, cpu, gpu, cooler, locale }: SelectedPartsCardProps): JSX.Element | null {
  const t = (key: string, params?: Record<string, string | number>): string => translate(locale, key, params);
  const selectedOffers = buildSelectedBuildOffers([
    { category: 'case', id: pcCase.id, name: pcCase.name },
    { category: 'cooler', id: cooler.id, name: cooler.name },
    { category: 'cpu', id: cpu.id, name: cpu.name },
    { category: 'gpu', id: gpu.id, name: gpu.name },
  ]);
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
      <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-4">
        {selectedOffers.map((offer) => (
          <a
            key={offer.category}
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
