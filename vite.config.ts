import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { SITE_URL } from './src/config/site.ts';

const ORIGIN = SITE_URL.replace(/\/+$/, '');

/** robots.txt + sitemap.xml generated from SITE_URL (single source of truth: src/config/site.ts). */
function siteFilesPlugin(): Plugin {
  const robots = `User-agent: *\nAllow: /\n\nSitemap: ${ORIGIN}/sitemap.xml\n`;
  const sitemap = (): string => {
    const today = new Date().toISOString().slice(0, 10);
    const homes: Array<[string, string]> = [
      ['en', '/'],
      ['zh-HK', '/zh-HK/'],
      ['ja', '/ja/'],
      ['ko', '/ko/'],
    ];
    const alternates = homes.map(([lang, path]) => `    <xhtml:link rel="alternate" hreflang="${lang}" href="${ORIGIN}${path}" />`);
    alternates.push(`    <xhtml:link rel="alternate" hreflang="x-default" href="${ORIGIN}/" />`);
    const urls = homes.map(([, path]) =>
      [
        '  <url>',
        `    <loc>${ORIGIN}${path}</loc>`,
        `    <lastmod>${today}</lastmod>`,
        '    <changefreq>weekly</changefreq>',
        '    <priority>1.0</priority>',
        ...alternates,
        '  </url>',
      ].join('\n'),
    );
    return [
      '<?xml version="1.0" encoding="UTF-8"?>',
      '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">',
      ...urls,
      '</urlset>',
      '',
    ].join('\n');
  };
  let root = process.cwd();
  let outDir = 'dist';
  return {
    name: 'pc-airflow-site-files',
    configResolved(config) {
      root = config.root;
      outDir = config.build.outDir;
    },
    transformIndexHtml(html) {
      return html.replaceAll('%SITE_URL%', ORIGIN);
    },
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const url = (req.url || '').split('?')[0];
        if (url === '/robots.txt') {
          res.setHeader('Content-Type', 'text/plain; charset=utf-8');
          res.end(robots);
          return;
        }
        if (url === '/sitemap.xml') {
          res.setHeader('Content-Type', 'application/xml; charset=utf-8');
          res.end(sitemap());
          return;
        }
        next();
      });
    },
    closeBundle() {
      const dir = resolve(root, outDir);
      mkdirSync(dir, { recursive: true });
      writeFileSync(resolve(dir, 'robots.txt'), robots, 'utf8');
      writeFileSync(resolve(dir, 'sitemap.xml'), sitemap(), 'utf8');
    },
  };
}

// Pure static build — deployable as-is to Cloudflare Pages / Vercel.
// Four HTML entries share the same app bundle: `/` (English, default), `/zh-HK/`, `/ja/`, `/ko/`.
export default defineConfig({
  base: '/',
  plugins: [react(), tailwindcss(), siteFilesPlugin()],
  build: {
    target: 'es2022',
    chunkSizeWarningLimit: 900,
    rollupOptions: {
      input: {
        main: fileURLToPath(new URL('./index.html', import.meta.url)),
        zhHK: fileURLToPath(new URL('./zh-HK/index.html', import.meta.url)),
        ja: fileURLToPath(new URL('./ja/index.html', import.meta.url)),
        ko: fileURLToPath(new URL('./ko/index.html', import.meta.url)),
      },
    },
  },
});
