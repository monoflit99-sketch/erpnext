REVOKE EXECUTE ON FUNCTION public.ce_shop_order_status(uuid,uuid,text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.ce_shop_order_status(uuid,uuid,text) TO authenticated;
