# Restaurant POS SaaS

Multi-tenant, multi-outlet Restaurant POS built with Next.js 16 (App Router, `--webpack`), React 19, strict TypeScript, and Supabase (Postgres, Auth, RLS, Realtime).

---

## Features

- **Multi-tenant & multi-outlet**: Isolated restaurant tenants with outlet-level staff scoping, menu price/availability overrides, and kitchen stations.
- **Role-based access control**: 5 roles (`owner`, `manager`, `cashier`, `waiter`, `kitchen`) enforced in middleware, Server Actions, RPCs, and Postgres RLS.
- **Menu & modifiers**: Categories, items, veg/non-veg indicators, variants, modifier groups (min/max rules), combos, and per-outlet overrides.
- **POS workspace**: Desktop counter ledger and responsive mobile/tableside waiter view; floor tables + takeaway, unsent line editing, table transfers, and idempotent order creation.
- **Kitchen Display System (KDS)**: Real-time KOTs via Supabase Realtime, station routing (including combo component splitting), ticket age timers, modifier/note display, and zero prices on `/kitchen`.
- **GST billing & payments**: Integer-paise GST-exclusive pricing, server-computed `CGST` + `SGST` per GST-rate group, largest-remainder pre-tax discounts, split/partial payments (`cash`, `upi`, `card`), and append-only `audit_logs` for discounts, voids, and sent-line cancellations.

## Stack

- **Frontend / Server**: Next.js `16.5.x` (App Router, `--webpack`), React `19.3.x`, TypeScript `6.x` (strict), Zod `4.x`
- **Backend / Database**: Supabase (Postgres, Auth, Row-Level Security, Realtime)
- **Testing & Quality**: Vitest `5.x`, Testing Library, ESLint `9.x`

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

  subgraph Shared["src/shared/ (Pure Logic, Guards & UI)"]
    Menu["menu/ (price, modifiers, combos, schemas)"]
    Orders["orders/ (line snapshots, request hashes)"]
    Guards["auth/ (route-guard, role-guard, session)"]
    UI["ui/ (AppHeader, VegDot, StatusAlert, SVG icons)"]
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

- **Service isolation**: `src/features/<service>/` modules cannot import from each other (enforced by `no-restricted-imports` in `eslint.config.mjs`). Shared domain logic and UI primitives live in `src/shared/`.
- **Money & tax**: All prices are stored in integer minor units (paise), GST-exclusive. Discounts are spread across lines using the largest-remainder method; per GST-rate group, `CGST = half-up(taxable * rate / 2)` and `SGST = CGST` using integer arithmetic on the server.

## Security Model

- **Tenant & outlet isolation**: Every tenant table includes `tenant_id` (and `outlet_id` where outlet-scoped) with composite foreign keys so rows cannot reference another tenant's or outlet's records.
- **Non-recursive RLS**: Policies look up membership via `security definer` functions (`current_user_tenant_id`, `current_user_role`, `current_user_outlet_id`) with `set search_path = ''`.
- **Read-only transactional tables**: `floor_tables`, `orders`, `order_lines`, `bills`, `payments`, `kitchen_stations`, `item_station_assignments`, `kots`, `kot_lines`, and `audit_logs` have no client write policies. All writes go through `service_role` RPCs after Server Actions verify session, role, tenant, and outlet.
- **Kitchen billing restriction**: The `kitchen` role is excluded from `SELECT` on `bills` and `payments` and sees no prices on `/kitchen`.
- **Owner-only staff emails**: Staff email lookups on `/admin` happen server-side for `owner` accounts only, scoped strictly to members of the owner's own tenant.
- **Idempotency & audit**: Order creation, `send_to_kitchen`, and `record_payment` use `idempotency_key` + `request_hash` (reusing a key with different data raises an error). Discounts, voids, and sent-line cancellations require a reason and write to append-only `audit_logs`.

---

## Setup from Zero

### Prerequisites

- **Node.js**: `v22+` (verified on `v24.22.1`)
- **npm**: `v10+` (verified on `v11.19.1`)
- **Git**
- A **Supabase** project (free tier works)

### 1. Clone and install dependencies

```bash
git clone <your-repo-url>
cd RestaurantPOS
npm ci
```

### 2. Set up the database (fresh Supabase project)

1. Open your Supabase Dashboard → **SQL Editor**.
2. Copy the entire contents of `supabase/setup.sql` and run it.

> `supabase/setup.sql` is generated from `supabase/migrations/*.sql` (`0001` through `0017`) via `npm run db:bundle` and is **for a fresh/empty Supabase project only**. For an already-migrated database, apply incremental files from `supabase/migrations/` instead.

### 3. Configure environment variables

Copy `.env.example` to `.env.local`:

```bash
cp .env.example .env.local
```

Fill in the values in `.env.local`:

| Variable | Where to find it |
|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | Supabase Dashboard → **Project Settings → API → Project URL** |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Supabase Dashboard → **Project Settings → API → Project API keys → `anon` `public`** |
| `SUPABASE_SERVICE_ROLE_KEY` | Supabase Dashboard → **Project Settings → API → Project API keys → `service_role` `secret`** *(server-only; never expose to client)* |
| `DEMO_SEED_PASSWORD` | Any password (minimum 8 characters) used by `scripts/seed-demo.ts` |

### 4. Configure Supabase Auth

In Supabase Dashboard → **Authentication → Providers → Email**:
- Ensure **Email** sign-in is enabled.
- For instant local/demo sign-ups without email verification, disable **Confirm email** (or leave enabled if you configure SMTP and confirm via inbox).

### 5. Seed demo data (optional)

```bash
node scripts/seed-demo.ts
```

- Scoped strictly to `Demo Spice Kitchen` (`00000000-0000-4000-8000-00000000d001`) and refuses to run if that ID belongs to another tenant name.
- Re-running resets demo staff passwords to `DEMO_SEED_PASSWORD` and clears only the demo tenant's orders, KOTs, bills, and payments, then frees its tables.
- Creates logins for:
  - `manager@demo-spice.local`
  - `cashier@demo-spice.local`
  - `waiter@demo-spice.local`
  - `kitchen@demo-spice.local`

### 6. Run locally

```bash
npm run dev
```

Or build and run the production server:

```bash
npm run build
npm run start
```

Open `http://localhost:3000`. New restaurant owners can register at `/signup` and complete `/onboarding`.

### 7. Run checks & tests

```bash
npm run lint       # ESLint (including cross-service import checks)
npm run typecheck  # tsc --noEmit
npm test           # Vitest unit, component, and live Supabase RLS/RPC tests
npm run build      # next build --webpack
```

> **Note:** `npm test` runs live tests against the Supabase project in `.env.local` (creating and cleaning up temporary test tenants/users). If your hosted Supabase project hits Auth rate limits under parallel workers, run sequentially:
> ```bash
> npx vitest run --maxWorkers=1 --hookTimeout=30000
> ```

### 8. Deploy to Vercel

1. Import the repository in Vercel with **Build Command**: `npm run build` (`next build --webpack`).
2. Add environment variables in Vercel Project Settings:
   - `NEXT_PUBLIC_SUPABASE_URL`
   - `NEXT_PUBLIC_SUPABASE_ANON_KEY`
   - `SUPABASE_SERVICE_ROLE_KEY` *(Server-only; never prefix with `NEXT_PUBLIC_`)*
3. Ensure `supabase/setup.sql` has been applied to your production Supabase project.

---

## User Guide by Role

| Role | Allowed Routes | Key Capabilities |
|---|---|---|
| **owner** | `/admin`, `/admin/menu`, `/admin/kitchen`, `/pos`, `/kitchen` | Create outlets and staff accounts; view staff emails; manage shared menu (categories, items, variants, modifiers, combos) and overrides across all outlets; manage kitchen stations; switch outlets on `/pos` and `/kitchen`; full POS & Kitchen actions. |
| **manager** | `/admin`, `/admin/menu`, `/admin/kitchen`, `/pos`, `/kitchen` | Scoped to assigned outlet; edit outlet item/variant price & availability overrides; create/rename kitchen stations and assign items; apply bill discounts, void orders/bills, cancel sent KOT lines, and record payments. |
| **cashier** | `/pos` | Create/edit orders, add variants/modifiers/combos, transfer tables, send orders to kitchen, generate bills, and record `cash` / `upi` / `card` payments (including split payments). Cannot discount, void, or cancel sent lines. |
| **waiter** | `/pos` | Create/edit orders, add/update/remove unsent lines, transfer tables, send orders to kitchen, and generate bills once all lines are sent. Cannot discount, void, cancel sent lines, or record payments. |
| **kitchen** | `/kitchen` | View live KOTs by station with age timers, modifiers, notes, and cancelled-line alerts; advance tickets (`Start Preparing` → `Mark Ready`). Cannot view prices, bills, or payments. |

---

## Demo Screenshots

| Screen | Preview |
|---|---|
| **POS Desktop** (`/pos` — active order with modifier & live ledger) | ![POS Desktop workspace showing floor tables, menu catalog, and active order ledger](docs/screenshots/pos-desktop.png) |
| **Waiter Mobile POS** (`/pos` — `390px` tableside view with sticky bottom bar) | ![Waiter mobile POS view showing floor tables, menu list, and sticky order summary bar](docs/screenshots/pos-waiter-mobile.png) |
| **Kitchen Display** (`/kitchen` — live KOTs with modifiers and zero prices) | ![Kitchen Display showing live KOT cards with modifiers and no prices](docs/screenshots/kitchen-display.png) |
| **Admin Outlets & Staff** (`/admin` — manager view scoped to assigned outlet) | ![Admin Outlets and Staff page showing assigned outlet card](docs/screenshots/admin-outlets.png) |
| **Admin Menu & Overrides** (`/admin/menu` — items, modifiers, and outlet overrides) | ![Admin Menu page showing items, veg indicators, modifier groups, and outlet overrides](docs/screenshots/admin-menu.png) |
| **Admin Kitchen Routing** (`/admin/kitchen` — stations and item assignments) | ![Admin Kitchen Routing page showing stations, rename forms, and item assignments](docs/screenshots/admin-kitchen.png) |

---

## Known Limits & Troubleshooting

### Known Limits
- **Online only**: No offline queue or local-first sync.
- **Payments recorded, not processed**: Records `cash`, `upi`, and `card` tenders without a payment gateway integration.
- **Out of scope**: Table merging, bill splitting by item or seat, refunds, service charge, and customer self-ordering (`/order` is a placeholder).
- **No browser E2E tests**: Playwright and pgTAP are not configured; auth, RLS, concurrency, and domain rules are verified via Vitest unit, component, and live Supabase RPC tests.

### Troubleshooting
- **`AuthApiError: Request rate limit reached` during `npm test`**: Hosted Supabase limits concurrent Auth sign-ins. Run `npx vitest run --maxWorkers=1 --hookTimeout=30000`.
- **`Missing DEMO_SEED_PASSWORD in .env.local`**: Set `DEMO_SEED_PASSWORD` (at least 8 characters) in `.env.local` before running `node scripts/seed-demo.ts`.
- **`supabase/setup.sql` errors on an existing database**: `setup.sql` is for fresh/empty projects only. Use incremental files in `supabase/migrations/` on existing databases.
- **UI/Test `supabase/setup.sql` mismatch error**: If you add a migration to `supabase/migrations/`, run `npm run db:bundle` to regenerate `supabase/setup.sql`.
