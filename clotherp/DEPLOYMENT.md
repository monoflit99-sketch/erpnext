# Deployment

ClothERP is a static Next.js export with Supabase backend. Build from clotherp using Node 22, npm install, npm run build; output out/. Set NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY at build time. Never expose a service role key. Vercel Hobby is non-commercial only; for business use consider a static host whose current free terms allow commercial use, such as Cloudflare Pages, subject to verification. Configure auth site URL and redirects to the chosen HTTPS domain. Create administrator Auth account and disable open registration if private. Before launch require successful audit/build on latest commit, committed lockfile, transaction and tenant isolation tests, barcode scan validation, backup plan. Costing uses per-warehouse weighted average; purchase returns remove stock at current average and report variance against supplier credit. Profit is an all-time operating estimate, not statutory accounts. No payment gateway is connected.

## Hoor Fashion storefront

The storefront is at `/` and `/shop`. All staff work through `/trade` with one Supabase Auth session. The previous workspace URLs redirect to the corresponding dashboard sections.

On a new database, apply the ClothERP and catalogue migrations, then apply `database/storefront.sql`, `database/shop_orders.sql`, `database/shop_checkout_totals.sql`, `database/shop_categories.sql`, and `database/hoor_staff_workspace.sql` in that order. Apply the files in `supabase/migrations/` in filename order. Provision the Hoor Fashion company, dispatch warehouse and staff membership before enabling the storefront. Add the verified company ID to `cloth_private.ce_storefront_owners` to authorize the company for the storefront and the Hoor Fashion dashboard. Authorize the production `/trade?setup-password=1` URL in Supabase Auth for staff invitations and password resets.

Under **Products**, manage listings and categories, or import the supplied collection designs into a new store. The catalogue import skips existing SKUs. Confirm prices and receive inventory before accepting orders. Under **Settings → Storefront**, configure delivery fees, COD and the WhatsApp business number.

The seven catalogue PDFs are represented by compressed static WebP assets on Cloudflare. Supabase stores the listing data and photo paths. Private inventory photos are compressed before upload, capped at 256 KiB and replaced at a stable path per inventory SKU. Original PDF files do not need to be deployed.

Website COD creates a pending order. Confirm after checking the shipping address to reserve stock. Cancelling a reserved order restores stock, and marking an order delivered issues an invoice for the merchandise. Record actual receipts under Finance. Delivery fees are tracked separately on the order. For WhatsApp sales, enter the received order under **Orders → Manual order**.

## Customer accounts

Allow email sign-ups in Supabase Auth and add the production `/account` and `/account?reset=1` URLs to the redirect allowlist. The customer registration flow uses email confirmation when enabled in the project. Staff workspace access continues to require existing staff membership.

Signed-in customers can view orders placed after the customer accounts migration, download issued merchandise invoices and reorder available variants. Guest orders and orders placed through WhatsApp remain available through the staff order workflow. The customer profile can store one delivery address for future checkout.
