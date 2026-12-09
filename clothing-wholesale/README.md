# Clothing wholesale implementation

## Scope
Configure native ERPNext Item templates and variants for size, colour and style; use stock UOM Nos with Dozen conversion 12, configurable carton conversions, Item Price and Pricing Rule for wholesale tiers, Warehouse and Stock Entry for stock movement, Sales Order/Delivery Note/Sales Invoice for sales, and Payment Entry for customer dues. Use BDT and configurable payment modes for cash, bank, bKash and Nagad. Payment modes record payments only, not payment gateway integration.

## Deployment decision pending
The develop branch requires Python >=3.14 and Frappe >=17.0.0-dev,<18.0.0. Use a compatible stable release for production after validation. ERPNext requires a persistent Frappe backend and workers; Vercel is not a drop-in host. Supabase PostgreSQL is not a verified replacement for the ERPNext database. Do not migrate or duplicate accounting or stock ledgers into Supabase without a tested architecture. Prefer native Frappe Docker deployment; optionally add a separate Vercel frontend via authenticated server-side ERPNext API calls. Never commit credentials.

## Acceptance tests (pending)
- Create a style with two colours and three sizes; verify six unique variants.
- Purchase two dozen units; verify 24 units received.
- Sell a dozen at the applicable wholesale price; verify stock, invoice and ledger balances.
- Record partial payment and verify outstanding balance.
- Return goods and verify stock and credit adjustments.
- Verify warehouse transfer and role permissions.

No runtime configuration or database changes are applied by this document.
