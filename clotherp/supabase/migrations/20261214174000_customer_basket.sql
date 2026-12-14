create table public.ce_customer_basket (
 user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
 catalogue_id uuid not null references public.ce_shop_catalogue(id) on delete cascade,
 quantity integer not null check (quantity between 1 and 100000),
 primary key(user_id,catalogue_id)
);
alter table public.ce_customer_basket enable row level security;
revoke all on public.ce_customer_basket from public, anon;
grant select,insert,update,delete on public.ce_customer_basket to authenticated;
create policy ce_basket_owner on public.ce_customer_basket for all to authenticated
 using (user_id=(select auth.uid()))
 with check (user_id=(select auth.uid()) and exists (select 1 from public.ce_shop_catalogue c where c.id=catalogue_id and c.published));
comment on table public.ce_customer_basket is 'Private saved basket; quantities are customer intent only, not reservations or confirmed orders. Checkout must revalidate company, price, MOQ and stock.';
