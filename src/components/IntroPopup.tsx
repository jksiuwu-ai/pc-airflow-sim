import { useEffect, useRef } from 'react';
import type { JSX } from 'react';
import type { Locale } from '../types/hardware';
import { translate } from '../i18n/translations';
import { LOCALE_HOME } from '../i18n/locales';
import HomeExploreContent from './HomeExplore';

export interface IntroPopupProps {
  open: boolean;
  locale: Locale;
  onClose: () => void;
}

/**
 * Top-right "About / intro" popup. Wraps the bilingual intro content (stats, hardware database,
 * popular guides, FAQ) that used to sit below the simulator. The markup stays in the DOM while
 * closed (`display:none`) so crawlers can still read the text, while visitors only see it when
 * they click the header button. Esc / backdrop / close buttons dismiss it; body scroll is locked
 * and focus is trapped inside the dialog while open.
 */
export default function IntroPopup({ open, locale, onClose }: IntroPopupProps): JSX.Element {
  const t = (key: string, params?: Record<string, string | number>): string => translate(locale, key, params);
  const panelRef = useRef<HTMLElement | null>(null);
  const closeRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const previouslyFocused = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    closeRef.current?.focus();

    const onKeyDown = (ev: KeyboardEvent): void => {
      if (ev.key === 'Escape') {
        ev.preventDefault();
        onClose();
        return;
      }
      if (ev.key !== 'Tab') return;
      const root = panelRef.current;
      if (!root) return;
      const focusable = Array.from(root.querySelectorAll<HTMLElement>('button, a[href], summary')).filter(
        (el) => !el.hasAttribute('disabled'),
      );
      if (focusable.length === 0) return;
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      const active = document.activeElement;
      if (ev.shiftKey && (active === first || !root.contains(active))) {
        ev.preventDefault();
        last.focus();
      } else if (!ev.shiftKey && (active === last || !root.contains(active))) {
        ev.preventDefault();
        first.focus();
      }
    };

    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      document.body.style.overflow = prevOverflow;
      previouslyFocused?.focus?.();
    };
  }, [open, onClose]);

  return (
    <div
      className={
        open
          ? 'fixed inset-0 z-50 flex items-end justify-center bg-[#02060d]/75 p-0 backdrop-blur-sm sm:items-center sm:p-4'
          : 'hidden'
      }
      data-intro-backdrop
      aria-hidden={!open}
      onMouseDown={(ev) => {
        if (ev.target === ev.currentTarget) onClose();
      }}
    >
      <section
        ref={panelRef}
        role={open ? 'dialog' : undefined}
        aria-modal={open ? 'true' : undefined}
        aria-labelledby={open ? 'intro-page-title' : undefined}
        data-intro-popup
        data-intro-open-state={open ? '1' : '0'}
        className="panel flex max-h-[92vh] w-full max-w-5xl flex-col overflow-hidden rounded-t-2xl sm:max-h-[90vh] sm:rounded-2xl"
      >
        <header className="flex items-start justify-between gap-3 border-b border-white/[0.06] px-5 pb-4 pt-5 sm:px-7">
          <div className="min-w-0">
            <p className="font-mono text-[10px] font-semibold uppercase tracking-[0.18em] text-cyan-300/90">{t('intro.kicker')}</p>
            <h2 id="intro-page-title" className="mt-1 text-lg font-extrabold tracking-tight text-slate-50 sm:text-xl">
              {t('intro.title')}
            </h2>
          </div>
          <button
            ref={closeRef}
            type="button"
            onClick={onClose}
            data-intro-close
            aria-label={t('intro.close')}
            title={t('intro.close')}
            className="grid h-8 w-8 shrink-0 place-items-center rounded-lg border border-white/10 bg-white/[0.03] text-slate-400 transition hover:border-cyan-300/40 hover:text-cyan-100"
          >
            <svg viewBox="0 0 20 20" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true">
              <path d="m5.5 5.5 9 9m0-9-9 9" />
            </svg>
          </button>
        </header>

        <div className="nice-scroll flex-1 overflow-y-auto px-5 py-5 sm:px-7 sm:py-6">
          <a className="mb-4 inline-block text-sm font-semibold text-cyan-300 hover:underline" href={LOCALE_HOME[locale]+'lab/'}>
            {{en:'Airflow Lab', 'zh-HK':'風道實驗室', ja:'気流ラボ', ko:'기류 실험실'}[locale]} →
          </a>
          <HomeExploreContent locale={locale} />
        </div>

        <footer className="flex items-center justify-between gap-3 border-t border-white/[0.06] bg-white/[0.015] px-5 py-3 sm:px-7">
          <span className="hidden font-mono text-[10px] text-slate-600 sm:block">Esc</span>
          <button type="button" onClick={onClose} className="btn-primary" data-intro-close-bottom>
            {t('intro.close')}
          </button>
        </footer>
      </section>
    </div>
  );
}
