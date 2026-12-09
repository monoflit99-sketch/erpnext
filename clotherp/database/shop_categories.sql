begin;

create table public.ce_shop_categories (
  company_id uuid not null references public.ce_companies(id),
  name text not null,
  primary key (company_id, name)
);

insert into public.ce_shop_categories (company_id, name)
select distinct company_id, category from public.ce_shop_catalogue;

alter table public.ce_shop_categories add constraint ce_category_name_length
  check (name = btrim(name) and char_length(name) between 1 and 80) not valid;

alter table public.ce_shop_catalogue
  add column provisional_price boolean not null default false,
  add constraint ce_shop_catalogue_category
  foreign key (company_id, category) references public.ce_shop_categories(company_id, name)
  on update cascade;
create index ce_shop_catalogue_category_idx on public.ce_shop_catalogue(company_id, category);

alter table public.ce_shop_categories enable row level security;
revoke all on public.ce_shop_categories from public, anon, authenticated;
grant select, insert, update, delete on public.ce_shop_categories to authenticated;
create policy ce_manage_categories on public.ce_shop_categories for all to authenticated
  using (cloth_private.ce_role(company_id) in ('admin', 'manager'))
  with check (cloth_private.ce_role(company_id) in ('admin', 'manager'));

create function public.ce_remove_shop_category(c uuid, category_name text, replacement text)
returns void language plpgsql security invoker set search_path = '' as $$
begin
  if coalesce(cloth_private.ce_role(c), '') not in ('admin', 'manager') then
    raise exception 'Catalog management access required';
  end if;
  perform 1 from public.ce_shop_categories where company_id = c and name = category_name for update;
  if not found then raise exception 'Category no longer exists'; end if;
  if replacement is not null and replacement <> category_name then
    update public.ce_shop_catalogue set category = replacement
      where company_id = c and category = category_name;
  end if;
  delete from public.ce_shop_categories where company_id = c and name = category_name;
end;
$$;

create function public.ce_import_shop_catalogue(c uuid, designs jsonb)
returns integer language plpgsql security invoker set search_path = '' as $$
declare
  added integer;
  new_skus text[];
begin
  if coalesce(cloth_private.ce_role(c), '') not in ('admin', 'manager') then
    raise exception 'Catalog management access required';
  end if;
  if jsonb_typeof(designs) is distinct from 'array' or jsonb_array_length(designs) not between 1 and 200 then
    raise exception 'Provide 1 to 200 catalogue designs';
  end if;

  insert into public.ce_shop_categories (company_id, name)
  select distinct c, d.category
  from jsonb_to_recordset(designs) d(category text, id text)
  where not exists (select 1 from public.ce_items i where i.company_id = c and i.sku = upper(d.id))
  on conflict do nothing;

  with new_items as (
    insert into public.ce_items (company_id, sku, name, size, colour, price, wholesale_min, wholesale_price)
    select c, upper(d.id), d.name, coalesce(d.size, ''), coalesce(d.colour, ''), d.retail_price, d.minimum, d.price
    from jsonb_to_recordset(designs) d(id text, name text, size text, colour text, retail_price numeric, minimum integer, price numeric)
    on conflict (company_id, sku) do nothing
    returning id, sku
  )
  select array_agg(sku) into new_skus from new_items;

  insert into public.ce_shop_catalogue
    (company_id, item_id, name, category, size, colour, price, minimum, department, retail_price, description, image_urls, published, provisional_price)
  select c, i.id, d.name, d.category, d.size, d.colour, d.price, d.minimum, d.department,
    d.retail_price, d.description, d.image_urls, true, true
  from jsonb_to_recordset(designs) d(id text, name text, category text, size text, colour text, price numeric,
    minimum integer, department text, retail_price numeric, description text, image_urls text[])
  join public.ce_items i on i.company_id = c and i.sku = upper(d.id)
  where i.sku = any(new_skus);
  get diagnostics added = row_count;
  return added;
end;
$$;

revoke all on function public.ce_remove_shop_category(uuid,text,text), public.ce_import_shop_catalogue(uuid,jsonb) from public, anon;
grant execute on function public.ce_remove_shop_category(uuid,text,text), public.ce_import_shop_catalogue(uuid,jsonb) to authenticated;

-- Keep one compressed inventory photo per SKU. Scope replacement to managed items.
update storage.buckets set file_size_limit = 262144 where id = 'cloth-images';
create policy ce_replace_inventory_photo on storage.objects for update to authenticated
  using (bucket_id = 'cloth-images' and exists (
    select 1 from public.ce_items i
    where name = i.company_id::text || '/' || i.id::text || '.webp'
      and cloth_private.ce_role(i.company_id) in ('admin', 'manager')
  ))
  with check (bucket_id = 'cloth-images' and exists (
    select 1 from public.ce_items i
    where name = i.company_id::text || '/' || i.id::text || '.webp'
      and cloth_private.ce_role(i.company_id) in ('admin', 'manager')
  ));

commit;
