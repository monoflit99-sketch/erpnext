alter table public.ce_shop_catalogue
  add column if not exists department text check (department in ('Women', 'Men', 'Unisex')),
  add column if not exists retail_price numeric(12,2) check (retail_price >= 0),
  add column if not exists description text,
  add column if not exists image_urls text[] not null default '{}';
