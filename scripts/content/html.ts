import type { Locale } from '../../src/types/hardware.ts';
import {
  LOCALES,
  LOCALE_HOME,
  LOCALE_HTML_LANG,
  LOCALE_LABEL,
  LOCALE_PREFIX,
  OG_LOCALE,
  localizeContentPath,
} from '../../src/i18n/locales.ts';
import { GUIDES } from './guides.ts';
import { JA_TEXT, KO_TEXT } from './i18n.ts';

/** Shared HTML chrome for the statically generated content pages (4 locales). */

export type HubKind = 'cases' | 'coolers' | 'cpus' | 'gpus' | 'fans' | 'psus';
export type InfoSlug = 'about' | 'privacy' | 'terms' | 'contact';

/**
 * Translate a literal string. English & zh-HK come from the call site; Japanese & Korean use the
 * explicit ja / ko arguments when given, otherwise the static catalog keyed by the English text.
 */
export const tr = (locale: Locale, en: string, zh: string, ja?: string, ko?: string): string => {
  if (locale === 'en') return en;
  if (locale === 'zh-HK') return zh;
  if (locale === 'ja') return ja ?? JA_TEXT[en] ?? en;
  return ko ?? KO_TEXT[en] ?? en;
};

export const esc = (value: string): string =>
  String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

export const homePath = (locale: Locale): string => LOCALE_HOME[locale];
/** Simulator home for the locale: `/` (English default), `/zh-HK/`, `/ja/`, `/ko/`. */
export const simPath = (locale: Locale): string => LOCALE_HOME[locale];
export const guidesHubPath = (locale: Locale): string => `${LOCALE_PREFIX[locale]}/guides/`;
export const hubPath = (locale: Locale, kind: HubKind): string => `${LOCALE_PREFIX[locale]}/${kind}/`;
export const itemPath = (locale: Locale, kind: HubKind, id: string): string => `${hubPath(locale, kind)}${id}/`;
export const guidePath = (locale: Locale, slug: string): string => `${guidesHubPath(locale)}${slug}/`;
export const infoPath = (locale: Locale, page: InfoSlug): string => `${homePath(locale)}?page=${page}`;
export const simLink = (locale: Locale, hash: string): string => `${simPath(locale)}#${hash}`;

export function logoSvg(suffix = 'h'): string {
  const id = `cg${suffix}`;
  return `<svg viewBox="0 0 64 64" aria-hidden="true"><defs><linearGradient id="${id}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#22d3ee"/><stop offset="0.55" stop-color="#38bdf8"/><stop offset="1" stop-color="#fb923c"/></linearGradient></defs><rect width="64" height="64" rx="14" fill="#081120"/><rect x="2" y="2" width="60" height="60" rx="13" fill="none" stroke="url(#${id})" stroke-width="2" opacity="0.7"/><g fill="none" stroke="url(#${id})" stroke-width="4.5" stroke-linecap="round"><path d="M32 10c9 3 12 11 9 18"/><path d="M54 32c-3 9-11 12-18 9"/><path d="M32 54c-9-3-12-11-9-18"/><path d="M10 32c3-9 11-12 18-9"/></g><circle cx="32" cy="32" r="5" fill="url(#${id})"/></svg>`;
}

const BRAND_EN = 'PC Airflow & Thermal Simulator';
const BRAND_ZH = 'PC 機箱風道與溫度模擬器';
const BRAND_JA = 'PC エアフロー＆サーマルシミュレーター';
const BRAND_KO = 'PC 공기흐름·열 시뮬레이터';

export const brandName = (locale: Locale): string => {
  switch (locale) {
    case 'zh-HK':
      return BRAND_ZH;
    case 'ja':
      return BRAND_JA;
    case 'ko':
      return BRAND_KO;
    default:
      return BRAND_EN;
  }
};

export const KIND_LABEL: Record<HubKind, Record<Locale, string>> = {
  cases: { en: 'Cases', 'zh-HK': '機箱', ja: 'ケース', ko: '케이스' },
  coolers: { en: 'CPU coolers', 'zh-HK': 'CPU 散熱器', ja: 'CPU クーラー', ko: 'CPU 쿨러' },
  cpus: { en: 'CPUs', 'zh-HK': '處理器', ja: 'CPU', ko: 'CPU' },
  gpus: { en: 'Graphics cards', 'zh-HK': '顯示卡', ja: 'グラフィックスカード', ko: '그래픽카드' },
  fans: { en: 'Case fans', 'zh-HK': '機箱風扇', ja: 'ケースファン', ko: '케이스 팬' },
  psus: { en: 'Power supplies', 'zh-HK': '電源供應器', ja: '電源ユニット', ko: '파워서플라이' },
};

export const KIND_LABEL_SHORT: Record<HubKind, Record<Locale, string>> = {
  cases: { en: 'Cases', 'zh-HK': '機箱', ja: 'ケース', ko: '케이스' },
  coolers: { en: 'Coolers', 'zh-HK': '散熱器', ja: 'クーラー', ko: '쿨러' },
  cpus: { en: 'CPUs', 'zh-HK': 'CPU', ja: 'CPU', ko: 'CPU' },
  gpus: { en: 'GPUs', 'zh-HK': 'GPU', ja: 'GPU', ko: 'GPU' },
  fans: { en: 'Fans', 'zh-HK': '風扇', ja: 'ファン', ko: '팬' },
  psus: { en: 'PSUs', 'zh-HK': '電源', ja: '電源', ko: 'PSU' },
};

export const KIND_KICKER: Record<HubKind, Record<Locale, string>> = {
  cases: { en: 'Case profile', 'zh-HK': '機箱檔案', ja: 'ケースプロフィール', ko: '케이스 프로필' },
  coolers: { en: 'Cooler profile', 'zh-HK': '散熱器檔案', ja: 'クーラープロフィール', ko: '쿨러 프로필' },
  cpus: { en: 'CPU profile', 'zh-HK': '處理器檔案', ja: 'CPU プロフィール', ko: 'CPU 프로필' },
  gpus: { en: 'GPU profile', 'zh-HK': '顯示卡檔案', ja: 'GPU プロフィール', ko: 'GPU 프로필' },
  fans: { en: 'Fan profile', 'zh-HK': '風扇檔案', ja: 'ファンプロフィール', ko: '팬 프로필' },
  psus: { en: 'PSU profile', 'zh-HK': '電源檔案', ja: '電源ユニットプロフィール', ko: '파워서플라이 프로필' },
};

export function jsonLdScript(data: unknown): string {
  return `<script type="application/ld+json">${JSON.stringify(data).replace(/</g, '\\u003c')}</script>`;
}

function alternatePaths(locale: Locale, path: string): Record<Locale, string> {
  const out = {} as Record<Locale, string>;
  for (const loc of LOCALES) out[loc] = localizeContentPath(path, locale, loc);
  return out;
}

function headHtml(opts: PageOpts): string {
  const { locale, path, siteUrl } = opts;
  const alts = alternatePaths(locale, path);
  const canonical = `${siteUrl}${path}`;
  const image = `${siteUrl}/og-image.png`;
  const ld = (opts.jsonLd ?? []).map(jsonLdScript).join('\n    ');
  const hreflang = LOCALES.map(
    (loc) => `<link rel="alternate" hreflang="${LOCALE_HTML_LANG[loc]}" href="${esc(`${siteUrl}${alts[loc]}`)}" />`,
  ).join('\n    ');
  const ogAlts = LOCALES.filter((loc) => loc !== locale)
    .map((loc) => `<meta property="og:locale:alternate" content="${OG_LOCALE[loc]}" />`)
    .join('\n    ');
  return `<meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <meta name="color-scheme" content="dark" />
    <meta name="theme-color" content="#050912" />
    <title>${esc(opts.title)}</title>
    <meta name="description" content="${esc(opts.description)}" />
    <meta name="robots" content="index,follow" />
    <link rel="canonical" href="${esc(canonical)}" />
    ${hreflang}
    <link rel="alternate" hreflang="x-default" href="${esc(`${siteUrl}${alts.en}`)}" />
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
    <meta property="og:locale" content="${OG_LOCALE[locale]}" />
    ${ogAlts}
    <meta name="twitter:card" content="summary_large_image" />
    <meta name="twitter:title" content="${esc(opts.title)}" />
    <meta name="twitter:description" content="${esc(opts.description)}" />
    <meta name="twitter:image" content="${esc(image)}" />
    ${ld}`;
}

function headerHtml(locale: Locale, path: string): string {
  const nav: Array<[string, string]> = [
    [homePath(locale)+'lab/', tr(locale,'Lab','實驗室','ラボ','실험실')],
    [guidesHubPath(locale), tr(locale, 'Guides', '指南', 'ガイド', '가이드')],
    [hubPath(locale, 'cases'), KIND_LABEL_SHORT.cases[locale]],
    [hubPath(locale, 'coolers'), KIND_LABEL_SHORT.coolers[locale]],
    [hubPath(locale, 'cpus'), KIND_LABEL_SHORT.cpus[locale]],
    [hubPath(locale, 'gpus'), KIND_LABEL_SHORT.gpus[locale]],
    [hubPath(locale, 'fans'), KIND_LABEL_SHORT.fans[locale]],
    [hubPath(locale, 'psus'), KIND_LABEL_SHORT.psus[locale]],
  ];
  const navHtml = nav.map(([href, label]) => `<a href="${href}">${esc(label)}</a>`).join('');
  const langLinks = LOCALES.map((loc) => {
    const href = localizeContentPath(path, locale, loc);
    return `<a href="${href}" hreflang="${LOCALE_HTML_LANG[loc]}" lang="${LOCALE_HTML_LANG[loc]}"${loc === locale ? ' aria-current="true"' : ''}>${esc(LOCALE_LABEL[loc])}</a>`;
  }).join('');
  const subtitle = tr(locale, '2D CFD airflow · thermals · clearance', '2D CFD 風道 · 散熱 · 相容性檢查', '2D CFD エアフロー · 熱 · クリアランス', '2D CFD 공기흐름 · 열 · 간격');
  const openSim = tr(locale, 'Open simulator', '開啟模擬器', 'シミュレーターを開く', '시뮬레이터 열기');
  return `<header class="site-head">
  <div class="wrap head-in">
    <a class="brand" href="${homePath(locale)}">${logoSvg('h')}<span><strong>${esc(brandName(locale))}</strong><em>${esc(subtitle)}</em></span></a>
    <nav class="head-nav" aria-label="${esc(tr(locale, 'Primary', '主選單', 'メインメニュー', '주 메뉴'))}">${navHtml}</nav>
    <div class="head-actions">
      <details class="lang-menu" data-lang-menu>
        <summary class="lang-switch" aria-label="${esc(LOCALE_LABEL[locale])}">🌐 ${esc(LOCALE_LABEL[locale])} ▾</summary>
        <div class="lang-list">${langLinks}</div>
      </details>
      <a class="btn btn-primary btn-sm" href="${simPath(locale)}">${esc(openSim)}</a>
    </div>
  </div>
</header>`;
}

function footerHtml(locale: Locale, path: string): string {
  const topGuides = GUIDES.slice(0, 4);
  const guideLinks = topGuides
    .map((g) => `<li><a href="${guidePath(locale, g.slug)}">${esc(g[locale].title)}</a></li>`)
    .join('');
  const otherLangLinks = LOCALES.filter((loc) => loc !== locale)
    .map((loc) => {
      const href = localizeContentPath(path, locale, loc);
      return `<li><a href="${href}" hreflang="${LOCALE_HTML_LANG[loc]}" lang="${LOCALE_HTML_LANG[loc]}">${esc(LOCALE_LABEL[loc])}</a></li>`;
    })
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
            'リアルタイム 2D CFD スライスとゾーン熱モデルで PC のエアフロー、冷却、ハードウェアのクリアランスを比較する無料ブラウザツール。登録不要、バックエンドなし。',
            '실시간 2D CFD 슬라이스와 구역 열 모델로 PC 공기흐름, 쿨링, 하드웨어 간격을 비교하는 무료 브라우저 도구. 가입 불필요, 백엔드 없음.',
          ),
        )}</p>
      </div>
      <div>
        <h2>${esc(tr(locale, 'Explore', '探索', '探索', '탐색'))}</h2>
        <ul>
          <li><a href="${simPath(locale)}">${esc(tr(locale, 'Airflow simulator', '風道模擬器', 'エアフローシミュレーター', '공기흐름 시뮬레이터'))}</a></li>
          <li><a href="${homePath(locale)}lab/">${tr(locale,'Airflow Lab','風道實驗室','気流ラボ','기류 실험실')}</a></li>
          <li><a href="${homePath(locale)}methodology/">${tr(locale,'Methodology','計算方法','計算方法','계산 방법')}</a></li>
          <li><a href="${guidesHubPath(locale)}">${esc(tr(locale, 'All guides', '所有指南', 'すべてのガイド', '모든 가이드'))}</a></li>
          <li><a href="${hubPath(locale, 'cases')}">${esc(tr(locale, 'Cases (20)', '機箱（20）', 'ケース（20）', '케이스 (20)'))}</a></li>
          <li><a href="${hubPath(locale, 'coolers')}">${esc(tr(locale, 'CPU coolers (20)', 'CPU 散熱器（20）', 'CPU クーラー（20）', 'CPU 쿨러 (20)'))}</a></li>
          <li><a href="${hubPath(locale, 'cpus')}">${esc(tr(locale, 'CPUs (20)', '處理器（20）', 'CPU（20）', 'CPU (20)'))}</a></li>
          <li><a href="${hubPath(locale, 'gpus')}">${esc(tr(locale, 'Graphics cards (20)', '顯示卡（20）', 'グラフィックスカード（20）', '그래픽카드 (20)'))}</a></li>
          <li><a href="${hubPath(locale, 'fans')}">${esc(tr(locale, 'Case fans (20)', '機箱風扇（20）', 'ケースファン（20）', '케이스 팬 (20)'))}</a></li>
          <li><a href="${hubPath(locale, 'psus')}">${esc(tr(locale, 'Power supplies (20)', '電源供應器（20）', '電源ユニット（20）', '파워서플라이 (20)'))}</a></li>
        </ul>
      </div>
      <div>
        <h2>${esc(tr(locale, 'Popular guides', '熱門指南', '人気のガイド', '인기 가이드'))}</h2>
        <ul>${guideLinks}</ul>
      </div>
      <div>
        <h2>${esc(tr(locale, 'Site', '網站', 'サイト', '사이트'))}</h2>
        <ul>
          <li><a href="${infoPath(locale, 'about')}">${esc(tr(locale, 'About', '關於', 'このサイトについて', '소개'))}</a></li>
          <li><a href="${infoPath(locale, 'privacy')}">${esc(tr(locale, 'Privacy policy', '私隱政策', 'プライバシーポリシー', '개인정보 처리방침'))}</a></li>
          <li><a href="${infoPath(locale, 'terms')}">${esc(tr(locale, 'Disclaimer & terms', '免責聲明與條款', '免責事項と利用規約', '면책조항 및 이용약관'))}</a></li>
          <li><a href="${infoPath(locale, 'contact')}">${esc(tr(locale, 'Contact', '聯絡', 'お問い合わせ', '문의'))}</a></li>
          ${otherLangLinks}
        </ul>
      </div>
    </div>
    <div class="foot-bottom">
      <span>© ${new Date().getFullYear()} ${esc(BRAND_EN)} · ${esc(
        tr(
          locale,
          'Independent project, not affiliated with hardware manufacturers.',
          '獨立項目，與硬件製造商無隸屬關係。',
          '独立プロジェクトであり、ハードウェアメーカーとは提携していません。',
          '독립 프로젝트이며 하드웨어 제조사와 제휴하지 않습니다.',
        ),
      )}</span>
      <span>${esc(
        tr(
          locale,
          'Model estimates for comparison only — not lab measurements.',
          '數值為模型估算，僅供比較參考，並非實驗室測量結果。',
          'モデル推定値は比較用 — 実験室測定ではありません。',
          '모델 추정치는 비교용 — 실험실 측정이 아닙니다.',
        ),
      )}</span>
      <span data-affiliate-disclosure>${esc(
        tr(
          locale,
          'As an Amazon Associate I earn from qualifying purchases.',
          '作為 Amazon Associate，我哋會從合資格購買中賺取佣金。',
          'Amazon のアソシエイトとして、適格な購入から手数料を得ることがあります。',
          'Amazon 어소시에이트로서 적격 구매 시 수수료를 받을 수 있습니다.',
        ),
      )}</span>
    </div>
  </div>
</footer>`;
}

export interface PageOpts {
  locale: Locale;
  /** Absolute site path of this page, always with leading and trailing slash (e.g. /cases/foo/ or /zh-HK/cases/foo/). */
  path: string;
  title: string;
  description: string;
  ogType?: 'website' | 'article';
  jsonLd?: unknown[];
  body: string;
  siteUrl: string;
}

export function renderPage(opts: PageOpts): string {
  const { locale, path, body } = opts;
  return `<!doctype html>
<html lang="${LOCALE_HTML_LANG[locale]}">
  <head>
    ${headHtml(opts)}
  </head>
  <body>
${headerHtml(locale, path)}
<main>
  <div class="wrap">
${body}
  </div>
</main>
${footerHtml(locale, path)}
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
    <h2>${esc(
      heading ??
        tr(
          locale,
          'See it live in the simulator',
          '喺模擬器入面即時試下',
          'シミュレーターで実際に試す',
          '시뮬레이터에서 직접 확인',
        ),
    )}</h2>
    <p>${esc(
      body ??
        tr(
          locale,
          'Loads this hardware with a compatible fan layout. Free, no sign-up, runs entirely in your browser with a real-time 2D CFD heatmap, fan advisor and clearance checks.',
          '自動載入呢款硬件同相容風扇配置。免費、免登記，喺瀏覽器直接運行：即時 2D CFD 熱力圖、風扇顧問同尺寸相容性檢查。',
          'このハードウェアを互換性のあるファンレイアウトで読み込みます。無料・登録不要、ブラウザ内で動作し、リアルタイム 2D CFD ヒートマップ、ファンアドバイザー、クリアランス検査を提供します。',
          '이 하드웨어를 호환되는 팬 레이아웃과 함께 불러옵니다. 무료·가입 불필요, 브라우저에서 전부 실행되며 실시간 2D CFD 히트맵, 팬 어드바이저, 간격 검사를 제공합니다.',
        ),
    )}</p>
  </div>
  <a class="btn btn-primary" href="${simHref}">${esc(tr(locale, 'Open simulator →', '開啟模擬器 →', 'シミュレーターを開く →', '시뮬레이터 열기 →'))}</a>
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
  <h2 class="sec">${esc(tr(locale, 'Frequently asked questions', '常見問題', 'よくある質問', '자주 묻는 질문'))}</h2>
  ${items}
</section>`;
}

export function faqJsonLd(faqs: Array<{ q: string; a: string }>, locale: Locale): unknown {
  return {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    inLanguage: LOCALE_HTML_LANG[locale],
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
