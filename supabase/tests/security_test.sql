-- Database security and state-machine tests. Run with scripts/test-db.sh.
-- Each block switches to the role the real caller would have:
--   anon / authenticated  = the app (PostgREST, Realtime)
--   service_role          = Edge Functions
--   supabase_auth_admin   = Supabase Auth running the access-token hook
-- Any failed assertion stops the run (ON_ERROR_STOP).

\set c1 '''c0000000-0000-0000-0000-000000000001'''
\set c2 '''c0000000-0000-0000-0000-000000000002'''
\set d1 '''d0000000-0000-0000-0000-000000000001'''
\set d2 '''d0000000-0000-0000-0000-000000000002'''

create schema tests;
grant usage on schema tests to anon, authenticated, service_role, supabase_auth_admin;

-- Pretend to be a signed-in user (what PostgREST does with the JWT).
create function tests.login(p_uid uuid, p_verified boolean, p_method text default 'otp')
returns void language sql as $$
  select set_config('request.jwt.claims', jsonb_build_object(
    'sub', p_uid, 'role', 'authenticated', 'second_factor', p_verified,
    'amr', jsonb_build_array(jsonb_build_object('method', p_method))
  )::text, false);
$$;

-- Run SQL and require it to fail with the given SQLSTATE.
create function tests.expect_error(p_sql text, p_state text) returns void language plpgsql as $$
declare v_state text;
begin
  begin
    execute p_sql;
  exception when others then
    v_state := sqlstate;
  end;
  if v_state is null then
    raise exception 'FAIL: expected error % but it succeeded: %', p_state, p_sql;
  end if;
  if v_state <> p_state then
    raise exception 'FAIL: expected % got % from: %', p_state, v_state, p_sql;
  end if;
end $$;
grant execute on all functions in schema tests to anon, authenticated, service_role, supabase_auth_admin;

-- Fixtures --------------------------------------------------------------------
insert into auth.users (id, email, phone, phone_confirmed_at, raw_user_meta_data) values
  (:c1, 'c1@test.local', '14165550101', now(), '{"full_name":"Casey One","role":"driver"}'),
  (:c2, 'c2@test.local', '14165550102', now(), '{"full_name":"Chris Two"}'),
  (:d1, 'd1@test.local', '14165550201', now(), '{"full_name":"Dana Driver"}'),
  (:d2, 'd2@test.local', '14165550202', now(), '{"full_name":"Devon Driver"}');

do $$ begin
  assert (select role from public.profiles where id = 'c0000000-0000-0000-0000-000000000001') = 'customer',
    'sign-up metadata must not be able to choose the driver role';
end $$;

update public.profiles set role = 'driver' where id in (:d1, :d2);
update public.profiles set is_available = true where id = :d1;

-- 1. Anonymous callers get nothing ---------------------------------------------
set role anon;
select tests.expect_error('select * from public.products', '42501');
select tests.expect_error('select * from public.orders', '42501');
select tests.expect_error('select public.begin_phone_challenge()', '42501');
reset role;

-- 2. Password-only session (no phone code yet) sees nothing --------------------
set role authenticated;
select tests.login(:c1, false, 'password');
do $$ begin
  assert (select count(*) from public.products) = 0, 'unverified session must not see products';
  assert (select count(*) from public.profiles) = 0, 'unverified session must not see its profile';
end $$;
reset role;

-- 3. Edge Function (service role) creates and confirms orders ------------------
set role service_role;
insert into public.orders (id, customer_id, customer_name, subtotal_cents, total_cents, idempotency_key,
                           stripe_payment_intent_id, dropoff_address, dropoff_lat, dropoff_lng) values
  ('a0000000-0000-0000-0000-000000000001', :c1, 'Casey One', 2899, 2899, gen_random_uuid(), 'pi_1', '1 King St W, Toronto', 43.649, -79.378),
  ('a0000000-0000-0000-0000-000000000002', :c2, 'Chris Two', 1450, 1450, gen_random_uuid(), 'pi_2', '2 Queen St E, Toronto', 43.652, -79.377),
  ('a0000000-0000-0000-0000-000000000003', :c1, 'Casey One', 1450, 1450, gen_random_uuid(), 'pi_3', '3 Bay St, Toronto', 43.646, -79.379),
  ('a0000000-0000-0000-0000-000000000004', :c1, 'Casey One', 1450, 1450, gen_random_uuid(), 'pi_4', '4 Bay St, Toronto', 43.646, -79.379);
insert into public.order_items (order_id, product_id, product_name, quantity, unit_price_cents)
select 'a0000000-0000-0000-0000-000000000001', id, name, 1, price_cents from public.products where sort = 1;

do $$
declare r jsonb;
begin
  r := public.confirm_order_payment('a0000000-0000-0000-0000-000000000001');
  assert (r ->> 'confirmed')::boolean, 'first webhook confirms the order';
  assert r ->> 'driver_id' = 'd0000000-0000-0000-0000-000000000001', 'the online driver is assigned';
  r := public.confirm_order_payment('a0000000-0000-0000-0000-000000000001');
  assert not (r ->> 'confirmed')::boolean, 'a duplicate webhook must do nothing';
  assert (select count(*) from public.deliveries where order_id = 'a0000000-0000-0000-0000-000000000001') = 1,
    'exactly one delivery per order';
end $$;

select tests.expect_error($q$
  insert into public.orders (customer_id, subtotal_cents, total_cents, idempotency_key, dropoff_address, dropoff_lat, dropoff_lng)
  select customer_id, 1, 1, idempotency_key, 'Somewhere 1', 0, 0 from public.orders where id = 'a0000000-0000-0000-0000-000000000001'
$q$, '23505'); -- same checkout key cannot create a second order
reset role;

-- 4. Customer sees only their own data and cannot write ------------------------
set role authenticated;
select tests.login(:c1, true);
do $$ begin
  assert (select count(*) from public.products) = 13, 'verified customer sees the catalogue';
  assert (select count(*) from public.orders) = 3, 'customer sees only their own 3 orders';
  assert not exists (select 1 from public.orders where customer_id <> 'c0000000-0000-0000-0000-000000000001'), 'no other customer orders';
  assert (select count(*) from public.deliveries) = 1, 'customer sees their own delivery';
  assert (select count(*) from public.profiles) = 1, 'customer sees only their own profile';
end $$;
select tests.expect_error($q$update public.orders set status = 'paid'$q$, '42501');
select tests.expect_error($q$insert into public.orders (customer_id, subtotal_cents, total_cents, idempotency_key, dropoff_address, dropoff_lat, dropoff_lng) values ('c0000000-0000-0000-0000-000000000001', 1, 1, gen_random_uuid(), 'Free stuff', 0, 0)$q$, '42501');
select tests.expect_error($q$update public.profiles set role = 'driver'$q$, '42501');
-- Push token: own row only, and only token-shaped values (column grant survives the rename).
select tests.expect_error($q$update public.profiles set push_token = 'not a token; drop table x'$q$, '23514');
do $$ begin
  update public.profiles set push_token = 'fcm_TOKEN-abc:APA91b' || repeat('x', 40);
  assert (select push_token from public.profiles) like 'fcm_TOKEN-abc:%', 'user can register a push token';
end $$;
select tests.expect_error($q$update public.profiles set is_available = true$q$, '42501');
select tests.expect_error($q$update public.deliveries set status = 'delivered'$q$, '42501');
select tests.expect_error($q$select * from public.payment_events$q$, '42501');
select tests.expect_error($q$select * from private.login_challenges$q$, '42501');
select tests.expect_error($q$select public.confirm_order_payment('a0000000-0000-0000-0000-000000000002')$q$, '42501');
select tests.expect_error($q$select public.begin_refund('a0000000-0000-0000-0000-000000000001')$q$, '42501');
select tests.expect_error($q$select public.set_driver_availability('c0000000-0000-0000-0000-000000000001', true)$q$, '42501');
select tests.expect_error($q$select public.advance_delivery((select id from public.deliveries limit 1), 'delivered')$q$, '42501');
select tests.expect_error($q$select public.report_location((select id from public.deliveries limit 1), 43.6, -79.3)$q$, '42501');
-- An OTP-only session cannot start a new challenge (needs the password first).
select tests.expect_error($q$select public.begin_phone_challenge()$q$, '28000');
do $$ begin
  update public.profiles set full_name = 'Casey Renamed';
  assert (select full_name from public.profiles) = 'Casey Renamed', 'customer can rename themselves';
  update public.profiles set full_name = 'Hacked' where id = 'c0000000-0000-0000-0000-000000000002';
end $$;
reset role;
do $$ begin
  assert (select full_name from public.profiles where id = 'c0000000-0000-0000-0000-000000000002') = 'Chris Two',
    'customer must not rename someone else';
end $$;

-- 5. Another customer and an unassigned driver cannot see order 1 --------------
set role authenticated;
select tests.login(:c2, true);
do $$ begin
  assert (select count(*) from public.orders) = 1, 'c2 sees only their own order';
  assert (select count(*) from public.deliveries) = 0, 'c2 sees no deliveries';
  assert (select count(*) from public.order_items) = 0, 'c2 sees no items of other orders';
end $$;
select tests.login(:d2, true);
do $$ begin
  assert (select count(*) from public.orders) = 0, 'other driver sees no orders';
  assert (select count(*) from public.deliveries) = 0, 'other driver sees no deliveries';
end $$;
select tests.expect_error($q$select public.advance_delivery((select id from public.deliveries where order_id = 'a0000000-0000-0000-0000-000000000001'), 'picked_up')$q$, 'P0002');
reset role;
set role service_role;
do $$ declare v uuid; begin
  select id into v from public.deliveries where order_id = 'a0000000-0000-0000-0000-000000000001';
  perform set_config('tests.delivery1', v::text, false);
end $$;
reset role;
set role authenticated;
select tests.login(:d2, true);
select tests.expect_error(format('select public.advance_delivery(%L, %L)', current_setting('tests.delivery1'), 'picked_up'), 'P0002');
select tests.expect_error(format('select public.report_location(%L, 43.6, -79.3)', current_setting('tests.delivery1')), 'P0002');
-- Unverified driver session is rejected even for their own delivery.
select tests.login(:d1, false, 'password');
select tests.expect_error(format('select public.advance_delivery(%L, %L)', current_setting('tests.delivery1'), 'picked_up'), '42501');
reset role;

-- 6. Assigned driver: pickup, live location, delivery ---------------------------
set role authenticated;
select tests.login(:d1, true);
do $$
declare v uuid := current_setting('tests.delivery1')::uuid;
begin
  assert (select count(*) from public.deliveries) = 1, 'driver sees the assigned delivery';
  assert (select count(*) from public.orders) = 1, 'driver sees the order for it';
  assert (select count(*) from public.order_items) = 1, 'driver sees its items';
  assert (select count(*) from public.profiles) = 1, 'driver cannot see customer profiles';
end $$;
select tests.expect_error(format('select public.advance_delivery(%L, %L)', current_setting('tests.delivery1'), 'delivered'), '22023'); -- cannot skip pickup
select tests.expect_error(format('select public.report_location(%L, 95, 0)', current_setting('tests.delivery1')), '22023');
do $$
declare v uuid := current_setting('tests.delivery1')::uuid;
begin
  perform public.advance_delivery(v, 'picked_up');
  perform public.report_location(v, 43.6500, -79.3800, 90, 8, now());
  perform public.report_location(v, 43.0000, -79.0000, 90, 8, now() - interval '1 minute'); -- late, older fix
  assert (select lat from public.delivery_locations where delivery_id = v) = 43.65, 'older fixes are ignored';
end $$;
reset role;

set role authenticated;
select tests.login(:c1, true);
do $$ begin
  assert (select count(*) from public.delivery_locations) = 1, 'customer sees driver location during delivery';
  assert (select count(*) from public.delivery_route_points) = 2, 'customer sees the route so far';
end $$;
select tests.login(:c2, true);
do $$ begin
  assert (select count(*) from public.delivery_locations) = 0, 'other customers never see the driver';
  assert (select count(*) from public.delivery_route_points) = 0, 'other customers never see the route';
end $$;
select tests.login(:d1, true);
do $$
declare v uuid := current_setting('tests.delivery1')::uuid;
begin
  perform public.advance_delivery(v, 'delivered');
end $$;
select tests.expect_error(format('select public.report_location(%L, 43.6, -79.3)', current_setting('tests.delivery1')), 'P0002');
reset role;
do $$ begin
  assert (select status from public.orders where id = 'a0000000-0000-0000-0000-000000000001') = 'completed', 'order completes on delivery';
  assert (select count(*) from public.delivery_locations) = 0, 'location is deleted after delivery';
end $$;

-- The route of the delivered order stays visible to its customer, read-only.
set role authenticated;
select tests.login(:c1, true);
do $$ begin
  assert (select count(*) from public.delivery_route_points) = 2, 'customer still sees the route after delivery';
end $$;
select tests.expect_error(format('insert into public.delivery_route_points (delivery_id, lat, lng, recorded_at) values (%L, 1, 1, now())', current_setting('tests.delivery1')), '42501');
select tests.login(:c2, true);
do $$ begin
  assert (select count(*) from public.delivery_route_points) = 0, 'other customers never see a delivered route';
end $$;
reset role;

-- 7. Cancel and refund rules (service role, as cancel-order calls them) --------
set role service_role;
do $$
declare r jsonb;
begin
  r := public.begin_refund('a0000000-0000-0000-0000-000000000002');
  assert not (r ->> 'ok')::boolean, 'unpaid order is not refunded (PaymentIntent is cancelled instead)';

  perform public.confirm_order_payment('a0000000-0000-0000-0000-000000000003');
  r := public.begin_refund('a0000000-0000-0000-0000-000000000003');
  assert (r ->> 'ok')::boolean and not (r ->> 'retry')::boolean, 'paid, not picked up: refund starts';
  assert (select status from public.deliveries where order_id = 'a0000000-0000-0000-0000-000000000003') = 'cancelled', 'delivery is cancelled';
  r := public.begin_refund('a0000000-0000-0000-0000-000000000003');
  assert (r ->> 'retry')::boolean, 'second call is a retry, not a second refund';

  perform public.confirm_order_payment('a0000000-0000-0000-0000-000000000004');
  update public.deliveries set status = 'picked_up' where order_id = 'a0000000-0000-0000-0000-000000000004';
  r := public.begin_refund('a0000000-0000-0000-0000-000000000004');
  assert not (r ->> 'ok')::boolean, 'no cancel after pickup';

  -- Webhook for a cancelled order must not resurrect it.
  r := public.confirm_order_payment('a0000000-0000-0000-0000-000000000003');
  assert not (r ->> 'confirmed')::boolean, 'cancelled order is never confirmed';
end $$;

-- Unpaid orders expire.
update public.orders set created_at = now() - interval '31 minutes' where id = 'a0000000-0000-0000-0000-000000000002';
do $$ begin
  assert (select count(*) from public.expire_stale_orders()) = 1, 'one stale order expires';
  assert (select status from public.orders where id = 'a0000000-0000-0000-0000-000000000002') = 'cancelled', 'stale order cancelled';
end $$;

-- Going online picks up a waiting paid delivery.
update public.profiles set is_available = false where id = 'd0000000-0000-0000-0000-000000000001';
insert into public.orders (id, customer_id, subtotal_cents, total_cents, idempotency_key, dropoff_address, dropoff_lat, dropoff_lng)
values ('a0000000-0000-0000-0000-000000000005', 'c0000000-0000-0000-0000-000000000002', 999, 999, gen_random_uuid(), '5 Front St, Toronto', 43.64, -79.38);
do $$
declare r jsonb;
begin
  r := public.confirm_order_payment('a0000000-0000-0000-0000-000000000005');
  assert r ->> 'driver_id' is null, 'no driver online: delivery waits unassigned';
  assert (select count(*) from public.set_driver_availability('d0000000-0000-0000-0000-000000000002', true)) = 1,
    'driver going online gets the waiting delivery';
end $$;
select tests.expect_error($q$select public.set_driver_availability('c0000000-0000-0000-0000-000000000001', true)$q$, '42501');
reset role;

-- 8. Second factor: the access-token hook ---------------------------------------
-- Password session opens a challenge.
set role authenticated;
select tests.login(:c1, false, 'password');
do $$ begin
  assert public.begin_phone_challenge() = '14165550101', 'challenge returns the confirmed phone';
end $$;
reset role;

set role supabase_auth_admin;
do $$
declare
  c1 uuid := 'c0000000-0000-0000-0000-000000000001';
  c2 uuid := 'c0000000-0000-0000-0000-000000000002';
  e jsonb;
begin
  -- Password session: never verified.
  e := public.custom_access_token_hook(jsonb_build_object('user_id', c1, 'authentication_method', 'password',
        'claims', jsonb_build_object('session_id', gen_random_uuid())));
  assert not (e #>> '{claims,second_factor}')::boolean, 'password alone is not enough';

  -- Phone OTP right after the password step: verified, challenge consumed.
  e := public.custom_access_token_hook(jsonb_build_object('user_id', c1, 'authentication_method', 'otp',
        'claims', jsonb_build_object('session_id', 'e0000000-0000-0000-0000-000000000001')));
  assert (e #>> '{claims,second_factor}')::boolean, 'password then phone code is verified';
  assert e #>> '{claims,app_role}' = 'customer', 'app_role claim is set';

  -- Token refresh of that session stays verified.
  e := public.custom_access_token_hook(jsonb_build_object('user_id', c1, 'authentication_method', 'token_refresh',
        'claims', jsonb_build_object('session_id', 'e0000000-0000-0000-0000-000000000001')));
  assert (e #>> '{claims,second_factor}')::boolean, 'refresh keeps the second factor';

  -- Another phone-only sign-in: challenge already used, not verified.
  e := public.custom_access_token_hook(jsonb_build_object('user_id', c1, 'authentication_method', 'otp',
        'claims', jsonb_build_object('session_id', gen_random_uuid())));
  assert not (e #>> '{claims,second_factor}')::boolean, 'a phone code alone is not enough';

  -- Someone else's session id cannot be borrowed.
  e := public.custom_access_token_hook(jsonb_build_object('user_id', c2, 'authentication_method', 'token_refresh',
        'claims', jsonb_build_object('session_id', 'e0000000-0000-0000-0000-000000000001')));
  assert not (e #>> '{claims,second_factor}')::boolean, 'session binding is per user';
end $$;
reset role;

-- Challenge rate limit (5 per 15 minutes).
set role authenticated;
select tests.login(:c2, false, 'password');
select public.begin_phone_challenge() from generate_series(1, 5);
select tests.expect_error('select public.begin_phone_challenge()', '54000');
reset role;

-- The hook itself is not callable by app users.
set role authenticated;
select tests.expect_error($q$select public.custom_access_token_hook('{}'::jsonb)$q$, '42501');
reset role;

\echo 'All security tests passed.'
