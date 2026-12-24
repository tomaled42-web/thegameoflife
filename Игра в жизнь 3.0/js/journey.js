/* Кампании используют обычные события quest. Даты маршрута — отметки прохождения,
   а не ещё один источник опыта. В старом сохранении journey может отсутствовать. */
'use strict';

const CAMPAIGNS = [
  {
    id: 'body', name: 'Трансформация тела', icon: 'run', color: '#8fdcc0',
    intro: 'Собери свой ритм движения, питания и восстановления.',
    chapters: [
      ['Базовый лагерь', 'Подбери комфортный темп. Начни с коротких прогулок и простых блюд.'],
      ['Набор высоты', 'Чередуй движение с восстановлением. Заранее готовь всё для следующего выхода.'],
      ['Перевал', 'Собери из любимых упражнений и блюд план, к которому захочется вернуться.'],
    ],
    awards: ['Первый подъём', 'Второе дыхание', 'Покоритель вершин'],
    story: [
      'Первый привал. Подбери удобное время для движения и собери рюкзак.',
      'Перед подъёмом проверь, какие привычки дают тебе силы.',
      'На склоне важен ритм. Подготовь еду и воду до выхода.',
      'Второй привал. Посмотри, что помогало восстановиться после нагрузки.',
      'До вершины осталось два перехода. Собери из знакомых движений свой комплекс.',
      'На вершине. Оставь себе маршрут, по которому захочется пройти снова.',
    ],
    slots: ['Движение', 'Питание и восстановление'],
    tasks: (n, m, stage) => [
      ['Прогулка', 'Лёгкая разминка', 'Тренировка в своём темпе', 'Прогулка', 'Мягкая растяжка'][n % 5] + ' · ' + m + ' мин',
      [
        ['Добавить овощи к обеду', 'Поесть без экрана', 'Взять воду на прогулку', 'Подготовить перекус', 'Отложить телефон перед сном'],
        ['Собрать обед из разных продуктов', 'Запланировать завтрак', 'Сделать перерыв на прогулку после еды', 'Собрать перекус на завтра', 'Подготовить место для отдыха'],
        ['Составить меню на завтра', 'Приготовить новое блюдо', 'Собрать список продуктов на два дня', 'Подготовить продукты для завтрака', 'Записать, что помогло восстановиться'],
      ][stage][n % 5],
    ],
  },
  {
    id: 'will', name: 'Железная дисциплина', icon: 'shield', color: '#f0c890',
    intro: 'Научись держать слово и возвращать внимание к главному.',
    chapters: [
      ['Клятва', 'Дай себе одно небольшое обещание на сегодня и выбери время для него.'],
      ['Испытание', 'Заметь, что обычно мешает. Подготовь пространство для своего дела.'],
      ['Опора', 'Выстрой ритуал старта, который сработает даже в загруженный день.'],
    ],
    awards: ['Верность слову', 'Часовой', 'Хранитель клятвы'],
    story: [
      'Выбери одно дело, которому дашь слово. Пусть его можно будет начать прямо сегодня.',
      'Сверь обещание с реальным расписанием и назначь время старта.',
      'У ворот крепости тебя ждут отвлечения. Убери самое частое из них.',
      'Проверь, как работает твой план в обычный загруженный день.',
      'На последней вахте помоги себе заранее. Что сделаешь, если планы изменятся?',
      'Собери свой кодекс из трёх правил, которые было легче всего соблюдать.',
    ],
    slots: ['Обещание себе', 'Самоконтроль'],
    tasks: (n, m, stage) => [
      'Уделить обещанному делу ' + m + ' мин',
      [
        ['Записать обещание на завтра', 'Поставить время старта в календарь', 'Убрать одно отвлечение', 'Подготовить рабочее место', 'Отметить, что помогло начать'],
        ['Отключить уведомления на время дела', 'Выбрать замену прокрутке ленты', 'Разбить сложную задачу на шаги', 'Подготовить первый шаг на утро', 'Описать одну помеху и решение'],
        ['Составить запасной план на занятый день', 'Сделать отложенный звонок или написать письмо', 'Завершить одно зависшее дело', 'Проверить обещания на неделю', 'Записать свой ритуал старта'],
      ][stage][n % 5],
    ],
  },
  {
    id: 'intellect', name: 'Прокачка интеллекта', icon: 'brain', color: '#aebcff',
    intro: 'Пройди путь от первой страницы до собственной идеи.',
    chapters: [
      ['Библиотека', 'Выбери книгу или курс. Научись замечать главное и задавать вопросы.'],
      ['Лаборатория', 'Проверяй идеи на практике и вспоминай материал без подсказок.'],
      ['Мастерская', 'Собери знания в короткий разбор, понятный другому человеку.'],
    ],
    awards: ['Искатель знаний', 'Исследователь', 'Архитектор идей'],
    story: [
      'Найди книгу или курс и задай вопрос, на который хочешь получить ответ.',
      'Собери первую страницу заметок. Что до сих пор остаётся загадкой?',
      'В лаборатории выбери одну идею и найди ей применение за пределами книги.',
      'Проверь свои выводы. Что можешь объяснить без подсказки?',
      'В мастерской собери заметки в мини-урок для друга.',
      'Последний штрих. Дополни свой разбор понятным примером и ответом на первый вопрос.',
    ],
    slots: ['Чтение', 'Обучение и фокус'],
    tasks: (n, m, stage) => [
      'Чтение без отвлечений · ' + m + ' мин',
      [
        ['Выписать одну мысль', 'Сформулировать вопрос к главе', 'Объяснить новый термин', 'Вспомнить вчерашнюю идею', 'Составить план следующей главы'],
        ['Подобрать пример из жизни', 'Пересказать главу по памяти', 'Проверить идею на практике', 'Сравнить две точки зрения', 'Сделать три карточки для повторения'],
        ['Набросать план мини-урока', 'Описать две связи между темами', 'Объяснить идею простыми словами', 'Ответить на три вопроса без подсказок', 'Собрать выводы в короткий разбор'],
      ][stage][n % 5],
    ],
  },
];

const campaignById = id => CAMPAIGNS.find(c => c.id === id);
const activeCampaign = () => campaignById(S.journey?.active);
const campaignDates = c => S.journey?.runs[c.id]?.dates || [];
const chapterBadge = (c, i) => 'journey-' + c.id + '-' + i;
for (const c of CAMPAIGNS) c.awards.forEach((name, i) => ACHIEVEMENTS.push({
  id: chapterBadge(c, i), name, icon: i === 2 ? 'crown' : c.icon,
  desc: c.name + ' · пройти ' + (i + 1) * 10 + ' дней',
  test: () => campaignDates(c).length >= (i + 1) * 10,
}));

function campaignPlan(c) {
  const run = S.journey?.runs[c.id];
  const dates = campaignDates(c), done = dates.includes(today());
  const n = Math.min(29, dates.length - Number(done)), stage = Math.floor(n / 10);
  const minutes = (run?.pace || 5) * (stage + 1);
  const titles = c.tasks(n, minutes, stage);
  const available = dailyQuests();
  const quests = titles.map((title, i) => {
    const id = run?.links[i];
    const linked = available.find(q => q.id === id);
    // Если раздел стал недоступен, уже сделанная отметка всё равно учитывается.
    const old = id && S.quests.find(q => q.id === id && q.kind === 'daily');
    if (linked || (old && questStatus(old).done)) return linked || old;
    const key = 'journey-' + c.id + '-' + i;
    // Дневная цель отжиманий тоже создаёт запись в журнале тренировок.
    if (c.id === 'body' && !i && n % 5 === 2 && !questIndex()[key]?.[today()] &&
        (workoutAvailable() || S.workouts.list.some(w => w.d === today()))) {
      return { id: key, title, workout: true, minutes };
    }
    return { id: key, title, stat: c.id, kind: 'daily',
      target: 1, xp: 10 + stage * 5, campaign: true };
  });
  return { n, stage, quests, done, finished: dates.length === 30, count: dates.length };
}

function workoutAvailable() {
  return visibleSections().some(s => s.id === 'workout') && sectionUnlocked('workout');
}

function campaignStatus(q) {
  if (!q.workout) return questStatus(q);
  const done = S.workouts.list.some(w => w.d === today());
  return { done, count: Number(done), target: 1 };
}

function campaignBusy() {
  const c = activeCampaign();
  if (!c) return false;
  const p = campaignPlan(c);
  return p.done || (!p.finished && p.quests.some(q => campaignStatus(q).count));
}

function setCampaign(id, pace, links) {
  const c = campaignById(id);
  if (!c || campaignBusy() || campaignDates(c).length >= 30 || ![3,5,10].includes(pace)) return false;
  const ids = links.filter(Boolean);
  if (links.length !== 2 || new Set(ids).size !== ids.length ||
      ids.some(key => !dailyQuests().some(q => q.id === key))) return false;
  S.journey ||= { runs: {} };
  S.journey.active = id;
  S.journey.runs[id] = { dates: campaignDates(c), pace, links };
  afterChange();
  return true;
}

function updateCampaign() {
  const c = activeCampaign();
  if (!c) return;
  const p = campaignPlan(c);
  if (p.finished && !p.done) return;
  const dates = campaignDates(c);
  const complete = p.quests.every(q => campaignStatus(q).done);
  if (complete && !p.done) {
    dates.push(today());
    pushFx({ type: 'toast', icon: c.icon, title: c.name, text: 'Пройдено дней: ' + dates.length + ' из 30' });
  } else if (!complete && p.done) {
    dates.splice(dates.indexOf(today()), 1);
    // Отмена последней отметки на границе главы возвращает также награду за главу.
    const badge = chapterBadge(c, p.stage);
    if (S.achievements[badge] === today()) {
      delete S.achievements[badge];
      const ev = S.events.find(e => e.achievementId === badge);
      if (ev) removeEvent(ev);
    }
  }
}

function markCampaignQuest(id, date) {
  const c = activeCampaign();
  if (!c || date !== today() || isLightDay()) return;
  const p = campaignPlan(c);
  const q = p.quests.find(q => q.id === id);
  if (!q || q.workout || (p.finished && !p.done)) return;
  if (!q.campaign && !dailyQuests().some(x => x.id === id)) return;
  if (questStatus(q).done) undoQuest(q);
  else completeQuest(q, { auto: true });
}

/* Облегчённые шаги не создают игровых событий. Отдых соединяет серию,
   но не увеличивает её и не заменяет полную отметку. */
const isLightDay = () => !!S.days[today()]?.light;
function toggleLightDay(date) {
  if (date !== today()) return;
  const r = dayRec(), cover = S.momentum.cover;
  r.light = !r.light;
  if (r.light && !cover[date]) cover[date] = 'rest';
  if (!r.light && cover[date] === 'rest') delete cover[date];
  saveState();
}
function lightTasks() {
  const c = activeCampaign();
  const p = c && campaignPlan(c);
  const quests = dailyQuests();
  if (p && !p.finished) quests.push(...p.quests.filter(q => q.campaign));
  const options = {
    workout: 'Немного размяться или отдохнуть', reading: 'Почитать 5 минут',
    meditation: 'Сделать три спокойных вдоха', journal: 'Записать одну мысль',
    gratitude: 'Назвать одну хорошую вещь', weight: 'Сделать паузу и позаботиться о себе',
    abstinence: 'Заметить импульс и сделать паузу', content: 'Записать одну идею',
    intellect: 'Прочитать один абзац', body: 'Отдохнуть или мягко размяться',
    will: 'Выбрать один маленький шаг',
  };
  const tiny = {
    foot: 'Пройтись пару минут по комнате', droplet: 'Сделать глоток воды',
    apple: 'Спокойно поесть без экрана', heart: 'Вспомнить приятный момент',
  };
  const rows = quests.filter(q => !questStatus(q).done).map(q => ({
    id: q.id, title: q.title, small: q.campaign && q.id.endsWith('-1')
      ? ({body: 'Выбрать удобное время для отдыха', will: 'Подготовить одно дело на завтра', intellect: 'Вспомнить одну мысль'})[q.stat]
      : tiny[q.icon] || options[q.sectionId || q.stat] || 'Уделить делу пару минут',
  }));
  if (workoutAvailable() && !S.workouts.list.some(w => w.d === today())) {
    rows.unshift({ id: 'light-workout', title: 'Тренировки', small: options.workout });
  }
  return rows;
}
function toggleLightStep(id, date) {
  if (!isLightDay() || date !== today() || !lightTasks().some(q => q.id === id)) return;
  const r = dayRec(), steps = new Set(r.smallSteps);
  if (steps.has(id)) steps.delete(id); else steps.add(id);
  r.smallSteps = [...steps];
  saveState();
}

/* Неделя с понедельника. Уровни восстанавливаются от текущего баланса,
   чтобы учесть старые сохранения с ненулевым стартовым опытом. */
function journeyWeek(start = weekStart()) {
  const end = addDays(start, 6);
  const inWeek = d => d >= start && d <= end;
  const events = S.events.filter(e => inWeek(e.d));
  const xp = sum(events, e => e.xp);
  const balance = S.xp - sum(S.events.filter(e => e.d > end), e => e.xp);
  const days = daysRange(start, end).map(d => ({
    d, xp: xpOn(d), quests: events.filter(e => e.d === d && e.k === 'quest').length,
    active: S.days[d]?.acts > 0, rest: S.momentum.cover[d] === 'rest',
  }));
  let run = 0, best = 0;
  for (const day of days) {
    if (day.active) run++;
    else if (!day.rest) run = 0;
    best = Math.max(run, best);
  }
  const campaigns = CAMPAIGNS.map(c => ({
    ...c, gain: campaignDates(c).filter(inWeek).length,
    count: campaignDates(c).filter(d => d <= end).length,
  })).filter(c => c.gain || (c.count && c.count < 30));
  const bosses = visibleBosses().filter(b => b.status === 'won' && inWeek(b.wonAt));
  const stats = STATS.map(s => {
    let points = sum(events.filter(e => e.stat === s.id), e => e.xp);
    for (const b of bosses) {
      const ids = b.stats?.length ? b.stats : [sectionById(b.sectionId)?.stat].filter(Boolean);
      if (ids.includes(s.id)) points += Math.round(b.reward.xp / ids.length / 2);
    }
    return { ...s, points };
  }).filter(s => s.points > 0).sort((a,b) => b.points - a.points);
  const active = days.filter(d => d.active).length;
  const quests = sum(days, d => d.quests);
  const gain = sum(campaigns, c => c.gain);
  const tip = !active ? 'Начни неделю с одного короткого квеста. Выбери удобное время для него.'
    : active < 3 ? 'Активных дней за неделю — ' + active + '. Попробуй повторить одно маленькое дело в три разных дня.'
    : gain && gain < 5 ? 'Пройдено дней кампании — ' + gain + '. Выдели ещё один день на следующей неделе для продолжения маршрута.'
    : stats.length ? 'Лидирует «' + stats[0].name + '». Сохрани этот ритм и добавь один короткий квест для другой характеристики.'
    : 'Лучшая серия — ' + best + ' ' + pDays(best) + '. Попробуй повторить её без увеличения нагрузки.';
  return { start, end, days, xp, from: levelInfo(Math.max(0, balance - xp)).level,
    to: levelInfo(Math.max(0, balance)).level, quests, best, campaigns, gain, bosses, stats, tip };
}
