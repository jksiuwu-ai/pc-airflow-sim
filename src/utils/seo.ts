import { OG_IMAGE_PATH, SITE_NAME_EN, SITE_NAME_ZH, SITE_URL } from '../config/site';
import { INFO_PAGES, type InfoPageId } from '../content/infoPages';
import { translate } from '../i18n/translations';
import type { Locale } from '../types/hardware';

/**
 * Keep document title / description / Open Graph / canonical tags in sync with the active locale
 * and the optional information page (`?page=...`). The static HTML in index.html already carries
 * crawlable defaults; this only customises the document after hydration.
 */

function setHeadAttr(selector: string, attr: 'content' | 'href', value: string): void {
  const el = document.head.querySelector(selector);
  if (el) el.setAttribute(attr, value);
}

function canonicalFor(locale: Locale, page: InfoPageId | null): string {
  // Each language has its own simulator home URL: `/` (zh-HK) and `/en/` (English).
  const base = `${SITE_URL}${locale === 'en' ? '/en/' : '/'}`;
  return page ? `${base}?page=${page}` : base;
}

export function applyDocumentMeta(locale: Locale, page: InfoPageId | null = null): void {
  if (typeof document === 'undefined') return;
  const siteName = locale === 'zh-HK' ? SITE_NAME_ZH : SITE_NAME_EN;
  const baseTitle = translate(locale, 'meta.title');
  const description = translate(locale, 'meta.description');
  const title = page ? `${INFO_PAGES[page][locale].title} · ${siteName}` : baseTitle;
  const image = `${SITE_URL}${OG_IMAGE_PATH}`;
  const canonical = canonicalFor(locale, page);

  document.title = title;
  document.documentElement.lang = locale === 'zh-HK' ? 'zh-HK' : 'en';
  setHeadAttr('meta[name="description"]', 'content', description);
  setHeadAttr('meta[property="og:title"]', 'content', title);
  setHeadAttr('meta[property="og:description"]', 'content', description);
  setHeadAttr('meta[property="og:url"]', 'content', canonical);
  setHeadAttr('meta[property="og:image"]', 'content', image);
  setHeadAttr('meta[property="og:locale"]', 'content', locale === 'zh-HK' ? 'zh_HK' : 'en_US');
  setHeadAttr('meta[property="og:locale:alternate"]', 'content', locale === 'zh-HK' ? 'en_US' : 'zh_HK');
  setHeadAttr('meta[name="twitter:title"]', 'content', title);
  setHeadAttr('meta[name="twitter:description"]', 'content', description);
  setHeadAttr('meta[name="twitter:image"]', 'content', image);
  setHeadAttr('link[rel="canonical"]', 'href', canonical);
}
