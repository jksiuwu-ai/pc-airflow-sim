import { resolve } from 'node:path';
import { SITE_URL } from '../../src/config/site.ts';
import { generateSite, writeSite } from './generate.ts';

/**
 * CLI entry: writes the static content pages, sitemap.xml and robots.txt into dist/.
 * Run automatically at the end of `npm run build`, or standalone with `npm run content` (after vite build).
 */

const outDir = resolve(process.cwd(), 'dist');
const t0 = performance.now();
const site = generateSite({ siteUrl: SITE_URL });
writeSite(site, outDir);
const sitemapUrls = (site.sitemap.match(/<loc>/g) ?? []).length;
const ms = Math.round(performance.now() - t0);
console.log(
  `content: ${site.stats.pages} static pages (${site.stats.items} hardware, ${site.stats.guides} guides, ${site.stats.hubs} hubs) + sitemap.xml (${sitemapUrls} URLs incl. /, /zh-HK/, /ja/ and /ko/ simulator homes) + robots.txt → dist/ in ${ms} ms`,
);
