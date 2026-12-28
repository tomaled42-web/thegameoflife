'use strict';

const weekLink = () => `<button class="btn block mt" data-act="nav" data-to="week">${icon('sparkle',16)} Твоя неделя ${icon('chevR',14)}</button>`;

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
  return `<div class="page-h"><h2 style="margin:0;font:500 22px var(--font-d)">Твоя неделя</h2>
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
        <div class="j-note mt" aria-live="polite">${fmtDay(day.d)} · ${'Квестов: ' + day.quests} · +${fmtNum(day.xp)} XP</div>
        <div class="hr"></div><div class="j-summary">${[['Квесты',w.quests],['Активных дней',w.active],['Цели',w.goals.length + w.bosses.length]].map(([l,v]) =>
          `<div><span>${l}</span><b>${v}</b></div>`).join('')}</div>
        ${w.goals.map(g => `<div class="j-note mt">${icon('target',16)} ${esc(g.note)}</div>`).join('')}
        ${w.bosses.map(b => `<div class="j-note mt">${icon('swords',16)} Победа · ${esc(b.name)}</div>`).join('')}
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
    ['Активных дней', w.active],
    ['Достигнуто целей', w.goals.length + w.bosses.length],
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
