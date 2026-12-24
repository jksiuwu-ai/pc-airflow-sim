import { useEffect, useRef } from 'react';
import type { JSX } from 'react';
import { CONTACT_EMAIL } from '../config/site';
import { INFO_PAGES, formatInfoDate, type InfoPageId } from '../content/infoPages';
import { translate } from '../i18n/translations';
import type { Locale } from '../types/hardware';

export interface InfoPageProps {
  page: InfoPageId;
  locale: Locale;
  /** Stable callback: closes the dialog and removes `?page=` from the URL. */
  onClose: () => void;
}

/**
 * In-app information dialog (About / Privacy / Disclaimer / Contact).
 * Deep-linkable via `?page=<id>` without touching the share hash, closable with Esc / backdrop / buttons.
 */
export default function InfoPage({ page, locale, onClose }: InfoPageProps): JSX.Element {
  const t = (key: string, params?: Record<string, string | number>): string => translate(locale, key, params);
  const content = INFO_PAGES[page][locale];
  const panelRef = useRef<HTMLElement | null>(null);
  const closeRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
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
      const focusable = Array.from(root.querySelectorAll<HTMLElement>('button, a[href]')).filter((el) => !el.hasAttribute('disabled'));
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
  }, [onClose]);

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-[#02060d]/75 p-0 backdrop-blur-sm sm:items-center sm:p-4"
      data-info-backdrop
      onMouseDown={(ev) => {
        if (ev.target === ev.currentTarget) onClose();
      }}
    >
      <section
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="info-page-title"
        data-info-page-panel={page}
        className="panel flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden rounded-t-2xl sm:max-h-[86vh] sm:rounded-2xl"
      >
        <header className="flex items-start justify-between gap-3 border-b border-white/[0.06] px-5 pb-4 pt-5 sm:px-7">
          <div className="min-w-0">
            <p className="font-mono text-[10px] font-semibold uppercase tracking-[0.18em] text-cyan-300/90">{content.kicker}</p>
            <h2 id="info-page-title" className="mt-1 text-lg font-extrabold tracking-tight text-slate-50 sm:text-xl">
              {content.title}
            </h2>
            <p className="mt-1 text-[10.5px] text-slate-500">{t('info.updated', { date: formatInfoDate(locale) })}</p>
          </div>
          <button
            ref={closeRef}
            type="button"
            onClick={onClose}
            data-info-close
            aria-label={t('info.close')}
            title={t('info.close')}
            className="grid h-8 w-8 shrink-0 place-items-center rounded-lg border border-white/10 bg-white/[0.03] text-slate-400 transition hover:border-cyan-300/40 hover:text-cyan-100"
          >
            <svg viewBox="0 0 20 20" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true">
              <path d="m5.5 5.5 9 9m0-9-9 9" />
            </svg>
          </button>
        </header>

        <div className="nice-scroll flex-1 space-y-5 overflow-y-auto px-5 py-5 text-[12.5px] leading-relaxed text-slate-300 sm:px-7 sm:text-[13px]">
          {content.blocks.map((block, bi) => (
            <section key={bi}>
              <h3 className="text-[12.5px] font-bold tracking-tight text-cyan-100">{block.heading}</h3>
              {block.paragraphs?.map((paragraph, pi) => (
                <p key={pi} className="mt-1.5 text-slate-300/90">
                  {paragraph}
                </p>
              ))}
              {block.bullets && (
                <ul className="mt-2 list-disc space-y-1.5 pl-5 marker:text-cyan-400/80">
                  {block.bullets.map((bullet, i) => (
                    <li key={i}>{bullet}</li>
                  ))}
                </ul>
              )}
            </section>
          ))}
          {page === 'contact' && (
            <a href={`mailto:${CONTACT_EMAIL}`} className="btn-primary" data-info-email>
              <svg viewBox="0 0 20 20" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <rect x="2.8" y="4.6" width="14.4" height="10.8" rx="2" />
                <path d="m3.4 6 6.6 4.8L16.6 6" />
              </svg>
              {t('info.contactCta', { email: CONTACT_EMAIL })}
            </a>
          )}
        </div>

        <footer className="flex items-center justify-between gap-3 border-t border-white/[0.06] bg-white/[0.015] px-5 py-3 sm:px-7">
          <span className="hidden font-mono text-[10px] text-slate-600 sm:block">Esc</span>
          <button type="button" onClick={onClose} className="btn-primary" data-info-back>
            {t('info.back')}
          </button>
        </footer>
      </section>
    </div>
  );
}
