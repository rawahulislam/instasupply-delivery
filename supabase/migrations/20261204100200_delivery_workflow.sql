-- Delivery workflow. Driver-facing RPCs check the caller; service-only
-- functions are called by Edge Functions with the service role and perform
-- atomic, conditional state transitions (safe under retries and races).

create or replace function private.require_driver()
returns uuid language plpgsql stable security definer set search_path = '' as $$
declare v_uid uuid := auth.uid();
begin
  if v_uid is null or not public.is_verified() then
    raise exception 'not authorised' using errcode = '42501';
  end if;
  if not exists (select 1 from public.profiles where id = v_uid and role = 'driver') then
    raise exception 'drivers only' using errcode = '42501';
  end if;
  return v_uid;
end $$;

-- Driver: assigned -> picked_up -> delivered. Nothing else.
create or replace function public.advance_delivery(p_delivery uuid, p_next public.delivery_status)
returns public.deliveries
language plpgsql security definer set search_path = ''
as $$
declare
  v_uid uuid := private.require_driver();
  v_row public.deliveries;
begin
  select * into v_row from public.deliveries where id = p_delivery for update;
  if not found or v_row.driver_id is distinct from v_uid then
    raise exception 'delivery not found' using errcode = 'P0002';
  end if;

  if v_row.status = 'assigned' and p_next = 'picked_up' then
    update public.deliveries set status = 'picked_up', picked_up_at = now()
    where id = p_delivery returning * into v_row;
  elsif v_row.status = 'picked_up' and p_next = 'delivered' then
    update public.deliveries set status = 'delivered', delivered_at = now()
    where id = p_delivery returning * into v_row;
    update public.orders set status = 'completed' where id = v_row.order_id and status = 'paid';
    delete from public.delivery_locations where delivery_id = p_delivery;
  else
    raise exception 'cannot move delivery from % to %', v_row.status, p_next using errcode = '22023';
  end if;
  return v_row;
end $$;

-- Driver: report position for an active delivery. Older fixes are ignored
-- (background updates can arrive out of order).
create or replace function public.report_location(
  p_delivery uuid, p_lat double precision, p_lng double precision,
  p_heading double precision default null, p_speed double precision default null,
  p_recorded_at timestamptz default now()
)
returns void
language plpgsql security definer set search_path = ''
as $$
declare v_uid uuid := private.require_driver();
begin
  if p_lat not between -90 and 90 or p_lng not between -180 and 180 then
    raise exception 'invalid coordinates' using errcode = '22023';
  end if;
  if p_recorded_at > now() + interval '1 minute' then
    p_recorded_at := now();
  end if;
  if not exists (
    select 1 from public.deliveries
    where id = p_delivery and driver_id = v_uid and status in ('assigned', 'picked_up')
  ) then
    raise exception 'no active delivery' using errcode = 'P0002';
  end if;

  insert into public.delivery_locations (delivery_id, driver_id, lat, lng, heading, speed, recorded_at)
  values (p_delivery, v_uid, p_lat, p_lng, p_heading, p_speed, p_recorded_at)
  on conflict (delivery_id) do update
    set lat = excluded.lat, lng = excluded.lng, heading = excluded.heading,
        speed = excluded.speed, recorded_at = excluded.recorded_at, updated_at = now()
    where public.delivery_locations.recorded_at < excluded.recorded_at;
end $$;

-- Service: pick the available driver with the fewest active deliveries.
create or replace function public.assign_delivery(p_delivery uuid)
returns uuid
language plpgsql security definer set search_path = ''
as $$
declare v_driver public.profiles;
begin
  select p.* into v_driver
  from public.profiles p
  where p.role = 'driver' and p.is_available
  order by (
    select count(*) from public.deliveries d
    where d.driver_id = p.id and d.status in ('assigned', 'picked_up')
  ), p.updated_at
  limit 1
  for update skip locked;

  if not found then
    return null; -- stays unassigned until a driver comes online
  end if;

  update public.deliveries
  set driver_id = v_driver.id, driver_name = nullif(v_driver.full_name, ''),
      status = 'assigned', assigned_at = now()
  where id = p_delivery and status = 'unassigned';

  if not found then
    return null;
  end if;
  return v_driver.id;
end $$;

-- Service: pending_payment -> paid, create the delivery, assign a driver.
-- Conditional, so a duplicate webhook does nothing.
create or replace function public.confirm_order_payment(p_order uuid)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  v_order public.orders;
  v_delivery uuid;
  v_driver uuid;
begin
  update public.orders set status = 'paid', paid_at = now(), last_error = null
  where id = p_order and status = 'pending_payment'
  returning * into v_order;

  if not found then
    return jsonb_build_object('confirmed', false);
  end if;

  insert into public.deliveries (order_id, dropoff_address, dropoff_lat, dropoff_lng)
  values (v_order.id, v_order.dropoff_address, v_order.dropoff_lat, v_order.dropoff_lng)
  on conflict (order_id) do nothing
  returning id into v_delivery;

  if v_delivery is not null then
    v_driver := public.assign_delivery(v_delivery);
  end if;

  return jsonb_build_object(
    'confirmed', true,
    'delivery_id', v_delivery,
    'driver_id', v_driver,
    'driver_push_token', (select expo_push_token from public.profiles where id = v_driver)
  );
end $$;

-- Service: paid order not yet picked up -> refund_pending, delivery cancelled.
create or replace function public.begin_refund(p_order uuid)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  v_order public.orders;
  v_delivery public.deliveries;
begin
  select * into v_order from public.orders where id = p_order for update;
  if not found then
    return jsonb_build_object('ok', false, 'reason', 'not_found');
  end if;

  -- Retrying a refund that failed earlier is allowed.
  if v_order.status = 'refund_pending' then
    return jsonb_build_object('ok', true, 'retry', true);
  end if;

  select * into v_delivery from public.deliveries where order_id = p_order for update;

  if v_order.status <> 'paid'
     or (v_delivery.id is not null and v_delivery.status not in ('unassigned', 'assigned')) then
    return jsonb_build_object('ok', false, 'reason', 'not_cancellable');
  end if;

  update public.orders set status = 'refund_pending', cancelled_at = now() where id = p_order;
  if v_delivery.id is not null then
    update public.deliveries set status = 'cancelled', cancelled_at = now() where id = v_delivery.id;
    delete from public.delivery_locations where delivery_id = v_delivery.id;
  end if;

  return jsonb_build_object(
    'ok', true,
    'retry', false,
    'driver_push_token', (select expo_push_token from public.profiles where id = v_delivery.driver_id),
    'delivery_id', v_delivery.id
  );
end $$;

-- Service: driver goes online/offline; online picks up waiting deliveries.
create or replace function public.set_driver_availability(p_driver uuid, p_available boolean)
returns setof uuid
language plpgsql security definer set search_path = ''
as $$
declare v_id uuid; v_assigned uuid;
begin
  update public.profiles set is_available = p_available where id = p_driver and role = 'driver';
  if not found then
    raise exception 'drivers only' using errcode = '42501';
  end if;
  if not p_available then
    return;
  end if;
  for v_id in
    select d.id from public.deliveries d
    join public.orders o on o.id = d.order_id
    where d.status = 'unassigned' and o.status = 'paid'
    order by d.created_at
    limit 5
  loop
    v_assigned := public.assign_delivery(v_id);
    if v_assigned = p_driver then
      return next v_id;
    end if;
  end loop;
end $$;

-- Service: expire unpaid orders older than 30 minutes (call from a cron job).
create or replace function public.expire_stale_orders()
returns setof public.orders
language sql security definer set search_path = ''
as $$
  update public.orders set status = 'cancelled', cancelled_at = now(), last_error = 'expired unpaid'
  where status = 'pending_payment' and created_at < now() - interval '30 minutes'
  returning *;
$$;

-- Privileges -------------------------------------------------------------------
revoke execute on function public.advance_delivery(uuid, public.delivery_status),
  public.report_location(uuid, double precision, double precision, double precision, double precision, timestamptz),
  public.assign_delivery(uuid), public.confirm_order_payment(uuid), public.begin_refund(uuid),
  public.set_driver_availability(uuid, boolean), public.expire_stale_orders(),
  private.require_driver()
  from public, anon, authenticated;

grant execute on function public.advance_delivery(uuid, public.delivery_status),
  public.report_location(uuid, double precision, double precision, double precision, double precision, timestamptz),
  private.require_driver()
  to authenticated;

grant execute on function public.assign_delivery(uuid), public.confirm_order_payment(uuid),
  public.begin_refund(uuid), public.set_driver_availability(uuid, boolean),
  public.expire_stale_orders()
  to service_role;
