/* Аккаунты, облачное сохранение и подписка (Supabase) */
'use strict';

const CLOUD_URL = 'https://tsxovrldstzkusraelll.supabase.co';
const CLOUD_KEY = 'sb_publishable_s20--dldNQVRtjh_HHX-IA_KHw8WvyM';   // публичный ключ — его можно хранить в приложении

/* Подписка. paywall: true — включить замки на платных разделах (когда заработает оплата).
   payments: true — кнопка «Оформить» ведёт на оплату. */
const BILLING = { paywall: true, payments: true };
const PRICES = { month: 349, year: 1490 };
const FREE_SECTIONS = 4;
const AUTH_STORAGE_KEY = 'lifegame.auth';

function loadPendingChanges() {
  try {
    const pending = JSON.parse(localStorage.getItem('lifegame.pendingChanges'));
    if (pending && Array.isArray(pending.ids) && pending.version === localStorage.getItem('lifegame.lastSync')) return pending;
  } catch (e) { }
  return null;
}
const Cloud = {
  sb: null, user: null, profile: undefined, profileRequest: null, status: 'off',
  lastSync: localStorage.getItem('lifegame.lastSync') || '',
  dirty: localStorage.getItem('lifegame.dirty') === '1',
  pending: loadPendingChanges(),
  pushTimer: null, lastPull: 0, busy: false,
  saveAccount: null, saveVersion: null, saveCheck: null, saveReady: false, saveRevision: 0,
};
function cloudMeta() {
  try {
    if (Cloud.dirty && Cloud.pending) {
      localStorage.setItem('lifegame.pendingChanges', JSON.stringify({ ...Cloud.pending, version: Cloud.lastSync }));
    } else localStorage.removeItem('lifegame.pendingChanges');
    localStorage.setItem('lifegame.lastSync', Cloud.lastSync || '');
    localStorage.setItem('lifegame.dirty', Cloud.dirty ? '1' : '0');
  } catch (e) { }
}
const safeRender = () => { if (typeof render === 'function' && document.getElementById('view')) { render(); flushFx(); } };

function cloudInit(onStartupAccount) {
  if (!window.supabase || !window.supabase.createClient) { Cloud.status = 'unavailable'; return; }
  let restoringStoredSession = !!localStorage.getItem(AUTH_STORAGE_KEY);
  Cloud.status = 'restoring';
  Cloud.sb = window.supabase.createClient(CLOUD_URL, CLOUD_KEY, {
    auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, storageKey: AUTH_STORAGE_KEY },
  });
  function updateAuth(event, session) {
    const u = session ? session.user : null;
    const changed = (u && u.id) !== (Cloud.user && Cloud.user.id);
    // Supabase возвращает INITIAL_SESSION без пользователя и при временном сбое обновления токена.
    // Пока SDK хранит сессию, ждём его подтверждения, прежде чем показывать гостевой экран.
    if (event === 'INITIAL_SESSION' && !u && localStorage.getItem(AUTH_STORAGE_KEY)) return;
    Cloud.user = u;
    if (changed || (restoringStoredSession && (event === 'INITIAL_SESSION' || event === 'SIGNED_OUT'))) {
      onStartupAccount?.(restoringStoredSession && u ? u.id : null);
      restoringStoredSession = false;
    }
    if (changed) {
      clearTimeout(Cloud.pushTimer);
      Cloud.saveAccount = u ? {} : null;
      Cloud.saveVersion = null;
      Cloud.saveReady = false;
      Cloud.saveCheck = null;
      Cloud.busy = false;
      if (document.querySelector('#modal [data-pick-ver], #modal [data-billing], #modal [data-act="confirmUnlink"], #modal [data-act="cancelRenewal"]')) closeModal();
      if (typeof resetFriends === 'function') resetFriends();
      Cloud.profile = undefined;
      Cloud.profileRequest = null;
    }
    if (u) forgetLoginStep();
    // Вызовы Supabase откладываем до завершения обработчика авторизации.
    if (changed && u) {
      Cloud.status = 'syncing';
      setTimeout(() => { if (Cloud.user?.id === u.id) onSignedIn(); }, 0);
    } else if (u && event === 'TOKEN_REFRESHED' && Cloud.profile === undefined) {
      setTimeout(loadProfile, 0);
    } else if (!u) {
      Cloud.status = 'off';
      safeRender();
      if (event === 'INITIAL_SESSION' && typeof guestStart === 'function') {
        setTimeout(() => { if (!Cloud.user && Cloud.status === 'off') guestStart(); }, 600);
      }
    }
  }
  Cloud.sb.auth.onAuthStateChange(updateAuth);
  let sessionCheck;
  async function restoreCloudSession() {
    if (Cloud.status !== 'restoring') return;
    if (!sessionCheck) {
      sessionCheck = Cloud.sb.auth.getSession().then(({ data, error }) => {
        if (!error && Cloud.status === 'restoring') updateAuth('INITIAL_SESSION', data.session);
      }).catch(() => {}).finally(() => { sessionCheck = null; });
    }
    await sessionCheck;
  }
  window.addEventListener('online', async () => {
    await restoreCloudSession();
    loadProfile();
    if (Cloud.user && !Cloud.saveReady && Cloud.status !== 'conflict') checkCloudSave();
    else if (Cloud.dirty) cloudPush();
  });
  window.addEventListener('focus', restoreCloudSession);
  window.addEventListener('pageshow', event => { if (event.persisted) restoreCloudSession(); });
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) {
      restoreCloudSession();
      loadProfile();
      if (Cloud.user && !Cloud.saveReady && Cloud.status !== 'conflict') checkCloudSave();
      else cloudRefresh();
    }
  });
}

/* ---------- вход по коду из письма ---------- */
/* Шаг ввода кода помним 15 минут. Срок действия кода задаёт сервер. */
const LOGIN_KEY = 'lifegame.loginStep';
function rememberLoginStep(email) { try { localStorage.setItem(LOGIN_KEY, JSON.stringify({ email, t: Date.now() })); } catch (e) { } }
function forgetLoginStep() { try { localStorage.removeItem(LOGIN_KEY); } catch (e) { } }
function pendingLoginStep() {
  try {
    const s = JSON.parse(localStorage.getItem(LOGIN_KEY) || 'null');
    return s && s.email && Date.now() - s.t < 15 * 60 * 1000 ? s : null;
  } catch (e) { return null; }
}
async function cloudSendCode(email) {
  const { error } = await Cloud.sb.auth.signInWithOtp({ email, options: { shouldCreateUser: true, emailRedirectTo: location.origin + location.pathname } });
  if (error) throw error;
}
async function cloudVerify(email, token) {
  const { error } = await Cloud.sb.auth.verifyOtp({ email, token, type: 'email' });
  if (error) throw error;
}
async function cloudSignInPassword(email, password) {
  const { error } = await Cloud.sb.auth.signInWithPassword({ email, password });
  if (error) throw error;
}
async function cloudSetPassword(password, nonce) {
  const { error } = await Cloud.sb.auth.updateUser(nonce ? { password, nonce } : { password });
  if (error) throw error;
}
async function cloudSignOut() {
  if (Cloud.dirty) await cloudPush();
  const { error } = await Cloud.sb.auth.signOut({ scope: 'local' });
  if (error) throw error;
}

/* ---------- синхронизация ---------- */
const hasProgress = s => !!s.journey?.active || Object.values(s.days || {}).some(day => day?.light) ||
  (s.xp || 0) > 60 || Object.values(s.days || {}).some(day => day?.acts > 0) ||
  (s.events || []).some(event => event && ['quest', 'tracker', 'challenge', 'boss', 'will', 'nutrition', 'pushups'].includes(event.k));
const summary = s => ({ xp: s.xp || 0, level: levelInfo(s.xp || 0).level, name: (s.profile || {}).name || '' });

function loadProfile() {
  if (!Cloud.user) return;
  if (Cloud.profileRequest) return Cloud.profileRequest;
  const request = Cloud.sb.from('profiles').select('trial_until, premium_until').eq('id', Cloud.user.id).maybeSingle()
    .then(({ data, error }) => {
      if (Cloud.profileRequest !== request || error) return;
      const previous = Cloud.profile;
      Cloud.profile = data;
      if (previous === undefined || previous?.premium_until !== data?.premium_until || previous?.trial_until !== data?.trial_until) safeRender();
    })
    .finally(() => { if (Cloud.profileRequest === request) Cloud.profileRequest = null; });
  Cloud.profileRequest = request;
  return request;
}
async function cloudPull() {
  const { data, error } = await Cloud.sb.from('saves').select('data, updated_at').eq('user_id', Cloud.user.id).maybeSingle();
  if (error) throw error;
  return data;
}
async function cloudPush(retry = true) {
  if (!Cloud.user || !Cloud.saveReady || DEMO || Cloud.busy || !Cloud.dirty) return false;
  const userId = Cloud.user.id, account = Cloud.saveAccount, version = Cloud.saveVersion, revision = Cloud.saveRevision;
  Cloud.busy = true;
  const now = new Date().toISOString();
  try {
    const table = Cloud.sb.from('saves');
    const values = { data: S, updated_at: now };
    const sentIds = new Set(Cloud.pending?.ids);
    const sentWins = sentIds.size ? new Set(willWins().map(win => win.id)) : null;
    const request = version ? table.update(values).eq('user_id', userId).eq('updated_at', version)
      : table.insert({ user_id: userId, ...values });
    const { data, error } = await request.select('updated_at').maybeSingle();
    if (Cloud.saveAccount !== account) return false;
    if ((error && !version && error.code === '23505') || (!error && !data)) {
      Cloud.saveReady = false;
      Cloud.status = 'conflict';
      if (retry && Cloud.pending?.userId === userId) {
        setTimeout(() => {
          if (Cloud.saveAccount === account && Cloud.status === 'conflict') checkCloudSave(false);
        }, 0);
      }
      safeRender();
      return false;
    }
    if (error) throw error;
    Cloud.saveVersion = Cloud.lastSync = data.updated_at;
    Cloud.dirty = Cloud.saveRevision !== revision;
    if (!Cloud.dirty) Cloud.pending = null;
    else if (Cloud.pending && sentIds.size) {
      // Пока шёл запрос, игрок мог добавить новую победу или отменить отправленную.
      const current = new Set(willWins().map(win => win.id));
      Cloud.pending.ids = Cloud.pending.ids.filter(id => !sentIds.has(id) || current.has(id) !== sentWins.has(id));
    }
    Cloud.status = 'ok';
    cloudMeta();
    if (Cloud.dirty) schedulePush();
    return true;
  } catch (e) {
    if (Cloud.saveAccount === account) Cloud.status = 'error';
    console.warn('cloud push failed', e);
    return false;
  } finally { if (Cloud.saveAccount === account) Cloud.busy = false; }
}
/* вызывается после каждого локального сохранения */
function cloudSchedule(change, previous) {
  // Любая другая правка требует штатного выбора версий при конфликте.
  if (!Cloud.dirty && change && previous && Cloud.lastSync) {
    try {
      const userId = localStorage.getItem('lifegame.cloudUser');
      Cloud.pending = { userId, ids: [], hadProgress: hasProgress(JSON.parse(previous)) };
    } catch (e) { Cloud.pending = null; }
  }
  if (Cloud.pending && change?.willId) {
    if (!Cloud.pending.ids.includes(change.willId)) Cloud.pending.ids.push(change.willId);
  } else if (Cloud.pending && change?.rolloverDay && !Cloud.pending.day) {
    Cloud.pending.day = change.rolloverDay;
  } else Cloud.pending = null;
  Cloud.saveRevision++;
  Cloud.dirty = true; cloudMeta();
  schedulePush(change?.willId ? 250 : 2500);
}
function schedulePush(delay = 2500) {
  if (!Cloud.user || !Cloud.saveReady) return;
  clearTimeout(Cloud.pushTimer);
  Cloud.pushTimer = setTimeout(() => cloudPush(), delay);
}
function applyRemote(remote, pending = null) {
  safeCopy(JSON.stringify(S), 'перед загрузкой из облака');
  const next = migrate(remote.data);
  const merged = pending?.ids.length && mergeWillChanges(next, pending.ids);
  S = next;
  try { localStorage.setItem(STORE_KEY, JSON.stringify(S)); } catch (e) { }
  Cloud.saveVersion = Cloud.lastSync = remote.updated_at;
  Cloud.dirty = !!merged;
  Cloud.pending = merged ? { ...pending, day: null } : null;
  cloudMeta();
  rollover();
}
/* подтянуть изменения с другого устройства */
async function cloudRefresh() {
  if (!Cloud.user || !Cloud.saveReady || DEMO || Cloud.dirty || Date.now() - Cloud.lastPull < 30000) return;
  const account = Cloud.saveAccount, revision = Cloud.saveRevision;
  Cloud.lastPull = Date.now();
  try {
    const remote = await cloudPull();
    if (Cloud.saveAccount !== account || Cloud.dirty || Cloud.saveRevision !== revision) return;
    if (remote && new Date(remote.updated_at) > new Date(Cloud.lastSync || 0)) {
      applyRemote(remote);
      toast({ icon: 'refresh', title: 'Прогресс обновлён', text: 'Подтянуты изменения с другого устройства' });
      safeRender();
    }
  } catch (e) { console.warn('cloud refresh failed', e); }
}
async function onSignedIn() {
  const account = Cloud.saveAccount;
  safeRender();
  const profile = loadProfile();
  await checkCloudSave();
  await profile?.catch(() => {});
  if (Cloud.saveAccount !== account) return;
  if (typeof ensureDebts === 'function') { ensureDebts(); checkDebtHold(); }
  safeRender();
  if (typeof watchPayment === 'function') watchPayment();
  if (typeof trialNudge === 'function') trialNudge();
  if (typeof payAfterLogin === 'function') payAfterLogin();
}

function checkCloudSave(retry = true) {
  if (!Cloud.user || Cloud.saveReady || DEMO) return;
  if (Cloud.saveCheck) return Cloud.saveCheck;
  const account = Cloud.saveAccount;
  Cloud.saveCheck = resolveCloudSave(account, Cloud.user.id, retry).finally(() => {
    if (Cloud.saveAccount !== account) return;
    Cloud.saveCheck = null;
    Cloud.lastPull = Date.now();
    safeRender();
  });
  return Cloud.saveCheck;
}

async function resolveCloudSave(account, userId, retry) {
  try {
    Cloud.status = 'syncing';
    const remote = await cloudPull();
    if (Cloud.saveAccount !== account || DEMO) return;
    const linked = localStorage.getItem('lifegame.cloudUser');
    const sameVersion = linked === userId && remote?.updated_at === Cloud.lastSync;
    const pending = Cloud.dirty && linked === userId && Cloud.pending?.userId === userId &&
      (!Cloud.pending.day || Cloud.pending.day === today()) ? Cloud.pending : null;
    let upload = !remote || (sameVersion && Cloud.dirty);
    if (remote && !sameVersion && pending && (!pending.hadProgress || hasProgress(remote.data))) {
      applyRemote(remote, pending);
    } else if (remote && !hasProgress(S) && hasProgress(remote.data) && !pending?.ids.length) {
      applyRemote(remote);
      upload = false;
    } else if (remote && !sameVersion) {
      if (hasProgress(S) && (!hasProgress(remote.data) || linked !== userId || Cloud.dirty)) {
        const choice = await chooseVersion(remote);
        if (Cloud.saveAccount !== account) return;
        if (!choice) { Cloud.status = 'conflict'; return; }
        upload = choice === 'local';
        Cloud.pending = null;
        if (upload) safeCopy(JSON.stringify(remote.data), 'облачная версия, заменена версией с устройства');
      }
      if (!upload) applyRemote(remote);
    }
    Cloud.saveVersion = remote?.updated_at ?? null;
    Cloud.saveReady = true;
    localStorage.setItem('lifegame.cloudUser', userId);
    Cloud.status = 'ok';
    if (upload) Cloud.dirty = true;
    if (Cloud.dirty) {
      cloudMeta();
      await cloudPush(retry);
    }
  } catch (e) {
    if (Cloud.saveAccount === account) Cloud.status = 'error';
    console.warn('cloud sync failed', e);
  }
}
/* на устройстве и в облаке разный прогресс — пусть решает человек; другой вариант остаётся страховочной копией */
function chooseVersion(remote) {
  return new Promise(resolve => {
    const r = summary(remote.data), l = summary(S);
    const card = (k, title, s, when) => `<button class="card flat click" data-pick-ver="${k}" style="text-align:left;width:100%">
      <div class="label">${title}</div><div class="num num-m" style="margin:8px 0 6px">${fmtNum(s.xp)}<span class="u">XP</span></div>
      <div class="sub">Уровень ${s.level}${s.name ? ' · ' + esc(s.name) : ''}${when ? ' · ' + when : ''}</div></button>`;
    const m = openModal(`${modalHead('Какой прогресс оставить?', 'В аккаунте уже есть сохранение. Второй вариант не пропадёт — он останется страховочной копией в настройках.')}
      <div class="grid g2">${card('cloud', 'Из облака', r, new Date(remote.updated_at).toLocaleDateString('ru-RU', { day: 'numeric', month: 'long' }))}${card('local', 'На этом устройстве', l, '')}</div>`,
      { onClose: () => resolve(null) });
    m.querySelectorAll('[data-pick-ver]').forEach(b => b.addEventListener('click', e => {
      e.stopPropagation(); closeModal(true);
      resolve(b.dataset.pickVer);
    }));
  });
}

/* ---------- подписка ---------- */
function premiumState() {
  if (!BILLING.paywall || (typeof DEMO !== 'undefined' && DEMO)) return { active: true, kind: 'open' };
  const p = Cloud.profile, now = Date.now();
  if (Cloud.status === 'restoring' || (Cloud.user && p === undefined)) return { active: false, kind: 'checking' };
  if (p && (p.premium_until === 'infinity' || (p.premium_until && new Date(p.premium_until) > now))) return { active: true, kind: 'premium', until: p.premium_until };
  if (p && p.trial_until && new Date(p.trial_until) > now) return { active: true, kind: 'trial', until: p.trial_until };
  return { active: false, kind: Cloud.user ? 'expired' : 'guest' };
}
const isPremium = () => premiumState().active;
function sectionUnlocked(id) {
  if (isPremium()) return true;
  return visibleSections().slice(0, FREE_SECTIONS).some(s => s.id === id);
}
function premiumGate() { if (isPremium()) return true; openPaywall(); return false; }
