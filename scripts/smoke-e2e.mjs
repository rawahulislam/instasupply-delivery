// End-to-end smoke test against a deployed project (Stripe test mode only).
//   node --env-file=.env --env-file=supabase/.env scripts/smoke-e2e.mjs
//
// Signs in the seeded users through the real two-step flow (password, then
// phone code), places an order through the create-order Edge Function, pays it
// the way PaymentSheet would (confirming the PaymentIntent with Stripe's test
// card), and waits for the *webhook* to mark it paid. Then it walks the driver
// through pickup and delivery, and checks cancel + refund on a second order.
import { createClient } from '@supabase/supabase-js';
import { randomUUID } from 'node:crypto';

const url = process.env.EXPO_PUBLIC_SUPABASE_URL;
const anon = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY;
const stripeKey = process.env.STRIPE_SECRET_KEY;
const password = process.env.TEST_USER_PASSWORD;
const domain = process.env.TEST_EMAIL_DOMAIN || 'instasupply.test';
if (!url || !anon || !password || !stripeKey?.startsWith('sk_test_')) {
  console.error('Needs EXPO_PUBLIC_SUPABASE_URL, EXPO_PUBLIC_SUPABASE_ANON_KEY, TEST_USER_PASSWORD and a test-mode STRIPE_SECRET_KEY.');
  process.exit(1);
}

let failures = 0;
const check = (ok, label) => {
  console.log(`${ok ? 'ok  ' : 'FAIL'}  ${label}`);
  if (!ok) failures++;
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function signIn(name, code) {
  const sb = createClient(url, anon, { auth: { persistSession: false, autoRefreshToken: false } });
  const { error: pwError } = await sb.auth.signInWithPassword({ email: `${name}@${domain}`, password });
  if (pwError) throw new Error(`${name} password: ${pwError.message}`);
  const { data: phone, error: chError } = await sb.rpc('begin_phone_challenge');
  if (chError) throw new Error(`${name} challenge: ${chError.message}`);
  await sb.auth.signOut({ scope: 'local' });
  const { error: otpError } = await sb.auth.signInWithOtp({ phone, options: { shouldCreateUser: false } });
  if (otpError) throw new Error(`${name} otp send: ${otpError.message}`);
  const { data, error } = await sb.auth.verifyOtp({ phone, token: code, type: 'sms' });
  if (error) throw new Error(`${name} otp verify: ${error.message}`);
  const claims = JSON.parse(Buffer.from(data.session.access_token.split('.')[1], 'base64url').toString());
  check(claims.second_factor === true, `${name}: password + phone code gives the second_factor claim`);
  sb.token = data.session.access_token;
  sb.userId = data.user.id;
  return sb;
}

async function fn(sb, name, body) {
  const res = await fetch(`${url}/functions/v1/${name}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', apikey: anon, authorization: `Bearer ${sb.token}` },
    body: JSON.stringify(body),
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`${name} ${res.status}: ${JSON.stringify(json)}`);
  return json;
}

async function stripe(path, params) {
  const res = await fetch(`https://api.stripe.com/v1/${path}`, {
    method: 'POST',
    headers: { authorization: `Bearer ${stripeKey}`, 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams(params),
  });
  const json = await res.json();
  if (!res.ok) throw new Error(`stripe ${path}: ${json.error?.message}`);
  return json;
}

async function waitFor(label, read, accept, seconds = 40) {
  let last;
  for (let i = 0; i < seconds; i++) {
    last = await read();
    if (accept(last)) return last;
    await sleep(1000);
  }
  check(false, `${label} (last value: ${JSON.stringify(last)})`);
  return last;
}

async function placeOrder(customer) {
  const { data: products } = await customer.from('products').select('id').limit(2);
  const order = await fn(customer, 'create-order', {
    idempotencyKey: randomUUID(),
    items: products.map((p, i) => ({ productId: p.id, quantity: i + 1 })),
    dropoff: { address: '100 Queen St W, Toronto', lat: 43.6525, lng: -79.3832 },
  });
  check(Boolean(order.orderId && order.clientSecret), `create-order returned an order and a PaymentIntent (${order.totalCents} ${order.currency})`);
  return order;
}

const orderStatus = (sb, id) => async () =>
  (await sb.from('orders').select('status').eq('id', id).maybeSingle()).data?.status;

async function pay(order) {
  const piId = order.clientSecret.split('_secret_')[0];
  await stripe(`payment_intents/${piId}/confirm`, { payment_method: 'pm_card_visa', return_url: 'instasupply://stripe-redirect' });
}

try {
  const driver1 = await signIn('driver1', '201201');
  const driver2 = await signIn('driver2', '202202');
  const customer1 = await signIn('customer1', '101101');
  const customer2 = await signIn('customer2', '102102');

  await fn(driver2, 'driver-availability', { available: false });
  await fn(driver1, 'driver-availability', { available: true });

  // Order 1: pay, deliver.
  const o1 = await placeOrder(customer1);
  check((await orderStatus(customer1, o1.orderId)()) === 'pending_payment', 'order waits for payment; the app cannot mark it paid');
  await pay(o1);
  await waitFor('webhook marks order 1 paid', orderStatus(customer1, o1.orderId), (s) => s === 'paid');
  check((await orderStatus(customer1, o1.orderId)()) === 'paid', 'webhook marked order 1 paid');
  check((await orderStatus(customer2, o1.orderId)()) === undefined, 'another customer cannot see the order');

  const delivery = await waitFor('delivery assigned to driver1',
    async () => (await driver1.from('deliveries').select('id, status, driver_id').eq('order_id', o1.orderId).maybeSingle()).data,
    (d) => d?.status === 'assigned');
  check(delivery?.driver_id === driver1.userId, 'delivery assigned to the online driver');
  check((await driver2.from('deliveries').select('id').eq('order_id', o1.orderId)).data?.length === 0, 'the other driver cannot see it');

  const { error: e1 } = await driver1.rpc('advance_delivery', { p_delivery: delivery.id, p_next: 'picked_up' });
  check(!e1, `driver confirms pickup${e1 ? `: ${e1.message}` : ''}`);
  const { error: e2 } = await driver1.rpc('report_location', { p_delivery: delivery.id, p_lat: 43.651, p_lng: -79.38 });
  check(!e2, `driver reports a location${e2 ? `: ${e2.message}` : ''}`);
  const { data: seen } = await customer1.from('delivery_locations').select('lat, lng').eq('delivery_id', delivery.id).maybeSingle();
  check(seen?.lat === 43.651, 'customer sees the driver location during the delivery');
  const { error: e3 } = await driver1.rpc('advance_delivery', { p_delivery: delivery.id, p_next: 'delivered' });
  check(!e3, `driver marks it delivered${e3 ? `: ${e3.message}` : ''}`);
  check((await orderStatus(customer1, o1.orderId)()) === 'completed', 'order 1 completed');
  const { data: gone } = await customer1.from('delivery_locations').select('lat').eq('delivery_id', delivery.id);
  check(gone?.length === 0, 'location removed after delivery');
  const { data: route } = await customer1.from('delivery_route_points').select('lat').eq('delivery_id', delivery.id);
  check(route?.length === 1 && route[0].lat === 43.651, 'customer still sees the driven route after delivery');
  const { data: route2 } = await customer2.from('delivery_route_points').select('lat').eq('delivery_id', delivery.id);
  check(route2?.length === 0, 'another customer cannot see the route');

  // Order 2: pay, then cancel before pickup -> refund through the webhook.
  const o2 = await placeOrder(customer1);
  await pay(o2);
  await waitFor('webhook marks order 2 paid', orderStatus(customer1, o2.orderId), (s) => s === 'paid');
  const cancel = await fn(customer1, 'cancel-order', { orderId: o2.orderId });
  check(Boolean(cancel), 'customer cancels a paid order before pickup');
  const final = await waitFor('order 2 refunded', orderStatus(customer1, o2.orderId), (s) => s === 'refunded');
  check(final === 'refunded', 'charge.refunded webhook marked order 2 refunded');

  // Order 3: cancel before paying.
  const o3 = await placeOrder(customer1);
  await fn(customer1, 'cancel-order', { orderId: o3.orderId });
  check((await orderStatus(customer1, o3.orderId)()) === 'cancelled', 'unpaid order cancels straight away');

  await fn(driver2, 'driver-availability', { available: true });
} catch (e) {
  check(false, e.message);
}

console.log(failures ? `\n${failures} check(s) failed.` : '\nAll end-to-end checks passed.');
process.exit(failures ? 1 : 0);
