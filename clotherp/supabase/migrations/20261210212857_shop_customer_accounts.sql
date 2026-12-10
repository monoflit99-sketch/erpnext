-- Associate new online orders with the authenticated buyer at insert time.
-- Historical guest orders have no verified account owner.
alter table public.ce_shop_orders
  add column customer_user_id uuid references auth.users(id) on delete set null;

create index ce_shop_orders_customer_history
  on public.ce_shop_orders (customer_user_id, created_at desc, id)
  where customer_user_id is not null;

create function cloth_private.ce_shop_order_customer()
returns trigger language plpgsql security invoker set search_path = ''
as $$
begin
  new.customer_user_id := case when new.channel = 'website' then auth.uid() end;
  return new;
end;
$$;

revoke all on function cloth_private.ce_shop_order_customer() from public, anon, authenticated;

create trigger ce_shop_order_customer
before insert on public.ce_shop_orders
for each row execute function cloth_private.ce_shop_order_customer();

create policy ce_customer_own_orders on public.ce_shop_orders
  for select to authenticated
  using (customer_user_id = (select auth.uid()));

-- ce_staff_order_lines already uses parent-order visibility. This grants
-- buyers access to their own line items through the same parent-order RLS.

-- Existing listings have no recorded publication date.
alter table public.ce_shop_catalogue add column created_at timestamptz;
alter table public.ce_shop_catalogue alter column created_at set default now();
