-- Phase 2 cleanup: remove Phase 0 tenant_items placeholder now that menu RLS tests pass.
drop table if exists public.tenant_items;
