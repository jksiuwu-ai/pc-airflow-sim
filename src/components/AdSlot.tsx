import { useEffect, useRef } from 'react';
import type { JSX } from 'react';
import {
  ADSENSE_CLIENT,
  ADSENSE_SLOTS,
  resolveAdPlacement,
  sponsorshipMailto,
  type AdSlotId,
} from '../config/monetization';
import { translate } from '../i18n/translations';
import type { Locale } from '../types/hardware';
import { loadAdsenseScript, requestAdsenseFill } from '../utils/ads';
import { track } from '../utils/analytics';

export interface AdSlotProps {
  slot: AdSlotId;
  locale: Locale;
  /** True only after the visitor explicitly accepted advertising cookies. */
  adsGranted: boolean;
}

/**
 * One commercial placement. Renders:
 *   - a real AdSense unit (only when configured in src/config/monetization.ts AND consent granted),
 *   - otherwise, in the footer, a labelled house "sponsor this slot" banner (mailto enquiry),
 *   - otherwise nothing.
 * With the default config no third-party ad script is ever requested.
 */
export default function AdSlot({ slot, locale, adsGranted }: AdSlotProps): JSX.Element | null {
  const t = (key: string): string => translate(locale, key);
  const placement = resolveAdPlacement(slot, adsGranted);
  const pushedRef = useRef(false);

  useEffect(() => {
    if (placement !== 'adsense') {
      pushedRef.current = false;
      return;
    }
    if (pushedRef.current) return;
    pushedRef.current = true;
    loadAdsenseScript(ADSENSE_CLIENT);
    requestAdsenseFill();
  }, [placement]);

  if (placement === 'adsense') {
    return (
      <div
        data-ad-slot={slot}
        className={
          slot === 'footer'
            ? 'min-h-[96px] overflow-hidden rounded-xl border border-white/[0.06] bg-white/[0.015] px-2 pb-1 pt-1.5'
            : 'rounded-2xl border border-white/10 bg-white/[0.02] p-2'
        }
      >
        <span className="block px-1 font-mono text-[9px] uppercase tracking-[0.16em] text-slate-600">{t('ad.label')}</span>
        <ins
          className="adsbygoogle block"
          style={{ display: 'block', minHeight: slot === 'footer' ? 72 : 160 }}
          data-ad-client={ADSENSE_CLIENT}
          data-ad-slot={ADSENSE_SLOTS[slot]}
          data-ad-format="auto"
          data-full-width-responsive="true"
        />
      </div>
    );
  }

  if (placement === 'house') {
    return (
      <a
        href={sponsorshipMailto()}
        data-house-ad
        onClick={() => track('ad_inquiry_click', { locale })}
        className="group flex min-h-[60px] flex-wrap items-center justify-center gap-x-2 gap-y-1 rounded-xl border border-dashed border-cyan-300/20 bg-cyan-400/[0.03] px-4 py-2.5 text-center text-[11px] tracking-wide text-slate-400 transition hover:border-cyan-300/45 hover:bg-cyan-400/[0.07] hover:text-cyan-100"
      >
        <span className="rounded border border-cyan-300/25 bg-cyan-400/10 px-1.5 py-0.5 font-mono text-[9px] font-semibold uppercase tracking-[0.16em] text-cyan-200/90">
          {t('ad.label')}
        </span>
        <span className="font-semibold text-slate-300 group-hover:text-cyan-50">{t('ad.house.title')}</span>
        <span className="text-slate-500 group-hover:text-slate-400">{t('ad.house.body')}</span>
        <span className="font-semibold text-cyan-200 underline-offset-4 group-hover:underline">{t('ad.house.cta')} →</span>
      </a>
    );
  }

  return null;
}
