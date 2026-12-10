CREATE OR REPLACE FUNCTION cloth_private.ce_shop_checked_order(c uuid, token uuid, customer_data jsonb, cart jsonb, source text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $function$
DECLARE result jsonb;
BEGIN
  result := cloth_private.ce_create_shop_order(c,token,customer_data,cart,source);
  IF EXISTS (
    SELECT 1 FROM public.ce_shop_order_lines l
    JOIN public.ce_shop_orders o ON o.id=l.order_id
    LEFT JOIN public.ce_balances b ON b.company_id=o.company_id AND b.location_id=o.location_id AND b.item_id=l.item_id
    WHERE o.id=token AND o.company_id=c AND o.status='pending'
    GROUP BY l.item_id,b.qty HAVING sum(l.qty)>coalesce(b.qty,0)
  ) THEN RAISE EXCEPTION 'insufficient_stock'; END IF;
  IF source='website' AND (
    (result->>'subtotal')::numeric IS DISTINCT FROM (customer_data->>'reviewed_subtotal')::numeric OR
    (result->>'delivery_fee')::numeric IS DISTINCT FROM (customer_data->>'reviewed_fee')::numeric
  ) THEN RAISE EXCEPTION 'checkout_totals_changed'; END IF;
  RETURN result;
END;
$function$;