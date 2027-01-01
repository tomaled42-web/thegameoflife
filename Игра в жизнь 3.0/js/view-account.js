/* Аккаунт: вход по коду, подписка, замки на платных функциях */
'use strict';

/* ---------- вход ---------- */
const LOGIN_EMAIL_KEY = 'lifegame.loginEmail';
let loginEmail = '';
try { loginEmail = localStorage.getItem(LOGIN_EMAIL_KEY) || ''; } catch (e) { }
INPUTS.loginAddress = el => { loginEmail = el.value; };
function rememberLoginEmail(email) {
  loginEmail = email.trim().toLowerCase();
  try { localStorage.setItem(LOGIN_EMAIL_KEY, loginEmail); } catch (e) { }
}
function loginFeedback(form, text = '') {
  const message = form.querySelector('[data-login-feedback]');
  message.textContent = text;
  message.hidden = !text;
}
function authErrorText(error, fallback) {
  const { code, status, name, message = '' } = error || {};
  if (code === 'over_email_send_rate_limit') return 'Достигнут лимит писем. Подожди и попробуй позже.';
  if (status === 429 || /rate limit|after \d+ seconds/i.test(message)) return 'Слишком много попыток. Подожди минуту и попробуй снова.';
  if (navigator.onLine === false || name === 'AuthRetryableFetchError' || /load failed|failed to fetch|network error/i.test(message)) {
    return 'Не удалось связаться с сервером входа. Попробуй ещё раз или переключись между LTE и Wi-Fi.';
  }
  if (code === 'otp_expired') return 'Код устарел или уже использован. Запроси новый и введи код из последнего письма.';
  if (code === 'email_not_confirmed') return 'Подтверди почту. Для этого войди по коду из письма.';
  if (code === 'weak_password' || name === 'AuthWeakPasswordError') return 'Выбери более надёжный пароль.';
  return fallback;
}
const AUTH_FEEDBACK = '<p class="sub" data-login-feedback role="alert" hidden></p>';
function loginEmailField() {
  return `<label class="field"><span>Почта</span><input class="input" type="email" name="email" value="${esc(loginEmail)}" placeholder="you@mail.ru" autocomplete="username" autocapitalize="off" spellcheck="false" data-input="loginAddress" required autofocus></label>`;
}
function openLogin(sub = 'Прогресс будет храниться в облаке и не потеряется при смене телефона.') {
  if (!Cloud.sb) { toast({ icon: 'alert', title: 'Облако недоступно', text: 'Проверь интернет и попробуй ещё раз' }); return; }
  forgetLoginStep();
  openModal(`${modalHead('Вход', sub)}
    <form data-form="loginEmail" class="stack">
      ${loginEmailField()}
      <button class="btn primary block">Получить код</button>
      ${AUTH_FEEDBACK}
      <div class="sub">Пароль не нужен: пришлём код из 6 цифр. Если аккаунта ещё нет — он создастся.</div>
      <div class="row" style="justify-content:center"><button type="button" class="btn ghost sm" data-act="loginPass">Войти по паролю</button></div>
    </form>`);
}
ACTIONS.login = () => { openLogin(); return false; };
ACTIONS.loginPass = () => {
  openModal(`${modalHead('Вход по паролю', 'Если пароля нет — войди по коду из письма.')}
    <form data-form="loginPass" class="stack">
      ${loginEmailField()}
      <label class="field"><span>Пароль</span><input class="input" type="password" name="password" autocomplete="current-password" required></label>
      <button class="btn primary block">Войти</button>
      ${AUTH_FEEDBACK}
      <div class="row" style="justify-content:center"><button type="button" class="btn ghost sm" data-act="login">Войти по коду</button></div>
    </form>`);
  return false;
};
FORMS.loginPass = async (d, form) => {
  rememberLoginEmail(d.email);
  const btn = form.querySelector('button.primary');
  if (btn.disabled) return false;
  btn.disabled = true; btn.textContent = 'Проверяем…'; loginFeedback(form);
  try {
    await cloudSignInPassword(loginEmail, d.password);
    if (form.closest('#modal')) closeModal(true);
    toast({ icon: 'check', title: 'Готово, ты в аккаунте', text: 'Прогресс сохраняется в облаке' });
  } catch (e) {
    btn.disabled = false; btn.textContent = 'Войти';
    loginFeedback(form, authErrorText(e, 'Проверь почту и пароль или войди по коду.'));
  }
  return false;
};
FORMS.loginEmail = async (d, form) => {
  rememberLoginEmail(d.email);
  const email = loginEmail, btn = form.querySelector('button');
  if (btn.disabled) return false;
  btn.disabled = true; btn.textContent = 'Отправляем…'; loginFeedback(form);
  try { await cloudSendCode(email); }
  catch (e) {
    btn.disabled = false; btn.textContent = 'Получить код';
    loginFeedback(form, authErrorText(e, 'Не удалось отправить код. Проверь адрес и попробуй позже.'));
    return false;
  }
  rememberLoginStep(email);
  if (form.closest('#modal')) { loginEmail = email; showCodeStep(); }
  return false;
};
/* вызывается при запуске, если пользователь ещё не вошёл, но недавно запросил код */
function resumeLogin() {
  const s = pendingLoginStep();
  if (!s || Cloud.user) return;
  loginEmail = s.email;
  showCodeStep();
}
let resendTimer = null;
let resendUntil = 0;
function showCodeStep() {
  openModal(`${modalHead('Код из письма', `Отправили код на ${esc(loginEmail)}. Письмо может прийти в «Спам». Можно спокойно перейти в почту — это окно дождётся.`)}
    <form data-form="loginCode" class="stack">
      <input type="hidden" name="email" value="${esc(loginEmail)}">
      <input class="input" name="code" aria-label="Код из письма" inputmode="numeric" autocomplete="one-time-code" maxlength="10" placeholder="000000" required autofocus data-input="codeInput" style="text-align:center;font-size:26px;letter-spacing:.3em;height:60px">
      <button class="btn primary block">Войти</button>
      ${AUTH_FEEDBACK}
      <div class="row" style="justify-content:space-between">
        <button type="button" class="btn ghost sm" data-act="login">Другая почта</button>
        <button type="button" class="btn ghost sm" data-act="resendCode" id="resendBtn" disabled>Отправить снова</button>
      </div>
    </form>`);
  resendUntil = (pendingLoginStep()?.t ?? Date.now()) + 60000;
  const tick = () => {
    const b = document.getElementById('resendBtn'); if (!b) { clearInterval(resendTimer); return; }
    const left = Math.max(0, Math.ceil((resendUntil - Date.now()) / 1000));
    if (left > 0) { b.textContent = `Отправить снова · ${left} с`; b.disabled = true; }
    else { b.textContent = 'Отправить снова'; b.disabled = false; clearInterval(resendTimer); }
  };
  clearInterval(resendTimer); tick(); resendTimer = setInterval(tick, 1000);
  setTimeout(() => { const f = document.querySelector('[name=code]'); if (f) f.focus(); }, 80);
}
/* код вставлен или набран целиком — входим без лишнего нажатия */
INPUTS.codeInput = el => {
  const digits = el.value.replace(/\D/g, '');
  if (digits.length >= 6 && digits.length <= 8 && !el.dataset.sent) {
    el.dataset.sent = '1';
    setTimeout(() => { const f = el.closest('#modal form'); if (f && !f.querySelector('button.primary').disabled) f.requestSubmit(); delete el.dataset.sent; }, 150);
  }
};
ACTIONS.resendCode = async btn => {
  const form = btn.closest('form'), email = form.elements.email.value;
  if (btn.disabled || Date.now() < resendUntil) return false;
  btn.disabled = true; btn.textContent = 'Отправляем…'; loginFeedback(form);
  try {
    await cloudSendCode(email);
    rememberLoginStep(email);
    if (form.closest('#modal')) { loginEmail = email; showCodeStep(); }
  } catch (e) {
    btn.disabled = false; btn.textContent = 'Отправить снова';
    loginFeedback(form, authErrorText(e, 'Не удалось отправить новый код. Попробуй позже.'));
  }
  return false;
};
FORMS.loginCode = async (d, form) => {
  const btn = form.querySelector('button');
  if (btn.disabled) return false;
  const code = d.code.replace(/\D/g, '');
  if (code.length < 6 || code.length > 8) { loginFeedback(form, 'Введи код целиком.'); return false; }
  btn.disabled = true; btn.textContent = 'Проверяем…'; loginFeedback(form);
  try {
    await cloudVerify(d.email, code);
    if (form.closest('#modal')) closeModal(true);
    toast({ icon: 'check', title: 'Готово, ты в аккаунте', text: 'Прогресс сохраняется в облаке' });
  } catch (e) {
    btn.disabled = false; btn.textContent = 'Войти';
    loginFeedback(form, authErrorText(e, 'Код не подошёл. Проверь цифры или запроси новый.'));
  }
  return false;
};

ACTIONS.setAccountPassword = () => {
  const user = Cloud.user;
  if (!user?.email || DEMO) return false;
  openModal(`${modalHead('Пароль для входа', 'С этим паролем можно входить в тот же аккаунт на телефоне.')}
    <form data-form="setAccountPassword" data-account="${esc(user.id)}" class="stack">
      <label class="field"><span>Почта</span><input class="input" type="email" name="email" readonly autocomplete="username" value="${esc(user.email)}"></label>
      <label class="field"><span>Новый пароль</span><input class="input" type="password" name="password" autocomplete="new-password" minlength="8" required autofocus></label>
      <label class="field hide" data-account-nonce><span>Код подтверждения из письма</span><input class="input" name="nonce" inputmode="numeric" autocomplete="one-time-code" maxlength="10"></label>
      ${AUTH_FEEDBACK}
      <button class="btn primary block">Сохранить пароль</button>
    </form>`);
  return false;
};
FORMS.setAccountPassword = async (d, form) => {
  if (!Cloud.user || Cloud.user.id !== form.dataset.account || DEMO) return false;
  const btn = form.querySelector('button.primary');
  if (btn.disabled) return false;
  btn.disabled = true; loginFeedback(form);
  try {
    await cloudSetPassword(d.password, d.nonce?.replace(/\D/g, ''));
    if (form.closest('#modal') && Cloud.user?.id === form.dataset.account) {
      form.reset();
      closeModal(true);
      toast({ icon: 'check', title: 'Пароль сохранён', text: 'Теперь можно войти по паролю.' });
    }
  } catch (e) {
    const field = form.querySelector('[data-account-nonce]');
    if (e.code === 'reauthentication_needed' && field.classList.contains('hide') && form.closest('#modal') && Cloud.user?.id === form.dataset.account) {
      try {
        const { error } = await Cloud.sb.auth.reauthenticate();
        if (error) throw error;
        if (!form.closest('#modal')) return false;
        field.classList.remove('hide');
        form.elements.nonce.required = true;
        form.elements.nonce.focus();
        loginFeedback(form, 'Отправили код для подтверждения смены пароля.');
      } catch (sendError) {
        loginFeedback(form, authErrorText(sendError, 'Не удалось отправить код подтверждения. Попробуй позже.'));
      }
    } else {
      const help = e.code === 'reauthentication_not_valid' || e.code === 'reauthentication_needed'
        ? 'Проверь код. Если он устарел, открой эту форму заново и запроси новый.'
        : 'Не удалось сохранить пароль. Попробуй ещё раз.';
      loginFeedback(form, authErrorText(e, help));
    }
  } finally { btn.disabled = false; }
  return false;
};

ACTIONS.logout = async () => {
  if (!await confirmDialog({ title: 'Выйти из аккаунта?', text: 'Прогресс останется в облаке. На этом устройстве он тоже сохранится, пока не войдёшь в другой аккаунт.', ok: 'Выйти' })) return false;
  try {
    await cloudSignOut();
    toast({ icon: 'check', title: 'Ты вышел из аккаунта' });
  } catch (e) {
    toast({ icon: 'alert', title: 'Не удалось выйти', text: 'Проверь интернет и попробуй ещё раз' });
  }
};

/* ---------- подписка ---------- */
let payPlan = 'month';
let paying = false;
const PREMIUM_FEATURES = [
  ['swords', 'Битвы с боссами', 'Большие цели превращаются в битвы'],
  ['grid', 'Все разделы без ограничений', `Бесплатно — ${FREE_SECTIONS} на выбор`],
  ['chart', 'Полная статистика', 'Полгода, год и рост характеристик'],
  ['refresh', 'Облако на всех устройствах', 'Телефон и компьютер синхронизируются'],
  ['camera', 'Фото «до» и «после»', 'Видны только тебе'],
];
/* карточки тарифов: выбор переключается на месте, без перерисовки окна */
function plansHtml() {
  const save = Math.round((1 - PRICES.year / (PRICES.month * 12)) * 100);
  const plan = (id, title, price, note, badge) => `<button type="button" aria-pressed="${payPlan === id}" class="card flat click plan ${payPlan === id ? 'on' : ''}" data-act="payPlan" data-v="${id}">
    <div class="row between"><b>${title}</b>${badge ? `<span class="delta up">${badge}</span>` : ''}</div>
    <div class="num num-m" style="margin:10px 0 4px">${fmtNum(price)} ₽</div><div class="sub">${note}</div></button>`;
  return `<div class="grid g2 keep mb">${plan('year', 'Год', PRICES.year, `≈${fmtNum(Math.round(PRICES.year / 12))} ₽ в месяц`, '−' + save + '%')}${plan('month', 'Месяц', PRICES.month, '1 календарный месяц', '')}</div>`;
}
const priceTag = () => `<span data-price>${fmtNum(PRICES[payPlan])} ₽</span>`;
const ACCESS_CHECK_TEXT = 'Проверяем доступ. Если нет связи, проверка продолжится, когда интернет вернётся.';
function paywallAvailable(st = premiumState()) {
  if (st.kind === 'checking') {
    toast({ icon: 'clock', title: 'Проверяем доступ', text: 'Проверь интернет и попробуй ещё раз' });
    return false;
  }
  return st.kind !== 'premium' && st.kind !== 'open';
}
function openPaywall(reason = '') {
  const st = premiumState();
  if (!paywallAvailable(st)) return;
  const cta = !Cloud.user ? `<button class="btn primary block" data-act="payLogin">${icon('user', 16)} Войти и получить 7 дней бесплатно</button>`
    : `<button class="btn primary block" data-act="payStart">${icon('sparkle', 16)} Оформить за ${priceTag()}</button>`;
  openModal(`<div style="text-align:center;margin-bottom:18px">
      <div class="brand-mark" style="width:56px;height:56px;border-radius:18px;margin:0 auto 14px">${icon('crown', 26)}</div>
      <h2 style="margin:0;font-family:var(--font-d);font-weight:500;font-size:26px;letter-spacing:-.02em">Игра в жизнь+</h2>
      <p class="muted" style="margin:8px auto 0;max-width:360px">${reason || 'Открой всю игру: боссов, все разделы и полную статистику.'}</p>
    </div>
    <details class="billing-benefits mb"><summary>Что входит в подписку</summary>
      <div class="list mb">${PREMIUM_FEATURES.map(([ic, t, s]) => `<div class="li">${icon(ic, 18)}<div class="grow"><b>${t}</b><small>${s}</small></div>${icon('check', 16)}</div>`).join('')}</div>
    </details>
    ${plansHtml()}
    ${Cloud.user ? `<div data-billing class="mb">
      <label class="renew-choice ${payPlan === 'month' ? '' : 'hide'}">
        <input type="checkbox" data-renew data-change="renewChoice">
        <span><b>Продлевать за 349 ₽ в месяц</b>
          <small>Разрешаю ЮKassa сохранить карту и списывать 349 ₽ каждый месяц до отмены. Первое продление через месяц. Оплата картой или Mir Pay. Отключить можно в настройках.</small></span>
      </label>
      <div class="sub" data-billing-summary aria-live="polite">Разовая оплата. Автопродление выключено.</div>
    </div>` : ''}
    ${cta}
    <div class="sub" style="text-align:center;margin-top:12px">${st.kind === 'expired' ? 'Весь твой прогресс сохранён.<br>' : ''}Оплачивая, вы принимаете <a href="legal/offer.html" target="_blank" rel="noopener">оферту</a> и <a href="legal/privacy.html" target="_blank" rel="noopener">политику конфиденциальности</a>.</div>
    <div class="row" style="justify-content:center;margin-top:8px"><button class="btn ghost sm" data-act="closeModal">Не сейчас</button></div>`);
}
ACTIONS.paywall = () => { openPaywall(); return false; };
ACTIONS.payPlan = el => {
  if (paying) return false;
  payPlan = el.dataset.v;
  const box = el.closest('.modal') || document;
  const consent = box.querySelector('[data-renew]');
  if (consent) {
    consent.checked = false;
    consent.closest('label').classList.toggle('hide', payPlan !== 'month');
    INPUTS.renewChoice(consent);
  }
  box.querySelectorAll('.plan[data-act="payPlan"]').forEach(b => { b.classList.toggle('on', b === el); b.setAttribute('aria-pressed', String(b === el)); });
  box.querySelectorAll('[data-price]').forEach(s => { s.textContent = `${fmtNum(PRICES[payPlan])} ₽`; s.animate([{ opacity: 0, transform: 'translateY(4px)' }, { opacity: 1, transform: 'none' }], { duration: 260, easing: 'ease-out' }); });
  return false;
};
INPUTS.renewChoice = el => {
  el.closest('[data-billing]').querySelector('[data-billing-summary]').textContent = el.checked
    ? 'Сегодня 349 ₽, затем 349 ₽ ежемесячно до отмены.'
    : 'Разовая оплата. Автопродление выключено.';
  return false;
};
/* ---------- предложение для новичков: пробный период и что будет после ---------- */
function showWelcomeOffer() {
  if (!paywallAvailable()) { closeModal(true); return; }
  S.offerSeen = true; saveState();
  const step = (ic, t, s, on) => `<div class="tl-step ${on ? 'on' : ''}"><span class="tl-dot">${icon(ic, 14)}</span><div><b>${t}</b><small>${s}</small></div></div>`;
  openModal(`<div style="text-align:center;margin-bottom:18px">
      <div class="brand-mark" style="width:56px;height:56px;border-radius:18px;margin:0 auto 14px">${icon('crown', 26)}</div>
      <div class="eyebrow">Игра в жизнь+</div>
      <h2 style="margin:6px 0 0;font-family:var(--font-d);font-weight:500;font-size:26px;letter-spacing:-.02em">7 дней всё открыто бесплатно</h2>
      <p class="muted" style="margin:8px auto 0;max-width:360px">Попробуй полную игру. Карта не нужна — ничего не спишется само.</p>
    </div>
    <div class="tl mb">
      ${step('sparkle', 'Сегодня', 'Битвы с боссами, все разделы, полная статистика', true)}
      ${step('bell', 'За 2 дня до конца', 'Напомним, сколько осталось')}
      ${step('shield', 'Через 7 дней', `Бесплатная версия: ${FREE_SECTIONS} раздела, задания и уровни. Прогресс сохранится`)}
    </div>
    ${plansHtml()}
    ${Cloud.user ? '' : `<button class="btn primary block" data-act="offerTrial">${icon('sparkle', 16)} Начать 7 дней бесплатно</button>`}
    <button class="btn ${Cloud.user ? 'primary' : ''} block" style="margin-top:8px" data-act="offerPayNow">${icon('crown', 16)} К оплате · ${priceTag()}</button>
    <button class="btn ghost block" style="margin-top:8px" data-act="offerFree">Продолжить в бесплатной версии</button>
    <div class="sub" style="text-align:center;margin-top:10px">Для месячного тарифа можно включить автопродление при оплате.</div>`);
}
ACTIONS.offerTrial = () => { openLogin('Аккаунт нужен, чтобы включить 7 дней бесплатно и не потерять прогресс.'); return false; };
/* «оформить сразу»: без аккаунта сначала вход, а после него сама откроется оплата выбранного тарифа */
ACTIONS.offerPayNow = el => {
  if (Cloud.user) { openPaywall(); return false; }
  try { localStorage.setItem('lifegame.payAfterLogin', JSON.stringify({ plan: payPlan, t: Date.now() })); } catch (e) { }
  openLogin('Войди — сразу после входа откроется оплата.');
  return false;
};
function payAfterLogin() {
  let p = null;
  try { p = JSON.parse(localStorage.getItem('lifegame.payAfterLogin') || 'null'); localStorage.removeItem('lifegame.payAfterLogin'); } catch (e) { }
  if (!p || Date.now() - p.t > 30 * 60 * 1000 || premiumState().kind === 'premium') return;
  payPlan = p.plan === 'month' ? 'month' : 'year';
  openPaywall('Аккаунт готов — осталось оформить подписку.');
}
ACTIONS.offerFree = () => {
  closeModal();
  toast({ icon: 'check', title: 'Бесплатная версия', text: `Доступны ${FREE_SECTIONS} раздела, задания и уровни. Пробный период можно начать в любой момент.` });
  return false;
};
/* запуск без аккаунта: вернуть ввод кода, если человек ушёл за ним в почту, или один раз показать предложение */
function guestStart() {
  if (pendingLoginStep()) { resumeLogin(); return; }
  if (route.name === 'friends' && route.arg) return;
  if (BILLING.paywall && S.profile.name && !S.offerSeen && !$('#modal')) showWelcomeOffer();
}
/* за 2 дня до конца пробного периода — короткое напоминание, раз в день */
function trialNudge() {
  const st = premiumState(); if (st.kind !== 'trial') return;
  const left = Math.max(1, Math.ceil((new Date(st.until) - Date.now()) / 864e5));
  if (left > 2) return;
  try { if (localStorage.getItem('lifegame.trialNudge') === today()) return; localStorage.setItem('lifegame.trialNudge', today()); } catch (e) { }
  toast({ icon: 'crown', title: `Пробный период: ещё ${left} ${pDays(left)}`, text: 'Потом останется бесплатная версия. Подписку можно оформить в настройках.' });
}
ACTIONS.payLogin = () => { openLogin('Войди — и 7 дней всё будет открыто бесплатно.'); return false; };
ACTIONS.payStart = async el => {
  if (paying || !paywallAvailable() || DEMO) return false;
  const uid = Cloud.user?.id, plan = payPlan;
  if (!uid) { openLogin('Войди, чтобы оформить подписку.'); return false; }
  const input = el.closest('.modal').querySelector('[data-renew]');
  const auto = plan === 'month' && input?.checked === true;
  const original = el.innerHTML;
  paying = true;
  if (input) input.disabled = true;
  el.disabled = true; el.textContent = 'Открываем оплату…';
  const restore = () => {
    paying = false; el.disabled = false; el.innerHTML = original;
    if (input) input.disabled = false;
  };
  let leaving = false;
  try {
    const body = { plan, price: PRICES[plan], auto, terms: auto ? 'monthly-349-v1' : null };
    const { data, error } = await Cloud.sb.functions.invoke('create-payment', { body });
    if (uid !== Cloud.user?.id) return false;
    if (error || (!data?.url && data?.status !== 'succeeded')) throw error || new Error('no url');
    try {
      localStorage.setItem('lifegame.payPending', JSON.stringify({ uid, t: Date.now(), before: Cloud.profile?.premium_until, auto }));
    } catch (e) { }
    if (data.status === 'succeeded') {
      closeModal(); await watchPayment(); return false;
    }
    window.addEventListener('pageshow', restore, { once: true });
    location.href = data.url;
    leaving = true;
  } catch (e) {
    let code = '';
    try { code = (await e.context.json()).error; } catch (_) { }
    const errors = {
      already_active: 'Доступ уже оплачен. Обнови профиль.',
      refresh_offer: 'Условия изменились. Обнови приложение перед оплатой.',
      auto_unavailable: 'Автопродление пока недоступно. Для разовой оплаты сними галочку.',
      payment_pending: 'Другая оплата ещё обрабатывается. Проверь её в настройках.',
      payment_canceled: 'Предыдущий платёж отменён. Попробуй снова.',
      review: 'Проверяем прошлую оплату. Повторно платить не нужно. Напиши в поддержку.',
      payments_not_configured: 'Приём платежей временно недоступен.',
    };
    toast({ icon: 'alert', title: 'Не получилось открыть оплату', text: errors[code] || 'Проверь интернет и попробуй ещё раз' });
  } finally {
    if (!leaving) restore();
  }
  return false;
};

const billingDate = t => new Date(t).toLocaleString('ru-RU', {
  timeZone: 'Europe/Moscow', day:'numeric', month:'long', year:'numeric', hour:'2-digit', minute:'2-digit',
}) + ' МСК';
async function showBilling(cancel = false) {
  const uid = Cloud.user?.id;
  if (!uid || DEMO) return;
  const panel = openModal(modalHead('Автопродление', cancel ? 'Отключаем…' : 'Проверяем настройки…'));
  const waiting = panel.querySelector('.modal-h');
  try {
    const { data, error } = await Cloud.sb.rpc('my_billing', { p_cancel: cancel });
    if (uid !== Cloud.user?.id || !panel.isConnected || !panel.id || !panel.contains(waiting)) return;
    if (error || !data) throw error || new Error('no status');
    let text = {
      off: 'Автопродление выключено. Новых автоматических списаний не будет.',
      unbound: 'ЮKassa не сохранила способ оплаты. Доступ оплачен, автопродление выключено.',
      failed: 'Оплата не прошла. Автопродление остановлено. Можно оформить доступ заново.',
      active: '349 ₽ каждый месяц. Следующее списание ' + (data.next_due ? billingDate(data.next_due) : ''),
    }[data.state];
    if (data.pending === 'review') text = 'Уточняем результат платежа. Не плати повторно. Напиши на nick.ditski@yandex.ru.';
    else if (data.pending) text = 'Ожидаем результат платежа. ' + (data.can_cancel ? 'Можно запретить дальнейшие списания.' : 'Автопродление выключено.');
    if (cancel && !data.can_cancel) text = 'Автопродление отключено. Карта отвязана. Оплаченный доступ сохранён.' +
      (data.pending ? ' Уже отправленный платёж ещё может завершиться.' : '');
    openModal(modalHead('Автопродление', text) + (data.can_cancel
      ? '<p class="sub mb">При отвязке карты автопродление отключится. Оплаченный доступ сохранится до конца периода.</p><button class="btn block" data-act="confirmUnlink">Отвязать карту</button>'
      : '<button class="btn block" data-act="closeModal">Понятно</button>'));
    if (data.pending || cancel) loadProfile();
  } catch (_) {
    if (uid !== Cloud.user?.id || !panel.isConnected || !panel.id || !panel.contains(waiting)) return;
    openModal(modalHead('Не удалось проверить автопродление', 'Проверь соединение и повтори запрос. Для отказа от списаний также можно написать на nick.ditski@yandex.ru.') +
      '<button class="btn block" data-act="billingManage">Проверить ещё раз</button>');
  }
}
ACTIONS.billingManage = async () => { await showBilling(); return false; };
ACTIONS.confirmUnlink = () => {
  if (!Cloud.user || DEMO) return false;
  const panel = openModal(modalHead('Отвязать карту?', 'Автопродление отключится сразу. Новых списаний не будет. Уже отправленный платёж может завершиться. Оплаченный доступ сохранится.') +
    '<button class="btn primary block mb" data-act="cancelRenewal">Отвязать карту и отключить продление</button>' +
    '<button class="btn ghost block" data-act="billingManage">Отмена</button>');
  panel.querySelector('[data-act="cancelRenewal"]').dataset.owner = Cloud.user.id;
  return false;
};
ACTIONS.cancelRenewal = async el => {
  if (!Cloud.user || el.dataset.owner !== Cloud.user.id) { closeModal(); return false; }
  if (el.disabled) return false;
  el.disabled = true; await showBilling(true); return false;
};

/* возврат со страницы оплаты: ждём, пока сервер получит подтверждение от ЮKassa */
async function watchPayment() {
  let pending;
  try { pending = JSON.parse(localStorage.getItem('lifegame.payPending')); } catch (_) { }
  const uid = Cloud.user?.id;
  if (pending?.uid && pending.uid !== uid) return;
  const recent = Date.now() - Number(pending?.t || pending || 0) <= 30 * 60 * 1000;
  const fromPay = /[?&]paid=1/.test(location.search);
  if (!Cloud.user || (!fromPay && !recent)) return;
  if (fromPay) history.replaceState(null, '', location.pathname + location.hash);
  const before = new Date((pending?.uid && recent ? pending.before : Cloud.profile?.premium_until) || 0);
  toast({ icon: 'clock', title: 'Проверяем оплату…', text: 'Обычно это занимает несколько секунд' });
  for (let i = 0; i < 20; i++) {
    await new Promise(r => setTimeout(r, 3000));
    if (uid !== Cloud.user?.id) return;
    await loadProfile();
    if (uid !== Cloud.user?.id) return;
    const now = Cloud.profile && Cloud.profile.premium_until ? new Date(Cloud.profile.premium_until) : new Date(0);
    if (now > before) {
      localStorage.removeItem('lifegame.payPending');
      let detail = '';
      if (pending?.auto) {
        try {
          const { data } = await Cloud.sb.rpc('my_billing', { p_cancel: false });
          if (data) detail = data.state === 'active' ? ` Продление на 349 ₽ запланировано на ${billingDate(data.next_due)}.` : ' Автопродление не подключено.';
        } catch (_) { }
        if (uid !== Cloud.user?.id) return;
      }
      celebrate(`<div class="cel-badge">${icon('crown', 64)}</div><div class="eyebrow">Оплата прошла</div><h2>Игра в жизнь+</h2>
        <p>Доступ открыт до ${now.toLocaleDateString('ru-RU', { day: 'numeric', month: 'long', year: 'numeric' })}.${detail}</p>`, 'win');
      safeRender();
      return;
    }
  }
  toast({ icon: 'info', title: 'Оплата ещё обрабатывается', text: 'Доступ откроется сам. Если нет — напиши на nick.ditski@yandex.ru' });
}

/* экран-заглушка для закрытого раздела */
function lockedView(title, text, ic = 'crown') {
  const st = premiumState();
  return `<div class="page-h"><div><div class="eyebrow">${icon('crown', 14)} Игра в жизнь+</div><h1>${esc(title)}</h1><p>${text}</p></div></div>
    <div class="card glow" style="text-align:center;padding:48px 22px">
      <div class="brand-mark" style="width:72px;height:72px;border-radius:22px;margin:0 auto 18px">${icon(ic, 32)}</div>
      ${st.kind === 'checking'
        ? `<p class="muted">${ACCESS_CHECK_TEXT}</p>`
        : `<h2 style="margin:0 0 8px;font-family:var(--font-d);font-weight:500;font-size:22px">Доступно по подписке</h2>
          <p class="muted" style="max-width:380px;margin:0 auto 22px">${st.kind === 'guest' ? 'Войди в аккаунт — первые 7 дней всё открыто бесплатно.' : 'Оформи подписку, чтобы открыть этот раздел. Весь прогресс сохранён.'}</p>
          <button class="btn primary" data-act="paywall">${icon('sparkle', 16)} Открыть</button>`}
    </div>`;
}

/* карточка в настройках */
function accountCard() {
  const st = premiumState();
  const statusTxt = { ok: 'синхронизировано', syncing: 'синхронизация…', conflict: 'сверь сохранения', error: 'нет связи — сохраним позже', off: '', unavailable: 'облако недоступно' }[Cloud.status] || '';
  const subTxt = st.kind === 'checking' ? ACCESS_CHECK_TEXT : st.until === 'infinity' ? 'Бессрочный доступ'
    : st.kind === 'open' ? '' : st.kind === 'premium' ? `Подписка активна до ${new Date(st.until).toLocaleDateString('ru-RU', { day: 'numeric', month: 'long', year: 'numeric' })}`
    : st.kind === 'trial' ? `Пробный период до ${new Date(st.until).toLocaleDateString('ru-RU', { day: 'numeric', month: 'long' })}` : 'Бесплатная версия';
  return `<div class="card"><div class="card-h"><h3>${icon('user', 18)} Аккаунт</h3>${Cloud.user ? `<span class="delta ${Cloud.status === 'error' ? 'warn' : 'up'}">${statusTxt}</span>` : ''}</div>
    ${Cloud.user ? `<div class="li" style="padding-top:0"><div class="avatar" style="width:40px;height:40px">${esc((Cloud.user.email || '?')[0].toUpperCase())}</div>
        <div class="grow"><b>${esc(Cloud.user.email || '')}</b><small>${Cloud.lastSync ? 'последняя синхронизация: ' + new Date(Cloud.lastSync).toLocaleString('ru-RU', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : 'прогресс в облаке'}</small></div></div>
        ${subTxt ? `<div class="callout ${st.active ? 'acc' : ''} mt">${icon('crown', 16)}<div><b>${subTxt}</b>${st.kind === 'expired' || st.kind === 'trial' ? ' · <a href="#" data-act="paywall" style="text-decoration:underline">Оформить подписку</a>' : ''}</div></div>` : ''}
        ${!DEMO ? '<button class="btn sm mt" data-act="billingManage">Управление автопродлением</button>' : ''}
        <div class="row wrap mt"><button class="btn sm" data-act="syncNow">${icon('refresh', 14)} Синхронизировать</button>${Cloud.user.email && !DEMO ? '<button class="btn sm" data-act="setAccountPassword">Задать пароль</button>' : ''}<button class="btn sm ghost" data-act="logout">Выйти</button></div>`
      : Cloud.status === 'restoring' ? '<p class="muted">Восстанавливаем вход в аккаунт…</p>'
      : `<p class="muted" style="margin-top:0">Войди по почте — прогресс будет храниться в облаке, не пропадёт при смене телефона и синхронизируется с компьютером.</p>
        <button class="btn primary" data-act="login">${icon('user', 15)} Войти или создать аккаунт</button>
        <div class="sub mt">Фото «до/после» остаются только на устройстве и в облако не отправляются.</div>`}
    <div class="sub mt"><a href="legal/about.html" target="_blank" rel="noopener">О сервисе и тарифы</a> · <a href="legal/offer.html" target="_blank" rel="noopener">Оферта</a> · <a href="legal/privacy.html" target="_blank" rel="noopener">Конфиденциальность</a></div>
  </div>`;
}
ACTIONS.syncNow = async () => {
  if (Cloud.saveReady && Cloud.dirty) await cloudPush();
  if (!Cloud.saveReady) await checkCloudSave();
  else if (!Cloud.dirty) { Cloud.lastPull = 0; await cloudRefresh(); }
  if (Cloud.status === 'ok') toast({ icon: 'check', title: 'Синхронизировано' });
};
