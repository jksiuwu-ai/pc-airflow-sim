import {benchmarkReport} from '../benchmarks';
import {hardwareData} from '../../src/data';
import { readFileSync, writeFileSync } from 'node:fs';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { Learn } from '../../src/components/Learn';
import { LOCALES, LOCALE_HOME } from '../../src/i18n/locales';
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
writeFileSync(resolve(outDir,'benchmarks.json'),JSON.stringify(benchmarkReport(hardwareData),null,2));
// React replaces this prerender with the same section below the interactive canvas.
for (const locale of LOCALES) {
  const path = resolve(outDir, LOCALE_HOME[locale].slice(1), 'index.html');
  const html = readFileSync(path, 'utf8');
  const learn = renderToStaticMarkup(createElement(Learn, {locale}));
  const updated = html.replace(/<div id="root">(?:<!--learn-->[\s\S]*?<!--end-learn-->)?<\/div>/,
    () => `<div id="root"><!--learn-->${learn}<!--end-learn--></div>`);
  if (!updated.includes('<!--end-learn-->')) throw Error('Missing simulator mount: ' + path);
  writeFileSync(path,updated);
}
const sitemapUrls = (site.sitemap.match(/<loc>/g) ?? []).length;
const ms = Math.round(performance.now() - t0);
console.log(
  `content: ${site.stats.pages} static pages (${site.stats.items} hardware, ${site.stats.guides} guides, ${site.stats.hubs} hubs, ${site.stats.lab} lab and method pages) + sitemap.xml (${sitemapUrls} URLs incl. /, /zh-HK/, /ja/ and /ko/ simulator homes) + robots.txt → dist/ in ${ms} ms`,
);
