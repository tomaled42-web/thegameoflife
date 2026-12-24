const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

function game(db = {}) {
  const local = new Map();
  let time = +new Date(2026, 11, 27, 23, 55);
  // Only the saves query chain, including the optimistic updated_at condition.
  const sb = { from(table) {
    assert.equal(table, 'saves');
    let write, version;
    return {
      insert(value) { write = value; return this; },
      update(value) { write = value; return this; },
      eq(key, value) { if (key === 'updated_at') version = value; return this; },
      select() { return this; },
      async maybeSingle() {
        if (write && db.row?.updated_at !== version) return {data:null};
        if (write) db.row = structuredClone(write);
        return {data:structuredClone(db.row)};
      },
    };
  }};
  const context = vm.createContext({
    localStorage: {
      getItem: key => local.get(key) ?? null,
      setItem: (key,value) => local.set(key,value),
      removeItem: key => local.delete(key),
    },
    Date: class extends Date {
      constructor(...args) { super(...(args.length ? args : [time])); }
      static now() { return time; }
    },
    toast() {}, setTimeout() {}, clearTimeout() {}, DEMO:false, sb, console,
    ACTIONS:{}, FORMS:{}, INPUTS:{},
  });
  const run = script => vm.runInContext(script,context);
  for (const name of ['util','store','engine','cloud','journey','view-trackers']) {
    const file = path.join(__dirname,'../Игра в жизнь 3.0/js',name + '.js');
    vm.runInContext(fs.readFileSync(file,'utf8'),context,{filename:file});
  }
  run(`Object.assign(Cloud,{sb, user:{id:'test'},profile:{premium_until:'infinity'},saveReady:true,saveAccount:'test'});
    const plan = () => campaignPlan(activeCampaign());
    const mark = index => markCampaignQuest(plan().quests[index].id,today());
    const rest = () => toggleLightDay(today());`);
  return {run, next: () => {time += 86400000; run('rollover()');}, tick: () => {time += 31000;}};
}

for (const id of ['body','will','intellect']) {
  test(id + ': 30 days, reload, three chapters, reversals, no second final reward', () => {
    const { run, next } = game();
    run('rollover()');
    assert.equal(run(`setCampaign('${id}',5,['',''])`),true);
    for(let i=0;i<30;i++) {
      if(i) next();
      assert.equal(run('plan().n'),i);
      assert.equal(run('plan().quests[1].xp'),10 + 5*Math.floor(i/10));
      if (run('plan().quests[0].workout')) run("FORMS.saveWorkout({min:30},{dataset:{},closest(){}})");
      else run('mark(0)');
      run('S=loadState()');
      assert.equal(run('campaignStatus(plan().quests[0]).done'),true);
      run('mark(1); afterChange(); checkAchievements()');
      assert.equal(run('plan().count'),i+1);
      const xp = run('S.xp');
      run('mark(1)');
      assert.equal(run('plan().count'),i);
      if (i%10===9) assert.equal(run('S.achievements[chapterBadge(activeCampaign(),plan().stage)]'),undefined);
      run('mark(1); S=loadState()');
      assert.equal(run('S.xp'),xp);
      assert.equal(run('S.xp'),run('sum(S.events,e=>e.xp)'));
    }
    assert.equal(run('plan().finished'),true);
    next();
    const xp = run('S.xp');
    run('mark(0); mark(1); afterChange()');
    assert.equal(run('S.xp'),xp);
    assert.equal(run("S.events.filter(e=>e.achievementId?.startsWith('journey-')).length"),3);
    assert.equal(run('new Set(campaignDates(activeCampaign())).size'),30);
  });
}

test('existing reading quest is shared; stale date, identical links and same-day switch blocked',()=>{
  const {run,next} = game();
  run("rollover(); const book=S.quests.find(q=>q.auto==='reading'); const first=today()");
  assert.equal(run("setCampaign('intellect',3,[book.id,book.id])"),false);
  run("setCampaign('intellect',3,[book.id,'']); FORMS.logReading({min:30}); autoQuest('reading'); mark(1)");
  assert.equal(run("S.events.filter(e=>e.q===book.id).length"),1);
  assert.equal(run("S.events.filter(e=>e.k==='quest').length"),2);
  assert.equal(run('plan().count'),1);
  assert.equal(run("setCampaign('will',5,['',''])"),false);
  run('undoQuest(book)');
  assert.equal(run('plan().count'),0);
  run('autoQuest("reading")');
  next();
  run("markCampaignQuest(book.id,first); toggleLightDay(first)");
  assert.equal(run('questStatus(book).done || isLightDay()'),false);
  assert.equal(run("setCampaign('will',5,['',''])"),true);
  assert.equal(run("campaignDates(campaignById('intellect')).length"),1);
});

test('recovery does not grant XP, consume shields, stack days, or advance the campaign',()=>{
  const {run,next} = game();
  run("rollover(); setCampaign('will',3,['','']); mark(0); mark(1)");
  next();
  const xp = run('S.xp');
  run('rest(); for(let i=0;i<3;i++) for(const q of lightTasks()) toggleLightStep(q.id,today()); mark(0); rest(); rest(); S=loadState()');
  assert.equal(run('isLightDay()'),true);
  assert.equal(run('S.xp'),xp);
  assert.equal(run('dayRec().acts'),0);
  assert.equal(run('momentumStreak()'),1);
  assert.equal(run('plan().count'),1);
  run('const q1=dailyQuests()[0]; completeQuest(q1,{auto:true}); undoQuest(q1)');
  assert.equal(run("S.momentum.cover[today()]"),'rest');
  for(let i=0;i<4;i++){ next(); assert.equal(run('isLightDay()'),false); run('rest()'); }
  next();
  assert.equal(run('S.momentum.shields'),1);
  assert.equal(run('xpMultiplier()'),1);
  assert.equal(run('momentumStreak()'),1);
  run('mark(0); mark(1)');
  assert.equal(run('momentumStreak()'),2);
  assert.equal(run('plan().count'),2);
});

test('weekly report isolates Monday from Sunday, counts real victories and reconstructs levels',()=>{
  const {run,next} = game();
  run(`S.xp=70; const sunday=weekStart(); rollover(); setCampaign('will',5,['','']); mark(0); mark(1);
    const boss = {name:'test',sectionId:'workout',reward:{xp:100},stats:['strength']};
    S.bosses.push(boss); winBoss(boss,{cur:10}); emit({k:'boss',xp:5,note:'phase'}); afterChange();`);
  const xp = run('S.xp');
  next();
  const prev = run('journeyWeek(sunday)');
  assert.equal(prev.xp,xp-70);
  assert.equal(prev.quests,2);
  assert.equal(prev.best,1);
  assert.equal(prev.gain,1);
  assert.equal(prev.bosses.length,1);
  assert.equal(prev.from,1);
  assert.equal(prev.to,run('levelInfo('+xp+').level'));
  assert.equal(prev.stats[0].points,50);
  assert.equal(run('journeyWeek().xp'),10);
  assert.equal(run('journeyWeek().quests'),0);
  assert.equal(run('journeyWeek().gain'),0);
  assert.equal(run('journeyWeek().bosses.length'),0);
  assert.notEqual(prev.tip,run('journeyWeek().tip'));
});

test('old saves, cloudPush / cloudRefresh roundtrip on two devices and stale-write protection',async()=>{
  const db={}, a=game(db), b=game(db);
  a.run("S=migrate({...defaultState(),profile:{name:'Legacy'},xp:3218,custom:{value:42}}); rollover(); setCampaign('body',10,['','']); mark(0)");
  assert.equal(await a.run('cloudPush()'),true);
  await b.run('cloudRefresh()');
  assert.equal(b.run('S.custom.value'),42);
  assert.equal(b.run('S.profile.name'),'Legacy');
  assert.equal(b.run('questStatus(plan().quests[0]).done'),true);
  b.tick(); b.run('mark(1); rest()');
  assert.equal(await b.run('cloudPush()'),true);
  await a.run('cloudRefresh()');
  assert.equal(a.run('plan().count'),1);
  assert.equal(a.run('isLightDay()'),true);
  assert.equal(a.run('S.xp'),b.run('S.xp'));
  a.tick(); a.tick(); a.run('rest()');
  assert.equal(await a.run('cloudPush()'),true);
  b.run('toggleLightStep(lightTasks()[0].id,today())');
  assert.equal(await b.run('cloudPush()'),false);
  assert.equal(b.run('Cloud.status'),'conflict');
  assert.equal(db.row.data.days[a.run('today()')].light,false);
});

test('daily push-up goal fills the workout slot without creating a second reward',()=>{
  const {run,next} = game();
  run("rollover(); setCampaign('body',5,['','']); mark(0); mark(1)");
  next(); run('mark(0); mark(1)');
  next(); run('mark(1)');
  assert.equal(run('plan().quests[0].workout'),true);
  const xp = run('S.xp');
  run('recordPushups(150,150); mark(0); afterChange()');
  assert.equal(run('S.xp'),xp+40);
  assert.equal(run('plan().count'),3);
  assert.equal(run('S.workouts.list.length'),1);
  run('recordPushups(100,150)');
  assert.equal(run('plan().count'),2);
  assert.equal(run('S.workouts.list.length'),0);
});

test('both existing quests are credited once even when completed before starting the campaign',()=>{
  const {run} = game();
  run('rollover(); const pair=dailyQuests().slice(0,2); pair.forEach(q=>completeQuest(q,{auto:true}))');
  const xp = run('S.xp');
  assert.equal(run("setCampaign('body',10,pair.map(q=>q.id))"),true);
  run('afterChange(); S=loadState(); afterChange()');
  assert.equal(run('S.xp'),xp);
  assert.equal(run('plan().count'),1);
  assert.equal(run('journeyWeek().quests'),2);
});
