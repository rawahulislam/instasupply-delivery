-- Android push now goes straight to Firebase Cloud Messaging (HTTP v1) from the
-- Edge Functions instead of through Expo's push service, so the app stores the
-- raw FCM device token. Rename the column and accept FCM token characters.

alter table public.profiles drop constraint profiles_expo_push_token_check;
alter table public.profiles rename column expo_push_token to push_token;
alter table public.profiles add constraint profiles_push_token_check
  check (push_token is null or (push_token ~ '^[A-Za-z0-9_:-]{32,}$' and char_length(push_token) <= 4096));

-- Same functions as 20261204100200, reading the renamed column.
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
    'driver_push_token', (select push_token from public.profiles where id = v_driver)
  );
end $$;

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
    'driver_push_token', (select push_token from public.profiles where id = v_delivery.driver_id),
    'delivery_id', v_delivery.id
  );
end $$;
