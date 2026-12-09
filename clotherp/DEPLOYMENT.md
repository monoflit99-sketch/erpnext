# Deployment

ClothERP is a static Next.js export with Supabase backend. Build from clotherp using Node 22, npm install, npm run build; output out/. Set NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY at build time. Never expose a service role key. Vercel Hobby is non-commercial only; for business use consider a static host whose current free terms allow commercial use, such as Cloudflare Pages, subject to verification. Configure auth site URL and redirects to the chosen HTTPS domain. Create administrator Auth account and disable open registration if private. Before launch require successful audit/build on latest commit, committed lockfile, transaction and tenant isolation tests, barcode scan validation, backup plan. Costing uses per-warehouse weighted average; purchase returns remove stock at current average and report variance against supplier credit. Profit is an all-time operating estimate, not statutory accounts. No payment gateway is connected.

## Hoor Fashion storefront

The storefront is at `/` and `/shop`, staff sign-in is at `/trade`, and the original inventory workspace is at `/inventory`. Apply `database/storefront.sql`, `database/shop_orders.sql`, and `database/shop_checkout_totals.sql` in that order after the existing ClothERP and catalogue migrations.

For first-time setup, provision the owner's confirmed Supabase Auth account, sign in at `/trade`, and use Company setup to create the company and dispatch warehouse. As the project owner, authorize that company's verified UUID in the Supabase SQL editor before publishing:

```sql
insert into cloth_private.ce_storefront_owners (company_id)
values ('<verified-company-uuid>');
```

In Store administration, set the two delivery fees, checkout channels, and WhatsApp number. Use ERP purchases to receive stock into the chosen warehouse and Catalog to publish each variant with its own prices, minimum, and photos. Variants sharing a company, style name, department, and category appear together on the storefront. Publish the storefront after configuring the store.

Website COD creates a pending order. Confirm it after verifying the shipping address to reserve stock. Cancelling a reserved order makes those pieces available again. Marking an order delivered records the merchandise sale and COD payment in ClothERP. Delivery fees are tracked separately on the order. WhatsApp checkout opens a prefilled message. Staff enter received WhatsApp orders under Manual order and use the same order workflow.
