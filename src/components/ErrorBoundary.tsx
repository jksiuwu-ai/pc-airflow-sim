import { Component } from 'react';
import type { ErrorInfo, ReactNode } from 'react';
import { SITE_NAME_EN, SITE_NAME_JA, SITE_NAME_KO, SITE_NAME_ZH } from '../config/site';
import { translate } from '../i18n/translations';
import { isLocale, localeFromPathname, parseLocaleParam } from '../i18n/locales';
import type { Locale } from '../types/hardware';
import { track } from '../utils/analytics';

interface Props {
  children: ReactNode;
}

interface State {
  error: Error | null;
}

function readLocale(): Locale {
  try {
    const param = parseLocaleParam(new URLSearchParams(window.location.search).get('lang'));
    if (param) return param;
    const fromPath = localeFromPathname(window.location.pathname);
    if (fromPath) return fromPath;
  } catch {
    /* ignore */
  }
  try {
    const saved = window.localStorage.getItem('pc-airflow-locale');
    if (isLocale(saved)) return saved;
  } catch {
    /* storage may be unavailable */
  }
  return 'en';
}

function siteName(locale: Locale): string {
  switch (locale) {
    case 'zh-HK':
      return SITE_NAME_ZH;
    case 'ja':
      return SITE_NAME_JA;
    case 'ko':
      return SITE_NAME_KO;
    default:
      return SITE_NAME_EN;
  }
}

/**
 * Last line of defence: a render crash shows a bilingual recovery card instead of a blank page.
 * "Reload" retries the current URL; "Reset" drops the share hash and opens the default build.
 */
export default class ErrorBoundary extends Component<Props, State> {
  state: State = { error: null };

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error('App crashed:', error, info.componentStack);
    try {
      track('app_error', { message: String(error.message || 'unknown').slice(0, 120) });
    } catch {
      /* ignore */
    }
  }

  render(): ReactNode {
    const { error } = this.state;
    if (!error) return this.props.children;
    const locale = readLocale();
    const t = (key: string): string => translate(locale, key);
    return (
      <div className="grid min-h-screen place-items-center px-4 py-10" role="alert" data-error-boundary>
        <div className="panel w-full max-w-lg p-6 text-center sm:p-8">
          <div className="mx-auto mb-4 grid h-12 w-12 place-items-center rounded-2xl border border-rose-300/25 bg-rose-500/10 text-rose-200">
            <svg viewBox="0 0 24 24" className="h-6 w-6" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M10.3 3.9 2.6 17.2A2 2 0 0 0 4.3 20h15.4a2 2 0 0 0 1.7-2.8L13.7 3.9a2 2 0 0 0-3.4 0Z" />
              <path d="M12 9v4.5" />
              <circle cx="12" cy="16.6" r="0.7" fill="currentColor" stroke="none" />
            </svg>
          </div>
          <p className="font-mono text-[10px] font-semibold uppercase tracking-[0.18em] text-slate-500">
            {siteName(locale)}
          </p>
          <h1 className="mt-1.5 text-lg font-extrabold tracking-tight text-slate-50">{t('error.title')}</h1>
          <p className="mt-2 text-[13px] leading-relaxed text-slate-400">{t('error.body')}</p>
          <div className="mt-5 flex flex-wrap items-center justify-center gap-2">
            <button type="button" className="btn-primary" onClick={() => window.location.reload()}>
              {t('error.reload')}
            </button>
            <button
              type="button"
              className="btn-ghost"
              onClick={() => {
                window.location.href = window.location.pathname;
              }}
            >
              {t('error.reset')}
            </button>
          </div>
          <p className="mt-4 break-words font-mono text-[10.5px] text-slate-600">{error.message}</p>
        </div>
      </div>
    );
  }
}
