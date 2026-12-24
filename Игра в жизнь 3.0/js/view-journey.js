/* Маршруты, восстановление и недельный отчёт */
'use strict';

function journeyShortcuts() {
  const c = activeCampaign();
  return `<div class="j-shortcuts mb">
    <button class="btn" data-act="nav" data-to="campaigns">${icon('flag',16)} Кампании ${c ? campaignDates(c).length + '/30' : ''}</button>
    <button class="btn" data-act="lightMode" data-date="${today()}">${icon('moon',16)} ${isLightDay() ? 'Обычный день' : 'Сложный день'}</button>
  </div>`;
}
const weekLink = () => `<button class="btn block mt" data-act="nav" data-to="week">${icon('sparkle',16)} Твоя неделя ${icon('chevR',14)}</button>`;

ACTIONS.lightMode = async el => {
  const date = el.dataset.date;
  if (isLightDay() || await confirmDialog({ title: 'Сложный день', ok: 'Облегчить план',
    text: 'Можно просто отдохнуть. Импульс сохранится без роста и расхода щита. Маленькие шаги не дают XP и не закрывают полные квесты. Завтра вернётся обычный план.' })) {
    toggleLightDay(date);
    window.scrollTo(0,0);
  }
};
ACTIONS.smallStep = el => toggleLightStep(el.dataset.id, el.dataset.date);

function journeyRow(q, small = false) {
  const st = small ? null : campaignStatus(q);
  const done = small ? !!dayRec().smallSteps?.includes(q.id) : st.done;
  const xp = small || q.workout ? 0 : Math.round(q.xp / st.target);
  const sub = small ? q.title : q.workout ? 'Из журнала тренировок' : q.campaign ? 'Квест кампании' :
    'Из твоего плана' + (st.target > 1 ? ' · ' + st.count + '/' + st.target : '');
  return `<button class="quest j-task ${done ? 'done' : ''} ${justQuest === q.id ? 'just' : ''}" aria-pressed="${done}"
    data-act="${small ? 'smallStep' : 'journeyQuest'}" data-id="${esc(q.id)}" data-date="${today()}">
    <span class="chk">${icon('check',16)}</span><span class="qt"><b>${esc(small ? q.small : q.title)}</b><small>${esc(sub)}</small></span>
    ${small ? '' : `<span class="qx">${done ? 'Готово' : q.workout ? 'Записать' : '+' + xp + ' XP'}</span>`}</button>`;
}
function lightCard() {
  return `<section class="card glow mb" style="--cg:var(--accent-glow)">
    <div class="card-h"><h3>${icon('moon',18)} Сложный день</h3><span class="chip">До полуночи</span></div>
    <p class="j-copy mb">Отдыхать можно без отметок. Эти шаги по желанию, без XP. Завтра продолжишь с того же места.</p>
    <div class="quests">${lightTasks().map(q => journeyRow(q,true)).join('')}</div>
  </section>`;
}

function campaignToday(full = false) {
  const c = activeCampaign();
  if (!c || (isLightDay() && !full)) return '';
  const p = campaignPlan(c);
  if (!full && p.finished && !p.done) return '';
  return `<section class="card ${full ? '' : 'mb'}" style="--jc:${c.color}">
    <div class="card-h"><h3>${icon(c.icon,19)} ${full ? 'Квесты дня' : c.name}</h3>
      <button class="chip" data-act="nav" data-to="campaigns">День ${p.n+1} ${icon('flag',13)}</button></div>
    ${full && !p.finished && !isLightDay() ? `<p class="j-copy mb">${c.story[Math.floor(p.n / 5)]}</p>` : ''}
    ${isLightDay() ? '<p class="j-copy">Сегодня можно отдохнуть. Маршрут сохранён.</p>' :
      p.finished && !p.done ? '<p class="j-copy">Все 30 дней пройдены.</p>' :
      `<div class="quests">${p.quests.map(q => journeyRow(q)).join('')}</div>`}
    ${p.done ? `<div class="j-note mt">${icon('check',18)} ${p.finished ? 'Кампания пройдена!' : 'День пройден. Следующий откроется завтра.'}</div>` : ''}
  </section>`;
}
ACTIONS.journeyQuest = el => {
  const c = activeCampaign();
  const q = c && campaignPlan(c).quests.find(x => x.id === el.dataset.id);
  if (!q || el.dataset.date !== today() || isLightDay()) return;
  if (q.workout) {
    if (!workoutAvailable()) return false;
    if (campaignStatus(q).done) go('s/workout');
    else {
      ACTIONS.newWorkout();
      const f = $('#modal form[data-form=saveWorkout]');
      f.elements.min.value = q.minutes;
      woSyncForm(f);
    }
    return false;
  }
  markCampaignQuest(el.dataset.id, el.dataset.date);
  justQuest = el.dataset.id;
};

function journeyLandscape() {
  return `<svg class="j-land" viewBox="0 0 400 126" aria-hidden="true" preserveAspectRatio="xMidYMid slice">
    <circle cx="294" cy="55" r="44" opacity=".05"/><circle cx="294" cy="55" r="32" opacity=".10"/>
    <circle cx="294" cy="55" r="22" opacity=".7"/>
    <path d="M0 94 67 52 117 84 163 43 219 80 255 62 292 79 340 34 400 77V126H0Z" opacity=".13"/>
    <path d="M0 97 91 70 172 97 265 46 306 80 353 67 400 81V126H0Z" opacity=".22"/>
    <path d="M0 99 72 92 141 114 193 87 231 94 292 68 350 95 400 69V126H0Z" fill="var(--raised-surface)"/>
    <path d="M0 99 72 92 141 114 193 87 231 94 292 68 350 95 400 69" fill="none" stroke="currentColor" opacity=".52"/>
    <path d="M39 31h4m-2-2v4m67-12h6m-3-3v6m86 9h4m-2-2v4m159-13h4m-2-2v4" stroke="currentColor"/>
  </svg>`;
}

function campaignRoute(c) {
  const p = campaignPlan(c);
  return `<section class="card j-route" style="--jc:${c.color}">
    <div class="j-banner">${journeyLandscape()}<span class="j-emblem">${icon(c.icon,30)}</span></div>
    <div class="row between"><span class="j-cap">${p.finished ? 'Пройдено' : 'Глава 0' + (p.stage+1) + ' / 03'}</span><span class="chip">${p.count} / 30</span></div>
    <h2>${c.name}</h2><p class="j-copy">${p.finished ? 'Маршрут завершён. Достижения доступны в профиле.' : c.chapters[p.stage][1]}</p>
    ${c.chapters.map(([name],i) => `<div class="j-chapter ${p.stage === i ? 'current' : ''}">
      <div class="row between"><span>${name}</span><small>${icon(i===2 ? 'crown' : 'star',14)} ${c.awards[i]}</small></div>
      <div class="j-track">${Array.from({ length: 10 }, (_, j) => {
        const d = 10*i + j + 1;
        return `<span class="${d <= p.count ? 'past' : !p.done && d === p.n+1 ? 'now' : ''}" title="День ${d}">${d <= p.count ? icon('check',13) : d}</span>`;
      }).join('')}</div></div>`).join('')}
    <div class="j-note mt2">${icon('crown',19)} Финал · «${c.awards[2]}» и 30 XP</div>
  </section>`;
}

function campaignTile(c) {
  const dates = campaignDates(c);
  return `<section class="card j-tile" style="--jc:${c.color}">
    <div class="row between"><span class="j-emblem">${icon(c.icon,24)}</span><span class="chip">${dates.length ? dates.length + ' / 30' : '30 дней'}</span></div>
    <h2>${c.name}</h2><p class="j-copy">${c.intro}</p>
    <div class="j-note">${icon('crown',17)} ${c.awards[2]}</div>
    <button class="btn block" data-act="campaignSetup" data-id="${c.id}" ${dates.length === 30 || campaignBusy() ? 'disabled' : ''}>
      ${dates.length === 30 ? 'Пройдено' : dates.length ? 'Продолжить' : 'Выбрать'} ${icon('chevR',16)}</button>
  </section>`;
}

function renderCampaigns() {
  const c = activeCampaign();
  return `<div class="page-h"><div><div class="eyebrow">${icon('flag',15)} 3 главы · 30 дней</div><h1>Кампании</h1>
    <p>Два квеста в день. За каждую главу — достижение и 30 XP. Пропуски не сбрасывают путь.</p></div></div>
    ${c ? `<div class="grid g-main">${campaignRoute(c)}
      <div class="stack">${campaignToday(true)}
        <div class="card"><div class="card-h"><h3>${icon('settings',17)} Твой план</h3></div>
        <p class="j-copy">${campaignBusy() ? 'Сегодня уже есть отметки. Изменить план или сменить кампанию можно завтра.' : 'Настрой темп или замени квесты заданиями из своего плана. При смене кампании прогресс сохранится.'}</p>
        ${campaignDates(c).length < 30 ? `<button class="btn mt" data-act="campaignSetup" data-id="${c.id}" ${campaignBusy() ? 'disabled' : ''}>Настроить</button>` : ''}
        </div></div></div>
      <div class="section-title"><h2>Другие кампании</h2></div>` : ''}
    <div class="grid ${c ? 'g2' : 'g3'}">${CAMPAIGNS.filter(x => x !== c).map(campaignTile).join('')}</div>`;
}

ACTIONS.campaignSetup = el => {
  const c = campaignById(el.dataset.id), run = S.journey?.runs[c.id], options = dailyQuests();
  const links = run?.links || [c.id === 'intellect' ? options.find(q => q.auto === 'reading')?.id : '', ''];
  const n = campaignDates(c).length, stage = Math.floor(n/10);
  const tasks = c.tasks(n, (run?.pace || 5)*(stage+1), stage);
  openModal(`${modalHead(c.name, 'День ' + (n+1) + ' · ' + c.chapters[stage][0])}
    <form class="stack" data-form="campaignPlan">
      <input type="hidden" name="campaign" value="${c.id}">
      <label class="field"><span>Темп первого квеста по главам</span>
      <select class="input" name="pace" data-change="journeyPace">${[3,5,10].map((v,i) =>
        `<option value="${v}" ${(run?.pace || 5) === v ? 'selected' : ''}>${['Спокойный','Обычный','Интенсивный'][i]} · ${v} → ${v*2} → ${v*3} мин</option>`).join('')}</select></label>
      ${tasks.map((title,i) => `<label class="field"><span>${i+1}. ${c.slots[i]}</span>
        <select class="input" name="slot${i}"><option value="">${title}</option>
        <optgroup label="Мои ежедневные задания">${options.map(q => `<option value="${esc(q.id)}" ${q.id === links[i] ? 'selected' : ''}>${esc(q.title)}</option>`).join('')}</optgroup></select></label>`).join('')}
      <p class="j-copy">Уже делаешь это? Выбери своё задание из списка. Сохранятся его цель и награда, а одна отметка зачтётся в обоих местах.</p>
      <div class="j-error" role="alert"></div>
      <button class="btn primary block">${run ? 'Сохранить и продолжить' : 'Начать кампанию'}</button>
    </form>`);
  return false;
};
INPUTS.journeyPace = el => {
  const f = el.form.elements, c = campaignById(f.campaign.value), n = campaignDates(c).length;
  f.slot0.options[0].text = c.tasks(n, +el.value * (Math.floor(n/10)+1), Math.floor(n/10))[0];
  return false;
};
FORMS.campaignPlan = (d, form) => {
  if (!setCampaign(d.campaign,+d.pace,[d.slot0,d.slot1])) {
    $('.j-error',form).textContent = d.slot0 && d.slot0 === d.slot1 ? 'Выбери два разных задания.' : 'План изменился. Открой настройки ещё раз.';
    return false;
  }
  closeModal(true);
  window.scrollTo(0,0);
};

let journeyOffset = 0, selectedJourneyDay = null;
const selectedWeek = () => journeyWeek(addDays(weekStart(), -7 * journeyOffset));
ACTIONS.weekMove = el => {
  journeyOffset = Math.max(0,journeyOffset + Number(el.dataset.step));
  selectedJourneyDay = null;
};
ACTIONS.weekDay = el => { selectedJourneyDay = el.dataset.date; };

function renderJourneyWeek(w = selectedWeek(), focusDay = selectedJourneyDay) {
  const day = w.days.find(d => d.d === focusDay) || w.days.find(d => d.d === today()) ||
    w.days.reduce((a,b) => a.xp >= b.xp ? a : b);
  const max = Math.max(1,...w.days.map(d => d.xp));
  const top = w.stats.slice(0,3);
  return `<div class="page-h"><div><div class="eyebrow">${icon('sparkle',16)} Итоги персонажа</div><h1>Твоя неделя</h1></div>
    <div class="row"><button class="icon-btn" data-act="weekMove" data-step="1" aria-label="Предыдущая неделя">${icon('chevL',18)}</button>
    <span class="j-date">${fmtShort(w.start)} — ${fmtShort(w.end)}</span>
    <button class="icon-btn" data-act="weekMove" data-step="-1" aria-label="Следующая неделя" ${journeyOffset ? '' : 'disabled'}>${icon('chevR',18)}</button></div></div>
    <div class="grid g-main">
    <div class="stack">
      <section class="card glow j-week" style="--cg:var(--accent-glow)">
        <div class="row between"><span class="j-cap">Опыт недели</span><span class="chip">${icon('crown',15)} Ур. ${w.from} → ${w.to}</span></div>
        <div class="num num-xl mt">+${fmtNum(w.xp)}<span class="u">XP</span></div>
        <div class="j-bars">${w.days.map((d,i) => `<button data-act="weekDay" data-date="${d.d}" aria-pressed="${d===day}" aria-label="${fmtDay(d.d)}, ${d.xp} XP" ${d.d > today() ? 'disabled' : ''}>
          <span style="height:${Math.max(3, d.xp/max*100)}px"></span>${WD[i]}</button>`).join('')}</div>
        <div class="j-note mt" aria-live="polite">${fmtDay(day.d)} · ${day.rest ? 'Отдых' : 'Квестов: ' + day.quests} · +${fmtNum(day.xp)} XP</div>
        <div class="hr"></div><div class="j-summary">${[['Квесты',w.quests],['Лучшая серия',w.best + ' дн.'],['Боссы',w.bosses.length]].map(([l,v]) =>
          `<div><span>${l}</span><b>${v}</b></div>`).join('')}</div>
        ${w.bosses.map(b => `<div class="j-note mt">${icon('swords',16)} Победа · ${esc(b.name)}</div>`).join('')}
      </section>
      <section class="card"><div class="card-h"><h3>${icon('flag',17)} Кампании</h3><button class="btn xs" data-act="nav" data-to="campaigns">Открыть</button></div>
        ${w.campaigns.map(c => `<div class="j-copy mt">${c.name} · ${c.count}/30 · +${c.gain} дн.</div><div class="mt">${bar(c.count/30,'w-'+c.id,{cls:'thin', color:c.color})}</div>`).join('') || '<p class="j-copy">За эту неделю пока нет пройденных дней.</p>'}
      </section>
    </div>
    <div class="stack">
      <section class="card"><div class="card-h"><h3>${icon('zap',17)} Рост характеристик</h3></div>
        ${top.map(s => `<div class="row j-stat"><span class="ico-box sm" style="color:${STAT_COLORS[s.id]}">${icon(s.icon,17)}</span><div class="grow">${s.name}${bar(s.points/top[0].points,'w-stat-'+s.id,{cls:'thin',color:STAT_COLORS[s.id]})}</div><span>+${fmtNum(s.points)}</span></div>`).join('') || '<p class="j-copy">Здесь появятся характеристики, которые ты развивал на этой неделе.</p>'}
      </section>
      <section class="card"><div class="card-h"><h3>${icon('sparkle',17)} На следующую неделю</h3></div>
        <p class="j-copy">${w.tip}</p></section>
      <button class="btn primary block" data-act="storyOpen">${icon('download',17)} Карточка для Stories</button>
    </div></div>`;
}

/* Превью и скачивание используют один холст. В отрисовку передаются
   только выбранные показатели, без профиля и пользовательских текстов. */
function storyMetrics(w) {
  return [
    ['Опыт', '+' + fmtNum(w.xp) + ' XP'],
    ['Уровень', w.from + ' → ' + w.to],
    ['Квесты', w.quests],
    ['Лучшая серия', w.best + ' ' + pDays(w.best)],
    ['Дни кампаний', w.gain],
    ['Победы над боссами', w.bosses.length],
    ...(w.stats.length ? [['Главный навык', w.stats[0].name]] : []),
  ];
}

ACTIONS.storyOpen = () => {
  const w = selectedWeek(), metrics = storyMetrics(w);
  const modal = openModal(`${modalHead('Карточка для Stories','PNG · 1080 × 1920. Только выбранные показатели.')}
    <div class="j-story"><canvas width="1080" height="1920" aria-label="Предпросмотр карточки"></canvas>
      <div>${metrics.map(([label],i) => `<label><input type="checkbox" ${i < 4 ? 'checked' : ''}>${label}</label>`).join('')}</div>
    </div>
    <p class="j-copy mt">Сохрани изображение на устройство. Игра ничего не публикует.</p>
    <button class="btn primary block mt" data-act="storySave" data-date="${w.start}">${icon('download',17)} Скачать PNG</button>`, {wide:true});
  const toggles = $$('.j-story input', modal);
  const draw = () => {
    const chosen = metrics.filter((_,i) => toggles[i].checked);
    $('[data-act=storySave]', modal).disabled = !chosen.length;
    drawJourneyStory($('canvas',modal),fmtShort(w.start) + ' — ' + fmtShort(w.end),chosen);
  };
  toggles.forEach(t => t.addEventListener('change',draw));
  draw();
  return false;
};
ACTIONS.storySave = el => {
  const a = document.createElement('a');
  a.href = $('#modal canvas').toDataURL('image/png');
  a.download = 'thegameoflife-' + el.dataset.date + '.png';
  document.body.append(a);
  a.click();
  a.remove();
  return false;
};

function drawJourneyStory(canvas, dates, metrics) {
  const ctx = canvas.getContext('2d');
  const css = getComputedStyle(document.documentElement);
  const accent = css.getPropertyValue('--accent').trim(), white = '#f6f5fb';
  const dim = 'rgba(255,255,255,.7)';
  const rect = (x,y,w,h,r,color) => {
    ctx.fillStyle = color;
    ctx.beginPath(); ctx.roundRect(x,y,w,h,r); ctx.fill();
  };
  const text = (value,x,y,size,color = white,align = 'left',max = 900) => {
    ctx.fillStyle = color;
    ctx.font = `500 ${size}px "Inter Tight", -apple-system, sans-serif`;
    ctx.textAlign = align;
    ctx.fillText(value,x,y,max);
  };
  const disc = (x,y,r,color) => {
    ctx.fillStyle = color;
    ctx.beginPath(); ctx.arc(x,y,r,0,Math.PI*2); ctx.fill();
  };
  ctx.fillStyle = css.getPropertyValue('--bg').trim();
  ctx.fillRect(0,0,1080,1920);
  const glow = ctx.createRadialGradient(823,570,40,823,570,830);
  glow.addColorStop(0,accent); glow.addColorStop(1,'transparent');
  ctx.globalAlpha = .45; ctx.fillStyle = glow; ctx.fillRect(0,0,1080,1920); ctx.globalAlpha = 1;
  for (let i=1;i<=86;i++) {
    const x = i*263%1079, y = i*i*67%684;
    if (x > 750 || y < 150 || y > 455) disc(x,y,1+i%3*.55,'rgba(255,255,255,.45)');
  }
  for (const r of [176,133,91]) disc(814,540,r,r===91 ? accent : 'rgba(255,255,255,.08)');
  const ridge = (ys, color) => {
    ctx.beginPath(); ctx.moveTo(0,1920);
    ys.forEach((y,i) => ctx.lineTo(i*108,y));
    ctx.lineTo(1080,1920); ctx.fillStyle = color; ctx.fill();
  };
  ridge([570,530,595,490,580,545,630,550,596,510,550],'rgba(16,18,26,.42)');
  ridge([660,630,687,595,650,590,554,620,689,590,634],'rgba(9,11,18,.65)');
  ridge([728,650,703,652,720,684,632,707,625,677,612],css.getPropertyValue('--bg').trim());
  text('✦  THE GAME OF LIFE',82,205,36,accent);
  text('Моя неделя',76,353,112);
  text(dates,84,430,45,dim);
  const gap = 14, h = Math.min(202,(845 - gap*(metrics.length-1))/Math.max(metrics.length,1));
  const base = 1150 - (h*metrics.length + gap*(metrics.length-1))/2;
  metrics.forEach(([label,value],i) => {
    const y = base + (h+gap)*i;
    rect(68,y,944,h,36,i ? 'rgba(255,255,255,.065)' : accent);
    text(label,106,y+h/2+13,38,i ? dim : '#111318','left',395);
    text(value,968,y+h/2+18,Math.min(68,h*.49),i ? white : '#111318','right',440);
  });
  text('thegameoflife.ru',540,1710,48,accent,'center');
}
