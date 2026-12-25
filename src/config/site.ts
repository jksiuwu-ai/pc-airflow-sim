/**
 * Central site configuration — edit these values before deploying under your own domain.
 *
 * `vite.config.ts` reads SITE_URL to:
 *   - replace every `%SITE_URL%` placeholder in index.html (canonical / Open Graph / JSON-LD)
 *   - generate dist/robots.txt and dist/sitemap.xml at build time.
 * This module has no browser dependencies so Node scripts (scripts/verify.ts) can import it directly.
 */

/** Public origin of the deployed site, without a trailing slash. Change this when you attach a custom domain. */
export const SITE_URL = 'https://pc-airflow-sim-a7b.pages.dev';

/** Hostname shown on the exported PNG card (derived from SITE_URL). */
export const SITE_HOST = SITE_URL.replace(/^https?:\/\//, '').replace(/\/.*$/, '');

/** Public contact address shown on the Contact and Privacy pages. */
export const CONTACT_EMAIL = 'jksiuwu@gmail.com';

export const SITE_NAME_EN = 'PC Airflow & Thermal Simulator';
export const SITE_NAME_ZH = 'PC 機箱風道與溫度模擬器';
export const SITE_NAME_JA = 'PC エアフロー＆サーマルシミュレーター';
export const SITE_NAME_KO = 'PC 공기흐름·열 시뮬레이터';
export const SITE_VERSION = 'MVP 1.0';

/** ISO date shown on the legal / info pages as "last updated". Bump it whenever those texts change. */
export const INFO_UPDATED_ISO = '2026-12-25';

/** Open Graph / social preview image path (served from public/). */
export const OG_IMAGE_PATH = '/og-image.png';

/**
 * Optional privacy-friendly analytics.
 *   - CF_BEACON_TOKEN: Cloudflare Web Analytics site token (cookieless beacon, loaded only when set).
 *     You can also enable Web Analytics from the Cloudflare Pages dashboard with zero code.
 *   - ANALYTICS_ENDPOINT: optional collector URL; receives JSON `{ event, props, path, ts }` via sendBeacon.
 * Leave both empty to ship with no third-party requests at all.
 */
export const CF_BEACON_TOKEN = '8b8ef4847d864cda9a586fb249153433';
export const ANALYTICS_ENDPOINT = '';

/** Absolute URL helper for canonical / Open Graph tags. */
export function siteUrl(path = '/'): string {
  const clean = path.startsWith('/') ? path : `/${path}`;
  return `${SITE_URL}${clean}`;
}
