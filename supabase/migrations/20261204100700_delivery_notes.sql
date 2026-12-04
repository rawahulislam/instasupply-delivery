-- Jobsite delivery instructions (gate code, where to drop, who to call).
-- Written only by create-order (service role); read by the order's customer
-- and its assigned driver through the existing orders policy.
alter table public.orders
  add column delivery_notes text not null default ''
  check (char_length(delivery_notes) <= 280);
