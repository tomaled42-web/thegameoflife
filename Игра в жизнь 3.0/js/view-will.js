/* Воля — быстрые победы и история характеристики */
'use strict';

const WILL_PHRASES = [
  'Ты управляешь своими желаниями',
  'Ещё одна победа над собой',
  'Твоя воля становится сильнее',
  'Ты сделал осознанный выбор',
  'Характер формируется в такие моменты',
];

function willCard() {
  const { count, xp } = willToday();
  return `<section class="card tight glow will-card mb" aria-label="Воля">
    <button class="will-summary" data-act="nav" data-to="stats/will" aria-label="Статистика воли">
      <span class="ico-box tint" style="--ic:var(--accent)">${icon('shield', 23)}</span>
      <span class="will-caption"><b>Воля ${icon('chevR', 14)}</b><span>Сегодня · ${willCount(count)}</span></span>
      <span class="will-progress"><b>${xp} <span>/ ${WILL_LIMIT} XP</span></b>
        ${bar(xp / WILL_LIMIT, 'will-today', { cls: 'thin', color: 'var(--accent)' })}</span>
    </button>
    <div class="row will-actions">
      <button class="btn accent" data-act="willOpen">${icon('plus', 17)} Победил импульс</button>
      ${count ? `<button class="icon-btn" data-act="willUndo" title="Отменить последнюю победу" aria-label="Отменить последнюю победу">${icon('undo', 17)}</button>` : ''}
    </div>
  </section>`;
}

function willOption(group, id, label, content) {
  return `<label class="will-choice">
    <input type="radio" name="${group}" value="${id}" aria-label="${label}" required>
    <span>${content}</span>
  </label>`;
}
ACTIONS.willOpen = () => {
  if ($('#modal')) return false;
  const left = Math.max(0, WILL_LIMIT - willToday().xp);
  const hint = left ? `Сегодня можно получить ещё ${left} XP` : 'Лимит XP на сегодня достигнут. Победы продолжают учитываться.';
  const categories = Object.entries(WILL_CATEGORIES).map(([id, [name, ic]]) =>
    willOption('category', id, name, icon(ic, 17) + name));
  const levels = Object.entries(WILL_DIFFICULTIES).map(([id, level]) =>
    willOption('difficulty', id, level.name + ' · ' + level.xp + ' XP',
      `<i style="--dot:${level.color}"></i>${level.name}<small>${level.xp} XP</small>`));
  const modal = openModal(`${modalHead('Воля', hint)}
    <form class="stack will-form" data-form="willWin">
      <fieldset><legend>Категория</legend><div class="will-options">${categories.join('')}</div></fieldset>
      <fieldset><legend>Насколько сложно было устоять?</legend>
        <div class="will-options will-levels">${levels.join('')}</div></fieldset>
      <label class="field"><span>Какой импульс ты победил?</span>
        <input class="input" type="text" name="comment" placeholder="Необязательно" maxlength="500" autocomplete="off"></label>
      <button class="btn primary block" type="submit" disabled>${icon('shield', 17)} Зафиксировать победу</button>
    </form>`);
  const form = modal.querySelector('.will-form');
  form.addEventListener('change', () => {
    form.querySelector('[type=submit]').disabled = !form.matches(':valid');
  });
  return false;
};

FORMS.willWin = (data, form) => {
  if (!form.closest('#modal') || form.dataset.submitted || !form.reportValidity()) return false;
  form.dataset.submitted = '1';
  const win = recordWillWin(data.category, data.difficulty, data.comment);
  if (!win) { delete form.dataset.submitted; return false; }
  closeModal(true);
  UI.willShown = 20;
  const title = WILL_PHRASES[Math.floor(Math.random() * WILL_PHRASES.length)];
  pushFx({ type: 'toast', icon: 'shield', title,
    text: win.xp ? `Воля · +${win.xp} XP` : 'Победа записана. Лимит XP на сегодня достигнут.' });
};

ACTIONS.willUndo = async () => {
  const last = willWins().at(-1);
  if (!last || $('#modal')) return false;
  const text = esc(`${WILL_CATEGORIES[last.category][0]} · ${fmtDay(last.d)}, ${last.time}. ${last.xp ? 'Будет снято ' + last.xp + ' XP.' : 'Опыт сохранится.'}`);
  if (!await confirmDialog({ title: 'Отменить последнюю победу?', text, ok: 'Отменить победу' })) return false;
  if (undoWillWin(last.id)) toast({ icon: 'undo', title: 'Победа отменена' });
  else toast({ icon: 'refresh', title: 'История изменилась', text: 'Проверь последнюю победу.' });
};

UI.willShown = 20;
ACTIONS.willMore = () => { UI.willShown += 20; };

function willHistory(wins) {
  if (!wins.length) return emptyState('shield', 'Здесь появятся твои победы над импульсами');
  const rows = wins.slice(-UI.willShown).reverse().map(e => {
    const [category, ic] = WILL_CATEGORIES[e.category];
    const level = WILL_DIFFICULTIES[e.difficulty];
    return `<div class="li will-entry">
      <div class="ico-box sm">${icon(ic, 17)}</div>
      <div class="grow">
        <div class="row between"><b>${category}</b><span class="will-xp">+${fmtNum(e.xp)} XP</span></div>
        <small>${fmtDay(e.d, true)}, ${esc(e.time)} · <span style="color:${level.color}">${level.name}</span></small>
        ${e.comment ? `<p>${esc(e.comment)}</p>` : ''}
      </div>
    </div>`;
  });
  return rows.join('') + (wins.length > UI.willShown
    ? '<button class="btn block mt" data-act="willMore">Показать ещё</button>' : '');
}

function renderWillStats() {
  const wins = willWins(), day = today(), monday = weekStart(day);
  const daily = {}, categories = {};
  let week = 0, month = 0;
  for (const win of wins) {
    daily[win.d] = (daily[win.d] || 0) + 1;
    categories[win.category] = (categories[win.category] || 0) + 1;
    if (win.d >= monday && win.d <= day) week++;
    if (win.d.startsWith(day.slice(0, 7)) && win.d <= day) month++;
  }
  const start = addDays(day, -29);
  const pts = daysRange(start, day).map(d => ({ x: dayIdx(d), d, y: daily[d] || 0 }));
  const counts = [['Сегодня', daily[day] || 0], ['За неделю', week], ['За месяц', month], ['За всё время', wins.length]];
  const distribution = Object.entries(categories).sort((a, b) => b[1] - a[1]).map(([id, n]) => {
    const [name, ic] = WILL_CATEGORIES[id];
    return `<div class="stat-row"><span class="muted">${icon(ic, 18)}</span><b>${name}</b>
      <span>${fmtNum(n)}</span>${bar(n / wins.length, 'will-cat-' + id, { cls: 'thin', color: 'var(--accent)' })}</div>`;
  });
  return `<div class="page-h">
    <div><button class="eyebrow" data-act="nav" data-to="stats">${icon('chevL', 14)} Статистика</button>
      <h1>Воля</h1><p>За все победы · ${fmtNum(sum(wins, e => e.xp))} XP</p></div>
    <button class="btn accent" data-act="willOpen">${icon('plus', 17)} Победил импульс</button>
  </div>
  <div class="grid g4 keep">${counts.map(([label, count]) => `<div class="card tight">
    <div class="label">${label}</div><div class="num num-m mt">${fmtNum(count)}</div></div>`).join('')}</div>
  <div class="grid g-main mt">
    <div class="card"><div class="card-h"><h3>${icon('chart', 18)} Победы по дням</h3><span class="label">30 дней</span></div>
      ${lineChart({ id: 'will', h: 184, zeroBase: true, series: [{ pts, color: 'var(--accent)', fill: true, width: 2 }],
        yFmt: v => Number.isInteger(v) ? fmtNum(v) : '',
        xLabels: monthTicks(start, day, 4), tipFmt: p => `${fmtDay(p.d)}<b>${willCount(p.y)}</b>` })}</div>
    <div class="card"><div class="card-h"><h3>${icon('grid', 18)} По категориям</h3><span class="label">Всё время</span></div>
      ${distribution.join('') || emptyState('grid', 'Пока нет побед')}</div>
  </div>
  <div class="card mt"><div class="card-h row wrap">
    <h3>${icon('clock', 18)} История побед</h3>
    ${wins.length ? `<button class="btn sm" data-act="willUndo">${icon('undo', 15)} Отменить последнюю победу</button>` : ''}
  </div>${willHistory(wins)}</div>
  <div class="section-title"><h2>Достижения воли</h2></div>
  ${achievementGrid(WILL_BADGES)}`;
}
