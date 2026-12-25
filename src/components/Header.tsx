import type { JSX } from 'react';
import type { Locale } from '../types/hardware';
import { translate } from '../i18n/translations';

export interface HeaderProps {
  locale: Locale;
  onLocaleChange: (locale: Locale) => void;
  onOpenIntro: () => void;
  onShare: () => void;
  onExport: () => void;
  exporting: boolean;
  /** True while the CFD / particle simulation is paused to save CPU & GPU. */
  paused: boolean;
  onTogglePause: () => void;
}

function PauseIcon(): JSX.Element {
  return (
    <svg viewBox="0 0 20 20" className="h-4 w-4" fill="currentColor" aria-hidden="true">
      <rect x="5" y="4" width="3.6" height="12" rx="1.1" />
      <rect x="11.4" y="4" width="3.6" height="12" rx="1.1" />
    </svg>
  );
}

function PlayIcon(): JSX.Element {
  return (
    <svg viewBox="0 0 20 20" className="h-4 w-4" fill="currentColor" aria-hidden="true">
      <path d="M6.6 4.1v11.8a.6.6 0 0 0 .92.5l8.7-5.9a.6.6 0 0 0 0-1L7.52 3.6a.6.6 0 0 0-.92.5Z" />
    </svg>
  );
}

function LogoMark(): JSX.Element {
  return (
    <div className="relative grid h-10 w-10 shrink-0 place-items-center rounded-xl border border-cyan-300/30 bg-[#081120] shadow-[0_0_24px_-4px_rgba(34,211,238,0.45)]">
      <svg viewBox="0 0 40 40" className="h-8 w-8" aria-hidden="true">
        <defs>
          <linearGradient id="logo-grad" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#22d3ee" />
            <stop offset="0.55" stopColor="#38bdf8" />
            <stop offset="1" stopColor="#fb923c" />
          </linearGradient>
        </defs>
        <g fill="none" stroke="url(#logo-grad)" strokeWidth="2.6" strokeLinecap="round">
          <path d="M20 6c5.5 2 7.4 6.8 5.6 11.2" />
          <path d="M34 20c-2 5.5-6.8 7.4-11.2 5.6" />
          <path d="M20 34c-5.5-2-7.4-6.8-5.6-11.2" />
          <path d="M6 20c2-5.5 6.8-7.4 11.2-5.6" />
        </g>
        <circle cx="20" cy="20" r="3.2" fill="url(#logo-grad)" />
      </svg>
    </div>
  );
}

function LinkIcon(): JSX.Element {
  return (
    <svg viewBox="0 0 20 20" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M8.2 11.8a3.4 3.4 0 0 0 4.8 0l2.6-2.6a3.4 3.4 0 0 0-4.8-4.8l-1.1 1.1" />
      <path d="M11.8 8.2a3.4 3.4 0 0 0-4.8 0L4.4 10.8a3.4 3.4 0 0 0 4.8 4.8l1.1-1.1" />
    </svg>
  );
}

function DownloadIcon(): JSX.Element {
  return (
    <svg viewBox="0 0 20 20" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M10 3.5v8.2" />
      <path d="M6.6 8.7 10 12.1l3.4-3.4" />
      <path d="M4 15.8h12" />
    </svg>
  );
}

function InfoIcon(): JSX.Element {
  return (
    <svg viewBox="0 0 20 20" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <circle cx="10" cy="10" r="7.2" />
      <path d="M10 9v4.4" />
      <path d="M10 6.3v.2" />
    </svg>
  );
}

export default function Header({ locale, onLocaleChange, onOpenIntro, onShare, onExport, exporting, paused, onTogglePause }: HeaderProps) {
  const t = (key: string): string => translate(locale, key);
  return (
    <header className="z-40 border-b border-white/[0.06] bg-[#050912]/85 backdrop-blur-xl lg:sticky lg:top-0">
      <div className="relative mx-auto flex max-w-[1600px] flex-wrap items-center gap-x-4 gap-y-2 px-3 py-2.5 sm:px-5 lg:h-16 lg:flex-nowrap lg:py-0">
        <div className="flex w-full min-w-0 items-center gap-3 lg:w-auto lg:flex-1">
          <LogoMark />
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <h1 className="truncate text-[15px] font-extrabold tracking-tight text-slate-50 sm:text-lg">
                {t('app.title')}
              </h1>
              <span className="hidden rounded-full border border-cyan-300/25 bg-cyan-400/10 px-2 py-0.5 font-mono text-[10px] font-semibold tracking-wide text-cyan-200 sm:inline">
                {t('app.version')}
              </span>
            </div>
            <p className="hidden truncate text-[11.5px] text-slate-400 sm:block">{t('app.subtitle')}</p>
          </div>
        </div>

        {/* Pause / resume simulation: centered in the top bar on desktop, its own centered row on mobile.
            Pauses the CFD solver, particles and canvas loop to save CPU / GPU. */}
        <div className="flex w-full justify-center lg:absolute lg:left-1/2 lg:top-1/2 lg:w-auto lg:-translate-x-1/2 lg:-translate-y-1/2">
          <button
            type="button"
            onClick={onTogglePause}
            className={`pause-btn ${paused ? 'pause-btn-active' : ''}`}
            title={paused ? t('pause.resumeTitle') : t('pause.pauseTitle')}
            aria-pressed={paused}
            data-pause-toggle
            data-paused={paused ? '1' : '0'}
          >
            {paused ? <PlayIcon /> : <PauseIcon />}
            <span>{paused ? t('pause.resume') : t('pause.pause')}</span>
          </button>
        </div>

        <div className="flex w-full flex-wrap items-center gap-2 lg:w-auto lg:flex-nowrap">
          {/* Intro popup (about the simulator, hardware database, guides, FAQ) */}
          <button
            type="button"
            onClick={onOpenIntro}
            className="btn-ghost"
            title={t('intro.openTitle')}
            aria-label={t('intro.openTitle')}
            data-intro-open
          >
            <InfoIcon />
            <span className="hidden 2xl:inline">{t('intro.open')}</span>
          </button>

          {/* Language switch */}
          <div
            className="flex items-center rounded-lg border border-white/10 bg-white/[0.03] p-0.5"
            role="group"
            aria-label={t('lang.label')}
          >
            <button
              type="button"
              onClick={() => onLocaleChange('en')}
              className={`rounded-md px-2.5 py-1.5 text-xs font-semibold transition ${
                locale === 'en' ? 'bg-cyan-400/15 text-cyan-100 shadow-[inset_0_0_0_1px_rgba(34,211,238,0.35)]' : 'text-slate-400 hover:text-slate-200'
              }`}
              aria-pressed={locale === 'en'}
            >
              English
            </button>
            <button
              type="button"
              onClick={() => onLocaleChange('zh-HK')}
              className={`rounded-md px-2.5 py-1.5 text-xs font-semibold transition ${
                locale === 'zh-HK' ? 'bg-cyan-400/15 text-cyan-100 shadow-[inset_0_0_0_1px_rgba(34,211,238,0.35)]' : 'text-slate-400 hover:text-slate-200'
              }`}
              aria-pressed={locale === 'zh-HK'}
            >
              繁體中文
            </button>
          </div>

          <button type="button" onClick={onShare} className="btn-ghost" title={t('header.share')} aria-label={t('header.share')}>
            <LinkIcon />
            <span className="hidden 2xl:inline">{t('header.share')}</span>
          </button>
          <button type="button" onClick={onExport} disabled={exporting} className="btn-primary" title={t('header.export')} aria-label={t('header.export')}>
            <DownloadIcon />
            <span className="hidden 2xl:inline">{t('header.export')}</span>
            <span className="font-mono text-[10px] opacity-70 sm:ml-0.5">PNG</span>
          </button>
        </div>
      </div>
    </header>
  );
}
