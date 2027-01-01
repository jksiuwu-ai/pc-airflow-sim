// E2E: desktop + mobile visual checks, interactions, export PNG, edge-case builds.
// Uses the system Chrome via puppeteer-core (no bundled browser download).
import puppeteer from 'puppeteer-core';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const CHROME_CANDIDATES = [
  process.env.E2E_CHROME,
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/usr/bin/google-chrome',
].filter(Boolean);
const CHROME = CHROME_CANDIDATES.find((p) => fs.existsSync(p));
if (!CHROME) {
  console.error('No Chrome/Edge binary found — set E2E_CHROME to a Chromium executable.');
  process.exit(2);
}
const OUT = process.env.E2E_OUT || path.join(os.tmpdir(), 'pc-airflow-shots');
const DL = path.join(OUT, 'downloads');
const BASE = process.env.E2E_URL || 'http://127.0.0.1:5173/';
const urlFor = (p) => new URL(p, BASE).href;
const ZH = urlFor('zh-HK/');
fs.mkdirSync(OUT, { recursive: true });
fs.rmSync(DL, { recursive: true, force: true });
fs.mkdirSync(DL, { recursive: true });

const results = [];
const check = (name, cond, extra = '') => {
  results.push({ name, ok: !!cond, extra });
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${extra ? '  → ' + extra : ''}`);
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const browser = await puppeteer.launch({
  executablePath: CHROME,
  headless: true,
  args: ['--force-device-scale-factor=1', '--hide-scrollbars', '--disable-gpu'],
  defaultViewport: { width: 1600, height: 1000, deviceScaleFactor: 1 },
});

const errors = [];
async function newPage(viewport) {
  const page = await browser.newPage();
  await page.setViewport(viewport);
  page.on('console', (msg) => {
    if (msg.type() === 'error') errors.push(`console.error: ${msg.text()}`);
  });
  page.on('pageerror', (err) => errors.push(`pageerror: ${err.message}`));
  page.on('response', (res) => {
    if (res.status() >= 400) errors.push(`http ${res.status()}: ${res.url()}`);
  });
  const client = await page.createCDPSession();
  await client.send('Browser.setDownloadBehavior', { behavior: 'allow', downloadPath: DL, eventsEnabled: true });
  // Capture the export blob produced by the app (headless CDP blob downloads are unreliable).
  await page.evaluateOnNewDocument(() => {
    const origCreate = URL.createObjectURL.bind(URL);
    URL.createObjectURL = (blob) => {
      window.__lastExportBlob = blob;
      return origCreate(blob);
    };
    const origClick = HTMLAnchorElement.prototype.click;
    HTMLAnchorElement.prototype.click = function () {
      if (this.download) (window.__exportNames = window.__exportNames || []).push(this.download);
      return origClick.call(this);
    };
  });
  return page;
}
const page = await newPage({ width: 1600, height: 1000, deviceScaleFactor: 1 });

// helpers -------------------------------------------------------------------
const bodyText = () => page.evaluate(() => document.body.innerText);
const hash = () => page.evaluate(() => window.location.hash);
const getHashParam = (key) => page.evaluate((k) => new URLSearchParams(window.location.hash.slice(1)).get(k), key);
async function clickButtonByText(text, exact = false) {
  const ok = await page.evaluate(
    (t, ex) => {
      const btn = [...document.querySelectorAll('button')].find((b) => {
        const s = (b.textContent || '').replace(/\s+/g, ' ').trim();
        return ex ? s === t : s.includes(t);
      });
      if (btn) {
        btn.click();
        return true;
      }
      return false;
    },
    text,
    exact,
  );
  await sleep(360);
  return ok;
}
async function canvasPoint(sx, sy, aspect) {
  // sim-space (sx ∈ [0,aspect], sy ∈ [0,1]) → client px. The case sits below the top HUD band,
  // so derive caseY from the rendered canvas height: cssH = caseY + caseH + pad.
  return page.evaluate(
    (x, y, asp) => {
      const c = document.querySelector('canvas');
      const r = c.getBoundingClientRect();
      const pad = Math.max(22,Math.ceil(c.clientWidth*.12/(asp+.24)));
      const caseW = r.width - pad * 2;
      const scale = caseW / asp;
      const caseH = caseW / asp;
      const caseY = r.height - pad - caseH;
      return { x: r.left + pad + x * scale, y: r.top + caseY + y * scale };
    },
    sx,
    sy,
    aspect,
  );
}
async function clickCanvas(sx, sy, aspect, button = 'left') {
  await page.evaluate(() => window.scrollTo(0, 0));
  await sleep(120);
  const p = await canvasPoint(sx, sy, aspect);
  await page.mouse.click(p.x, p.y, { button });
  await sleep(360);
}
const CONFIG_KEY = 'pc-airflow-config-v1';
/** Remove the auto-saved build, then load a fresh default build (no hash, no saved config). */
async function gotoFreshDefault(target = page) {
  let cleared = false;
  try {
    cleared = await target.evaluate((key) => {
      try {
        localStorage.removeItem(key);
        return true;
      } catch {
        return false; // e.g. about:blank / opaque origin
      }
    }, CONFIG_KEY);
  } catch {
    cleared = false;
  }
  if (!cleared) {
    await target.goto(BASE, { waitUntil: 'domcontentloaded' });
    await target.evaluate((key) => { try { localStorage.removeItem(key); } catch { /* ignore */ } }, CONFIG_KEY);
  }
  await target.goto(BASE, { waitUntil: 'domcontentloaded' });
}
/** Open the top-right language dropdown and pick a locale (en | zh-HK | ja | ko). */
async function chooseLocale(target, loc) {
  await target.evaluate(() => document.querySelector('[data-lang-toggle]')?.click());
  await sleep(180);
  const clicked = await target.evaluate((l) => {
    const b = document.querySelector(`[data-lang-option="${l}"]`);
    if (!b) return false;
    b.click();
    return true;
  }, loc);
  await sleep(560);
  return clicked;
}
/** Expand collapsed sidebar classification sections on a page (programmatic click avoids scroll flakiness). */
async function expandSidebarSections(target, ids) {
  for (const id of ids) {
    const clicked = await target.evaluate((sid) => {
      const b = document.querySelector(`[data-sidebar-section="${sid}"]`);
      if (b && b.getAttribute('aria-expanded') !== 'true') {
        b.click();
        return true;
      }
      return false;
    }, id);
    if (clicked) await sleep(170);
  }
}
/** Expand the per-fan fine-tuning panel (master bar → "Fine-tune fans"). */
async function openFanDetails(target = page) {
  await target.evaluate(() => {
    if (!document.querySelector('#fan-details-panel')) document.querySelector('[data-fan-details-toggle]')?.click();
  });
  await sleep(240);
}
/** Set a controlled React range input through its native setter + input event. */
async function setRangeValue(target, selector, value) {
  await target.evaluate(
    (sel, v) => {
      const el = document.querySelector(sel);
      if (!el) return;
      const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value')?.set;
      setter?.call(el, String(v));
      el.dispatchEvent(new Event('input', { bubbles: true }));
    },
    selector,
    value,
  );
  await sleep(380);
}
// ===========================================================================
console.log('\n=== 1. Default desktop (zh-HK at /zh-HK/) ===');
await page.goto(ZH, { waitUntil: 'domcontentloaded' });
await page.waitForSelector('canvas');
await sleep(1400);
const initialHash = await hash();
check('initial URL hash populated with default build', initialHash.includes('case=lian_li_o11_vision_compact') && initialHash.includes('cooler=arctic_lf3_360'));
check('zh-HK home is served at /zh-HK/', (await page.evaluate(() => location.pathname)) === '/zh-HK/');
let text = await bodyText();
check('zh-HK UI detected (title)', text.includes('PC 機箱風道與溫度模擬器'));
check('default telemetry shows CPU 55.7°C / GPU 62.1°C / 26°C air', text.includes('55.7°C') && text.includes('62.1°C') && text.includes('26°C'));
const hudDefault = await page.evaluate(() => document.querySelector('canvas')?.getAttribute('data-temps') || '');
check('canvas top HUD exposes CPU 55.7°C / GPU 62.1°C on the default build', hudDefault === 'CPU 55.7°C · GPU 62.1°C', hudDefault);
const sidebarDefaults = await page.evaluate(() => {
  const b = (id) => document.querySelector(`[data-sidebar-section="${id}"]`);
  const ids = ['cooling', 'environment', 'temperatures', 'airflow', 'power', 'diagnostics', 'advice'];
  return {
    states: Object.fromEntries(ids.map((id) => [id, b(id)?.getAttribute('aria-expanded')])),
    tempText: b('temperatures')?.textContent || '',
    powerText: b('power')?.textContent || '',
    diagHasAlertAttr: b('diagnostics')?.hasAttribute('data-sidebar-alert') || false,
    columns: (() => {
      const grid = document.querySelector('main > div');
      const cols = grid ? getComputedStyle(grid).gridTemplateColumns.split(' ').map((v) => parseFloat(v)) : [];
      return cols.length === 3 ? Math.abs(cols[0] - cols[2]) < 2 : -1;
    })(),
  };
});
check(
  'balanced sidebars & collapsible sections: desktop side columns are equal width; temperatures & environment start open while cooling/airflow/power/diagnostics/advice start collapsed, with temp/PSU summaries in the headers',
  sidebarDefaults.states.temperatures === 'true' &&
    sidebarDefaults.states.environment === 'true' &&
    sidebarDefaults.states.cooling === 'false' &&
    sidebarDefaults.states.airflow === 'false' &&
    sidebarDefaults.states.power === 'false' &&
    sidebarDefaults.states.diagnostics === 'false' &&
    sidebarDefaults.states.advice === 'false' &&
    sidebarDefaults.columns === true &&
    sidebarDefaults.tempText.includes('CPU 55.7°C') &&
    /48 W/.test(sidebarDefaults.powerText) &&
    sidebarDefaults.diagHasAlertAttr,
  JSON.stringify(sidebarDefaults),
);
await page.click('[data-sidebar-section="airflow"]');
await sleep(220);
const airflowOpen = await page.evaluate(() => document.querySelector('[data-sidebar-section="airflow"]')?.getAttribute('aria-expanded') === 'true' && document.body.innerText.includes('入塵量估算'));
await page.click('[data-sidebar-section="airflow"]');
await sleep(220);
const airflowClosed = await page.evaluate(() => document.querySelector('[data-sidebar-section="airflow"]')?.getAttribute('aria-expanded') === 'false' && !document.body.innerText.includes('入塵量估算'));
check('clicking a sidebar section header toggles it open (dust/airflow details visible) and closed again', airflowOpen && airflowClosed);
await clickButtonByText('滿載', false);
const hudStress = await page.evaluate(() => document.querySelector('canvas')?.getAttribute('data-temps') || '');
check(
  'top HUD temperatures update live when the load changes to stress',
  /^CPU \d+\.\d°C · GPU \d+\.\d°C$/.test(hudStress) && hudStress !== hudDefault && (await getHashParam('load')) === 'stress',
  hudStress,
);
await clickButtonByText('打機', false);
await sleep(420);
check(
  'switching back to gaming restores the HUD temperatures',
  (await getHashParam('load')) === 'gaming' && (await page.evaluate(() => document.querySelector('canvas')?.getAttribute('data-temps') || '')) === hudDefault,
);
await page.screenshot({ path: path.join(OUT, 'desktop-default.png') });

console.log('\n=== 2. Language dropdown: 4 languages, English default at / ===');
// 2a. One compact dropdown button in the header showing the current language.
const langBtn = await page.evaluate(() => {
  const b = document.querySelector('[data-lang-toggle]');
  if (!b) return null;
  const r = b.getBoundingClientRect();
  const head = b.closest('header')?.getBoundingClientRect();
  return {
    text: (b.textContent || '').replace(/\s+/g, ' ').trim(),
    label: b.getAttribute('aria-label'),
    title: b.getAttribute('title'),
    expanded: b.getAttribute('aria-expanded'),
    popup: b.getAttribute('aria-haspopup'),
    inHeader: !!b.closest('header'),
    svgs: b.querySelectorAll('svg').length,
    right: Math.round(r.right),
    vw: window.innerWidth,
    topRow: !!head && r.top >= head.top && r.bottom <= head.bottom,
  };
});
check(
  'top-right language dropdown: one compact button showing the current language label (globe icon + 繁體中文 + chevron), aria-haspopup=menu & aria-expanded=false',
  !!langBtn &&
    langBtn.inHeader &&
    langBtn.text === '繁體中文' &&
    langBtn.label === '語言' &&
    langBtn.title === '語言' &&
    langBtn.expanded === 'false' &&
    langBtn.popup === 'menu' &&
    langBtn.svgs === 2 &&
    langBtn.topRow &&
    langBtn.right > langBtn.vw * 0.65 &&
    langBtn.vw - langBtn.right <= 360,
  JSON.stringify(langBtn),
);
await page.click('[data-lang-toggle]');
await sleep(180);
const menuOpen = await page.evaluate(() => {
  const m = document.querySelector('[data-lang-menu]');
  return {
    role: m?.getAttribute('role') || '',
    expanded: document.querySelector('[data-lang-toggle]')?.getAttribute('aria-expanded'),
    options: m
      ? [...m.querySelectorAll('[role="menuitemradio"]')].map((b) => ({
          loc: b.getAttribute('data-lang-option'),
          text: (b.textContent || '').replace(/\s+/g, ' ').trim(),
          checked: b.getAttribute('aria-checked'),
          lang: b.getAttribute('lang'),
        }))
      : [],
    focused: document.activeElement?.getAttribute('data-lang-option') || null,
  };
});
check(
  'dropdown opens a role=menu with 4 menuitemradio options in order English / 繁體中文 / 日本語 / 한국어; the active language is checked & focused',
  menuOpen.role === 'menu' &&
    menuOpen.expanded === 'true' &&
    menuOpen.options.map((o) => o.loc).join(',') === 'en,zh-HK,ja,ko' &&
    menuOpen.options.map((o) => o.text).join(',') === 'English,繁體中文,日本語,한국어' &&
    menuOpen.options.map((o) => o.lang).join(',') === 'en,zh-HK,ja,ko' &&
    menuOpen.options.filter((o) => o.checked === 'true').length === 1 &&
    menuOpen.options[1].checked === 'true' &&
    menuOpen.focused === 'zh-HK',
  JSON.stringify({ options: menuOpen.options.map((o) => `${o.loc}:${o.checked}`), focused: menuOpen.focused }),
);
await page.screenshot({ path: path.join(OUT, 'lang-menu-open.png') });
// Keyboard: ArrowDown → 日本語, End → 한국어, Home → English, Escape closes & restores focus to the button.
await page.keyboard.press('ArrowDown');
await sleep(90);
const kDown = await page.evaluate(() => document.activeElement?.getAttribute('data-lang-option'));
await page.keyboard.press('End');
await sleep(90);
const kEnd = await page.evaluate(() => document.activeElement?.getAttribute('data-lang-option'));
await page.keyboard.press('Home');
await sleep(90);
const kHome = await page.evaluate(() => document.activeElement?.getAttribute('data-lang-option'));
await page.keyboard.press('Escape');
await sleep(200);
const kEsc = await page.evaluate(() => ({
  menu: !!document.querySelector('[data-lang-menu]'),
  expanded: document.querySelector('[data-lang-toggle]')?.getAttribute('aria-expanded'),
  focusOnToggle: document.activeElement?.hasAttribute('data-lang-toggle') || false,
}));
check(
  'dropdown keyboard support: ArrowDown → 日本語, End → 한국어, Home → English; Escape closes the menu and returns focus to the button',
  kDown === 'ja' && kEnd === 'ko' && kHome === 'en' && !kEsc.menu && kEsc.expanded === 'false' && kEsc.focusOnToggle,
  JSON.stringify({ kDown, kEnd, kHome, ...kEsc }),
);
// Click outside dismisses the menu.
await page.click('[data-lang-toggle]');
await sleep(160);
await page.click('header h1');
await sleep(200);
check(
  'clicking outside closes the language menu',
  await page.evaluate(() => !document.querySelector('[data-lang-menu]') && document.querySelector('[data-lang-toggle]')?.getAttribute('aria-expanded') === 'false'),
);

// 2b. English → root `/`.
check('open dropdown & click English', await chooseLocale(page, 'en'));
text = await bodyText();
const stateEn = await page.evaluate(() => ({
  path: location.pathname,
  lang: document.documentElement.lang,
  stored: localStorage.getItem('pc-airflow-locale'),
  toggle: (document.querySelector('[data-lang-toggle]')?.textContent || '').trim(),
  label: document.querySelector('[data-lang-toggle]')?.getAttribute('aria-label'),
  canonical: document.querySelector('link[rel="canonical"]')?.getAttribute('href') || '',
  title: document.title,
}));
check(
  'English: root URL `/`, English UI (title + panels), html lang=en, canonical at root, toggle shows English, aria-label Language & preference saved',
  stateEn.path === '/' &&
    stateEn.lang === 'en' &&
    stateEn.toggle === 'English' &&
    stateEn.label === 'Language' &&
    stateEn.stored === 'en' &&
    stateEn.canonical.endsWith('/') &&
    !stateEn.canonical.includes('/en/') &&
    stateEn.title.includes('PC Airflow & Thermal Simulator') &&
    text.includes('PC Airflow & Thermal Simulator') &&
    text.includes('Hardware & Environment') &&
    text.includes('Live Telemetry & Diagnostics'),
  JSON.stringify(stateEn),
);
await page.screenshot({ path: path.join(OUT, 'desktop-en.png') });

// 2c. 日本語 → /ja/.
check('open dropdown & click 日本語', await chooseLocale(page, 'ja'));
text = await bodyText();
const stateJa = await page.evaluate(() => ({
  path: location.pathname,
  lang: document.documentElement.lang,
  stored: localStorage.getItem('pc-airflow-locale'),
  toggle: (document.querySelector('[data-lang-toggle]')?.textContent || '').trim(),
  label: document.querySelector('[data-lang-toggle]')?.getAttribute('aria-label'),
  canonical: document.querySelector('link[rel="canonical"]')?.getAttribute('href') || '',
  title: document.title,
}));
check(
  '日本語: URL /ja/, Japanese UI (header, config & results panels), html lang=ja, canonical /ja/, toggle shows 日本語, aria-label 言語 & preference saved',
  stateJa.path === '/ja/' &&
    stateJa.lang === 'ja' &&
    stateJa.toggle === '日本語' &&
    stateJa.label === '言語' &&
    stateJa.stored === 'ja' &&
    stateJa.canonical.endsWith('/ja/') &&
    stateJa.title.includes('PC エアフロー＆サーマルシミュレーター') &&
    stateJa.title.includes('CFD') &&
    text.includes('ハードウェアと環境') &&
    text.includes('ライブ計測と診断'),
  JSON.stringify({ ...stateJa, title: stateJa.title.slice(0, 60) }),
);
await page.screenshot({ path: path.join(OUT, 'desktop-ja.png') });

// 2d. 한국어 → /ko/.
check('open dropdown & click 한국어', await chooseLocale(page, 'ko'));
text = await bodyText();
const stateKo = await page.evaluate(() => ({
  path: location.pathname,
  lang: document.documentElement.lang,
  stored: localStorage.getItem('pc-airflow-locale'),
  toggle: (document.querySelector('[data-lang-toggle]')?.textContent || '').trim(),
  label: document.querySelector('[data-lang-toggle]')?.getAttribute('aria-label'),
  canonical: document.querySelector('link[rel="canonical"]')?.getAttribute('href') || '',
  title: document.title,
}));
check(
  '한국어: URL /ko/, Korean UI (header, config & results panels), html lang=ko, canonical /ko/, toggle shows 한국어, aria-label 언어 & preference saved',
  stateKo.path === '/ko/' &&
    stateKo.lang === 'ko' &&
    stateKo.toggle === '한국어' &&
    stateKo.label === '언어' &&
    stateKo.stored === 'ko' &&
    stateKo.canonical.endsWith('/ko/') &&
    stateKo.title.includes('PC 공기흐름·열 시뮬레이터') &&
    stateKo.title.includes('CFD') &&
    text.includes('하드웨어 및 환경') &&
    text.includes('실시간 계측 및 진단'),
  JSON.stringify({ ...stateKo, title: stateKo.title.slice(0, 60) }),
);
await page.screenshot({ path: path.join(OUT, 'desktop-ko.png') });

// 2e. Back to 繁體中文 → /zh-HK/.
check('open dropdown & click 繁體中文', await chooseLocale(page, 'zh-HK'));
text = await bodyText();
const stateZh = await page.evaluate(() => ({
  path: location.pathname,
  lang: document.documentElement.lang,
  stored: localStorage.getItem('pc-airflow-locale'),
  toggle: (document.querySelector('[data-lang-toggle]')?.textContent || '').trim(),
  canonical: document.querySelector('link[rel="canonical"]')?.getAttribute('href') || '',
}));
check(
  '繁體中文: URL /zh-HK/, zh-HK UI restored, html lang=zh-HK, canonical under /zh-HK/ & preference saved',
  stateZh.path === '/zh-HK/' &&
    stateZh.lang === 'zh-HK' &&
    stateZh.stored === 'zh-HK' &&
    stateZh.toggle === '繁體中文' &&
    stateZh.canonical.endsWith('/zh-HK/') &&
    text.includes('硬件與環境設定') &&
    text.includes('即時數據與診斷'),
  JSON.stringify(stateZh),
);

// 2f. First-time visitor (no saved preference) → English at `/`; legacy `/en/` is rewritten to `/`.
const defaultPage = await newPage({ width: 1600, height: 1000, deviceScaleFactor: 1 });
await defaultPage.goto(BASE, { waitUntil: 'domcontentloaded' });
await defaultPage.waitForSelector('canvas');
await sleep(700); // let the app finish its first render & persist its state before wiping storage
await defaultPage.evaluate(() => { try { localStorage.clear(); } catch { /* ignore */ } });
await defaultPage.goto(BASE, { waitUntil: 'domcontentloaded' });
await defaultPage.waitForSelector('canvas');
await sleep(900);
const fresh = await defaultPage.evaluate(() => ({
  path: location.pathname,
  lang: document.documentElement.lang,
  toggle: (document.querySelector('[data-lang-toggle]')?.textContent || '').trim(),
  stored: localStorage.getItem('pc-airflow-locale'),
  header: document.querySelector('header h1')?.textContent || '',
  config: document.body.innerText.includes('Hardware & Environment'),
  canonical: document.querySelector('link[rel="canonical"]')?.getAttribute('href') || '',
}));
check(
  'fresh visitor (no saved preference) defaults to English at `/`: English UI, html lang=en, toggle English, preference saved, root canonical (never /en/)',
  fresh.path === '/' &&
    fresh.lang === 'en' &&
    fresh.toggle === 'English' &&
    fresh.stored === 'en' &&
    fresh.header.includes('PC Airflow & Thermal Simulator') &&
    fresh.config &&
    /\/$/.test(fresh.canonical) &&
    !fresh.canonical.includes('/en/'),
  JSON.stringify(fresh),
);
await defaultPage.screenshot({ path: path.join(OUT, 'desktop-default-en.png') });
await defaultPage.goto(urlFor('en/'), { waitUntil: 'domcontentloaded' });
await defaultPage.waitForSelector('canvas');
await sleep(800);
const legacyEn = await defaultPage.evaluate(() => {
  const head = document.querySelector('header')?.getBoundingClientRect();
  const b = document.querySelector('[data-lang-toggle]')?.getBoundingClientRect();
  return {
    path: location.pathname,
    lang: document.documentElement.lang,
    header: document.querySelector('header h1')?.textContent || '',
    headerTop: Math.round(head?.top || 0),
    toggleRight: Math.round(b?.right || 0),
    toggleTop: Math.round(b?.top || 0),
    vw: window.innerWidth,
    overflow: document.documentElement.scrollWidth - window.innerWidth,
  };
});
check(
  'legacy /en/ URL is rewritten to `/` in English; language dropdown still in the top-right header with no horizontal overflow',
  legacyEn.path === '/' &&
    legacyEn.lang === 'en' &&
    legacyEn.header.includes('PC Airflow & Thermal Simulator') &&
    legacyEn.headerTop <= 1 &&
    legacyEn.toggleTop < 80 &&
    legacyEn.vw - legacyEn.toggleRight < 380 &&
    legacyEn.overflow === 0,
  JSON.stringify(legacyEn),
);
await defaultPage.close();
// All pages share this browser profile: restore the zh-HK preference expected by the remaining sections.
await page.evaluate(() => { try { localStorage.setItem('pc-airflow-locale', 'zh-HK'); } catch { /* ignore */ } });

// 2g. In-canvas hardware selector: floating dropdown pills over the case diagram (sidebar selects removed; hidden #sel-* kept).
const hwPage = await newPage({ width: 1600, height: 1000, deviceScaleFactor: 1 });
await hwPage.goto(ZH, { waitUntil: 'domcontentloaded' });
await hwPage.waitForSelector('canvas');
await sleep(1400);
const hwLayout = await hwPage.evaluate(() => {
  const canvas = document.querySelector('canvas');
  const cr = canvas.getBoundingClientRect();
  const btns = [...document.querySelectorAll('[data-hw-btn]')].map((b) => {
    const r = b.getBoundingClientRect();
    const cs = getComputedStyle(b);
    return {
      key: b.getAttribute('data-hw-btn'),
      text: (b.textContent || '').replace(/\s+/g, ' ').trim(),
      x: r.x,
      y: r.y,
      w: r.width,
      h: r.height,
      visible: b.offsetParent !== null && cs.visibility !== 'hidden',
    };
  });
  return {
    canvas: { x: cr.x, y: cr.y, w: cr.width, h: cr.height },
    btns,
    overlay: !!document.querySelector('[data-hw-overlay]'),
    asideSelects: document.querySelectorAll('aside select:not([data-route]):not([data-bank])').length,
    hiddenSelects: ['sel-case', 'sel-cpu', 'sel-cooler', 'sel-gpu', 'sel-fan', 'sel-psu'].map((id) => {
      const el = document.getElementById(id);
      return el ? { id, hidden: el.offsetParent === null } : { id, hidden: null };
    }),
  };
});
const btnByKey = Object.fromEntries(hwLayout.btns.map((b) => [b.key, b]));
check(
  'Hardware selectors sit in two separate rails outside the diagram, with no overlapping targets',
  hwLayout.overlay && hwLayout.btns.length===6 &&
    ['case','cpu','cooler','gpu','fan','psu'].every(k=>btnByKey[k]?.visible) &&
    hwLayout.btns.every((b,i)=>b.w>=44&&b.h>=44&&b.x>=hwLayout.canvas.x-1&&b.x+b.w<=hwLayout.canvas.x+hwLayout.canvas.w+1&&
      (['case','fan'].includes(b.key)?b.y+b.h<=hwLayout.canvas.y+1:b.y>=hwLayout.canvas.y+hwLayout.canvas.h-1)&&
      hwLayout.btns.slice(i+1).every(r=>b.x+b.w<=r.x||r.x+r.w<=b.x||b.y+b.h<=r.y||r.y+r.h<=b.y)) &&
    hwLayout.asideSelects === 0 &&
    hwLayout.hiddenSelects.every((s) => s.hidden === true),
  JSON.stringify(hwLayout.btns.map((b) => `${b.key}:${Math.round(b.x)},${Math.round(b.y)} ${Math.round(b.w)}x${Math.round(b.h)}`)),
);
await hwPage.screenshot({ path: path.join(OUT, 'hw-selector-overlay.png') });
// CPU dropdown: listbox ARIA, 20 options, current focused, keyboard nav & Escape.
await hwPage.click('[data-hw-btn="cpu"]');
await sleep(220);
const cpuMenu = await hwPage.evaluate(() => {
  const m = document.querySelector('[data-hw-menu="cpu"]');
  const lb = m?.querySelector('[role="listbox"]');
  return {
    open: !!m,
    role: lb?.getAttribute('role'),
    options: m ? [...m.querySelectorAll('[role="option"]')].map((b) => ({ v: b.getAttribute('data-hw-option'), sel: b.getAttribute('aria-selected') })) : [],
    focused: document.activeElement?.getAttribute('data-hw-option') || null,
    expanded: document.querySelector('[data-hw-btn="cpu"]')?.getAttribute('aria-expanded'),
    popup: document.querySelector('[data-hw-btn="cpu"]')?.getAttribute('aria-haspopup'),
  };
});
check(
  'clicking the CPU pill opens a listbox with all 20 CPUs, the current CPU (9800X3D) pre-selected & focused, aria-haspopup=listbox / aria-expanded=true',
  cpuMenu.open &&
    cpuMenu.role === 'listbox' &&
    cpuMenu.options.length === 20 &&
    cpuMenu.options.filter((o) => o.sel === 'true').length === 1 &&
    cpuMenu.options.find((o) => o.sel === 'true')?.v === 'amd_9800x3d' &&
    cpuMenu.focused === 'amd_9800x3d' &&
    cpuMenu.expanded === 'true' &&
    cpuMenu.popup === 'listbox',
  JSON.stringify({ n: cpuMenu.options.length, focused: cpuMenu.focused }),
);
await hwPage.screenshot({ path: path.join(OUT, 'hw-cpu-dropdown.png') });
await hwPage.keyboard.press('ArrowDown');
await sleep(120);
const cpuNextFocus = await hwPage.evaluate(() => document.activeElement?.getAttribute('data-hw-option'));
await hwPage.keyboard.press('Escape');
await sleep(180);
const cpuEsc = await hwPage.evaluate(() => ({
  menu: !!document.querySelector('[data-hw-menu]'),
  focusBtn: document.activeElement?.getAttribute('data-hw-btn'),
  expanded: document.querySelector('[data-hw-btn="cpu"]')?.getAttribute('aria-expanded'),
}));
check(
  'dropdown keyboard: ArrowDown moves focus to the next CPU option; Escape closes the listbox, sets aria-expanded=false and returns focus to the CPU pill',
  !!cpuNextFocus && cpuNextFocus !== 'amd_9800x3d' && !cpuEsc.menu && cpuEsc.expanded === 'false' && cpuEsc.focusBtn === 'cpu',
  JSON.stringify({ cpuNextFocus, ...cpuEsc }),
);
// Choose Intel i9-14900K through the dropdown.
await hwPage.click('[data-hw-btn="cpu"]');
await sleep(180);
await hwPage.click('[data-hw-option="intel_i9_14900k"]');
await sleep(480);
const afterCpuPick = await hwPage.evaluate(() => ({
  hash: new URLSearchParams(location.hash.slice(1)).get('cpu'),
  sel: document.querySelector('#sel-cpu')?.value,
  btn: (document.querySelector('[data-hw-btn="cpu"]')?.textContent || '').replace(/\s+/g, ' ').trim(),
  menu: !!document.querySelector('[data-hw-menu]'),
  focusBtn: document.activeElement?.getAttribute('data-hw-btn'),
}));
check(
  'selecting a CPU in the in-canvas dropdown updates the build (hash cpu=intel_i9_14900k), syncs hidden #sel-cpu, updates the pill label, closes the listbox and returns focus to the pill',
  afterCpuPick.hash === 'intel_i9_14900k' && afterCpuPick.sel === 'intel_i9_14900k' && /14900K/.test(afterCpuPick.btn) && !afterCpuPick.menu && afterCpuPick.focusBtn === 'cpu',
  JSON.stringify(afterCpuPick),
);
// Fan dropdown: case default + 20 fans; picking Arctic P12 Max raises intake airflow & writes fan= to the hash.
await expandSidebarSections(hwPage, ['airflow']);
const beforeFan = await hwPage.evaluate(() => ({ temps: document.querySelector('canvas')?.getAttribute('data-temps'), cfms: (document.querySelector('[data-sidebar-section="airflow"]').closest('section').innerText.match(/\d+\.\d CFM/g) || []).slice(0, 2) }));
await hwPage.click('[data-hw-btn="fan"]');
await sleep(220);
const fanMenu = await hwPage.evaluate(() => {
  const m = document.querySelector('[data-hw-menu="fan"]');
  return {
    open: !!m,
    options: m ? [...m.querySelectorAll('[role="option"]')].map((b) => b.getAttribute('data-hw-option')) : [],
    selected: m?.querySelector('[role="option"][aria-selected="true"]')?.getAttribute('data-hw-option'),
    text: m ? (m.textContent || '').replace(/\s+/g, ' ').slice(0, 500) : '',
  };
});
check(
  'fan pill opens a 21-option listbox: “case default” + all 20 case fans with CFM / pressure / RPM / dB specs; case-default is pre-selected',
  fanMenu.open && fanMenu.options.length === 21 && fanMenu.options[0] === 'default' && fanMenu.options.includes('arctic_p12_max') && fanMenu.selected === 'default' && /Arctic P12 Max/.test(fanMenu.text) && /CFM/.test(fanMenu.text) && /dB\(A\)/.test(fanMenu.text),
  JSON.stringify({ n: fanMenu.options.length, selected: fanMenu.selected }),
);
await hwPage.screenshot({ path: path.join(OUT, 'hw-fan-dropdown.png') });
await hwPage.click('[data-hw-option="arctic_p12_max"]');
await sleep(750);
const afterFan = await hwPage.evaluate(() => ({
  hashFan: new URLSearchParams(location.hash.slice(1)).get('fan'),
  selFan: document.querySelector('#sel-fan')?.value,
  btn: (document.querySelector('[data-hw-btn="fan"]')?.textContent || '').replace(/\s+/g, ' ').trim(),
  temps: document.querySelector('canvas')?.getAttribute('data-temps'),
  cfms: (document.querySelector('[data-sidebar-section="airflow"]').closest('section').innerText.match(/\d+\.\d CFM/g) || []).slice(0, 2),
  cardFan: document.querySelector('[data-buy-link="fan"]')?.getAttribute('data-buy-id'),
}));
check(
  'choosing Arctic P12 Max in the fan dropdown writes fan=arctic_p12_max to the URL hash, syncs #sel-fan, raises intake airflow, updates the pill label and the selected-parts fan row',
  afterFan.hashFan === 'arctic_p12_max' &&
    afterFan.selFan === 'arctic_p12_max' &&
    /P12 Max/.test(afterFan.btn) &&
    afterFan.cfms[0] !== beforeFan.cfms[0] &&
    parseFloat(afterFan.cfms[0]) > parseFloat(beforeFan.cfms[0]) &&
    afterFan.cardFan === 'arctic_p12_max',
  JSON.stringify({ before: beforeFan.cfms[0], after: afterFan.cfms[0], temps: afterFan.temps, cardFan: afterFan.cardFan }),
);
await hwPage.screenshot({ path: path.join(OUT, 'hw-fan-selected.png') });
// Back to case-default: fan= disappears from the hash.
await hwPage.click('[data-hw-btn="fan"]');
await sleep(180);
await hwPage.click('[data-hw-option="default"]');
await sleep(550);
check(
  'choosing “case default” removes fan= from the share hash and restores the default airflow',
  await hwPage.evaluate(() => !new URLSearchParams(location.hash.slice(1)).has('fan') && document.querySelector('#sel-fan')?.value === ''),
);
// PSU dropdown: 20 power supplies; picking a 94% Titanium unit lowers waste heat & writes psu= to the hash.
await hwPage.$eval('canvas', (canvas) => {
  const ctx = canvas.getContext('2d');
  const fillText = ctx.fillText;
  ctx.fillText = function (text, ...args) {
    if (text.startsWith('廢熱 ')) canvas.dataset.testPsuHeatLabel = text;
    return fillText.call(this, text, ...args);
  };
});
await hwPage.waitForFunction(() => document.querySelector('canvas')?.dataset.testPsuHeatLabel);
const beforePsu = await hwPage.evaluate(() => {
  const c = document.querySelector('[data-psu-heat]');
  return {
    heat: parseFloat(c?.getAttribute('data-psu-heat') || '0'),
    label: document.querySelector('canvas')?.dataset.testPsuHeatLabel,
    id: c?.getAttribute('data-psu-id') || '',
    loadW: parseFloat(c?.getAttribute('data-psu-load-w') || '0'),
    hashHasPsu: new URLSearchParams(location.hash.slice(1)).has('psu'),
    pill: document.querySelector('[data-hw-btn="psu"]')?.getAttribute('data-hw-current') || '',
  };
});
await hwPage.click('[data-hw-btn="psu"]');
await sleep(220);
const psuMenu = await hwPage.evaluate(() => {
  const m = document.querySelector('[data-hw-menu="psu"]');
  return {
    open: !!m,
    options: m ? [...m.querySelectorAll('[role="option"]')].map((b) => b.getAttribute('data-hw-option')) : [],
    selected: m?.querySelector('[role="option"][aria-selected="true"]')?.getAttribute('data-hw-option'),
    text: m ? (m.textContent || '').replace(/\s+/g, ' ').slice(0, 1500) : '',
  };
});
check(
  'PSU pill opens a 20-option listbox of power supplies with wattage / 80 PLUS rating / efficiency / length specs; the default Corsair RM850x (2024) is pre-selected',
  psuMenu.open &&
    psuMenu.options.length === 20 &&
    psuMenu.options.includes('bequiet_dark_power_13_1000w') &&
    psuMenu.selected === 'corsair_rm850x' &&
    /Corsair RM850x \(2024\)/.test(psuMenu.text) &&
    /850 W · 80 PLUS Gold · 90% · 160 mm/.test(psuMenu.text) &&
    /1000 W · 80 PLUS Titanium · 94%/.test(psuMenu.text),
  JSON.stringify({ n: psuMenu.options.length, selected: psuMenu.selected }),
);
await hwPage.screenshot({ path: path.join(OUT, 'hw-psu-dropdown.png') });
await hwPage.click('[data-hw-option="bequiet_dark_power_13_1000w"]');
await sleep(750);
const afterPsu = await hwPage.evaluate(() => {
  const c = document.querySelector('[data-psu-heat]');
  return {
    hashPsu: new URLSearchParams(location.hash.slice(1)).get('psu'),
    selPsu: document.querySelector('#sel-psu')?.value,
    pill: document.querySelector('[data-hw-btn="psu"]')?.getAttribute('data-hw-current') || '',
    pillText: (document.querySelector('[data-hw-btn="psu"]')?.textContent || '').replace(/\s+/g, ' ').trim(),
    heat: parseFloat(c?.getAttribute('data-psu-heat') || '0'),
    label: document.querySelector('canvas')?.dataset.testPsuHeatLabel,
    id: c?.getAttribute('data-psu-id') || '',
    loadW: parseFloat(c?.getAttribute('data-psu-load-w') || '0'),
    cardText: (c?.textContent || '').replace(/\s+/g, ' '),
    cardPsu: document.querySelector('[data-buy-link="psu"]')?.getAttribute('data-buy-id') || '',
  };
});
check(
  'choosing be quiet! Dark Power 13 1000W (94% Titanium) in the PSU dropdown writes psu=… to the hash, syncs #sel-psu, updates the pill & PSU purchase row, and lowers the ResultPanel waste-heat card (data-psu-heat / -id / -load-w: DC load unchanged, heat = DC × (1/0.94 − 1))',
  afterPsu.hashPsu === 'bequiet_dark_power_13_1000w' &&
    afterPsu.selPsu === 'bequiet_dark_power_13_1000w' &&
    afterPsu.pill === 'bequiet_dark_power_13_1000w' &&
    /Dark Power 13/.test(afterPsu.pillText) &&
    afterPsu.id === 'bequiet_dark_power_13_1000w' &&
    afterPsu.cardPsu === 'bequiet_dark_power_13_1000w' &&
    beforePsu.id === 'corsair_rm850x' &&
    beforePsu.pill === 'corsair_rm850x' &&
    !beforePsu.hashHasPsu &&
    Math.abs(afterPsu.loadW - beforePsu.loadW) < 0.2 &&
    beforePsu.loadW > 300 &&
    afterPsu.heat < beforePsu.heat - 15 &&
    Math.abs(afterPsu.heat - afterPsu.loadW * (1 / 0.94 - 1)) < 0.15 &&
    afterPsu.cardText.includes('94%'),
  JSON.stringify({
    before: beforePsu.heat,
    after: afterPsu.heat,
    loadW: afterPsu.loadW,
    hashPsu: afterPsu.hashPsu,
    buyPsu: afterPsu.cardPsu,
    card: afterPsu.cardText.slice(0, 150),
  }),
);
await hwPage.screenshot({ path: path.join(OUT, 'hw-psu-selected.png') });
await hwPage.evaluate(() => [...document.querySelectorAll('aside button')].find((b) => b.querySelector('span')?.textContent === '待機').click());
await sleep(400);
const idlePsu = await hwPage.evaluate(() => ({
  label: document.querySelector('canvas')?.dataset.testPsuHeatLabel,
  description: document.querySelector('canvas')?.getAttribute('aria-description'),
  heat: document.querySelector('[data-psu-heat]')?.getAttribute('data-psu-heat'),
}));
check(
  'the drawn PSU waste-heat label matches the results and updates on PSU and load changes',
  beforePsu.label === `廢熱 ${beforePsu.heat.toFixed(1)} W` &&
    afterPsu.label === `廢熱 ${afterPsu.heat.toFixed(1)} W` &&
    idlePsu.label === `廢熱 ${idlePsu.heat} W` &&
    idlePsu.description === idlePsu.label &&
    Number(idlePsu.heat) < afterPsu.heat,
  JSON.stringify({ before: beforePsu.label, after: afterPsu.label, idle: idlePsu.label }),
);
await hwPage.evaluate(() => [...document.querySelectorAll('aside button')].find((b) => b.querySelector('span')?.textContent === '打機').click());
// Back to the default PSU: psu= disappears from the hash.
await hwPage.click('[data-hw-btn="psu"]');
await sleep(180);
await hwPage.click('[data-hw-option="corsair_rm850x"]');
await sleep(550);
check(
  'choosing the default Corsair RM850x removes psu= from the share hash, syncs #sel-psu and restores the original waste-heat card',
  await hwPage.evaluate(() => {
    const c = document.querySelector('[data-psu-heat]');
    return !new URLSearchParams(location.hash.slice(1)).has('psu') && document.querySelector('#sel-psu')?.value === 'corsair_rm850x' && c?.getAttribute('data-psu-id') === 'corsair_rm850x' && document.querySelector('[data-buy-link="psu"]')?.getAttribute('data-buy-id') === 'corsair_rm850x';
  }),
);
await hwPage.evaluate(() => window.scrollTo(0, 0));
// Case / cooler / GPU dropdowns: 20 options each, cooler list grouped air (10) + AIO (10).
const ddCounts = {};
for (const key of ['case', 'cooler', 'gpu']) {
  await hwPage.click(`[data-hw-btn="${key}"]`);
  await sleep(180);
  ddCounts[key] = await hwPage.evaluate((k) => {
    const m = document.querySelector(`[data-hw-menu="${k}"]`);
    return { n: m ? m.querySelectorAll('[role="option"]').length : 0, text: m ? (m.textContent || '').replace(/\s+/g, ' ') : '' };
  }, key);
  await hwPage.keyboard.press('Escape');
  await sleep(140);
}
check(
  'case / cooler / GPU pills each open a 20-option listbox (coolers grouped into air ×10 and AIO ×10 with radiator size & TDP; case list starts with Antec C5, GPU list with RX 7600)',
  ddCounts.case.n === 20 &&
    ddCounts.cooler.n === 20 &&
    ddCounts.gpu.n === 20 &&
    /風冷.*\(10\)/.test(ddCounts.cooler.text) &&
    /水冷.*\(10\)/.test(ddCounts.cooler.text) &&
    ddCounts.case.text.indexOf('Antec Constellation Series C5') < ddCounts.case.text.indexOf('Lian Li O11 Vision Compact') &&
    ddCounts.gpu.text.indexOf('AMD Radeon RX 7600') < ddCounts.gpu.text.indexOf('NVIDIA GeForce RTX 5080'),
  JSON.stringify({ case: ddCounts.case.n, cooler: ddCounts.cooler.n, gpu: ddCounts.gpu.n }),
);
await hwPage.close();

console.log('\n=== 3. Edge case: Antec C5 ARGB + Noctua NH-D15 G2 ===');
await page.select('#sel-case', 'antec_c5_argb');
await sleep(320);
await page.select('#sel-cooler', 'noctua_nh_d15_g2');
await sleep(500);
await expandSidebarSections(page, ['cooling', 'diagnostics']);
text = await bodyText();
check('cooler height warning card shown', /Noctua NH-D15 G2.*高度 168 mm.*Antec Constellation Series C5 ARGB ATX.*160 mm.*8 mm/.test(text.replace(/\n/g, ' ')));
check('air-cooler direction section appears (not AIO mount)', text.includes('風冷風向控制') && !text.includes('水冷安裝控制'));
check('compat card styled as warning (amber border class)', await page.evaluate(() => !!document.querySelector('[role="alert"].border-amber-400\\/30')));
await page.screenshot({ path: path.join(OUT, 'desktop-antec-nh-d15.png') });

console.log('\n=== 4. Edge case: Fractal North + Arctic LF3 360 ===');
await page.select('#sel-case', 'fractal_design_north');
await sleep(350);
await page.select('#sel-cooler', 'arctic_lf3_360');
await sleep(500);
text = await bodyText();
const hashNorth = await hash();
check('AIO auto-mounted at front (hash aio=front)', hashNorth.includes('aio=front.x.70'));
check('top mount greyed-out with size reason', await page.evaluate(() => {
  const btn = [...document.querySelectorAll('button')].find((b) => (b.textContent || '').includes('頂部') && (b.textContent || '').includes('僅支援 240 mm'));
  return !!btn && btn.disabled === true;
}));
check('front mount selected with tight-fit badge', await page.evaluate(() => {
  const btn = [...document.querySelectorAll('[aria-label="冷排安裝位置"] button')].find((b) => (b.textContent || '').includes('前置'));
  return !!btn && btn.getAttribute('aria-pressed') === 'true' && (btn.textContent || '').includes('緊湊 · 僅餘 2 mm');
}));
check('bound hint lists front slots', /槽位 前上、前中、前下 會自動跟隨冷排聯動/.test(text));
check('tight-fit compatibility warning card shown', /冷排總厚 63 mm，「前置」上限 65 mm，僅餘 2 mm/.test(text));
await page.screenshot({ path: path.join(OUT, 'desktop-north-lf3.png') });

console.log('\n=== 5. Edge case: O11 Vision Compact glass-top mode ===');
await page.select('#sel-case', 'lian_li_o11_vision_compact');
await sleep(500);
check('returning to O11 remounts AIO to top', (await hash()).includes('aio=top.x.70'));
check('click 玻璃頂', await clickButtonByText('玻璃頂', true));
const hashGlass = await hash();
check('glass mode → hash glass=1 and AIO remounted to side', hashGlass.includes('glass=1') && hashGlass.includes('aio=side.x.70'));
text = await bodyText();
check('top mount disabled with glass reason', await page.evaluate(() => {
  const btn = [...document.querySelectorAll('button')].find((b) => (b.textContent || '').includes('頂部') && (b.textContent || '').includes('玻璃頂模式已停用'));
  return !!btn && btn.disabled === true;
}));
check('glass-top diagnostic shown', text.includes('玻璃頂模式已啟用：頂部風扇槽位停用'));
// Per-fan chips live behind the "Fine-tune fans" toggle (master bar only by default).
check('per-fan details are collapsed by default (master bar only)', (await page.evaluate(() => !document.querySelector('#fan-details-panel') && !!document.querySelector('[data-fan-master]') && !!document.querySelector('#all-fans-rpm'))));
await openFanDetails(page);
text = await bodyText();
check('top chips disabled (玻璃頂面板) once per-fan details are expanded', text.includes('上左') && text.includes('玻璃頂面板'));
await page.screenshot({ path: path.join(OUT, 'desktop-o11-glass.png') });
await sleep(200);

console.log('\n=== 6. Canvas interactions on default build ===');
await gotoFreshDefault(page);
await sleep(900);
// O11 aspect
const ASPECT_O11 = 447.5 / 446.4;
// 6a. left-click rear_2 (0.04, 0.50): none → intake 60%
await clickCanvas(0.04 * ASPECT_O11, 0.5, ASPECT_O11, 'left');
check('left-click rear_2 cycles none → intake 60%', (await getHashParam('fans')).includes('rear_2:i60'));
check('selected fan panel shows 後下 / 入風 / 60%', await page.evaluate(() => {
  const inputs = [...document.querySelectorAll('input[type=range]')];
  const sel = document.querySelector('#selected-fan-rpm');
  return !!sel && sel.value === '60' && /後下/.test(document.body.innerText);
}));
// left-click again → exhaust 60%
await clickCanvas(0.04 * ASPECT_O11, 0.5, ASPECT_O11, 'left');
check('left-click again → exhaust 60%', (await getHashParam('fans')).includes('rear_2:e60'));
// right-click rear_1 (0.04, 0.27): select only, state stays exhaust 70%
await clickCanvas(0.04 * ASPECT_O11, 0.27, ASPECT_O11, 'right');
check('right-click rear_1 selects without cycling (stays e70)', (await getHashParam('fans')).includes('rear_1:e70'));
text = await bodyText();
check('selected panel shows 後1 with speed slider', await page.evaluate(() => {
  const sel = document.querySelector('#selected-fan-rpm');
  return !!sel && sel.value === '70';
}));
// slider: 5 × ArrowLeft → 65%
await page.focus('#selected-fan-rpm');
for (let i = 0; i < 5; i++) await page.keyboard.press('ArrowLeft');
await sleep(360);
check('slider ArrowLeft ×5 lowers rear_1 to 65%', (await getHashParam('fans')).includes('rear_1:e65'));
// 6b. click bound AIO slot top_2 (0.49, 0.04): select + flip the linked radiator fan direction
await clickCanvas(0.49 * ASPECT_O11, 0.04, ASPECT_O11, 'left');
check(
  'clicking radiator fan top_2 on the canvas selects it & flips the radiator direction exhaust → intake',
  (await getHashParam('aio')) === 'top.i.70' && (await getHashParam('fans')).includes('top_2:e65'),
  `aio=${await getHashParam('aio')}`,
);
text = await bodyText();
check('selected panel shows 跟隨水冷排 linked note', text.includes('跟隨水冷排') && text.includes('冷排聯動轉速'));
check(
  'selected radiator panel exposes exhaust/intake direction buttons with intake active',
  await page.evaluate(() => {
    const panel = document.querySelector('[data-selected-fan="top_2"]');
    if (!panel) return false;
    const pressed = [...panel.querySelectorAll('[data-aio-direction]')].map((b) => `${b.getAttribute('data-aio-direction')}:${b.getAttribute('aria-pressed')}`);
    return pressed.includes('exhaust:false') && pressed.includes('intake:true');
  }),
);
// Selected-panel direction button: exhaust → back to top.x.70
await page.evaluate(() => document.querySelector('[data-selected-fan="top_2"] [data-aio-direction="exhaust"]')?.click());
await sleep(360);
check('selected-panel exhaust button switches the radiator back to exhaust (top.x.70)', (await getHashParam('aio')) === 'top.x.70');
await page.focus('#selected-fan-rpm');
for (let i = 0; i < 2; i++) await page.keyboard.press('ArrowRight');
await sleep(360);
check('linked slider ArrowRight ×2 → AIO 72%', (await getHashParam('aio')) === 'top.x.72');
// Selected-panel intake button + ConfigPanel direction buttons stay in sync
await page.evaluate(() => document.querySelector('[data-selected-fan="top_2"] [data-aio-direction="intake"]')?.click());
await sleep(360);
check(
  'selected-panel intake button → radiator intake at 72% and both direction controls agree',
  (await getHashParam('aio')) === 'top.i.72' &&
    (await page.evaluate(
      () =>
        [...document.querySelectorAll('button[aria-pressed]')].filter((b) => /排熱|吸冷/.test(b.textContent || '')).filter((b) => b.getAttribute('aria-pressed') === 'true').length === 2,
    )),
  `aio=${await getHashParam('aio')}`,
);
// Clicking the radiator fan on the canvas again flips intake → exhaust
await clickCanvas(0.49 * ASPECT_O11, 0.04, ASPECT_O11, 'left');
check('clicking the radiator fan on the canvas again flips intake → exhaust (top.x.72)', (await getHashParam('aio')) === 'top.x.72');

// 6b2. Drag the AIO radiator (top → bottom → side → top) between legal mount zones
const dragCanvas = async (from, to, aspect, holdCheck) => {
  const p0 = await canvasPoint(from[0], from[1], aspect);
  const p1 = await canvasPoint(to[0], to[1], aspect);
  await page.evaluate(() => window.scrollTo(0, 0));
  await sleep(120);
  await page.mouse.move(p0.x, p0.y);
  await sleep(80);
  await page.mouse.down();
  await page.mouse.move(p1.x, p1.y, { steps: 14 });
  await sleep(180);
  const held = holdCheck ? await holdCheck() : null;
  await page.mouse.up();
  await sleep(420);
  return held;
};
const topPt = [0.49 * ASPECT_O11, 0.04];
const botPt = [0.49 * ASPECT_O11, 0.95];
const sidePt = [0.8 * ASPECT_O11, 0.5];
await page.evaluate(() => window.scrollTo(0, 0));
await sleep(120);
const topPx = await canvasPoint(topPt[0], topPt[1], ASPECT_O11);
await page.mouse.move(topPx.x, topPx.y);
await sleep(120);
check(
  'hovering the radiator fan shows the grab cursor (drag affordance)',
  (await page.evaluate(() => document.querySelector('canvas')?.style.cursor || '')) === 'grab',
  await page.evaluate(() => document.querySelector('canvas')?.style.cursor || ''),
);
const midDrag = await dragCanvas(topPt, botPt, ASPECT_O11, () =>
  page.evaluate(() => ({
    dragging: document.querySelector('canvas')?.getAttribute('data-dragging-radiator') || '',
    target: document.querySelector('canvas')?.getAttribute('data-drag-target') || '',
    cursor: document.querySelector('canvas')?.style.cursor || '',
  })),
);
check(
  'dragging highlights legal mount zones, tracks the drop target (bottom) and shows the grabbing cursor',
  midDrag && midDrag.dragging === '1' && midDrag.target === 'bottom' && midDrag.cursor === 'grabbing',
  JSON.stringify(midDrag),
);
check(
  'dropping the radiator on the bottom mount moves it (hash aio=bottom.x.72) without flipping its direction',
  (await getHashParam('aio')) === 'bottom.x.72',
  `aio=${await getHashParam('aio')}`,
);
check(
  'mount button in the config panel follows the drag (bottom selected)',
  await page.evaluate(() => {
    const btn = [...document.querySelectorAll('[aria-label="冷排安裝位置"] button[aria-pressed="true"]')][0];
    return !!btn && (btn.textContent || '').includes('底部');
  }),
);
await dragCanvas(botPt, sidePt, ASPECT_O11);
check('dragging bottom → side moves the radiator again (aio=side.x.72)', (await getHashParam('aio')) === 'side.x.72', `aio=${await getHashParam('aio')}`);
await dragCanvas(sidePt, topPt, ASPECT_O11);
check('dragging side → top returns the radiator to the top mount (aio=top.x.72)', (await getHashParam('aio')) === 'top.x.72', `aio=${await getHashParam('aio')}`);
await dragCanvas(topPt, [0.45 * ASPECT_O11, 0.45], ASPECT_O11);
check('dropping the radiator in the middle of the case (no mount zone) cancels the move', (await getHashParam('aio')) === 'top.x.72', `aio=${await getHashParam('aio')}`);
await page.screenshot({ path: path.join(OUT, 'desktop-after-radiator-drag.png') });

// 6b3. Master fan bar: one slider sets every fan; per-fan fine-tuning sits behind the toggle
const detailsBefore = await page.evaluate(() => ({
  open: !!document.querySelector('#fan-details-panel'),
  expanded: document.querySelector('[data-fan-details-toggle]')?.getAttribute('aria-expanded'),
}));
check('per-fan details auto-open after selecting fans on the canvas (aria-expanded=true)', detailsBefore.open && detailsBefore.expanded === 'true', JSON.stringify(detailsBefore));
await page.click('[data-fan-details-toggle]');
await sleep(280);
check(
  'toggle collapses the per-fan controls (panel removed, aria-expanded=false)',
  await page.evaluate(() => !document.querySelector('#fan-details-panel') && document.querySelector('[data-fan-details-toggle]')?.getAttribute('aria-expanded') === 'false'),
);
const masterBefore = await page.evaluate(() => ({
  value: document.querySelector('#all-fans-rpm')?.value,
  mixed: document.querySelector('[data-fan-master]')?.getAttribute('data-all-fans-mixed'),
  label: document.querySelector('[data-all-fans-value]')?.textContent,
}));
check(
  'master bar averages the mixed fan speeds and shows the mixed badge',
  masterBefore.mixed === '1' && Number(masterBefore.value) === 69 && masterBefore.label === '69%',
  JSON.stringify(masterBefore),
);
await setRangeValue(page, '#all-fans-rpm', 80);
const master80 = await page.evaluate(() => ({
  value: document.querySelector('#all-fans-rpm')?.value,
  mixed: document.querySelector('[data-fan-master]')?.getAttribute('data-all-fans-mixed'),
  aio: new URLSearchParams(location.hash.slice(1)).get('aio'),
  fans: new URLSearchParams(location.hash.slice(1)).get('fans') || '',
}));
check(
  'moving the master bar sets every fan (case fans + radiator) to 80% in one go',
  master80.mixed === '0' &&
    master80.aio === 'top.x.80' &&
    ['top_1:e80', 'top_2:e80', 'top_3:e80', 'side_1:i80', 'side_2:i80', 'side_3:i80', 'bot_1:i80', 'bot_2:i80', 'bot_3:i80', 'rear_1:e80', 'rear_2:e80'].every((x) => master80.fans.includes(x)),
  JSON.stringify({ aio: master80.aio, mixed: master80.mixed }),
);
// Expand the per-fan details via the toggle button, pick one fan and lower only its speed.
await page.click('[data-fan-details-toggle]');
await sleep(280);
check(
  'toggle expands the per-fan chips & tune panel again',
  await page.evaluate(() => !!document.querySelector('#fan-details-panel') && document.querySelectorAll('#fan-details-panel button').length > 8),
);
await clickCanvas(0.04 * ASPECT_O11, 0.27, ASPECT_O11, 'right'); // right-click rear_1 (exhaust 80%) selects it
check('selecting a single fan shows its own speed slider at 80%', await page.evaluate(() => document.querySelector('#selected-fan-rpm')?.value === '80'));
await page.focus('#selected-fan-rpm');
for (let i = 0; i < 5; i++) await page.keyboard.press('ArrowLeft');
await sleep(380);
const afterOne = await page.evaluate(() => ({
  mixed: document.querySelector('[data-fan-master]')?.getAttribute('data-all-fans-mixed'),
  value: document.querySelector('#all-fans-rpm')?.value,
  aio: new URLSearchParams(location.hash.slice(1)).get('aio'),
  fans: new URLSearchParams(location.hash.slice(1)).get('fans') || '',
}));
check(
  'lowering one fan (rear_1 80→75%) leaves the others at 80% and the master bar switches to mixed (avg 79%)',
  afterOne.mixed === '1' &&
    afterOne.value === '79' &&
    afterOne.aio === 'top.x.80' &&
    afterOne.fans.includes('rear_1:e75') &&
    afterOne.fans.includes('side_1:i80') &&
    afterOne.fans.includes('top_1:e80'),
  JSON.stringify({ mixed: afterOne.mixed, value: afterOne.value }),
);
await page.screenshot({ path: path.join(OUT, 'desktop-master-fan-bar.png') });
// PCIe routes and wall spacing persist across reloads.
await page.select('[data-route]', 'blower');
await page.focus('[data-gap]');
await page.keyboard.press('Home');
await page.waitForFunction(()=>location.hash.includes('gap=20') && location.hash.includes('route=blower'));
await page.reload();
await page.waitForSelector('[data-local-heat]');
check('rear settings survive reload and show PCIe analysis',await page.evaluate(()=>
  document.querySelector('[data-gap]').value==='20' && document.querySelector('[data-route]').value==='blower' &&
  document.querySelector('[data-bracket]').textContent.includes('PCIe')));
await page.select('[data-route]', 'auto');
await page.$eval('[data-gap]',el=>{Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(el,'300');el.dispatchEvent(new Event('input',{bubbles:true}))});
await page.waitForFunction(()=>!location.hash.includes('gap=')&&!location.hash.includes('route='));
// 6c. air cooler click flips direction (North + NH-D15 G2)
await page.select('#sel-case', 'fractal_design_north');
await sleep(350);
await page.select('#sel-cooler', 'noctua_nh_d15_g2');
await sleep(450);
check('air cooler default direction r2l', (await getHashParam('dir')) === 'r2l');
const ASPECT_NORTH = 447 / 469;
// cooler rect center: x = socket.x = 0.35 (fraction of depth) → sim sx = 0.35 * aspect; y ≈ 0.38 - h*0.56 + h/2 where h = 168/469
const hN = 168 / 469;
const cyN = 0.32 - hN * 0.56 + hN / 2;
await clickCanvas(0.35 * ASPECT_NORTH, cyN, ASPECT_NORTH, 'left');
check('clicking cooler tower flips direction → l2r', (await getHashParam('dir')) === 'l2r');
await expandSidebarSections(page, ['diagnostics']);
text = await bodyText();
check('L→R reports competing rear exhaust and no false fresh supply', !!await page.$('[data-competition]') && !text.includes('吸機尾冷風，CPU 進氣接近室溫') && text.includes('與風冷「左→右」排風正面對沖'));
await page.screenshot({ path: path.join(OUT, 'desktop-north-air-l2r.png') });

console.log('\n=== 7. Vector overlay + heatmap toggles ===');
check('click 氣流向量', await clickButtonByText('氣流向量', true));
check('click 熱力圖 (toggle off)', await clickButtonByText('熱力圖', true));
await sleep(300);
const canvasEl = await page.$('canvas');
await canvasEl.screenshot({ path: path.join(OUT, 'canvas-north-vectors-noheat.png') });
check('toggle heatmap back on', await clickButtonByText('熱力圖', true));
const resetControl='.view-tools button[aria-label="重設為機箱預設風扇"]';
check('reset fans button has accessible name',await page.$eval(resetControl,b=>!!b.offsetWidth));
await page.click(resetControl);
await sleep(220);
text = await bodyText();
check('reset toast shown & air direction kept', text.includes('已重設為此機箱的預設風扇'));

console.log('\n=== 8. Share URL restore & reload persistence ===');
const customHash = 'v=1&case=antec_c5_argb&cpu=intel_i9_14900k&gpu=rtx_5090&cooler=noctua_nh_d15_g2&amb=30&load=stress&glass=0&dir=l2r&fans=side_1%3Ai80%2Cside_2%3Ai80%2Cside_3%3Ai0%2Cbot_1%3Ai80%2Cbot_2%3Ai80%2Cbot_3%3Ai80%2Crear_1%3Ae90%2Crear_2%3An0%2Ctop_1%3An0%2Ctop_2%3An0%2Ctop_3%3An0';
await page.goto(`${BASE}#${customHash}`, { waitUntil: 'domcontentloaded' });
await sleep(1000);
text = await bodyText();
check('share URL restores hardware & environment', await page.evaluate(() => document.querySelector('#sel-case').value === 'antec_c5_argb' && document.querySelector('#sel-cpu').value === 'intel_i9_14900k' && document.querySelector('#sel-gpu').value === 'rtx_5090' && document.querySelector('#sel-cooler').value === 'noctua_nh_d15_g2'));
check('share URL restores ambient 30°C & stress load', text.includes('30°C') && text.includes('雙烤滿載'));
check('share URL restores air direction l2r', (await getHashParam('dir')) === 'l2r');
await openFanDetails(page);
const fanChips = await page.evaluate(() => [...document.querySelectorAll('button')].map((b) => (b.textContent || '').replace(/\s+/g, ' ').trim()).filter((t) => /%|—|玻璃/.test(t) && t.length < 30));
check(
  'fan chips reflect 80% intakes / 90% rear exhaust / 0% zero-rpm intake / no-fan —',
  fanChips.some((t) => t.includes('右中') && t.includes('80%')) &&
    fanChips.some((t) => t.includes('後1') && t.includes('90%')) &&
    fanChips.some((t) => t.includes('右下') && t.includes('0%')) &&
    fanChips.some((t) => t.includes('上左') && t.includes('—')),
  fanChips.join(' | '),
);
await page.screenshot({ path: path.join(OUT, 'desktop-antec-share.png') });
await page.reload({ waitUntil: 'domcontentloaded' });
await sleep(900);
check('reload keeps shared config', (await page.evaluate(() => document.querySelector('#sel-case').value)) === 'antec_c5_argb' && (await getHashParam('amb')) === '30');
// tampered URL should still boot
await page.goto(`${BASE}#v=1&case=bad&cooler=bad&amb=999&load=warp&fans=ghost:e50,rear_1:i400`, { waitUntil: 'domcontentloaded' });
await sleep(800);
text = await bodyText();
check('tampered share URL boots sanitized build (no crash)', text.includes('PC 機箱風道與溫度模擬器') && (await page.evaluate(() => document.querySelector('#sel-case').value)) === 'lian_li_o11_vision_compact');

console.log('\n=== 9. Export diagnostic PNG ===');
async function grabExportBlob() {
  return await page.evaluate(async () => {
    const b = window.__lastExportBlob;
    if (!b) return null;
    const buf = new Uint8Array(await b.arrayBuffer());
    let s = '';
    const chunk = 0x8000;
    for (let i = 0; i < buf.length; i += chunk) s += String.fromCharCode.apply(null, buf.subarray(i, i + chunk));
    return { b64: btoa(s), type: b.type, size: b.size, names: window.__exportNames || [] };
  });
}
async function waitForExport(timeoutPolls = 80) {
  let blob = null;
  for (let i = 0; i < timeoutPolls && !blob; i++) {
    await sleep(250);
    blob = await grabExportBlob();
  }
  return blob;
}
await page.evaluate(() => window.scrollTo(0, 0));
await page.click('header button.btn-primary');
const tExport = Date.now();
const blob1 = await waitForExport();
check(
  'export produced PNG blob via toBlob',
  !!blob1 && blob1.type === 'image/png' && blob1.size > 50000,
  blob1 ? `${(blob1.size / 1024).toFixed(0)} KB in ${((Date.now() - tExport) / 1000).toFixed(1)}s` : 'timeout',
);
if (blob1) {
  const buf = Buffer.from(blob1.b64, 'base64');
  fs.writeFileSync(path.join(OUT, 'export-card-default.png'), buf);
  const w = buf.readUInt32BE(16);
  const h = buf.readUInt32BE(20);
  const sig = buf.subarray(0, 8).toString('hex');
  check('exported PNG signature valid & 1600 px with fan roster', sig === '89504e470d0a1a0a' && w === 1600 && h>1044 && (h-1044)%30===0, `${w}×${h}, sig=${sig}`);
  check(
    'download anchor click uses meaningful filename',
    blob1.names.includes('pc-airflow-diagnostic-lian_li_o11_vision_compact.png'),
    JSON.stringify(blob1.names),
  );
}
text = await bodyText();
check('export toast visible after completion', text.includes('已匯出風道診斷圖'));

// Export card for a warning-heavy build (North + 5090 + air cooler R→L)
await page.goto(`${BASE}#v=1&case=fractal_design_north&cpu=intel_i9_14900k&gpu=rtx_5090&cooler=noctua_nh_d15_g2&amb=24&load=stress&glass=0&dir=r2l`, { waitUntil: 'domcontentloaded' });
await page.reload({ waitUntil: 'domcontentloaded' });
await sleep(1100);
check('warning build loaded from shared hash', (await page.evaluate(() => document.querySelector('#sel-case').value)) === 'fractal_design_north' && (await getHashParam('load')) === 'stress');
await page.evaluate(() => {
  window.scrollTo(0, 0);
  window.__lastExportBlob = null;
  window.__exportNames = [];
});
await page.click('header button.btn-primary');
const blob2 = await waitForExport();
check('warning-build card exported', !!blob2 && blob2.size > 50000, blob2 ? `${(blob2.size / 1024).toFixed(0)} KB` : 'timeout');
if (blob2) {
  fs.writeFileSync(path.join(OUT, 'export-card-warnings.png'), Buffer.from(blob2.b64, 'base64'));
  check('warning-build filename references Fractal North case id', blob2.names.includes('pc-airflow-diagnostic-fractal_design_north.png'), JSON.stringify(blob2.names));
}

console.log('\n=== 9b. New hardware options (20 per category) & no-mount AIO flow ===');
await gotoFreshDefault(page);
await sleep(900);
await expandSidebarSections(page, ['cooling', 'diagnostics']);
const optionCounts = await page.evaluate(() => ({
  cases: document.querySelectorAll('#sel-case option').length,
  cpus: document.querySelectorAll('#sel-cpu option').length,
  gpus: document.querySelectorAll('#sel-gpu option').length,
  coolers: document.querySelectorAll('#sel-cooler option').length,
  fans: document.querySelectorAll('#sel-fan option').length,
  psus: document.querySelectorAll('#sel-psu option').length,
  groups: [...document.querySelectorAll('#sel-cooler optgroup')].map((g) => g.querySelectorAll('option').length),
}));
check(
  'hidden #sel-* mirror controls still offer 20 options per category (cooler groups: 10 air + 10 AIO; fan select: case default + 20 fans; PSU select: 20 PSUs)',
  optionCounts.cases === 20 && optionCounts.cpus === 20 && optionCounts.gpus === 20 && optionCounts.coolers === 20 && optionCounts.fans === 21 && optionCounts.psus === 20 && JSON.stringify(optionCounts.groups) === JSON.stringify([10, 10]),
  JSON.stringify(optionCounts),
);
// ASUS Prime AP201 + RTX 5090 → red GPU length danger
await page.select('#sel-case', 'asus_prime_ap201');
await sleep(350);
await page.select('#sel-gpu', 'rtx_5090');
await sleep(500);
text = await bodyText();
check(
  'AP201 + RTX 5090 → red GPU length danger card (355 > 338, +17 mm)',
  /RTX 5090.*長度 355 mm.*ASUS Prime AP201.*338 mm.*17 mm/.test(text.replace(/\n/g, ' ')) &&
    (await page.evaluate(() => !!document.querySelector('[role="alert"].border-red-400\\/35'))),
);
await page.screenshot({ path: path.join(OUT, 'desktop-ap201-5090.png') });
// LF3 420 on AP201 → no compatible mount anywhere → greyed + red card + diagnostic
await page.select('#sel-cooler', 'arctic_lf3_420');
await sleep(550);
text = await bodyText();
check(
  'LF3 420 on AP201 → greyed mounts + no-mount note + red compat card',
  text.includes('此機箱沒有支援此冷排尺寸的安裝位') &&
    /Arctic Liquid Freezer III 420 的 420 mm 冷排尺寸超出 ASUS Prime AP201 所有冷排安裝位的支援範圍/.test(text.replace(/\n/g, ' ')),
);
check(
  'LF3 420 no-mount: hash has no aio zone and every mount button is disabled',
  (await getHashParam('aio')) === null &&
    (await page.evaluate(() => {
      const btns = [...document.querySelectorAll('button')].filter((b) => (b.textContent || '').includes('尺寸不支援'));
      return btns.length > 0 && btns.every((b) => b.disabled);
    })),
);
await page.screenshot({ path: path.join(OUT, 'desktop-no-mount.png') });
// EVO XL + LF3 420 → top mount exists and binds top_1..3
await page.select('#sel-case', 'lian_li_o11_dynamic_evo_xl');
await sleep(550);
text = await bodyText();
check(
  'EVO XL + LF3 420 → top mount available, bound & no-mount card gone',
  (await getHashParam('aio')) === 'top.x.70' && text.includes('槽位 上左、上中、上右 會自動跟隨冷排聯動') && !text.includes('所有冷排安裝位的支援範圍'),
);
await page.screenshot({ path: path.join(OUT, 'desktop-evo-xl.png') });

console.log('\n=== 9c. Alphabetical sorting, dust estimate & fan advisor UI ===');
await gotoFreshDefault(page);
await sleep(1000);
const firstOptions = await page.evaluate(() => {
  const groups = [...document.querySelectorAll('#sel-cooler optgroup')];
  return {
    case: document.querySelector('#sel-case option')?.textContent || '',
    cpu: document.querySelector('#sel-cpu option')?.textContent || '',
    gpu: document.querySelector('#sel-gpu option')?.textContent || '',
    air: groups[0]?.querySelector('option')?.textContent || '',
    aioLast: groups[1]?.querySelector('option:last-child')?.textContent || '',
  };
});
check(
  'dropdowns sorted A→Z (first entries per category & AIO group tail)',
  firstOptions.case.startsWith('Antec Constellation Series C5') &&
    firstOptions.cpu.startsWith('AMD Ryzen 5 7600X') &&
    firstOptions.gpu.startsWith('AMD Radeon RX 7600') &&
    firstOptions.air.startsWith('be quiet! Dark Rock Elite') &&
    firstOptions.aioLast.startsWith('Thermaltake TH360'),
  JSON.stringify(firstOptions),
);
await expandSidebarSections(page, ['airflow', 'power', 'diagnostics', 'advice']);
text = await bodyText();
check('dust estimate shown for default positive-pressure build (低 · 8/100)', text.includes('入塵量估算') && text.includes('低 · 8/100'));
check('RAM temperature tile shown with estimate (28°C)', text.includes('記憶體（預估）') && text.includes('28°C'));
const advisorButtons = await page.evaluate(() => [...document.querySelectorAll('section button')].filter((b) => (b.textContent || '').trim() === '套用').length);
check('advisor offers at least 3 recommended configurations to choose from', advisorButtons >= 3 && advisorButtons <= 6, `${advisorButtons} apply buttons`);
check('zone air temperatures & heat retention (0%, cleared) shown for default build', text.includes('分區氣溫升幅') && text.includes('CPU 區') && text.includes('GPU 區') && text.includes('熱滯留／循環率') && text.includes('熱空氣正常排出'));
check('fan setup advisor shows suggestions with predicted deltas & apply buttons', text.includes('風扇配置建議') && text.includes('套用') && /▼\d/.test(text));
await page.waitForSelector('[data-local-heat]', { timeout: 20000 });
check('CFD intake correction reaches the localised results panel', (await bodyText()).includes('局部 CFD'));
const adviceBefore=page.url();
const appliedAdvice = await page.evaluate(() => {
  const sec = [...document.querySelectorAll('section')].find((s) => (s.textContent || '').includes('風扇配置建議'));
  if (!sec) return false;
  const btn = sec.querySelector('button[data-advice-id]');
  if (!btn) return false;
  btn.click();
  return true;
});
await sleep(500);
check(
  'apply suggested layout updates the shared configuration and shows a toast',
  appliedAdvice && page.url()!==adviceBefore && (await bodyText()).includes('已套用建議風扇配置'),
  `aio=${await getHashParam('aio')}`,
);
await gotoFreshDefault(page);
await page.waitForSelector('[data-aio-mode=intake]');
await expandSidebarSections(page, ['airflow','diagnostics']);
await page.$eval('[data-aio-mode=intake]',b=>b.click());
await page.waitForFunction(() => location.hash.includes('top.i.70') && document.body.innerText.includes('頂部入風 +21%'), { timeout: 4000 }).catch(() => undefined);
text = await bodyText();
check(
  'after top-intake: heat retention ≈ 21% with top-down chip, warning & zone temps visible',
  (await getHashParam('aio'))==='top.i.70' && text.includes('頂部入風 +21%') && text.includes('頂部入風扇將上升嘅熱空氣壓返落機箱') && text.includes('分區氣溫升幅'),
  JSON.stringify({aio:await getHashParam('aio'),warn:text.includes('頂部入風扇將上升嘅熱空氣壓返落機箱'),zone:text.includes('分區氣溫升幅')})+text.slice(text.indexOf('頂部入風') >= 0 ? text.indexOf('頂部入風') : 0, (text.indexOf('頂部入風') >= 0 ? text.indexOf('頂部入風') : 0) + 120),
);
await page.screenshot({ path: path.join(OUT, 'desktop-advisor.png') });

console.log('\n=== 10. Visual gallery of special case layouts (canvas only) ===');
const gallery = [
  { name: 'hyte-y70-vertical', caseId: 'hyte_y70', cooler: 'noctua_nh_d15_g2', gpu: 'rtx_5090', cpu: 'amd_9800x3d', hash: '' },
  { name: 'a3-matx', caseId: 'lian_li_a3_matx', cooler: 'arctic_lf3_240', gpu: 'rtx_5070', cpu: 'amd_9700x', hash: '' },
  { name: 'nzxt-h6-flow', caseId: 'nzxt_h6_flow', cooler: 'nzxt_kraken_elite_360', gpu: 'rx_9070_xt', cpu: 'amd_9800x3d', hash: '' },
  { name: 'lancool-217', caseId: 'lian_li_lancool_217', cooler: 'thermalright_ps120_se', gpu: 'rtx_5070_ti', cpu: 'amd_7800x3d', hash: '' },
  { name: 'corsair-3500x', caseId: 'corsair_3500x', cooler: 'lian_li_hydroshift_360', gpu: 'rtx_5080', cpu: 'intel_ultra9_285k', hash: '' },
  { name: 'phanteks-xt-pro', caseId: 'phanteks_xt_pro_ultra', cooler: 'bequiet_dark_rock_pro_5', gpu: 'rtx_5060_ti_16g', cpu: 'amd_9600x', hash: '' },
  { name: 'montech-king-95', caseId: 'montech_king_95_pro', cooler: 'corsair_titan_360_rx', gpu: 'rx_9070', cpu: 'intel_i9_14900k', hash: '' },
  { name: 'o11-evo-xl-lf420', caseId: 'lian_li_o11_dynamic_evo_xl', cooler: 'arctic_lf3_420', gpu: 'rtx_5080', cpu: 'amd_9950x', hash: '' },
  { name: 'ap201-nhd15', caseId: 'asus_prime_ap201', cooler: 'noctua_nh_d15', gpu: 'rtx_5070', cpu: 'amd_7600x', hash: '' },
  { name: 'corsair-6500x', caseId: 'corsair_6500x', cooler: 'corsair_nautilus_360_rs', gpu: 'rx_7800_xt', cpu: 'amd_7950x3d', hash: '' },
  { name: 'lancool-216', caseId: 'lian_li_lancool_216', cooler: 'thermalright_ps120_evo', gpu: 'rtx_4070_ti_super', cpu: 'intel_i5_14600k', hash: '' },
  { name: 'td500-elite', caseId: 'coolermaster_td500_mesh_v2', cooler: 'bequiet_dark_rock_elite', gpu: 'rtx_4070', cpu: 'intel_i7_14700k', hash: '' },
];
for (const g of gallery) {
  // Start every gallery render from a clean default build (auto-save would otherwise restore the previous entry).
  await page.evaluate((key) => { try { localStorage.removeItem(key); } catch { /* ignore */ } }, CONFIG_KEY);
  await page.goto(BASE, { waitUntil: 'domcontentloaded' });
  await sleep(600);
  await page.select('#sel-case', g.caseId);
  await sleep(320);
  await page.select('#sel-cpu', g.cpu);
  await page.select('#sel-cooler', g.cooler);
  await page.select('#sel-gpu', g.gpu);
  await sleep(650);
  const el = await page.$('canvas');
  await el.screenshot({ path: path.join(OUT, `canvas-${g.name}.png`) });
  const dims = await el.evaluate((c) => ({ w: c.width, h: c.height }));
  check(`gallery ${g.name} rendered`, dims.w > 300 && dims.h > 200, `${dims.w}×${dims.h}px backing`);
  const errNow = errors.length;
  if (errNow) console.log('   errors so far:', errors);
}

console.log('\n=== 11. Laptop viewport 1366×768 ===');
const page1366 = await newPage({ width: 1366, height: 768, deviceScaleFactor: 1 });
await page1366.goto(BASE, { waitUntil: 'domcontentloaded' });
await page1366.waitForSelector('canvas');
await sleep(1300);
const gridCols = await page1366.evaluate(() => {
  const grid = document.querySelector('main > div.grid');
  return grid ? getComputedStyle(grid).gridTemplateColumns : 'none';
});
check('1366×768 uses three-column desktop layout', gridCols.split(' ').length === 3, gridCols);
const overflow1366 = await page1366.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
check('no horizontal overflow at 1366×768', overflow1366 <= 0, `overflow=${overflow1366}px`);
await page1366.screenshot({ path: path.join(OUT, 'desktop-1366.png') });
await page1366.close();

console.log('\n=== 12. Mobile 390×844 (canvas + tabbed panels) ===');
const mobile = await newPage({ width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
await mobile.goto(BASE, { waitUntil: 'domcontentloaded' });
await mobile.waitForSelector('canvas');
await sleep(1200);
const mMetrics = await mobile.evaluate(() => ({ innerW: innerWidth, scrollW: document.documentElement.scrollWidth, scrollH: document.documentElement.scrollHeight, tabs: [...document.querySelectorAll('button[data-tab]')].map((b) => b.textContent.trim()) }));
check('mobile: no horizontal overflow', mMetrics.scrollW <= mMetrics.innerW, JSON.stringify(mMetrics));
check('mobile: four bottom shortcuts present', mMetrics.tabs.length === 4);
const canvasBox = await mobile.evaluate(() => { const r = document.querySelector('canvas').getBoundingClientRect(); return { w: r.width, h: r.height, top: r.top }; });
check('mobile: canvas fits width & is reasonably tall', canvasBox.w > 300 && canvasBox.w <= 390 && canvasBox.h > 250, JSON.stringify(canvasBox));
await mobile.screenshot({ path: path.join(OUT, 'mobile-top.png') });
await mobile.evaluate(() => window.scrollTo(0, document.querySelector('canvas').getBoundingClientRect().height + 40));
await sleep(300);
await mobile.screenshot({ path: path.join(OUT, 'mobile-controls.png') });
await mobile.click('[data-tab=results]');
await sleep(500);
const mText = await mobile.evaluate(() => document.body.innerText);
check('mobile: results tab shows telemetry', mText.includes('即時數據與診斷') && mText.includes('CPU 封裝溫度'));
await mobile.waitForSelector('dialog[open] [data-sheet-close]');
await sleep(350);
await mobile.screenshot({ path: path.join(OUT, 'mobile-results.png') });
await mobile.click('dialog[open] [data-sheet-close]');
await mobile.click('[data-tab=config]');
await sleep(400);
const mobileConfigOk = await mobile.evaluate(() => document.querySelector('dialog[open] #sel-case')?.offsetWidth>0);
check('mobile: config tab shows hardware selects', mobileConfigOk);
await mobile.click('dialog[open] [data-sheet-close]');
await mobile.evaluate(()=>window.scrollTo(0,0));
await mobile.tap('[data-display]');
await mobile.waitForSelector('dialog[open] [data-quality]');
check('mobile simple mode with display preferences',await mobile.evaluate(()=>
  document.querySelector('.sim-panel').dataset.pro==='false'&&document.querySelector('[data-quality]').options.length===5));
await mobile.tap('dialog[open] [data-sheet-close]');
await mobile.tap('[data-slot-fan]');
await mobile.waitForSelector('dialog[open] .slot-editor');
check('mobile slot editor provides model, direction, speed and temperature summary',await mobile.evaluate(()=>
  !!document.querySelector('dialog[open] .sheet-title small')&&!!document.querySelector('.slot-editor select')
  &&!!document.querySelector('.slot-editor input[type=range]')&&document.querySelectorAll('.slot-editor .mode-switch button').length===3));
await mobile.tap('dialog[open] [data-sheet-close]');
await mobile.tap('[data-expand]');
await mobile.waitForSelector('[data-focus=true]');
check('focus view keeps diagram visible without overlay buttons',await mobile.evaluate(()=>
  !document.querySelector('[data-hw-btn],[data-slot-fan]')&&document.querySelector('canvas').getBoundingClientRect().bottom<=innerHeight));
await mobile.tap('[data-expand]');
await mobile.tap('[data-tab=optimize]');
await mobile.waitForSelector('dialog[open] [data-search]');
check('mobile optimizer reachable from dock',await mobile.$eval('dialog[open] [data-search]',el=>el.offsetHeight>=44));
await mobile.close();

console.log('\n=== 13. 2D CFD solver badge, lifecycle & CPU worker fallback ===');
async function waitForCfd(p, timeoutMs = 15000) {
  const t0 = Date.now();
  while (Date.now() - t0 < timeoutMs) {
    const s = await p.evaluate(() => {
      const el = document.querySelector('[data-cfd-backend]');
      return el ? { backend: el.getAttribute('data-cfd-backend'), text: (el.textContent || '').replace(/\s+/g, ' ').trim(), title: el.getAttribute('title') || '' } : null;
    });
    if (s && (s.backend === 'webgpu' || s.backend === 'cpu')) return s;
    await sleep(250);
  }
  return await p.evaluate(() => {
    const el = document.querySelector('[data-cfd-backend]');
    return el ? { backend: el.getAttribute('data-cfd-backend'), text: (el.textContent || '').replace(/\s+/g, ' ').trim(), title: el.getAttribute('title') || '' } : null;
  });
}
const cfdPage = await newPage({ width: 1600, height: 1000, deviceScaleFactor: 1 });
await gotoFreshDefault(cfdPage);
await cfdPage.waitForSelector('canvas');
const st1 = await waitForCfd(cfdPage);
check('CFD badge resolves to a real solver backend (WebGPU or CPU worker) with a grid size', !!st1 && (st1.backend === 'webgpu' || st1.backend === 'cpu') && /CFD 2D.*\d+×\d+/.test(st1.text), JSON.stringify(st1));
const dims = st1 ? st1.text.match(/(\d+)×(\d+)/) : null;
check(
  'solver grid matches backend: 180 total rows (case + exterior halo) on WebGPU / 92 on the CPU worker',
  !!dims && Number(dims[2]) === (st1 && st1.backend === 'webgpu' ? 180 : 92) && Number(dims[1]) >= Number(dims[2]) - 6,
  dims ? dims[0] : 'n/a',
);
check('badge tooltip explains 2D Lattice-Boltzmann CFD & automatic fallback', !!st1 && /Lattice-Boltzmann/.test(st1.title) && /2D/.test(st1.title));
await sleep(3200);
await cfdPage.screenshot({ path: path.join(OUT, 'cfd-active.png') });
// Exterior halo: the CFD heat overlay must paint warm exhaust plume pixels in the gap ABOVE the case
// (between the HUD and the case top) — impossible when the CFD domain is interior-only.
const scanCfdHalo = () =>
  cfdPage.evaluate(() => {
    const c = document.querySelector('canvas');
    const ctx = c?.getContext('2d');
    if (!c || !ctx) return { warm: -1, bright: -1 };
    const rect = c.getBoundingClientRect();
    const dpr = rect.width > 0 ? c.width / rect.width : 1;
    const cssW = c.width / dpr;
    const cssH = c.height / dpr;
    const pad = Math.max(22,Math.ceil(c.clientWidth*.12/(447.5/446.4+.24)));
    const caseH = (cssW - pad * 2) / (447.5 / 446.4);
    const caseY = cssH - pad - caseH;
    const y0 = Math.round(54 * dpr);
    const y1 = Math.round((caseY - 2) * dpr);
    const img = ctx.getImageData(0, y0, c.width, Math.max(1, y1 - y0)).data;
    let warm = 0;
    let bright = 0;
    for (let i = 0; i < img.length; i += 4) {
      const r = img[i];
      const g = img[i + 1];
      const b = img[i + 2];
      const a = img[i + 3];
      const lum = r + g + b;
      if (a > 40 && lum > 140) bright++;
      if (a > 40 && r > 85 && r > b + 25 && lum > 150) warm++;
    }
    return { warm, bright };
  });
// The plume builds up over a few CFD frames — poll briefly so the check is not sensitive to frame timing.
let haloOn = await scanCfdHalo();
for (let i = 0; i < 10 && !(haloOn.warm > 50 && haloOn.bright > 1200); i++) {
  await sleep(450);
  haloOn = await scanCfdHalo();
}
check(
  'CFD exterior halo: hot exhaust plume is painted OUTSIDE the case (warm pixels in the gap between HUD and case top)',
  haloOn.warm > 50 && haloOn.bright > 1200,
  JSON.stringify(haloOn),
);
// Count actual heat texture draws independently of the live exterior tracers.
await cfdPage.evaluate(()=>{
 const c=document.querySelector('canvas');
 const ctx=c.getContext('2d');
 const draw=ctx.drawImage.bind(ctx);
 const clear=ctx.clearRect.bind(ctx);
 window.layers={heat:0,frames:0};
 ctx.drawImage=(img,...args)=>{
   if(img instanceof HTMLCanvasElement)window.layers.heat++;
   return draw(img,...args);
 };
 ctx.clearRect=(...args)=>{window.layers.frames++;return clear(...args)};
});
await cfdPage.waitForFunction(()=>window.layers.heat>1);
await cfdPage.evaluate(() => {
  const b = [...document.querySelectorAll('button')].find((x) => /熱力圖|Heatmap/.test((x.textContent || '').trim()));
  b?.click();
});
await sleep(700);
const haloOff = await scanCfdHalo();
check(
  'heatmap stops drawing its texture while the exterior tracers keep rendering',
  await cfdPage.evaluate(async()=>{
    const {heat,frames}=window.layers;
    for(let i=0;i<8;i++)await new Promise(requestAnimationFrame);
    return window.layers.frames>frames && window.layers.heat===heat;
  }) && haloOff.bright>0,
  JSON.stringify(haloOff),
);
await cfdPage.evaluate(() => {
  const b = [...document.querySelectorAll('button')].find((x) => /熱力圖|Heatmap/.test((x.textContent || '').trim()));
  b?.click();
});
await sleep(500);
await cfdPage.select('#sel-case', 'antec_c5_argb');
await sleep(350);
const st2 = await waitForCfd(cfdPage);
const dims2 = st2 ? st2.text.match(/(\d+)×(\d+)/) : null;
check('changing the case restarts the CFD scene (badge settles on a landscape grid for Antec C5)', !!st2 && (st2.backend === 'webgpu' || st2.backend === 'cpu') && !!dims2 && Number(dims2[1]) > Number(dims2[2]), JSON.stringify(st2));
await cfdPage.close();

const cpuPage = await newPage({ width: 1400, height: 900, deviceScaleFactor: 1 });
await cpuPage.evaluateOnNewDocument(() => {
  try {
    Object.defineProperty(Navigator.prototype, 'gpu', { get: () => undefined, configurable: true });
  } catch {
    /* ignore */
  }
});
await cpuPage.goto(BASE, { waitUntil: 'domcontentloaded' });
await cpuPage.waitForSelector('canvas');
const stCpu = await waitForCfd(cpuPage);
check('without WebGPU, badge falls back to the CPU LBM Web Worker (92 total rows incl. exterior halo)', !!stCpu && stCpu.backend === 'cpu' && stCpu.text.includes('CPU Worker') && /×92\b/.test(stCpu.text), JSON.stringify(stCpu));
await sleep(2500);
const cpuCanvas = await cpuPage.evaluate(() => {
  const c = document.querySelector('canvas');
  return { w: c.width, h: c.height };
});
check('CPU fallback keeps rendering the canvas', cpuCanvas.w > 300 && cpuCanvas.h > 300, JSON.stringify(cpuCanvas));
await cpuPage.screenshot({ path: path.join(OUT, 'cfd-cpu-fallback.png') });
await cpuPage.close();

console.log('\n=== 14. Launch package: SEO metadata, info pages, analytics & static files ===');
const seoPage = await newPage({ width: 1600, height: 1000, deviceScaleFactor: 1 });
await seoPage.goto(ZH, { waitUntil: 'domcontentloaded' });
await seoPage.waitForSelector('canvas');
await sleep(1000);
const readHead = () =>
  seoPage.evaluate(() => {
    const meta = (sel) => document.querySelector(sel)?.getAttribute('content') ?? null;
    const link = (sel) => document.querySelector(sel)?.getAttribute('href') ?? null;
    return {
      title: document.title,
      lang: document.documentElement.lang,
      desc: meta('meta[name="description"]'),
      canonical: link('link[rel="canonical"]'),
      ogTitle: meta('meta[property="og:title"]'),
      ogImage: meta('meta[property="og:image"]'),
      ogUrl: meta('meta[property="og:url"]'),
      ogLocale: meta('meta[property="og:locale"]'),
      twCard: meta('meta[name="twitter:card"]'),
      manifest: link('link[rel="manifest"]'),
      appleIcon: link('link[rel="apple-touch-icon"]'),
      icon192: link('link[rel="icon"][sizes="192x192"]'),
      jsonLd: !!document.querySelector('script[type="application/ld+json"]'),
    };
  });
const headZh = await readHead();
const canonicalOrigin = (headZh.canonical || '').replace(/\/zh-HK\/$/, '');
check(
  'zh-HK metadata at /zh-HK/: title, description, canonical, OG/Twitter image, icons & manifest present',
  headZh.lang === 'zh-HK' &&
    headZh.title.includes('PC 機箱風道與溫度模擬器') &&
    headZh.title.includes('2D CFD') &&
    !!headZh.desc &&
    headZh.desc.includes('2D CFD') &&
    headZh.desc.length >= 40 &&
    headZh.desc.length <= 170 &&
    headZh.canonical === `${canonicalOrigin}/zh-HK/` &&
    /^https:\/\/.+\/og-image\.png$/.test(headZh.ogImage || '') &&
    headZh.ogUrl === headZh.canonical &&
    headZh.ogLocale === 'zh_HK' &&
    headZh.twCard === 'summary_large_image' &&
    headZh.manifest === '/manifest.webmanifest' &&
    !!headZh.appleIcon &&
    !!headZh.icon192 &&
    headZh.jsonLd,
  JSON.stringify({ title: headZh.title, canonical: headZh.canonical, ogImage: headZh.ogImage }),
);
check('open dropdown & switch to English', await chooseLocale(seoPage, 'en'));
const headEn = await readHead();
const pathEn = await seoPage.evaluate(() => location.pathname);
check(
  'switching to English live-updates <html lang>, title, description, og:locale, og:title & moves canonical/og:url to the root `/`',
  headEn.lang === 'en' &&
    headEn.title.includes('PC Airflow') &&
    headEn.title.includes('CFD') &&
    headEn.title === headEn.ogTitle &&
    headEn.desc !== headZh.desc &&
    headEn.ogLocale === 'en_US' &&
    headEn.canonical === `${canonicalOrigin}/` &&
    headEn.ogUrl === headEn.canonical &&
    pathEn === '/',
  `${headEn.title.slice(0, 40)} · ${pathEn} · ${headEn.canonical}`,
);
check('open dropdown & switch to 日本語', await chooseLocale(seoPage, 'ja'));
const headJa = await readHead();
const pathJa = await seoPage.evaluate(() => location.pathname);
check(
  'switching to 日本語 live-updates <html lang="ja">, Japanese title/description/og:title, og:locale ja_JP, canonical & og:url /ja/, URL moves to /ja/',
  headJa.lang === 'ja' &&
    headJa.title.includes('PC エアフロー＆サーマルシミュレーター') &&
    headJa.title.includes('2D CFD') &&
    headJa.title === headJa.ogTitle &&
    !!headJa.desc &&
    headJa.desc.includes('2D CFD') &&
    headJa.desc !== headZh.desc &&
    headJa.desc !== headEn.desc &&
    headJa.ogLocale === 'ja_JP' &&
    headJa.canonical === `${canonicalOrigin}/ja/` &&
    headJa.ogUrl === headJa.canonical &&
    pathJa === '/ja/',
  `${headJa.title.slice(0, 40)} · ${pathJa} · ${headJa.canonical}`,
);
check('open dropdown & switch to 한국어', await chooseLocale(seoPage, 'ko'));
const headKo = await readHead();
const pathKo = await seoPage.evaluate(() => location.pathname);
check(
  'switching to 한국어 live-updates <html lang="ko">, Korean title/description/og:title, og:locale ko_KR, canonical & og:url /ko/, URL moves to /ko/',
  headKo.lang === 'ko' &&
    headKo.title.includes('PC 공기흐름·열 시뮬레이터') &&
    headKo.title.includes('2D CFD') &&
    headKo.title === headKo.ogTitle &&
    !!headKo.desc &&
    headKo.desc.includes('2D CFD') &&
    headKo.desc !== headZh.desc &&
    headKo.desc !== headEn.desc &&
    headKo.desc !== headJa.desc &&
    headKo.ogLocale === 'ko_KR' &&
    headKo.canonical === `${canonicalOrigin}/ko/` &&
    headKo.ogUrl === headKo.canonical &&
    pathKo === '/ko/',
  `${headKo.title.slice(0, 40)} · ${pathKo} · ${headKo.canonical}`,
);
check('open dropdown & switch back to 繁體中文', await chooseLocale(seoPage, 'zh-HK'));
const headBack = await readHead();
const pathBack = await seoPage.evaluate(() => location.pathname);
check(
  'switching back restores zh-HK html lang, title, /zh-HK/ canonical and URL',
  headBack.lang === 'zh-HK' && headBack.title === headZh.title && headBack.canonical === headZh.canonical && headBack.ogUrl === headZh.canonical && pathBack === '/zh-HK/',
);

const footerLabels = await seoPage.evaluate(() =>
  [...document.querySelectorAll('nav [data-info-page]')].map((b) => ({ id: b.getAttribute('data-info-page'), label: (b.textContent || '').trim() })),
);
check(
  'footer nav exposes About / Privacy / Disclaimer / Contact in zh-HK',
  footerLabels.length === 4 && footerLabels.every((x) => ['關於', '私隱政策', '免責聲明', '聯絡'].includes(x.label)),
  JSON.stringify(footerLabels),
);
const openInfo = async (id) => {
  await seoPage.evaluate((pid) => document.querySelector(`[data-info-page="${pid}"]`).click(), id);
  await sleep(340);
};
const readModal = () =>
  seoPage.evaluate(() => {
    const d = document.querySelector('[role="dialog"]');
    return d
      ? {
          page: d.getAttribute('data-info-page-panel'),
          title: d.querySelector('#info-page-title')?.textContent || '',
          text: d.textContent || '',
          docTitle: document.title,
          search: location.search,
          hash: location.hash,
          modal: d.getAttribute('aria-modal'),
          scrollLocked: document.body.style.overflow === 'hidden',
          email: d.querySelector('[data-info-email]')?.getAttribute('href') || null,
        }
      : null;
  });

await openInfo('privacy');
const mPrivacy = await readModal();
check(
  'privacy dialog opens over the simulator, deep-linkable via ?page=privacy (share hash preserved)',
  !!mPrivacy &&
    mPrivacy.page === 'privacy' &&
    mPrivacy.title === '私隱政策' &&
    mPrivacy.modal === 'true' &&
    mPrivacy.search === '?page=privacy' &&
    mPrivacy.hash.includes('case=') &&
    mPrivacy.scrollLocked &&
    mPrivacy.docTitle.startsWith('私隱政策 · ') &&
    /cookie/.test(mPrivacy.text) &&
    /伺服器日誌/.test(mPrivacy.text),
  mPrivacy ? `${mPrivacy.docTitle} · ${mPrivacy.search}` : 'missing',
);
await seoPage.screenshot({ path: path.join(OUT, 'info-privacy.png') });
await seoPage.keyboard.press('Escape');
await sleep(280);
const afterEsc = await seoPage.evaluate(() => ({
  dialog: !!document.querySelector('[role="dialog"]'),
  search: location.search,
  hash: location.hash,
  overflow: document.body.style.overflow,
  title: document.title,
}));
check(
  'Escape closes the dialog, cleans ?page=, restores body scroll & title while keeping the share hash',
  !afterEsc.dialog && afterEsc.search === '' && afterEsc.hash.includes('case=') && afterEsc.overflow !== 'hidden' && afterEsc.title === headZh.title,
  JSON.stringify({ search: afterEsc.search, overflow: afterEsc.overflow }),
);

await openInfo('contact');
const mContact = await readModal();
check(
  'contact dialog shows a mailto link to the configured contact e-mail',
  !!mContact && mContact.title === '聯絡與意見' && /^mailto:[^\s@]+@[^\s@]+\.[^\s@]+$/.test(mContact.email || ''),
  mContact?.email || 'missing',
);
await seoPage.screenshot({ path: path.join(OUT, 'info-contact.png') });
await seoPage.evaluate(() => document.querySelector('[data-info-close]').click());
await sleep(280);
check('close (×) button dismisses the dialog', await seoPage.evaluate(() => !document.querySelector('[role="dialog"]') && location.search === ''));

await openInfo('about');
const mAbout = await readModal();
check(
  'about dialog explains the 2D CFD / WebGPU fallback, the 120 hardware entries (incl. 20 case fans & 20 PSUs with waste heat) & the in-case dropdown selection',
  !!mAbout &&
    mAbout.title.includes('關於') &&
    /D2Q9/.test(mAbout.text) &&
    /WebGPU/.test(mAbout.text) &&
    /120 款硬件/.test(mAbout.text) &&
    /20 款機箱風扇/.test(mAbout.text) &&
    /20 款電源供應器/.test(mAbout.text) &&
    /電源廢熱/.test(mAbout.text) &&
    /機箱圖上面嘅下拉按鈕/.test(mAbout.text),
);
await seoPage.evaluate(() => document.querySelector('[data-info-back]').click());
await sleep(280);
check('back-to-simulator button dismisses the dialog', await seoPage.evaluate(() => !document.querySelector('[role="dialog"]') && !new URLSearchParams(location.search).has('page')));

const evBuf = await seoPage.evaluate(() => (window.__pcAirflowEvents || []).map((e) => ({ event: e.event, props: e.props })));
const evNames = evBuf.map((e) => e.event);
check(
  'anonymous analytics buffer records language_switch (zh-HK→en→ja→ko→zh-HK), info_open/close, cfd_backend (no network requests by default)',
  ['language_switch', 'info_open', 'info_close', 'cfd_backend'].every((n) => evNames.includes(n)) &&
    evBuf.some((e) => e.event === 'language_switch' && e.props.from === 'zh-HK' && e.props.to === 'en') &&
    evBuf.some((e) => e.event === 'language_switch' && e.props.from === 'en' && e.props.to === 'ja') &&
    evBuf.some((e) => e.event === 'language_switch' && e.props.from === 'ja' && e.props.to === 'ko') &&
    evBuf.some((e) => e.event === 'language_switch' && e.props.from === 'ko' && e.props.to === 'zh-HK') &&
    evBuf.some((e) => e.event === 'info_open' && e.props.page === 'privacy') &&
    evBuf.some((e) => e.event === 'info_close' && e.props.page === 'privacy') &&
    evBuf.some((e) => e.event === 'cfd_backend' && ['webgpu', 'cpu', 'heuristic'].includes(e.props.backend)),
  evNames.join(' → '),
);

await seoPage.goto(`${ZH}?page=terms#v=1&case=lian_li_o11_vision_compact`, { waitUntil: 'domcontentloaded' });
await seoPage.waitForSelector('canvas');
await sleep(900);
const mTerms = await readModal();
check(
  '?page=terms deep link opens the disclaimer dialog on load (with updated date & terms title)',
  !!mTerms &&
    mTerms.page === 'terms' &&
    mTerms.title === '免責聲明與使用條款' &&
    mTerms.docTitle.startsWith('免責聲明與使用條款 · ') &&
    /估算/.test(mTerms.text) &&
    /2D CFD/.test(mTerms.text) &&
    /2027/.test(mTerms.text) &&
    mTerms.hash.includes('case=lian_li_o11_vision_compact'),
  mTerms ? `${mTerms.docTitle} · ${mTerms.hash.slice(0, 24)}…` : 'missing',
);
await seoPage.evaluate(() => document.querySelector('[data-info-back]').click());
await sleep(280);
const afterDeep = await seoPage.evaluate(() => ({
  dialog: !!document.querySelector('[role="dialog"]'),
  search: location.search,
  hash: location.hash,
  caseId: document.querySelector('#sel-case')?.value,
}));
check(
  'closing a deep-linked dialog keeps the decoded build (hash + selected case intact)',
  !afterDeep.dialog && afterDeep.search === '' && afterDeep.hash.includes('case=lian_li_o11_vision_compact') && afterDeep.caseId === 'lian_li_o11_vision_compact',
  JSON.stringify({ search: afterDeep.search, caseId: afterDeep.caseId }),
);
await seoPage.close();

// ---- Static files served from dist/ (robots, sitemap, OG image, icons, 404, headers) ----
const rawIndex = await fetch(BASE).then((r) => r.text());
const canonicalMatch = rawIndex.match(/rel="canonical" href="(https:\/\/[^"]+)\/?"/);
const originMatch = rawIndex.match(/property="og:url" content="(https:\/\/[^/"]+)/);
const siteOrigin = originMatch ? originMatch[1] : '';
check(
  'English home `/` has %SITE_URL% expanded (root canonical, absolute og:image, no literal placeholder) + JSON-LD',
  rawIndex.includes(`rel="canonical" href="${siteOrigin}/"`) &&
    rawIndex.includes('<html lang="en">') &&
    /property="og:image" content="https:\/\/[^"]+\/og-image\.png"/.test(rawIndex) &&
    !rawIndex.includes('%SITE_URL%') &&
    !!originMatch &&
    rawIndex.includes('<script type="application/ld+json">'),
  `origin=${siteOrigin}${canonicalMatch ? ' · canonical=' + canonicalMatch[1] : ''}`,
);
const robotsRes = await fetch(new URL('/robots.txt', BASE));
const robotsTxt = await robotsRes.text();
check('robots.txt served: allows crawling & points at sitemap.xml on the site origin', robotsRes.status === 200 && robotsTxt.includes('User-agent: *') && robotsTxt.includes('Allow: /') && robotsTxt.includes(`Sitemap: ${siteOrigin}/sitemap.xml`), robotsTxt.replace(/\n/g, ' | '));
const sitemapRes = await fetch(new URL('/sitemap.xml', BASE));
const sitemapXml = await sitemapRes.text();
check('sitemap.xml served: valid urlset (with hreflang namespace) listing the site root with lastmod', sitemapRes.status === 200 && /<urlset[^>]*xmlns="http:\/\/www\.sitemaps\.org\/schemas\/sitemap\/0\.9"/.test(sitemapXml) && sitemapXml.includes(`<loc>${siteOrigin}/</loc>`) && /<lastmod>\d{4}-\d{2}-\d{2}<\/lastmod>/.test(sitemapXml));

const fetchPng = async (p) => {
  const r = await fetch(new URL(p, BASE));
  const buf = Buffer.from(await r.arrayBuffer());
  const isPng = buf.length > 24 && buf.toString('ascii', 1, 4) === 'PNG' && buf.toString('ascii', 12, 16) === 'IHDR';
  return { status: r.status, type: r.headers.get('content-type') || '', size: buf.length, w: isPng ? buf.readUInt32BE(16) : 0, h: isPng ? buf.readUInt32BE(20) : 0 };
};
const ogPng = await fetchPng('/og-image.png');
check('og-image.png served: 1200×630 PNG (social preview card)', ogPng.status === 200 && ogPng.type.includes('image/png') && ogPng.w === 1200 && ogPng.h === 630 && ogPng.size > 50000, JSON.stringify(ogPng));
const icon192 = await fetchPng('/icons/icon-192.png');
const icon512 = await fetchPng('/icons/icon-512.png');
const iconMask = await fetchPng('/icons/icon-maskable-512.png');
const iconApple = await fetchPng('/icons/apple-touch-icon.png');
check(
  'PWA icons served at the right sizes (192, 512, maskable 512, apple-touch 180)',
  icon192.w === 192 && icon192.h === 192 && icon512.w === 512 && icon512.h === 512 && iconMask.w === 512 && iconMask.h === 512 && iconApple.w === 180 && iconApple.h === 180,
  [icon192, icon512, iconMask, iconApple].map((i) => `${i.w}×${i.h}`).join(' '),
);
const manifestRes = await fetch(new URL('/manifest.webmanifest', BASE));
const manifestJson = await manifestRes.json().catch(() => null);
check(
  'manifest.webmanifest served: standalone, theme colour & 3 icons',
  manifestRes.status === 200 && !!manifestJson && manifestJson.display === 'standalone' && manifestJson.theme_color === '#050912' && Array.isArray(manifestJson.icons) && manifestJson.icons.length === 3,
);
const notFoundRes = await fetch(new URL('/404.html', BASE)); // Cloudflare Pages redirects /404.html → /404; Node fetch follows it
const notFoundHtml = await notFoundRes.text();
check(
  '404 page served: 4-language not-found page (en / zh-HK / ja / ko) linking back to / and the language homes',
  notFoundRes.status === 200 &&
    notFoundHtml.includes('搵唔到呢一頁') &&
    notFoundHtml.includes('Page not found') &&
    notFoundHtml.includes('ページが見つかりません') &&
    notFoundHtml.includes('페이지를 찾을 수 없습니다') &&
    notFoundHtml.includes('href="/"') &&
    notFoundHtml.includes('href="/zh-HK/"') &&
    notFoundHtml.includes('href="/ja/"') &&
    notFoundHtml.includes('href="/ko/"'),
);
const headersRes = await fetch(new URL('/_headers', BASE));
let headersTxt = headersRes.status === 200 ? await headersRes.text() : '';
let headersSource = headersRes.status === 200 ? 'served' : '';
if (!headersTxt) {
  // Cloudflare Pages consumes public/_headers at deploy time instead of serving it as a file.
  const distHeaders = path.join(process.cwd(), 'dist', '_headers');
  if (fs.existsSync(distHeaders)) {
    headersTxt = fs.readFileSync(distHeaders, 'utf8');
    headersSource = 'dist/_headers (hosted as config, not served)';
  }
}
check(
  '_headers rules cover security headers + immutable asset cache',
  headersTxt.includes('X-Content-Type-Options: nosniff') && headersTxt.includes('Referrer-Policy: strict-origin-when-cross-origin') && headersTxt.includes('/assets/*') && headersTxt.includes('max-age=31536000, immutable'),
  `${headersSource || 'missing'} · ${headersTxt.length} bytes`,
);
const rootHeadRes = await fetch(BASE);
const hostHeadersApplied = !!rootHeadRes.headers.get('x-content-type-options');
let hostHeaders = null;
if (hostHeadersApplied) {
  const headHtml = await rootHeadRes.text();
  const assetPath = (headHtml.match(/\/assets\/[A-Za-z0-9._-]+\.js/) || [])[0];
  const assetRes = assetPath ? await fetch(new URL(assetPath, BASE)) : null;
  hostHeaders = {
    xcto: rootHeadRes.headers.get('x-content-type-options'),
    ref: rootHeadRes.headers.get('referrer-policy'),
    xfo: rootHeadRes.headers.get('x-frame-options'),
    coop: rootHeadRes.headers.get('cross-origin-opener-policy'),
    assetCc: assetRes ? assetRes.headers.get('cache-control') : null,
  };
} else {
  await rootHeadRes.text();
}
check(
  'host applies those headers on the live site (nosniff, referrer policy, frame options, immutable /assets cache)',
  hostHeaders === null ||
    (hostHeaders.xcto === 'nosniff' &&
      hostHeaders.ref === 'strict-origin-when-cross-origin' &&
      hostHeaders.xfo === 'SAMEORIGIN' &&
      hostHeaders.coop === 'same-origin' &&
      /immutable/.test(hostHeaders.assetCc || '')),
  hostHeaders ? JSON.stringify(hostHeaders) : 'local preview — host header rules not applied',
);
const faviconRes = await fetch(new URL('/favicon.svg', BASE));
check('favicon.svg served', faviconRes.status === 200 && (faviconRes.headers.get('content-type') || '').includes('svg'));

// ---- 4 simulator home HTML entries: / (English default), /zh-HK/, /ja/, /ko/ ----
const homeEntries = [
  { path: '/', lang: 'en', canonical: `${siteOrigin}/`, ogLocale: 'en_US', titleRe: /PC Airflow[^<]*2D CFD/ },
  { path: '/zh-HK/', lang: 'zh-HK', canonical: `${siteOrigin}/zh-HK/`, ogLocale: 'zh_HK', titleRe: /溫度模擬器[^<]*2D CFD/ },
  { path: '/ja/', lang: 'ja', canonical: `${siteOrigin}/ja/`, ogLocale: 'ja_JP', titleRe: /シミュレーター[^<]*2D CFD/ },
  { path: '/ko/', lang: 'ko', canonical: `${siteOrigin}/ko/`, ogLocale: 'ko_KR', titleRe: /시뮬레이터[^<]*2D CFD/ },
];
const entryIssues = [];
for (const e of homeEntries) {
  const res = await fetch(new URL(e.path, BASE));
  const html = await res.text();
  if (res.status !== 200) entryIssues.push(`${e.path}: HTTP ${res.status}`);
  if (!html.includes(`<html lang="${e.lang}">`)) entryIssues.push(`${e.path}: lang`);
  const title = (html.match(/<title>([\s\S]*?)<\/title>/) || [])[1] || '';
  if (!e.titleRe.test(title)) entryIssues.push(`${e.path}: title`);
  if (!html.includes(`rel="canonical" href="${e.canonical}"`)) entryIssues.push(`${e.path}: canonical`);
  if (!html.includes(`property="og:url" content="${e.canonical}"`)) entryIssues.push(`${e.path}: og:url`);
  if (!html.includes(`property="og:locale" content="${e.ogLocale}"`)) entryIssues.push(`${e.path}: og:locale`);
  for (const alt of ['en', 'zh-HK', 'ja', 'ko']) {
    const altPath = alt === 'en' ? '/' : `/${alt}/`;
    if (!html.includes(`rel="alternate" hreflang="${alt}" href="${siteOrigin}${altPath}"`)) entryIssues.push(`${e.path}: hreflang ${alt}`);
  }
  if (!html.includes(`rel="alternate" hreflang="x-default" href="${siteOrigin}/"`)) entryIssues.push(`${e.path}: x-default`);
  if (html.includes('%SITE_URL%')) entryIssues.push(`${e.path}: literal placeholder`);
  if (!html.includes('<div id="root"><!--learn--><section data-learn=') || !html.includes('href="'+e.path+'lab/"') || !html.includes('href="'+e.path+'methodology/"') || !/src="\/assets\/main-[A-Za-z0-9_-]+\.js"/.test(html)) entryIssues.push(`${e.path}: SPA entry`);
  if (!html.includes('type="application/ld+json"')) entryIssues.push(`${e.path}: JSON-LD`);
}
check(
  '4 simulator home HTML entries are served: `/` (English, default), `/zh-HK/`, `/ja/`, `/ko/` — each with its own lang, localized title, self canonical/og:url, og:locale, 4-language hreflang + x-default → `/`, no placeholders, SPA bundle & JSON-LD',
  entryIssues.length === 0,
  entryIssues.slice(0, 5).join(' | ') || '4/4 entries',
);
// Legacy /en and /en/* redirects (Cloudflare Pages consumes _redirects at deploy; preview serves it as a file).
let redirectsTxt = '';
try {
  const rr = await fetch(new URL('/_redirects', BASE));
  if (rr.status === 200) redirectsTxt = await rr.text();
} catch {
  /* ignore */
}
if (!redirectsTxt) {
  const distRedirects = path.join(process.cwd(), 'dist', '_redirects');
  if (fs.existsSync(distRedirects)) redirectsTxt = fs.readFileSync(distRedirects, 'utf8');
}
check(
  '_redirects sends legacy English prefixes to the root with 301: /en → /, /en/ → /, /en/* → /:splat',
  /^\/en \/ 301$/m.test(redirectsTxt) && /^\/en\/ \/ 301$/m.test(redirectsTxt) && /^\/en\/\* \/:splat 301$/m.test(redirectsTxt),
  redirectsTxt.replace(/\n/g, ' | ').slice(0, 160) || 'missing',
);

// ---- Error boundary recovery card (dedicated raw page: the deliberate crash must not pollute `errors`) ----
const crashPage = await browser.newPage();
await crashPage.setViewport({ width: 1280, height: 800, deviceScaleFactor: 1 });
await crashPage.goto(BASE, { waitUntil: 'domcontentloaded' });
await crashPage.waitForSelector('canvas');
await sleep(700);
await crashPage.evaluate(() => {
  const head = document.head;
  const orig = head.querySelector.bind(head);
  head.querySelector = (sel) => {
    if (String(sel).includes('name="description"')) throw new Error('simulated meta failure');
    return orig(sel);
  };
});
// Switch language through the dropdown (the meta update effect throws with the sabotaged querySelector).
await crashPage.evaluate(() => document.querySelector('[data-lang-toggle]')?.click());
await sleep(180);
await crashPage.evaluate(() => document.querySelector('[data-lang-option="en"]')?.click());
await sleep(700);
const crash = await crashPage.evaluate(() => {
  const el = document.querySelector('[data-error-boundary]');
  return el
    ? {
        text: el.innerText,
        buttons: [...el.querySelectorAll('button')].map((b) => (b.textContent || '').trim()),
        hasEvent: (window.__pcAirflowEvents || []).some((e) => e.event === 'app_error'),
      }
    : null;
});
check(
  'ErrorBoundary catches a runtime crash, shows the recovery card in the newly selected language (reload / reset) & records app_error',
  !!crash &&
    /Something went wrong/.test(crash.text) &&
    /simulated meta failure/.test(crash.text) &&
    crash.buttons.includes('Reload page') &&
    crash.buttons.includes('Reset to default build') &&
    crash.hasEvent,
  crash ? crash.buttons.join(' | ') : 'missing',
);
await crashPage.screenshot({ path: path.join(OUT, 'error-boundary.png') });
await crashPage.close();

console.log('\n=== 15. Monetization slots: default-off ads, house banner & click tracking ===');
const moneyPage = await newPage({ width: 1600, height: 1000, deviceScaleFactor: 1 });
await moneyPage.goto(BASE, { waitUntil: 'domcontentloaded' });
await moneyPage.waitForSelector('canvas');
await sleep(900);
const moneyLang = await moneyPage.evaluate(() => document.documentElement.lang);
const isZhMoney = moneyLang === 'zh-HK';
const money = await moneyPage.evaluate(() => {
  const house = document.querySelector('[data-house-ad]');
  return {
    houseTag: house?.tagName || null,
    houseHref: house?.getAttribute('href') || null,
    houseText: house ? (house.textContent || '').replace(/\s+/g, ' ').trim() : '',
    adsenseIns: document.querySelectorAll('ins.adsbygoogle').length,
    adsenseScripts: document.querySelectorAll('script[src*="googlesyndication"], script[src*="adsbygoogle"], script[src*="doubleclick"]').length,
    adContainers: document.querySelectorAll('[data-ad-slot]').length,
    affiliateCard: !!document.querySelector('[data-affiliate-card]'),
    legacyAffiliateLinks: document.querySelectorAll('[data-affiliate-link]').length,
    sponsoredLinks: document.querySelectorAll('a[rel~="sponsored"]').length,
    consentBanner: !!document.querySelector('[data-ads-consent]'),
    consentManage: !!document.querySelector('[data-consent-manage]'),
    thirdPartyAdRequests: performance
      .getEntriesByType('resource')
      .map((r) => r.name)
      .filter((u) => /googlesyndication|doubleclick|googleadservices|amazon\.|aliexpress|ebay\./i.test(u)),
    consentStored: (() => {
      try {
        return localStorage.getItem('pc-airflow-consent-ads');
      } catch {
        return 'blocked';
      }
    })(),
  };
});
const houseLabelOk = isZhMoney
  ? money.houseText.includes('廣告') && money.houseText.includes('贊助這個位置') && money.houseText.includes('電郵查詢')
  : money.houseText.includes('Advertisement') && money.houseText.includes('Sponsor this slot') && money.houseText.includes('Enquire by e-mail');
check(
  'footer house banner shown & labelled (mailto sponsorship enquiry) while ads are not configured',
  money.houseTag === 'A' &&
    /^mailto:jksiuwu@gmail\.com\?subject=/.test(money.houseHref || '') &&
    (money.houseHref || '').includes('Sponsorship%20enquiry') &&
    houseLabelOk,
  JSON.stringify({ lang: moneyLang, href: (money.houseHref || '').slice(0, 60), text: money.houseText.slice(0, 60) }),
);
check(
  'default build makes zero ad / third-party requests: no AdSense units or scripts, no legacy affiliate card, no consent banner (selected-parts Amazon links are plain anchors and fetch nothing until clicked)',
  money.adsenseIns === 0 &&
    money.adsenseScripts === 0 &&
    money.adContainers === 0 &&
    !money.affiliateCard &&
    money.legacyAffiliateLinks === 0 &&
    !money.consentBanner &&
    !money.consentManage &&
    money.thirdPartyAdRequests.length === 0 &&
    money.consentStored === null,
  JSON.stringify({ ins: money.adsenseIns, scripts: money.adsenseScripts, affiliate: money.affiliateCard, consent: money.consentBanner, req: money.thirdPartyAdRequests.length, stored: money.consentStored, sponsored: money.sponsoredLinks }),
);
const houseClicked = await moneyPage.evaluate(() => {
  const a = document.querySelector('[data-house-ad]');
  if (!a) return false;
  a.addEventListener('click', (ev) => ev.preventDefault(), { once: true });
  a.click();
  return true;
});
await sleep(300);
const inquiry = await moneyPage.evaluate(() => (window.__pcAirflowEvents || []).filter((e) => e.event === 'ad_inquiry_click'));
const stillOnSimulator = await moneyPage.evaluate(
  (lang) => location.pathname === ({ en: '/', 'zh-HK': '/zh-HK/', ja: '/ja/', ko: '/ko/' }[lang] || '/') && !!document.querySelector('canvas'),
  moneyLang,
);
check(
  'clicking the house banner records ad_inquiry_click (with locale) and keeps the visitor on the simulator',
  houseClicked && inquiry.length === 1 && inquiry[0].props.locale === moneyLang && stillOnSimulator,
  JSON.stringify(inquiry),
);
await moneyPage.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
await sleep(350);
await moneyPage.screenshot({ path: path.join(OUT, 'footer-house-ad.png') });
await moneyPage.close();

console.log('\n=== 16. Content engine: 4-language guides, hardware pages, hreflang & simulator deep links ===');
const contentPage = await newPage({ width: 1440, height: 1000, deviceScaleFactor: 1 });
// zh-HK guides hub lives under /zh-HK/guides/ (the English hub stays at /guides/).
const guidesHubRes = await fetch(new URL('/zh-HK/guides/', BASE));
const guidesHubHtml = await guidesHubRes.text();
const guidesHubCards = (guidesHubHtml.match(/class="card" href="\/zh-HK\/guides\/[a-z0-9-]+\//g) || []).length;
check(
  'zh-HK guides hub served at /zh-HK/guides/: lang=zh-HK, self canonical, 5 hreflang alternates, shared stylesheet & ≥ 8 guide cards linking under /zh-HK/guides/',
  guidesHubRes.status === 200 &&
    guidesHubHtml.includes('<html lang="zh-HK">') &&
    guidesHubHtml.includes(`rel="canonical" href="${siteOrigin}/zh-HK/guides/"`) &&
    guidesHubHtml.includes(`hreflang="en" href="${siteOrigin}/guides/"`) &&
    guidesHubHtml.includes(`hreflang="ja" href="${siteOrigin}/ja/guides/"`) &&
    guidesHubHtml.includes(`hreflang="ko" href="${siteOrigin}/ko/guides/"`) &&
    guidesHubHtml.includes(`hreflang="x-default" href="${siteOrigin}/guides/"`) &&
    guidesHubHtml.includes('href="/content.css"') &&
    guidesHubHtml.includes('PC 風道與散熱指南') &&
    guidesHubCards >= 8,
  `${guidesHubCards} guide cards`,
);
const otherHubs = await Promise.all(
  [
    { path: '/guides/', prefix: '/', lang: 'en', h1: 'PC Airflow &amp; Cooling Guides', canon: `${siteOrigin}/guides/` },
    { path: '/ja/guides/', prefix: '/ja/', lang: 'ja', h1: 'PC エアフロー＆冷却ガイド', canon: `${siteOrigin}/ja/guides/` },
    { path: '/ko/guides/', prefix: '/ko/', lang: 'ko', h1: 'PC 공기흐름·쿨링 가이드', canon: `${siteOrigin}/ko/guides/` },
  ].map(async (h) => {
    const res = await fetch(new URL(h.path, BASE));
    const html = await res.text();
    const cards = (html.match(new RegExp(`class="card" href="${h.prefix}guides/[a-z0-9-]+/"`, 'g')) || []).length;
    return {
      ...h,
      cards,
      ok:
        res.status === 200 &&
        html.includes(`<html lang="${h.lang}">`) &&
        html.includes(`rel="canonical" href="${h.canon}"`) &&
        html.includes(`<h1>${h.h1}</h1>`) &&
        cards >= 8,
    };
  }),
);
check(
  'English /guides/, Japanese /ja/guides/ and Korean /ko/guides/ guides hubs are static pages with localized h1, self canonical & ≥ 8 cards linking in the same language',
  otherHubs.every((h) => h.ok),
  otherHubs.map((h) => `${h.lang}:${h.cards}`).join(' · '),
);
const cssRes = await fetch(new URL('/content.css', BASE));
check('shared content stylesheet served (200, text/css)', cssRes.status === 200 && (cssRes.headers.get('content-type') || '').includes('text/css'));
const sitemapRes2 = await fetch(new URL('/sitemap.xml', BASE));
const sitemapXml2 = await sitemapRes2.text();
const sitemapLocs = (sitemapXml2.match(/<loc>/g) || []).length;
const sitemapAltLinks = (sitemapXml2.match(/<xhtml:link rel="alternate"/g) || []).length;
check(
  'sitemap.xml lists all 592 URLs (4 simulator homes + 588 content pages incl. the 80 fan pages, 4 fan hubs, 80 PSU pages & 4 PSU hubs) with 5 hreflang alternates each (en, zh-HK, ja, ko, x-default)',
  sitemapRes2.status === 200 &&
    sitemapLocs === 592 &&
    sitemapAltLinks === 592 * 5 &&
    sitemapXml2.includes(`<loc>${siteOrigin}/</loc>`) &&
    sitemapXml2.includes(`<loc>${siteOrigin}/zh-HK/</loc>`) &&
    sitemapXml2.includes(`<loc>${siteOrigin}/ja/</loc>`) &&
    sitemapXml2.includes(`<loc>${siteOrigin}/ko/</loc>`) &&
    sitemapXml2.includes(`<loc>${siteOrigin}/fans/</loc>`) &&
    sitemapXml2.includes(`<loc>${siteOrigin}/zh-HK/fans/</loc>`) &&
    sitemapXml2.includes(`<loc>${siteOrigin}/ja/fans/</loc>`) &&
    sitemapXml2.includes(`<loc>${siteOrigin}/ko/fans/</loc>`) &&
    sitemapXml2.includes(`<loc>${siteOrigin}/fans/noctua_nf_a12x25_pwm/</loc>`) &&
    sitemapXml2.includes(`<loc>${siteOrigin}/ja/fans/arctic_p12_max/</loc>`) &&
    sitemapXml2.includes(`<loc>${siteOrigin}/psus/</loc>`) &&
    sitemapXml2.includes(`<loc>${siteOrigin}/zh-HK/psus/</loc>`) &&
    sitemapXml2.includes(`<loc>${siteOrigin}/ja/psus/</loc>`) &&
    sitemapXml2.includes(`<loc>${siteOrigin}/ko/psus/</loc>`) &&
    sitemapXml2.includes(`<loc>${siteOrigin}/psus/corsair_rm850x/</loc>`) &&
    sitemapXml2.includes(`<loc>${siteOrigin}/ko/psus/bequiet_dark_power_13_1000w/</loc>`) &&
    sitemapXml2.includes(`<loc>${siteOrigin}/ja/psus/seasonic_prime_tx_1000/</loc>`) &&
    sitemapXml2.includes(`<loc>${siteOrigin}/guides/positive-vs-negative-pressure/</loc>`) &&
    sitemapXml2.includes(`<loc>${siteOrigin}/zh-HK/guides/positive-vs-negative-pressure/</loc>`) &&
    sitemapXml2.includes(`<loc>${siteOrigin}/ja/guides/positive-vs-negative-pressure/</loc>`) &&
    sitemapXml2.includes(`<loc>${siteOrigin}/ko/guides/positive-vs-negative-pressure/</loc>`) &&
    sitemapXml2.includes(`<loc>${siteOrigin}/ja/gpus/rtx_5090/</loc>`) &&
    sitemapXml2.includes(`<loc>${siteOrigin}/ko/gpus/rtx_5090/</loc>`) &&
    sitemapXml2.includes('hreflang="en"') &&
    sitemapXml2.includes('hreflang="zh-HK"') &&
    sitemapXml2.includes('hreflang="ja"') &&
    sitemapXml2.includes('hreflang="ko"') &&
    sitemapXml2.includes('hreflang="x-default"'),
  `${sitemapLocs} URLs · ${sitemapAltLinks} alternates`,
);

const readContentPage = () =>
  contentPage.evaluate(() => {
    const ld = [...document.querySelectorAll('script[type="application/ld+json"]')]
      .map((s) => {
        try {
          return JSON.parse(s.textContent || '{}');
        } catch {
          return null;
        }
      })
      .filter(Boolean);
    const article = ld.find((x) => x['@type'] === 'Article');
    const langMenu = document.querySelector('details.lang-menu');
    return {
      lang: document.documentElement.lang,
      h1: document.querySelector('h1')?.textContent || '',
      canonical: document.querySelector('link[rel="canonical"]')?.getAttribute('href') || '',
      hreflang: Object.fromEntries([...document.querySelectorAll('link[rel="alternate"][hreflang]')].map((l) => [l.getAttribute('hreflang'), l.getAttribute('href')])),
      ldTypes: ld.map((x) => x['@type']),
      ldLang: article?.inLanguage || '',
      faqs: document.querySelectorAll('article details').length,
      textLen: (document.querySelector('article')?.innerText || '').length,
      langMenu: langMenu
        ? {
            summary: (langMenu.querySelector('summary')?.textContent || '').replace(/\s+/g, ' ').trim(),
            links: [...langMenu.querySelectorAll('.lang-list a')].map((a) => ({
              lang: a.getAttribute('lang'),
              href: a.getAttribute('href'),
              current: a.getAttribute('aria-current'),
              text: (a.textContent || '').trim(),
            })),
          }
        : null,
    };
  });

// Guide page (zh-HK)
await contentPage.goto(urlFor('zh-HK/guides/positive-vs-negative-pressure/'), { waitUntil: 'domcontentloaded' });
await sleep(250);
const guideZh = await readContentPage();
const guideZhSimLinks = await contentPage.evaluate(() => document.querySelectorAll('a[href^="/zh-HK/#v=1"]').length);
check(
  'zh-HK guide page: lang=zh-HK, localized h1, 4-language hreflang + x-default, self canonical /zh-HK/guides/…, Article (inLanguage zh-HK) + FAQPage + BreadcrumbList JSON-LD, ≥ 3 FAQs, substantial text & /zh-HK/#v=1 CTA',
  guideZh.lang === 'zh-HK' &&
    guideZh.h1 === '正壓 vs 負壓：溫度、入塵與實際取捨' &&
    guideZh.canonical === `${siteOrigin}/zh-HK/guides/positive-vs-negative-pressure/` &&
    guideZh.hreflang.en === `${siteOrigin}/guides/positive-vs-negative-pressure/` &&
    guideZh.hreflang['zh-HK'] === `${siteOrigin}/zh-HK/guides/positive-vs-negative-pressure/` &&
    guideZh.hreflang.ja === `${siteOrigin}/ja/guides/positive-vs-negative-pressure/` &&
    guideZh.hreflang.ko === `${siteOrigin}/ko/guides/positive-vs-negative-pressure/` &&
    guideZh.hreflang['x-default'] === `${siteOrigin}/guides/positive-vs-negative-pressure/` &&
    guideZh.ldTypes.includes('Article') &&
    guideZh.ldLang === 'zh-HK' &&
    guideZh.ldTypes.includes('FAQPage') &&
    guideZh.ldTypes.includes('BreadcrumbList') &&
    guideZh.faqs >= 3 &&
    guideZhSimLinks >= 1 &&
    guideZh.textLen > 1000,
  JSON.stringify({ lang: guideZh.lang, h1: guideZh.h1.slice(0, 24), faqs: guideZh.faqs, simLinks: guideZhSimLinks, textLen: guideZh.textLen }),
);
check(
  'static content pages carry the 4-language switcher (details.lang-menu): “🌐 繁體中文 ▾” summary + 4 hreflang links with the current language marked aria-current',
  !!guideZh.langMenu &&
    guideZh.langMenu.summary === '🌐 繁體中文 ▾' &&
    guideZh.langMenu.links.length === 4 &&
    guideZh.langMenu.links.map((l) => l.lang).join(',') === 'en,zh-HK,ja,ko' &&
    guideZh.langMenu.links.map((l) => l.text).join(',') === 'English,繁體中文,日本語,한국어' &&
    guideZh.langMenu.links.map((l) => l.current || '').join(',') === ',true,,' &&
    guideZh.langMenu.links[0].href === '/guides/positive-vs-negative-pressure/' &&
    guideZh.langMenu.links[1].href === '/zh-HK/guides/positive-vs-negative-pressure/' &&
    guideZh.langMenu.links[2].href === '/ja/guides/positive-vs-negative-pressure/' &&
    guideZh.langMenu.links[3].href === '/ko/guides/positive-vs-negative-pressure/',
  JSON.stringify(guideZh.langMenu),
);
await contentPage.screenshot({ path: path.join(OUT, 'content-guide-zh.png') });

// Guide pages (ja / ko)
await contentPage.goto(urlFor('ja/guides/positive-vs-negative-pressure/'), { waitUntil: 'domcontentloaded' });
await sleep(250);
const guideJa = await readContentPage();
const guideJaSimLinks = await contentPage.evaluate(() => document.querySelectorAll('a[href^="/ja/#v=1"]').length);
check(
  'Japanese guide page (/ja/guides/…): lang=ja, Japanese h1, Article (inLanguage ja) + FAQPage + BreadcrumbList, ≥ 3 FAQs, /ja/ canonical & /ja/#v=1 CTA, switcher shows 日本語',
  guideJa.lang === 'ja' &&
    guideJa.h1 === '正圧 vs 負圧：温度・ホコリ・本当に大事なこと' &&
    guideJa.canonical === `${siteOrigin}/ja/guides/positive-vs-negative-pressure/` &&
    guideJa.ldTypes.includes('Article') &&
    guideJa.ldLang === 'ja' &&
    guideJa.ldTypes.includes('FAQPage') &&
    guideJa.ldTypes.includes('BreadcrumbList') &&
    guideJa.faqs >= 3 &&
    guideJaSimLinks >= 1 &&
    guideJa.textLen > 1200 &&
    guideJa.langMenu?.summary === '🌐 日本語 ▾' &&
    guideJa.langMenu.links[2].current === 'true',
  JSON.stringify({ lang: guideJa.lang, h1: guideJa.h1, faqs: guideJa.faqs, simLinks: guideJaSimLinks, textLen: guideJa.textLen }),
);
await contentPage.screenshot({ path: path.join(OUT, 'content-guide-ja.png') });
await contentPage.goto(urlFor('ko/guides/positive-vs-negative-pressure/'), { waitUntil: 'domcontentloaded' });
await sleep(250);
const guideKo = await readContentPage();
const guideKoSimLinks = await contentPage.evaluate(() => document.querySelectorAll('a[href^="/ko/#v=1"]').length);
check(
  'Korean guide page (/ko/guides/…): lang=ko, Korean h1, Article (inLanguage ko) + FAQPage + BreadcrumbList, ≥ 3 FAQs, /ko/ canonical & /ko/#v=1 CTA, switcher shows 한국어',
  guideKo.lang === 'ko' &&
    guideKo.h1 === '양압 vs 음압: 온도, 먼지, 정말 중요한 것' &&
    guideKo.canonical === `${siteOrigin}/ko/guides/positive-vs-negative-pressure/` &&
    guideKo.ldTypes.includes('Article') &&
    guideKo.ldLang === 'ko' &&
    guideKo.ldTypes.includes('FAQPage') &&
    guideKo.ldTypes.includes('BreadcrumbList') &&
    guideKo.faqs >= 3 &&
    guideKoSimLinks >= 1 &&
    guideKo.textLen > 1200 &&
    guideKo.langMenu?.summary === '🌐 한국어 ▾' &&
    guideKo.langMenu.links[3].current === 'true',
  JSON.stringify({ lang: guideKo.lang, h1: guideKo.h1, faqs: guideKo.faqs, simLinks: guideKoSimLinks, textLen: guideKo.textLen }),
);
await contentPage.screenshot({ path: path.join(OUT, 'content-guide-ko.png') });

// Case page → simulator deep link (zh-HK)
await contentPage.goto(urlFor('zh-HK/cases/lian_li_o11_vision_compact/'), { waitUntil: 'domcontentloaded' });
await sleep(250);
const caseInfo = await contentPage.evaluate(() => ({
  lang: document.documentElement.lang,
  h1: document.querySelector('h1')?.textContent || '',
  hasClearances: (document.body.innerText || '').includes('408 mm') && (document.body.innerText || '').includes('167 mm'),
  gpuLink: !!document.querySelector('a[href="/zh-HK/gpus/rtx_5090/"]'),
  faqs: document.querySelectorAll('article details').length,
  ctaHref: document.querySelector('a.btn-primary[href*="#v=1"]')?.getAttribute('href') || '',
}));
check(
  'zh-HK case page shows clearances, links to related zh-HK GPU pages & FAQs and carries a /zh-HK/ simulator deep link',
  caseInfo.lang === 'zh-HK' &&
    caseInfo.h1 === 'Lian Li O11 Vision Compact' &&
    caseInfo.hasClearances &&
    caseInfo.gpuLink &&
    caseInfo.faqs >= 3 &&
    caseInfo.ctaHref.startsWith('/zh-HK/#v=1'),
  JSON.stringify({ ...caseInfo, ctaHref: caseInfo.ctaHref.slice(0, 44) }),
);
await contentPage.evaluate(() => document.querySelector('a.btn-primary[href*="#v=1"]')?.click());
await contentPage.waitForSelector('canvas', { timeout: 15000 });
await sleep(900);
const openedZh = await contentPage.evaluate(() => ({
  lang: document.documentElement.lang,
  caseId: document.querySelector('#sel-case')?.value || '',
  path: location.pathname,
  hash: location.hash.slice(0, 12),
  canvas: !!document.querySelector('canvas'),
  study: document.querySelector('[data-cfd-backend]')?.getAttribute('data-cfd-backend') || '',
}));
check(
  'clicking a zh-HK case CTA opens the zh-HK simulator (/zh-HK/) preloaded with that case (hash decoded, canvas running)',
  openedZh.lang === 'zh-HK' &&
    openedZh.caseId === 'lian_li_o11_vision_compact' &&
    openedZh.path === '/zh-HK/' &&
    openedZh.hash.startsWith('#v=1') &&
    openedZh.canvas &&
    ['webgpu', 'cpu'].includes(openedZh.study),
  JSON.stringify(openedZh),
);

// English case page (root, no prefix) → English simulator at /
await contentPage.goto(urlFor('cases/antec_c5_argb/'), { waitUntil: 'domcontentloaded' });
await sleep(250);
const enCase = await contentPage.evaluate(() => ({
  lang: document.documentElement.lang,
  h1: document.querySelector('h1')?.textContent || '',
  hreflangZh: document.querySelector('link[rel="alternate"][hreflang="zh-HK"]')?.getAttribute('href') || '',
  hreflangJa: document.querySelector('link[rel="alternate"][hreflang="ja"]')?.getAttribute('href') || '',
  hreflangKo: document.querySelector('link[rel="alternate"][hreflang="ko"]')?.getAttribute('href') || '',
  ctaHref: document.querySelector('a.btn-primary[href*="#v=1"]')?.getAttribute('href') || '',
}));
check(
  'English case page (/cases/…): lang=en, reciprocal hreflang to the zh-HK / ja / ko pages and a root `/` simulator CTA',
  enCase.lang === 'en' &&
    enCase.h1 === 'Antec Constellation Series C5 ARGB ATX' &&
    enCase.hreflangZh === `${siteOrigin}/zh-HK/cases/antec_c5_argb/` &&
    enCase.hreflangJa === `${siteOrigin}/ja/cases/antec_c5_argb/` &&
    enCase.hreflangKo === `${siteOrigin}/ko/cases/antec_c5_argb/` &&
    enCase.ctaHref.startsWith('/#v=1'),
  JSON.stringify({ ...enCase, ctaHref: enCase.ctaHref.slice(0, 48) }),
);
// Simulate a fresh English visitor (no saved zh-HK preference) following the link to `/`.
await contentPage.evaluate(() => { try { localStorage.removeItem('pc-airflow-locale'); } catch { /* ignore */ } });
await contentPage.evaluate(() => document.querySelector('a.btn-primary[href*="#v=1"]')?.click());
await contentPage.waitForSelector('canvas', { timeout: 15000 });
await sleep(1000);
const openedEn = await contentPage.evaluate(() => ({
  lang: document.documentElement.lang,
  caseId: document.querySelector('#sel-case')?.value || '',
  pathname: location.pathname,
  search: location.search,
  hash: location.hash.slice(0, 5),
  title: document.title,
  explore: [...document.querySelectorAll('[data-explore-link]')].map((a) => a.getAttribute('href')),
  headerTitle: document.querySelector('header h1')?.textContent || '',
}));
check(
  'English case CTA opens the English simulator home at / with the decoded case, English header and unprefixed explore links',
  openedEn.lang === 'en' &&
    openedEn.caseId === 'antec_c5_argb' &&
    openedEn.pathname === '/' &&
    openedEn.search === '' &&
    openedEn.hash === '#v=1&' &&
    openedEn.headerTitle.includes('PC Airflow & Thermal Simulator') &&
    openedEn.explore.length === 7 &&
    openedEn.explore.every((h) => ['/cases/', '/coolers/', '/cpus/', '/gpus/', '/fans/', '/psus/', '/guides/'].some((b) => (h || '').startsWith(b))) &&
    !openedEn.explore.some((h) => (h || '').startsWith('/en/')),
  JSON.stringify({ lang: openedEn.lang, caseId: openedEn.caseId, pathname: openedEn.pathname, search: openedEn.search, explore: openedEn.explore }),
);

// Hubs: English at unprefixed paths, zh-HK under /zh-HK/.
await contentPage.goto(urlFor('gpus/'), { waitUntil: 'domcontentloaded' });
await sleep(200);
const gpuHub = await contentPage.evaluate(() => ({
  cards: document.querySelectorAll('a.card[href^="/gpus/"]').length,
  h1: document.querySelector('h1')?.textContent || '',
  lang: document.documentElement.lang,
}));
check('GPU hub (English, /gpus/) lists all 20 GPU pages under /gpus/', gpuHub.lang === 'en' && gpuHub.cards === 20 && gpuHub.h1.includes('Graphics Card Database'), JSON.stringify(gpuHub));
await contentPage.goto(urlFor('zh-HK/gpus/'), { waitUntil: 'domcontentloaded' });
await sleep(200);
const gpuHubZh = await contentPage.evaluate(() => ({
  cards: document.querySelectorAll('a.card[href^="/zh-HK/gpus/"]').length,
  h1: document.querySelector('h1')?.textContent || '',
  lang: document.documentElement.lang,
}));
check(
  'GPU hub (zh-HK, /zh-HK/gpus/) lists all 20 GPU pages under /zh-HK/gpus/',
  gpuHubZh.lang === 'zh-HK' && gpuHubZh.cards === 20 && gpuHubZh.h1.includes('顯示卡資料庫'),
  JSON.stringify(gpuHubZh),
);

// Fans hub + fan item pages (new 20-fan database).
await contentPage.goto(urlFor('zh-HK/fans/'), { waitUntil: 'domcontentloaded' });
await sleep(200);
const fansHubZh = await contentPage.evaluate(() => ({
  cards: document.querySelectorAll('a.card[href^="/zh-HK/fans/"]').length,
  h1: document.querySelector('h1')?.textContent || '',
  lang: document.documentElement.lang,
  text: (document.body.innerText || '').replace(/\s+/g, ' ').slice(0, 5000),
}));
check(
  'fan hub (zh-HK, /zh-HK/fans/) lists all 20 case fans under /zh-HK/fans/ with CFM / mmH₂O / RPM / dB(A) specs and 120 / 140 mm badges',
  fansHubZh.lang === 'zh-HK' && fansHubZh.cards === 20 && fansHubZh.h1.includes('機箱風扇資料庫') && /Noctua NF-A12x25 PWM/.test(fansHubZh.text) && /Arctic P12 Max/.test(fansHubZh.text) && /CFM/.test(fansHubZh.text) && /dB\(A\)/.test(fansHubZh.text),
  JSON.stringify({ cards: fansHubZh.cards, h1: fansHubZh.h1 }),
);
await contentPage.goto(urlFor('fans/'), { waitUntil: 'domcontentloaded' });
await sleep(200);
const fansHubEn = await contentPage.evaluate(() => ({
  cards: document.querySelectorAll('a.card[href^="/fans/"]').length,
  h1: document.querySelector('h1')?.textContent || '',
  lang: document.documentElement.lang,
}));
check('fan hub (English, /fans/) lists all 20 case fans under /fans/', fansHubEn.lang === 'en' && fansHubEn.cards === 20 && fansHubEn.h1.includes('Case Fan Database'), JSON.stringify(fansHubEn));
await contentPage.goto(urlFor('zh-HK/fans/noctua_nf_a12x25_pwm/'), { waitUntil: 'domcontentloaded' });
await sleep(250);
const fanPage = await contentPage.evaluate(() => {
  const box = document.querySelector('[data-buy-box]');
  const buy = box?.querySelector('a[data-buy-link="fan"]');
  return {
    lang: document.documentElement.lang,
    h1: document.querySelector('h1')?.textContent || '',
    canonical: document.querySelector('link[rel="canonical"]')?.getAttribute('href') || '',
    ldTypes: [...document.querySelectorAll('script[type="application/ld+json"]')].flatMap((s) => { try { const j = JSON.parse(s.textContent || '{}'); return Array.isArray(j['@graph']) ? j['@graph'].map((x) => x['@type']) : [j['@type']]; } catch { return []; } }),
    faqs: document.querySelectorAll('article details').length,
    text: (document.body.innerText || '').replace(/\s+/g, ' '),
    cta: document.querySelector('a.btn-primary[href*="#v=1"]')?.getAttribute('href') || '',
    langMenu: document.querySelectorAll('details.lang-menu .lang-list a').length,
    buyHref: buy?.getAttribute('href') || '',
    buyTarget: buy?.getAttribute('target') || '',
    buyRel: buy?.getAttribute('rel') || '',
    buyId: buy?.getAttribute('data-buy-id') || '',
    disclosure: document.querySelector('[data-affiliate-disclosure]')?.textContent || '',
  };
});
check(
  'zh-HK fan page (Noctua NF-A12x25 PWM): lang=zh-HK, localized h1, canonical, Product+FAQPage+BreadcrumbList JSON-LD, 3 FAQs, spec numbers (120 mm / 60.1 CFM / 2000 RPM / 22.6 dB(A)), 4-language switcher, Amazon buy box (tagged, new tab, sponsored) & disclosure',
  fanPage.lang === 'zh-HK' &&
    fanPage.h1 === 'Noctua NF-A12x25 PWM' &&
    fanPage.canonical === `${siteOrigin}/zh-HK/fans/noctua_nf_a12x25_pwm/` &&
    fanPage.ldTypes.includes('Product') &&
    fanPage.ldTypes.includes('FAQPage') &&
    fanPage.ldTypes.includes('BreadcrumbList') &&
    fanPage.faqs >= 3 &&
    fanPage.text.includes('120 mm') &&
    fanPage.text.includes('60.1 CFM') &&
    fanPage.text.includes('2000 RPM') &&
    fanPage.text.includes('22.6 dB(A)') &&
    fanPage.langMenu === 4 &&
    fanPage.buyId === 'noctua_nf_a12x25_pwm' &&
    /^https:\/\/www\.amazon\.com\/(?:dp\/[A-Z0-9]{10}|s\?k=[^&]+&tag=pcairflowsim-20)/.test(fanPage.buyHref) &&
    fanPage.buyHref.includes('tag=pcairflowsim-20') &&
    fanPage.buyTarget === '_blank' &&
    fanPage.buyRel === 'sponsored nofollow noopener noreferrer' &&
    fanPage.disclosure.includes('作為 Amazon Associate'),
  JSON.stringify({ lang: fanPage.lang, h1: fanPage.h1, faqs: fanPage.faqs, cta: fanPage.cta.slice(0, 60), href: fanPage.buyHref.replace('https://www.amazon.com/', '') }),
);
// Clicking the fan page CTA opens the simulator with that fan model preselected.
check('fan page CTA is a /zh-HK/ simulator deep link carrying fan=noctua_nf_a12x25_pwm', fanPage.cta.startsWith('/zh-HK/#v=1') && fanPage.cta.includes('fan=noctua_nf_a12x25_pwm'));
await contentPage.evaluate(() => document.querySelector('a.btn-primary[href*="#v=1"]')?.click());
await contentPage.waitForSelector('canvas', { timeout: 15000 });
await sleep(1100);
await expandSidebarSections(contentPage, ['airflow']);
const openedFan = await contentPage.evaluate(() => ({
  lang: document.documentElement.lang,
  path: location.pathname,
  hashFan: new URLSearchParams(location.hash.slice(1)).get('fan'),
  selFan: document.querySelector('#sel-fan')?.value || '',
  pill: document.querySelector('[data-hw-btn="fan"]')?.getAttribute('data-hw-current') || '',
  pillText: (document.querySelector('[data-hw-btn="fan"]')?.textContent || '').replace(/\s+/g, ' ').trim(),
  cfms: (document.querySelector('[data-sidebar-section="airflow"]').closest('section').innerText.match(/\d+\.\d CFM/g) || []).slice(0, 2),
}));
check(
  'clicking the fan CTA opens the zh-HK simulator (/zh-HK/) preloaded with the Noctua NF-A12x25 fan (hash, hidden #sel-fan, in-canvas pill & intake airflow all reflect the fan model)',
  openedFan.lang === 'zh-HK' &&
    openedFan.path === '/zh-HK/' &&
    openedFan.hashFan === 'noctua_nf_a12x25_pwm' &&
    openedFan.selFan === 'noctua_nf_a12x25_pwm' &&
    openedFan.pill === 'noctua_nf_a12x25_pwm' &&
    /NF-A12x25/.test(openedFan.pillText) &&
    parseFloat(openedFan.cfms[0]) < 205.7,
  JSON.stringify(openedFan),
);

// PSU hub + PSU item pages (new 20-PSU database with waste-heat table).
await contentPage.goto(urlFor('zh-HK/psus/'), { waitUntil: 'domcontentloaded' });
await sleep(200);
const psusHubZh = await contentPage.evaluate(() => ({
  cards: document.querySelectorAll('a.card[href^="/zh-HK/psus/"]').length,
  h1: document.querySelector('h1')?.textContent || '',
  lang: document.documentElement.lang,
  text: (document.body.innerText || '').replace(/\s+/g, ' ').slice(0, 6000),
}));
check(
  'PSU hub (zh-HK, /zh-HK/psus/) lists all 20 power supplies under /zh-HK/psus/ with wattage, 80 PLUS rating & gaming waste-heat estimate',
  psusHubZh.lang === 'zh-HK' &&
    psusHubZh.cards === 20 &&
    psusHubZh.h1.includes('電源供應器資料庫') &&
    /Corsair RM850x \(2024\)/.test(psusHubZh.text) &&
    /be quiet! Dark Power 13 1000W/.test(psusHubZh.text) &&
    /80 PLUS/.test(psusHubZh.text) &&
    /廢熱/.test(psusHubZh.text) &&
    /850 W/.test(psusHubZh.text),
  JSON.stringify({ cards: psusHubZh.cards, h1: psusHubZh.h1 }),
);
await contentPage.goto(urlFor('psus/'), { waitUntil: 'domcontentloaded' });
await sleep(200);
const psusHubEn = await contentPage.evaluate(() => ({
  cards: document.querySelectorAll('a.card[href^="/psus/"]').length,
  h1: document.querySelector('h1')?.textContent || '',
  lang: document.documentElement.lang,
}));
check('PSU hub (English, /psus/) lists all 20 power supplies under /psus/', psusHubEn.lang === 'en' && psusHubEn.cards === 20 && psusHubEn.h1.includes('Power Supply Database'), JSON.stringify(psusHubEn));
await contentPage.goto(urlFor('zh-HK/psus/bequiet_dark_power_13_1000w/'), { waitUntil: 'domcontentloaded' });
await sleep(250);
const psuPage = await contentPage.evaluate(() => {
  const box = document.querySelector('[data-buy-box]');
  const buy = box?.querySelector('a[data-buy-link="psu"]');
  return {
    lang: document.documentElement.lang,
    h1: document.querySelector('h1')?.textContent || '',
    canonical: document.querySelector('link[rel="canonical"]')?.getAttribute('href') || '',
    ldTypes: [...document.querySelectorAll('script[type="application/ld+json"]')].flatMap((s) => { try { const j = JSON.parse(s.textContent || '{}'); return Array.isArray(j['@graph']) ? j['@graph'].map((x) => x['@type']) : [j['@type']]; } catch { return []; } }),
    faqs: document.querySelectorAll('article details').length,
    text: (document.body.innerText || '').replace(/\s+/g, ' '),
    cta: document.querySelector('a.btn-primary[href*="#v=1"]')?.getAttribute('href') || '',
    langMenu: document.querySelectorAll('details.lang-menu .lang-list a').length,
    buyHref: buy?.getAttribute('href') || '',
    buyTarget: buy?.getAttribute('target') || '',
    buyRel: buy?.getAttribute('rel') || '',
    buyId: buy?.getAttribute('data-buy-id') || '',
    buyKind: buy?.getAttribute('data-buy-kind') || '',
    disclosure: document.querySelector('[data-affiliate-disclosure]')?.textContent || '',
    heatRows: document.querySelectorAll('article table tbody tr').length,
  };
});
check(
  'zh-HK PSU page (be quiet! Dark Power 13 1000W): lang=zh-HK, localized h1, canonical, Product+FAQPage+BreadcrumbList JSON-LD, 3 FAQs, spec numbers (1000 W / 80 PLUS Titanium / 94% / 175 mm / 135 mm), 4-language switcher, verified-ASIN Amazon buy box (B0BS91Y54H, tagged, new tab, sponsored) & disclosure',
  psuPage.lang === 'zh-HK' &&
    psuPage.h1 === 'be quiet! Dark Power 13 1000W' &&
    psuPage.canonical === `${siteOrigin}/zh-HK/psus/bequiet_dark_power_13_1000w/` &&
    psuPage.ldTypes.includes('Product') &&
    psuPage.ldTypes.includes('FAQPage') &&
    psuPage.ldTypes.includes('BreadcrumbList') &&
    psuPage.faqs >= 3 &&
    psuPage.text.includes('1000 W') &&
    psuPage.text.includes('80 PLUS Titanium') &&
    psuPage.text.includes('94%') &&
    psuPage.text.includes('175 mm') &&
    psuPage.text.includes('135 mm') &&
    psuPage.text.includes('電源負載與廢熱') &&
    psuPage.langMenu === 4 &&
    psuPage.buyId === 'bequiet_dark_power_13_1000w' &&
    psuPage.buyKind === 'product' &&
    psuPage.buyHref === 'https://www.amazon.com/dp/B0BS91Y54H?tag=pcairflowsim-20' &&
    psuPage.buyTarget === '_blank' &&
    psuPage.buyRel === 'sponsored nofollow noopener noreferrer' &&
    psuPage.disclosure.includes('作為 Amazon Associate'),
  JSON.stringify({ lang: psuPage.lang, h1: psuPage.h1, faqs: psuPage.faqs, heatRows: psuPage.heatRows, href: psuPage.buyHref.replace('https://www.amazon.com/', '') }),
);
check(
  'PSU page CTA is a /zh-HK/ simulator deep link carrying psu=bequiet_dark_power_13_1000w (and its waste-heat table lists idle / gaming / stress rows)',
  psuPage.cta.startsWith('/zh-HK/#v=1') && psuPage.cta.includes('psu=bequiet_dark_power_13_1000w') && psuPage.text.includes('待機') && psuPage.text.includes('打機') && psuPage.text.includes('滿載') && psuPage.text.includes('＋40 W') && psuPage.text.includes('39.3 W') && psuPage.text.includes('62%'),
);
await contentPage.evaluate(() => document.querySelector('a.btn-primary[href*="#v=1"]')?.click());
await contentPage.waitForSelector('canvas', { timeout: 15000 });
await sleep(1200);
const openedPsu = await contentPage.evaluate(() => {
  const c = document.querySelector('[data-psu-heat]');
  return {
    lang: document.documentElement.lang,
    path: location.pathname,
    hashPsu: new URLSearchParams(location.hash.slice(1)).get('psu'),
    selPsu: document.querySelector('#sel-psu')?.value || '',
    pill: document.querySelector('[data-hw-btn="psu"]')?.getAttribute('data-hw-current') || '',
    pillText: (document.querySelector('[data-hw-btn="psu"]')?.textContent || '').replace(/\s+/g, ' ').trim(),
    cardId: c?.getAttribute('data-psu-id') || '',
    heat: parseFloat(c?.getAttribute('data-psu-heat') || '0'),
    loadW: parseFloat(c?.getAttribute('data-psu-load-w') || '0'),
    cardText: (c?.textContent || '').replace(/\s+/g, ' '),
  };
});
check(
  'clicking the PSU CTA opens the zh-HK simulator (/zh-HK/) preloaded with the Dark Power 13 1000W (hash, hidden #sel-psu, in-canvas PSU pill & ResultPanel waste-heat card all reflect the PSU; heat = DC load × (1/0.94 − 1), well below the same build with the 90% default RM850x: DC load × (1/0.9 − 1))',
  openedPsu.lang === 'zh-HK' &&
    openedPsu.path === '/zh-HK/' &&
    openedPsu.hashPsu === 'bequiet_dark_power_13_1000w' &&
    openedPsu.selPsu === 'bequiet_dark_power_13_1000w' &&
    openedPsu.pill === 'bequiet_dark_power_13_1000w' &&
    /Dark Power 13/.test(openedPsu.pillText) &&
    openedPsu.cardId === 'bequiet_dark_power_13_1000w' &&
    openedPsu.loadW > 400 &&
    Math.abs(openedPsu.heat - openedPsu.loadW * (1 / 0.94 - 1)) < 0.15 &&
    openedPsu.heat < openedPsu.loadW * (1 / 0.9 - 1) - 20 &&
    /94%/.test(openedPsu.cardText) &&
    /1000 W/.test(openedPsu.cardText),
  JSON.stringify(openedPsu),
);
// Tagged-search fallback on a PSU page without an exact Amazon.com listing (raw HTML).
const psuFallbackHtml = await fetch(new URL('/zh-HK/psus/seasonic_prime_tx_1000/', BASE)).then((r) => r.text());
const psuFallbackBox = (psuFallbackHtml.match(/<section class="buy-box"[\s\S]*?<\/section>/) || [''])[0];
check(
  'zh-HK PSU page without an exact Amazon.com listing (Seasonic PRIME TX-1000) falls back to a tagged Amazon search link (data-buy-kind="search") in its Where-to-buy box',
  psuFallbackBox.includes('data-buy-id="seasonic_prime_tx_1000"') &&
    psuFallbackBox.includes('href="https://www.amazon.com/s?k=Seasonic%20PRIME%20TX-1000&amp;tag=pcairflowsim-20"') &&
    psuFallbackBox.includes('data-buy-kind="search"') &&
    psuFallbackBox.includes('target="_blank"') &&
    psuFallbackBox.includes('rel="sponsored nofollow noopener noreferrer"') &&
    (psuFallbackHtml.match(/href="https:\/\/www\.amazon\.com\//g) || []).length === [...psuFallbackHtml.matchAll(/<a [^>]*data-buy-link="[^"]+"[^>]*>/g)].length,
  psuFallbackBox.includes('s?k=Seasonic') ? 'search fallback ok' : 'missing fallback link',
);

// Affiliate purchase blocks on hardware pages & guides (raw HTML checks).
const caseBuyHtml = await fetch(new URL('/zh-HK/cases/lian_li_o11_vision_compact/', BASE)).then((r) => r.text());
const caseBuyLinks = [...caseBuyHtml.matchAll(/<a [^>]*data-buy-link="[^"]+"[^>]*>/g)].map((m) => m[0]);
const caseMainBox = (caseBuyHtml.match(/<section class="buy-box"[\s\S]*?<\/section>/) || [''])[0];
check(
  'zh-HK case page “Where to buy”: main buy box for the exact case (ASIN B0DJPV8XG3, tag pcairflowsim-20, target _blank, rel sponsored nofollow noopener noreferrer) + ≥15 inline Buy links in the compatibility table, all direct amazon.com links with no untagged Amazon hrefs',
  caseMainBox.includes('data-buy-id="lian_li_o11_vision_compact"') &&
    caseMainBox.includes('href="https://www.amazon.com/dp/B0DJPV8XG3?tag=pcairflowsim-20"') &&
    caseMainBox.includes('target="_blank"') &&
    caseMainBox.includes('rel="sponsored nofollow noopener noreferrer"') &&
    caseMainBox.includes('邊度買') &&
    caseBuyLinks.length >= 15 &&
    caseBuyLinks.every((a) => /rel="sponsored nofollow noopener noreferrer"/.test(a) && /target="_blank"/.test(a) && /tag=pcairflowsim-20/.test(a)) &&
    (caseBuyHtml.match(/href="https:\/\/www\.amazon\.com\//g) || []).length === caseBuyLinks.length &&
    caseBuyHtml.includes('作為 Amazon Associate') &&
    /<span data-affiliate-disclosure>/.test(caseBuyHtml),
  `${caseBuyLinks.length} buy links · main ${caseMainBox.includes('dp/B0DJPV8XG3') ? 'ASIN ok' : 'missing'}`,
);
const guideBuyHtml = await fetch(new URL('/guides/positive-vs-negative-pressure/', BASE)).then((r) => r.text());
const guideBuyLinks = [...guideBuyHtml.matchAll(/<a [^>]*data-buy-link="[^"]+"[^>]*>/g)].map((m) => m[0]);
check(
  'English guide page carries a “Related hardware” box with 3 tagged Amazon buy links (fan / fan / case) + disclosure, no main-item buy box',
  guideBuyHtml.includes('data-related-hardware') &&
    guideBuyLinks.length === 3 &&
    guideBuyLinks.map((a) => a.match(/data-buy-link="([^"]+)"/)?.[1]).join(',') === 'fan,fan,case' &&
    guideBuyLinks.every((a) => /tag=pcairflowsim-20/.test(a) && /rel="sponsored nofollow noopener noreferrer"/.test(a)) &&
    !guideBuyHtml.includes('class="buy-box"') &&
    guideBuyHtml.includes('As an Amazon Associate I earn from qualifying purchases.'),
  `${guideBuyLinks.length} guide buy links`,
);

// `/` IS the English simulator home (same SPA app as /zh-HK/, English static head, self canonical).
// Clear the saved build & saved language so `/` opens the default build as a fresh English visitor.
await contentPage.evaluate((key) => {
  try {
    localStorage.removeItem(key);
    localStorage.removeItem('pc-airflow-locale');
  } catch {
    /* ignore */
  }
}, CONFIG_KEY);
await contentPage.goto(BASE, { waitUntil: 'domcontentloaded' });
await contentPage.waitForSelector('canvas', { timeout: 15000 });
await sleep(1100);
const enHome = await contentPage.evaluate(() => {
  const popup = document.querySelector('[data-intro-popup]');
  const introBtn = document.querySelector('header [data-intro-open]');
  return {
    lang: document.documentElement.lang,
    title: document.title,
    canonical: document.querySelector('link[rel="canonical"]')?.getAttribute('href') || '',
    pathname: location.pathname,
    toggle: (document.querySelector('[data-lang-toggle]')?.textContent || '').trim(),
    headerTitle: document.querySelector('header h1')?.textContent || '',
    caseId: document.querySelector('#sel-case')?.value || '',
    canvas: !!document.querySelector('canvas'),
    temps: document.querySelector('canvas')?.getAttribute('data-temps') || '',
    introBtnText: (introBtn?.textContent || '').trim(),
    introBtnVisible: !!introBtn && introBtn.offsetParent !== null,
    popupInDom: !!popup,
    popupHidden: !popup || popup.offsetParent === null,
    exploreInDom: !!document.querySelector('[data-home-explore]'),
    hubs: ['/cases/', '/coolers/', '/cpus/', '/gpus/', '/fans/', '/psus/', '/guides/'].every((h) => !!document.querySelector(`[data-home-explore] a[href="${h}"]`)),
    guides: document.querySelectorAll('[data-explore-guide]').length,
    faqs: document.querySelectorAll('[data-home-explore] details').length,
  };
});
check(
  'English home (/) IS the simulator in English: root URL & root canonical, English head, canvas + default build; intro content lives in a hidden popup with 7 unprefixed hub links (incl. /fans/ & /psus/), 6 guides & 4 FAQs',
  enHome.lang === 'en' &&
    enHome.title.includes('PC Airflow') &&
    enHome.canonical === `${siteOrigin}/` &&
    enHome.pathname === '/' &&
    enHome.toggle === 'English' &&
    enHome.headerTitle.includes('PC Airflow & Thermal Simulator') &&
    enHome.caseId === 'lian_li_o11_vision_compact' &&
    enHome.canvas &&
    enHome.temps === 'CPU 55.7°C · GPU 62.1°C' &&
    enHome.introBtnVisible &&
    enHome.introBtnText === 'Overview' &&
    enHome.popupInDom &&
    enHome.popupHidden &&
    enHome.exploreInDom &&
    enHome.hubs &&
    enHome.guides === 6 &&
    enHome.faqs === 4,
  JSON.stringify({ lang: enHome.lang, path: enHome.pathname, caseId: enHome.caseId, introBtn: enHome.introBtnText, hidden: enHome.popupHidden, guides: enHome.guides, faqs: enHome.faqs }),
);
// Open the intro popup from the top-right header button: dialog visible, content readable, Esc closes it.
await contentPage.click('header [data-intro-open]');
await sleep(350);
const introOpenState = await contentPage.evaluate(() => {
  const popup = document.querySelector('[data-intro-popup]');
  return {
    visible: !!popup && popup.offsetParent !== null,
    role: popup?.getAttribute('role') || '',
    modal: popup?.getAttribute('aria-modal') || '',
    title: popup?.querySelector('#intro-page-title')?.textContent || '',
    hubsVisible: ['/cases/', '/coolers/', '/cpus/', '/gpus/', '/fans/', '/psus/', '/guides/'].every((h) => {
      const a = popup?.querySelector(`a[href="${h}"]`);
      return !!a && a.offsetParent !== null;
    }),
    faqsVisible: !!popup && [...popup.querySelectorAll('details')].length === 4 && [...popup.querySelectorAll('details')].every((d) => d.offsetParent !== null),
    overflow: document.body.style.overflow,
    focused: document.activeElement?.hasAttribute('data-intro-close') || false,
  };
});
check(
  'clicking the top-right intro button opens the popup: dialog visible with 7 hub links, 6 guide cards, 4 FAQs, scroll lock and focus on close',
  introOpenState.visible &&
    introOpenState.role === 'dialog' &&
    introOpenState.modal === 'true' &&
    introOpenState.title === 'About the simulator' &&
    introOpenState.hubsVisible &&
    introOpenState.faqsVisible &&
    introOpenState.overflow === 'hidden' &&
    introOpenState.focused,
  JSON.stringify(introOpenState),
);
await contentPage.screenshot({ path: path.join(OUT, 'content-en-home-intro-popup.png') });
await contentPage.keyboard.press('Escape');
await sleep(320);
const introClosedState = await contentPage.evaluate(() => {
  const popup = document.querySelector('[data-intro-popup]');
  return { hidden: !popup || popup.offsetParent === null, overflow: document.body.style.overflow, stillInDom: !!document.querySelector('[data-home-explore]') };
});
check(
  'Esc closes the intro popup, restores page scrolling and keeps the content in the DOM (hidden)',
  introClosedState.hidden && introClosedState.overflow === '' && introClosedState.stillInDom,
  JSON.stringify(introClosedState),
);
// Reopen & close via the close button.
await contentPage.click('header [data-intro-open]');
await sleep(300);
await contentPage.click('[data-intro-close]');
await sleep(300);
check(
  'the popup close button dismisses the dialog too',
  await contentPage.evaluate(() => {
    const p = document.querySelector('[data-intro-popup]');
    return !p || p.offsetParent === null;
  }),
);
await contentPage.screenshot({ path: path.join(OUT, 'content-en-home.png') });

// zh-HK home (/zh-HK/) IS the simulator with the same intro popup (zh-HK)
await contentPage.evaluate(() => {
  try {
    localStorage.setItem('pc-airflow-locale', 'zh-HK');
  } catch {
    /* ignore */
  }
});
await contentPage.evaluate((key) => { try { localStorage.removeItem(key); } catch { /* ignore */ } }, CONFIG_KEY);
await contentPage.goto(BASE, { waitUntil: 'domcontentloaded' });
await contentPage.waitForSelector('canvas', { timeout: 15000 });
await sleep(1000);
const zhHome = await contentPage.evaluate(() => {
  const popup = document.querySelector('[data-intro-popup]');
  const introBtn = document.querySelector('header [data-intro-open]');
  return {
    lang: document.documentElement.lang,
    canonical: document.querySelector('link[rel="canonical"]')?.getAttribute('href') || '',
    pathname: location.pathname,
    canvas: !!document.querySelector('canvas'),
    temps: document.querySelector('canvas')?.getAttribute('data-temps') || '',
    introBtnText: (introBtn?.textContent || '').trim(),
    popupHidden: !popup || popup.offsetParent === null,
    hubs: ['/zh-HK/cases/', '/zh-HK/coolers/', '/zh-HK/cpus/', '/zh-HK/gpus/', '/zh-HK/fans/', '/zh-HK/psus/', '/zh-HK/guides/'].every((h) => !!document.querySelector(`[data-home-explore] a[href="${h}"]`)),
    guides: document.querySelectorAll('[data-explore-guide]').length,
    faqs: document.querySelectorAll('[data-home-explore] details').length,
    introInsideMain: !!document.querySelector('main [data-home-explore]'),
  };
});
check(
  'zh-HK home (/zh-HK/) IS the simulator: saved zh-HK preference sends `/` to /zh-HK/, intro content lives in a hidden popup (not in <main>), button reads 介紹, hub links under /zh-HK/',
  zhHome.lang === 'zh-HK' &&
    zhHome.canonical === `${siteOrigin}/zh-HK/` &&
    zhHome.pathname === '/zh-HK/' &&
    zhHome.canvas &&
    zhHome.temps === 'CPU 55.7°C · GPU 62.1°C' &&
    zhHome.introBtnText === '介紹' &&
    zhHome.popupHidden &&
    !zhHome.introInsideMain &&
    zhHome.hubs &&
    zhHome.guides === 6 &&
    zhHome.faqs === 4,
  JSON.stringify({ lang: zhHome.lang, path: zhHome.pathname, btn: zhHome.introBtnText, hidden: zhHome.popupHidden, guides: zhHome.guides, faqs: zhHome.faqs }),
);

// Japanese home (/ja/) & Korean home (/ko/)
const readLocalizedHome = () =>
  contentPage.evaluate(() => {
    const popup = document.querySelector('[data-intro-popup]');
    const introBtn = document.querySelector('header [data-intro-open]');
    return {
      lang: document.documentElement.lang,
      pathname: location.pathname,
      canonical: document.querySelector('link[rel="canonical"]')?.getAttribute('href') || '',
      headerTitle: document.querySelector('header h1')?.textContent || '',
      toggle: (document.querySelector('[data-lang-toggle]')?.textContent || '').trim(),
      introBtnText: (introBtn?.textContent || '').trim(),
      popupInDom: !!popup,
      popupHidden: !popup || popup.offsetParent === null,
      introTitle: popup?.querySelector('#intro-page-title')?.textContent || '',
      guides: document.querySelectorAll('[data-explore-guide]').length,
      faqs: document.querySelectorAll('[data-home-explore] details').length,
    };
  });
await contentPage.evaluate((key) => { try { localStorage.removeItem(key); } catch { /* ignore */ } }, CONFIG_KEY);
await contentPage.goto(urlFor('ja/'), { waitUntil: 'domcontentloaded' });
await contentPage.waitForSelector('canvas', { timeout: 15000 });
await sleep(1000);
const jaHome = await readLocalizedHome();
jaHome.hubs = await contentPage.evaluate(() => ['/ja/cases/', '/ja/coolers/', '/ja/cpus/', '/ja/gpus/', '/ja/fans/', '/ja/psus/', '/ja/guides/'].every((h) => !!document.querySelector(`[data-home-explore] a[href="${h}"]`)));
check(
  'Japanese home (/ja/) IS the Japanese simulator: lang=ja, /ja/ canonical, Japanese header, intro button 紹介, hidden popup シミュレーターについて, 7 /ja/ hub links (incl. /ja/fans/ & /ja/psus/), 6 guides & 4 FAQs',
  jaHome.lang === 'ja' &&
    jaHome.pathname === '/ja/' &&
    jaHome.canonical === `${siteOrigin}/ja/` &&
    jaHome.headerTitle.includes('PC エアフロー＆サーマルシミュレーター') &&
    jaHome.toggle === '日本語' &&
    jaHome.introBtnText === '紹介' &&
    jaHome.popupInDom &&
    jaHome.popupHidden &&
    jaHome.introTitle === 'シミュレーターについて' &&
    jaHome.hubs &&
    jaHome.guides === 6 &&
    jaHome.faqs === 4,
  JSON.stringify({ lang: jaHome.lang, title: jaHome.headerTitle, btn: jaHome.introBtnText, intro: jaHome.introTitle, hubs: jaHome.hubs, guides: jaHome.guides, faqs: jaHome.faqs }),
);
await contentPage.screenshot({ path: path.join(OUT, 'content-ja-home.png') });
await contentPage.evaluate((key) => { try { localStorage.removeItem(key); } catch { /* ignore */ } }, CONFIG_KEY);
await contentPage.goto(urlFor('ko/'), { waitUntil: 'domcontentloaded' });
await contentPage.waitForSelector('canvas', { timeout: 15000 });
await sleep(1000);
const koHome = await readLocalizedHome();
koHome.hubs = await contentPage.evaluate(() => ['/ko/cases/', '/ko/coolers/', '/ko/cpus/', '/ko/gpus/', '/ko/fans/', '/ko/psus/', '/ko/guides/'].every((h) => !!document.querySelector(`[data-home-explore] a[href="${h}"]`)));
check(
  'Korean home (/ko/) IS the Korean simulator: lang=ko, /ko/ canonical, Korean header, intro button 소개, hidden popup 시뮬레이터 소개, 7 /ko/ hub links (incl. /ko/fans/ & /ko/psus/), 6 guides & 4 FAQs',
  koHome.lang === 'ko' &&
    koHome.pathname === '/ko/' &&
    koHome.canonical === `${siteOrigin}/ko/` &&
    koHome.headerTitle.includes('PC 공기흐름·열 시뮬레이터') &&
    koHome.toggle === '한국어' &&
    koHome.introBtnText === '소개' &&
    koHome.popupInDom &&
    koHome.popupHidden &&
    koHome.introTitle === '시뮬레이터 소개' &&
    koHome.hubs &&
    koHome.guides === 6 &&
    koHome.faqs === 4,
  JSON.stringify({ lang: koHome.lang, title: koHome.headerTitle, btn: koHome.introBtnText, intro: koHome.introTitle, hubs: koHome.hubs, guides: koHome.guides, faqs: koHome.faqs }),
);
await contentPage.screenshot({ path: path.join(OUT, 'content-ko-home.png') });
// The browser profile is shared: restore zh-HK for the sections below.
await contentPage.evaluate(() => { try { localStorage.setItem('pc-airflow-locale', 'zh-HK'); } catch { /* ignore */ } });

// Mobile layout of a content page
await contentPage.setViewport({ width: 390, height: 844, deviceScaleFactor: 1 });
await contentPage.goto(urlFor('zh-HK/cases/lian_li_o11_vision_compact/'), { waitUntil: 'domcontentloaded' });
await sleep(250);
const contentOverflow = await contentPage.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
check('content pages are responsive (no horizontal overflow at 390px)', contentOverflow <= 0, `overflow=${contentOverflow}px`);
await contentPage.close();

console.log('\n=== 17. Exhaust recirculation: hot exhaust pulled back in by a nearby intake ===');
{
  const recircPage = await newPage({ width: 1440, height: 1000, deviceScaleFactor: 1 });
  const recircHash =
    'v=1&case=lian_li_o11_vision_compact&cpu=amd_9800x3d&gpu=rtx_5080&cooler=noctua_nh_d15_g2&amb=24&load=gaming&glass=0&dir=r2l&fans=top_1%3Ai65%2Ctop_2%3Ae65%2Ctop_3%3An0%2Cside_1%3Ai70%2Cside_2%3Ai70%2Cside_3%3Ai70%2Cbot_1%3Ai70%2Cbot_2%3Ai70%2Cbot_3%3Ai70%2Crear_1%3Ae70%2Crear_2%3An0';
  await recircPage.goto(`${BASE}#${recircHash}`, { waitUntil: 'domcontentloaded' });
  await recircPage.waitForSelector('canvas');
  await sleep(1000);
  await expandSidebarSections(recircPage, ['airflow', 'diagnostics']);
  const readRecirc = () =>
    recircPage.evaluate(() => {
      const el = document.querySelector('[data-exhaust-recirc]');
      const fans = new URLSearchParams(location.hash.slice(1)).get('fans') || '';
      const top1 = fans.split(',').find((x) => x.startsWith('top_1:')) || '';
      return {
        rise: Number(el?.getAttribute('data-exhaust-recirc') || '0'),
        level: el?.getAttribute('data-exhaust-recirc-level') || '',
        text: el ? (el.textContent || '').replace(/\s+/g, ' ').trim() : '',
        body: document.body.innerText || '',
        top1: top1.split(':')[1] || '',
      };
    });
  const r1 = await readRecirc();
  check(
    'exhaust recirculation detected: top_2 (exhaust) → top_1 (intake) raises intake air, lists the pair and raises the diagnostic',
    r1.level === (r1.rise>=2.5?'high':'some') &&
      r1.rise >= 0.4 &&
      /排風熱空氣回吸|Exhaust recirculation/.test(r1.text) &&
      /上中\s*→\s*上左|Top 2\s*→\s*Top 1/.test(r1.text) &&
      /直接吸返機箱|pulled straight back into the case/.test(r1.body) &&
      r1.top1 === 'i65',
    JSON.stringify({ rise: r1.rise, level: r1.level, top1: r1.top1 }),
  );
  await recircPage.evaluate(() => window.scrollTo(0, 0));
  await sleep(150);

  // Visual overlay: legend pill in the toolbar + dashed orange loops drawn in the gap above the case.
  await recircPage.$eval('[data-flow-vectors]',b=>b.click());
  await sleep(300);
  const scanOverlay = () =>
    recircPage.evaluate(() => {
      const pill = document.querySelector('[data-canvas-recirc]');
      const c = document.querySelector('canvas');
      const ctx = c?.getContext('2d');
      if (!c || !ctx) return { pill: pill ? 'present' : '', orange: -1, band: [0, 0] };
      const rect = c.getBoundingClientRect();
      const dpr = rect.width > 0 ? c.width / rect.width : 1;
      const cssW = c.width / dpr;
      const cssH = c.height / dpr;
      const pad = Math.max(22,Math.ceil(c.clientWidth*.12/(447.5/446.4+.24)));
      const caseH = (cssW - pad * 2) / (447.5 / 446.4);
      const caseY = cssH - pad - caseH;
      const y0 = Math.round(54 * dpr);
      const y1 = Math.round((caseY - 2) * dpr);
      const img = ctx.getImageData(0, y0, c.width, Math.max(1, y1 - y0)).data;
      let orange = 0;
      for (let i = 0; i < img.length; i += 4) {
        const r = img[i];
        const g = img[i + 1];
        const b = img[i + 2];
        const a = img[i + 3];
        if (a > 140 && r > 200 && g > 80 && g < 200 && b < 150 && r - b > 70) orange++;
      }
      return { pill: pill ? (pill.textContent || '').replace(/\s+/g, ' ').trim() : '', orange, band: [y0, y1] };
    });
  const overlay1 = await scanOverlay();
  const riseLabel = `+${r1.rise.toFixed(1)}°C`;
  check(
    `canvas overlay: toolbar legend shows “熱風回吸 ${riseLabel}” (the recirculation rise reported by the panel) and dashed orange recirculation loops are drawn in the gap above the case`,
    (overlay1.pill || '').includes(`熱風回吸 ${riseLabel}`) || (overlay1.pill || '').includes(`Exhaust recirc ${riseLabel}`) ? overlay1.orange > 120 : false,
    JSON.stringify({ pill: overlay1.pill, orange: overlay1.orange, band: overlay1.band }),
  );
  await recircPage.screenshot({ path: path.join(OUT, 'recirc-active.png') });
  // Click top_1 on the canvas (intake → exhaust): the recirculation pair disappears.
  const clickPt = await recircPage.evaluate(
    (sx, sy, asp) => {
      const c = document.querySelector('canvas');
      const r = c.getBoundingClientRect();
      const pad = Math.max(22,Math.ceil(c.clientWidth*.12/(asp+.24)));
      const caseW = r.width - pad * 2;
      const scale = caseW / asp;
      const caseY = r.height - pad - caseW / asp;
      return { x: r.left + pad + sx * scale, y: r.top + caseY + sy * scale };
    },
    0.24 * (447.5 / 446.4),
    0.04,
    447.5 / 446.4,
  );
  await recircPage.mouse.click(clickPt.x, clickPt.y);
  await sleep(550);
  const r2 = await readRecirc();
  check(
    'flipping top_1 from intake to exhaust removes the recirculation: card shows none, diagnostic gone, intake air cools (top_1 e65)',
    r2.level === 'none' &&
      r2.rise < 0.05 &&
      !/直接吸返機箱|pulled straight back into the case/.test(r2.body) &&
      r2.top1 === 'e65' &&
      /無|None/.test(r2.text),
    JSON.stringify({ rise: r2.rise, level: r2.level, top1: r2.top1 }),
  );
  const overlay2 = await scanOverlay();
  check(
    'flipping the intake to exhaust also clears the canvas overlay: legend pill gone and the orange loop pixels above the case disappear',
    overlay2.pill === '' && overlay2.orange < 60,
    JSON.stringify(overlay2),
  );
  await recircPage.close();
}

console.log('\n=== 18. Auto-saved build per visitor, share-hash precedence & corrupt-storage resilience ===');
{
  const savePage = await newPage({ width: 1440, height: 1000, deviceScaleFactor: 1 });
  await gotoFreshDefault(savePage);
  await savePage.waitForSelector('canvas');
  await sleep(900);
  const fresh = await savePage.evaluate(() => ({
    caseId: document.querySelector('#sel-case')?.value || '',
    note: (document.querySelector('[data-autosave-note]')?.textContent || '').trim(),
  }));
  check(
    'fresh default build loads with the auto-save footer note',
    fresh.caseId === 'lian_li_o11_vision_compact' && fresh.note.length > 8,
    JSON.stringify(fresh),
  );
  // Customise the build: case, CPU, cooler, GPU, stress load + master fan bar 55%.
  await savePage.select('#sel-case', 'antec_c5_argb');
  await sleep(320);
  await savePage.select('#sel-cpu', 'intel_i9_14900k');
  await savePage.select('#sel-cooler', 'noctua_nh_d15_g2');
  await savePage.select('#sel-gpu', 'rtx_5090');
  await sleep(420);
  await savePage.evaluate(() => {
    const btn = [...document.querySelectorAll('button')].find((b) => (b.textContent || '').includes('滿載'));
    btn?.click();
  });
  await sleep(320);
  await setRangeValue(savePage, '#all-fans-rpm', 55);
  await sleep(400); // debounce (200 ms) + margin
  const stored = await savePage.evaluate((key) => {
    try {
      return JSON.parse(localStorage.getItem(key) || 'null');
    } catch {
      return null;
    }
  }, CONFIG_KEY);
  check(
    'every change is auto-saved to localStorage (pc-airflow-config-v1): hardware, load and all fan speeds',
    !!stored &&
      stored.caseId === 'antec_c5_argb' &&
      stored.cpuId === 'intel_i9_14900k' &&
      stored.coolerId === 'noctua_nh_d15_g2' &&
      stored.gpuId === 'rtx_5090' &&
      stored.load === 'stress' &&
      stored.fans?.side_1?.rpm_pct === 55 &&
      stored.fans?.bot_2?.rpm_pct === 55 &&
      stored.fans?.rear_1?.rpm_pct === 55,
    JSON.stringify(stored ? { case: stored.caseId, cpu: stored.cpuId, gpu: stored.gpuId, load: stored.load, side1: stored.fans?.side_1?.rpm_pct } : null),
  );
  // A brand-new page visiting the bare site (no #hash) restores the saved build for this browser.
  const savePage2 = await newPage({ width: 1440, height: 1000, deviceScaleFactor: 1 });
  await savePage2.goto(BASE, { waitUntil: 'domcontentloaded' });
  await savePage2.waitForSelector('canvas');
  await sleep(1000);
  const restored = await savePage2.evaluate(() => ({
    caseId: document.querySelector('#sel-case')?.value || '',
    cpuId: document.querySelector('#sel-cpu')?.value || '',
    gpuId: document.querySelector('#sel-gpu')?.value || '',
    coolerId: document.querySelector('#sel-cooler')?.value || '',
    master: document.querySelector('#all-fans-rpm')?.value || '',
    hash: window.location.hash.slice(1),
  }));
  const restoredHash = new URLSearchParams(restored.hash);
  check(
    'reopening the bare site (/) in this browser restores the saved build: hardware, stress load and 55% fan speed',
    restored.caseId === 'antec_c5_argb' &&
      restored.cpuId === 'intel_i9_14900k' &&
      restored.gpuId === 'rtx_5090' &&
      restored.coolerId === 'noctua_nh_d15_g2' &&
      restoredHash.get('load') === 'stress' &&
      restored.master === '55' &&
      (restoredHash.get('fans') || '').includes('side_1:i55'),
    JSON.stringify({ case: restored.caseId, master: restored.master, load: restoredHash.get('load') }),
  );
  await savePage2.reload({ waitUntil: 'domcontentloaded' });
  await savePage2.waitForSelector('canvas');
  await sleep(800);
  check('reload keeps the restored build', (await savePage2.evaluate(() => document.querySelector('#sel-case')?.value)) === 'antec_c5_argb');
  // A shared #v=1 link wins over the saved build and then becomes the new saved build.
  const sharedDefault = 'v=1&case=lian_li_o11_vision_compact&cpu=amd_9800x3d&gpu=rtx_5080&cooler=arctic_lf3_360&amb=24&load=gaming&glass=0&dir=r2l&aio=top.x.70';
  await savePage2.goto(`${BASE}#${sharedDefault}`, { waitUntil: 'domcontentloaded' });
  await savePage2.waitForSelector('canvas');
  await sleep(700);
  const afterShare = await savePage2.evaluate(() => document.querySelector('#sel-case')?.value || '');
  await sleep(400);
  const savedAfterShare = await savePage2.evaluate((key) => {
    try {
      return JSON.parse(localStorage.getItem(key) || 'null');
    } catch {
      return null;
    }
  }, CONFIG_KEY);
  check(
    'a shared #v=1 link overrides the saved build (Antec C5 → O11 defaults) and replaces the auto-saved build with the shared one',
    afterShare === 'lian_li_o11_vision_compact' && savedAfterShare?.caseId === 'lian_li_o11_vision_compact' && savedAfterShare?.load === 'gaming',
    JSON.stringify({ afterShare, savedCase: savedAfterShare?.caseId }),
  );
  // Corrupt stored JSON is ignored; unknown hardware IDs are sanitized, never crash.
  await savePage2.evaluate((key) => {
    try {
      localStorage.setItem(key, '{broken json');
    } catch {
      /* ignore */
    }
  }, CONFIG_KEY);
  await savePage2.goto(BASE, { waitUntil: 'domcontentloaded' });
  await savePage2.waitForSelector('canvas');
  await sleep(800);
  const afterCorrupt = await savePage2.evaluate(() => ({ caseId: document.querySelector('#sel-case')?.value || '', canvas: !!document.querySelector('canvas') }));
  await savePage2.evaluate((key) => {
    try {
      localStorage.setItem(key, JSON.stringify({ caseId: 'ghost', coolerId: 'ghost', fans: { ghost: { state: 'exhaust', rpm_pct: 9 } } }));
    } catch {
      /* ignore */
    }
  }, CONFIG_KEY);
  await savePage2.reload({ waitUntil: 'domcontentloaded' });
  await savePage2.waitForSelector('canvas');
  await sleep(800);
  const afterGhost = await savePage2.evaluate(() => ({
    caseId: document.querySelector('#sel-case')?.value || '',
    coolerId: document.querySelector('#sel-cooler')?.value || '',
    canvas: !!document.querySelector('canvas'),
  }));
  check(
    'corrupt saved JSON and unknown hardware IDs fall back to the default build without crashing',
    afterCorrupt.caseId === 'lian_li_o11_vision_compact' &&
      afterCorrupt.canvas &&
      afterGhost.caseId === 'lian_li_o11_vision_compact' &&
      afterGhost.coolerId === 'arctic_lf3_360' &&
      afterGhost.canvas,
    JSON.stringify({ afterCorrupt, afterGhost }),
  );
  await savePage.close();
  await savePage2.close();
}

console.log('\n=== 19. Pause / resume simulation: top-centre button, frozen canvas, deferred CFD & resume ===');
{
  const pausePage = await newPage({ width: 1440, height: 1000, deviceScaleFactor: 1 });
  await gotoFreshDefault(pausePage);
  await pausePage.waitForSelector('canvas');
  const pSt = await waitForCfd(pausePage);
  await sleep(2600);

  // 1) Button is inside the header, horizontally centred on desktop, in the running state
  const btnInfo = await pausePage.evaluate(() => {
    const b = document.querySelector('[data-pause-toggle]');
    if (!b) return null;
    const r = b.getBoundingClientRect();
    return {
      text: (b.textContent || '').replace(/\s+/g, ' ').trim(),
      pressed: b.getAttribute('aria-pressed'),
      paused: b.getAttribute('data-paused'),
      title: b.getAttribute('title') || '',
      cx: r.left + r.width / 2,
      inHeader: !!b.closest('header'),
      vw: window.innerWidth,
    };
  });
  check(
    'desktop: pause button sits centred in the top bar (inside <header>, within 12px of the page centre) with 暫停模擬 label',
    !!btnInfo &&
      btnInfo.inHeader &&
      Math.abs(btnInfo.cx - btnInfo.vw / 2) <= 12 &&
      btnInfo.pressed === 'false' &&
      btnInfo.paused === '0' &&
      /暫停模擬/.test(btnInfo.text) &&
      /節省|save/i.test(btnInfo.title),
    JSON.stringify(btnInfo ? { text: btnInfo.text, cx: Math.round(btnInfo.cx), vw: btnInfo.vw, title: btnInfo.title.slice(0, 44) } : null),
  );

  const canvasState = () =>
    pausePage.evaluate(() => {
      const c = document.querySelector('canvas');
      const ctx = c?.getContext('2d');
      const badge = document.querySelector('[data-cfd-backend]');
      let hash = 0;
      if (c && ctx) {
        const d = ctx.getImageData(0, 0, c.width, c.height).data;
        let h = 2166136261;
        for (let i = 0; i < d.length; i += 13) h = Math.imul(h ^ d[i], 16777619);
        hash = h >>> 0;
      }
      return { hash, steps: badge ? Number(badge.getAttribute('data-cfd-steps') || 0) : -1 };
    });

  const run1 = await canvasState();
  await sleep(700);
  const run2 = await canvasState();
  await sleep(1900);
  const run3 = await canvasState();
  check(
    'running: canvas animates frame-to-frame and the CFD solver keeps stepping',
    run1.hash !== run2.hash && run3.steps > run1.steps,
    `hash changed=${run1.hash !== run2.hash} · steps ${run1.steps}→${run3.steps}`,
  );

  // 2) Pause via the header button
  await pausePage.click('[data-pause-toggle]');
  await sleep(350);
  const pausedUi = await pausePage.evaluate(() => {
    const b = document.querySelector('[data-pause-toggle]');
    const ov = document.querySelector('[data-canvas-paused]');
    const sec = document.querySelector('section[data-paused]');
    return {
      pressed: b?.getAttribute('aria-pressed'),
      pausedAttr: b?.getAttribute('data-paused'),
      text: (b?.textContent || '').replace(/\s+/g, ' ').trim(),
      overlay: !!ov && /已暫停模擬/.test(ov.textContent || ''),
      overlayRect: ov ? (() => { const r = ov.getBoundingClientRect(); return r.width > 200 && r.height > 100; })() : false,
      section: sec?.getAttribute('data-paused'),
      events: (window.__pcAirflowEvents || []).filter((e) => e.event === 'sim_pause').map((e) => e.props?.paused),
    };
  });
  check(
    'clicking the button pauses: amber "繼續模擬" state (aria-pressed=true), "已暫停模擬" overlay on the canvas, sim_pause event logged',
    pausedUi.pressed === 'true' &&
      pausedUi.pausedAttr === '1' &&
      /繼續模擬/.test(pausedUi.text) &&
      pausedUi.overlay &&
      pausedUi.overlayRect &&
      pausedUi.section === '1' &&
      pausedUi.events.includes(true),
    JSON.stringify({ ...pausedUi, events: pausedUi.events.join(',') }),
  );
  await pausePage.screenshot({ path: path.join(OUT, 'paused-desktop.png') });

  // 3) Paused = zero animation work: canvas pixels identical and CFD step counter frozen
  await sleep(1800);
  const f1 = await canvasState();
  await sleep(1800);
  const f2 = await canvasState();
  check(
    'paused: canvas frames are pixel-identical and the CFD step counter is frozen (no particle step, no redraw, no CFD snapshot applied)',
    f1.hash === f2.hash && f1.steps === f2.steps,
    `hash ${f1.hash}=${f2.hash} · steps ${f1.steps}=${f2.steps}`,
  );

  // 4) Editing the build while paused redraws one static frame and stays paused
  await pausePage.select('#sel-case', 'antec_c5_argb');
  await sleep(650);
  const f3 = await canvasState();
  const pausedAfterEdit = await pausePage.evaluate(() => ({
    pressed: document.querySelector('[data-pause-toggle]')?.getAttribute('aria-pressed'),
    overlay: !!document.querySelector('[data-canvas-paused]'),
    caseVal: document.querySelector('#sel-case')?.value,
  }));
  check(
    'editing the build while paused redraws one static frame (new case / HUD visible) without advancing the simulation and stays paused',
    f3.hash !== f2.hash &&
      f3.steps === f2.steps &&
      pausedAfterEdit.pressed === 'true' &&
      pausedAfterEdit.overlay &&
      pausedAfterEdit.caseVal === 'antec_c5_argb',
    `hash changed=${f3.hash !== f2.hash} · steps ${f2.steps}→${f3.steps}`,
  );

  // 5) Resume: the deferred CFD scene for the edited build starts and everything animates again
  await pausePage.click('[data-pause-toggle]');
  await sleep(350);
  const resumedUi = await pausePage.evaluate(() => ({
    pressed: document.querySelector('[data-pause-toggle]')?.getAttribute('aria-pressed'),
    text: (document.querySelector('[data-pause-toggle]')?.textContent || '').replace(/\s+/g, ' ').trim(),
    overlay: !!document.querySelector('[data-canvas-paused]'),
    events: (window.__pcAirflowEvents || []).filter((e) => e.event === 'sim_pause').map((e) => e.props?.paused),
  }));
  let c5Badge = null;
  for (let i = 0; i < 60; i++) {
    const s = await pausePage.evaluate(() => {
      const el = document.querySelector('[data-cfd-backend]');
      return el ? { backend: el.getAttribute('data-cfd-backend'), text: (el.textContent || '').replace(/\s+/g, ' ').trim() } : null;
    });
    const m = s?.text.match(/(\d+)×(\d+)/);
    if (s && (s.backend === 'cpu' || s.backend === 'webgpu') && m && Number(m[1]) > Number(m[2]) && Number(m[2]) === (s.backend === 'webgpu' ? 180 : 92)) {
      c5Badge = s;
      break;
    }
    await sleep(200);
  }
  await sleep(2200);
  const r1 = await canvasState();
  await sleep(700);
  const r2 = await canvasState();
  await sleep(1800);
  const r3 = await canvasState();
  check(
    'resuming restarts the deferred CFD scene for the edited build (Antec C5 landscape grid), removes the overlay and the canvas / CFD animate again',
    resumedUi.pressed === 'false' &&
      /暫停模擬/.test(resumedUi.text) &&
      !resumedUi.overlay &&
      resumedUi.events.includes(false) &&
      !!c5Badge &&
      r1.hash !== r2.hash &&
      r3.steps > r1.steps,
    JSON.stringify({ pressed: resumedUi.pressed, overlay: resumedUi.overlay, badge: c5Badge?.text, hashChanged: r1.hash !== r2.hash, steps: `${r1.steps}→${r3.steps}` }),
  );

  // 6) English copy (switch through the language dropdown → root URL `/`)
  check('open dropdown & switch to English mid-session', await chooseLocale(pausePage, 'en'));
  const enBtn = await pausePage.evaluate(() => {
    const b = document.querySelector('[data-pause-toggle]');
    return { text: (b?.textContent || '').replace(/\s+/g, ' ').trim(), title: b?.getAttribute('title') || '', path: location.pathname };
  });
  await pausePage.click('[data-pause-toggle]');
  await sleep(350);
  const enPaused = await pausePage.evaluate(() => ({
    text: (document.querySelector('[data-pause-toggle]')?.textContent || '').replace(/\s+/g, ' ').trim(),
    overlay: document.querySelector('[data-canvas-paused]')?.textContent || '',
    pressed: document.querySelector('[data-pause-toggle]')?.getAttribute('aria-pressed'),
  }));
  check(
    'English copy at `/`: "Pause simulation" ↔ "Resume simulation" with "Simulation paused" canvas overlay',
    enBtn.path === '/' &&
      /Pause simulation/.test(enBtn.text) &&
      /CPU|GPU/.test(enBtn.title) &&
      /Resume simulation/.test(enPaused.text) &&
      /Simulation paused/.test(enPaused.overlay) &&
      enPaused.pressed === 'true',
    JSON.stringify({ enBtn: enBtn.text, path: enBtn.path, enPaused: enPaused.text }),
  );
  await pausePage.click('[data-pause-toggle]');
  await sleep(300);
  await pausePage.close();

  // 7) Mobile 390px: visible, compact header, no overflow, tap toggles pause/resume
  const pauseMobile = await newPage({ width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  await gotoFreshDefault(pauseMobile);
  await pauseMobile.waitForSelector('canvas');
  await sleep(1500);
  const mInfo = await pauseMobile.evaluate(() => {
    const b = document.querySelector('[data-pause-toggle]');
    if (!b) return null;
    const r = b.getBoundingClientRect();
    return {
      inHeader: !!b.closest('header'),
      headerHeight:b.closest('header')?.offsetHeight,
      hit:Math.min(r.width,r.height),
      cx: Math.round(r.left + r.width / 2),
      top: Math.round(r.top),
      vw: window.innerWidth,
      overflow: document.documentElement.scrollWidth - window.innerWidth,
      text: (b.textContent || '').replace(/\s+/g, ' ').trim(),
    };
  });
  check(
    'mobile 390px: pause is a 44px target inside the single-row header, with no horizontal overflow',
    !!mInfo && mInfo.inHeader && mInfo.hit>=44 && mInfo.headerHeight<=60 && mInfo.cx<mInfo.vw && mInfo.top < 12 && mInfo.overflow === 0 && /暫停模擬|Pause simulation/.test(mInfo.text),
    JSON.stringify(mInfo),
  );
  await pauseMobile.tap('[data-pause-toggle]');
  await sleep(400);
  const mPaused = await pauseMobile.evaluate(() => ({
    overlay: !!document.querySelector('[data-canvas-paused]'),
    pressed: document.querySelector('[data-pause-toggle]')?.getAttribute('aria-pressed'),
  }));
  await pauseMobile.screenshot({ path: path.join(OUT, 'paused-mobile.png') });
  await pauseMobile.tap('[data-pause-toggle]');
  await sleep(350);
  const mResumed = await pauseMobile.evaluate(() => ({
    overlay: !!document.querySelector('[data-canvas-paused]'),
    pressed: document.querySelector('[data-pause-toggle]')?.getAttribute('aria-pressed'),
  }));
  check(
    'mobile: tapping the button pauses (overlay shown) and tapping again resumes (overlay removed)',
    mPaused.pressed === 'true' && mPaused.overlay && mResumed.pressed === 'false' && !mResumed.overlay,
    JSON.stringify({ mPaused, mResumed }),
  );
  await pauseMobile.close();
}

console.log('\n=== 20. Selected-parts purchase section (Amazon Associates links, bottom of the page) ===');
{
  const offersPage = await newPage({ width: 1440, height: 1000, deviceScaleFactor: 1 });
  await gotoFreshDefault(offersPage);
  await offersPage.waitForSelector('canvas');
  // Switch to zh-HK through the language dropdown (the pause test above left the stored locale in English).
  check('language dropdown switches to 繁體中文 for the zh-HK purchase-section copy', await chooseLocale(offersPage, 'zh-HK'));
  check('zh-HK URL for the purchase-section copy is /zh-HK/', (await offersPage.evaluate(() => location.pathname)) === '/zh-HK/');

  const readCard = () =>
    offersPage.evaluate(() => {
      const card = document.querySelector('[data-selected-parts-card]');
      const links = card
        ? [...card.querySelectorAll('a[data-buy-link]')].map((a) => ({
            cat: a.getAttribute('data-buy-link'),
            kind: a.getAttribute('data-buy-kind'),
            id: a.getAttribute('data-buy-id'),
            href: a.getAttribute('href') || '',
            target: a.getAttribute('target') || '',
            rel: a.getAttribute('rel') || '',
            text: (a.textContent || '').replace(/\s+/g, ' ').trim(),
          }))
        : [];
      const main = card?.closest('main');
      const grid = main?.firstElementChild;
      const mainRect = main?.getBoundingClientRect();
      const cardRect = card?.getBoundingClientRect();
      return {
        present: !!card,
        inMain: !!main,
        lastInMain: !!card && main?.lastElementChild === card,
        inAside: !!card?.closest('aside'),
        belowPanels: !!(mainRect && cardRect && grid && cardRect.top >= grid.getBoundingClientRect().bottom - 2),
        beforeFooter: main?.nextElementSibling?.tagName === 'FOOTER',
        gridCols: card?.querySelector('div.grid') ? getComputedStyle(card.querySelector('div.grid')).gridTemplateColumns.split(' ').length : 0,
        containsSelect: card ? !!card.querySelector('select') : false,
        title: card?.querySelector('h2')?.textContent?.trim() || '',
        text: card ? (card.textContent || '').replace(/\s+/g, ' ').trim() : '',
        links,
        footerDisclosure: (document.querySelector('[data-affiliate-disclosure]')?.textContent || '').trim(),
      };
    });

  const card0 = await readCard();
  check(
    'bottom of page: the full-width “所選硬件選購” section is the last block inside <main> (below the 3-column grid, right above the footer, not in the results sidebar): 6-across grid, Sponsored badge, links in order case → cooler → CPU → GPU → fan → PSU (default build ids + the recommended 120 mm Arctic P12 PWM PST for the case-default fan profile + Corsair RM850x (2024))',
    card0.present &&
      card0.inMain &&
      card0.lastInMain &&
      !card0.inAside &&
      card0.belowPanels &&
      card0.beforeFooter &&
      card0.gridCols === 6 &&
      !card0.containsSelect &&
      card0.title === '所選硬件選購' &&
      card0.text.includes('贊助') &&
      card0.links.length === 6 &&
      card0.links.map((l) => l.cat).join(',') === 'case,cooler,cpu,gpu,fan,psu' &&
      card0.links.map((l) => l.id).join(',') === 'lian_li_o11_vision_compact,arctic_lf3_360,amd_9800x3d,rtx_5080,arctic_p12_pwm_pst,corsair_rm850x' &&
      ['Lian Li O11 Vision Compact', 'Arctic Liquid Freezer III 360', 'AMD Ryzen 7 9800X3D', 'NVIDIA GeForce RTX 5080', 'Arctic P12 PWM PST', 'Corsair RM850x (2024)'].every((n) => card0.text.includes(n)) &&
      card0.links.every((l) => /選購/.test(l.text)),
    JSON.stringify({ title: card0.title, lastInMain: card0.lastInMain, inAside: card0.inAside, belowPanels: card0.belowPanels, gridCols: card0.gridCols, ids: card0.links.map((l) => l.id), kinds: card0.links.map((l) => l.kind) }),
  );

  check(
    'every link is a tagged Amazon https affiliate link (tag=pcairflowsim-20) opening in a new tab with rel="sponsored nofollow noopener noreferrer", labelled “經 amazon.com”',
    card0.links.every(
      (l) =>
        l.href.startsWith('https://www.amazon.com/') &&
        l.href.includes('tag=pcairflowsim-20') &&
        l.target === '_blank' &&
        ['sponsored', 'nofollow', 'noopener', 'noreferrer'].every((r) => l.rel.split(/\s+/).includes(r)),
    ) &&
      card0.links.every((l) => (l.kind === 'product' ? /^https:\/\/www\.amazon\.com\/dp\/[A-Z0-9]{10}\?tag=pcairflowsim-20$/.test(l.href) : /^https:\/\/www\.amazon\.com\/s\?k=.+&tag=pcairflowsim-20$/.test(l.href))) &&
      (card0.text.match(/經 amazon\.com/g) || []).length === 6 &&
      card0.links[5].kind === 'product' &&
      card0.links[5].href === 'https://www.amazon.com/dp/B0FLFGG1CC?tag=pcairflowsim-20',
    card0.links.map((l) => `${l.cat}:${l.kind}:${l.href.replace('https://www.amazon.com/', '')}`).join(' | '),
  );

  check(
    'Amazon disclosure shown in the card and footer (zh-HK): “作為 Amazon Associate…合資格購買…” + “唔會影響模擬結果”',
    card0.text.includes('作為 Amazon Associate') &&
      card0.text.includes('合資格購買') &&
      card0.text.includes('唔會影響模擬結果') &&
      card0.footerDisclosure.includes('作為 Amazon Associate') &&
      card0.footerDisclosure.includes('合資格購買'),
    card0.footerDisclosure,
  );
  await offersPage.evaluate(() => document.querySelector('[data-selected-parts-card]')?.scrollIntoView({ block: 'end' }));
  await sleep(350);
  await offersPage.screenshot({ path: path.join(OUT, 'selected-parts-card-zh.png') });

  // Changing hardware updates the matching row immediately (verified ASIN direct links).
  await offersPage.select('#sel-case', 'antec_c5_argb');
  await sleep(250);
  await offersPage.select('#sel-cpu', 'intel_i9_14900k');
  await sleep(250);
  await offersPage.select('#sel-cooler', 'noctua_nh_d15_g2');
  await sleep(350);
  // Pick a fan model through the in-canvas fan dropdown, then read the card again.
  await offersPage.evaluate(() => window.scrollTo(0, 0));
  await sleep(250);
  await offersPage.click('[data-hw-btn="fan"]');
  await sleep(220);
  await offersPage.click('[data-hw-option="noctua_nf_a12x25_pwm"]');
  await sleep(550);
  const card1 = await readCard();
  const byCat = (c, card) => card.links.find((l) => l.cat === c) || {};
  check(
    'selecting different hardware updates the card immediately: Antec C5 ARGB → ASIN B0CWSV3JQR, i9-14900K → ASIN B0CGJDKLB8, NH-D15 G2 → ASIN B0D5B6MXJF, fan chosen in the in-canvas dropdown → Noctua NF-A12x25 PWM row (product link), GPU row unchanged',
    byCat('case', card1).id === 'antec_c5_argb' &&
      byCat('case', card1).kind === 'product' &&
      byCat('case', card1).href === 'https://www.amazon.com/dp/B0CWSV3JQR?tag=pcairflowsim-20' &&
      byCat('cpu', card1).id === 'intel_i9_14900k' &&
      byCat('cpu', card1).href === 'https://www.amazon.com/dp/B0CGJDKLB8?tag=pcairflowsim-20' &&
      byCat('cooler', card1).id === 'noctua_nh_d15_g2' &&
      byCat('cooler', card1).href === 'https://www.amazon.com/dp/B0D5B6MXJF?tag=pcairflowsim-20' &&
      byCat('gpu', card1).id === 'rtx_5080' &&
      byCat('gpu', card1).href === 'https://www.amazon.com/dp/B0DYVCGVK4?tag=pcairflowsim-20' &&
      byCat('fan', card1).id === 'noctua_nf_a12x25_pwm' &&
      card1.text.includes('Noctua NF-A12x25 PWM') &&
      card1.text.includes('Antec Constellation Series C5 ARGB ATX'),
    JSON.stringify(card1.links.map((l) => `${l.cat}:${l.id}:${l.kind}:${l.href.replace('https://www.amazon.com/', '')}`)),
  );
  const fanRowAnyKind = ['product', 'search'].includes(byCat('fan', card1).kind) && byCat('fan', card1).href.includes('tag=pcairflowsim-20');
  check('fan row is a valid tagged Amazon link (verified ASIN product page or tagged search fallback)', fanRowAnyKind, `${byCat('fan', card1).kind}:${byCat('fan', card1).href.replace('https://www.amazon.com/', '')}`);

  // Hybrid fallback: DeepCool AK400 has no verified ASIN → tagged Amazon search link for the model.
  await offersPage.select('#sel-cooler', 'deepcool_ak400');
  await sleep(350);
  const card2 = await readCard();
  const fallback = byCat('cooler', card2);
  check(
    'hybrid fallback: a model without a verified ASIN (DeepCool AK400) becomes a tagged Amazon search link (data-buy-kind="search", /s?k=DeepCool%20AK400&tag=pcairflowsim-20)',
    fallback.kind === 'search' &&
      fallback.id === 'deepcool_ak400' &&
      fallback.href === 'https://www.amazon.com/s?k=DeepCool%20AK400&tag=pcairflowsim-20' &&
      fallback.target === '_blank' &&
      fallback.rel.includes('sponsored'),
    JSON.stringify({ kind: fallback.kind, href: fallback.href }),
  );

  // Click tracking: buy_click event with category / id / kind / merchant; default action prevented so no navigation.
  const clicked = await offersPage.evaluate(() => {
    const a = document.querySelector('a[data-buy-link="case"]');
    if (!a) return false;
    a.addEventListener('click', (ev) => ev.preventDefault(), { once: true });
    a.click();
    return true;
  });
  await sleep(300);
  const buyEvents = await offersPage.evaluate(() => (window.__pcAirflowEvents || []).filter((e) => e.event === 'buy_click'));
  const lastBuy = buyEvents[buyEvents.length - 1];
  check(
    'clicking a purchase link records buy_click (category, hardware id, kind, merchant=amazon.com) without changing the simulation',
    clicked &&
      buyEvents.length === 1 &&
      lastBuy?.props?.category === 'case' &&
      lastBuy?.props?.id === 'antec_c5_argb' &&
      lastBuy?.props?.kind === 'product' &&
      lastBuy?.props?.merchant === 'amazon.com',
    JSON.stringify(lastBuy?.props || null),
  );

  // English copy
  check('language dropdown switches to English for the English purchase-section copy', await chooseLocale(offersPage, 'en'));
  check('English URL for the purchase-section copy is /', (await offersPage.evaluate(() => location.pathname)) === '/');
  const cardEn = await readCard();
  check(
    'English copy at `/`: “Shop the selected parts”, Sponsored badge, “Buy ↗”, disclosure & footer include “As an Amazon Associate I earn from qualifying purchases”',
    cardEn.title === 'Shop the selected parts' &&
      cardEn.text.includes('Sponsored') &&
      cardEn.links.length === 6 &&
      cardEn.links.map((l) => l.cat).join(',') === 'case,cooler,cpu,gpu,fan,psu' &&
      cardEn.links.every((l) => l.text.includes('Buy ↗')) &&
      cardEn.text.includes('As an Amazon Associate I earn from qualifying purchases') &&
      cardEn.footerDisclosure.includes('As an Amazon Associate I earn from qualifying purchases'),
    JSON.stringify({ title: cardEn.title, footer: cardEn.footerDisclosure }),
  );
  await offersPage.close();

  // Mobile 390px: the section is at the bottom of the page, visible without switching tabs, fits the viewport.
  const offersMobile = await newPage({ width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  await gotoFreshDefault(offersMobile);
  await offersMobile.waitForSelector('[data-selected-parts-card]');
  await sleep(600);
  const mobileCard = await offersMobile.evaluate(() => {
    const card = document.querySelector('[data-selected-parts-card]');
    const r = card?.getBoundingClientRect();
    const main = card?.closest('main');
    const tabs = [...document.querySelectorAll('[data-tab]')];
    const tablist = document.querySelector('.sim-panel');
    const links = card ? [...card.querySelectorAll('a[data-buy-link]')] : [];
    const topDoc = r ? r.top + window.scrollY : 0;
    const tabBottomDoc = tablist ? tablist.getBoundingClientRect().bottom + window.scrollY : 0;
    return {
      visible: !!card && card.offsetParent !== null && (r?.height || 0) > 200,
      lastInMain: !!card && main?.lastElementChild === card,
      belowTabs: topDoc > tabBottomDoc,
      dockVisible:tabs.length===4&&tabs.every(b=>b.getBoundingClientRect().bottom<=innerHeight),
      width: Math.round(r?.width || 0),
      left: Math.round(r?.left || 0),
      right: Math.round(r?.right || 0),
      vw: window.innerWidth,
      overflow: document.documentElement.scrollWidth - window.innerWidth,
      count: links.length,
      allTagged: links.length === 6 && links.every((a) => (a.getAttribute('href') || '').includes('tag=pcairflowsim-20')),
    };
  });
  check(
    'mobile 390px: the selected-parts section sits at the very bottom of the page below the simulator, visible with the mobile dock without switching, 6 tagged links, fits inside the viewport with no horizontal overflow',
    mobileCard.visible &&
      mobileCard.lastInMain &&
      mobileCard.belowTabs &&
      mobileCard.dockVisible &&
      mobileCard.count === 6 &&
      mobileCard.allTagged &&
      mobileCard.left >= 0 &&
      mobileCard.right <= mobileCard.vw &&
      mobileCard.overflow === 0,
    JSON.stringify(mobileCard),
  );
  await offersMobile.evaluate(() => document.querySelector('[data-selected-parts-card]')?.scrollIntoView({ block: 'end' }));
  await sleep(350);
  await offersMobile.screenshot({ path: path.join(OUT, 'selected-parts-card-mobile.png') });
  await offersMobile.close();
}

// Check public content without relying on client-side rendering.
{
  const lab = await newPage({ width: 390, height: 844 });
  await lab.setJavaScriptEnabled(false);
  for (const { path: root } of homeEntries) {
    for (const [slug, selector, count] of [['','[data-learn]',1],['lab/','.card',10],['lab/radiator/','.lab-run',3],['methodology/','.lab-story',1],['cases/hyte_y70/','.lab-run',4]]) {
      await lab.goto(urlFor(root+slug));
      const ok = await lab.evaluate((sel,n) => document.querySelectorAll(sel).length===n &&
        document.documentElement.scrollWidth<=innerWidth && [...document.images].every(i=>i.naturalWidth>0),selector,count);
      check('mobile static content, images and width: '+root+slug,ok);
    }
  }
  await lab.setJavaScriptEnabled(true);
  await lab.goto(urlFor('zh-HK/lab/fan-count/'));
  const href = await lab.$eval('[data-lab-run="B"]', a=>a.href);
  await lab.goto(href);
  await lab.waitForSelector('#sel-gpu');
  const restoredGPU = await lab.$eval('#sel-gpu', el => el.value);
  await lab.click('[data-tab=results]');
  await lab.waitForSelector('[data-local-heat]', {timeout:25000});
  check('lab B restores six fans and local CFD in the correct language',restoredGPU==='rtx_5090' && await lab.evaluate(()=>
    location.pathname==='/zh-HK/' &&
    new URLSearchParams(location.hash.slice(1)).get('fans').split(',').filter(s=>/:[ie]70$/.test(s)).length===6 &&
    document.querySelectorAll('[data-learn]').length===1));
  await lab.close();
}

// Cancel a running probe, edit while paused, then compare the last build with a fresh solve.
{
  const p = await newPage({ width: 1440, height: 950 });
  await p.goto(ZH);
  await p.select('#sel-cooler', 'noctua_nh_d15');
  await sleep(230);
  await p.select('#sel-gpu', 'rtx_3080');
  await p.click('[data-pause-toggle]');
  await p.select('#sel-gpu', 'rx_7600');
  await sleep(800);
  check('paused edits discard stale local estimates', !(await p.$('[data-local-heat]')));
  await p.click('[data-pause-toggle]');
  const readHeat = async () => {
    await p.waitForSelector('[data-local-heat]', { timeout: 20000 });
    return p.$eval('[data-local-heat]', el => el.innerText);
  };
  const latest = await readHeat();
  await p.reload();
  check('resumed CFD result matches a clean load of the final configuration',
    latest === await readHeat() && await p.$eval('#sel-gpu', el => el.value) === 'rx_7600');
  await p.close();
}

console.log('\n=== Errors collected ===');
console.log(errors.length ? errors.join('\n') : 'none');
check('no console / page errors during E2E', errors.length === 0);

const failed = results.filter((r) => !r.ok);
console.log(`\nE2E summary: ${results.length - failed.length}/${results.length} passed`);
if (failed.length) {
  console.log('FAILED:', failed.map((f) => f.name).join(' | '));
}
await browser.close();
process.exit(failed.length ? 1 : 0);
