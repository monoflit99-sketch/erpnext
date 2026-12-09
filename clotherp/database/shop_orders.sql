-- Authorize the company that may publish the public storefront from the Supabase SQL editor.
create table cloth_private.ce_storefront_owners (
  company_id uuid primary key references public.ce_companies(id)
);
revoke all on cloth_private.ce_storefront_owners from public, anon, authenticated;

create function cloth_private.ce_can_publish_store(c uuid) returns boolean
language sql stable security definer set search_path='' as $$
  select exists(select 1 from cloth_private.ce_storefront_owners where company_id=c)
$$;
revoke all on function cloth_private.ce_can_publish_store(uuid) from public, anon, authenticated;
grant execute on function cloth_private.ce_can_publish_store(uuid) to authenticated;

create table public.ce_shop_settings (
  company_id uuid primary key references public.ce_companies(id),
  location_id uuid not null,
  brand text not null check (length(trim(brand)) between 1 and 80),
  announcement text not null check (length(announcement) <= 160),
  headline text not null check (length(trim(headline)) between 1 and 100),
  intro text not null check (length(intro) <= 400),
  hero_url text check (hero_url ~ '^https://' and length(hero_url) <= 2000),
  dhaka_fee numeric(12,2) not null check (dhaka_fee >= 0),
  outside_fee numeric(12,2) not null check (outside_fee >= 0),
  whatsapp text check (whatsapp ~ '^8801[3-9][0-9]{8}$'),
  cod_enabled boolean not null default true,
  active boolean not null default false,
  foreign key (company_id, location_id) references public.ce_locations(company_id,id)
);
create unique index ce_one_active_shop on public.ce_shop_settings (active) where active;
alter table public.ce_shop_settings enable row level security;
revoke all on public.ce_shop_settings from anon, authenticated;
grant select, insert, update on public.ce_shop_settings to authenticated;
create policy ce_manage_shop on public.ce_shop_settings for all to authenticated
  using (cloth_private.ce_role(company_id) in ('admin','manager'))
  with check (cloth_private.ce_role(company_id) in ('admin','manager')
    and (not active or cloth_private.ce_can_publish_store(company_id)));

create table public.ce_shop_orders (
  id uuid primary key,
  company_id uuid not null references public.ce_companies(id),
  location_id uuid not null,
  invoice_id uuid,
  customer text not null,
  phone text not null,
  address text not null,
  district text not null,
  area text not null,
  zone text not null check (zone in ('dhaka','outside')),
  notes text not null,
  channel text not null check (channel in ('website','whatsapp','manual')),
  status text not null default 'pending' check (status in ('pending','confirmed','shipped','delivered','cancelled')),
  created_at timestamptz not null default now(),
  subtotal numeric(14,2) not null default 0,
  delivery_fee numeric(12,2) not null,
  foreign key (company_id,location_id) references public.ce_locations(company_id,id),
  foreign key (company_id,invoice_id) references public.ce_invoices(company_id,id)
);
create index ce_shop_orders_company_time on public.ce_shop_orders(company_id,created_at desc);
create table public.ce_shop_order_lines (
  order_id uuid not null references public.ce_shop_orders(id),
  catalogue_id uuid not null references public.ce_shop_catalogue(id),
  item_id uuid not null references public.ce_items(id),
  title text not null,
  size text,
  colour text,
  qty integer not null check (qty between 1 and 10000),
  price numeric(12,2) not null check (price >= 0),
  price_type text not null check (price_type in ('retail','wholesale')),
  primary key (order_id,catalogue_id)
);
alter table public.ce_shop_orders enable row level security;
alter table public.ce_shop_order_lines enable row level security;
revoke all on public.ce_shop_orders, public.ce_shop_order_lines from anon, authenticated;
grant select on public.ce_shop_orders, public.ce_shop_order_lines to authenticated;
create policy ce_staff_orders on public.ce_shop_orders for select to authenticated
  using (cloth_private.ce_role(company_id) in ('admin','manager','sales'));
create policy ce_staff_order_lines on public.ce_shop_order_lines for select to authenticated
  using (exists (select 1 from public.ce_shop_orders where id=order_id));

-- Public projection excludes warehouse, member, and customer data.
create function cloth_private.ce_shop_public() returns jsonb
language sql stable security definer set search_path='' as $$
  select jsonb_build_object(
    'company_id', s.company_id, 'brand', s.brand, 'announcement', s.announcement,
    'headline', s.headline, 'intro', s.intro, 'hero_url', s.hero_url,
    'dhaka_fee', s.dhaka_fee, 'outside_fee', s.outside_fee, 'whatsapp', s.whatsapp,
    'cod_enabled', s.cod_enabled,
    'stock', coalesce((select jsonb_object_agg(c.id,coalesce(b.qty,0))
      from public.ce_shop_catalogue c left join public.ce_balances b
        on b.company_id=c.company_id and b.item_id=c.item_id and b.location_id=s.location_id
      where c.company_id=s.company_id and c.published), '{}'::jsonb))
  from public.ce_shop_settings s where s.active and cloth_private.ce_can_publish_store(s.company_id);
$$;

create function cloth_private.ce_create_shop_order(c uuid, token uuid, customer_data jsonb, cart jsonb, source text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  shop public.ce_shop_settings%rowtype;
  line record;
  existing public.ce_shop_orders%rowtype;
  order_zone text := customer_data->>'zone';
  buyer text := trim(coalesce(customer_data->>'customer',''));
  mobile text := regexp_replace(coalesce(customer_data->>'phone',''),'[[:space:]-]','','g');
  addr text := trim(coalesce(customer_data->>'address',''));
  dist text := trim(coalesce(customer_data->>'district',''));
  upazila text := trim(coalesce(customer_data->>'area',''));
  note text := trim(coalesce(customer_data->>'notes',''));
  unit numeric;
  fee numeric;
  sub numeric := 0;
begin
  if source is null or source not in ('website','whatsapp','manual') then raise exception 'invalid_channel'; end if;
  if source <> 'website' and coalesce(cloth_private.ce_role(c),'') not in ('admin','manager','sales') then
    raise exception 'staff_required';
  end if;
  select * into shop from public.ce_shop_settings where company_id=c;
  if not found or (source='website' and (not shop.active or not shop.cod_enabled or not cloth_private.ce_can_publish_store(c))) then
    raise exception 'checkout_unavailable';
  end if;
  if token is null or order_zone is null or order_zone not in ('dhaka','outside') or
    length(buyer) not between 2 and 100 or mobile !~ '^(\+?88)?01[3-9][0-9]{8}$' or
    length(addr) not between 5 and 500 or length(dist) not between 2 and 80 or
    length(upazila) not between 2 and 100 or length(note)>500 or
    (order_zone='dhaka' and lower(dist) not in ('dhaka','ঢাকা')) then
    raise exception 'invalid_customer_details';
  end if;
  if jsonb_typeof(cart) is distinct from 'array' then raise exception 'invalid_cart'; end if;
  if jsonb_array_length(cart) not between 1 and 50 then raise exception 'invalid_cart'; end if;
  select * into existing from public.ce_shop_orders where id=token and company_id=c and channel=source;
  if found then
    return jsonb_build_object('id',existing.id,'subtotal',existing.subtotal,'delivery_fee',existing.delivery_fee);
  end if;
  fee := case order_zone when 'dhaka' then shop.dhaka_fee else shop.outside_fee end;
  insert into public.ce_shop_orders(id,company_id,location_id,customer,phone,address,district,area,zone,notes,channel,delivery_fee)
    values(token,c,shop.location_id,buyer,mobile,addr,dist,upazila,order_zone,note,source,fee)
    on conflict (id) do nothing;
  if not found then
    select * into strict existing from public.ce_shop_orders where id=token and company_id=c and channel=source;
    return jsonb_build_object('id',existing.id,'subtotal',existing.subtotal,'delivery_fee',existing.delivery_fee);
  end if;
  for line in
    select x.id,x.qty,x.mode,p.item_id,p.name,p.colour,p.size,p.minimum,p.price,p.retail_price,
      coalesce(b.qty,0) as available
    from jsonb_to_recordset(cart) as x(id uuid,qty integer,mode text)
    left join public.ce_shop_catalogue p on p.id=x.id and p.company_id=c and (p.published or source<>'website')
    left join public.ce_balances b on b.company_id=c and b.item_id=p.item_id and b.location_id=shop.location_id
    order by x.id
  loop
    if line.item_id is null or line.qty is null or line.qty not between 1 and 10000 or
       line.mode is null or line.mode not in ('retail','wholesale') then raise exception 'invalid_cart'; end if;
    if line.qty > line.available then raise exception 'insufficient_stock'; end if;
    if line.mode='wholesale' and line.qty<line.minimum then raise exception 'wholesale_minimum'; end if;
    unit := case line.mode when 'wholesale' then line.price else line.retail_price end;
    if unit is null then raise exception 'price_unavailable'; end if;
    insert into public.ce_shop_order_lines values(token,line.id,line.item_id,line.name,line.size,line.colour,line.qty,unit,line.mode);
    sub := sub+unit*line.qty;
  end loop;
  update public.ce_shop_orders set subtotal=sub where id=token;
  return jsonb_build_object('id',token,'subtotal',sub,'delivery_fee',fee);
end $$;

create function cloth_private.ce_shop_order_status(c uuid, order_key uuid, next_status text)
returns void language plpgsql security definer set search_path='' as $$
declare
  order_row public.ce_shop_orders%rowtype;
  line record;
  inv uuid;
  party uuid;
begin
  if coalesce(cloth_private.ce_role(c),'') not in ('admin','manager','sales') then raise exception 'staff_required'; end if;
  select * into strict order_row from public.ce_shop_orders where company_id=c and id=order_key for update;
  if next_status=order_row.status then return; end if;
  if next_status is null or not (
    (order_row.status='pending' and next_status in ('confirmed','cancelled')) or
    (order_row.status='confirmed' and next_status in ('shipped','cancelled')) or
    (order_row.status='shipped' and next_status in ('delivered','cancelled'))
  ) then raise exception 'invalid_order_transition'; end if;
  if next_status='confirmed' then
    for line in select item_id,sum(qty)::integer as qty from public.ce_shop_order_lines where order_id=order_key group by item_id order by item_id loop
      update public.ce_balances set qty=qty-line.qty
        where company_id=c and item_id=line.item_id and location_id=order_row.location_id and qty>=line.qty;
      if not found then raise exception 'insufficient_stock'; end if;
    end loop;
  elsif next_status='cancelled' and order_row.status in ('confirmed','shipped') then
    for line in select item_id,sum(qty)::integer as qty from public.ce_shop_order_lines where order_id=order_key group by item_id order by item_id loop
      update public.ce_balances set qty=qty+line.qty
        where company_id=c and item_id=line.item_id and location_id=order_row.location_id;
      if not found then raise exception 'missing_stock_balance'; end if;
    end loop;
  elsif next_status='delivered' then
    select id into party from public.ce_parties where company_id=c and kind='customer' and phone=order_row.phone order by id limit 1;
    if party is null then
      insert into public.ce_parties(company_id,kind,name,phone) values(c,'customer',order_row.customer,order_row.phone) returning id into party;
    end if;
    insert into public.ce_invoices(company_id,party_id,kind,total,created_by)
      values(c,party,'sale',order_row.subtotal,auth.uid()) returning id into inv;
    insert into public.ce_lines(company_id,invoice_id,item_id,location_id,qty,unit_price)
      select c,inv,item_id,order_row.location_id,qty,price from public.ce_shop_order_lines where order_id=order_key order by item_id;
    if order_row.subtotal>0 then
      insert into public.ce_payments(company_id,invoice_id,amount,method) values(c,inv,order_row.subtotal,'cash');
    end if;
  end if;
  update public.ce_shop_orders set status=next_status,invoice_id=coalesce(inv,invoice_id) where id=order_key;
end $$;

revoke all on function cloth_private.ce_shop_public(), cloth_private.ce_create_shop_order(uuid,uuid,jsonb,jsonb,text), cloth_private.ce_shop_order_status(uuid,uuid,text) from public;
grant execute on function cloth_private.ce_shop_public(), cloth_private.ce_create_shop_order(uuid,uuid,jsonb,jsonb,text) to anon, authenticated;
grant execute on function cloth_private.ce_shop_order_status(uuid,uuid,text) to authenticated;

create function public.ce_shop_public() returns jsonb language sql stable security invoker set search_path=''
begin atomic select cloth_private.ce_shop_public(); end;
create function public.ce_create_shop_order(c uuid, token uuid, customer_data jsonb, cart jsonb, source text)
returns jsonb language sql security invoker set search_path=''
begin atomic select cloth_private.ce_create_shop_order(c,token,customer_data,cart,source); end;
create function public.ce_shop_order_status(c uuid, order_key uuid, next_status text)
returns void language sql security invoker set search_path=''
begin atomic select cloth_private.ce_shop_order_status(c,order_key,next_status); end;

revoke all on function public.ce_shop_public(),public.ce_create_shop_order(uuid,uuid,jsonb,jsonb,text),public.ce_shop_order_status(uuid,uuid,text) from public;
grant execute on function public.ce_shop_public(),public.ce_create_shop_order(uuid,uuid,jsonb,jsonb,text) to anon,authenticated;
grant execute on function public.ce_shop_order_status(uuid,uuid,text) to authenticated;

-- Retain historical quotations for staff records and close new submissions.
revoke insert(catalogue_id,quantity), update(status) on public.ce_shop_requests from authenticated;

create function cloth_private.ce_shop_admin_settings(c uuid) returns jsonb
language sql stable security definer set search_path='' as $$
  select to_jsonb(s) from public.ce_shop_settings s where s.company_id=c
    and cloth_private.ce_role(c) in ('admin','manager','sales')
$$;
revoke all on function cloth_private.ce_shop_admin_settings(uuid) from public,anon,authenticated;
grant execute on function cloth_private.ce_shop_admin_settings(uuid) to authenticated;
create function public.ce_shop_admin_settings(c uuid) returns jsonb
language sql stable security invoker set search_path=''
begin atomic select cloth_private.ce_shop_admin_settings(c); end;
revoke all on function public.ce_shop_admin_settings(uuid) from public,anon,authenticated;
grant execute on function public.ce_shop_admin_settings(uuid) to authenticated;
