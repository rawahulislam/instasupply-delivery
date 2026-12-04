// Black-box attack test against a deployed project. Uses only what an outsider
// has: the public (anon) key that ships in the app, and the published test
// logins. Every check passes when the attack FAILS.
//   node --env-file=.env scripts/attack-test.mjs      (npm run test:attack)
//
// Creates a few unpaid orders and cancels them again. Never pays anything.
import { createClient } from '@supabase/supabase-js';
import { randomUUID } from 'node:crypto';

const url = process.env.EXPO_PUBLIC_SUPABASE_URL;
const anon = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY;
const password = process.env.TEST_USER_PASSWORD;
const domain = process.env.TEST_EMAIL_DOMAIN || 'instasupply.test';
if (!url || !anon || !password) {
  console.error('Needs EXPO_PUBLIC_SUPABASE_URL, EXPO_PUBLIC_SUPABASE_ANON_KEY and TEST_USER_PASSWORD.');
  process.exit(1);
}

let failures = 0;
const check = (ok, label) => {
  console.log(`${ok ? 'ok  ' : 'FAIL'}  ${label}`);
  if (!ok) failures++;
};
const client = () => createClient(url, anon, { auth: { persistSession: false, autoRefreshToken: false } });
const claimsOf = (jwt) => JSON.parse(Buffer.from(jwt.split('.')[1], 'base64url').toString());
const denied = (r) => Boolean(r.error) || (Array.isArray(r.data) && r.data.length === 0) || r.data == null;

async function fn(token, name, body, extraHeaders = {}) {
  const res = await fetch(`${url}/functions/v1/${name}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', apikey: anon, ...(token ? { authorization: `Bearer ${token}` } : {}), ...extraHeaders },
    body: typeof body === 'string' ? body : JSON.stringify(body),
  });
  return { status: res.status, body: await res.json().catch(() => ({})) };
}

async function fullSignIn(name, code) {
  const sb = client();
  const { error } = await sb.auth.signInWithPassword({ email: `${name}@${domain}`, password });
  if (error) throw new Error(`${name}: ${error.message}`);
  const { data: phone } = await sb.rpc('begin_phone_challenge');
  await sb.auth.signOut({ scope: 'local' });
  await sb.auth.signInWithOtp({ phone, options: { shouldCreateUser: false } });
  const { data, error: e2 } = await sb.auth.verifyOtp({ phone, token: code, type: 'sms' });
  if (e2) throw new Error(`${name} otp: ${e2.message}`);
  sb.token = data.session.access_token;
  sb.userId = data.user.id;
  return sb;
}

const TABLES = ['profiles', 'products', 'orders', 'order_items', 'deliveries', 'delivery_locations', 'delivery_route_points', 'payment_events'];
const RPCS = {
  advance_delivery: { p_delivery: randomUUID(), p_next: 'delivered' },
  report_location: { p_delivery: randomUUID(), p_lat: 43.6, p_lng: -79.3 },
  confirm_order_payment: { p_payment_intent: 'pi_fake' },
  begin_refund: { p_order: randomUUID() },
  assign_delivery: { p_order: randomUUID() },
  set_driver_availability: { p_available: true },
  expire_stale_orders: {},
  begin_phone_challenge: {},
};

try {
  // 1. Anonymous: the public key alone reads and runs nothing. -----------------
  const anonClient = client();
  for (const t of TABLES) check(denied(await anonClient.from(t).select('*').limit(1)), `anon cannot read ${t}`);
  for (const [name, args] of Object.entries(RPCS)) check(Boolean((await anonClient.rpc(name, args)).error), `anon cannot call ${name}()`);
  check(Boolean((await anonClient.schema('private').from('login_challenges').select('*')).error), 'private schema is not exposed');
  check(Boolean((await anonClient.from('orders').insert({ customer_id: randomUUID(), total_cents: 1 })).error), 'anon cannot insert orders');
  for (const f of ['create-order', 'cancel-order', 'driver-availability']) {
    check((await fn(null, f, {})).status === 401, `${f} rejects calls without a session`);
  }
  const gql = await fetch(`${url}/graphql/v1`, { method: 'POST', headers: { apikey: anon, 'content-type': 'application/json' }, body: JSON.stringify({ query: '{ __schema { types { name } } }' }) });
  const gqlText = await gql.text();
  check(!/"name":"(orders|profiles|deliveries)"/i.test(gqlText), 'GraphQL exposes no tables to anon');
  const { data: buckets } = await anonClient.storage.listBuckets();
  check(!buckets?.length, 'no storage buckets are listable');

  // 2. Forged and half-finished sessions. ---------------------------------------
  const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
  const forged = `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub: randomUUID(), role: 'authenticated', second_factor: true, app_role: 'driver', exp: 4102444800 })}.${'A'.repeat(43)}`;
  const forgedClient = createClient(url, anon, { global: { headers: { Authorization: `Bearer ${forged}` } }, auth: { persistSession: false } });
  check(denied(await forgedClient.from('orders').select('id')), 'a forged JWT (second_factor: true) is rejected by the database');
  check((await fn(forged, 'create-order', {})).status === 401, 'a forged JWT is rejected by Edge Functions');
  const alg = `${b64({ alg: 'none', typ: 'JWT' })}.${b64({ sub: randomUUID(), role: 'service_role', exp: 4102444800 })}.`;
  check(denied(await createClient(url, anon, { global: { headers: { Authorization: `Bearer ${alg}` } }, auth: { persistSession: false } }).from('payment_events').select('*')), 'an unsigned "service_role" JWT is rejected');

  // Phone code only (published test code, no password): no second factor.
  const otpOnly = client();
  await otpOnly.auth.signInWithOtp({ phone: '+14165550102', options: { shouldCreateUser: false } });
  const { data: o1, error: oErr } = await otpOnly.auth.verifyOtp({ phone: '+14165550102', token: '102102', type: 'sms' });
  if (oErr) check(true, `phone code alone does not sign in (${oErr.message})`);
  else {
    check(claimsOf(o1.session.access_token).second_factor === false, 'phone code alone (no password) gets no second factor');
    check(denied(await otpOnly.from('orders').select('id')), 'phone code alone reads no orders');
    check((await fn(o1.session.access_token, 'create-order', {})).status === 403, 'phone code alone cannot order');
  }

  // Password only (phone code skipped).
  const pwOnly = client();
  const { data: p1 } = await pwOnly.auth.signInWithPassword({ email: `customer1@${domain}`, password });
  check(claimsOf(p1.session.access_token).second_factor === false, 'password alone gets no second factor');
  check(denied(await pwOnly.from('orders').select('id')), 'password alone reads no orders');
  check(denied(await pwOnly.from('profiles').select('id')), 'password alone reads no profile');
  check((await fn(p1.session.access_token, 'create-order', {})).status === 403, 'password alone cannot order');
  check(Boolean((await pwOnly.rpc('advance_delivery', RPCS.advance_delivery)).error), 'password alone cannot run driver actions');
  await pwOnly.auth.signOut({ scope: 'local' });

  // 3. Fully signed-in users attacking each other. -------------------------------
  const c1 = await fullSignIn('customer1', '101101');
  const c2 = await fullSignIn('customer2', '102102');
  const d2 = await fullSignIn('driver2', '202202');

  const { data: c1Orders } = await c1.from('orders').select('id, status, deliveries(id)').order('created_at', { ascending: false }).limit(20);
  const victim = c1Orders?.[0];
  const victimDelivery = c1Orders?.find((o) => o.deliveries?.length)?.deliveries?.[0]?.id;
  check(Boolean(victim), 'setup: customer1 has orders');
  check(denied(await c2.from('orders').select('id').eq('id', victim.id)), "customer2 cannot read customer1's order by id");
  check(denied(await c2.from('order_items').select('id').eq('order_id', victim.id)), "customer2 cannot read customer1's items");
  check(denied(await c2.from('profiles').select('id').neq('id', c2.userId)), 'customer2 sees no other profiles');
  check([403, 404].includes((await fn(c2.token, 'cancel-order', { orderId: victim.id })).status), "customer2 cannot cancel customer1's order");
  const c2Update = await c2.from('orders').update({ status: 'paid' }).eq('id', victim.id).select();
  check(denied(c2Update), 'customer2 cannot update orders directly');
  check(Boolean((await c1.from('orders').update({ status: 'paid' }).eq('id', victim.id)).error), 'customers cannot mark their own order paid');
  check(Boolean((await c1.from('orders').delete().eq('id', victim.id)).error), 'customers cannot delete orders');
  check(denied(await c1.from('payment_events').select('*')), 'payment events are invisible to customers');

  // Privilege escalation through the profile.
  check(Boolean((await c1.from('profiles').update({ role: 'driver' }).eq('id', c1.userId)).error), 'a customer cannot make themselves a driver');
  check(Boolean((await c1.from('profiles').update({ is_available: true }).eq('id', c1.userId)).error), 'a customer cannot set driver availability');
  const hijack = await c1.from('profiles').update({ full_name: 'pwned' }).eq('id', d2.userId).select();
  check(denied(hijack), "a customer cannot edit someone else's profile");
  check(Boolean((await c1.from('profiles').update({ push_token: "x'; drop table orders;--" }).eq('id', c1.userId)).error), 'push tokens are validated');
  check((await fn(c1.token, 'driver-availability', { available: true })).status === 403, 'a customer cannot call driver functions');
  check(Boolean((await c1.rpc('advance_delivery', { p_delivery: victimDelivery ?? randomUUID(), p_next: 'delivered' })).error), 'a customer cannot advance a delivery');
  check(Boolean((await c1.rpc('report_location', { p_delivery: victimDelivery ?? randomUUID(), p_lat: 1, p_lng: 1 })).error), 'a customer cannot report a driver location');
  for (const name of ['confirm_order_payment', 'begin_refund', 'assign_delivery', 'expire_stale_orders']) {
    check(Boolean((await c1.rpc(name, RPCS[name])).error), `${name}() is server-only`);
  }

  // A driver acting on someone else's delivery.
  if (victimDelivery) {
    check(Boolean((await d2.rpc('advance_delivery', { p_delivery: victimDelivery, p_next: 'delivered' })).error), "driver2 cannot advance driver1's delivery");
    check(Boolean((await d2.rpc('report_location', { p_delivery: victimDelivery, p_lat: 1, p_lng: 1 })).error), "driver2 cannot spoof a location on driver1's delivery");
    check(denied(await d2.from('delivery_route_points').select('id').eq('delivery_id', victimDelivery)), "driver2 cannot read driver1's routes");
  }

  // 4. SQL injection: every value is a bound parameter. ---------------------------
  const inj = "' OR '1'='1'; drop table public.orders; --";
  check(denied(await c2.from('orders').select('id').eq('id', inj)), 'injection in a filter value returns nothing');
  check(denied(await c2.from('orders').select('id').ilike('dropoff_address', `%${inj}%`)), 'injection in a LIKE pattern returns nothing');
  check(Boolean((await c2.rpc('report_location', { p_delivery: inj, p_lat: 1, p_lng: 1 })).error), 'injection in an RPC argument is rejected');

  // 5. Money: prices, quantities and checkout fields come from the server. ----------
  const { data: product } = await c2.from('products').select('id, price_cents').order('price_cents', { ascending: false }).limit(1).single();
  const tampered = await fn(c2.token, 'create-order', {
    idempotencyKey: randomUUID(),
    items: [{ productId: product.id, quantity: 1, price_cents: 1, unitPriceCents: 1 }],
    dropoff: { address: inj, lat: 43.65, lng: -79.38 },
    total_cents: 1, totalCents: 1, status: 'paid', customer_id: c1.userId,
  });
  check(tampered.status === 200 && tampered.body.totalCents === product.price_cents, `client-sent prices are ignored (charged ${tampered.body.totalCents}, price ${product.price_cents})`);
  if (tampered.body.orderId) {
    const { data: t } = await c2.from('orders').select('status, customer_id, dropoff_address').eq('id', tampered.body.orderId).single();
    check(t.status === 'pending_payment' && t.customer_id === c2.userId, 'client-sent status and owner are ignored');
    check(t.dropoff_address === inj, 'an injection string is stored as plain text');
    await fn(c2.token, 'cancel-order', { orderId: tampered.body.orderId });
  }
  const bad = [
    [[{ productId: product.id, quantity: 0 }], 'zero quantity'],
    [[{ productId: product.id, quantity: -3 }], 'negative quantity'],
    [[{ productId: product.id, quantity: 1.5 }], 'fractional quantity'],
    [[{ productId: product.id, quantity: 100000 }], 'huge quantity'],
    [[{ productId: randomUUID(), quantity: 1 }], 'unknown product'],
    [[], 'empty cart'],
    [Array.from({ length: 200 }, () => ({ productId: product.id, quantity: 1 })), 'oversized cart'],
  ];
  for (const [items, label] of bad) {
    const r = await fn(c2.token, 'create-order', { idempotencyKey: randomUUID(), items, dropoff: { address: 'x', lat: 43.65, lng: -79.38 } });
    check(r.status >= 400 && r.status < 500, `create-order rejects ${label} (${r.status})`);
  }
  const farAway = await fn(c2.token, 'create-order', { idempotencyKey: randomUUID(), items: [{ productId: product.id, quantity: 1 }], dropoff: { address: 'x', lat: 95, lng: 0 } });
  check(farAway.status === 400, 'create-order rejects impossible coordinates');
  check((await fn(c2.token, 'create-order', 'not json')).status === 400, 'create-order rejects malformed JSON');
  check((await fn(c2.token, 'create-order', { pad: 'x'.repeat(20000) })).status === 413, 'create-order rejects oversized bodies');

  // 6. Forged Stripe webhooks never mark anything paid. ----------------------------
  const event = JSON.stringify({ id: 'evt_forged', type: 'payment_intent.succeeded', data: { object: { id: 'pi_forged', metadata: { order_id: victim.id } } } });
  check((await fn(null, 'stripe-webhook', event)).status === 400, 'webhook without a signature is rejected');
  const ts = Math.floor(Date.now() / 1000);
  check((await fn(null, 'stripe-webhook', event, { 'stripe-signature': `t=${ts},v1=${'a'.repeat(64)}` })).status === 400, 'webhook with a forged signature is rejected');
} catch (e) {
  check(false, e.message);
}

console.log(failures ? `\n${failures} attack(s) got through.` : '\nAll attacks were blocked.');
process.exit(failures ? 1 : 0);
