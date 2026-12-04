-- Cancel orders that were never paid after 30 minutes. If Stripe still
-- charges one later, the webhook sees a cancelled order and refunds it.
create extension if not exists pg_cron with schema pg_catalog;

select cron.schedule(
  'expire-stale-orders',
  '*/10 * * * *',
  $$ select public.expire_stale_orders(); $$
);
