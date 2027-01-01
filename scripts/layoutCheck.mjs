// Run against the local dev or preview server using the same overrides as e2e.mjs.
import assert from 'node:assert/strict';
import {existsSync} from 'node:fs';
import puppeteer from 'puppeteer-core';

const executablePath = [process.env.E2E_CHROME, 'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome']
  .find(p => p && existsSync(p));
assert(executablePath, 'Set E2E_CHROME to a Chromium executable');
const base = new URL(process.env.E2E_URL || 'http://127.0.0.1:5173/');
const browser = await puppeteer.launch({executablePath,headless:true});
try {
  const page = await browser.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.setRequestInterception(true);
  page.on('request', r => new URL(r.url()).origin === base.origin ? r.continue() : r.abort());
  await page.goto(new URL('zh-HK/', base).href);
  await page.waitForSelector('[data-slot-fan]');
  for (const width of [320,360,375,390,414,430,768,1024,1440]) {
    await page.setViewport({width,height:844,isMobile:width<1024,hasTouch:width<1024});
    await page.waitForSelector('[data-slot-fan]');
    const stats = await page.evaluate(async () => {
      const select = (id,value) => {
        const control = document.getElementById(id);
        control.value = value;
        control.dispatchEvent(new Event('change',{bubbles:true}));
      };
      const settle = () => new Promise(resolve => requestAnimationFrame(() =>
        requestAnimationFrame(() => requestAnimationFrame(resolve))));
      await settle();
      const cases = [...document.querySelector('#sel-case').options].map(o => o.value);
      const coolers = [...document.querySelectorAll('#sel-cooler optgroup')].map(g => g.querySelector('option').value);
      const problems = [];
      let checked = 0;
      for (const pc of cases) {
        select('sel-case',pc);
        await settle();
        for (const cooler of coolers) {
          select('sel-cooler',cooler);
          await settle();
          const selectors = '[data-slot-fan],[data-hw-btn],.view-tools button';
          const controls = [...document.querySelectorAll(selectors)].map(el => ({
            name:el.dataset.slotFan || el.dataset.hwBtn || el.getAttribute('aria-label') || el.innerText,
            rect:el.getBoundingClientRect()
          }));
          const fail = issue => problems.push({pc,cooler,issue});
          if(document.documentElement.scrollWidth>innerWidth)fail('horizontal overflow');
          if(document.querySelector('[data-hw-btn=case]').dataset.hwCurrent!==pc ||
             document.querySelector('[data-hw-btn=cooler]').dataset.hwCurrent!==cooler) fail('configuration mismatch');
          for(const [index,{name,rect:a}] of controls.entries()){
            if(a.left<-.5 || a.right>innerWidth+.5)fail(name+' outside viewport');
            if(innerWidth<1024 && Math.min(a.width,a.height)<44)fail(name+' small touch area');
            for(const {name:other,rect:b} of controls.slice(index+1)){
              if(Math.min(a.right,b.right)-Math.max(a.left,b.left)>.5 &&
                Math.min(a.bottom,b.bottom)-Math.max(a.top,b.top)>.5)fail(name+' overlaps '+other);
            }
          }
          checked++;
        }
      }
      return {checked,problems};
    });
    console.log(width,stats.checked,'layouts',stats.problems.length,'issues',stats.problems.slice(0,3));
    assert(stats.checked>=40);
    if(stats.problems.length)process.exitCode=1;
  }
  assert.deepEqual(errors,[]);
} finally {
  await browser.close();
}
