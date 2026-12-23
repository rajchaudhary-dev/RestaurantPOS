---
trigger: always_on
---
# Architecture
- One Next.js app now; each service must be splittable into its own frontend later.
- Route groups with their own layouts: `(auth)`, `(pos)`, `(kitchen)`, `(admin)`, `(customer)`.
- Each service owns `src/features/<service>/`. No cross-service imports (enforced by lint).
- Shared code only in `src/shared/`. Business logic lives in pure functions, not components.
- Server Components by default; `"use client"` only where needed.
- Data access goes through a per-feature repository layer, never directly from UI.
- No `any`. Validate all external input with Zod.
- Money is stored as integer minor units (paise). Totals and tax are computed on the server.
- Conventions: kebab-case files, PascalCase components, Conventional Commits.
