// Offline WebKit. All remote requests (including auth and payments) are blocked.
const {webkit} = require('playwright');
const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs/promises');
const root = path.resolve(__dirname, '../../Игра в жизнь 3.0');
const origin = 'https://billing.test';

async function exercise(browser,width,height) {
  const page = await browser.newPage({viewport:{width,height},isMobile:width<900,hasTouch:width<900,
    timezoneId:'Europe/Moscow',reducedMotion:'reduce',serviceWorkers:'block'});
  page.setDefaultTimeout(5000);
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.route('**/*',async r=>{
    const url=new URL(r.request().url());
    if(url.origin!==origin) return r.abort();
    await r.fulfill({path:path.join(root,url.pathname==='/'?'index.html':url.pathname.slice(1))});
  });
  await page.goto(origin);
  await page.evaluate(()=>{
    S.profile.name='Тест';S.offerSeen=true;
    Cloud.status='ok';Cloud.user={id:'stub',email:'billing@example.invalid'};
    Cloud.profile={premium_until:null,trial_until:null};
    window.checkoutRequests=[]; window.flags=[];
    Cloud.sb={
      functions:{invoke:async(n,{body})=>{
        checkoutRequests.push(body);
        await new Promise(resolve=>setTimeout(resolve,80));
        return {error:{context:{json:async()=>({error:'auto_unavailable'})}}};
      }},
      from:()=>({select:()=>({eq:()=>({maybeSingle:async()=>({data:Cloud.profile})})})}),
      rpc:async(name,params)=>{
        if(name!=='my_billing')throw Error('wrong function');
        flags.push(params.p_cancel);
        if(window.failCancel)throw Error('offline');
        return {data:params.p_cancel ? {state:'off',can_cancel:false} :
          {state:'active',can_cancel:true,next_due:'2027-01-31T12:05:00Z'}};
      },
    };
    closeModal(true);openPaywall();
  });
  const modal=page.locator('#modal .modal');
  const box=modal.locator('[data-renew]');
  const action=n=>page.locator('#modal [data-act="'+n+'"]');
  assert.equal(await box.isChecked(),false);
  assert.match(await modal.innerText(),/349 ₽/);
  const checkFit=async()=>assert.ok(await modal.evaluate(e=>e.scrollWidth<=e.clientWidth+1&&e.clientWidth<=innerWidth),'overflow '+width);
  await checkFit();
  if (process.env.PREVIEW_DIR) {
    await page.locator('#toasts .toast').evaluateAll(nodes=>nodes.forEach(n=>n.click()));
    await page.locator('#toasts .toast').first().waitFor({state:'hidden',timeout:6500});
    await action('payStart').scrollIntoViewIfNeeded();
    await page.waitForTimeout(500);
    await page.screenshot({path:path.join(process.env.PREVIEW_DIR,'billing-'+width+'.png')});
  }
  await box.check();
  assert.match(await modal.innerText(),/ежемесячно до отмены/);
  await modal.locator('[data-v="year"]').click();
  assert.equal(await box.isVisible(),false);assert.equal(await box.isChecked(),false);
  await action('payStart').click();
  await page.waitForFunction(()=>!paying);
  await modal.locator('[data-v="month"]').click();assert.equal(await box.isChecked(),false);
  await action('payStart').click();await page.waitForFunction(()=>!paying);
  await box.check();
  await action('payStart').evaluate(e=>{e.click();e.click()});
  await page.waitForFunction(()=>!paying);
  assert.deepEqual(await page.evaluate(()=>checkoutRequests),[
    {plan:'year',price:1490,auto:false,terms:null},
    {plan:'month',price:349,auto:false,terms:null},
    {plan:'month',price:349,auto:true,terms:'monthly-349-v1'},
  ]);
  await page.evaluate(()=>{closeModal(true);Cloud.profile.premium_until='2126-01-01T00:00:00Z';openPaywall()});
  assert.equal(await modal.count(),0);
  await page.evaluate(()=>{Cloud.profile.premium_until='2027-01-31T12:05:00Z';location.hash='#/settings'});
  await page.locator('#view [data-act="billingManage"]').click();
  await action('confirmUnlink').waitFor();
  await checkFit();assert.match(await modal.innerText(),/31 января 2027/);
  if (process.env.PREVIEW_DIR) {
    await page.locator('#toasts .toast').evaluateAll(nodes=>nodes.forEach(n=>n.click()));
    await page.waitForTimeout(550);
    await page.screenshot({path:path.join(process.env.PREVIEW_DIR,'cancel-'+width+'.png')});
  }
  await action('confirmUnlink').click();await checkFit();
  await action('billingManage').click();
  await action('confirmUnlink').click();await checkFit();
  assert.deepEqual(await page.evaluate(()=>flags),[false,false]);
  await page.evaluate(()=>{window.failCancel=true});
  await action('cancelRenewal').click();
  await action('billingManage').waitFor();
  assert.match(await modal.innerText(),/Не удалось/);
  await page.evaluate(()=>{window.failCancel=false});
  await action('billingManage').click();
  await action('confirmUnlink').click();
  await action('cancelRenewal').click();
  await page.getByText('Автопродление отключено.',{exact:false}).first().waitFor();
  assert.deepEqual(await page.evaluate(()=>flags),[false,false,true,false,true]);
  assert.equal(await page.evaluate(()=>Cloud.profile.premium_until),'2027-01-31T12:05:00Z');
  assert.deepEqual(errors,[]);
  console.log('Billing WebKit passed',width);
  await page.close();
}
(async()=>{
  const browser=await webkit.launch();
  try{await Promise.all([[320,568],[393,852],[1440,900]].map(a=>exercise(browser,...a)))}
  finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
