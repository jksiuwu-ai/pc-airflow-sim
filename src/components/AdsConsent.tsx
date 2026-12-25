import type { JSX } from 'react';
import { translate } from '../i18n/translations';
import type { Locale } from '../types/hardware';

export interface AdsConsentProps {
  locale: Locale;
  onChoose: (choice: 'granted' | 'denied') => void;
  onOpenPrivacy: () => void;
}

/**
 * Advertising-cookie consent banner. Only shown when AdSense is configured in
 * src/config/monetization.ts and the visitor has not made a choice yet. Ads are never
 * requested before the visitor clicks "Allow ads".
 */
export default function AdsConsent({ locale, onChoose, onOpenPrivacy }: AdsConsentProps): JSX.Element {
  const t = (key: string): string => translate(locale, key);
  return (
    <div
      role="dialog"
      aria-live="polite"
      aria-label={t('consent.title')}
      data-ads-consent
      className="fixed inset-x-2 bottom-2 z-30 mx-auto max-w-3xl sm:inset-x-4 sm:bottom-4"
    >
      <div className="panel flex flex-col gap-3 border-amber-300/20 p-4 shadow-2xl shadow-black/70 sm:flex-row sm:items-center sm:justify-between sm:gap-5">
        <div className="min-w-0">
          <p className="text-[12.5px] font-bold text-slate-100">{t('consent.title')}</p>
          <p className="mt-1 text-[11.5px] leading-relaxed text-slate-400">
            {t('consent.body')}{' '}
            <button
              type="button"
              onClick={onOpenPrivacy}
              className="font-semibold text-cyan-300 underline underline-offset-2 hover:text-cyan-200"
            >
              {t('info.privacy')}
            </button>
          </p>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <button type="button" data-consent="denied" onClick={() => onChoose('denied')} className="btn-ghost justify-center">
            {t('consent.decline')}
          </button>
          <button type="button" data-consent="granted" onClick={() => onChoose('granted')} className="btn-primary justify-center">
            {t('consent.accept')}
          </button>
        </div>
      </div>
    </div>
  );
}
