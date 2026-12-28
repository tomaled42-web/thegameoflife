'use strict';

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
    active: S.days[d]?.acts > 0,
  }));
  const goalIds = new Set(S.quests.filter(q => q.kind === 'goal').map(q => q.id));
  const goals = events.filter(e => e.k === 'quest' && !hiddenDebtSection(e.s) && (e.goal || goalIds.has(e.q)));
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
  const tip = !active ? 'Начни неделю с одного короткого квеста. Выбери удобное время для него.'
    : active < 3 ? 'Активных дней за неделю — ' + active + '. Попробуй повторить одно маленькое дело в три разных дня.'
    : stats.length ? 'Лидирует «' + stats[0].name + '». Сохрани этот ритм и добавь один короткий квест для другой характеристики.'
    : 'На следующей неделе повтори план в те же дни.';
  return { start, end, days, xp, from: levelInfo(Math.max(0, balance - xp)).level,
    to: levelInfo(Math.max(0, balance)).level, quests, active, goals, bosses, stats, tip };
}
