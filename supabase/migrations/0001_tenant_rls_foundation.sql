-- Phase 0 foundation: tenant isolation schema and RLS policies

create table if not exists public.tenants (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  created_at timestamptz not null default now()
);

alter table public.tenants enable row level security;

create table if not exists public.tenant_members (
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  role text not null check (role in ('owner', 'manager', 'cashier', 'waiter', 'kitchen')),
  created_at timestamptz not null default now(),
  primary key (tenant_id, user_id)
);

alter table public.tenant_members enable row level security;

create policy "users can view own memberships"
  on public.tenant_members
  for select
  to authenticated
  using (user_id = auth.uid());

create policy "members can view own tenants"
  on public.tenants
  for select
  to authenticated
  using (
    exists (
      select 1
      from public.tenant_members tm
      where tm.tenant_id = tenants.id
        and tm.user_id = auth.uid()
    )
  );

create table if not exists public.tenant_items (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  label text not null,
  created_at timestamptz not null default now()
);

alter table public.tenant_items enable row level security;

create policy "tenant members can select own items"
  on public.tenant_items
  for select
  to authenticated
  using (
    exists (
      select 1
      from public.tenant_members tm
      where tm.tenant_id = tenant_items.tenant_id
        and tm.user_id = auth.uid()
    )
  );

create policy "tenant members can insert own items"
  on public.tenant_items
  for insert
  to authenticated
  with check (
    exists (
      select 1
      from public.tenant_members tm
      where tm.tenant_id = tenant_items.tenant_id
        and tm.user_id = auth.uid()
    )
  );

create policy "tenant members can update own items"
  on public.tenant_items
  for update
  to authenticated
  using (
    exists (
      select 1
      from public.tenant_members tm
      where tm.tenant_id = tenant_items.tenant_id
        and tm.user_id = auth.uid()
    )
  )
  with check (
    exists (
      select 1
      from public.tenant_members tm
      where tm.tenant_id = tenant_items.tenant_id
        and tm.user_id = auth.uid()
    )
  );

create policy "tenant members can delete own items"
  on public.tenant_items
  for delete
  to authenticated
  using (
    exists (
      select 1
      from public.tenant_members tm
      where tm.tenant_id = tenant_items.tenant_id
        and tm.user_id = auth.uid()
    )
  );
