const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

function game() {
  const values = new Map();
  let time = new Date(2026, 11, 27, 23, 59).getTime(); // Sunday, local time
  const context = vm.createContext({
    localStorage: {
      getItem: key => values.get(key) ?? null,
      setItem: (key, value) => values.set(key, value),
      removeItem: key => values.delete(key),
    },
    Date: class extends Date {
      constructor(...args) { super(...(args.length ? args : [time])); }
      static now() { return time; }
    },
    setTimeout() {}, clearTimeout() {}, ACTIONS: {}, FORMS: {}, INPUTS: {},
  });
  for (const name of ['util', 'store', 'engine', 'cloud', 'view-trackers', 'view-home']) {
    const file = path.join(__dirname, '../Игра в жизнь 3.0/js', name + '.js');
    vm.runInContext(fs.readFileSync(file, 'utf8'), context, { filename: file });
  }
  return {
    ...vm.runInContext(`({
      state: S, record: recordNutrition, score: nutritionScore, load: loadState,
      today, xpOn, levelInfo, hasProgress, workout: FORMS.saveWorkout,
      raise: () => ACTIONS.woGoal({dataset:{d:'1'}}),
      count: () => woWeekCount(weekStart()), row: todayWorkout,
      quest: () => questStatus(S.quests.find(q => q.auto === 'workout')),
      daily: dailyQuests,
    })`, context),
    nextDay() { time += 120000; },
  };
}

test('personal calorie plan gives peak XP, with no advantage below plan', () => {
  const g = game();
  for (const [intake, xp] of [[1500,40],[1501,39],[1525,39],[1526,38],[1750,30],[2000,20],[2250,10],[2375,5],[2700,5],[1475,39],[1250,30]]) {
    assert.equal(g.score(2500, 1500, intake).xp, xp);
    assert.equal(g.score(null, 1500, intake).xp, xp);
  }
  assert.equal(g.score(null, 2100, 2100).xp, 40);
  for (const args of [[0,0,0],[null,-1,2000],[null,1.5,2040],[2250,1800,0],[2250,1800,NaN],[2250,1800,-3]]) {
    assert.equal(g.record(...args), null);
  }
  assert.equal(g.state.events.length, 0);
});

test('one nutrition result per local day, edits adjust XP and indexes, no streak farming', () => {
  const g = game(), s = g.state;
  const day = g.today();
  s.xp = 50;
  s.statXp.body = 17;
  s.weight.entries.push({d: day, kg: 73});
  s.comeback = {until: day};
  const original = structuredClone(s.momentum);
  const event = g.record(null, 1500, 2000);
  assert.equal(g.xpOn(day), 20);
  assert.equal(g.hasProgress({events:[event]}), true);
  assert.equal(g.record(null, 1500, 1500).id, event.id);
  assert.equal(g.levelInfo().level, 2);
  assert.equal(g.xpOn(day), 40);
  g.record(null, 1500, 1500);
  assert.equal(s.xp, 90);
  g.record(2250, 1500, 2400);
  assert.equal(g.levelInfo().level, 1);
  assert.equal(g.xpOn(day), 5);
  assert.equal(s.statXp.body, 22);
  assert.equal(s.events.length, 1);
  assert.deepEqual(structuredClone(s.momentum), original);
  g.nextDay();
  g.record(null, 1500, 2000);
  const saved = g.load();
  assert.equal(saved.events.length, 2);
  assert.equal(saved.xp, 75);
  assert.equal(saved.weight.entries[0].kg, 73);
  assert.equal(g.xpOn(day), 5);
  assert.equal(g.xpOn(g.today()), 20);
});

test('today uses workout journal, one submit per form and a fresh count on Monday', () => {
  const g = game(), s = g.state;
  const daily = g.daily().length;
  g.raise(); g.raise(); g.raise();
  assert.match(g.row(), /0 из 7/);
  const data = {type:'cardio', min:32, effort:2, d:g.today()};
  const form = () => ({dataset:{}, closest:()=>null});
  const first = form();
  g.workout(data,first);
  const xp = s.xp;
  g.workout(data,first);
  assert.equal(s.xp,xp);
  assert.equal(g.count(),1);
  assert.equal(g.quest().count,1);
  assert.match(g.row(), /1 из 7/);
  for(let i=1;i<7;i++) g.workout(data,form());
  assert.equal(g.load().workouts.list.length,7);
  assert.equal(g.quest().done,true);
  assert.match(g.row(), /Цель взята/);
  assert.equal(g.daily().length,daily);
  g.nextDay();
  assert.equal(g.count(),0);
  assert.equal(g.quest().count,0);
  g.workout(data,form());
  assert.equal(g.count(),0);
  assert.equal(g.quest().count,0);
  s.sections.find(sec=>sec.id==='workout').hidden=true;
  assert.equal(g.row(),'');
});

test('previous push-up workouts remain in the journal without a new counter', () => {
  const g = game(), s = g.state;
  const previous = {d:g.today(),id:'old',pushupId:'p',reps:150,type:'strength'};
  s.workouts.list.push(previous);
  s.events.push({k:'pushups',id:'p',d:g.today(),xp:40});
  assert.equal(g.count(),1);
  assert.match(g.row(), /1 из 4/);
  assert.doesNotMatch(g.row(), /pushups|Отжимания/);
  assert.equal(g.hasProgress(s),true);
  assert.equal(g.xpOn(g.today()),40);
  assert.deepEqual(s.workouts.list[0],previous);
});
