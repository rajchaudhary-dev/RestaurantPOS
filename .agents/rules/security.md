---
trigger: always_on
---
# Security
- Every tenant table has `tenant_id`, RLS enabled, and allow + deny tests.
- Roles: owner, manager, cashier, waiter, kitchen. Enforce on server and in RLS, not just UI.
- Roles come from a protected table, never from user-editable metadata.
- The Supabase service role key is server-only. Never commit secrets.
- Schema changes only through migrations.
- Payments, order creation and webhooks are idempotent; verify webhook signatures.
- Voids, discounts and refunds are written to an append-only audit log.
- Run the Cloudflare security audit after any phase touching auth, data or payments.
