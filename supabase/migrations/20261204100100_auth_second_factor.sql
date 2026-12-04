-- Second factor without Supabase's paid phone-MFA add-on.
--
-- 1. User signs in with email + password (session A, amr = password).
-- 2. Session A calls begin_phone_challenge(): records a 10-minute challenge.
-- 3. App signs in with a phone OTP (session B, amr = otp).
-- 4. The custom access token hook marks session B as second_factor = true
--    ONLY if an open challenge exists, and binds the challenge to session B.
--
-- Password alone -> second_factor false. Phone code alone (no recent password
-- challenge) -> second_factor false. Every RLS policy requires true.

create table private.login_challenges (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  consumed_at timestamptz,
  session_id uuid unique
);
create index login_challenges_user_idx on private.login_challenges (user_id, created_at desc);

create or replace function public.begin_phone_challenge()
returns text
language plpgsql security definer set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_phone text;
  v_recent int;
begin
  if v_uid is null then
    raise exception 'not signed in' using errcode = '28000';
  end if;

  -- Must be a password session, not an OTP or refreshed second-factor session.
  if not exists (
    select 1 from jsonb_array_elements(coalesce(auth.jwt() -> 'amr', '[]'::jsonb)) a
    where a ->> 'method' = 'password'
  ) then
    raise exception 'password sign-in required' using errcode = '28000';
  end if;

  select u.phone into v_phone from auth.users u
  where u.id = v_uid and u.phone_confirmed_at is not null;

  if v_phone is null or v_phone = '' then
    return null; -- app must link and verify a phone first
  end if;

  select count(*) into v_recent from private.login_challenges
  where user_id = v_uid and created_at > now() - interval '15 minutes';
  if v_recent >= 5 then
    raise exception 'too many attempts, try again later' using errcode = '54000';
  end if;

  insert into private.login_challenges (user_id, expires_at)
  values (v_uid, now() + interval '10 minutes');

  return v_phone;
end $$;

revoke execute on function public.begin_phone_challenge() from public, anon;
grant execute on function public.begin_phone_challenge() to authenticated;

-- Custom access token hook. Enable it in Auth > Hooks (hosted) or config.jsonc (local).
create or replace function public.custom_access_token_hook(event jsonb)
returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_claims jsonb := coalesce(event -> 'claims', '{}'::jsonb);
  v_uid uuid := (event ->> 'user_id')::uuid;
  v_sid uuid := nullif(v_claims ->> 'session_id', '')::uuid;
  v_method text := event ->> 'authentication_method';
  v_verified boolean := false;
  v_role text;
begin
  if v_sid is not null then
    -- Already bound (token refresh of a verified session).
    select true into v_verified from private.login_challenges
    where session_id = v_sid and user_id = v_uid;

    -- Fresh phone-OTP sign-in: consume the newest open challenge.
    if not coalesce(v_verified, false) and v_method = 'otp' then
      update private.login_challenges
      set consumed_at = now(), session_id = v_sid
      where id = (
        select id from private.login_challenges
        where user_id = v_uid and consumed_at is null and expires_at > now()
        order by created_at desc limit 1
      )
      returning true into v_verified;
    end if;
  end if;

  select p.role::text into v_role from public.profiles p where p.id = v_uid;

  v_claims := jsonb_set(v_claims, '{second_factor}', to_jsonb(coalesce(v_verified, false)));
  v_claims := jsonb_set(v_claims, '{app_role}', coalesce(to_jsonb(v_role), 'null'::jsonb));
  return jsonb_set(event, '{claims}', v_claims);
end $$;


grant usage on schema public to supabase_auth_admin;
grant execute on function public.custom_access_token_hook(jsonb) to supabase_auth_admin;
revoke execute on function public.custom_access_token_hook(jsonb) from public, anon, authenticated;

-- Future tables are not readable by API roles unless granted explicitly.
alter default privileges in schema public revoke all on tables from anon, authenticated;
alter default privileges in schema public revoke execute on functions from public, anon, authenticated;
