/* Каркас приложения: маршруты, навигация, бегущая строка, напоминания */
'use strict';

let route = { name: 'home', arg: null };
let lastRouteKey = null;
let justQuest = null;

const ROUTES = {
  home: () => renderHome(),
  will: () => renderWillStats(),
  week: () => renderProgress('week'),
  sections: () => renderSections(),
  s: id => renderSection(id),
  arena: tab => renderArena(tab),
  'arena-new': () => renderBossForm(),
  boss: id => renderBoss(id),
  stats: tab => renderProgress(tab),
  friends: () => renderFriends(),
  profile: () => renderProfile(),
  settings: () => renderSettings(),
};

function parseHash() {
  const h = location.hash.replace(/^#\/?/, '');
  let [name, arg] = h.split('/');
  const thanks = name === 's' && (arg === 'gratitude' || sectionById(arg)?.type === 'gratitude');
  if (thanks) arg = 'journal';
  if (name === 'stats' && arg === 'will') [name, arg] = ['will', null];
  route = ROUTES[name] ? { name, thanks, arg: arg && name !== 'friends' ? decodeURIComponent(arg) : arg || null } : { name: 'home', arg: null };
}
function go(path) { if (location.hash !== '#/' + path) location.hash = '#/' + path; else render(); }

function render() {
  const key = route.name + '/' + (route.arg || '') + (route.thanks ? '/thanks' : '');
  const isNew = key !== lastRouteKey;
  const view = $('#view');
  let html;
  try {
    const sec = route.name === 's' ? [sectionById(route.arg)].find(x => x && allowed(x)) : null;
    if (['arena-new', 'boss'].includes(route.name) && !isPremium()) html = lockedView('Битвы с боссами', 'Большие цели становятся боссами. Каждое действие — удар.', 'swords');
    else if (sec && !sectionUnlocked(route.arg)) html = lockedView(sec.name, `В бесплатной версии доступны ${FREE_SECTIONS} раздела. Выбрать их можно порядком в «Разделах».`, sec.icon);
    else html = ROUTES[route.name](route.arg);
  }
  catch (e) { console.error(e); html = `<div class="card mt2">${emptyState('alert', 'Что-то пошло не так при отрисовке экрана. Данные в порядке.<br><small>' + esc(e.message) + '</small>')}</div>`; }
  view.innerHTML = topbar() + html;
  view.classList.toggle('enter', isNew);
  view.querySelectorAll('.card, .reveal').forEach((c, i) => c.style.setProperty('--i', Math.min(i, 12)));
  if (isNew) { window.scrollTo(0, 0); lastRouteKey = key; }
  renderSidebar(); renderBottomNav();
  animateAfterRender(view);
  animateAfterRender($('#sidebar'));
  if (window.afterViewRender) { const f = window.afterViewRender; window.afterViewRender = null; f(); }
  justQuest = null;
}
const rerender = () => render();

/* ---------- верхняя панель ---------- */
function topbar() {
  const names = { will: 'Воля', week: 'Прогресс', home: 'Главная', sections: 'Разделы', s: 'Разделы', arena: 'Цели', 'arena-new': 'Цели', boss: 'Цели', stats: 'Прогресс', friends: 'Друзья', profile: 'Профиль', settings: 'Настройки' };
  const groups = { will: 'Разделы', week: 'Обзор', home: 'Обзор', stats: 'Обзор', friends: 'Профиль', profile: 'Персонаж', settings: 'Система', arena: 'Игра', 'arena-new': 'Игра', boss: 'Игра', sections: 'Жизнь', s: 'Жизнь' };
  const li = levelInfo(), nm = S.profile.name || 'Герой';
  return `<div class="topbar">
    <div class="crumbs">${icon('home', 18)}<span>${groups[route.name]}</span><span>/</span><b>${names[route.name]}</b></div>
    <div class="m-only"><div class="row"><div class="avatar" style="width:36px;height:36px">${esc(nm[0].toUpperCase())}</div><div><b style="font-weight:500;display:block;line-height:1.2">${esc(nm)}</b><small class="dim">Ур. ${li.level} · ${esc(currentTitle())}</small></div></div></div>
    <div class="top-actions">
      <button class="icon-btn" data-act="nav" data-to="settings" aria-label="Напоминания">${icon('bell', 18)}</button>
      <button class="icon-btn d-only" data-act="nav" data-to="settings" aria-label="Настройки">${icon('settings', 18)}</button>
      <button class="who d-only" data-act="nav" data-to="profile"><div class="avatar">${esc(nm[0].toUpperCase())}</div><div style="text-align:left"><b>${esc(nm)}</b><small>Ур. ${li.level} · ${esc(currentTitle())}</small></div></button>
    </div>
  </div>`;
}

/* ---------- боковая панель ---------- */
function renderSidebar() {
  const r = route.name, nm = S.profile.name || 'Герой', last = lastActiveDay();
  const item = (to, ic, label, extra = '', active = r === to) =>
    `<button class="nav-item ${active ? 'active' : ''}" data-act="nav" data-to="${to}">${icon(ic, 19)}<span>${label}</span>${extra}</button>`;
  const li = levelInfo();
  $('#sidebar').innerHTML = `
    <div class="brand"><div class="brand-mark">${icon('sparkle', 18)}</div><div><b>Игра в жизнь</b><small>Личная RPG · 3.0</small></div></div>
    <div class="side-hello"><h3>С возвращением,<br>${esc(nm)}</h3><p>Последняя активность: ${last ? relDay(last) : 'ещё впереди'}</p></div>
    <div class="nav-group">Обзор</div>
    ${item('home', 'grid', 'Главная')}
    ${item('stats', 'chart', 'Прогресс', '', ['stats','week'].includes(r))}
    ${item('arena', 'target', 'Цели', '', ['arena','arena-new','boss'].includes(r))}
    ${item('profile', 'user', 'Профиль', `<span class="count">${li.level}</span>`, ['profile','friends'].includes(r))}
    <div class="nav-group" style="display:flex;justify-content:space-between;align-items:center">Разделы<button class="icon-btn sm plain" data-act="nav" data-to="sections" aria-label="Управлять разделами" style="width:24px;height:24px">${icon('plus', 14)}</button></div>
    ${visibleSections().map(s => `<button class="nav-item ${r === 's' && route.arg === s.id ? 'active' : ''}" data-act="nav" data-to="s/${s.id}"><span class="sec-ic" style="--sc:${s.color}">${icon(s.icon, 19)}</span><span>${esc(s.name)}</span>${!sectionUnlocked(s.id) ? `<span class="count" style="margin-left:auto">${icon('crown', 12)}</span>` : sectionDoneToday(s) ? `<span class="dot" style="background:${s.color}"></span>` : ''}</button>`).join('')}
    ${S.settings.showWill ? item('will', 'shield', 'Воля') : ''}
    ${item('sections', 'menu', 'Все разделы', '', r === 'sections')}
    <div class="side-foot">
      <div class="nav-group">Система</div>
      ${item('settings', 'settings', 'Настройки')}
      <div class="card tight flat mt" style="border-radius:18px">
        <div class="row between"><span class="label">Уровень ${li.level}</span><span class="sub">${fmtNum(li.left)} XP</span></div>
        <div class="mt" style="margin-top:10px">${bar(li.pct, 'side-xp', { cls: 'thin acc' })}</div>
      </div>
    </div>`;
}
function sectionDoneToday(s) {
  const dq = questsOf(s.id, 'daily');
  return dq.length && dq.every(x => questStatus(x).done);
}

/* ---------- нижняя навигация ---------- */
function renderBottomNav() {
  const r = route.name;
  const b = (to, ic, label, act) => `<button class="${act ? 'active' : ''}" data-act="nav" data-to="${to}">${icon(ic, 22)}<span>${label}</span></button>`;
  $('#bottomNav').innerHTML =
    b('home', 'grid', 'Главная', r === 'home') +
    b('sections', 'leaf', 'Разделы', ['sections','s','will'].includes(r)) +
    b('arena', 'target', 'Цели', ['arena', 'arena-new', 'boss'].includes(r)) +
    b('stats', 'chart', 'Прогресс', ['stats','week'].includes(r)) +
    b('profile', 'user', 'Профиль', ['profile','settings','friends'].includes(r));
}

/* ---------- обработка событий ---------- */
document.addEventListener('pointerdown', e => { lastTap = { x: e.clientX, y: e.clientY }; }, { passive: true });
document.addEventListener('click', e => {
  const el = e.target.closest('[data-act]');
  if (!el) return;
  const fn = ACTIONS[el.dataset.act];
  if (!fn) return;
  e.preventDefault(); e.stopPropagation();
  const r = fn(el, e);
  if (r instanceof Promise) r.then(v => { if (v !== false) { render(); flushFx(); } });
  else if (r !== false) { render(); flushFx(); }
});
document.addEventListener('submit', e => {
  const f = e.target.closest('form[data-form]');
  if (!f) return;
  e.preventDefault();
  const data = Object.fromEntries(new FormData(f));
  const r = FORMS[f.dataset.form](data, f);
  const fin = v => { if (v !== false) { render(); flushFx(); } };
  if (r instanceof Promise) r.then(fin); else fin(r);
});
document.addEventListener('input', e => {
  const el = e.target.closest('[data-input]');
  if (el && INPUTS[el.dataset.input]) INPUTS[el.dataset.input](el, e);
});
document.addEventListener('change', e => {
  const el = e.target.closest('[data-change]');
  if (el && INPUTS[el.dataset.change]) { const r = INPUTS[el.dataset.change](el, e); if (r !== false) { render(); flushFx(); } }
});
document.addEventListener('pointermove', e => {
  const c = e.target.closest('.chart'); if (c) chartPointer(c, e.clientX);
}, { passive: true });
document.addEventListener('pointerdown', e => {
  const c = e.target.closest('.chart'); if (c) chartPointer(c, e.clientX);
}, { passive: true });
document.addEventListener('pointerout', e => {
  const c = e.target.closest('.chart');
  if (c && !c.contains(e.relatedTarget)) { const cur = c.querySelector('.ccur'); if (cur) cur.style.display = 'none'; }
});
document.addEventListener('keydown', e => { if (e.key === 'Escape') closeModal(); });

ACTIONS.nav = el => { go(el.dataset.to); return false; };
ACTIONS.questUndo = el => { const qq = S.quests.find(x => x.id === el.dataset.id); if (qq) undoQuest(qq); };
ACTIONS.quest = el => {
  const id = el.dataset.id;
  const qq = S.quests.find(x => x.id === id);
  if (qq && qq.kind === 'goal' && !questStatus(qq).done) {
    return confirmDialog({ title: 'Цель достигнута?', text: `«${qq.title}» — отметить как выполненную? Это принесёт ${qq.xp} XP.`, ok: 'Да, выполнено' })
      .then(ok => { if (ok) { toggleQuest(id); justQuest = id; } });
  }
  toggleQuest(id);
  justQuest = id;
};

/* ---------- смена дня, напоминания ---------- */
function checkDay() {
  if (!document.hidden && route.name === 'friends' && !$('#modal')) refreshFriends();
  if (S.lastOpen !== today()) { rollover(); render(); flushFx(); }
  checkReminder();
}
document.addEventListener('visibilitychange', () => {
  if (!document.hidden) { checkDay(); showStartupQuote(); }
});
setInterval(checkDay, 60 * 1000);

function reminderText() {
  return 'Одно маленькое дело сегодня — и твой персонаж станет чуть сильнее.';
}
function checkReminder() {
  const r = S.settings.reminders;
  if (!r.enabled || !('Notification' in window) || Notification.permission !== 'granted') return;
  const now = new Date(), t = today();
  if (!r.days.includes(now.getDay())) return;
  if ((S.days[t] || {}).acts > 0) return;
  const hm = now.toTimeString().slice(0, 5);
  const sent = JSON.parse(localStorage.getItem('lifegame.sent') || '{}');
  for (const [slot, time] of [['a', r.time], ['b', r.second ? r.secondTime : null]]) {
    if (!time || hm < time || sent[t + slot]) continue;
    sent[t + slot] = 1;
    localStorage.setItem('lifegame.sent', JSON.stringify(sent));
    showNotification('Игра в жизнь', reminderText());
    break;
  }
}
function showNotification(title, body) {
  const opts = { body, icon: 'icons/icon-192.png', badge: 'icons/icon-192.png', tag: 'lifegame-reminder' };
  if (navigator.serviceWorker && navigator.serviceWorker.controller) navigator.serviceWorker.ready.then(reg => reg.showNotification(title, opts));
  else try { new Notification(title, opts); } catch (e) { }
}

/* ---------- первый запуск и возвращение ---------- */
// Англоязычные цитаты переведены для игры.
const STARTUP_QUOTES = [
  // James Clear, Atomic Habits, гл. 2.
  { text: 'Каждый твой поступок — голос за то, каким человеком ты хочешь стать.', author: 'Джеймс Клир', book: 'Атомные привычки' },
  // Речь Джона Голта, часть III, гл. 7.
  { text: 'Мир, о котором вы мечтали, можно обрести. Он существует. Он реален. Он возможен. Он ваш.', author: 'Айн Рэнд', book: 'Атлант расправил плечи' },
  // https://zelands.ru/prostranstvo-variantov-chitat-onlajn-besplatno/
  { text: 'Вам никто не запрещает выбрать себе судьбу по душе.', author: 'Вадим Зеланд', book: 'Трансерфинг реальности. Пространство вариантов' },
  // Rich Dad Poor Dad, урок 5, «The Rich Invent Money».
  { text: 'Самый мощный актив, которым обладает каждый из нас, — наш ум.', author: 'Роберт Кийосаки', book: 'Богатый папа, бедный папа' },
  // Think and Grow Rich, гл. «Persistence».
  { text: 'Любое достижение начинается с желания. Всегда помни об этом.', author: 'Наполеон Хилл', book: 'Думай и богатей' },
];
let startupReady = false;
let startupQuoteAccount = null;
const startupDialog = $('#startup-quote');
const startupLayer = $('#layer');
const startupLayerChanges = new MutationObserver(() => {
  if (startupLayer.childElementCount && startupDialog.open) startupDialog.close();
  else showStartupQuote();
});

function dismissStartupQuote(event) {
  event?.preventDefault();
  if (!startupDialog.open || startupDialog.classList.contains('closing')) return;
  startupDialog.classList.add('closing');
  const fade = startupDialog.getAnimations?.().find(a => a.animationName === 'fadeOut');
  const close = () => { if (startupDialog.open) startupDialog.close(); };
  if (fade) fade.finished.then(close, close);
  else close();
}
startupDialog?.addEventListener('submit', dismissStartupQuote);
startupDialog?.addEventListener('cancel', dismissStartupQuote);

function onStartupAccount(restoredId) {
  if (!startupDialog?.showModal) return;
  startupQuoteAccount = restoredId;
  if (restoredId) {
    startupLayerChanges.observe(startupLayer, { childList: true });
    showStartupQuote();
  } else {
    startupLayerChanges.disconnect();
    if (startupDialog.open) startupDialog.close();
  }
}

function showStartupQuote() {
  if (!startupReady || !startupQuoteAccount || document.hidden) return;
  // Сначала даём закончить выбор сохранения или другой стартовый диалог.
  if (Cloud.user?.id !== startupQuoteAccount || DEMO || startupLayer.childElementCount) return;
  startupQuoteAccount = null;

  const storageKey = 'lifegame.lastStartupQuote';
  let index = 0;
  try {
    const last = Number(localStorage.getItem(storageKey) ?? -1);
    if (Number.isInteger(last) && last >= 0 && last < STARTUP_QUOTES.length) index = (last + 1) % STARTUP_QUOTES.length;
    localStorage.setItem(storageKey, String(index));
  } catch (e) { }
  const quote = STARTUP_QUOTES[index];
  $('#quote-text').textContent = quote.text;
  $('#quote-credit strong').textContent = quote.author;
  $('#quote-credit cite').textContent = '«' + quote.book + '»';
  startupDialog.showModal();
  const timer = setTimeout(dismissStartupQuote, 12000);
  startupDialog.addEventListener('close', () => {
    clearTimeout(timer);
    startupDialog.classList.remove('closing');
    startupLayerChanges.disconnect();
  }, { once: true });
}

function showOnboarding() {
  openModal(`${modalHead('Добро пожаловать', 'Это твоя личная ролевая игра. Каждое полезное действие в реальной жизни даёт опыт.')}
    <form data-form="onboard" class="stack">
      <label class="field"><span>Как к тебе обращаться?</span><input class="input" name="name" placeholder="Имя" maxlength="24" autofocus required></label>
      <div class="callout acc">${icon('leaf', 18)}<div>Открой «Разделы» и оставь в плане только те задания, которые подходят тебе.</div></div>
      <div class="modal-f"><button class="btn primary block">Начать игру</button></div>
      <button type="button" class="btn ghost block" data-act="login">У меня уже есть аккаунт — войти</button>
    </form>`, { onClose: () => { } });
}
FORMS.onboard = d => {
  S.profile.name = (d.name || '').trim() || 'Герой';
  saveState();
  toast({ icon: 'sparkle', title: `Привет, ${S.profile.name}`, text: 'Отметь первое задание, чтобы получить опыт.' });
  // окно не закрываем, а плавно превращаем в предложение подписки
  if (BILLING.paywall && !Cloud.user && !S.offerSeen) showWelcomeOffer(); else closeModal(true);
  return false;
};
/* ---------- запуск ---------- */
window.addEventListener('hashchange', () => {
  if (route.name === 'friends') resetFriends();
  parseHash(); render(); flushFx();
});
parseHash();
rollover();
cloudInit(onStartupAccount);
render();
setTimeout(() => {
  flushFx();
  if (route.name !== 'friends' || !route.arg) {
    if (!S.profile.name) showWelcome();
  }
  startupReady = true;
  showStartupQuote();
}, 350);

if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
  navigator.serviceWorker.register('sw.js').then(async reg => {
    try {
      if ('periodicSync' in reg && S.settings.reminders.enabled) await reg.periodicSync.register('lifegame-reminder', { minInterval: 60 * 60 * 1000 });
    } catch (e) { }
  }).catch(() => { });
}
