-- Synchronize the applied production migration; RLS does not protect TRUNCATE.
REVOKE TRUNCATE, REFERENCES, TRIGGER ON TABLE public.ce_customer_addresses, public.ce_customer_basket, public.ce_customer_profiles, public.ce_customer_wishlist FROM authenticated, anon, PUBLIC;
