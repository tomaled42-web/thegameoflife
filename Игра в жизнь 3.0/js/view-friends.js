/* Друзья и недельные вызовы. Счёт и границы дней задаёт сервер. */
'use strict';

let friendsPage = null;
const invitePattern = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

function resetFriends() {
  friendsPage = null;
  if ($('#modal [data-friends-modal]')) closeModal(true);
}
function refreshFriends() {
  if (route.name !== 'friends' || !Cloud.user || DEMO) return;
  if (friendsPage?.loading || friendsPage?.busy) return;
  loadFriends(Cloud.user.id, route.arg);
}
async function loadFriends(user, invite) {
  const page = { user, invite, loading: true };
  friendsPage = page;
  // Defer the request past Supabase's auth callback.
  await Promise.resolve();
  try {
    const { data, error } = await Cloud.sb.rpc('friends_dashboard', { invite_token: invitePattern.test(invite) ? invite : null });
    if (error) throw error;
    page.data = data;
  } catch (e) {
    page.error = true;
  } finally {
    page.loading = false;
    if (friendsPage === page && Cloud.user?.id === user && route.name === 'friends') render();
  }
}

function friendStrip(label, days, start) {
  const cells = Array.from({ length: 7 }, (_, i) => {
    const day = addDays(start, i), done = days.includes(day);
    return `<span class="friend-day ${done ? 'done' : ''}" aria-label="${fmtDay(day)} — ${done ? 'выполнено' : 'без отметки'}">${done ? icon('check', 14) : parseDay(day).getDate()}</span>`;
  }).join('');
  return `<div class="friend-strip"><div class="row between"><span>${esc(label)}</span><b>${days.length} / 7</b></div><div class="friend-days">${cells}</div></div>`;
}

function sharedChallenge(friend, c, day) {
  if (!c.start) {
    return `<div class="friend-challenge"><h4>${esc(c.goal)}</h4><p class="sub">${c.mine ? 'Ждём ответа друга' : 'Друг предлагает вызов на 7 дней'}. Старт в день принятия. Одна отметка в день, до полуночи по Москве.</p>
      <div class="row wrap">${c.mine ? '' : `<button class="btn primary sm" data-act="friendRespond" data-id="${c.id}" data-accept="yes">Принять вызов</button>`}
      <button class="btn ghost sm" data-act="friendRespond" data-id="${c.id}">${c.mine ? 'Отозвать' : 'Отклонить'}</button></div></div>`;
  }
  const end = addDays(c.start, 6), finished = end < day;
  const mine = c.my_days.length, theirs = c.peer_days.length;
  const result = mine === theirs ? 'Ничья' : mine > theirs ? 'Ты победил' : `Победа игрока ${friend.name}`;
  const checked = c.my_days.includes(day);
  return `<div class="friend-challenge"><h4>${esc(c.goal)}</h4>
    <p class="sub">${fmtShort(c.start)} — ${fmtShort(end)} · ${finished ? esc(result) : 'Смена дня в 00:00 МСК'}</p>
    ${friendStrip('Ты', c.my_days, c.start)}${friendStrip(friend.name, c.peer_days, c.start)}
    ${finished ? '' : `<button class="btn primary sm mt" data-act="friendCheck" data-id="${c.id}" ${checked ? 'disabled' : ''}>${checked ? 'Сегодня отмечено' : 'Отметить за сегодня'}</button>`}</div>`;
}

function friendCard(friend, day) {
  const current = friend.challenges.find(c => !c.start || addDays(c.start, 6) >= day);
  const completed = friend.challenges.filter(c => c !== current);
  return `<article class="card friend-card"><div class="row between wrap"><div><h3>${esc(friend.name)}</h3>
    <span class="sub">Активность за неделю · ${friend.active_days} из 7 дней</span></div>
    <button class="btn ghost xs" data-act="friendRemove" data-id="${friend.id}">Удалить друга</button></div>
    ${current ? sharedChallenge(friend, current, day) : `<button class="btn sm mt" data-act="friendPropose" data-id="${friend.id}">${icon('trophy', 15)} Предложить вызов</button>`}
    ${completed.length ? `<details class="mt"><summary>Завершённые вызовы (${completed.length})</summary>${completed.map(c => sharedChallenge(friend, c, day)).join('')}</details>` : ''}</article>`;
}

function renderFriends() {
  const user = Cloud.user?.id, invite = route.arg;
  const head = '<div class="page-h"><div><button class="eyebrow" data-act="nav" data-to="profile">‹ Профиль</button><h1>Друзья</h1><p>Активность за неделю и ваши общие вызовы.</p></div></div>';
  if (DEMO || !user) {
    const restoring = Cloud.status === 'restoring';
    const action = !DEMO && !restoring ? '<button class="btn primary" data-act="login">Войти в аккаунт</button>' : '';
    return head + emptyState('friends', restoring ? 'Восстанавливаем вход…' : invite ? 'Войди, чтобы принять приглашение в друзья.' : 'Войди в аккаунт, чтобы добавить друзей.', action);
  }
  if (friendsPage?.user !== user || friendsPage.invite !== invite) loadFriends(user, invite);
  const page = friendsPage;
  if (page.loading) return head + '<p class="sub" role="status">Загружаем друзей…</p>';
  if (page.error) return head + emptyState('alert', 'Не удалось загрузить друзей.', '<button class="btn" data-act="friendsRefresh">Попробовать снова</button>');
  const data = page.data;
  const invitation = !invite ? '' : `<div class="card stack"><h3>${data.inviter ? `${esc(data.inviter)} приглашает тебя в друзья` : 'Ссылка недоступна'}</h3>
    <p class="sub">${data.inviter ? 'Друг увидит твоё игровое имя, число активных дней и результаты общих вызовов.' : 'Попроси друга создать для тебя приглашение.'}</p>
    <div class="row wrap">${data.inviter ? '<button class="btn primary" data-act="friendAccept">Принять приглашение</button>' : ''}
    <button class="btn ghost" data-act="nav" data-to="friends">${data.inviter ? 'Не сейчас' : 'К друзьям'}</button></div></div>`;
  return head + `<div class="stack">${invitation}<div class="row wrap">
    <button class="btn primary" data-act="friendInvite">${icon('plus', 16)} Пригласить друга</button>
    <button class="btn ghost" data-act="friendsRefresh">${icon('refresh', 15)} Обновить</button></div>
    ${data.friends.length ? data.friends.map(f => friendCard(f, data.today)).join('') : '<p class="muted">Отправь другу личную ссылку. Когда он примет приглашение, здесь появятся его успехи.</p>'}</div>`;
}

// Do not show a late result or an invitation created under a different account.
async function friendAction(method, args, success) {
  const page = friendsPage;
  if (!page || !Cloud.user || DEMO || page.busy || page.user !== Cloud.user.id || route.name !== 'friends' || route.arg !== page.invite) return false;
  page.busy = true;
  const here = () => friendsPage === page && Cloud.user?.id === page.user && route.name === 'friends' && route.arg === page.invite && !DEMO;
  try {
    const { data, error } = await Cloud.sb.rpc(method, args);
    if (!here()) return false;
    if (error) throw error;
    if (success) success(data);
  } catch (e) {
    if (here()) {
      const known = { invite_unavailable: 'Приглашение уже недоступно', challenge_exists: 'У вас уже есть общий вызов',
        challenge_closed: 'Вызов уже завершён или ещё не начался', unavailable: 'Данные изменились', already_started: 'Вызов уже начался' };
      toast({ icon: 'alert', title: known[e.message] || 'Не удалось выполнить действие', text: 'Обнови список и попробуй ещё раз.' });
    }
  } finally {
    page.busy = false;
    if (method !== 'friends_invite_link' && here()) refreshFriends();
  }
  return false;
}

ACTIONS.friendsRefresh = () => { refreshFriends(); return false; };
ACTIONS.friendInvite = () => friendAction('friends_invite_link', {}, token => {
  const url = new URL(location.pathname, location.origin);
  url.hash = '/friends/' + token;
  openModal(`${modalHead('Пригласить друга', 'Поделись ссылкой с одним человеком. Она действует до семи дней.')}
    <div data-friends-modal class="stack"><label class="field"><span>Личная ссылка</span><input class="input" id="friend-url" readonly value="${esc(url.href)}"></label>
    <p class="sub">После принятия вы увидите игровые имена, число активных дней и общие вызовы.</p>
    <button class="btn primary" data-act="friendCopy">Скопировать ссылку</button></div>`);
});
ACTIONS.friendCopy = async () => {
  const input = $('#friend-url');
  if (!input) return false;
  try { await navigator.clipboard.writeText(input.value); toast({icon: 'check', title: 'Ссылка скопирована'}); }
  catch (e) { input.focus(); input.select(); toast({icon: 'link', title: 'Скопируй выделенную ссылку'}); }
  return false;
};
ACTIONS.friendAccept = () => friendAction('friends_accept_invite', { invite_token: route.arg }, () => go('friends'));
ACTIONS.friendRemove = async el => {
  const page = friendsPage;
  const ok = await confirmDialog({ title: 'Удалить друга?', text: 'Вы перестанете видеть активность друг друга. Ваши общие вызовы и отметки будут удалены.', ok: 'Удалить', danger: true });
  if (ok && friendsPage === page) return friendAction('friends_remove', { pair_key: el.dataset.id });
  return false;
};
ACTIONS.friendPropose = el => {
  openModal(`${modalHead('Недельный вызов', 'Семь календарных дней с момента принятия. Каждый отмечает выполнение сам. Одно очко в день, максимум семь. День меняется в полночь по Москве.')}
    <form class="stack" data-form="friendGoal" data-friends-modal><input type="hidden" name="pair" value="${esc(el.dataset.id)}">
    <label class="field"><span>Что вы оба будете делать каждый день?</span><input class="input" name="goal" maxlength="100" required autofocus placeholder="Например, читать по 10 минут"></label>
    <button class="btn primary">Предложить другу</button></form>`);
  return false;
};
FORMS.friendGoal = d => {
  if (!d.goal.trim()) { toast({icon: 'alert', title: 'Введи условие вызова'}); return false; }
  return friendAction('friends_propose', { pair_key: d.pair, goal_text: d.goal.trim() }, () => closeModal(true));
};
ACTIONS.friendRespond = el => friendAction('friends_respond', { challenge_key: el.dataset.id, accept_goal: el.dataset.accept === 'yes' });
ACTIONS.friendCheck = el => friendAction('friends_check_in', { challenge_key: el.dataset.id });

window.addEventListener('online', refreshFriends);
