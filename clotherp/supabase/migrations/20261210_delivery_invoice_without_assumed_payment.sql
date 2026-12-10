-- Synchronize the already applied production accounting correction.
-- Requires existing ClothERP shop schema and private functions.
CREATE OR REPLACE FUNCTION cloth_private.ce_shop_order_status(c uuid, order_key uuid, next_status text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
    -- Delivery issues an invoice; actual payment must be recorded separately.
  end if;
  update public.ce_shop_orders set status=next_status,invoice_id=coalesce(inv,invoice_id) where id=order_key;
end $function$;
