---
trigger: always_on
---
# Test-driven development
- Write the test first, run it, and show it failing for the right reason.
- Unit (Vitest) for logic, component (Testing Library) for UI, pgTAP for RLS, Playwright for critical flows.
- Every bug fix starts with a reproducing test.
- Never weaken, skip or delete a test to make it pass.
- Money, tax, permissions and tenant isolation need edge-case and denial tests.
- Done = lint, typecheck, tests and build all pass.
