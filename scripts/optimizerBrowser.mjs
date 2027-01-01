import puppeteer from 'puppeteer-core';
import assert from 'node:assert/strict';
import path from 'node:path';
import fs from 'node:fs';
const browser=await puppeteer.launch({executablePath:process.env.E2E_CHROME||'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true});
const base=process.env.E2E_URL||'http://127.0.0.1:4285/';
const errors=[];
try{
 const page=await browser.newPage();
 await page.setViewport({width:1440,height:960});
 page.on('pageerror',e=>errors.push(e.message));
 await page.evaluateOnNewDocument(()=>{HTMLAnchorElement.prototype.click=function(){if(this.download)window.exportURL=this.href}});
 await page.goto(base+'zh-HK/lab/fan-count/');
 const link=await page.$eval('.lab-run',a=>a.href);
 await page.goto(link);
 await page.waitForSelector('[data-search]');
 const hash=await page.evaluate(()=>location.hash);
 await page.click('[data-search]');
 await page.waitForSelector('[data-preview]',{timeout:60000});
 assert.equal(await page.$$eval('[data-goal]',a=>a.length),7);
 const capture=async name=>{
 if(process.env.AO_OUT)await (await page.$('[data-optimizer]')).screenshot({path:path.join(process.env.AO_OUT,name+'.png')});
 };
 await capture('optimizer');
 await page.click('[data-goal="gpu"]');
 await page.click('[data-png]');
 assert(await page.evaluate(()=>window.exportURL.startsWith('data:image/png')));
 if(process.env.AO_OUT)fs.writeFileSync(path.join(process.env.AO_OUT,'poster.png'),Buffer.from((await page.evaluate(()=>window.exportURL)).split(',')[1],'base64'));
 await page.click('[data-apply]');
 await page.waitForFunction(h=>location.hash!==h,{},hash);
 await page.click('[data-undo]');
 await page.waitForFunction(h=>location.hash===h,{},hash);
 await page.setViewport({width:390,height:844});
 assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
 await new Promise(resolve=>setTimeout(resolve,3200));
 await capture('optimizer-mobile');
 await page.click('.ao-cal summary');
 const fields=await page.$$('.ao-cal input[type=number]');
 await fields[0].type('72');await fields[1].type('78');
 await page.waitForSelector('[data-calibrated]');
 await page.click('[data-calibrated] button');
 const report=await page.evaluate(()=>decodeURIComponent(window.exportURL.split(',')[1]));
 assert.equal(JSON.parse(report).cpuC,72);
 for(const good of [false,true]){
 await page.$eval('.ao-cal input[type=file]',(el,txt)=>{
 const dt=new DataTransfer();dt.items.add(new File([txt],'profile.json'));el.files=dt.files;el.dispatchEvent(new Event('change',{bubbles:true}));
 },good?report:report.replace('v=1','v=9'));
 await page.waitForSelector(good?'[data-calibrated]':'.ao-cal [role=alert]',{timeout:3000});
 }
 await page.select('.ao select','1');
 assert(!await page.$('[data-preview]'));
 await page.click('[data-search]');await page.click('[data-search]');
 assert(!await page.$('[data-preview]'));
 for(const lang of ['','zh-HK/','ja/','ko/']){
   await page.goto(base+lang+'cases/hyte_y70/');
   assert.equal(await page.$$eval('[data-optimized]',a=>a.length),5);
   assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
 }
 assert.deepEqual(errors,[]);
 console.log('Browser optimizer, PNG, apply/restore, JSON, cancel and four-language guides passed');
}finally{await browser.close()}
