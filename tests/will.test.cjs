// node --test tests/will.test.cjs
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

function game() {
  const storage = new Map();
  const context = vm.createContext({
    localStorage: {
      getItem: key => storage.get(key) ?? null,
      setItem: (key, value) => storage.set(key, value),
      removeItem: key => storage.delete(key),
    },
    setTimeout() {}, clearTimeout() {},
  });
  for (const file of ['util', 'store', 'engine', 'cloud']) {
    const source = fs.readFileSync(path.join(__dirname, '../Игра в жизнь 3.0/js', file + '.js'), 'utf8');
    vm.runInContext(source, context, { filename: file + '.js' });
  }
  return vm.runInContext(`({
    state: S, record: recordWillWin,
    undo: undoWillWin, merge: mergeWillChanges, today: willToday, level: levelInfo,
    day: today(), prior: addDays(today(), -1), load: loadState, xpOn, hasProgress,
  })`, context);
}

test('existing XP, active days, multiplier, badge names and unrelated data survive undo', () => {
  const g = game();
  const s = g.state;
  s.xp = 79;
  s.statXp.will = 43;
  s.achievements.first = g.prior;
  s.comeback = { until: g.day };
  s.journal[g.prior] = { text: 'Тест' };
  const original = structuredClone(s);
  for (const [level, xp] of [['easy', 5], ['medium', 10], ['hard', 20], ['extreme', 30]]) {
    const win = g.record('social', level, '  Тест  ');
    assert.equal(win.xp, xp);
    assert.equal(g.level().level, 2);
    assert.equal(s.xp, 79 + xp);
    assert.equal(s.statXp.will, 43 + xp);
    assert.equal(g.xpOn(g.day), xp);
    assert.equal(s.achievements['will-1'], g.day);
    assert.equal(g.load().events.at(-1).comment, 'Тест');
    assert.equal(g.undo(win.id), true);
    assert.equal(g.undo(win.id), false);
    assert.deepEqual(structuredClone(g.load()), original);
  }
  assert.equal(g.record('social', '9999'), undefined);
  assert.equal(g.record('unknown', 'medium'), undefined);
  assert.deepEqual(structuredClone(s), original);
});

test('partial credit, zero XP and all eight thresholds through victory 1000', () => {
  const g = game();
  const thresholds = [1, 10, 25, 50, 100, 250, 500, 1000];
  const events = [];
  for (let n = 1; n <= 1000; n++) {
    const win = g.record('other', 'extreme');
    events.push(win);
    assert.equal(win.xp, n <= 3 ? 30 : n === 4 ? 10 : 0);
    assert.equal(g.state.xp, Math.min(100, n * 30));
    assert.deepEqual(Object.keys(g.state.achievements), thresholds.filter(t => t <= n).map(t => 'will-' + t));
  }
  assert.equal(g.today().count, 1000);
  assert.equal(g.load().events.length, 1000);
  assert.equal(g.undo(events[0].id), false);
  assert.equal(g.undo(events.at(-1).id), true);
  assert.equal(g.state.achievements['will-1000'], undefined);
  assert.equal(g.state.statXp.will, 100);
  assert.equal(g.record('other', 'easy').xp, 0);
  assert.equal(g.state.achievements['will-1000'], g.day);
});

test('undo returns only the amount actually awarded and resets daily credit on a new date', () => {
  const g = game();
  for (let i = 0; i < 3; i++) g.record('social', 'extreme');
  const partial = g.record('delay', 'hard');
  assert.equal(partial.xp, 10);
  assert.equal(g.undo(partial.id), true);
  assert.equal(g.state.xp, 90);
  assert.equal(g.state.statXp.will, 90);
  for (const event of g.state.events) event.d = g.prior;
  assert.equal(g.today().count, 0);
  assert.equal(g.record('other', 'extreme').xp, 30);
  assert.equal(g.today().xp, 30);
  assert.equal(g.state.xp, 120);
});

test('merging two devices is idempotent and only changes XP from will victories', () => {
  const phone = game(), mac = game();
  mac.state.xp = 3218;
  mac.state.statXp.will = 20;
  mac.state.journal[mac.day] = { text: 'Запись с компьютера' };
  for (let i = 0; i < 3; i++) mac.record('emotions', 'extreme');
  const win = phone.record('food', 'hard');
  assert.equal(phone.hasProgress(phone.state), true);
  assert.equal(phone.merge(mac.state, [win.id]), true);
  assert.equal(phone.merge(mac.state, [win.id]), false);
  assert.equal(mac.today().count, 4);
  assert.equal(mac.today().xp, 100);
  assert.equal(mac.state.xp, 3318);
  assert.equal(mac.state.statXp.will, 120);
  phone.undo(win.id);
  assert.equal(phone.merge(mac.state, [win.id]), true);
  assert.equal(phone.merge(mac.state, [win.id]), false);
  assert.equal(mac.state.xp, 3308);
  assert.equal(mac.state.statXp.will, 110);
  assert.equal(mac.state.journal[mac.day].text, 'Запись с компьютера');
});
