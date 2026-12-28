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
    const mark = index => completeQuest(S.quests[index],{auto:true});`);
  return {run, next: () => {time += 86400000; run('rollover()');}, tick: () => {time += 31000;}};
}

test('legacy saves keep history and XP, journal collects gratitude, templates are optional',()=>{
  const {run} = game();
  run(`S.migrations = S.migrations.filter(x=>x!=='simpleSections');
    S.sections.push({id:'gratitude',type:'gratitude',order:8});
    S.sections.forEach(x=>x.hidden=false);
    S.quests.find(q=>q.auto==='gratitude').sectionId='gratitude';
    S.gratitude[today()]=['Солнце']; S.journal[today()]={text:'Прогулка'};
    S.meditation.sessions.push({d:today(),min:10});
    S.xp=3218; S.events.push({d:today(),k:'tracker',s:'gratitude',xp:5});
    S=migrate(S); const once=JSON.stringify(S); S=migrate(S);`);
  assert.equal(run('JSON.stringify(S)===once'),true);
  assert.equal(run('S.xp'),3218);
  assert.equal(run('xpIndex().sec.journal[today()]'),5);
  assert.equal(run('S.journal[today()].text'),'Прогулка');
  assert.equal(run('S.gratitude[today()][0]'),'Солнце');
  assert.equal(run("questsOf('journal').filter(q=>q.auto==='gratitude').length"),1);
  assert.equal(run("visibleSections().map(s=>s.id).join()"),'weight,workout,reading,meditation,journal');
  assert.equal(run('S.events[0].s'),'gratitude');
});

test('retired mechanics stay inactive after rollover and repeated actions',()=>{
  const {run,next}=game();
  run(`S.momentum={best:120,shields:2,cover:{}};
    for(let i=0;i<120;i++) S.momentum.cover[addDays(today(),-i)]='active';
    S.comeback={until:addDays(today(),3)}; S.journey={active:'body',runs:{}};
    dayRec().light=true; const previous=JSON.stringify([S.journey,S.momentum]);
    Math.random=()=>0.05; rollover(); completeQuest(S.quests[0]);`);
  assert.equal(run('S.events.find(e=>e.k==="quest").xp'),20);
  assert.equal(run('S.events.some(e=>e.rewardOf || e.k==="challenge" || e.achievementId==="streak100")'),false);
  next(); next();
  assert.equal(run('JSON.stringify([S.journey,S.momentum])===previous'),true);
  assert.equal(run('typeof recordPushups + typeof toggleLightDay + typeof toggleChallenge'),'undefinedundefinedundefined');
});

test('weekly report isolates Monday from Sunday, counts real victories and reconstructs levels',()=>{
  const {run,next} = game();
  run(`S.xp=70; const sunday=weekStart(); rollover(); mark(0); mark(1);
    const boss = {name:'test',sectionId:'workout',reward:{xp:100},stats:['strength']};
    S.bosses.push(boss); winBoss(boss,{cur:10}); emit({k:'boss',xp:5,note:'phase'}); afterChange();`);
  const xp = run('S.xp');
  next();
  const prev = run('journeyWeek(sunday)');
  assert.equal(prev.xp,xp-70);
  assert.equal(prev.quests,2);
  assert.equal(prev.active,1);
  assert.equal(prev.goals.length,0);
  assert.equal(prev.bosses.length,1);
  assert.equal(prev.from,1);
  assert.equal(prev.to,run('levelInfo('+xp+').level'));
  assert.equal(prev.stats[0].points,50);
  assert.equal(run('journeyWeek().xp'),10);
  assert.equal(run('journeyWeek().quests'),0);
  assert.equal(run('journeyWeek().goals.length'),0);
  assert.equal(run('journeyWeek().bosses.length'),0);
  assert.notEqual(prev.tip,run('journeyWeek().tip'));
});

test('old saves, cloudPush / cloudRefresh roundtrip on two devices and stale-write protection',async()=>{
  const db={}, a=game(db), b=game(db);
  a.run("S=migrate({...defaultState(),profile:{name:'Legacy'},xp:3218,custom:{value:42}}); rollover(); S.journey={active:'body',runs:{}}; mark(0)");
  assert.equal(await a.run('cloudPush()'),true);
  await b.run('cloudRefresh()');
  assert.equal(b.run('S.custom.value'),42);
  assert.equal(b.run('S.profile.name'),'Legacy');
  assert.equal(b.run('questStatus(S.quests[0]).done'),true);
  b.tick(); b.run('S.settings.showWill=true; mark(1)');
  assert.equal(await b.run('cloudPush()'),true);
  await a.run('cloudRefresh()');
  assert.equal(a.run('S.journey.active'),'body');
  assert.equal(a.run('S.settings.showWill'),true);
  assert.equal(a.run('S.xp'),b.run('S.xp'));
  a.tick(); a.tick(); a.run('S.settings.showWill=false;saveState()');
  assert.equal(await a.run('cloudPush()'),true);
  b.run('mark(2)');
  assert.equal(await b.run('cloudPush()'),false);
  assert.equal(b.run('Cloud.status'),'conflict');
  assert.equal(db.row.data.settings.showWill,false);
});
