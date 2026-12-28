/* Главный экран */
'use strict';

function greetingWord() {
  const h = new Date().getHours();
  return h < 5 ? 'Доброй ночи' : h < 12 ? 'Доброе утро' : h < 18 ? 'Добрый день' : 'Добрый вечер';
}

function renderHome() {
  const t = today(), nm = S.profile.name || 'Герой';
  const last = lastActiveDay(t);
  const d = new Date();
  return `
  <div class="page-h">
    <div>
      <div class="eyebrow"><span class="live"></span>Последняя активность: ${(S.days[t] || {}).acts ? 'сегодня' : last ? relDay(last) : 'ещё впереди'}</div>
      <h1>С возвращением,<br><em>${esc(nm)}</em></h1>
      <p>${greetingWord()} · ${WD_LONG[d.getDay()]}, ${fmtDay(t)}</p>
    </div>
  </div>
  <div class="grid g-main home-plan">
    <div class="stack">
      ${todayCard()}
      ${weeklyQuestsCard()}
    </div>
    <div class="stack">
      ${levelCard()}
      ${weekCard()}
    </div>
  </div>`;
}

function levelCard() {
  const li = levelInfo(), t = today();
  const todayXp = xpOn(t), yXp = xpOn(addDays(t, -1));
  const nt = nextTitle(li.level);
  const top = STATS.map(s => ({ ...s, xp: S.statXp[s.id] || 0 })).sort((a, b) => b.xp - a.xp).slice(0, 3);
  return `<div class="card">
    <div class="card-h"><h3>${icon('user', 18)} Персонаж</h3><span class="lvl-badge"><i>${li.level}</i>${esc(currentTitle())}</span></div>
    <div class="hero-xp">
      <div><div class="label">Всего опыта</div><div class="num num-l" style="margin-top:8px">${fmtNum(S.xp)}<span class="u">XP</span></div></div>
      <div style="text-align:right"><div class="label">Сегодня</div><div class="row" style="justify-content:flex-end;margin-top:8px"><span class="num num-s">+${fmtNum(todayXp)}</span>${yXp ? deltaBadge((todayXp - yXp) / yXp * 100) : ''}</div></div>
    </div>
    <div class="mt2">${bar(li.pct, 'level-xp', { cls: 'thick acc' })}</div>
    <div class="row between" style="margin-top:10px"><span class="sub">Уровень ${li.level} → ${li.level + 1}</span><span class="sub">${fmtNum(li.into)} / ${fmtNum(li.need)} XP</span></div>
    ${nt ? `<div class="sub" style="margin-top:4px">Следующий титул «${nt.name}» — на ${nt.level} уровне</div>` : ''}
    <div class="hr"></div>
    ${top.map(s => `<div class="stat-row"><span class="dim">${icon(s.icon, 18)}</span><b>${s.name}</b><span class="sub">ур. ${statLevel(s.xp)}</span>${bar(statProgress(s.xp), 'stat-' + s.id, { cls: 'thin' })}</div>`).join('')}
  </div>`;
}

// Это быстрый вход в журнал, а не ещё один обязательный квест «Идеального дня».
function todayWorkout() {
  const sec = visibleSections().find(s => s.id === 'workout');
  if (!sec || !sectionUnlocked(sec.id)) return '';
  const count = woWeekCount(weekStart()), goal = S.workouts.weeklyGoal;
  const done = count >= goal;
  return `<button type="button" class="quest${done ? ' done' : ''}" data-act="newWorkout">
    <span class="ico-box sm">${icon(done ? 'check' : 'dumbbell', 18)}</span>
    <span class="qt"><b>Тренировки</b>
      <small>${done ? 'Цель взята' : 'За неделю'} · ${count} из ${goal}</small>
      <span class="qprog">${Array.from({ length: goal }, (_, i) => `<i class="${i < count ? 'on' : ''}"></i>`).join('')}</span>
    </span>
    <span class="qx">Записать</span>
  </button>`;
}

function todayCard() {
  const workout = todayWorkout();
  const dq = dailyQuests(), done = dq.filter(x => questStatus(x).done).length;
  const perfect = (S.days[today()] || {}).perfect;
  const secs = visibleSections();
  const groups = secs.map(s => ({ s, qs: dq.filter(x => x.sectionId === s.id) })).filter(g => g.qs.length);
  return `<div class="card">
    <div class="card-h">
      <h3>${icon('check', 18)} Задания на сегодня</h3>
      <div class="row">${perfect ? '<span class="delta acc">Идеальный день</span>' : `<span class="sub">${!dq.length ? '' : dq.length - done ? `осталось ${dq.length - done}` : ''}</span>`}
        ${ring(dq.length ? done / dq.length : 0, { size: 40, stroke: 3.5, key: 'today-ring', center: `<span style="font-size:11px;font-weight:500">${done}/${dq.length}</span>` })}</div>
    </div>
    ${dq.length || workout ? `<div class="quests">${workout}${groups.map(g => g.qs.map(qq => questRow(qq, { showSection: true, just: justQuest })).join('')).join('')}</div>`
      : emptyState('check', 'Ежедневных заданий пока нет', '<button class="btn sm" data-act="nav" data-to="sections">Открыть разделы</button>')}
    ${!perfect && dq.length && done ? `<div class="sub mt">${done === dq.length - 1 ? 'Последнее задание — и день станет идеальным (+50 XP)' : 'Выполни все задания, чтобы день стал идеальным: +50 XP и отметка в календаре'}</div>` : ''}
  </div>`;
}

function weeklyQuestsCard() {
  const vis = new Set(visibleSections().filter(s => sectionUnlocked(s.id)).map(s => s.id));
  const wq = S.quests.filter(x => !x.archived && vis.has(x.sectionId) &&
    x.kind === 'weekly' && !(x.auto === 'workout' && x.sectionId === 'workout'));
  if (!wq.length) return '';
  return `<div class="card">
    <div class="card-h"><h3>${icon('calendar', 18)} Задания на неделю</h3><span class="sub">до ${fmtShort(addDays(weekStart(), 6))}</span></div>
    <div class="quests">${wq.map(qq => questRow(qq, { showSection: true, just: justQuest })).join('')}</div>
  </div>`;
}

function weekCard() {
  const w = weekSummary(), ws = weekStart();
  const days = Array.from({ length: 7 }, (_, i) => {
    const d = addDays(ws, i);
    return { v: xpOn(d), label: WD[i], cur: d === today(), title: fmtDay(d) };
  });
  const rankTxt = w.total < 2 ? 'Твоя первая неделя в игре' : w.rank === 1 ? 'Это твоя лучшая неделя' : `Это твоя ${w.rank}-я лучшая неделя из ${w.total}`;
  return `<div class="card">
    <div class="card-h"><h3>${icon('chart', 18)} Эта неделя</h3>${w.delta != null ? deltaBadge(w.delta) : ''}</div>
    <div class="row between" style="align-items:flex-end">
      <div><div class="num num-m">${fmtNum(w.cur)}<span class="u">XP</span></div><div class="sub" style="margin-top:6px">прошлая: ${fmtNum(w.prev)} XP</div></div>
      <span class="chip">${icon('trophy', 13)} ${w.rank ? '#' + w.rank : '—'}</span>
    </div>
    <div class="mt2">${bars(days, { h: 76 })}</div>
    <div class="hr"></div>
    <div class="kv"><div><small>Активных дней</small><b>${w.daysActive}<span class="dim" style="font-size:14px"> / 7</span></b></div><div><small>Заданий</small><b>${w.tasks}</b> ${w.prevTasks ? deltaBadge(w.tasks - w.prevTasks, { suffix: '' }) : ''}</div></div>
    <div class="sub mt">${rankTxt}</div>
    ${weekLink()}
  </div>`;
}
