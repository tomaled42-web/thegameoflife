/* Первое знакомство: приветствие, демо-режим с готовым прогрессом и обучение с подсветкой */
'use strict';

/* ---------- демо-режим: чужой «прокачанный» герой, свои данные не трогаются ---------- */
let DEMO = false;

function buildDemoState() {
  let seed = 7;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const pick = a => a[Math.floor(rnd() * a.length)];
  const s = defaultState(), t = today(), D = 62;
  s.profile.name = 'Алекс';
  s.createdAt = addDays(t, -D);
  const secStat = id => (s.sections.find(x => x.id === id) || {}).stat || null;
  const ev = (d, k, sec, xp, extra = {}) => {
    const e = { id: uid(), d, t: parseDay(d).getTime() + 9 * 36e5 + Math.floor(rnd() * 12 * 36e5), k, q: null, s: sec, xp, stat: sec ? secStat(sec) : null, note: '', ...extra };
    s.events.push(e); s.xp += xp; if (e.stat) s.statXp[e.stat] += xp;
    if (ACT_KINDS.includes(k)) { const r = s.days[d] || (s.days[d] = { acts: 0, login: true }); r.acts++; r.first = true; }
  };
  const daily = s.quests.filter(x => x.kind === 'daily');
  const weekly = s.quests.filter(x => x.kind === 'weekly');
  const skip = new Set([addDays(t, -40), addDays(t, -33), addDays(t, -29)]);   // пара пропусков давно — серия последних недель целая

  for (let i = D; i >= 0; i--) {
    const d = addDays(t, -i);
    s.days[d] = { acts: 0, login: true };
    ev(d, 'bonus', null, 10, { note: 'Бонус за вход' });
    if (skip.has(d)) continue;
    const n = i === 0 ? 3 : 3 + Math.floor(rnd() * 4);
    const done = daily.filter(q => i || q.auto !== 'reading').sort(() => rnd() - .5).slice(0, n);
    for (const q of done) ev(d, 'quest', q.sectionId, q.xp, { q: q.id, note: q.title });
    ev(d, 'bonus', null, 15, { note: 'Первое задание дня' });
    s.momentum.cover[d] = 'active';
    if (parseDay(d).getDay() === 0) for (const q of weekly.slice(0, 3)) ev(d, 'quest', q.sectionId, q.xp, { q: q.id, note: q.title });
  }
  s.momentum.best = 29; s.momentum.shields = 2; s.momentum.checked = addDays(t, -1);

  // вес: 92 → около 86, взвешивание раз в неделю
  Object.assign(s.weight, { start: 92, goal: 82, step: 5 });
  for (let i = D - D % 7; i >= 0; i -= 7) {
    const kg = 92 - (D - i) * 0.095 + (rnd() - .5) * 0.5;
    s.weight.entries.push({ d: addDays(t, -i), kg: Math.round(kg * 10) / 10 });
    ev(addDays(t, -i), 'tracker', 'weight', 15, { note: 'Взвешивание' });
  }
  s.weight.milestones = [{ n: 1, d: addDays(t, -9) }];
  s.weight.measures = [{ d: addDays(t, -56), waist: 98, chest: 104, hips: 106 }, { d: addDays(t, -28), waist: 95, chest: 103, hips: 104 }, { d: addDays(t, -2), waist: 92.5, chest: 102, hips: 102.5 }];

  // тренировки 3–4 раза в неделю
  for (let i = D; i >= 0; i--) {
    const wd = parseDay(addDays(t, -i)).getDay();
    if (![1, 3, 5, 6].includes(wd) || (wd === 6 && rnd() < .5)) continue;
    const type = pick(['strength', 'strength', 'cardio', 'hiit', 'stretch']), min = pick([30, 45, 45, 60]), effort = 1 + Math.floor(rnd() * 3);
    s.workouts.list.push({ id: uid(), d: addDays(t, -i), t: Date.now(), type, min, effort });
    ev(addDays(t, -i), 'tracker', 'workout', woXp(min, effort), { note: 'Тренировка' });
  }

  // чтение
  s.reading.books = [
    { id: uid(), added: addDays(t, -60), title: 'Атомные привычки', author: 'Джеймс Клир', pages: 304, read: 304, status: 'done', finished: addDays(t, -31) },
    { id: uid(), added: addDays(t, -30), title: 'Сила воли', author: 'Келли Макгонигал', pages: 320, read: 188, status: 'now' },
    { id: uid(), added: addDays(t, -10), title: 'Поток', author: 'Михай Чиксентмихайи', pages: 464, read: 0, status: 'want' },
  ];
  for (let i = D; i >= 0; i--) if (rnd() < .8) s.reading.log.push({ d: addDays(t, -i), pages: 12 + Math.floor(rnd() * 20), min: 20, book: null });

  for (let i = 40; i >= 0; i--) if (rnd() < .75) s.meditation.sessions.push({ d: addDays(t, -i), min: pick([10, 10, 15]), t: Date.now() });
  s.abstinence.counters = [{ id: uid(), name: 'Без сахара', start: addDays(t, -29), best: 29, resets: [], awarded: [1, 3, 7, 14] }];

  const notes = ['Хороший день, сделал всё по плану', 'Устал, но тренировку не пропустил', 'Заметил, что стало легче вставать', 'Читал перед сном вместо телефона', 'Спокойный день'];
  for (let i = 20; i >= 0; i--) if (rnd() < .8) s.journal[addDays(t, -i)] = { text: pick(notes), mood: 3 + Math.floor(rnd() * 3), energy: 3 + Math.floor(rnd() * 3) };
  const thanks = ['Семья рядом', 'Солнечное утро', 'Вкусный завтрак', 'Тренировка удалась', 'Разговор с другом', 'Тёплый дом'];
  for (let i = 14; i >= 0; i--) if (rnd() < .8) s.gratitude[addDays(t, -i)] = [...thanks].sort(() => rnd() - .5).slice(0, 3);

  for (let i = 20; i >= 0; i--) for (const acc of s.content.accounts) if (rnd() < .8) s.content.posts.push({ d: addDays(t, -i), t: Date.now(), acc, fromStock: false, ev: null });
  s.content.stock = 3;
  s.content.followers = [{ d: addDays(t, -28), p: { TikTok: 820, Instagram: 410 } }, { d: addDays(t, -14), p: { TikTok: 1240, Instagram: 530 } }, { d: addDays(t, -1), p: { TikTok: 1910, Instagram: 690 } }];

  s.events.sort((a, b) => a.t - b.t);
  s.lastOpen = t;
  return s;
}

function demoBoss() {
  const d = { ...newDraft(), sectionId: 'weight', name: 'Гора: минус 10 кг', icon: 'mountain', type: 'reach', metric: 'weight', start: 92, target: 82, deadline: addDays(today(), 55) };
  const a = assessBoss(d);
  return {
    id: uid(), name: d.name, icon: d.icon, color: d.color, sectionId: d.sectionId, type: d.type, metric: d.metric, arg: '', start: d.start, target: d.target,
    startDate: addDays(today(), -45), deadline: d.deadline, rules: { ...d.rules }, streakBonus: true, stats: [...d.stats], tier: a.tier || 2, maxHp: a.hp || 1800,
    phases: a.phases || [], reward: { xp: a.xp || 700, title: 'Покоритель вершин' }, act: Math.round((a.hp || 1800) * 0.16), regen: 0, hits: 64, phasesHit: [], status: 'active', lastHit: today(),
  };
}

/* ---------- приветствие ---------- */
function showWelcome() {
  openModal(`<div class="welcome">
      <div class="welcome-art"><div class="orb-demo">${icon('flame', 34)}</div></div>
      <div class="eyebrow">Добро пожаловать</div>
      <h2>Твой первый квест</h2>
      <p class="muted">Читай, тренируйся и развивай персонажа. Попробуй отметить первое дело на примере Алекса. Это демо, твои данные не изменятся.</p>
      ${themePicker('welcome')}
      <button class="btn primary block" data-act="welcomeDemo">${icon('play', 16)} Пройти обучение</button>
      <button class="btn ghost block" style="margin-top:8px" data-act="welcomeSkip">Начать без обучения</button>
      <button type="button" class="btn ghost sm" style="margin-top:4px" data-act="login">У меня уже есть аккаунт</button>
    </div>`, { onClose: () => { } });
}
ACTIONS.welcomeDemo = () => { closeModal(true); startTour(); return false; };
ACTIONS.welcomeSkip = () => { closeModal(true); showOnboarding(); return false; };
ACTIONS.tourReplay = () => { startTour(true); return false; };


/* В туре используются те же экраны и квесты, что и в игре. Подменяем
   профиль только на время синхронного рендера или пробной отметки.
   Между шагами синхронизация, таймеры и навигация работают с настоящим S. */
function inTour(tour, action) {
  const player = S, demo = DEMO, fx = FX.length;
  const bars = { ...ANIM };
  try {
    S = tour.hero;
    DEMO = true;
    for (const key of Object.keys(ANIM)) delete ANIM[key];
    Object.assign(ANIM, tour.bars);
    return action();
  } finally {
    S = player;
    DEMO = demo;
    FX.length = fx;
    tour.bars = { ...ANIM };
    for (const key of Object.keys(ANIM)) delete ANIM[key];
    Object.assign(ANIM, bars);
  }
}

const TOUR = [
  { screen: renderHome, focus: t => `[data-act="quest"][data-id="${t.quest.id}"]`, icon: 'book', place: 'Главная · Задания',
    title: 'Отметь первый квест',
    text: 'Алекс читал 20 минут. Нажми на выделенное задание, чтобы засчитать чтение и получить опыт.', action: 'Отметить чтение' },
  { screen: renderHome, focus: '.hero-xp', card: true, icon: 'zap', place: 'Главная · Персонаж',
    title: t => `+${t.reward} XP за чтение`,
    text: t => t.quest.xp + ' XP за квест и ещё ' + (t.reward - t.quest.xp) + ' за серию. Чтение развивает интеллект. Заполни шкалу опыта, чтобы перейти на следующий уровень.' },
  { screen: renderHome, focus: '.momentum', card: true, icon: 'flame', place: 'Главная · Импульс',
    title: 'Сохраняй серию',
    text: 'Выполняй хотя бы один квест в день. За серию от 7 дней получаешь на 20% больше опыта. Если пропустишь день, поможет щит.' },
  { screen: renderHome, focus: '.will-card', icon: 'shield', place: 'Главная · Воля',
    title: 'Заметь маленькую победу',
    text: 'Хотел открыть ленту, но вернулся к книге? Нажми «Победил импульс». Так можно заработать до 100 XP за день.' },
  { screen: renderHome, focus: '[data-act="lightMode"]', icon: 'moon', place: 'Главная · Сложный день',
    title: 'Можно взять паузу',
    text: 'Если сил мало, включи «Сложный день». Лёгкие шаги не дают XP. Отдых сохранит серию без расхода щита. Завтра вернётся обычный план.' },
  { screen: renderSections, focus: '.sec-tile[data-to="s/reading"]', icon: 'leaf', place: 'Разделы · Чтение',
    title: 'Собери свой план',
    text: 'Открой «Чтение», чтобы добавить книгу и настроить задания. Для своего увлечения создай новый раздел.' },
  { screen: renderCampaigns, focus: '.j-route', icon: 'flag', place: 'Разделы · Кампании',
    title: 'Пройди 30 дней',
    text: 'В кампании два квеста в день. Чтение Алекса уже засчитано и в плане, и в кампании. За каждые 10 дней открывается достижение.' },
  { screen: renderArena, focus: '.boss-card', icon: 'swords', place: 'Арена · Игра в жизнь+',
    title: 'Преврати цель в босса',
    text: 'Задай цель и срок. Каждый шаг к цели отнимает у босса здоровье. За победу получишь опыт и награду.' },
  { screen: () => renderJourneyWeek(journeyWeek(), today()), focus: '.j-week', icon: 'chart', place: 'Статистика · Твоя неделя',
    title: 'Посмотри, как ты вырос',
    text: 'В «Статистике» открой «Твою неделю». Выбери день на графике или сохрани итоги в Stories. Ты сам решаешь, какие цифры показать.' },
];
let currentTour = null;
const tourReduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

function tourLayer() {
  const ov = document.createElement('dialog');
  ov.id = 'tour';
  ov.setAttribute('aria-label', 'Обучение на примере Алекса');
  ov.innerHTML = `<div class="tour-stage" inert><div class="tour-scene"></div></div>
    <div class="tour-veil"></div>
    <header class="tour-head">
      <span>${icon('sparkle',16)} Демо · Алекс</span>
      <button data-act="tourSkip">Пропустить ${icon('x',15)}</button>
    </header>
    <div class="tour-frame">
      <button class="tour-ring" data-act="tourNext" aria-label="Отметить чтение">
        <span class="tour-reward"></span>
      </button>
    </div>
    <section class="tour-tip">
      <div class="tour-meta">
        <span class="tour-count"></span><div class="tour-dots">${TOUR.map(() => '<i></i>').join('')}</div>
        <button data-act="tourAuto" aria-pressed="false" aria-label="Автопоказ">${icon('play',14)} Авто</button>
      </div>
      <div class="tour-body" aria-live="polite" aria-atomic="true"></div>
      <div class="row"><button class="btn tour-back" data-act="tourBack" aria-label="Назад">${icon('chevL',18)}</button>
        <button class="btn primary grow" data-act="tourNext" autofocus><span class="tour-next"></span>${icon('chevR',16)}</button></div>
    </section>`;
  $('#layer').appendChild(ov);
  return ov;
}

function startTour(replay = false) {
  if (currentTour) return;
  const hero = buildDemoState();
  const quest = hero.quests.find(q => q.auto === 'reading');
  hero.journey = { active: 'intellect', runs: { intellect: {
    pace: 5, links: [quest.id, ''], dates: daysRange(addDays(today(), -14), addDays(today(), -1)),
  } } };
  const t = { hero, quest, replay, bars: {}, index: -1, auto: false, reward: 0 };
  inTour(t, () => {
    hero.bosses.push(demoBoss());
    checkBosses();
    checkAchievements(true);
  });
  t.ov = tourLayer();
  currentTour = t;
  const { ov } = t;
  t.scene = $('.tour-scene', ov);
  t.frame = $('.tour-frame', ov);
  t.ring = $('.tour-ring', ov);
  ov.addEventListener('cancel', e => { e.preventDefault(); finishTour(); });
  ov.addEventListener('keydown', e => {
    if (!['ArrowLeft','ArrowRight'].includes(e.key)) return;
    e.preventDefault();
    if (!e.repeat) nextTourStep(e.key === 'ArrowLeft' ? -1 : 1);
  });
  document.documentElement.classList.add('in-tour');
  ov.showModal();
  t.observer = new ResizeObserver(() => positionTour(t));
  showTourStep(t, 0);
  if (currentTour !== t) return;
  t.observer.observe(t.frame);
  t.observer.observe(t.scene);
}

// Перемещаем сам экран игры. Границы фокуса и доступное место измеряем
// без трансформации, после раскладки текста и с учётом безопасных зон.
function positionTour(t, motion = '') {
  if (currentTour !== t) return;
  const { scene, frame, ring } = t;
  const st = TOUR[t.index];
  // При смене ориентации мобильный и десктопный списки меняются местами.
  const selector = typeof st.focus === 'function' ? st.focus(t) : st.focus;
  const el = $$(selector,scene).find(x => x.offsetWidth);
  const target = st.card ? el?.closest('.card') : el;
  if (!target) { finishTour(); return; }
  t.target = target;
  const space = frame.getBoundingClientRect();
  const bounds = [space.left,space.top,space.width,space.height,scene.offsetWidth,scene.offsetHeight].join('/');
  if (!motion && t.bounds === bounds) return;
  t.bounds = bounds;
  const previous = getComputedStyle(scene).transform;
  t.camera?.cancel();
  scene.style.transform = 'none';
  const r = target.getBoundingClientRect(), origin = scene.getBoundingClientRect();
  const scale = Math.min(1.34, Math.max(1,space.width-12)/r.width, Math.max(1,space.height-12)/r.height);
  const cx = space.left + space.width/2 - origin.left, cy = space.top + space.height/2 - origin.top;
  const tx = r.left - origin.left + r.width/2, ty = r.top - origin.top + r.height/2;
  const pose = (s, x = tx, y = ty) => `translate3d(${cx - x*s}px, ${cy - y*s}px, 0) scale(${s})`;
  const transform = pose(scale);
  scene.style.transform = transform;
  ring.style.setProperty('--tour-scale',scale);
  ring.style.width = r.width*scale+10+'px';
  ring.style.height = r.height*scale+10+'px';
  ring.style.borderRadius = (parseFloat(getComputedStyle(target).borderRadius) || 16)*scale+5+'px';
  if (!motion || tourReduced()) return;

  // На длинном пути немного отдаляемся, сохраняя центр траектории.
  const pan = motion === 'pan' && previous !== 'none';
  const frames = [];
  if (pan) {
    const m = new DOMMatrix(previous);
    const x = (cx-m.e)/m.a, y = (cy-m.f)/m.d;
    frames.push({transform:previous});
    if (Math.hypot(tx-x,ty-y) > space.height*.6) {
      frames.push({transform:pose(Math.min(m.a,scale)*.83, (x+tx)/2, (y+ty)/2), offset:.5});
    }
  } else {
    frames.push({transform:pose(scale*.82,tx+24,ty-12),opacity:0});
  }
  frames.push({transform,opacity:1});
  t.camera = scene.animate(frames, {duration:pan ? 720 : 540,easing:'cubic-bezier(.36,0,.19,1)'});
}

function showTourStep(t, index) {
  const st = TOUR[index], prev = TOUR[t.index];
  const changed = !prev || prev.screen !== st.screen;
  const { ov, scene, ring } = t;
  t.index = index;
  t.lastStep = performance.now();
  const label = typeof st.title === 'function' ? st.title(t) : st.title;
  const text = typeof st.text === 'function' ? st.text(t) : st.text;
  const body = $('.tour-body', ov);
  const firstQuest = !index && !t.reward;
  body.innerHTML = `<div class="tour-place">${icon(st.icon,16)} ${st.place}</div>
    <h3>${label}</h3><p>${!index && t.reward ? 'Чтение уже отмечено. За один и тот же квест опыт начисляется один раз.' : text}</p>`;
  $('.tour-count',ov).textContent = `${index+1} / ${TOUR.length}`;
  $$('.tour-dots i',ov).forEach((el,i) => el.className = i === index ? 'on' : i < index ? 'done' : '');
  $('.tour-next',ov).textContent = firstQuest ? st.action : index === TOUR.length-1 ? (t.replay ? 'Готово' : 'Начать свою игру') : 'Дальше';
  $('.tour-back',ov).disabled = index === 0;
  if (document.activeElement === ring && !firstQuest) $('.tour-tip [data-act=tourNext]',ov).focus({preventScroll:true});
  ring.disabled = !firstQuest;
  ring.classList.toggle('tap',firstQuest);
  ring.setAttribute('aria-hidden',String(!firstQuest));
  $('.tour-reward',ov).textContent = '';
  if (changed) {
    scene.innerHTML = inTour(t, st.screen);
    animateAfterRender(scene);
  }
  positionTour(t, changed ? 'zoom' : 'pan');
  if (!tourReduced()) body.animate([{opacity:0,transform:'translateY(8px)'},{opacity:1,transform:'none'}],
    {duration:320,easing:'ease-out'});
  t.busy = false;
  scheduleTour(t);
}

function scheduleTour(t) {
  clearTimeout(t.timer);
  if (!t.auto || document.hidden || t.busy) return;
  t.timer = setTimeout(() => {
    if (t === currentTour && t.auto) nextTourStep(1);
  }, 6500);
}

async function nextTourStep(dir) {
  const t = currentTour;
  if (!t || t.busy || t.index+dir < 0) return;
  if (t.index > 0 && !tourReduced() && performance.now()-t.lastStep < 260) return;
  const index = t.index + dir;
  if (index >= TOUR.length) { finishTour(); return; }
  t.busy = true;
  clearTimeout(t.timer);
  if (!t.index && !t.reward) {
    const ev = inTour(t, () => completeQuest(t.quest, {auto:true}));
    if (!ev) { finishTour(); return; }
    t.reward = ev.xp;
    t.target.classList.add('done','just');
    const reward = $('.tour-reward', t.ov);
    reward.textContent = '+' + t.reward + ' XP';
    if (!tourReduced()) {
      await reward.animate([{opacity:0,transform:'translateY(10px)'},{opacity:1,transform:'none',offset:.35},{opacity:1}],
        {duration:760,easing:'ease-out'}).finished.catch(() => {});
    }
    if (currentTour !== t) return;
    t.scene.innerHTML = inTour(t,renderHome);
    animateAfterRender(t.scene);
  } else if (TOUR[t.index].screen !== TOUR[index].screen && !tourReduced()) {
    await t.scene.animate([{opacity:1},{opacity:0}],{duration:145}).finished.catch(() => {});
    if (currentTour !== t) return;
  }
  showTourStep(t,index);
}

ACTIONS.tourAuto = el => {
  const t = currentTour;
  if (!t) return false;
  t.auto = !t.auto;
  el.setAttribute('aria-pressed',String(t.auto));
  el.innerHTML = t.auto ? icon('pause',14) + ' Пауза' : icon('play',14) + ' Авто';
  scheduleTour(t);
  return false;
};
ACTIONS.tourNext = () => { nextTourStep(1); return false; };
ACTIONS.tourBack = () => { nextTourStep(-1); return false; };
ACTIONS.tourSkip = () => { finishTour(); return false; };
document.addEventListener('visibilitychange', () => { if (currentTour) scheduleTour(currentTour); });

function finishTour() {
  const t = currentTour;
  if (!t) return;
  currentTour = null;
  clearTimeout(t.timer);
  t.observer.disconnect();
  t.camera?.cancel();
  t.ov.close();
  t.ov.remove();
  document.documentElement.classList.remove('in-tour');
  if (!t.replay && !S.profile.name && !$('#modal')) showOnboarding();
}
