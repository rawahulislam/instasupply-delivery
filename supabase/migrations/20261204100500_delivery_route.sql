-- Delivered orders keep the route the driver drove from the hub to the door.
-- delivery_locations holds only the latest position and is deleted when the
-- delivery ends; route points are the history of the picked-up leg.

create table public.delivery_route_points (
  id bigint generated always as identity primary key,
  delivery_id uuid not null references public.deliveries (id) on delete cascade,
  lat double precision not null check (lat between -90 and 90),
  lng double precision not null check (lng between -180 and 180),
  recorded_at timestamptz not null,
  created_at timestamptz not null default now()
);
create index delivery_route_points_delivery_idx on public.delivery_route_points (delivery_id, recorded_at);

alter table public.delivery_route_points enable row level security;

-- The order's customer and the assigned driver, during and after the delivery.
create policy "customer or driver of the delivery" on public.delivery_route_points for select to authenticated
  using ((select public.is_verified())
         and exists (
           select 1 from public.deliveries d
           where d.id = delivery_id
             and (d.driver_id = (select auth.uid()) or private.is_order_customer(d.order_id))
         ));

-- Read-only for app users; rows are written only by report_location.
revoke all on public.delivery_route_points from anon, authenticated;
grant select on public.delivery_route_points to authenticated;

-- Same function as 20261204100200, now also appending a route point.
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

  -- Keep the route of the leg that carries the order (hub to door), so the
  -- customer and driver can still see it after delivery. Capped per delivery.
  if exists (select 1 from public.deliveries where id = p_delivery and status = 'picked_up')
     and (select count(*) from public.delivery_route_points where delivery_id = p_delivery) < 5000 then
    insert into public.delivery_route_points (delivery_id, lat, lng, recorded_at)
    values (p_delivery, p_lat, p_lng, p_recorded_at);
  end if;
end $$;
