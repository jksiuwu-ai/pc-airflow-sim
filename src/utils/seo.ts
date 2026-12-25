import { OG_IMAGE_PATH, SITE_NAME_EN, SITE_NAME_JA, SITE_NAME_KO, SITE_NAME_ZH, SITE_URL } from '../config/site';
import { INFO_PAGES, type InfoPageId } from '../content/infoPages';
import { translate } from '../i18n/translations';
import {
  LOCALE_HOME,
  LOCALE_HTML_LANG,
  LOCALES,
  OG_LOCALE,
} from '../i18n/locales';
import type { Locale } from '../types/hardware';

/**
 * Keep document title / description / Open Graph / canonical tags in sync with the active locale
 * and the optional information page (`?page=...`). The static HTML in index.html / zh-HK/ / ja/ / ko/
 * already carries crawlable defaults; this only customises the document after hydration.
 */

function setHeadAttr(selector: string, attr: 'content' | 'href', value: string): void {
  const el = document.head.querySelector(selector);
  if (el) el.setAttribute(attr, value);
}

function canonicalFor(locale: Locale, page: InfoPageId | null): string {
  // Each language has its own simulator home URL: `/` (English, default), `/zh-HK/`, `/ja/`, `/ko/`.
  const base = `${SITE_URL}${LOCALE_HOME[locale]}`;
  return page ? `${base}?page=${page}` : base;
}

function siteNameFor(locale: Locale): string {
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

/** Replace the `og:locale:alternate` tags with the other three locales. */
function setOgAlternates(locale: Locale): void {
  if (!document.head) return;
  document.head.querySelectorAll('meta[property="og:locale:alternate"]').forEach((el) => el.remove());
  for (const other of LOCALES) {
    if (other === locale) continue;
    const meta = document.createElement('meta');
    meta.setAttribute('property', 'og:locale:alternate');
    meta.setAttribute('content', OG_LOCALE[other]);
    document.head.appendChild(meta);
  }
}

export function applyDocumentMeta(locale: Locale, page: InfoPageId | null = null): void {
  if (typeof document === 'undefined') return;
  const siteName = siteNameFor(locale);
  const baseTitle = translate(locale, 'meta.title');
  const description = translate(locale, 'meta.description');
  const title = page ? `${INFO_PAGES[page][locale].title} · ${siteName}` : baseTitle;
  const image = `${SITE_URL}${OG_IMAGE_PATH}`;
  const canonical = canonicalFor(locale, page);

  document.title = title;
  document.documentElement.lang = LOCALE_HTML_LANG[locale];
  setHeadAttr('meta[name="description"]', 'content', description);
  setHeadAttr('meta[property="og:site_name"]', 'content', siteName);
  setHeadAttr('meta[property="og:title"]', 'content', title);
  setHeadAttr('meta[property="og:description"]', 'content', description);
  setHeadAttr('meta[property="og:url"]', 'content', canonical);
  setHeadAttr('meta[property="og:image"]', 'content', image);
  setHeadAttr('meta[property="og:locale"]', 'content', OG_LOCALE[locale]);
  setOgAlternates(locale);
  setHeadAttr('meta[name="twitter:title"]', 'content', title);
  setHeadAttr('meta[name="twitter:description"]', 'content', description);
  setHeadAttr('meta[name="twitter:image"]', 'content', image);
  setHeadAttr('link[rel="canonical"]', 'href', canonical);
}
