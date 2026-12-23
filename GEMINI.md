# Restaurant POS SaaS

Act as a senior full-stack engineer building a production-grade, multi-tenant restaurant POS.

## Stack
Next.js (App Router), React, TypeScript (strict), Supabase (Postgres, Auth, RLS).
Tests: Vitest, Testing Library, Playwright, pgTAP.

## How to work
1. Read the files in `.agents/rules/` before any change.
2. Inspect the repo, give a short plan, wait for approval.
3. One small vertical slice at a time: failing test, minimal code, refactor.
4. Ask when a requirement is unclear. Never guess business rules.
5. Never claim something passes without running it. Report skipped items and risks.
6. Ponytail keeps code minimal, but never removes tests, validation, RLS, role checks or accessibility.

## Roadmap (one phase at a time)
0. Foundation and test harness
1. Tenants, outlets, roles, RLS
2. Menu, modifiers, combos
3. Orders, tables, billing, tax, payments
4. KOT and kitchen display
5. Inventory, recipes, purchasing
6. QR ordering, CRM, reservations, delivery integrations
7. Analytics, multi-outlet, hardware, public API

Offline mode affects order and data design: decide its approach before Phase 3.
