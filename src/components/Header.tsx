import {Sheet,Icon,type Panel} from './Sheet';
import {optimizerLabels} from '../engine/optimizerLabels';
import { useEffect, useRef, useState } from 'react';
import type { JSX, KeyboardEvent as ReactKeyboardEvent } from 'react';
import type { Locale } from '../types/hardware';
import { translate } from '../i18n/translations';
import { LOCALES, LOCALE_HTML_LANG, LOCALE_LABEL } from '../i18n/locales';

export interface HeaderProps {
  panel:Panel;setPanel:(v:Panel)=>void;desktop:boolean;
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

function GlobeIcon(): JSX.Element {
  return (
    <svg viewBox="0 0 20 20" className="h-4 w-4 shrink-0" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <circle cx="10" cy="10" r="7.2" />
      <path d="M2.9 10h14.2" />
      <path d="M10 2.8c2.1 2 3.2 4.4 3.2 7.2s-1.1 5.2-3.2 7.2c-2.1-2-3.2-4.4-3.2-7.2S7.9 4.8 10 2.8Z" />
    </svg>
  );
}

function ChevronDownIcon(): JSX.Element {
  return (
    <svg viewBox="0 0 20 20" className="h-3 w-3 shrink-0 opacity-70" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="m5 7.5 5 5 5-5" />
    </svg>
  );
}

function CheckIcon(): JSX.Element {
  return (
    <svg viewBox="0 0 20 20" className="h-3.5 w-3.5 shrink-0" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="m4.5 10.5 3.8 3.5 7.2-8" />
    </svg>
  );
}

/** Top-right language dropdown: a single compact button that opens a 4-language menu. */
function LanguageMenu({
  locale,
  onLocaleChange,
  label,
}: {
  locale: Locale;
  onLocaleChange: (locale: Locale) => void;
  label: string;
}): JSX.Element {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const btnRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: PointerEvent): void => {
      if (!rootRef.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKeyDown = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') {
        e.preventDefault();
        setOpen(false);
        btnRef.current?.focus();
      }
    };
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    // Move focus to the currently selected language so keyboard users can arrow through options.
    const active = menuRef.current?.querySelector<HTMLButtonElement>('[aria-checked="true"]');
    active?.focus();
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  const onMenuKeyDown = (e: ReactKeyboardEvent<HTMLDivElement>): void => {
    const items = Array.from(menuRef.current?.querySelectorAll<HTMLButtonElement>('[role="menuitemradio"]') ?? []);
    if (items.length === 0) return;
    const idx = items.indexOf(document.activeElement as HTMLButtonElement);
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      items[(idx + 1) % items.length]?.focus();
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      items[(idx - 1 + items.length) % items.length]?.focus();
    } else if (e.key === 'Home') {
      e.preventDefault();
      items[0]?.focus();
    } else if (e.key === 'End') {
      e.preventDefault();
      items[items.length - 1]?.focus();
    } else if (e.key === 'Tab') {
      setOpen(false);
    }
  };

  const choose = (loc: Locale): void => {
    setOpen(false);
    if (loc !== locale) onLocaleChange(loc);
    btnRef.current?.focus();
  };

  return (
    <div className="relative" ref={rootRef}>
      <button
        ref={btnRef}
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={label}
        title={label}
        data-lang-toggle
        data-locale={locale}
        className={`inline-flex items-center gap-1.5 rounded-[10px] border px-2.5 py-2 text-xs font-semibold transition ${
          open
            ? 'border-cyan-300/50 bg-cyan-400/10 text-cyan-100'
            : 'border-white/10 bg-white/[0.03] text-slate-300 hover:border-cyan-300/45 hover:bg-cyan-400/10 hover:text-cyan-100'
        }`}
      >
        <GlobeIcon />
        <span>{LOCALE_LABEL[locale]}</span>
        <ChevronDownIcon />
      </button>
      {open && (
        <div
          ref={menuRef}
          role="menu"
          aria-label={label}
          data-lang-menu
          onKeyDown={onMenuKeyDown}
          className="absolute right-0 top-[calc(100%+8px)] z-50 min-w-[168px] overflow-hidden rounded-xl border border-cyan-300/25 bg-[#081120]/95 p-1.5 shadow-2xl shadow-black/60 backdrop-blur-xl"
        >
          {LOCALES.map((loc) => {
            const active = loc === locale;
            return (
              <button
                key={loc}
                type="button"
                role="menuitemradio"
                aria-checked={active}
                data-lang-option={loc}
                lang={LOCALE_HTML_LANG[loc]}
                onClick={() => choose(loc)}
                className={`flex w-full items-center justify-between gap-3 rounded-lg px-2.5 py-2 text-left text-xs font-semibold transition ${
                  active ? 'bg-cyan-400/15 text-cyan-100' : 'text-slate-300 hover:bg-white/[0.06] hover:text-slate-100'
                }`}
              >
                <span>{LOCALE_LABEL[loc]}</span>
                {active && <CheckIcon />}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

export default function Header({panel,setPanel,desktop, locale, onLocaleChange, onOpenIntro, onShare, onExport, exporting, paused, onTogglePause }: HeaderProps) {
  const t = (key: string): string => translate(locale, key);
  const {l}=optimizerLabels(locale);
  const menuLabel=l('Menu','選單','メニュー','메뉴');
  const extras=<>
          {/* Intro popup (about the simulator, hardware database, guides, FAQ) */}
          <button
            type="button"
            onClick={()=>{setPanel(null);onOpenIntro()}}
            className="btn-ghost"
            title={t('intro.openTitle')}
            aria-label={t('intro.openTitle')}
            data-intro-open
          >
            <InfoIcon />
            <span className="lg:hidden 2xl:inline">{t('intro.open')}</span>
          </button>

          {/* Language dropdown (English default + 繁體中文 / 日本語 / 한국어) */}
          <LanguageMenu locale={locale} onLocaleChange={onLocaleChange} label={t('lang.label')} />

          <button type="button" onClick={onExport} disabled={exporting} className="btn-primary" title={t('header.export')} aria-label={t('header.export')}>
            <DownloadIcon />
            <span className="lg:hidden 2xl:inline">{t('header.export')}</span>
            <span className="font-mono text-[10px] opacity-70 sm:ml-0.5">PNG</span>
          </button>
  </>;
  return (
    <header className="z-40 border-b border-white/[0.06] bg-[#050912]/85 backdrop-blur-xl lg:sticky lg:top-0">
      <div className="relative mx-auto flex max-w-[1600px] flex-wrap items-center gap-x-4 gap-y-2 px-3 py-2.5 sm:px-5 lg:h-16 lg:flex-nowrap lg:py-0">
        <div className="flex w-full min-w-0 items-center gap-3 lg:w-auto lg:flex-1">
          <LogoMark />
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <h1 className="truncate text-[15px] font-extrabold tracking-tight text-slate-50 sm:text-lg">
                {desktop?t('app.title'):'Airflow Sim'}
              </h1>
              <span className="hidden rounded-full border border-cyan-300/25 bg-cyan-400/10 px-2 py-0.5 font-mono text-[10px] font-semibold tracking-wide text-cyan-200 sm:inline">
                {t('app.version')}
              </span>
            </div>
            <p className="hidden truncate text-[11.5px] text-slate-400 sm:block">{t('app.subtitle')}</p>
          </div>
        </div>

        <div className="flex w-full justify-center lg:absolute lg:left-1/2 lg:top-1/2 lg:w-auto lg:-translate-x-1/2 lg:-translate-y-1/2">
          <button
            type="button"
            onClick={onTogglePause}
            className={`pause-btn ${paused ? 'pause-btn-active' : ''}`}
            title={paused ? t('pause.resumeTitle') : t('pause.pauseTitle')}
            aria-pressed={paused}
            aria-label={paused?t('pause.resume'):t('pause.pause')}
            data-pause-toggle
            data-paused={paused ? '1' : '0'}
          >
            {paused ? <PlayIcon /> : <PauseIcon />}
            <span>{paused ? t('pause.resume') : t('pause.pause')}</span>
          </button>
        </div>

        <div className="flex w-full flex-wrap items-center gap-2 lg:w-auto lg:flex-nowrap">
          <button type="button" onClick={onShare} className="btn-ghost" title={t('header.share')} aria-label={t('header.share')}>
            <LinkIcon />
            <span className="hidden 2xl:inline">{t('header.share')}</span>
          </button>
          {desktop?extras:<>
            <button className="menu-toggle" aria-label={menuLabel} onClick={()=>setPanel('more')}><Icon name="more"/></button>
            <Sheet open={panel==='more'} title={menuLabel} close={()=>setPanel(null)}>
              <div className="more-options">{extras}
                <button onClick={()=>setPanel('display')}><Icon name="display"/>{l('Display','顯示設定','表示設定','화면 설정')}</button>
              </div>
            </Sheet>
          </>}
        </div>
      </div>
    </header>
  );
}
