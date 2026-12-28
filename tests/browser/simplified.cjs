// Run with Node and Playwright WebKit. All app requests are served from disk.
const { webkit } = require('playwright');
const path = require('node:path');
const fs = require('node:fs/promises');
const assert = require('node:assert/strict');

const root = path.resolve(__dirname, '../../Игра в жизнь 3.0');
const origin = 'https://tour.test';
const types = {'.js':'application/javascript', '.html':'text/html', '.css':'text/css', '.svg':'image/svg+xml'};
async function testLayout(browser, width, height, reducedMotion, theme) {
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
  await page.evaluate(()=>{
    S.profile.name = 'Алекс';
    S.offerSeen = true;
    S.xp = 3218;
    S.achievements.first=today();
    S.achievements.lvl5=today();
    S.days[today()].rewards = 2;
    S.settings.sound=false;
    saveState();
  });
  await page.reload();
  const view = page.locator('#view');
  const nav = target => click((width<900 ? '#bottomNav button' : '#sidebar .nav-item')+'[data-to="'+target+'"]');
  async function check(name, selector) {
    await page.locator(selector).first().waitFor();
    assert.doesNotMatch(await view.innerText(),/Что-то пошло|Кампании|Сложный день|Испытание дня|Множитель|Щиты|Арена|Отжимания|Импульс/);
    const size = await page.evaluate(()=>[innerWidth,document.documentElement.scrollWidth]);
    assert.ok(size[1]<=width+1 && size[0]===width,JSON.stringify({name,width,size}));
    if (process.env.PREVIEW_DIR) {
      await page.locator('#toasts .toast').evaluateAll(nodes=>nodes.forEach(n=>n.click()));
      await page.waitForTimeout(480);
      await page.screenshot({path:path.join(process.env.PREVIEW_DIR,name+'-'+width+'.png')});
    }
  }
  await check('home','[data-act=newWorkout]');
  assert.equal(await page.locator('#bottomNav button').count(),5);
  assert.equal(await page.locator('#view .bar.thick').evaluate(el=>el.offsetHeight),10);
  if(width>=900) assert.ok(await page.locator('#sidebar .bar i').evaluate(el=>el.offsetWidth>0));
  assert.equal(await page.locator('#view [data-act=willOpen], #sidebar [data-to=friends]').count(),0);
  await nav('sections');
  await check('sections','.templates');
  assert.equal(await view.locator('.sec-tile').count(),4);
  assert.equal(await view.locator('[data-act=addTemplate]').count(),4);
  assert.match(await view.locator('[data-to="s/reading"]').innerText(),/0 XP/);
  await click('[data-act=findTemplates]');
  await check('catalog','.templates');
  await click('#view [data-to="s/journal"]');
  await check('journal','[data-form=saveJournal]');
  await page.fill('textarea[name=text]','Прогулка у моря');
  await click('[data-form=saveJournal] .primary');
  await click('[data-act=journalView][data-v=gratitude]');
  await check('gratitude','[data-form=saveGratitude]');
  for (let i=0;i<3;i++) await page.fill('[name=g'+i+']',['Друзья','Солнце','Книги'][i]);
  await click('[data-form=saveGratitude] .primary');
  await page.reload();
  assert.equal(await page.inputValue('[name=g1]'),'Солнце');
  await click('[data-act=journalView][data-v=journal]');
  assert.equal(await page.inputValue('textarea[name=text]'),'Прогулка у моря');
  assert.equal(await page.evaluate(()=>xpIndex().sec.journal[today()]),40);
  await nav('sections');
  assert.match(await view.locator('[data-to="s/journal"]').innerText(),/40 XP/);
  await click('[data-act=addTemplate][data-id=will]');
  await check('will','[data-act=willOpen]');
  await click('[data-act=willOpen]');
  await click('.will-options label:first-child span >> nth=0');
  await click('.will-levels label:first-child span');
  await click('.will-form button[type=submit]');
  assert.equal(await page.evaluate(()=>willWins().length),1);
  await click('[data-act=hideWill]');
  await page.locator('[data-act=addTemplate][data-id=will]').waitFor();
  await nav('arena');
  await check('goals-empty','.goal-list');
  await click('.page-h [data-act=newGoal]');
  await page.fill('[name=title]','Прочитать пять книг');
  await page.selectOption('[name=sectionId]','reading');
  await click('[data-form=saveQuest] .primary');
  await check('goals','.goal-list .quest');
  await click('.goal-list .quest');
  await click('[data-r="1"]');
  await view.locator('.quest.done').waitFor();
  assert.equal(await page.evaluate(()=>S.events.filter(e=>e.note==='Прочитать пять книг').length),1);
  await click('[data-v=battles]');
  await page.waitForFunction(()=>route.arg==='battles');
  assert.equal(await view.locator('[data-act=newBoss]').count(),0);
  await page.evaluate(()=>{Cloud.profile={premium_until:'infinity'};render()});
  await check('battles','[data-act=newBoss]');
  await click('.page-h [data-act=newBoss]');
  await check('boss-form','[name=deadline]');
  assert.equal(await view.locator('.g-main > .stack').count(),2);
  await page.fill('[name=name]','Прочитать 100 страниц');
  await page.selectOption('[name=sectionId]','reading');
  await page.fill('[name=target]','100');
  await click('[data-act=createBoss]');
  await page.waitForFunction(()=>route.name==='boss');
  assert.equal(await page.evaluate(()=>visibleBosses().length),1);
  await nav('stats');
  await check('progress','.progress-tabs');
  await click('[data-act=progressTab][data-v=week]');
  await check('week','.j-week');
  await click('[data-act=storyOpen]');
  await page.locator('canvas[width="1080"][height="1920"]').waitFor();
  await page.keyboard.press('Escape');
  await click('[data-act=progressTab][data-v=badges]');
  await check('badges','.achv');
  await nav('profile');
  await check('profile','#view [data-to=friends]');
  await click('#view [data-to=friends]');
  await check('friends','#view .page-h [data-to=profile]');
  await nav('sections');
  await click('[data-act=addTemplate][data-id=meditation]');
  await page.waitForFunction(()=>route.arg==='meditation');
  await page.reload();
  assert.equal(await page.evaluate(()=>visibleSections().filter(s=>s.id==='meditation').length),1);
  await nav('sections');
  await click('[data-act=addTemplate][data-id=content]');
  await click('[data-act=swapTemplate][data-old=reading]');
  await page.waitForFunction(()=>route.arg==='content');
  assert.equal(await page.evaluate(()=>sectionUnlocked('content') && !sectionUnlocked('reading')),true);
  assert.deepEqual(errors,[]);
  console.log('OK',width);
  await page.close();
}
(async()=>{
  const browser = await webkit.launch();
  try {
    await Promise.all([[393,852,'reduce','forest'],[1440,900,'reduce','violet'],[320,568,'reduce','amber']].map(args=>testLayout(browser,...args)));
  } finally { await browser.close(); }
})().catch(err=>{console.error(err);process.exitCode=1;});
