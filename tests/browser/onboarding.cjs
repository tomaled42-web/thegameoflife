// Run with Node and Playwright WebKit. All app requests are served from disk.
const { webkit } = require('playwright');
const path = require('node:path');
const fs = require('node:fs/promises');
const assert = require('node:assert/strict');

const root = path.resolve(__dirname, '../../Игра в жизнь 3.0');
const origin = 'https://tour.test';
const types = {'.js':'application/javascript', '.html':'text/html', '.css':'text/css', '.svg':'image/svg+xml'};
async function testTour(browser, width, height, reducedMotion, theme) {
  const page = await browser.newPage({ viewport:{width,height}, hasTouch:width<900, isMobile:width<900,
    timezoneId:'Europe/Moscow', reducedMotion, serviceWorkers:'block' });
  page.setDefaultTimeout(12000);
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.route('**/*', async route => {
    const url = new URL(route.request().url());
    if (url.origin !== origin) return route.abort();
    const file = url.pathname === '/' ? 'index.html' : url.pathname.slice(1);
    await route.fulfill({body:await fs.readFile(path.join(root,file)),contentType:types[path.extname(file)] || 'image/png'});
  });
  await page.addInitScript(color => localStorage.setItem('lifegame.theme', color),theme);
  await page.goto(origin);
  const click = selector => page.locator(selector).click();
  const next = () => click('.tour-tip [data-act=tourNext]');
  const check = async step => {
    await page.waitForFunction(i => typeof currentTour !== 'undefined' && currentTour?.index===i && !currentTour.busy,step);
    const state = await page.evaluate(async () => {
      await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
      const t = currentTour;
      await Promise.all([...t.scene.getAnimations(), ...t.ring.getAnimations()].map(a => a.finished.catch(()=>{})));
      const r = t.target.getBoundingClientRect(), b = t.ov.querySelector('.tour-tip').getBoundingClientRect();
      const f = t.ring.getBoundingClientRect();
      return {
        aligned: Math.abs(f.left-r.left+5)<2 && Math.abs(f.top-r.top+5)<2 && Math.abs(f.width-r.width-10)<2,
        visible: r.left>=0 && r.right<=innerWidth && r.top>=0 && r.bottom<=innerHeight,
        clear: r.right<=b.left || r.bottom<=b.top,
        total: t.hero.xp, award:t.reward, camera:!!t.camera, count:t.hero.events.filter(e=>e.q===t.quest.id && e.d===today()).length,
      };
    });
    assert.ok(state.aligned && state.visible && state.clear,JSON.stringify({step,width,height,state}));
    if (reducedMotion==='reduce') assert.equal(state.camera,false);
    return state;
  };
  await page.locator('[data-act=welcomeDemo]').waitFor();
  const saved = () => page.evaluate(()=>[JSON.stringify(S), localStorage.getItem('lifegame.v3'),Cloud.saveRevision,location.hash,DEMO]);
  const before = await saved();
  await click('[data-act=welcomeDemo]');
  const initial = await check(0);
  if (width===393) {
    await page.setViewportSize({width:1024,height:690});
    await page.waitForTimeout(650);
    await check(0);
    await page.setViewportSize({width,height});
    await page.waitForTimeout(650);
    await check(0);
  }
  await click('.tour-ring');
  const earned = await check(1);
  assert.equal(earned.count,1);
  assert.equal(earned.award,20);
  assert.equal(earned.total-initial.total,earned.award);
  await click('.tour-back'); await check(0);
  await next(); assert.deepEqual(await check(1),earned);
  for(let i=2;i<7;i++) { await next(); await check(i); }
  await next();
  await page.locator('form[data-form=onboard]').waitFor();
  assert.deepEqual(await saved(), before);

  await page.reload();
  await click('[data-act=welcomeSkip]');
  await page.locator('form[data-form=onboard]').waitFor();
  await page.evaluate(()=>{ S.profile.name='Тест'; S.offerSeen=true; saveState(); });
  await page.goto(origin+'/#/settings');
  await page.reload();
  await page.waitForTimeout(550);
  const existing = await saved();
  await click('[data-act=tourReplay]');
  await check(0);
  await click('[data-act=tourAuto]');
  if(width===393) await check(1);
  await click('[data-act=tourAuto]');
  assert.equal(await page.locator('[data-act=tourAuto]').getAttribute('aria-pressed'),'false');
  await page.keyboard.press('Escape');
  await page.locator('#tour').waitFor({state:'detached'});
  assert.deepEqual(await saved(),existing);

  await click('[data-act=tourReplay]');
  await click('.tour-tip [data-act=tourNext]');
  await click('[data-act=tourSkip]');
  await page.waitForTimeout(950);
  assert.equal(await page.locator('#tour,#modal').count(),0);
  assert.deepEqual(await saved(),existing);
  assert.deepEqual(errors,[]);
  console.log('OK',width,height,reducedMotion,theme);
  await page.close();
}

(async()=>{
  const browser = await webkit.launch();
  try {
    for(const args of [[320,568,'reduce','violet'],[852,393,'reduce','amber'],[393,852,'no-preference','forest'],[1440,900,'no-preference','violet']])
      await testTour(browser,...args);
  } finally { await browser.close(); }
})().catch(err=>{console.error(err);process.exitCode=1;});
