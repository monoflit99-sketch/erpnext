-- Verify the checkout totals the customer reviewed before accepting a COD order.
create or replace function cloth_private.ce_shop_checked_order(c uuid, token uuid, customer_data jsonb, cart jsonb, source text)
returns jsonb language plpgsql security definer set search_path=''
as $$
declare
  result jsonb;
begin
  result := cloth_private.ce_create_shop_order(c,token,customer_data,cart,source);
  if source='website' and (
    (result->>'subtotal')::numeric is distinct from (customer_data->>'reviewed_subtotal')::numeric or
    (result->>'delivery_fee')::numeric is distinct from (customer_data->>'reviewed_fee')::numeric
  ) then
    raise exception 'checkout_totals_changed';
  end if;
  return result;
end;
$$;

revoke all on function cloth_private.ce_shop_checked_order(uuid,uuid,jsonb,jsonb,text) from public,anon,authenticated;
grant execute on function cloth_private.ce_shop_checked_order(uuid,uuid,jsonb,jsonb,text) to anon,authenticated;

create or replace function public.ce_create_shop_order(c uuid, token uuid, customer_data jsonb, cart jsonb, source text)
returns jsonb language sql security invoker set search_path=''
begin atomic select cloth_private.ce_shop_checked_order(c,token,customer_data,cart,source); end;
