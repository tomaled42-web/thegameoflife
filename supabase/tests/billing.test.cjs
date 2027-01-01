// Run with Node 22+ and @electric-sql/pglite. No network or real users.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { PGlite } = require('@electric-sql/pglite');
const { billingHandler } = require('../functions/_shared/billing.mjs');
const mig = fs.readFileSync(path.join(__dirname,'../migrations/20261228010000_monthly_billing.sql'),'utf8');
const readSchema = fs.readFileSync(path.join(__dirname,'../../Игра в жизнь 3.0/supabase/schema.sql'),'utf8');
const terms='monthly-349-v1';
const initial={plan:'month',price:349,auto:true,terms};
const uid=crypto.randomUUID(), other=crypto.randomUUID();
const setup = `
create role authenticated; create role anon; create role service_role;
create schema auth;
create table auth.users(id uuid primary key,email text);
create function auth.uid() returns uuid language sql as $$select nullif(current_setting('app.uid',true),'')::uuid$$;
${readSchema}
create table public.payments(
 id text primary key,user_id uuid not null references auth.users on delete cascade,
 plan text not null check (plan in ('month','year')),amount numeric not null,
 status text not null default 'pending',created_at timestamptz not null default now(),paid_at timestamptz
);
insert into auth.users values ('${uid}','test@example.invalid'),('${other}','second@example.invalid');
select set_config('app.uid','${uid}',false);
`;

test('YooKassa checkout, webhook, renewal and cancellation in isolated PostgreSQL',async t=>{
  const db=new PGlite();
  t.after(()=>db.close());
  await db.exec(setup);
  await db.exec(mig);
  const cronSecret='x'.repeat(40);
  const schedule=fs.readFileSync(path.join(__dirname,'../ops/schedule-renewals.sql'),'utf8');
  await db.exec(`
      create schema vault; create schema cron; create schema net;
      create table vault.decrypted_secrets(name text,decrypted_secret text);
      insert into vault.decrypted_secrets values ('life_project_ref',repeat('x',20)), ('life_renew_secret',repeat('x',40));
      create table cron.job(jobname text,active boolean,command text);
      create function cron.schedule(text,text,text) returns void language sql as $$insert into cron.job values ($1,true,$3)$$;
      create function net.http_post(url text,headers jsonb,body jsonb,timeout_milliseconds integer)
        returns text language sql as $$select $1$$;
    `);
  await db.exec(schedule);
  const sql=async(q,args=[])=> (await db.query(q,args)).rows;
  const one=async(q,args=[])=> (await sql(q,args))[0]?.v;
  const rpc=async(name,args)=>{
    const params=Object.keys(args).map((k,i)=>k+' => $'+(i+1)).join(',');
    const rows=await sql('select public.'+name+'('+params+') as v',Object.values(args));
    return name==='billing_due'?rows.map(r=>r.v):rows[0].v;
  };
  const self=(cancel=false)=>rpc('my_billing',{p_cancel:cancel});
  const premium=()=>one('select premium_until as v from profiles where id=$1',[uid]);
  const cfg={YOOKASSA_SHOP_ID:'stub',YOOKASSA_SECRET_KEY:'test_stub',BILLING_349_MODE:'test',
    BILLING_RENEW_MODE:'test',YOOKASSA_RECEIPT:'1'};
  const posts=new Map(), pays=new Map(), calls=[];
  let autoStatus='succeeded', drop=false;
  const deps={env:k=>cfg[k],rpc,getUser:async token=>token==='ok'?{id:uid}:null,
    request:async(url,params)=>{
      if(params.method==='GET') return Response.json(pays.get(url.split('/').pop()));
      const key=params.headers['Idempotence-Key'], order=JSON.parse(params.body);
      calls.push(key);
      assert.equal(key,order.metadata.order_id);
      assert.equal(order.metadata.user_id,uid);
      assert.equal(order.receipt.customer.email,'test@example.invalid');
      if(!posts.has(key)){
        posts.set(key,order);
        const status=order.payment_method_id?autoStatus:'pending';
        pays.set(key,{...order,id:key,test:true,paid:status==='succeeded',status,
          confirmation:{confirmation_url:'https://example.invalid/pay/'+key}});
      }else assert.deepEqual(order,posts.get(key));
      if(drop){drop=false; throw Error('simulated outage');}
      return Response.json(pays.get(key));
    }};
  const call=async(route,body={},token='ok')=>{
    const handler=billingHandler(route,deps);
    const res=await handler(new Request('https://example.invalid',{method:'POST',
      headers:{Authorization:'Bearer '+token, 'x-renew-token':token},body:JSON.stringify(body)}));
    return {status:res.status,...await res.json()};
  };
  const checkout=(body=initial)=>call('create-payment',body);
  const run=()=>call('renew-subscriptions',{},cronSecret);
  const hook=id=>call('yookassa-webhook',{event:'payment.succeeded',object:{id,paid:true}});
  const settle=async(id,saved=true)=>{
    Object.assign(pays.get(id),{status:'succeeded',paid:true,payment_method:{type:'bank_card',id:'test-method',saved}});
    return hook(id);
  };
  const expire=async()=>{
    await db.exec(`update profiles set premium_until=now()-interval '2 minutes' where id='${uid}';
      update life_billing.contracts set next_due=(select premium_until from profiles where id='${uid}') where state='active';`);
  };
  const reset=async()=>{
    await db.exec(`truncate life_billing.orders, life_billing.contracts, payments;
      update profiles set premium_until=null;`);
    posts.clear();calls.length=0;autoStatus='succeeded';
  };
  await t.test('one-off by default, verified account and price, explicit consent, worker locked', async()=>{
    assert.equal((await checkout({plan:'month'})).error,'refresh_offer');
    assert.equal((await checkout({...initial,price:199})).error,'refresh_offer');
    assert.equal((await checkout({...initial,terms:null})).error,'refresh_offer');
    assert.equal((await checkout({...initial,plan:'year',price:1490})).error,'refresh_offer');
    assert.equal((await call('create-payment',initial,'wrong')).status,401);
    assert.equal((await call('renew-subscriptions')).status,403);
    assert.equal((await call('renew-subscriptions',{},'z'.repeat(40))).status,403);
    await db.exec('update cron.job set active=false');
    assert.equal((await checkout()).error,'auto_unavailable');
    assert.equal((await run()).status,403);
    await db.exec('update cron.job set active=true');
    cfg.BILLING_RENEW_MODE='live';
    assert.equal((await checkout()).error,'auto_unavailable');
    assert.equal((await run()).status,403);
    cfg.BILLING_RENEW_MODE='test';
    assert.equal(posts.size,0);
    await db.exec('set role authenticated');
    await assert.rejects(sql('select * from life_billing.contracts'),/permission denied/);
    await assert.rejects(sql('select billing_due(true)'),/permission denied/);
    await assert.rejects(sql("select billing_worker_ok(null)"),/permission denied/);
    await assert.rejects(sql("select billing_apply('{}')"),/permission denied/);
    await assert.rejects(sql("select billing_reserve(null,null,false,null,true,false)"),/permission denied/);
    assert.equal((await self()).state,'off');
    await db.exec('reset role');
  });
  await t.test('concurrent checkouts and notifications grant one period, retry rolls back on access failure',async()=>{
    const [a,b]=await Promise.all([checkout(),checkout()]);
    assert.ok(a.id);assert.equal(a.id,b.id);assert.equal(posts.size,1);
    assert.equal(posts.get(a.id).amount.value,'349.00');
    assert.equal(posts.get(a.id).save_payment_method,true);
    assert.equal((await hook(a.id)).status,503); // forged success, provider still pending
    assert.equal(await premium(),null);
    const pay=pays.get(a.id);
    pay.amount.currency='EUR';assert.equal((await settle(a.id)).status,503);
    pay.amount.currency='RUB';pay.amount.value='199.00';assert.equal((await hook(a.id)).status,503);
    pay.amount.value='349.00';pay.test=false;assert.equal((await hook(a.id)).status,503);pay.test=true;
    assert.equal(await premium(),null);
    await db.exec("alter table profiles add constraint simulate_failure check(premium_until is null)");
    assert.equal((await hook(a.id)).status,503);
    assert.equal(await one('select status as v from payments'),'pending');
    await db.exec('alter table profiles drop constraint simulate_failure');
    assert.equal((await hook(a.id)).status,200);
    const end=await premium();assert.ok(end>Date.now()+27*864e5);
    assert.equal((await hook(a.id)).status,200);assert.deepEqual(await premium(),end);
    assert.equal((await self()).state,'active');assert.doesNotMatch(JSON.stringify(await self()),/test-method/);
    assert.equal((await checkout()).error,'already_active');
    assert.equal((await run()).checked,0);
  });
  await t.test('reconcile lost webhook, parallel worker invocations and late duplicate never grant twice',async()=>{
    await expire();
    await Promise.all([run(),run()]);
    assert.equal(posts.size,2);
    const [key,req]=Array.from(posts)[1];assert.equal(req.payment_method_id,'test-method');
    assert.equal(req.confirmation,undefined);assert.equal(req.amount.value,'349.00');
    const end=await premium();assert.ok(end>Date.now());
    await hook(key);assert.deepEqual(await premium(),end);
    assert.equal((await run()).checked,0);
    assert.equal((await self(true)).state,'off');
    assert.equal(await one('select method as v from life_billing.contracts'),null);
    await expire();await run();assert.equal(posts.size,2);
  });
  await t.test('single, annual, missing binding and canceled enrollment never renew',async()=>{
    for(const [input,saved,cancel] of [[{plan:'month',price:349,auto:false},true,false],
      [{plan:'year',price:1490,auto:false},true,false],[initial,false,false],[initial,true,true]]){
      await reset();const {id}=await checkout(input);
      assert.equal(posts.get(id).save_payment_method,input.auto);
      if(cancel)await self(true);
      await settle(id,saved);assert.equal((await self()).state,saved?'off':'unbound');
      assert.ok(await premium()>Date.now()+(input.plan==='year'?364:27)*864e5);
      await expire();await run();assert.equal(posts.size,1);
    }
  });
  await t.test('decline stops renewals, unknown outcomes retry same order only inside safe window',async()=>{
    await reset();await settle((await checkout()).id);await expire();autoStatus='canceled';
    await run();assert.equal((await self()).state,'failed');await run();assert.equal(posts.size,2);
    await reset();await settle((await checkout()).id);await expire();drop=true;
    assert.equal((await run()).failures,1);
    await db.exec("update life_billing.orders set next_check=now() where state='open'");
    await run();assert.equal(calls.at(-1),calls.at(-2));assert.equal(posts.size,2);
    assert.ok(await premium()>Date.now());
    await reset();await settle((await checkout()).id);await expire();drop=true;
    await run();await db.exec("update life_billing.orders set next_check=now(),created_at=now()-interval '25 hours' where state='open'");
    await run();assert.equal((await self()).pending,'review');assert.equal(calls.length,2);
  });
  await t.test('legacy 199 ₽ webhook, existing annual and lifetime accounts are never enrolled',async()=>{
    await reset();const id='legacy';
    await sql("insert into payments(id,user_id,plan,amount) values('legacy',$1,'month',199)",[uid]);
    pays.set(id,{id,metadata:{plan:'month',user_id:uid},test:true,amount:{value:'199.00',currency:'RUB'}});
    await settle(id);assert.ok(Math.abs((await premium())-Date.now()-30*864e5)<5000);
    assert.equal((await self()).state,'off');
    for(const date of ["now()+interval '1 year'","now()+interval '100 years'","'infinity'"]){
      await db.exec('update profiles set premium_until='+date);
      assert.equal((await checkout()).error,'already_active');await run();
    }
    assert.equal(posts.size,0);
  });
  await t.test('cancel during renewal prevents reactivation even if the provider later succeeds',async()=>{
    await reset();await settle((await checkout()).id);await expire();autoStatus='pending';
    await run();const id=calls.at(-1);await self(true);await settle(id);
    assert.equal((await self()).state,'off');assert.ok(await premium()>Date.now());
    await expire();await run();assert.equal(posts.size,2);
  });
  await t.test('a different account cannot see or cancel consent, an access grant stops the next charge',async()=>{
    await reset();await settle((await checkout()).id);
    await sql("select set_config('app.uid',$1,false)",[other]);
    assert.equal((await self(true)).state,'off');
    await sql("select set_config('app.uid',$1,false)",[uid]);
    assert.equal((await self()).state,'active');
    await expire();
    await db.exec("update profiles set premium_until='infinity'");
    await run();assert.equal(posts.size,1);assert.equal((await self()).state,'off');
  });
  await t.test('notification before create response, and polling after missed notification',async()=>{
    await reset();
    const order=await rpc('billing_reserve',{p_uid:uid,p_plan:'month',p_auto:true,p_terms:terms,p_test:true,p_receipt:false});
    const p={order_id:order.id,id:'webhook-first',uid,plan:'month',amount:'349.00',currency:'RUB',test:true,paid:true,
      method:'stored',saved:true,status:'succeeded'};
    assert.equal(await rpc('billing_apply',{p}),'succeeded');
    const end=await premium();
    assert.equal(await rpc('billing_apply',{p:{...p,paid:false,status:'pending'}}),'succeeded');
    assert.deepEqual(end,await premium());
    await reset();
    const {id}=await checkout();Object.assign(pays.get(id),{paid:true,status:'succeeded',payment_method:{type:'bank_card',id:'saved',saved:true}});
    await db.exec("update life_billing.orders set next_check=now()");
    assert.equal((await run()).checked,1);assert.equal(posts.size,1);
    assert.equal((await self()).state,'active');
    assert.equal(await one('select email as v from life_billing.orders'),null);
  });
  await t.test('no backbilling after prolonged outage and no rebilling after a change of access',async()=>{
    await reset();await settle((await checkout()).id);
    await db.exec(`update profiles set premium_until=now()-interval '2 days' where id='${uid}';
        update life_billing.contracts set next_due=(select premium_until from profiles where id='${uid}');`);
    await run();assert.equal(posts.size,1);assert.equal((await self()).state,'off');
  });
  await t.test('scheduler runs only with a due order and calls only the scoped worker',async()=>{
    await reset();

    const command=await one('select command as v from cron.job');
    assert.equal((await sql(command)).length,0);
    await settle((await checkout()).id);
    assert.equal((await sql(command)).length,0);
    await expire();
    assert.equal((await sql(command))[0].http_post,'https://'+'x'.repeat(20)+'.supabase.co/functions/v1/renew-subscriptions');
  });
  await t.test('only approved types can activate auto-renewal, even if an SBP method is saved',async()=>{
    for(const type of ['sbp','sberbank','mir_pay']){
      await reset();
      const {id}=await checkout();
      Object.assign(pays.get(id),{status:'succeeded',paid:true,payment_method:{type,id:'method',saved:true}});
      await hook(id);
      assert.equal((await self()).state,type==='mir_pay'?'active':'unbound');
      assert.ok(await premium()>Date.now());
      await expire();await run();assert.equal(posts.size,type==='mir_pay'?2:1);
    }
  });
  await t.test('calendar month clamps day without permanently changing the anchor',async()=>{
    assert.equal(await one("select life_billing.next_month('2028-01-31 13:15+03',31)='2028-02-29 13:15+03'::timestamptz as v"),true);
    assert.equal(await one("select life_billing.next_month('2027-02-28 13:15+03',31)='2027-03-31 13:15+03'::timestamptz as v"),true);
  });
});
