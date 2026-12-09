begin;

create function cloth_private.ce_hoor_staff_workspace() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('company_id', m.company_id, 'role', m.role)
  from cloth_private.ce_storefront_owners o
  join public.ce_members m on m.company_id = o.company_id
  where m.user_id = auth.uid() and m.role in ('admin', 'manager', 'sales', 'accountant')
  order by (exists (
    select 1 from public.ce_shop_settings s where s.company_id = m.company_id and s.active
  )) desc, m.company_id
  limit 1
$$;

revoke all on function cloth_private.ce_hoor_staff_workspace() from public, anon;
grant execute on function cloth_private.ce_hoor_staff_workspace() to authenticated;

create function public.ce_hoor_staff_workspace() returns jsonb
language sql stable security invoker set search_path = '' as $$
  select cloth_private.ce_hoor_staff_workspace()
$$;

revoke all on function public.ce_hoor_staff_workspace() from public, anon;
grant execute on function public.ce_hoor_staff_workspace() to authenticated;

alter policy ce_replace_inventory_photo on storage.objects
  using (bucket_id = 'cloth-images' and exists (
    select 1 from public.ce_items i
    where storage.objects.name = i.company_id::text || '/' || i.id::text || '.webp'
      and cloth_private.ce_role(i.company_id) in ('admin', 'manager')
  ))
  with check (bucket_id = 'cloth-images' and exists (
    select 1 from public.ce_items i
    where storage.objects.name = i.company_id::text || '/' || i.id::text || '.webp'
      and cloth_private.ce_role(i.company_id) in ('admin', 'manager')
  ));

-- The storefront and counter use the same wholesale amounts and minimums.
grant update (price, wholesale_price, wholesale_min) on public.ce_items to authenticated;

create function cloth_private.ce_sync_listing_prices() returns trigger
language plpgsql security invoker set search_path = '' as $$
begin
  update public.ce_items i
  set price = coalesce(new.retail_price, i.price),
      wholesale_price = new.price,
      wholesale_min = new.minimum
  where i.company_id = new.company_id and i.id = new.item_id;
  return new;
end;
$$;

revoke all on function cloth_private.ce_sync_listing_prices() from public, anon;
grant execute on function cloth_private.ce_sync_listing_prices() to authenticated;

create trigger ce_shop_listing_prices
after insert or update of price, retail_price, minimum on public.ce_shop_catalogue
for each row execute function cloth_private.ce_sync_listing_prices();

commit;
