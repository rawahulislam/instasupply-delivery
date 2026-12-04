-- Core schema: profiles, catalogue, orders, deliveries, live locations.
-- Rule of thumb: the app can READ its own rows (RLS) and can only WRITE through
-- security-definer RPCs or Edge Functions. Every policy needs a second-factor
-- session (see 20261204100100_auth_second_factor.sql).

create schema if not exists private;
revoke all on schema private from public, anon, authenticated;

create type public.user_role as enum ('customer', 'driver');
create type public.order_status as enum (
  'pending_payment', 'paid', 'payment_review', 'cancelled', 'refund_pending', 'refunded', 'completed'
);
create type public.delivery_status as enum ('unassigned', 'assigned', 'picked_up', 'delivered', 'cancelled');

-- Helpers -------------------------------------------------------------------

-- True only when this session passed password AND phone code.
create or replace function public.is_verified()
returns boolean
language sql stable
set search_path = ''
as $$
  select coalesce((auth.jwt() ->> 'second_factor')::boolean, false)
$$;

create or replace function private.touch_updated_at()
returns trigger language plpgsql set search_path = '' as $$
begin
  new.updated_at := now();
  return new;
end $$;

-- Profiles ------------------------------------------------------------------

create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  role public.user_role not null default 'customer',
  full_name text not null default '' check (char_length(full_name) <= 80),
  expo_push_token text check (
    expo_push_token is null or expo_push_token ~ '^Expo(nent)?PushToken\[[A-Za-z0-9_-]{10,}\]$'
  ),
  is_available boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create trigger profiles_touch before update on public.profiles
  for each row execute function private.touch_updated_at();

-- New users are ALWAYS customers. Sign-up metadata cannot pick a role;
-- drivers are promoted by the seed/admin script with the service role.
create or replace function private.handle_new_user()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (id, full_name)
  values (new.id, left(coalesce(new.raw_user_meta_data ->> 'full_name', ''), 80));
  return new;
end $$;

create trigger on_auth_user_created after insert on auth.users
  for each row execute function private.handle_new_user();

-- Catalogue -----------------------------------------------------------------

create table public.products (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 80),
  description text not null default '',
  category text not null default 'General',
  icon text not null default 'package',
  price_cents integer not null check (price_cents between 1 and 100000),
  currency text not null default 'cad' check (currency = 'cad'),
  active boolean not null default true,
  sort integer not null default 0,
  created_at timestamptz not null default now()
);

-- Orders --------------------------------------------------------------------

create table public.orders (
  id uuid primary key default gen_random_uuid(),
  customer_id uuid not null references public.profiles (id),
  customer_name text not null default '',
  status public.order_status not null default 'pending_payment',
  subtotal_cents integer not null check (subtotal_cents > 0),
  total_cents integer not null check (total_cents > 0 and total_cents <= 1000000),
  currency text not null default 'cad' check (currency = 'cad'),
  idempotency_key uuid not null,
  stripe_payment_intent_id text unique,
  stripe_refund_id text,
  dropoff_address text not null check (char_length(dropoff_address) between 5 and 200),
  dropoff_lat double precision not null check (dropoff_lat between -90 and 90),
  dropoff_lng double precision not null check (dropoff_lng between -180 and 180),
  last_error text,
  created_at timestamptz not null default now(),
  paid_at timestamptz,
  cancelled_at timestamptz,
  refunded_at timestamptz,
  updated_at timestamptz not null default now(),
  unique (customer_id, idempotency_key)
);
create index orders_customer_idx on public.orders (customer_id, created_at desc);
create trigger orders_touch before update on public.orders
  for each row execute function private.touch_updated_at();

create table public.order_items (
  id bigint generated always as identity primary key,
  order_id uuid not null references public.orders (id) on delete cascade,
  product_id uuid not null references public.products (id),
  product_name text not null,
  quantity integer not null check (quantity between 1 and 20),
  unit_price_cents integer not null check (unit_price_cents > 0)
);
create index order_items_order_idx on public.order_items (order_id);

-- Deliveries ----------------------------------------------------------------

create table public.deliveries (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null unique references public.orders (id) on delete cascade,
  driver_id uuid references public.profiles (id),
  driver_name text,
  status public.delivery_status not null default 'unassigned',
  pickup_address text not null default 'InstaSupply Hub, 200 Front St W, Toronto',
  pickup_lat double precision not null default 43.6447,
  pickup_lng double precision not null default -79.3863,
  dropoff_address text not null,
  dropoff_lat double precision not null,
  dropoff_lng double precision not null,
  created_at timestamptz not null default now(),
  assigned_at timestamptz,
  picked_up_at timestamptz,
  delivered_at timestamptz,
  cancelled_at timestamptz,
  updated_at timestamptz not null default now(),
  check (status in ('unassigned', 'cancelled') or driver_id is not null)
);
create index deliveries_driver_idx on public.deliveries (driver_id, status);
create trigger deliveries_touch before update on public.deliveries
  for each row execute function private.touch_updated_at();

-- Latest driver position per active delivery (one row, upserted).
create table public.delivery_locations (
  delivery_id uuid primary key references public.deliveries (id) on delete cascade,
  driver_id uuid not null references public.profiles (id),
  lat double precision not null check (lat between -90 and 90),
  lng double precision not null check (lng between -180 and 180),
  heading double precision,
  speed double precision,
  recorded_at timestamptz not null,
  updated_at timestamptz not null default now()
);

-- Stripe idempotency log. RLS on with no policies and no grants: only the
-- service role (webhook) can touch it.
create table public.payment_events (
  stripe_event_id text primary key,
  type text not null,
  order_id uuid,
  received_at timestamptz not null default now(),
  processed_at timestamptz,
  outcome text
);

-- Ownership helpers (security definer breaks RLS recursion between tables) ---

create or replace function private.is_order_customer(p_order uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.orders o where o.id = p_order and o.customer_id = auth.uid())
$$;

create or replace function private.is_order_driver(p_order uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.deliveries d where d.order_id = p_order and d.driver_id = auth.uid())
$$;

create or replace function private.can_see_location(p_delivery uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.deliveries d
    join public.orders o on o.id = d.order_id
    where d.id = p_delivery
      and d.status in ('assigned', 'picked_up')
      and (o.customer_id = auth.uid() or d.driver_id = auth.uid())
  )
$$;

grant usage on schema private to authenticated;
revoke execute on all functions in schema private from public, anon;
grant execute on function private.is_order_customer(uuid), private.is_order_driver(uuid),
  private.can_see_location(uuid) to authenticated;

-- RLS -------------------------------------------------------------------------

alter table public.profiles enable row level security;
alter table public.products enable row level security;
alter table public.orders enable row level security;
alter table public.order_items enable row level security;
alter table public.deliveries enable row level security;
alter table public.delivery_locations enable row level security;
alter table public.payment_events enable row level security;

create policy "own profile" on public.profiles for select to authenticated
  using (id = (select auth.uid()) and (select public.is_verified()));
create policy "update own profile" on public.profiles for update to authenticated
  using (id = (select auth.uid()) and (select public.is_verified()))
  with check (id = (select auth.uid()));

create policy "catalogue" on public.products for select to authenticated
  using (active and (select public.is_verified()));

create policy "customer or assigned driver" on public.orders for select to authenticated
  using ((select public.is_verified())
         and (customer_id = (select auth.uid()) or private.is_order_driver(id)));

create policy "items of visible orders" on public.order_items for select to authenticated
  using ((select public.is_verified())
         and (private.is_order_customer(order_id) or private.is_order_driver(order_id)));

create policy "driver or customer" on public.deliveries for select to authenticated
  using ((select public.is_verified())
         and (driver_id = (select auth.uid()) or private.is_order_customer(order_id)));

create policy "active delivery only" on public.delivery_locations for select to authenticated
  using ((select public.is_verified()) and private.can_see_location(delivery_id));

-- Table privileges: read-only for app users, plus two harmless profile columns.
revoke all on all tables in schema public from anon, authenticated;
grant select on public.profiles, public.products, public.orders, public.order_items,
  public.deliveries, public.delivery_locations to authenticated;
grant update (full_name, expo_push_token) on public.profiles to authenticated;

-- Realtime (RLS is applied per subscriber).
alter publication supabase_realtime add table public.orders, public.deliveries, public.delivery_locations;
alter table public.delivery_locations replica identity full;
