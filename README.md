# Restaurant POS SaaS

Multi-tenant Restaurant POS built with Next.js 16 (App Router, `--webpack`), strict TypeScript, and Supabase (Postgres, Auth, RLS, Realtime).

## Architecture

```mermaid
flowchart LR
  subgraph Client["Next.js App Router"]
    Auth["(auth): /login, /signup, /onboarding, /unauthorized"]
    Admin["(admin): /admin, /admin/menu, /admin/kitchen"]
    POS["(pos): /pos"]
    Kitchen["(kitchen): /kitchen (Realtime)"]
    Customer["(customer): /order"]
  end

  subgraph Shared["src/shared/ (Pure Logic & Guards)"]
    Menu["menu/ (price, modifiers, combos)"]
    Billing["billing/ (largest-remainder, CGST/SGST)"]
    Orders["orders/ (line snapshots, hashes)"]
    KitchenLogic["kitchen/ (station routing)"]
    Guards["auth/ (proxy, role-guard, session)"]
  end

  subgraph Supabase["Supabase"]
    RLS["Postgres RLS (Read-Only on Orders/Bills/KOTs)"]
    RPC["service_role Transactional RPCs"]
    RT["Realtime (kots, kot_lines)"]
  end

  Admin --> Shared
  POS --> Shared
  Kitchen --> Shared
  Auth --> Guards
  Client -->|"SELECT (authenticated)"| RLS
  Client -->|"Server Actions (verify session + role)"| RPC
  RT -->|"postgres_changes"| Kitchen
```

- **Service isolation**: `src/features/<service>/` modules cannot import from each other (enforced by `no-restricted-imports` in `eslint.config.mjs`). Shared domain logic lives in `src/shared/`.
- **Money & tax**: All prices are stored in integer minor units (paise), GST-exclusive. Discounts are spread across lines using the largest-remainder method; per GST-rate group, `CGST = half-up(taxable * rate / 2)` and `SGST = CGST` using integer arithmetic.

## Security Model

- **Tenant & outlet isolation**: Every tenant table includes `tenant_id` (and `outlet_id` where outlet-scoped) with composite foreign keys so rows cannot reference another tenant's or outlet's records.
- **Non-recursive RLS**: Policies look up membership via `security definer` functions (`current_user_tenant_id`, `current_user_role`, `current_user_outlet_id`) with `set search_path = ''`.
- **Read-only transactional tables**: `floor_tables`, `orders`, `order_lines`, `bills`, `payments`, `kitchen_stations`, `item_station_assignments`, `kots`, `kot_lines`, and `audit_logs` have no client write policies. All writes go through `service_role` RPCs after Server Actions verify session, role, tenant, and outlet.
- **Kitchen billing restriction**: The `kitchen` role is excluded from `SELECT` on `bills` and `payments` and sees no prices on `/kitchen`.
- **Idempotency & audit**: Order creation, `send_to_kitchen`, and `record_payment` use `idempotency_key` + `request_hash` (reusing a key with different data raises an error). Discounts, voids, and sent-line cancellations require a reason and write to append-only `audit_logs`.

## Screenshots

- _TODO: Add `/pos` screenshot_
- _TODO: Add `/kitchen` live display screenshot_
- _TODO: Add `/admin/menu` screenshot_

## Running Tests & Checks

All tests run via Vitest (unit tests + live integration/RLS tests against a hosted Supabase dev project). **There are no browser end-to-end tests** (Playwright is not configured).

```bash
npm run lint       # ESLint (including cross-service import checks)
npm run typecheck  # tsc --noEmit
npm test           # Vitest unit + live Supabase RLS/RPC concurrency tests
npm run build      # next build --webpack
```

## Demo Seed Script

Set `DEMO_SEED_PASSWORD` in `.env.local` (minimum 8 characters), then run:

```bash
node scripts/seed-demo.ts
```

- Scoped strictly to `Demo Spice Kitchen` (`00000000-0000-4000-8000-00000000d001`) and refuses to run if that ID belongs to another tenant name.
- Re-running resets demo staff passwords and clears only the demo tenant's orders, KOTs, bills, and payments, then frees its tables.
- Seeds logins for `manager`, `cashier`, `waiter`, and `kitchen` (not `owner`):
  - `manager@demo-spice.local`
  - `cashier@demo-spice.local`
  - `waiter@demo-spice.local`
  - `kitchen@demo-spice.local`

## Vercel Deployment

1. Connect the repository in Vercel with **Build Command**: `npm run build` (uses `next build --webpack`).
2. Configure the required environment variables in Vercel Project Settings:
   - `NEXT_PUBLIC_SUPABASE_URL`
   - `NEXT_PUBLIC_SUPABASE_ANON_KEY`
   - `SUPABASE_SERVICE_ROLE_KEY` (Server-only; never prefix with `NEXT_PUBLIC_`)
3. Apply all SQL migrations in `supabase/migrations/` (`0001` through `0017`) to your target Supabase project.

## Known Limits

- **Online only**: No offline queue or local-first sync.
- **Payments recorded, not processed**: Records `cash`, `upi`, and `card` tenders without a payment gateway integration.
- **Out of scope**: Table merging, bill splitting by item or seat, refunds, and service charge.
- **No browser E2E tests**: Auth, RLS, concurrency, and domain rules are verified via Vitest unit and live Supabase RPC tests.
