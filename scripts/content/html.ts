import type { Locale } from '../../src/types/hardware.ts';
import { GUIDES } from './guides.ts';

/** Shared HTML chrome for the statically generated content pages. */

export type HubKind = 'cases' | 'coolers' | 'cpus' | 'gpus';
export type InfoSlug = 'about' | 'privacy' | 'terms' | 'contact';

export const tr = (locale: Locale, en: string, zh: string): string => (locale === 'en' ? en : zh);

export const esc = (value: string): string =>
  String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

export const otherLocale = (locale: Locale): Locale => (locale === 'en' ? 'zh-HK' : 'en');

export const homePath = (locale: Locale): string => (locale === 'en' ? '/en/' : '/');
/** Simulator home for the locale: `/` is the zh-HK simulator, `/en/` the English one. */
export const simPath = (locale: Locale): string => (locale === 'en' ? '/en/' : '/');
export const guidesHubPath = (locale: Locale): string => (locale === 'en' ? '/en/guides/' : '/guides/');
export const hubPath = (locale: Locale, kind: HubKind): string => `${locale === 'en' ? '/en' : ''}/${kind}/`;
export const itemPath = (locale: Locale, kind: HubKind, id: string): string => `${hubPath(locale, kind)}${id}/`;
export const guidePath = (locale: Locale, slug: string): string => `${guidesHubPath(locale)}${slug}/`;
export const infoPath = (locale: Locale, page: InfoSlug): string =>
  locale === 'en' ? `/en/?page=${page}` : `/?page=${page}`;
export const simLink = (locale: Locale, hash: string): string => `${simPath(locale)}#${hash}`;

export function alternatePath(locale: Locale, path: string): string {
  if (locale === 'en') {
    const stripped = path.replace(/^\/en(?=\/|$)/, '');
    return stripped === '' ? '/' : stripped;
  }
  return path === '/' ? '/en/' : `/en${path}`;
}

export function logoSvg(suffix = 'h'): string {
  const id = `cg${suffix}`;
  return `<svg viewBox="0 0 64 64" aria-hidden="true"><defs><linearGradient id="${id}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#22d3ee"/><stop offset="0.55" stop-color="#38bdf8"/><stop offset="1" stop-color="#fb923c"/></linearGradient></defs><rect width="64" height="64" rx="14" fill="#081120"/><rect x="2" y="2" width="60" height="60" rx="13" fill="none" stroke="url(#${id})" stroke-width="2" opacity="0.7"/><g fill="none" stroke="url(#${id})" stroke-width="4.5" stroke-linecap="round"><path d="M32 10c9 3 12 11 9 18"/><path d="M54 32c-3 9-11 12-18 9"/><path d="M32 54c-9-3-12-11-9-18"/><path d="M10 32c3-9 11-12 18-9"/></g><circle cx="32" cy="32" r="5" fill="url(#${id})"/></svg>`;
}

const BRAND_EN = 'PC Airflow & Thermal Simulator';
const BRAND_ZH = 'PC 機箱風道與溫度模擬器';

export const brandName = (locale: Locale): string => (locale === 'en' ? BRAND_EN : BRAND_ZH);

export const KIND_LABEL: Record<HubKind, Record<Locale, string>> = {
  cases: { en: 'Cases', 'zh-HK': '機箱' },
  coolers: { en: 'CPU coolers', 'zh-HK': 'CPU 散熱器' },
  cpus: { en: 'CPUs', 'zh-HK': '處理器' },
  gpus: { en: 'Graphics cards', 'zh-HK': '顯示卡' },
};

export const KIND_LABEL_SHORT: Record<HubKind, Record<Locale, string>> = {
  cases: { en: 'Cases', 'zh-HK': '機箱' },
  coolers: { en: 'Coolers', 'zh-HK': '散熱器' },
  cpus: { en: 'CPUs', 'zh-HK': 'CPU' },
  gpus: { en: 'GPUs', 'zh-HK': 'GPU' },
};

export const KIND_KICKER: Record<HubKind, Record<Locale, string>> = {
  cases: { en: 'Case profile', 'zh-HK': '機箱檔案' },
  coolers: { en: 'Cooler profile', 'zh-HK': '散熱器檔案' },
  cpus: { en: 'CPU profile', 'zh-HK': '處理器檔案' },
  gpus: { en: 'GPU profile', 'zh-HK': '顯示卡檔案' },
};

export function jsonLdScript(data: unknown): string {
  return `<script type="application/ld+json">${JSON.stringify(data).replace(/</g, '\\u003c')}</script>`;
}

function headHtml(opts: PageOpts): string {
  const { locale, path, altPath, siteUrl } = opts;
  const zhUrl = `${siteUrl}${locale === 'en' ? altPath : path}`;
  const enUrl = `${siteUrl}${locale === 'en' ? path : altPath}`;
  const canonical = `${siteUrl}${path}`;
  const image = `${siteUrl}/og-image.png`;
  const ld = (opts.jsonLd ?? []).map(jsonLdScript).join('\n    ');
  return `<meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <meta name="color-scheme" content="dark" />
    <meta name="theme-color" content="#050912" />
    <title>${esc(opts.title)}</title>
    <meta name="description" content="${esc(opts.description)}" />
    <meta name="robots" content="index,follow" />
    <link rel="canonical" href="${esc(canonical)}" />
    <link rel="alternate" hreflang="zh-HK" href="${esc(zhUrl)}" />
    <link rel="alternate" hreflang="en" href="${esc(enUrl)}" />
    <link rel="alternate" hreflang="x-default" href="${esc(zhUrl)}" />
    <link rel="icon" type="image/svg+xml" href="/favicon.svg" />
    <link rel="icon" type="image/png" sizes="192x192" href="/icons/icon-192.png" />
    <link rel="manifest" href="/manifest.webmanifest" />
    <link rel="stylesheet" href="/content.css" />
    <meta property="og:type" content="${opts.ogType ?? 'article'}" />
    <meta property="og:site_name" content="${BRAND_EN}" />
    <meta property="og:title" content="${esc(opts.title)}" />
    <meta property="og:description" content="${esc(opts.description)}" />
    <meta property="og:url" content="${esc(canonical)}" />
    <meta property="og:image" content="${esc(image)}" />
    <meta property="og:image:width" content="1200" />
    <meta property="og:image:height" content="630" />
    <meta property="og:locale" content="${locale === 'en' ? 'en_US' : 'zh_HK'}" />
    <meta property="og:locale:alternate" content="${locale === 'en' ? 'zh_HK' : 'en_US'}" />
    <meta name="twitter:card" content="summary_large_image" />
    <meta name="twitter:title" content="${esc(opts.title)}" />
    <meta name="twitter:description" content="${esc(opts.description)}" />
    <meta name="twitter:image" content="${esc(image)}" />
    ${ld}`;
}

function headerHtml(locale: Locale, altPath: string): string {
  const nav: Array<[string, string]> = [
    [guidesHubPath(locale), tr(locale, 'Guides', '指南')],
    [hubPath(locale, 'cases'), tr(locale, 'Cases', '機箱')],
    [hubPath(locale, 'coolers'), tr(locale, 'Coolers', '散熱器')],
    [hubPath(locale, 'cpus'), tr(locale, 'CPUs', 'CPU')],
    [hubPath(locale, 'gpus'), tr(locale, 'GPUs', 'GPU')],
  ];
  const navHtml = nav.map(([href, label]) => `<a href="${href}">${esc(label)}</a>`).join('');
  return `<header class="site-head">
  <div class="wrap head-in">
    <a class="brand" href="${homePath(locale)}">${logoSvg('h')}<span><strong>${esc(brandName(locale))}</strong><em>${esc(tr(locale, '2D CFD airflow · thermals · clearance', '2D CFD 風道 · 散熱 · 相容性檢查'))}</em></span></a>
    <nav class="head-nav" aria-label="${esc(tr(locale, 'Primary', '主選單'))}">${navHtml}</nav>
    <div class="head-actions">
      <a class="lang-switch" href="${altPath}" hreflang="${otherLocale(locale) === 'en' ? 'en' : 'zh-HK'}" lang="${otherLocale(locale) === 'en' ? 'en' : 'zh-HK'}">${locale === 'en' ? '繁體中文' : 'English'}</a>
      <a class="btn btn-primary btn-sm" href="${simPath(locale)}">${esc(tr(locale, 'Open simulator', '開啟模擬器'))}</a>
    </div>
  </div>
</header>`;
}

function footerHtml(locale: Locale, altPath: string): string {
  const topGuides = GUIDES.slice(0, 4);
  const guideLinks = topGuides
    .map((g) => `<li><a href="${guidePath(locale, g.slug)}">${esc(g[locale].title)}</a></li>`)
    .join('');
  return `<footer class="site-foot">
  <div class="wrap">
    <div class="foot-grid">
      <div>
        <div class="foot-brand">${logoSvg('f')}<span>${esc(brandName(locale))}</span></div>
        <p class="foot-note">${esc(
          tr(
            locale,
            'A free browser tool that compares PC airflow, cooling and hardware clearance with a real-time 2D CFD slice and a zoned thermal model. No sign-up, no backend.',
            '免費瀏覽器工具：用即時 2D CFD 切片同分區熱模型，比較 PC 風道、散熱同硬件相容性。免登記、無後端。',
          ),
        )}</p>
      </div>
      <div>
        <h2>${esc(tr(locale, 'Explore', '探索'))}</h2>
        <ul>
          <li><a href="${simPath(locale)}">${esc(tr(locale, 'Airflow simulator', '風道模擬器'))}</a></li>
          <li><a href="${guidesHubPath(locale)}">${esc(tr(locale, 'All guides', '所有指南'))}</a></li>
          <li><a href="${hubPath(locale, 'cases')}">${esc(tr(locale, 'Cases (20)', '機箱（20）'))}</a></li>
          <li><a href="${hubPath(locale, 'coolers')}">${esc(tr(locale, 'CPU coolers (20)', 'CPU 散熱器（20）'))}</a></li>
          <li><a href="${hubPath(locale, 'cpus')}">${esc(tr(locale, 'CPUs (20)', '處理器（20）'))}</a></li>
          <li><a href="${hubPath(locale, 'gpus')}">${esc(tr(locale, 'Graphics cards (20)', '顯示卡（20）'))}</a></li>
        </ul>
      </div>
      <div>
        <h2>${esc(tr(locale, 'Popular guides', '熱門指南'))}</h2>
        <ul>${guideLinks}</ul>
      </div>
      <div>
        <h2>${esc(tr(locale, 'Site', '網站'))}</h2>
        <ul>
          <li><a href="${infoPath(locale, 'about')}">${esc(tr(locale, 'About', '關於'))}</a></li>
          <li><a href="${infoPath(locale, 'privacy')}">${esc(tr(locale, 'Privacy policy', '私隱政策'))}</a></li>
          <li><a href="${infoPath(locale, 'terms')}">${esc(tr(locale, 'Disclaimer & terms', '免責聲明與條款'))}</a></li>
          <li><a href="${infoPath(locale, 'contact')}">${esc(tr(locale, 'Contact', '聯絡'))}</a></li>
          <li><a href="${altPath}" hreflang="${otherLocale(locale) === 'en' ? 'en' : 'zh-HK'}">${locale === 'en' ? '繁體中文版' : 'English version'}</a></li>
        </ul>
      </div>
    </div>
    <div class="foot-bottom">
      <span>© ${new Date().getFullYear()} ${esc(BRAND_EN)} · ${esc(tr(locale, 'Independent project, not affiliated with hardware manufacturers.', '獨立項目，與硬件製造商無隸屬關係。'))}</span>
      <span>${esc(tr(locale, 'Model estimates for comparison only — not lab measurements.', '數值為模型估算，僅供比較參考，並非實驗室測量結果。'))}</span>
    </div>
  </div>
</footer>`;
}

export interface PageOpts {
  locale: Locale;
  /** Absolute site path of this page, always with leading and trailing slash (e.g. /cases/foo/ or /en/cases/foo/). */
  path: string;
  /** Path of the same page in the other language. */
  altPath: string;
  title: string;
  description: string;
  ogType?: 'website' | 'article';
  jsonLd?: unknown[];
  body: string;
  siteUrl: string;
}

export function renderPage(opts: PageOpts): string {
  const { locale, altPath, body } = opts;
  return `<!doctype html>
<html lang="${locale === 'en' ? 'en' : 'zh-HK'}">
  <head>
    ${headHtml(opts)}
  </head>
  <body>
${headerHtml(locale, altPath)}
<main>
  <div class="wrap">
${body}
  </div>
</main>
${footerHtml(locale, altPath)}
  </body>
</html>
`;
}

export interface Crumb {
  label: string;
  href?: string;
}

export function crumbsHtml(items: Crumb[]): string {
  const parts = items.map((c, i) => (c.href ? `<a href="${c.href}">${esc(c.label)}</a>` : `<span aria-current="page">${esc(c.label)}</span>`));
  return `<nav class="crumb" aria-label="Breadcrumb">${parts.join('<span class="sep">/</span>')}</nav>`;
}

export function ctaBandHtml(locale: Locale, simHref: string, heading?: string, body?: string): string {
  return `<section class="cta-band">
  <div>
    <h2>${esc(heading ?? tr(locale, 'See it live in the simulator', '喺模擬器入面即時試下'))}</h2>
    <p>${esc(body ?? tr(locale, 'Loads this hardware with a compatible fan layout. Free, no sign-up, runs entirely in your browser with a real-time 2D CFD heatmap, fan advisor and clearance checks.', '自動載入呢款硬件同相容風扇配置。免費、免登記，喺瀏覽器直接運行：即時 2D CFD 熱力圖、風扇顧問同尺寸相容性檢查。'))}</p>
  </div>
  <a class="btn btn-primary" href="${simHref}">${esc(tr(locale, 'Open simulator →', '開啟模擬器 →'))}</a>
</section>`;
}

export function faqHtml(locale: Locale, faqs: Array<{ q: string; a: string }>): string {
  const items = faqs
    .map(
      (f) =>
        `<details><summary>${esc(f.q)}</summary><div class="faq-a">${esc(f.a)}</div></details>`,
    )
    .join('\n');
  return `<section class="section faq" id="faq">
  <h2 class="sec">${esc(tr(locale, 'Frequently asked questions', '常見問題'))}</h2>
  ${items}
</section>`;
}

export function faqJsonLd(faqs: Array<{ q: string; a: string }>, locale: Locale): unknown {
  return {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    inLanguage: locale === 'en' ? 'en' : 'zh-HK',
    mainEntity: faqs.map((f) => ({
      '@type': 'Question',
      name: f.q,
      acceptedAnswer: { '@type': 'Answer', text: f.a },
    })),
  };
}

export function breadcrumbJsonLd(items: Array<{ name: string; url: string }>): unknown {
  return {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: items.map((it, i) => ({ '@type': 'ListItem', position: i + 1, name: it.name, item: it.url })),
  };
}

/** Table builder: headers + rows where cells can be raw HTML (already escaped by the caller) or plain strings. */
export function tableHtml(headers: string[], rows: Array<{ cells: string[]; numeric?: number[]; nameCol?: boolean }>): string {
  const head = headers
    .map((h, i) => `<th${rows.some((r) => r.numeric?.includes(i)) ? ' class="num"' : ''}>${esc(h)}</th>`)
    .join('');
  const body = rows
    .map(
      (r) =>
        `<tr>${r.cells
          .map((c, i) => {
            const cls: string[] = [];
            if (r.numeric?.includes(i)) cls.push('num');
            if (r.nameCol && i === 0) cls.push('name');
            return `<td${cls.length ? ` class="${cls.join(' ')}"` : ''}>${c}</td>`;
          })
          .join('')}</tr>`,
    )
    .join('\n');
  return `<div class="table-wrap"><table><thead><tr>${head}</tr></thead><tbody>${body}</tbody></table></div>`;
}

/** Simple static filter: strip tags (for tests / word counts). */
export function stripHtml(html: string): string {
  return html
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}
