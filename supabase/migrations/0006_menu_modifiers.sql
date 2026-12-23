-- Phase 2 Slice 3: modifier_groups, modifiers, and item_modifier_groups

create table if not exists public.modifier_groups (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  name text not null,
  min_select integer not null default 0 check (min_select >= 0),
  max_select integer not null check (max_select >= 1 and max_select >= min_select),
  created_at timestamptz not null default now(),
  unique (id, tenant_id)
);

alter table public.modifier_groups enable row level security;

create table if not exists public.modifiers (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  group_id uuid not null,
  name text not null,
  price_delta_paise integer not null default 0 check (price_delta_paise >= 0),
  is_available boolean not null default true,
  created_at timestamptz not null default now(),
  unique (id, tenant_id),
  foreign key (group_id, tenant_id)
    references public.modifier_groups(id, tenant_id)
    on delete cascade
);

alter table public.modifiers enable row level security;

create table if not exists public.item_modifier_groups (
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  item_id uuid not null,
  group_id uuid not null,
  created_at timestamptz not null default now(),
  primary key (item_id, group_id),
  foreign key (item_id, tenant_id)
    references public.menu_items(id, tenant_id)
    on delete cascade,
  foreign key (group_id, tenant_id)
    references public.modifier_groups(id, tenant_id)
    on delete cascade
);

alter table public.item_modifier_groups enable row level security;

revoke all on public.modifier_groups from anon;
revoke all on public.modifiers from anon;
revoke all on public.item_modifier_groups from anon;

-- modifier_groups policies
create policy "tenant members can select modifier groups"
  on public.modifier_groups
  for select
  to authenticated
  using (tenant_id = (select public.current_user_tenant_id()));

create policy "owners can insert modifier groups"
  on public.modifier_groups
  for insert
  to authenticated
  with check (
    tenant_id = (select public.current_user_tenant_id())
    and (select public.current_user_role()) = 'owner'
  );

create policy "owners can update modifier groups"
  on public.modifier_groups
  for update
  to authenticated
  using (
    tenant_id = (select public.current_user_tenant_id())
    and (select public.current_user_role()) = 'owner'
  )
  with check (
    tenant_id = (select public.current_user_tenant_id())
    and (select public.current_user_role()) = 'owner'
  );

create policy "owners can delete modifier groups"
  on public.modifier_groups
  for delete
  to authenticated
  using (
    tenant_id = (select public.current_user_tenant_id())
    and (select public.current_user_role()) = 'owner'
  );

-- modifiers policies
create policy "tenant members can select modifiers"
  on public.modifiers
  for select
  to authenticated
  using (tenant_id = (select public.current_user_tenant_id()));

create policy "owners can insert modifiers"
  on public.modifiers
  for insert
  to authenticated
  with check (
    tenant_id = (select public.current_user_tenant_id())
    and (select public.current_user_role()) = 'owner'
  );

create policy "owners can update modifiers"
  on public.modifiers
  for update
  to authenticated
  using (
    tenant_id = (select public.current_user_tenant_id())
    and (select public.current_user_role()) = 'owner'
  )
  with check (
    tenant_id = (select public.current_user_tenant_id())
    and (select public.current_user_role()) = 'owner'
  );

create policy "owners can delete modifiers"
  on public.modifiers
  for delete
  to authenticated
  using (
    tenant_id = (select public.current_user_tenant_id())
    and (select public.current_user_role()) = 'owner'
  );

-- item_modifier_groups policies
create policy "tenant members can select item modifier links"
  on public.item_modifier_groups
  for select
  to authenticated
  using (tenant_id = (select public.current_user_tenant_id()));

create policy "owners can insert item modifier links"
  on public.item_modifier_groups
  for insert
  to authenticated
  with check (
    tenant_id = (select public.current_user_tenant_id())
    and (select public.current_user_role()) = 'owner'
  );

create policy "owners can delete item modifier links"
  on public.item_modifier_groups
  for delete
  to authenticated
  using (
    tenant_id = (select public.current_user_tenant_id())
    and (select public.current_user_role()) = 'owner'
  );
