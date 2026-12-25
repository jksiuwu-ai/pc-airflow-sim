import type { Locale } from '../types/hardware';

/**
 * Locale registry shared by the simulator bundle, the static content generator, verify scripts and
 * the Node-side tests. English is the default locale and lives at the site root (`/`);
 * Traditional Chinese, Japanese and Korean live under their own path prefixes.
 */

/** Display order used by the language menu and sitemap alternates. English is first (default). */
export const LOCALES: readonly Locale[] = ['en', 'zh-HK', 'ja', 'ko'];
export const DEFAULT_LOCALE: Locale = 'en';

/** URL path prefix for each locale (English is the root, no prefix). */
export const LOCALE_PREFIX: Record<Locale, string> = {
  en: '',
  'zh-HK': '/zh-HK',
  ja: '/ja',
  ko: '/ko',
};

/** Canonical simulator home path for each locale (trailing slash). */
export const LOCALE_HOME: Record<Locale, string> = {
  en: '/',
  'zh-HK': '/zh-HK/',
  ja: '/ja/',
  ko: '/ko/',
};

/** BCP-47 tag used for `<html lang>` and hreflang. */
export const LOCALE_HTML_LANG: Record<Locale, string> = {
  en: 'en',
  'zh-HK': 'zh-HK',
  ja: 'ja',
  ko: 'ko',
};

/** Open Graph locale codes. */
export const OG_LOCALE: Record<Locale, string> = {
  en: 'en_US',
  'zh-HK': 'zh_HK',
  ja: 'ja_JP',
  ko: 'ko_KR',
};

/** Native language names shown in the language menu. */
export const LOCALE_LABEL: Record<Locale, string> = {
  en: 'English',
  'zh-HK': '繁體中文',
  ja: '日本語',
  ko: '한국어',
};

/** Intl locale used for dates. */
export const INTL_LOCALE: Record<Locale, string> = {
  en: 'en-GB',
  'zh-HK': 'zh-HK',
  ja: 'ja-JP',
  ko: 'ko-KR',
};

export function isLocale(value: unknown): value is Locale {
  return value === 'en' || value === 'zh-HK' || value === 'ja' || value === 'ko';
}

/** Parse a legacy `?lang=` value (e.g. en, zh, zh-TW, zh-HK, ja, ko). Returns null for unknown values. */
export function parseLocaleParam(raw: string | null | undefined): Locale | null {
  if (!raw) return null;
  const v = raw.trim();
  if (v === 'en' || v === 'en-US' || v === 'en-GB') return 'en';
  if (v === 'zh-HK' || v === 'zh' || v === 'zh-TW' || v === 'zh-Hant' || v === 'zh-Hant-HK') return 'zh-HK';
  if (v === 'ja' || v === 'ja-JP' || v === 'jp') return 'ja';
  if (v === 'ko' || v === 'ko-KR' || v === 'kr') return 'ko';
  return null;
}

/** Locale implied by the URL pathname (prefixed locales + legacy `/en/`). Root `/` returns null. */
export function localeFromPathname(pathname: string): Locale | null {
  const p = pathname.toLowerCase();
  if (p === '/zh-hk' || p.startsWith('/zh-hk/')) return 'zh-HK';
  if (p === '/ja' || p.startsWith('/ja/')) return 'ja';
  if (p === '/ko' || p.startsWith('/ko/')) return 'ko';
  if (p === '/en' || p.startsWith('/en/')) return 'en';
  return null;
}

/** True for every simulator home path: canonical homes (`/`, `/zh-HK/`, `/ja/`, `/ko/`) plus legacy `/en/`. */
export function isSimulatorHomePath(pathname: string): boolean {
  return (
    pathname === '/' ||
    pathname === '/en' ||
    pathname === '/en/' ||
    pathname === '/zh-HK' ||
    pathname === '/zh-HK/' ||
    pathname === '/ja' ||
    pathname === '/ja/' ||
    pathname === '/ko' ||
    pathname === '/ko/'
  );
}

/** Simulator home path for a locale (with trailing slash). */
export function localeHome(locale: Locale): string {
  return LOCALE_HOME[locale];
}

/**
 * Convert a content path from one locale's URL space to another's.
 * Paths are always leading+trailing slash strings, e.g. `/cases/foo/` ↔ `/zh-HK/cases/foo/` ↔ `/ja/cases/foo/`.
 */
export function localizeContentPath(path: string, from: Locale, to: Locale): string {
  const fromPrefix = LOCALE_PREFIX[from];
  const toPrefix = LOCALE_PREFIX[to];
  let rest = path;
  if (fromPrefix) {
    if (rest === `${fromPrefix}/` || rest === fromPrefix) rest = '/';
    else if (rest.startsWith(`${fromPrefix}/`)) rest = rest.slice(fromPrefix.length);
  }
  if (rest === '/') return `${toPrefix}/`;
  return `${toPrefix}${rest}`;
}
