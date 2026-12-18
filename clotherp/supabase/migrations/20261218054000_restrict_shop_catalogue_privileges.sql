-- RLS does not protect TRUNCATE; browser roles do not need DDL-related privileges.
REVOKE TRUNCATE, REFERENCES, TRIGGER ON TABLE public.ce_shop_catalogue FROM authenticated, anon, PUBLIC;
