-- Phase 1 hardening: lock down direct client inserts/updates on tenant_members
-- Staff creation from /admin uses the server-only service role client.

drop policy if exists "owners can insert non-owner staff" on public.tenant_members;
drop policy if exists "owners can update non-owner staff" on public.tenant_members;
