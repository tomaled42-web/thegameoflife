// The browser never supplies a price to charge, a user ID, or a saved method ID.
const origins = ['https://thegameoflife.ru', 'https://www.thegameoflife.ru', 'https://tomaled42-web.github.io'];
const terms = 'monthly-349-v1';
const plans = { month: 349, year: 1490 };

export function paymentBody(order) {
  const amount = { value: Number(order.amount).toFixed(2), currency: 'RUB' };
  const description = 'Игра в жизнь+ · ' + (order.kind === 'renew' ? 'продление на месяц' :
    order.plan === 'year' ? 'доступ на 365 дней' : 'доступ на месяц');
  const data = {
    amount, capture: true, description,
    metadata: { order_id: order.id, user_id: order.uid, plan: order.plan },
  };
  if (order.kind === 'renew') {
    if (!order.method || order.amount !== 349 || order.plan !== 'month') throw Error('bad_renewal');
    data.payment_method_id = order.method;
  } else {
    data.confirmation = { type: 'redirect', return_url: origins[0] + '/?paid=1#/settings' };
    data.save_payment_method = order.kind === 'first';
  }
  if (order.email) data.receipt = {
    customer: { email: order.email },
    items: [{ description, quantity: '1.00', amount, vat_code: 1, payment_mode: 'full_payment', payment_subject: 'service' }],
  };
  return data;
}

// Only the result of a server-side call to YooKassa is authoritative.
function verified(pay, config, order, expectedId) {
  const meta = pay.metadata || {};
  if (!pay.id || (expectedId && pay.id !== expectedId) || pay.test !== config.test ||
      (pay.recipient?.account_id && pay.recipient.account_id !== config.shop) ||
      !meta.user_id || !['month', 'year'].includes(meta.plan) || pay.amount?.currency !== 'RUB' ||
      !/^\d+\.\d{2}$/.test(pay.amount.value) || (order && (order.uid !== meta.user_id ||
      order.id !== meta.order_id || order.plan !== meta.plan || Number(pay.amount.value) !== order.amount))) {
    throw Error('provider_mismatch');
  }
  return {
    id: pay.id, test: pay.test, uid: meta.user_id, plan: meta.plan, order_id: meta.order_id || null,
    amount: pay.amount.value, currency: pay.amount.currency, status: pay.status, paid: pay.paid === true,
    saved: pay.payment_method?.saved === true && ['bank_card','mir_pay'].includes(pay.payment_method.type),
    method: pay.payment_method?.id || null,
  };
}

export function billingHandler(route, { env, rpc, getUser, request = fetch }) {
  const secret = env('YOOKASSA_SECRET_KEY');
  const shop = env('YOOKASSA_SHOP_ID');
  const mode = secret?.startsWith('test_') ? 'test' : secret?.startsWith('live_') ? 'live' : null;
  const config = { test: mode === 'test', shop };
  const enabled = () => mode && mode === env('BILLING_349_MODE');
  const workerReady = async (token = null) => enabled() && mode === env('BILLING_RENEW_MODE')
    && (await rpc('billing_worker_ok', { p_token: token })) === true;

  async function provider(id, order) {
    const headers = { Authorization: 'Basic ' + btoa(shop + ':' + secret), 'Content-Type': 'application/json' };
    if (!id) headers['Idempotence-Key'] = order.id;
    const r = await request('https://api.yookassa.ru/v3/payments' + (id ? '/' + encodeURIComponent(id) : ''), {
      headers, method: id ? 'GET' : 'POST', signal: AbortSignal.timeout(15000), redirect: 'error',
      body: id ? undefined : JSON.stringify(paymentBody(order)),
    });
    if (!r.ok) throw Error('provider_http_' + r.status);
    return r.json();
  }

  async function processUser(uid, plan = null, auto = false) {
    const order = await rpc('billing_reserve', {
      p_uid: uid, p_plan: plan, p_auto: auto, p_terms: auto ? terms : null,
      p_test: config.test, p_receipt: env('YOOKASSA_RECEIPT') === '1',
    });
    if (!order || order.error) return order;
    const pay = await provider(order.pay_id, order);
    const status = await rpc('billing_apply', { p: verified(pay, config, order, order.pay_id) });
    if (status === 'unknown') throw Error('missing_order');
    if (!plan) return { status };
    if (status === 'succeeded') return { status, id: pay.id };
    if (status !== 'pending') return { error: 'payment_canceled' };
    const url = pay.confirmation?.confirmation_url;
    if (!url || new URL(url).protocol !== 'https:') return { error: 'payment_pending' };
    return { id: pay.id, url };
  }

  return async req => {
    const origin = req.headers.get('origin') || '';
    const headers = { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' };
    const respond = (data, status = 200) => new Response(JSON.stringify(data), { status, headers });
    if (route === 'create-payment') {
      if (origin && !origins.includes(origin)) return respond({ error: 'origin' }, 403);
      Object.assign(headers, {
        'Access-Control-Allow-Origin': origin || origins[0], Vary: 'Origin',
        'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
        'Access-Control-Allow-Methods': 'POST, OPTIONS',
      });
      if (req.method === 'OPTIONS') return respond({});
    }
    if (req.method !== 'POST') return respond({}, 405);
    if (!shop || !mode) return respond({ error: 'payments_not_configured' }, 503);
    try {
      if (route === 'yookassa-webhook') {
        const note = await req.json().catch(() => null);
        const id = note?.object?.id;
        if (!['payment.succeeded','payment.canceled'].includes(note?.event) ||
            typeof id !== 'string' || !/^[a-zA-Z0-9_-]{1,64}$/.test(id)) return respond({ ignored: true });
        const pay = await provider(id);
        if (!pay.metadata?.user_id || !pay.metadata?.plan) return respond({ ignored: true });
        const status = await rpc('billing_apply', { p: verified(pay, config, null, id) });
        // Retry transient failures or a notification racing a legacy insert.
        return respond({ ok: true }, ['succeeded','canceled'].includes(status) ? 200 : 503);
      }
      if (route === 'renew-subscriptions') {
        const token = req.headers.get('x-renew-token') || '';
        if (token.length < 32 || token.length > 128 || !await workerReady(token))
          return respond({ error: 'forbidden' }, 403);
        if (req.headers.get('x-renew-check') === '1') {
          const ping = await request('https://api.yookassa.ru/v3/me', {
            headers: { Authorization: 'Basic ' + btoa(shop + ':' + secret) },
            signal: AbortSignal.timeout(10000), redirect: 'error',
          });
          if (!ping.ok) return respond({ ready: false }, 503);
          const info = await ping.json();
          const ready = String(info.account_id) === shop && info.test === config.test && info.status === 'enabled';
          return respond({ ready, test: config.test }, ready ? 200 : 503);
        }
        const users = await rpc('billing_due', { p_test: config.test });
        let failures = 0;
        for (let i = 0; i < users.length; i += 5) {
          const batch = await Promise.allSettled(users.slice(i,i+5).map(uid => processUser(uid)));
          failures += batch.filter(r => r.status === 'rejected' || r.value?.error).length;
        }
        return respond({ checked: users.length, failures }, failures ? 503 : 200);
      }
      if (route !== 'create-payment' || !enabled()) return respond({ error: 'payments_not_configured' }, 503);
      const bearer = req.headers.get('Authorization') || '';
      const user = bearer.startsWith('Bearer ') && await getUser(bearer.slice(7));
      if (!user?.id) return respond({ error: 'not_authenticated' }, 401);
      const body = await req.json().catch(() => null);
      if (!body || !['month','year'].includes(body.plan) || body.price !== plans[body.plan] ||
          typeof body.auto !== 'boolean' || (body.auto && (body.plan !== 'month' || body.terms !== terms)))
        return respond({ error: 'refresh_offer' }, 409);
      if (body.auto && !await workerReady()) return respond({ error: 'auto_unavailable' }, 503);
      const result = await processUser(user.id, body.plan, body.auto);
      return respond(result, result.error ? 409 : 200);
    } catch (e) {
      // Do not log request bodies, tokens, receipts or provider responses.
      console.error(route, /^provider_http_\d+$/.test(e?.message) ? e.message : 'billing_error');
      return respond({ error: 'billing_error' }, 503);
    }
  };
}
