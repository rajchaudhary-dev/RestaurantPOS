-- ============================================================================
-- Restaurant POS — Single-File Database Setup
-- ============================================================================
-- FOR A FRESH / EMPTY SUPABASE PROJECT ONLY.
-- Do NOT run this file against an already-migrated database; apply incremental
-- files from supabase/migrations/ instead.
--
-- Generated from supabase/migrations/*.sql via: npm run db:bundle
-- ============================================================================

-- --- 0001_tenant_rls_foundation.sql ---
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

-- --- 0002_outlets_and_roles.sql ---
-- Phase 1: outlets, roles, composite FKs, non-recursive RLS helpers, and owner onboarding RPC

-- 1. Outlets table
create table if not exists public.outlets (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  name text not null,
  created_at timestamptz not null default now(),
  unique (id, tenant_id)
);

alter table public.outlets enable row level security;

-- 2. Extend tenant_members with outlet_id, unique(user_id), composite FK, and backfill
alter table public.tenant_members
  add column if not exists outlet_id uuid;

do $$
declare
  rec record;
  v_outlet_id uuid;
begin
  -- Backfill any existing non-owner tenant_members rows that lack an outlet_id
  for rec in
    select distinct tenant_id
    from public.tenant_members
    where role <> 'owner' and outlet_id is null
  loop
    select id into v_outlet_id
    from public.outlets
    where tenant_id = rec.tenant_id
    order by created_at asc
    limit 1;

    if v_outlet_id is null then
      insert into public.outlets (tenant_id, name)
      values (rec.tenant_id, 'Main Outlet')
      returning id into v_outlet_id;
    end if;

    update public.tenant_members
    set outlet_id = v_outlet_id
    where tenant_id = rec.tenant_id
      and role <> 'owner'
      and outlet_id is null;
  end loop;
end $$;

alter table public.tenant_members
  add constraint tenant_members_user_id_unique unique (user_id);

alter table public.tenant_members
  add constraint tenant_members_outlet_tenant_fk
  foreign key (outlet_id, tenant_id)
  references public.outlets(id, tenant_id)
  on delete restrict;

alter table public.tenant_members
  add constraint tenant_members_role_outlet_check
  check (role = 'owner' or outlet_id is not null);

-- 3. Extend tenant_items with outlet_id, backfill existing rows, and add composite FK
alter table public.tenant_items
  add column if not exists outlet_id uuid;

do $$
declare
  rec record;
  v_outlet_id uuid;
begin
  for rec in
    select distinct tenant_id
    from public.tenant_items
    where outlet_id is null
  loop
    select id into v_outlet_id
    from public.outlets
    where tenant_id = rec.tenant_id
    order by created_at asc
    limit 1;

    if v_outlet_id is null then
      insert into public.outlets (tenant_id, name)
      values (rec.tenant_id, 'Main Outlet')
      returning id into v_outlet_id;
    end if;

    update public.tenant_items
    set outlet_id = v_outlet_id
    where tenant_id = rec.tenant_id
      and outlet_id is null;
  end loop;
end $$;

alter table public.tenant_items
  alter column outlet_id set not null;

alter table public.tenant_items
  add constraint tenant_items_outlet_tenant_fk
  foreign key (outlet_id, tenant_id)
  references public.outlets(id, tenant_id)
  on delete restrict;

-- 4. Security definer helper functions (avoid recursion on tenant_members)
create or replace function public.current_user_tenant_id()
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select tenant_id
  from public.tenant_members
  where user_id = auth.uid()
  limit 1;
$$;

create or replace function public.current_user_role()
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select role
  from public.tenant_members
  where user_id = auth.uid()
  limit 1;
$$;

create or replace function public.current_user_outlet_id()
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select outlet_id
  from public.tenant_members
  where user_id = auth.uid()
  limit 1;
$$;

revoke all on function public.current_user_tenant_id() from public, anon;
revoke all on function public.current_user_role() from public, anon;
revoke all on function public.current_user_outlet_id() from public, anon;
grant execute on function public.current_user_tenant_id() to authenticated;
grant execute on function public.current_user_role() to authenticated;
grant execute on function public.current_user_outlet_id() to authenticated;

-- 5. RLS policies
drop policy if exists "users can view own memberships" on public.tenant_members;
drop policy if exists "members can view own tenants" on public.tenants;
drop policy if exists "tenant members can select own items" on public.tenant_items;
drop policy if exists "tenant members can insert own items" on public.tenant_items;
drop policy if exists "tenant members can update own items" on public.tenant_items;
drop policy if exists "tenant members can delete own items" on public.tenant_items;

-- tenants
create policy "members can view own tenant"
  on public.tenants
  for select
  to authenticated
  using (id = public.current_user_tenant_id());

-- outlets
create policy "members can view allowed outlets"
  on public.outlets
  for select
  to authenticated
  using (
    tenant_id = public.current_user_tenant_id()
    and (
      public.current_user_role() = 'owner'
      or id = public.current_user_outlet_id()
    )
  );

create policy "owners can insert outlets"
  on public.outlets
  for insert
  to authenticated
  with check (
    tenant_id = public.current_user_tenant_id()
    and public.current_user_role() = 'owner'
  );

create policy "owners can update outlets"
  on public.outlets
  for update
  to authenticated
  using (
    tenant_id = public.current_user_tenant_id()
    and public.current_user_role() = 'owner'
  )
  with check (
    tenant_id = public.current_user_tenant_id()
    and public.current_user_role() = 'owner'
  );

-- tenant_members
create policy "users or owners can view memberships"
  on public.tenant_members
  for select
  to authenticated
  using (
    user_id = auth.uid()
    or (
      tenant_id = public.current_user_tenant_id()
      and public.current_user_role() = 'owner'
    )
  );

create policy "owners can insert non-owner staff"
  on public.tenant_members
  for insert
  to authenticated
  with check (
    tenant_id = public.current_user_tenant_id()
    and public.current_user_role() = 'owner'
    and user_id <> auth.uid()
    and role <> 'owner'
  );

create policy "owners can update non-owner staff"
  on public.tenant_members
  for update
  to authenticated
  using (
    tenant_id = public.current_user_tenant_id()
    and public.current_user_role() = 'owner'
    and user_id <> auth.uid()
    and role <> 'owner'
  )
  with check (
    tenant_id = public.current_user_tenant_id()
    and public.current_user_role() = 'owner'
    and user_id <> auth.uid()
    and role <> 'owner'
  );

create policy "owners can delete non-owner staff"
  on public.tenant_members
  for delete
  to authenticated
  using (
    tenant_id = public.current_user_tenant_id()
    and public.current_user_role() = 'owner'
    and user_id <> auth.uid()
    and role <> 'owner'
  );

-- tenant_items (outlet-scoped for staff, tenant-wide for owners)
create policy "members can select allowed items"
  on public.tenant_items
  for select
  to authenticated
  using (
    tenant_id = public.current_user_tenant_id()
    and (
      public.current_user_role() = 'owner'
      or outlet_id = public.current_user_outlet_id()
    )
  );

create policy "members can insert allowed items"
  on public.tenant_items
  for insert
  to authenticated
  with check (
    tenant_id = public.current_user_tenant_id()
    and (
      public.current_user_role() = 'owner'
      or outlet_id = public.current_user_outlet_id()
    )
  );

create policy "members can update allowed items"
  on public.tenant_items
  for update
  to authenticated
  using (
    tenant_id = public.current_user_tenant_id()
    and (
      public.current_user_role() = 'owner'
      or outlet_id = public.current_user_outlet_id()
    )
  )
  with check (
    tenant_id = public.current_user_tenant_id()
    and (
      public.current_user_role() = 'owner'
      or outlet_id = public.current_user_outlet_id()
    )
  );

create policy "members can delete allowed items"
  on public.tenant_items
  for delete
  to authenticated
  using (
    tenant_id = public.current_user_tenant_id()
    and (
      public.current_user_role() = 'owner'
      or outlet_id = public.current_user_outlet_id()
    )
  );

-- 6. Atomic owner onboarding RPC
create or replace function public.create_restaurant_and_outlet(
  restaurant_name text,
  outlet_name text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
  v_tenant_id uuid;
  v_outlet_id uuid;
begin
  if v_user_id is null then
    raise exception 'Authentication required';
  end if;

  if exists (
    select 1
    from public.tenant_members
    where user_id = v_user_id
  ) then
    raise exception 'User already belongs to a tenant';
  end if;

  if length(trim(coalesce(restaurant_name, ''))) = 0 then
    raise exception 'Restaurant name is required';
  end if;

  if length(trim(coalesce(outlet_name, ''))) = 0 then
    raise exception 'Outlet name is required';
  end if;

  insert into public.tenants (name)
  values (trim(restaurant_name))
  returning id into v_tenant_id;

  insert into public.outlets (tenant_id, name)
  values (v_tenant_id, trim(outlet_name))
  returning id into v_outlet_id;

  insert into public.tenant_members (tenant_id, user_id, role, outlet_id)
  values (v_tenant_id, v_user_id, 'owner', null);

  return jsonb_build_object(
    'tenant_id', v_tenant_id,
    'outlet_id', v_outlet_id
  );
end;
$$;

revoke all on function public.create_restaurant_and_outlet(text, text) from public, anon;
grant execute on function public.create_restaurant_and_outlet(text, text) to authenticated;

-- --- 0003_lock_memberships.sql ---
-- Phase 1 hardening: lock down direct client inserts/updates on tenant_members
-- Staff creation from /admin uses the server-only service role client.

drop policy if exists "owners can insert non-owner staff" on public.tenant_members;
drop policy if exists "owners can update non-owner staff" on public.tenant_members;

-- --- 0004_menu_categories_items.sql ---
-- Phase 2 Slice 1: menu_categories, menu_items, and outlet_item_overrides
-- Menu prices are GST-exclusive integer minor units (paise).

create table if not exists public.menu_categories (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  name text not null,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  unique (id, tenant_id)
);

alter table public.menu_categories enable row level security;

create table if not exists public.menu_items (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  category_id uuid not null,
  name text not null,
  description text not null default '',
  base_price_paise integer not null check (base_price_paise >= 0),
  gst_rate_bps integer not null check (gst_rate_bps between 0 and 10000),
  is_veg boolean not null default true,
  is_available boolean not null default true,
  created_at timestamptz not null default now(),
  unique (id, tenant_id),
  foreign key (category_id, tenant_id)
    references public.menu_categories(id, tenant_id)
    on delete restrict
);

alter table public.menu_items enable row level security;

create table if not exists public.outlet_item_overrides (
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  outlet_id uuid not null,
  item_id uuid not null,
  price_paise integer null check (price_paise is null or price_paise >= 0),
  is_available boolean not null default true,
  created_at timestamptz not null default now(),
  primary key (outlet_id, item_id),
  foreign key (outlet_id, tenant_id)
    references public.outlets(id, tenant_id)
    on delete cascade,
  foreign key (item_id, tenant_id)
    references public.menu_items(id, tenant_id)
    on delete cascade
);

alter table public.outlet_item_overrides enable row level security;

-- Revoke anon access explicitly (no public menu access yet)
revoke all on public.menu_categories from anon;
revoke all on public.menu_items from anon;
revoke all on public.outlet_item_overrides from anon;

-- menu_categories policies
create policy "tenant members can select categories"
  on public.menu_categories
  for select
  to authenticated
  using (tenant_id = (select public.current_user_tenant_id()));

create policy "owners can insert categories"
  on public.menu_categories
  for insert
  to authenticated
  with check (
    tenant_id = (select public.current_user_tenant_id())
    and (select public.current_user_role()) = 'owner'
  );

create policy "owners can update categories"
  on public.menu_categories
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

create policy "owners can delete categories"
  on public.menu_categories
  for delete
  to authenticated
  using (
    tenant_id = (select public.current_user_tenant_id())
    and (select public.current_user_role()) = 'owner'
  );

-- menu_items policies
create policy "tenant members can select items"
  on public.menu_items
  for select
  to authenticated
  using (tenant_id = (select public.current_user_tenant_id()));

create policy "owners can insert items"
  on public.menu_items
  for insert
  to authenticated
  with check (
    tenant_id = (select public.current_user_tenant_id())
    and (select public.current_user_role()) = 'owner'
  );

create policy "owners can update items"
  on public.menu_items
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

create policy "owners can delete items"
  on public.menu_items
  for delete
  to authenticated
  using (
    tenant_id = (select public.current_user_tenant_id())
    and (select public.current_user_role()) = 'owner'
  );

-- outlet_item_overrides policies
create policy "members can select allowed item overrides"
  on public.outlet_item_overrides
  for select
  to authenticated
  using (
    tenant_id = (select public.current_user_tenant_id())
    and (
      (select public.current_user_role()) = 'owner'
      or outlet_id = (select public.current_user_outlet_id())
    )
  );

create policy "owners and managers can insert item overrides"
  on public.outlet_item_overrides
  for insert
  to authenticated
  with check (
    tenant_id = (select public.current_user_tenant_id())
    and (
      (select public.current_user_role()) = 'owner'
      or (
        (select public.current_user_role()) = 'manager'
        and outlet_id = (select public.current_user_outlet_id())
      )
    )
  );

create policy "owners and managers can update item overrides"
  on public.outlet_item_overrides
  for update
  to authenticated
  using (
    tenant_id = (select public.current_user_tenant_id())
    and (
      (select public.current_user_role()) = 'owner'
      or (
        (select public.current_user_role()) = 'manager'
        and outlet_id = (select public.current_user_outlet_id())
      )
    )
  )
  with check (
    tenant_id = (select public.current_user_tenant_id())
    and (
      (select public.current_user_role()) = 'owner'
      or (
        (select public.current_user_role()) = 'manager'
        and outlet_id = (select public.current_user_outlet_id())
      )
    )
  );

create policy "owners and managers can delete item overrides"
  on public.outlet_item_overrides
  for delete
  to authenticated
  using (
    tenant_id = (select public.current_user_tenant_id())
    and (
      (select public.current_user_role()) = 'owner'
      or (
        (select public.current_user_role()) = 'manager'
        and outlet_id = (select public.current_user_outlet_id())
      )
    )
  );

-- --- 0005_menu_variants_overrides.sql ---
-- Phase 2 Slice 2: menu_variants and outlet_variant_overrides
-- Variant prices win over item base prices; variant overrides apply per outlet.

create table if not exists public.menu_variants (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  item_id uuid not null,
  name text not null,
  price_paise integer not null check (price_paise >= 0),
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  unique (id, tenant_id),
  unique (id, item_id, tenant_id),
  foreign key (item_id, tenant_id)
    references public.menu_items(id, tenant_id)
    on delete cascade
);

alter table public.menu_variants enable row level security;

create table if not exists public.outlet_variant_overrides (
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  outlet_id uuid not null,
  variant_id uuid not null,
  price_paise integer null check (price_paise is null or price_paise >= 0),
  created_at timestamptz not null default now(),
  primary key (outlet_id, variant_id),
  foreign key (outlet_id, tenant_id)
    references public.outlets(id, tenant_id)
    on delete cascade,
  foreign key (variant_id, tenant_id)
    references public.menu_variants(id, tenant_id)
    on delete cascade
);

alter table public.outlet_variant_overrides enable row level security;

revoke all on public.menu_variants from anon;
revoke all on public.outlet_variant_overrides from anon;

-- menu_variants policies
create policy "tenant members can select variants"
  on public.menu_variants
  for select
  to authenticated
  using (tenant_id = (select public.current_user_tenant_id()));

create policy "owners can insert variants"
  on public.menu_variants
  for insert
  to authenticated
  with check (
    tenant_id = (select public.current_user_tenant_id())
    and (select public.current_user_role()) = 'owner'
  );

create policy "owners can update variants"
  on public.menu_variants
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

create policy "owners can delete variants"
  on public.menu_variants
  for delete
  to authenticated
  using (
    tenant_id = (select public.current_user_tenant_id())
    and (select public.current_user_role()) = 'owner'
  );

-- outlet_variant_overrides policies
create policy "members can select allowed variant overrides"
  on public.outlet_variant_overrides
  for select
  to authenticated
  using (
    tenant_id = (select public.current_user_tenant_id())
    and (
      (select public.current_user_role()) = 'owner'
      or outlet_id = (select public.current_user_outlet_id())
    )
  );

create policy "owners and managers can insert variant overrides"
  on public.outlet_variant_overrides
  for insert
  to authenticated
  with check (
    tenant_id = (select public.current_user_tenant_id())
    and (
      (select public.current_user_role()) = 'owner'
      or (
        (select public.current_user_role()) = 'manager'
        and outlet_id = (select public.current_user_outlet_id())
      )
    )
  );

create policy "owners and managers can update variant overrides"
  on public.outlet_variant_overrides
  for update
  to authenticated
  using (
    tenant_id = (select public.current_user_tenant_id())
    and (
      (select public.current_user_role()) = 'owner'
      or (
        (select public.current_user_role()) = 'manager'
        and outlet_id = (select public.current_user_outlet_id())
      )
    )
  )
  with check (
    tenant_id = (select public.current_user_tenant_id())
    and (
      (select public.current_user_role()) = 'owner'
      or (
        (select public.current_user_role()) = 'manager'
        and outlet_id = (select public.current_user_outlet_id())
      )
    )
  );

create policy "owners and managers can delete variant overrides"
  on public.outlet_variant_overrides
  for delete
  to authenticated
  using (
    tenant_id = (select public.current_user_tenant_id())
    and (
      (select public.current_user_role()) = 'owner'
      or (
        (select public.current_user_role()) = 'manager'
        and outlet_id = (select public.current_user_outlet_id())
      )
    )
  );

-- --- 0006_menu_modifiers.sql ---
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

-- --- 0007_menu_combos.sql ---
-- Phase 2 Slice 4: combos and combo_items
-- combo_items.variant_id uses composite FK (variant_id, item_id, tenant_id)
-- so a variant must belong to both the item and the tenant.

create table if not exists public.combos (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  name text not null,
  price_paise integer not null check (price_paise >= 0),
  gst_rate_bps integer not null check (gst_rate_bps between 0 and 10000),
  is_veg boolean not null default true,
  is_available boolean not null default true,
  created_at timestamptz not null default now(),
  unique (id, tenant_id)
);

alter table public.combos enable row level security;

create table if not exists public.combo_items (
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  combo_id uuid not null,
  item_id uuid not null,
  variant_id uuid null,
  quantity integer not null check (quantity > 0),
  created_at timestamptz not null default now(),
  primary key (combo_id, item_id),
  foreign key (combo_id, tenant_id)
    references public.combos(id, tenant_id)
    on delete cascade,
  foreign key (item_id, tenant_id)
    references public.menu_items(id, tenant_id)
    on delete restrict,
  foreign key (variant_id, item_id, tenant_id)
    references public.menu_variants(id, item_id, tenant_id)
    on delete restrict
);

alter table public.combo_items enable row level security;

revoke all on public.combos from anon;
revoke all on public.combo_items from anon;

-- combos policies
create policy "tenant members can select combos"
  on public.combos
  for select
  to authenticated
  using (tenant_id = (select public.current_user_tenant_id()));

create policy "owners can insert combos"
  on public.combos
  for insert
  to authenticated
  with check (
    tenant_id = (select public.current_user_tenant_id())
    and (select public.current_user_role()) = 'owner'
  );

create policy "owners can update combos"
  on public.combos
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

create policy "owners can delete combos"
  on public.combos
  for delete
  to authenticated
  using (
    tenant_id = (select public.current_user_tenant_id())
    and (select public.current_user_role()) = 'owner'
  );

-- combo_items policies
create policy "tenant members can select combo items"
  on public.combo_items
  for select
  to authenticated
  using (tenant_id = (select public.current_user_tenant_id()));

create policy "owners can insert combo items"
  on public.combo_items
  for insert
  to authenticated
  with check (
    tenant_id = (select public.current_user_tenant_id())
    and (select public.current_user_role()) = 'owner'
  );

create policy "owners can update combo items"
  on public.combo_items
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

create policy "owners can delete combo items"
  on public.combo_items
  for delete
  to authenticated
  using (
    tenant_id = (select public.current_user_tenant_id())
    and (select public.current_user_role()) = 'owner'
  );

-- --- 0008_drop_tenant_items.sql ---
-- Phase 2 cleanup: remove Phase 0 tenant_items placeholder now that menu RLS tests pass.
drop table if exists public.tenant_items;

-- --- 0009_floor_tables.sql ---
-- Phase 3 Slice 1: floor_tables (read-only under RLS, writes via service_role RPCs only)

create table if not exists public.floor_tables (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  outlet_id uuid not null,
  name text not null,
  capacity integer not null default 4 check (capacity > 0),
  status text not null default 'available' check (status in ('available', 'occupied')),
  created_at timestamptz not null default now(),
  unique (id, outlet_id, tenant_id),
  unique (outlet_id, name),
  foreign key (outlet_id, tenant_id)
    references public.outlets(id, tenant_id)
    on delete cascade
);

alter table public.floor_tables enable row level security;

revoke all on public.floor_tables from anon;

create policy "members can select allowed floor tables"
  on public.floor_tables
  for select
  to authenticated
  using (
    tenant_id = (select public.current_user_tenant_id())
    and (
      (select public.current_user_role()) = 'owner'
      or outlet_id = (select public.current_user_outlet_id())
    )
  );

-- Shared actor verification helper for all Phase 3 service_role RPCs
create or replace function public.assert_actor_outlet_access(
  p_actor_id uuid,
  p_tenant_id uuid,
  p_outlet_id uuid,
  p_allowed_roles text[]
)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_member record;
begin
  if p_actor_id is null or p_tenant_id is null or p_outlet_id is null then
    raise exception 'Actor, tenant, and outlet are required';
  end if;

  select tenant_id, outlet_id, role
  into v_member
  from public.tenant_members
  where user_id = p_actor_id;

  if not found then
    raise exception 'Actor is not a member of any tenant';
  end if;

  if v_member.tenant_id <> p_tenant_id then
    raise exception 'Cross-tenant access denied';
  end if;

  if not (v_member.role = any (p_allowed_roles)) then
    raise exception 'Role % is not permitted for this action', v_member.role;
  end if;

  if v_member.role <> 'owner' and v_member.outlet_id <> p_outlet_id then
    raise exception 'Cross-outlet access denied';
  end if;

  if not exists (
    select 1
    from public.outlets o
    where o.id = p_outlet_id
      and o.tenant_id = p_tenant_id
  ) then
    raise exception 'Outlet does not belong to tenant';
  end if;

  return v_member.role;
end;
$$;

revoke all on function public.assert_actor_outlet_access(uuid, uuid, uuid, text[]) from public, anon, authenticated;
grant execute on function public.assert_actor_outlet_access(uuid, uuid, uuid, text[]) to service_role;

create or replace function public.create_floor_table(
  p_actor_id uuid,
  p_tenant_id uuid,
  p_outlet_id uuid,
  p_name text,
  p_capacity integer default 4
)
returns public.floor_tables
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_row public.floor_tables;
begin
  perform public.assert_actor_outlet_access(
    p_actor_id,
    p_tenant_id,
    p_outlet_id,
    array['owner', 'manager']
  );

  if length(trim(coalesce(p_name, ''))) = 0 then
    raise exception 'Table name is required';
  end if;

  insert into public.floor_tables (tenant_id, outlet_id, name, capacity)
  values (p_tenant_id, p_outlet_id, trim(p_name), p_capacity)
  returning * into v_row;

  return v_row;
end;
$$;

revoke all on function public.create_floor_table(uuid, uuid, uuid, text, integer) from public, anon, authenticated;
grant execute on function public.create_floor_table(uuid, uuid, uuid, text, integer) to service_role;

create or replace function public.rename_floor_table(
  p_actor_id uuid,
  p_tenant_id uuid,
  p_outlet_id uuid,
  p_table_id uuid,
  p_name text,
  p_capacity integer
)
returns public.floor_tables
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_row public.floor_tables;
begin
  perform public.assert_actor_outlet_access(
    p_actor_id,
    p_tenant_id,
    p_outlet_id,
    array['owner', 'manager']
  );

  if length(trim(coalesce(p_name, ''))) = 0 then
    raise exception 'Table name is required';
  end if;

  update public.floor_tables
  set name = trim(p_name),
      capacity = p_capacity
  where id = p_table_id
    and outlet_id = p_outlet_id
    and tenant_id = p_tenant_id
  returning * into v_row;

  if not found then
    raise exception 'Floor table not found';
  end if;

  return v_row;
end;
$$;

revoke all on function public.rename_floor_table(uuid, uuid, uuid, uuid, text, integer) from public, anon, authenticated;
grant execute on function public.rename_floor_table(uuid, uuid, uuid, uuid, text, integer) to service_role;

-- --- 0010_orders.sql ---
-- Phase 3 Slice 2: orders, order_lines, combo required-variant trigger, and service_role RPCs

-- 1. Reject combo_items missing variant_id when the item has variants
create or replace function public.enforce_combo_item_variant()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.variant_id is null and exists (
    select 1
    from public.menu_variants mv
    where mv.item_id = new.item_id
      and mv.tenant_id = new.tenant_id
  ) then
    raise exception 'Combo item requires a variant_id because the item has variants';
  end if;
  return new;
end;
$$;

drop trigger if exists combo_items_require_variant on public.combo_items;
create trigger combo_items_require_variant
  before insert or update on public.combo_items
  for each row
  execute function public.enforce_combo_item_variant();

-- 2. Orders table (read-only under RLS)
create table if not exists public.orders (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  outlet_id uuid not null,
  table_id uuid null,
  status text not null default 'open' check (status in ('open', 'billed', 'paid', 'voided')),
  idempotency_key text not null,
  request_hash text not null,
  notes text not null default '',
  created_by uuid not null references auth.users(id) on delete restrict,
  created_at timestamptz not null default now(),
  unique (id, outlet_id, tenant_id),
  unique (outlet_id, idempotency_key),
  foreign key (outlet_id, tenant_id)
    references public.outlets(id, tenant_id)
    on delete restrict,
  foreign key (table_id, outlet_id, tenant_id)
    references public.floor_tables(id, outlet_id, tenant_id)
    on delete restrict
);

create unique index if not exists orders_one_active_per_table
  on public.orders (table_id)
  where (table_id is not null and status in ('open', 'billed'));

alter table public.orders enable row level security;
revoke all on public.orders from anon;

create policy "members can select allowed orders"
  on public.orders
  for select
  to authenticated
  using (
    tenant_id = (select public.current_user_tenant_id())
    and (
      (select public.current_user_role()) = 'owner'
      or outlet_id = (select public.current_user_outlet_id())
    )
  );

-- 3. Order lines table (read-only under RLS)
create table if not exists public.order_lines (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  outlet_id uuid not null,
  order_id uuid not null,
  item_id uuid null,
  variant_id uuid null,
  combo_id uuid null,
  name_snapshot text not null,
  variant_name_snapshot text null,
  modifiers_snapshot jsonb not null default '[]'::jsonb,
  unit_price_paise integer not null check (unit_price_paise >= 0),
  quantity integer not null check (quantity > 0),
  gst_rate_bps integer not null check (gst_rate_bps between 0 and 10000),
  notes text not null default '',
  created_at timestamptz not null default now(),
  foreign key (order_id, outlet_id, tenant_id)
    references public.orders(id, outlet_id, tenant_id)
    on delete cascade
);

alter table public.order_lines enable row level security;
revoke all on public.order_lines from anon;

create policy "members can select allowed order lines"
  on public.order_lines
  for select
  to authenticated
  using (
    tenant_id = (select public.current_user_tenant_id())
    and (
      (select public.current_user_role()) = 'owner'
      or outlet_id = (select public.current_user_outlet_id())
    )
  );

-- 4. Transactional service_role RPCs
create or replace function public.create_order(
  p_actor_id uuid,
  p_tenant_id uuid,
  p_outlet_id uuid,
  p_table_id uuid,
  p_idempotency_key text,
  p_request_hash text,
  p_notes text,
  p_lines jsonb
)
returns public.orders
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_existing public.orders;
  v_order public.orders;
  v_table_status text;
  v_line jsonb;
begin
  perform public.assert_actor_outlet_access(
    p_actor_id,
    p_tenant_id,
    p_outlet_id,
    array['owner', 'manager', 'cashier', 'waiter']
  );

  if length(trim(coalesce(p_idempotency_key, ''))) = 0 then
    raise exception 'Idempotency key is required';
  end if;

  select *
  into v_existing
  from public.orders
  where outlet_id = p_outlet_id
    and idempotency_key = p_idempotency_key;

  if found then
    if v_existing.request_hash <> p_request_hash then
      raise exception 'Idempotency key reused with different payload';
    end if;
    return v_existing;
  end if;

  if jsonb_typeof(p_lines) <> 'array' or jsonb_array_length(p_lines) = 0 then
    raise exception 'Order must contain at least one line';
  end if;

  if p_table_id is not null then
    select status
    into v_table_status
    from public.floor_tables
    where id = p_table_id
      and outlet_id = p_outlet_id
      and tenant_id = p_tenant_id
    for update;

    if not found then
      raise exception 'Floor table not found in outlet';
    end if;

    if v_table_status <> 'available' then
      raise exception 'Floor table is already occupied';
    end if;

    update public.floor_tables
    set status = 'occupied'
    where id = p_table_id
      and outlet_id = p_outlet_id
      and tenant_id = p_tenant_id;
  end if;

  insert into public.orders (
    tenant_id,
    outlet_id,
    table_id,
    status,
    idempotency_key,
    request_hash,
    notes,
    created_by
  )
  values (
    p_tenant_id,
    p_outlet_id,
    p_table_id,
    'open',
    p_idempotency_key,
    p_request_hash,
    coalesce(p_notes, ''),
    p_actor_id
  )
  returning * into v_order;

  for v_line in select * from jsonb_array_elements(p_lines)
  loop
    insert into public.order_lines (
      tenant_id,
      outlet_id,
      order_id,
      item_id,
      variant_id,
      combo_id,
      name_snapshot,
      variant_name_snapshot,
      modifiers_snapshot,
      unit_price_paise,
      quantity,
      gst_rate_bps,
      notes
    )
    values (
      p_tenant_id,
      p_outlet_id,
      v_order.id,
      nullif(v_line->>'item_id', '')::uuid,
      nullif(v_line->>'variant_id', '')::uuid,
      nullif(v_line->>'combo_id', '')::uuid,
      v_line->>'name_snapshot',
      nullif(v_line->>'variant_name_snapshot', ''),
      coalesce(v_line->'modifiers_snapshot', '[]'::jsonb),
      (v_line->>'unit_price_paise')::integer,
      (v_line->>'quantity')::integer,
      (v_line->>'gst_rate_bps')::integer,
      coalesce(v_line->>'notes', '')
    );
  end loop;

  return v_order;
end;
$$;

revoke all on function public.create_order(uuid, uuid, uuid, uuid, text, text, text, jsonb) from public, anon, authenticated;
grant execute on function public.create_order(uuid, uuid, uuid, uuid, text, text, text, jsonb) to service_role;

create or replace function public.add_order_line(
  p_actor_id uuid,
  p_tenant_id uuid,
  p_outlet_id uuid,
  p_order_id uuid,
  p_line jsonb
)
returns public.order_lines
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_status text;
  v_row public.order_lines;
begin
  perform public.assert_actor_outlet_access(
    p_actor_id,
    p_tenant_id,
    p_outlet_id,
    array['owner', 'manager', 'cashier', 'waiter']
  );

  select status
  into v_status
  from public.orders
  where id = p_order_id
    and outlet_id = p_outlet_id
    and tenant_id = p_tenant_id
  for update;

  if not found then
    raise exception 'Order not found';
  end if;

  if v_status <> 'open' then
    raise exception 'Only open orders can be modified';
  end if;

  insert into public.order_lines (
    tenant_id,
    outlet_id,
    order_id,
    item_id,
    variant_id,
    combo_id,
    name_snapshot,
    variant_name_snapshot,
    modifiers_snapshot,
    unit_price_paise,
    quantity,
    gst_rate_bps,
    notes
  )
  values (
    p_tenant_id,
    p_outlet_id,
    p_order_id,
    nullif(p_line->>'item_id', '')::uuid,
    nullif(p_line->>'variant_id', '')::uuid,
    nullif(p_line->>'combo_id', '')::uuid,
    p_line->>'name_snapshot',
    nullif(p_line->>'variant_name_snapshot', ''),
    coalesce(p_line->'modifiers_snapshot', '[]'::jsonb),
    (p_line->>'unit_price_paise')::integer,
    (p_line->>'quantity')::integer,
    (p_line->>'gst_rate_bps')::integer,
    coalesce(p_line->>'notes', '')
  )
  returning * into v_row;

  return v_row;
end;
$$;

revoke all on function public.add_order_line(uuid, uuid, uuid, uuid, jsonb) from public, anon, authenticated;
grant execute on function public.add_order_line(uuid, uuid, uuid, uuid, jsonb) to service_role;

create or replace function public.update_order_line_qty(
  p_actor_id uuid,
  p_tenant_id uuid,
  p_outlet_id uuid,
  p_order_id uuid,
  p_line_id uuid,
  p_quantity integer
)
returns public.order_lines
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_status text;
  v_row public.order_lines;
begin
  perform public.assert_actor_outlet_access(
    p_actor_id,
    p_tenant_id,
    p_outlet_id,
    array['owner', 'manager', 'cashier', 'waiter']
  );

  if p_quantity <= 0 then
    raise exception 'Quantity must be positive';
  end if;

  select status
  into v_status
  from public.orders
  where id = p_order_id
    and outlet_id = p_outlet_id
    and tenant_id = p_tenant_id
  for update;

  if not found then
    raise exception 'Order not found';
  end if;

  if v_status <> 'open' then
    raise exception 'Only open orders can be modified';
  end if;

  update public.order_lines
  set quantity = p_quantity
  where id = p_line_id
    and order_id = p_order_id
    and outlet_id = p_outlet_id
    and tenant_id = p_tenant_id
  returning * into v_row;

  if not found then
    raise exception 'Order line not found';
  end if;

  return v_row;
end;
$$;

revoke all on function public.update_order_line_qty(uuid, uuid, uuid, uuid, uuid, integer) from public, anon, authenticated;
grant execute on function public.update_order_line_qty(uuid, uuid, uuid, uuid, uuid, integer) to service_role;

create or replace function public.remove_order_line(
  p_actor_id uuid,
  p_tenant_id uuid,
  p_outlet_id uuid,
  p_order_id uuid,
  p_line_id uuid
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_status text;
  v_deleted_id uuid;
begin
  perform public.assert_actor_outlet_access(
    p_actor_id,
    p_tenant_id,
    p_outlet_id,
    array['owner', 'manager', 'cashier', 'waiter']
  );

  select status
  into v_status
  from public.orders
  where id = p_order_id
    and outlet_id = p_outlet_id
    and tenant_id = p_tenant_id
  for update;

  if not found then
    raise exception 'Order not found';
  end if;

  if v_status <> 'open' then
    raise exception 'Only open orders can be modified';
  end if;

  delete from public.order_lines
  where id = p_line_id
    and order_id = p_order_id
    and outlet_id = p_outlet_id
    and tenant_id = p_tenant_id
  returning id into v_deleted_id;

  if v_deleted_id is null then
    raise exception 'Order line not found';
  end if;

  return v_deleted_id;
end;
$$;

revoke all on function public.remove_order_line(uuid, uuid, uuid, uuid, uuid) from public, anon, authenticated;
grant execute on function public.remove_order_line(uuid, uuid, uuid, uuid, uuid) to service_role;

create or replace function public.transfer_order_table(
  p_actor_id uuid,
  p_tenant_id uuid,
  p_outlet_id uuid,
  p_order_id uuid,
  p_target_table_id uuid
)
returns public.orders
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_order public.orders;
  v_target_status text;
begin
  perform public.assert_actor_outlet_access(
    p_actor_id,
    p_tenant_id,
    p_outlet_id,
    array['owner', 'manager', 'cashier', 'waiter']
  );

  select *
  into v_order
  from public.orders
  where id = p_order_id
    and outlet_id = p_outlet_id
    and tenant_id = p_tenant_id
  for update;

  if not found then
    raise exception 'Order not found';
  end if;

  if v_order.status <> 'open' then
    raise exception 'Only open orders can be transferred';
  end if;

  if v_order.table_id = p_target_table_id then
    return v_order;
  end if;

  -- Lock tables in deterministic UUID order to prevent deadlocks
  if v_order.table_id is not null and v_order.table_id < p_target_table_id then
    perform 1 from public.floor_tables where id = v_order.table_id for update;
    select status into v_target_status
    from public.floor_tables
    where id = p_target_table_id and outlet_id = p_outlet_id and tenant_id = p_tenant_id
    for update;
  else
    select status into v_target_status
    from public.floor_tables
    where id = p_target_table_id and outlet_id = p_outlet_id and tenant_id = p_tenant_id
    for update;
    if v_order.table_id is not null then
      perform 1 from public.floor_tables where id = v_order.table_id for update;
    end if;
  end if;

  if v_target_status is null then
    raise exception 'Target table not found in outlet';
  end if;

  if v_target_status <> 'available' then
    raise exception 'Target table is already occupied';
  end if;

  if v_order.table_id is not null then
    update public.floor_tables
    set status = 'available'
    where id = v_order.table_id and outlet_id = p_outlet_id and tenant_id = p_tenant_id;
  end if;

  update public.floor_tables
  set status = 'occupied'
  where id = p_target_table_id and outlet_id = p_outlet_id and tenant_id = p_tenant_id;

  update public.orders
  set table_id = p_target_table_id
  where id = p_order_id and outlet_id = p_outlet_id and tenant_id = p_tenant_id
  returning * into v_order;

  return v_order;
end;
$$;

revoke all on function public.transfer_order_table(uuid, uuid, uuid, uuid, uuid) from public, anon, authenticated;
grant execute on function public.transfer_order_table(uuid, uuid, uuid, uuid, uuid) to service_role;

-- --- 0011_bills_and_tax.sql ---
-- Phase 3 Slice 3: outlet_bill_counters, bills, integer CGST/SGST calculation, and generate_bill RPC

create table if not exists public.outlet_bill_counters (
  outlet_id uuid primary key references public.outlets(id) on delete cascade,
  last_number integer not null default 0 check (last_number >= 0)
);

alter table public.outlet_bill_counters enable row level security;
revoke all on public.outlet_bill_counters from anon, authenticated;

create table if not exists public.bills (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  outlet_id uuid not null,
  order_id uuid not null,
  bill_number integer not null check (bill_number > 0),
  subtotal_paise integer not null check (subtotal_paise >= 0),
  discount_paise integer not null default 0 check (discount_paise >= 0),
  discount_reason text null,
  cgst_paise integer not null check (cgst_paise >= 0),
  sgst_paise integer not null check (sgst_paise >= 0),
  total_paise integer not null check (total_paise >= 0),
  status text not null default 'unpaid' check (status in ('unpaid', 'partially_paid', 'paid', 'voided')),
  created_by uuid not null references auth.users(id) on delete restrict,
  created_at timestamptz not null default now(),
  unique (id, outlet_id, tenant_id),
  unique (outlet_id, bill_number),
  foreign key (order_id, outlet_id, tenant_id)
    references public.orders(id, outlet_id, tenant_id)
    on delete restrict
);

create unique index if not exists bills_one_active_per_order
  on public.bills (order_id)
  where (status <> 'voided');

alter table public.bills enable row level security;
revoke all on public.bills from anon;

drop policy if exists "members can select allowed bills" on public.bills;
create policy "members can select allowed bills"
  on public.bills
  for select
  to authenticated
  using (
    tenant_id = (select public.current_user_tenant_id())
    and (
      (select public.current_user_role()) = 'owner'
      or outlet_id = (select public.current_user_outlet_id())
    )
  );

-- Authoritative SQL bill calculator: largest-remainder discount + integer half-up CGST/SGST per rate group
create or replace function public.compute_order_bill_totals(
  p_order_id uuid,
  p_discount_paise integer default 0
)
returns table (
  subtotal_paise integer,
  discount_paise integer,
  cgst_paise integer,
  sgst_paise integer,
  total_paise integer
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_subtotal bigint := 0;
  v_cgst bigint := 0;
  v_sgst bigint := 0;
  v_rec record;
begin
  select coalesce(sum(unit_price_paise::bigint * quantity::bigint), 0)
  into v_subtotal
  from public.order_lines
  where order_id = p_order_id;

  if p_discount_paise < 0 or p_discount_paise > v_subtotal then
    raise exception 'Discount must be between 0 and subtotal';
  end if;

  with line_base as (
    select
      id,
      gst_rate_bps,
      (unit_price_paise::bigint * quantity::bigint) as line_sub,
      row_number() over (order by created_at, id) as rn
    from public.order_lines
    where order_id = p_order_id
  ),
  line_floors as (
    select
      id,
      gst_rate_bps,
      line_sub,
      rn,
      case when v_subtotal = 0 then 0::bigint
           else div(p_discount_paise::bigint * line_sub, v_subtotal)
      end as floor_share,
      case when v_subtotal = 0 then 0::bigint
           else (p_discount_paise::bigint * line_sub) % v_subtotal
      end as rem
    from line_base
  ),
  rem_budget as (
    select (p_discount_paise::bigint - coalesce(sum(floor_share), 0)) as rem_total
    from line_floors
  ),
  ranked as (
    select
      lf.*,
      row_number() over (order by lf.rem desc, lf.rn asc) as rem_rank,
      rb.rem_total
    from line_floors lf
    cross join rem_budget rb
  ),
  line_taxable as (
    select
      gst_rate_bps,
      (line_sub - (floor_share + case when rem_rank <= rem_total then 1 else 0 end)) as taxable
    from ranked
  ),
  grouped as (
    select
      gst_rate_bps,
      sum(taxable) as group_taxable
    from line_taxable
    group by gst_rate_bps
  )
  select
    coalesce(sum(div(group_taxable::bigint * gst_rate_bps::bigint + 10000, 20000)), 0)::bigint,
    coalesce(sum(div(group_taxable::bigint * gst_rate_bps::bigint + 10000, 20000)), 0)::bigint
  into v_cgst, v_sgst
  from grouped;

  subtotal_paise := v_subtotal::integer;
  discount_paise := p_discount_paise;
  cgst_paise := v_cgst::integer;
  sgst_paise := v_sgst::integer;
  total_paise := (v_subtotal - p_discount_paise + v_cgst + v_sgst)::integer;
  return next;
end;
$$;

revoke all on function public.compute_order_bill_totals(uuid, integer) from public, anon, authenticated;
grant execute on function public.compute_order_bill_totals(uuid, integer) to service_role;

create or replace function public.generate_bill(
  p_actor_id uuid,
  p_tenant_id uuid,
  p_outlet_id uuid,
  p_order_id uuid
)
returns public.bills
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_order public.orders;
  v_existing public.bills;
  v_bill public.bills;
  v_bill_num integer;
  v_totals record;
  v_bill_status text;
  v_order_status text;
begin
  perform public.assert_actor_outlet_access(
    p_actor_id,
    p_tenant_id,
    p_outlet_id,
    array['owner', 'manager', 'cashier', 'waiter']
  );

  select *
  into v_order
  from public.orders
  where id = p_order_id
    and outlet_id = p_outlet_id
    and tenant_id = p_tenant_id
  for update;

  if not found then
    raise exception 'Order not found';
  end if;

  -- Return existing non-voided bill on retry
  select *
  into v_existing
  from public.bills
  where order_id = p_order_id
    and outlet_id = p_outlet_id
    and tenant_id = p_tenant_id
    and status <> 'voided';

  if found then
    return v_existing;
  end if;

  if v_order.status <> 'open' then
    raise exception 'Cannot bill order with status %', v_order.status;
  end if;

  if not exists (select 1 from public.order_lines where order_id = p_order_id) then
    raise exception 'Cannot bill an empty order';
  end if;

  -- Sequential bill number per outlet, safe under concurrency
  insert into public.outlet_bill_counters (outlet_id, last_number)
  values (p_outlet_id, 1)
  on conflict (outlet_id)
  do update set last_number = public.outlet_bill_counters.last_number + 1
  returning last_number into v_bill_num;

  select * into v_totals from public.compute_order_bill_totals(p_order_id, 0);

  if v_totals.total_paise = 0 then
    v_bill_status := 'paid';
    v_order_status := 'paid';
  else
    v_bill_status := 'unpaid';
    v_order_status := 'billed';
  end if;

  insert into public.bills (
    tenant_id,
    outlet_id,
    order_id,
    bill_number,
    subtotal_paise,
    discount_paise,
    cgst_paise,
    sgst_paise,
    total_paise,
    status,
    created_by
  )
  values (
    p_tenant_id,
    p_outlet_id,
    p_order_id,
    v_bill_num,
    v_totals.subtotal_paise,
    v_totals.discount_paise,
    v_totals.cgst_paise,
    v_totals.sgst_paise,
    v_totals.total_paise,
    v_bill_status,
    p_actor_id
  )
  returning * into v_bill;

  update public.orders
  set status = v_order_status
  where id = p_order_id;

  if v_order_status = 'paid' and v_order.table_id is not null then
    update public.floor_tables
    set status = 'available'
    where id = v_order.table_id;
  end if;

  return v_bill;
end;
$$;

revoke all on function public.generate_bill(uuid, uuid, uuid, uuid) from public, anon, authenticated;
grant execute on function public.generate_bill(uuid, uuid, uuid, uuid) to service_role;

-- --- 0012_payments_and_audit.sql ---
-- Phase 3 Slice 4: payments, append-only audit_logs, record_payment, apply_bill_discount, void_order_or_bill

create table if not exists public.payments (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  outlet_id uuid not null,
  bill_id uuid not null,
  method text not null check (method in ('cash', 'upi', 'card')),
  amount_paise integer not null check (amount_paise > 0),
  idempotency_key text not null,
  request_hash text not null,
  created_by uuid not null references auth.users(id) on delete restrict,
  created_at timestamptz not null default now(),
  unique (outlet_id, idempotency_key),
  foreign key (bill_id, outlet_id, tenant_id)
    references public.bills(id, outlet_id, tenant_id)
    on delete restrict
);

alter table public.payments enable row level security;
revoke all on public.payments from anon;

drop policy if exists "members can select allowed payments" on public.payments;
create policy "members can select allowed payments"
  on public.payments
  for select
  to authenticated
  using (
    tenant_id = (select public.current_user_tenant_id())
    and (
      (select public.current_user_role()) = 'owner'
      or outlet_id = (select public.current_user_outlet_id())
    )
  );

create table if not exists public.audit_logs (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  outlet_id uuid not null,
  actor_id uuid not null references auth.users(id) on delete restrict,
  actor_role text not null,
  action text not null check (action in ('discount', 'void_order', 'void_bill')),
  entity_type text not null,
  entity_id uuid not null,
  reason text not null check (length(trim(reason)) > 0),
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  foreign key (outlet_id, tenant_id)
    references public.outlets(id, tenant_id)
    on delete cascade
);

alter table public.audit_logs enable row level security;
revoke all on public.audit_logs from anon;

drop policy if exists "owners and managers can select audit logs" on public.audit_logs;
create policy "owners and managers can select audit logs"
  on public.audit_logs
  for select
  to authenticated
  using (
    tenant_id = (select public.current_user_tenant_id())
    and (
      (select public.current_user_role()) = 'owner'
      or (
        (select public.current_user_role()) = 'manager'
        and outlet_id = (select public.current_user_outlet_id())
      )
    )
  );

create or replace function public.record_payment(
  p_actor_id uuid,
  p_tenant_id uuid,
  p_outlet_id uuid,
  p_bill_id uuid,
  p_method text,
  p_amount_paise integer,
  p_idempotency_key text,
  p_request_hash text
)
returns public.payments
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_existing public.payments;
  v_bill public.bills;
  v_order public.orders;
  v_paid_so_far bigint;
  v_payment public.payments;
begin
  perform public.assert_actor_outlet_access(
    p_actor_id,
    p_tenant_id,
    p_outlet_id,
    array['owner', 'manager', 'cashier']
  );

  if length(trim(coalesce(p_idempotency_key, ''))) = 0 then
    raise exception 'Idempotency key is required';
  end if;

  if p_amount_paise <= 0 then
    raise exception 'Payment amount must be positive';
  end if;

  select *
  into v_existing
  from public.payments
  where outlet_id = p_outlet_id
    and idempotency_key = p_idempotency_key;

  if found then
    if v_existing.request_hash <> p_request_hash then
      raise exception 'Idempotency key reused with different payload';
    end if;
    return v_existing;
  end if;

  select *
  into v_bill
  from public.bills
  where id = p_bill_id
    and outlet_id = p_outlet_id
    and tenant_id = p_tenant_id
  for update;

  if not found then
    raise exception 'Bill not found';
  end if;

  if v_bill.status = 'voided' then
    raise exception 'Cannot pay a voided bill';
  end if;

  if v_bill.status = 'paid' then
    raise exception 'Bill is already paid';
  end if;

  select coalesce(sum(amount_paise::bigint), 0)
  into v_paid_so_far
  from public.payments
  where bill_id = p_bill_id;

  if v_paid_so_far + p_amount_paise > v_bill.total_paise then
    raise exception 'Payment exceeds remaining bill total';
  end if;

  insert into public.payments (
    tenant_id,
    outlet_id,
    bill_id,
    method,
    amount_paise,
    idempotency_key,
    request_hash,
    created_by
  )
  values (
    p_tenant_id,
    p_outlet_id,
    p_bill_id,
    p_method,
    p_amount_paise,
    p_idempotency_key,
    p_request_hash,
    p_actor_id
  )
  returning * into v_payment;

  if v_paid_so_far + p_amount_paise = v_bill.total_paise then
    update public.bills set status = 'paid' where id = p_bill_id;

    update public.orders
    set status = 'paid'
    where id = v_bill.order_id
    returning * into v_order;

    if v_order.table_id is not null then
      update public.floor_tables
      set status = 'available'
      where id = v_order.table_id;
    end if;
  else
    update public.bills set status = 'partially_paid' where id = p_bill_id;
  end if;

  return v_payment;
end;
$$;

revoke all on function public.record_payment(uuid, uuid, uuid, uuid, text, integer, text, text) from public, anon, authenticated;
grant execute on function public.record_payment(uuid, uuid, uuid, uuid, text, integer, text, text) to service_role;

create or replace function public.apply_bill_discount(
  p_actor_id uuid,
  p_tenant_id uuid,
  p_outlet_id uuid,
  p_bill_id uuid,
  p_discount_paise integer,
  p_reason text
)
returns public.bills
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_role text;
  v_bill public.bills;
  v_order public.orders;
  v_totals record;
  v_new_status text;
begin
  v_role := public.assert_actor_outlet_access(
    p_actor_id,
    p_tenant_id,
    p_outlet_id,
    array['owner', 'manager']
  );

  if length(trim(coalesce(p_reason, ''))) = 0 then
    raise exception 'Discount reason is required';
  end if;

  select *
  into v_bill
  from public.bills
  where id = p_bill_id
    and outlet_id = p_outlet_id
    and tenant_id = p_tenant_id
  for update;

  if not found then
    raise exception 'Bill not found';
  end if;

  if v_bill.status = 'voided' or v_bill.status = 'paid' then
    raise exception 'Cannot discount a % bill', v_bill.status;
  end if;

  if exists (select 1 from public.payments where bill_id = p_bill_id) then
    raise exception 'Cannot discount a bill after payments have been recorded';
  end if;

  select * into v_totals from public.compute_order_bill_totals(v_bill.order_id, p_discount_paise);

  v_new_status := case when v_totals.total_paise = 0 then 'paid' else 'unpaid' end;

  update public.bills
  set discount_paise = v_totals.discount_paise,
      discount_reason = trim(p_reason),
      cgst_paise = v_totals.cgst_paise,
      sgst_paise = v_totals.sgst_paise,
      total_paise = v_totals.total_paise,
      status = v_new_status
  where id = p_bill_id
  returning * into v_bill;

  if v_new_status = 'paid' then
    update public.orders
    set status = 'paid'
    where id = v_bill.order_id
    returning * into v_order;

    if v_order.table_id is not null then
      update public.floor_tables set status = 'available' where id = v_order.table_id;
    end if;
  end if;

  insert into public.audit_logs (
    tenant_id,
    outlet_id,
    actor_id,
    actor_role,
    action,
    entity_type,
    entity_id,
    reason,
    metadata
  )
  values (
    p_tenant_id,
    p_outlet_id,
    p_actor_id,
    v_role,
    'discount',
    'bill',
    p_bill_id,
    trim(p_reason),
    jsonb_build_object(
      'discount_paise', p_discount_paise,
      'new_total_paise', v_totals.total_paise
    )
  );

  return v_bill;
end;
$$;

revoke all on function public.apply_bill_discount(uuid, uuid, uuid, uuid, integer, text) from public, anon, authenticated;
grant execute on function public.apply_bill_discount(uuid, uuid, uuid, uuid, integer, text) to service_role;

create or replace function public.void_order_or_bill(
  p_actor_id uuid,
  p_tenant_id uuid,
  p_outlet_id uuid,
  p_order_id uuid,
  p_reason text
)
returns public.orders
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_role text;
  v_order public.orders;
  v_bill public.bills;
begin
  v_role := public.assert_actor_outlet_access(
    p_actor_id,
    p_tenant_id,
    p_outlet_id,
    array['owner', 'manager']
  );

  if length(trim(coalesce(p_reason, ''))) = 0 then
    raise exception 'Void reason is required';
  end if;

  select *
  into v_order
  from public.orders
  where id = p_order_id
    and outlet_id = p_outlet_id
    and tenant_id = p_tenant_id
  for update;

  if not found then
    raise exception 'Order not found';
  end if;

  if v_order.status = 'voided' then
    raise exception 'Order is already voided';
  end if;

  select *
  into v_bill
  from public.bills
  where order_id = p_order_id
    and status <> 'voided'
  for update;

  if found then
    if exists (select 1 from public.payments where bill_id = v_bill.id) then
      raise exception 'Cannot void a bill after payments have been recorded';
    end if;

    update public.bills set status = 'voided' where id = v_bill.id;

    insert into public.audit_logs (
      tenant_id, outlet_id, actor_id, actor_role, action, entity_type, entity_id, reason
    )
    values (
      p_tenant_id, p_outlet_id, p_actor_id, v_role, 'void_bill', 'bill', v_bill.id, trim(p_reason)
    );
  end if;

  update public.orders
  set status = 'voided'
  where id = p_order_id
  returning * into v_order;

  if v_order.table_id is not null then
    update public.floor_tables set status = 'available' where id = v_order.table_id;
  end if;

  insert into public.audit_logs (
    tenant_id, outlet_id, actor_id, actor_role, action, entity_type, entity_id, reason
  )
  values (
    p_tenant_id, p_outlet_id, p_actor_id, v_role, 'void_order', 'order', p_order_id, trim(p_reason)
  );

  return v_order;
end;
$$;

revoke all on function public.void_order_or_bill(uuid, uuid, uuid, uuid, text) from public, anon, authenticated;
grant execute on function public.void_order_or_bill(uuid, uuid, uuid, uuid, text) to service_role;

-- --- 0013_phase3_fixes.sql ---
-- Phase 3 fixes:
-- 1. void_order_or_bill only frees table if order was open or billed before voiding
-- 2. create_order uses pg_advisory_xact_lock on (outlet_id, idempotency_key)
-- 3. record_payment and apply_bill_discount lock orders before bills, and record_payment checks idempotency after locking
-- 4. Block adding a variant to an item used in combo_items without a variant_id

-- Fix 1: void_order_or_bill
create or replace function public.void_order_or_bill(
  p_actor_id uuid,
  p_tenant_id uuid,
  p_outlet_id uuid,
  p_order_id uuid,
  p_reason text
)
returns public.orders
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_role text;
  v_order public.orders;
  v_bill public.bills;
  v_prev_status text;
begin
  v_role := public.assert_actor_outlet_access(
    p_actor_id,
    p_tenant_id,
    p_outlet_id,
    array['owner', 'manager']
  );

  if length(trim(coalesce(p_reason, ''))) = 0 then
    raise exception 'Void reason is required';
  end if;

  select *
  into v_order
  from public.orders
  where id = p_order_id
    and outlet_id = p_outlet_id
    and tenant_id = p_tenant_id
  for update;

  if not found then
    raise exception 'Order not found';
  end if;

  if v_order.status = 'voided' then
    raise exception 'Order is already voided';
  end if;

  v_prev_status := v_order.status;

  select *
  into v_bill
  from public.bills
  where order_id = p_order_id
    and status <> 'voided'
  for update;

  if found then
    if exists (select 1 from public.payments where bill_id = v_bill.id) then
      raise exception 'Cannot void a bill after payments have been recorded';
    end if;

    update public.bills set status = 'voided' where id = v_bill.id;

    insert into public.audit_logs (
      tenant_id, outlet_id, actor_id, actor_role, action, entity_type, entity_id, reason
    )
    values (
      p_tenant_id, p_outlet_id, p_actor_id, v_role, 'void_bill', 'bill', v_bill.id, trim(p_reason)
    );
  end if;

  update public.orders
  set status = 'voided'
  where id = p_order_id
  returning * into v_order;

  if v_order.table_id is not null and v_prev_status in ('open', 'billed') then
    update public.floor_tables set status = 'available' where id = v_order.table_id;
  end if;

  insert into public.audit_logs (
    tenant_id, outlet_id, actor_id, actor_role, action, entity_type, entity_id, reason
  )
  values (
    p_tenant_id, p_outlet_id, p_actor_id, v_role, 'void_order', 'order', p_order_id, trim(p_reason)
  );

  return v_order;
end;
$$;

-- Fix 2: create_order with advisory lock on outlet + idempotency key
create or replace function public.create_order(
  p_actor_id uuid,
  p_tenant_id uuid,
  p_outlet_id uuid,
  p_table_id uuid,
  p_idempotency_key text,
  p_request_hash text,
  p_notes text,
  p_lines jsonb
)
returns public.orders
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_existing public.orders;
  v_order public.orders;
  v_table_status text;
  v_line jsonb;
begin
  perform public.assert_actor_outlet_access(
    p_actor_id,
    p_tenant_id,
    p_outlet_id,
    array['owner', 'manager', 'cashier', 'waiter']
  );

  if length(trim(coalesce(p_idempotency_key, ''))) = 0 then
    raise exception 'Idempotency key is required';
  end if;

  perform pg_advisory_xact_lock(hashtext(p_outlet_id::text || ':' || p_idempotency_key));

  select *
  into v_existing
  from public.orders
  where outlet_id = p_outlet_id
    and idempotency_key = p_idempotency_key;

  if found then
    if v_existing.request_hash <> p_request_hash then
      raise exception 'Idempotency key reused with different payload';
    end if;
    return v_existing;
  end if;

  if jsonb_typeof(p_lines) <> 'array' or jsonb_array_length(p_lines) = 0 then
    raise exception 'Order must contain at least one line';
  end if;

  if p_table_id is not null then
    select status
    into v_table_status
    from public.floor_tables
    where id = p_table_id
      and outlet_id = p_outlet_id
      and tenant_id = p_tenant_id
    for update;

    if not found then
      raise exception 'Floor table not found in outlet';
    end if;

    if v_table_status <> 'available' then
      raise exception 'Floor table is already occupied';
    end if;

    update public.floor_tables
    set status = 'occupied'
    where id = p_table_id
      and outlet_id = p_outlet_id
      and tenant_id = p_tenant_id;
  end if;

  insert into public.orders (
    tenant_id,
    outlet_id,
    table_id,
    status,
    idempotency_key,
    request_hash,
    notes,
    created_by
  )
  values (
    p_tenant_id,
    p_outlet_id,
    p_table_id,
    'open',
    p_idempotency_key,
    p_request_hash,
    coalesce(p_notes, ''),
    p_actor_id
  )
  returning * into v_order;

  for v_line in select * from jsonb_array_elements(p_lines)
  loop
    insert into public.order_lines (
      tenant_id,
      outlet_id,
      order_id,
      item_id,
      variant_id,
      combo_id,
      name_snapshot,
      variant_name_snapshot,
      modifiers_snapshot,
      unit_price_paise,
      quantity,
      gst_rate_bps,
      notes
    )
    values (
      p_tenant_id,
      p_outlet_id,
      v_order.id,
      nullif(v_line->>'item_id', '')::uuid,
      nullif(v_line->>'variant_id', '')::uuid,
      nullif(v_line->>'combo_id', '')::uuid,
      v_line->>'name_snapshot',
      nullif(v_line->>'variant_name_snapshot', ''),
      coalesce(v_line->'modifiers_snapshot', '[]'::jsonb),
      (v_line->>'unit_price_paise')::integer,
      (v_line->>'quantity')::integer,
      (v_line->>'gst_rate_bps')::integer,
      coalesce(v_line->>'notes', '')
    );
  end loop;

  return v_order;
end;
$$;

-- Fix 2b & 3: record_payment locks order before bill, then checks idempotency
create or replace function public.record_payment(
  p_actor_id uuid,
  p_tenant_id uuid,
  p_outlet_id uuid,
  p_bill_id uuid,
  p_method text,
  p_amount_paise integer,
  p_idempotency_key text,
  p_request_hash text
)
returns public.payments
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_order_id uuid;
  v_order public.orders;
  v_bill public.bills;
  v_existing public.payments;
  v_paid_so_far bigint;
  v_payment public.payments;
begin
  perform public.assert_actor_outlet_access(
    p_actor_id,
    p_tenant_id,
    p_outlet_id,
    array['owner', 'manager', 'cashier']
  );

  if length(trim(coalesce(p_idempotency_key, ''))) = 0 then
    raise exception 'Idempotency key is required';
  end if;

  if p_amount_paise <= 0 then
    raise exception 'Payment amount must be positive';
  end if;

  select order_id
  into v_order_id
  from public.bills
  where id = p_bill_id
    and outlet_id = p_outlet_id
    and tenant_id = p_tenant_id;

  if not found then
    raise exception 'Bill not found';
  end if;

  -- Lock order before bill (matching void_order_or_bill)
  select *
  into v_order
  from public.orders
  where id = v_order_id
  for update;

  select *
  into v_bill
  from public.bills
  where id = p_bill_id
    and outlet_id = p_outlet_id
    and tenant_id = p_tenant_id
  for update;

  -- Check idempotency after locking
  select *
  into v_existing
  from public.payments
  where outlet_id = p_outlet_id
    and idempotency_key = p_idempotency_key;

  if found then
    if v_existing.request_hash <> p_request_hash then
      raise exception 'Idempotency key reused with different payload';
    end if;
    return v_existing;
  end if;

  if v_bill.status = 'voided' then
    raise exception 'Cannot pay a voided bill';
  end if;

  if v_bill.status = 'paid' then
    raise exception 'Bill is already paid';
  end if;

  select coalesce(sum(amount_paise::bigint), 0)
  into v_paid_so_far
  from public.payments
  where bill_id = p_bill_id;

  if v_paid_so_far + p_amount_paise > v_bill.total_paise then
    raise exception 'Payment exceeds remaining bill total';
  end if;

  insert into public.payments (
    tenant_id,
    outlet_id,
    bill_id,
    method,
    amount_paise,
    idempotency_key,
    request_hash,
    created_by
  )
  values (
    p_tenant_id,
    p_outlet_id,
    p_bill_id,
    p_method,
    p_amount_paise,
    p_idempotency_key,
    p_request_hash,
    p_actor_id
  )
  returning * into v_payment;

  if v_paid_so_far + p_amount_paise = v_bill.total_paise then
    update public.bills set status = 'paid' where id = p_bill_id;
    update public.orders set status = 'paid' where id = v_order_id;

    if v_order.table_id is not null then
      update public.floor_tables
      set status = 'available'
      where id = v_order.table_id;
    end if;
  else
    update public.bills set status = 'partially_paid' where id = p_bill_id;
  end if;

  return v_payment;
end;
$$;

-- Fix 3b: apply_bill_discount locks order before bill
create or replace function public.apply_bill_discount(
  p_actor_id uuid,
  p_tenant_id uuid,
  p_outlet_id uuid,
  p_bill_id uuid,
  p_discount_paise integer,
  p_reason text
)
returns public.bills
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_role text;
  v_order_id uuid;
  v_order public.orders;
  v_bill public.bills;
  v_totals record;
  v_new_status text;
begin
  v_role := public.assert_actor_outlet_access(
    p_actor_id,
    p_tenant_id,
    p_outlet_id,
    array['owner', 'manager']
  );

  if length(trim(coalesce(p_reason, ''))) = 0 then
    raise exception 'Discount reason is required';
  end if;

  select order_id
  into v_order_id
  from public.bills
  where id = p_bill_id
    and outlet_id = p_outlet_id
    and tenant_id = p_tenant_id;

  if not found then
    raise exception 'Bill not found';
  end if;

  -- Lock order before bill (matching void_order_or_bill)
  select *
  into v_order
  from public.orders
  where id = v_order_id
  for update;

  select *
  into v_bill
  from public.bills
  where id = p_bill_id
    and outlet_id = p_outlet_id
    and tenant_id = p_tenant_id
  for update;

  if v_bill.status = 'voided' or v_bill.status = 'paid' then
    raise exception 'Cannot discount a % bill', v_bill.status;
  end if;

  if exists (select 1 from public.payments where bill_id = p_bill_id) then
    raise exception 'Cannot discount a bill after payments have been recorded';
  end if;

  select * into v_totals from public.compute_order_bill_totals(v_bill.order_id, p_discount_paise);

  v_new_status := case when v_totals.total_paise = 0 then 'paid' else 'unpaid' end;

  update public.bills
  set discount_paise = v_totals.discount_paise,
      discount_reason = trim(p_reason),
      cgst_paise = v_totals.cgst_paise,
      sgst_paise = v_totals.sgst_paise,
      total_paise = v_totals.total_paise,
      status = v_new_status
  where id = p_bill_id
  returning * into v_bill;

  if v_new_status = 'paid' then
    update public.orders set status = 'paid' where id = v_order_id;

    if v_order.table_id is not null then
      update public.floor_tables set status = 'available' where id = v_order.table_id;
    end if;
  end if;

  insert into public.audit_logs (
    tenant_id,
    outlet_id,
    actor_id,
    actor_role,
    action,
    entity_type,
    entity_id,
    reason,
    metadata
  )
  values (
    p_tenant_id,
    p_outlet_id,
    p_actor_id,
    v_role,
    'discount',
    'bill',
    p_bill_id,
    trim(p_reason),
    jsonb_build_object(
      'discount_paise', p_discount_paise,
      'new_total_paise', v_totals.total_paise
    )
  );

  return v_bill;
end;
$$;

-- Fix 4: Block adding a variant to an item used in a combo without a variant_id
create or replace function public.prevent_variant_if_combo_missing_variant()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if exists (
    select 1
    from public.combo_items ci
    where ci.item_id = new.item_id
      and ci.tenant_id = new.tenant_id
      and ci.variant_id is null
  ) then
    raise exception 'Cannot add variant to item % because it is used in a combo without a variant_id', new.item_id;
  end if;
  return new;
end;
$$;

drop trigger if exists menu_variants_block_combo_without_variant on public.menu_variants;
create trigger menu_variants_block_combo_without_variant
  before insert on public.menu_variants
  for each row
  execute function public.prevent_variant_if_combo_missing_variant();

-- --- 0014_kitchen_stations.sql ---
-- Phase 4 Slice 1: kitchen_stations, item_station_assignments, default station backfill & trigger

create table if not exists public.kitchen_stations (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  outlet_id uuid not null,
  name text not null,
  is_default boolean not null default false,
  created_at timestamptz not null default now(),
  unique (id, outlet_id, tenant_id),
  unique (outlet_id, name),
  foreign key (outlet_id, tenant_id)
    references public.outlets(id, tenant_id)
    on delete cascade
);

create unique index if not exists kitchen_stations_one_default_per_outlet
  on public.kitchen_stations (outlet_id)
  where (is_default = true);

alter table public.kitchen_stations enable row level security;
revoke all on public.kitchen_stations from anon;

drop policy if exists "members can select allowed kitchen stations" on public.kitchen_stations;
create policy "members can select allowed kitchen stations"
  on public.kitchen_stations
  for select
  to authenticated
  using (
    tenant_id = (select public.current_user_tenant_id())
    and (
      (select public.current_user_role()) = 'owner'
      or outlet_id = (select public.current_user_outlet_id())
    )
  );

create table if not exists public.item_station_assignments (
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  outlet_id uuid not null,
  item_id uuid not null,
  station_id uuid not null,
  created_at timestamptz not null default now(),
  primary key (outlet_id, item_id),
  foreign key (outlet_id, tenant_id)
    references public.outlets(id, tenant_id)
    on delete cascade,
  foreign key (item_id, tenant_id)
    references public.menu_items(id, tenant_id)
    on delete cascade,
  foreign key (station_id, outlet_id, tenant_id)
    references public.kitchen_stations(id, outlet_id, tenant_id)
    on delete cascade
);

alter table public.item_station_assignments enable row level security;
revoke all on public.item_station_assignments from anon;

drop policy if exists "members can select allowed item station assignments" on public.item_station_assignments;
create policy "members can select allowed item station assignments"
  on public.item_station_assignments
  for select
  to authenticated
  using (
    tenant_id = (select public.current_user_tenant_id())
    and (
      (select public.current_user_role()) = 'owner'
      or outlet_id = (select public.current_user_outlet_id())
    )
  );

-- Backfill default station for all existing outlets
insert into public.kitchen_stations (tenant_id, outlet_id, name, is_default)
select o.tenant_id, o.id, 'Main Kitchen', true
from public.outlets o
where not exists (
  select 1
  from public.kitchen_stations ks
  where ks.outlet_id = o.id
    and ks.is_default = true
)
on conflict (outlet_id, name) do update set is_default = true;

-- Auto-create default station for new outlets
create or replace function public.create_default_kitchen_station_for_outlet()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.kitchen_stations (tenant_id, outlet_id, name, is_default)
  values (new.tenant_id, new.id, 'Main Kitchen', true)
  on conflict (outlet_id, name) do nothing;
  return new;
end;
$$;

drop trigger if exists outlets_create_default_kitchen_station on public.outlets;
create trigger outlets_create_default_kitchen_station
  after insert on public.outlets
  for each row
  execute function public.create_default_kitchen_station_for_outlet();

-- Service-role RPCs
create or replace function public.create_kitchen_station(
  p_actor_id uuid,
  p_tenant_id uuid,
  p_outlet_id uuid,
  p_name text
)
returns public.kitchen_stations
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_row public.kitchen_stations;
begin
  perform public.assert_actor_outlet_access(
    p_actor_id,
    p_tenant_id,
    p_outlet_id,
    array['owner', 'manager']
  );

  if length(trim(coalesce(p_name, ''))) = 0 then
    raise exception 'Station name is required';
  end if;

  insert into public.kitchen_stations (tenant_id, outlet_id, name, is_default)
  values (p_tenant_id, p_outlet_id, trim(p_name), false)
  returning * into v_row;

  return v_row;
end;
$$;

revoke all on function public.create_kitchen_station(uuid, uuid, uuid, text) from public, anon, authenticated;
grant execute on function public.create_kitchen_station(uuid, uuid, uuid, text) to service_role;

create or replace function public.rename_kitchen_station(
  p_actor_id uuid,
  p_tenant_id uuid,
  p_outlet_id uuid,
  p_station_id uuid,
  p_name text
)
returns public.kitchen_stations
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_row public.kitchen_stations;
begin
  perform public.assert_actor_outlet_access(
    p_actor_id,
    p_tenant_id,
    p_outlet_id,
    array['owner', 'manager']
  );

  if length(trim(coalesce(p_name, ''))) = 0 then
    raise exception 'Station name is required';
  end if;

  update public.kitchen_stations
  set name = trim(p_name)
  where id = p_station_id
    and outlet_id = p_outlet_id
    and tenant_id = p_tenant_id
  returning * into v_row;

  if not found then
    raise exception 'Kitchen station not found';
  end if;

  return v_row;
end;
$$;

revoke all on function public.rename_kitchen_station(uuid, uuid, uuid, uuid, text) from public, anon, authenticated;
grant execute on function public.rename_kitchen_station(uuid, uuid, uuid, uuid, text) to service_role;

create or replace function public.assign_item_station(
  p_actor_id uuid,
  p_tenant_id uuid,
  p_outlet_id uuid,
  p_item_id uuid,
  p_station_id uuid
)
returns public.item_station_assignments
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_row public.item_station_assignments;
begin
  perform public.assert_actor_outlet_access(
    p_actor_id,
    p_tenant_id,
    p_outlet_id,
    array['owner', 'manager']
  );

  insert into public.item_station_assignments (tenant_id, outlet_id, item_id, station_id)
  values (p_tenant_id, p_outlet_id, p_item_id, p_station_id)
  on conflict (outlet_id, item_id)
  do update set station_id = excluded.station_id
  returning * into v_row;

  return v_row;
end;
$$;

revoke all on function public.assign_item_station(uuid, uuid, uuid, uuid, uuid) from public, anon, authenticated;
grant execute on function public.assign_item_station(uuid, uuid, uuid, uuid, uuid) to service_role;

-- --- 0015_kots.sql ---
-- Phase 4 Slice 2: KOTs, sequential KOT numbers, combo snapshot routing, realtime, and unsent-lines bill guard

-- 1. Extend order_lines with kot_sent_at, status, cancel_reason, and combo_components_snapshot
alter table public.order_lines
  add column if not exists kot_sent_at timestamptz null,
  add column if not exists status text not null default 'active' check (status in ('active', 'cancelled')),
  add column if not exists cancel_reason text null,
  add column if not exists combo_components_snapshot jsonb not null default '[]'::jsonb;

-- Update create_order and add_order_line to persist combo_components_snapshot
create or replace function public.create_order(
  p_actor_id uuid,
  p_tenant_id uuid,
  p_outlet_id uuid,
  p_table_id uuid,
  p_idempotency_key text,
  p_request_hash text,
  p_notes text,
  p_lines jsonb
)
returns public.orders
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_existing public.orders;
  v_order public.orders;
  v_table_status text;
  v_line jsonb;
begin
  perform public.assert_actor_outlet_access(
    p_actor_id,
    p_tenant_id,
    p_outlet_id,
    array['owner', 'manager', 'cashier', 'waiter']
  );

  if length(trim(coalesce(p_idempotency_key, ''))) = 0 then
    raise exception 'Idempotency key is required';
  end if;

  perform pg_advisory_xact_lock(hashtext(p_outlet_id::text || ':' || p_idempotency_key));

  select *
  into v_existing
  from public.orders
  where outlet_id = p_outlet_id
    and idempotency_key = p_idempotency_key;

  if found then
    if v_existing.request_hash <> p_request_hash then
      raise exception 'Idempotency key reused with different payload';
    end if;
    return v_existing;
  end if;

  if jsonb_typeof(p_lines) <> 'array' or jsonb_array_length(p_lines) = 0 then
    raise exception 'Order must contain at least one line';
  end if;

  if p_table_id is not null then
    select status
    into v_table_status
    from public.floor_tables
    where id = p_table_id
      and outlet_id = p_outlet_id
      and tenant_id = p_tenant_id
    for update;

    if not found then
      raise exception 'Floor table not found in outlet';
    end if;

    if v_table_status <> 'available' then
      raise exception 'Floor table is already occupied';
    end if;

    update public.floor_tables
    set status = 'occupied'
    where id = p_table_id
      and outlet_id = p_outlet_id
      and tenant_id = p_tenant_id;
  end if;

  insert into public.orders (
    tenant_id,
    outlet_id,
    table_id,
    status,
    idempotency_key,
    request_hash,
    notes,
    created_by
  )
  values (
    p_tenant_id,
    p_outlet_id,
    p_table_id,
    'open',
    p_idempotency_key,
    p_request_hash,
    coalesce(p_notes, ''),
    p_actor_id
  )
  returning * into v_order;

  for v_line in select * from jsonb_array_elements(p_lines)
  loop
    insert into public.order_lines (
      tenant_id,
      outlet_id,
      order_id,
      item_id,
      variant_id,
      combo_id,
      name_snapshot,
      variant_name_snapshot,
      modifiers_snapshot,
      combo_components_snapshot,
      unit_price_paise,
      quantity,
      gst_rate_bps,
      notes
    )
    values (
      p_tenant_id,
      p_outlet_id,
      v_order.id,
      nullif(v_line->>'item_id', '')::uuid,
      nullif(v_line->>'variant_id', '')::uuid,
      nullif(v_line->>'combo_id', '')::uuid,
      v_line->>'name_snapshot',
      nullif(v_line->>'variant_name_snapshot', ''),
      coalesce(v_line->'modifiers_snapshot', '[]'::jsonb),
      coalesce(v_line->'combo_components_snapshot', '[]'::jsonb),
      (v_line->>'unit_price_paise')::integer,
      (v_line->>'quantity')::integer,
      (v_line->>'gst_rate_bps')::integer,
      coalesce(v_line->>'notes', '')
    );
  end loop;

  return v_order;
end;
$$;

create or replace function public.add_order_line(
  p_actor_id uuid,
  p_tenant_id uuid,
  p_outlet_id uuid,
  p_order_id uuid,
  p_line jsonb
)
returns public.order_lines
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_status text;
  v_row public.order_lines;
begin
  perform public.assert_actor_outlet_access(
    p_actor_id,
    p_tenant_id,
    p_outlet_id,
    array['owner', 'manager', 'cashier', 'waiter']
  );

  select status
  into v_status
  from public.orders
  where id = p_order_id
    and outlet_id = p_outlet_id
    and tenant_id = p_tenant_id
  for update;

  if not found then
    raise exception 'Order not found';
  end if;

  if v_status <> 'open' then
    raise exception 'Only open orders can be modified';
  end if;

  insert into public.order_lines (
    tenant_id,
    outlet_id,
    order_id,
    item_id,
    variant_id,
    combo_id,
    name_snapshot,
    variant_name_snapshot,
    modifiers_snapshot,
    combo_components_snapshot,
    unit_price_paise,
    quantity,
    gst_rate_bps,
    notes
  )
  values (
    p_tenant_id,
    p_outlet_id,
    p_order_id,
    nullif(p_line->>'item_id', '')::uuid,
    nullif(p_line->>'variant_id', '')::uuid,
    nullif(p_line->>'combo_id', '')::uuid,
    p_line->>'name_snapshot',
    nullif(p_line->>'variant_name_snapshot', ''),
    coalesce(p_line->'modifiers_snapshot', '[]'::jsonb),
    coalesce(p_line->'combo_components_snapshot', '[]'::jsonb),
    (p_line->>'unit_price_paise')::integer,
    (p_line->>'quantity')::integer,
    (p_line->>'gst_rate_bps')::integer,
    coalesce(p_line->>'notes', '')
  )
  returning * into v_row;

  return v_row;
end;
$$;

-- 2. KOT tables (read-only under RLS, no prices)
create table if not exists public.outlet_kot_counters (
  outlet_id uuid primary key references public.outlets(id) on delete cascade,
  last_number integer not null default 0 check (last_number >= 0)
);

alter table public.outlet_kot_counters enable row level security;
revoke all on public.outlet_kot_counters from anon, authenticated;

create table if not exists public.kot_batches (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  outlet_id uuid not null,
  order_id uuid not null,
  idempotency_key text not null,
  request_hash text not null,
  created_by uuid not null references auth.users(id) on delete restrict,
  created_at timestamptz not null default now(),
  unique (outlet_id, idempotency_key),
  foreign key (order_id, outlet_id, tenant_id)
    references public.orders(id, outlet_id, tenant_id)
    on delete cascade
);

alter table public.kot_batches enable row level security;
revoke all on public.kot_batches from anon, authenticated;

create table if not exists public.kots (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  outlet_id uuid not null,
  order_id uuid not null,
  batch_id uuid not null references public.kot_batches(id) on delete cascade,
  station_id uuid not null,
  kot_number integer not null check (kot_number > 0),
  status text not null default 'new' check (status in ('new', 'preparing', 'ready', 'served', 'cancelled')),
  created_at timestamptz not null default now(),
  unique (id, outlet_id, tenant_id),
  unique (outlet_id, kot_number),
  foreign key (order_id, outlet_id, tenant_id)
    references public.orders(id, outlet_id, tenant_id)
    on delete cascade,
  foreign key (station_id, outlet_id, tenant_id)
    references public.kitchen_stations(id, outlet_id, tenant_id)
    on delete restrict
);

alter table public.kots enable row level security;
revoke all on public.kots from anon;

drop policy if exists "members can select allowed kots" on public.kots;
create policy "members can select allowed kots"
  on public.kots
  for select
  to authenticated
  using (
    tenant_id = (select public.current_user_tenant_id())
    and (
      (select public.current_user_role()) = 'owner'
      or outlet_id = (select public.current_user_outlet_id())
    )
  );

create table if not exists public.kot_lines (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  outlet_id uuid not null,
  kot_id uuid not null,
  order_line_id uuid not null references public.order_lines(id) on delete cascade,
  name_snapshot text not null,
  variant_name_snapshot text null,
  modifiers_snapshot jsonb not null default '[]'::jsonb,
  quantity integer not null check (quantity > 0),
  notes text not null default '',
  status text not null default 'active' check (status in ('active', 'cancelled')),
  cancel_reason text null,
  created_at timestamptz not null default now(),
  foreign key (kot_id, outlet_id, tenant_id)
    references public.kots(id, outlet_id, tenant_id)
    on delete cascade
);

alter table public.kot_lines enable row level security;
revoke all on public.kot_lines from anon;

drop policy if exists "members can select allowed kot lines" on public.kot_lines;
create policy "members can select allowed kot lines"
  on public.kot_lines
  for select
  to authenticated
  using (
    tenant_id = (select public.current_user_tenant_id())
    and (
      (select public.current_user_role()) = 'owner'
      or outlet_id = (select public.current_user_outlet_id())
    )
  );

-- Add kots and kot_lines to supabase_realtime publication
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'kots'
    ) then
      alter publication supabase_realtime add table public.kots;
    end if;
    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'kot_lines'
    ) then
      alter publication supabase_realtime add table public.kot_lines;
    end if;
  end if;
end $$;

-- 3. send_to_kitchen RPC
create or replace function public.send_to_kitchen(
  p_actor_id uuid,
  p_tenant_id uuid,
  p_outlet_id uuid,
  p_order_id uuid,
  p_idempotency_key text,
  p_request_hash text,
  p_line_stations jsonb default '[]'::jsonb
)
returns setof public.kots
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_order public.orders;
  v_batch public.kot_batches;
  v_default_station_id uuid;
  v_map_entry jsonb;
  v_ol record;
  v_comp jsonb;
  v_station_id uuid;
  v_kot_id uuid;
  v_kot_num integer;
  v_st_rec record;
begin
  perform public.assert_actor_outlet_access(
    p_actor_id,
    p_tenant_id,
    p_outlet_id,
    array['owner', 'manager', 'cashier', 'waiter']
  );

  if length(trim(coalesce(p_idempotency_key, ''))) = 0 then
    raise exception 'Idempotency key is required';
  end if;

  perform pg_advisory_xact_lock(hashtext(p_outlet_id::text || ':' || p_idempotency_key));

  select *
  into v_order
  from public.orders
  where id = p_order_id
    and outlet_id = p_outlet_id
    and tenant_id = p_tenant_id
  for update;

  if not found then
    raise exception 'Order not found';
  end if;

  select *
  into v_batch
  from public.kot_batches
  where outlet_id = p_outlet_id
    and idempotency_key = p_idempotency_key;

  if found then
    if v_batch.request_hash <> p_request_hash then
      raise exception 'Idempotency key reused with different payload';
    end if;
    return query
      select * from public.kots where batch_id = v_batch.id order by kot_number;
    return;
  end if;

  if v_order.status <> 'open' then
    raise exception 'Only open orders can be sent to kitchen';
  end if;

  select id
  into v_default_station_id
  from public.kitchen_stations
  where outlet_id = p_outlet_id
    and tenant_id = p_tenant_id
    and is_default = true
  limit 1;

  if v_default_station_id is null then
    raise exception 'Outlet has no default kitchen station';
  end if;

  -- Validate p_line_stations entries (order_line must belong to order; station must belong to outlet)
  if jsonb_typeof(coalesce(p_line_stations, '[]'::jsonb)) <> 'array' then
    raise exception 'p_line_stations must be an array';
  end if;

  create temp table if not exists _kot_route_overrides (
    order_line_id uuid primary key,
    station_id uuid not null
  ) on commit drop;
  truncate _kot_route_overrides;

  for v_map_entry in select * from jsonb_array_elements(coalesce(p_line_stations, '[]'::jsonb))
  loop
    if not exists (
      select 1 from public.order_lines ol
      where ol.id = (v_map_entry->>'order_line_id')::uuid
        and ol.order_id = p_order_id
    ) then
      raise exception 'Order line does not belong to order';
    end if;

    if not exists (
      select 1 from public.kitchen_stations ks
      where ks.id = (v_map_entry->>'station_id')::uuid
        and ks.outlet_id = p_outlet_id
        and ks.tenant_id = p_tenant_id
    ) then
      raise exception 'Station does not belong to outlet';
    end if;

    insert into _kot_route_overrides (order_line_id, station_id)
    values ((v_map_entry->>'order_line_id')::uuid, (v_map_entry->>'station_id')::uuid)
    on conflict (order_line_id) do update set station_id = excluded.station_id;
  end loop;

  create temp table if not exists _pending_kot_items (
    station_id uuid not null,
    order_line_id uuid not null,
    name_snapshot text not null,
    variant_name_snapshot text null,
    modifiers_snapshot jsonb not null,
    quantity integer not null,
    notes text not null
  ) on commit drop;
  truncate _pending_kot_items;

  for v_ol in
    select *
    from public.order_lines
    where order_id = p_order_id
      and kot_sent_at is null
      and status = 'active'
    order by created_at, id
  loop
    if v_ol.combo_id is not null and jsonb_array_length(v_ol.combo_components_snapshot) > 0 then
      for v_comp in select * from jsonb_array_elements(v_ol.combo_components_snapshot)
      loop
        select coalesce(
          (select ro.station_id from _kot_route_overrides ro where ro.order_line_id = v_ol.id),
          (select isa.station_id from public.item_station_assignments isa
           where isa.outlet_id = p_outlet_id and isa.item_id = (v_comp->>'item_id')::uuid),
          v_default_station_id
        ) into v_station_id;

        insert into _pending_kot_items (
          station_id, order_line_id, name_snapshot, variant_name_snapshot,
          modifiers_snapshot, quantity, notes
        )
        values (
          v_station_id,
          v_ol.id,
          (v_comp->>'name') || ' (' || v_ol.name_snapshot || ')',
          nullif(v_comp->>'variant_name', ''),
          '[]'::jsonb,
          ((v_comp->>'quantity')::integer * v_ol.quantity),
          v_ol.notes
        );
      end loop;
    else
      select coalesce(
        (select ro.station_id from _kot_route_overrides ro where ro.order_line_id = v_ol.id),
        (select isa.station_id from public.item_station_assignments isa
         where isa.outlet_id = p_outlet_id and isa.item_id = v_ol.item_id),
        v_default_station_id
      ) into v_station_id;

      insert into _pending_kot_items (
        station_id, order_line_id, name_snapshot, variant_name_snapshot,
        modifiers_snapshot, quantity, notes
      )
      values (
        v_station_id,
        v_ol.id,
        v_ol.name_snapshot,
        v_ol.variant_name_snapshot,
        v_ol.modifiers_snapshot,
        v_ol.quantity,
        v_ol.notes
      );
    end if;
  end loop;

  if not exists (select 1 from _pending_kot_items) then
    raise exception 'No unsent active order lines to send to kitchen';
  end if;

  insert into public.kot_batches (
    tenant_id, outlet_id, order_id, idempotency_key, request_hash, created_by
  )
  values (
    p_tenant_id, p_outlet_id, p_order_id, p_idempotency_key, p_request_hash, p_actor_id
  )
  returning * into v_batch;

  for v_st_rec in
    select distinct p.station_id
    from _pending_kot_items p
    order by p.station_id
  loop
    insert into public.outlet_kot_counters (outlet_id, last_number)
    values (p_outlet_id, 1)
    on conflict (outlet_id)
    do update set last_number = public.outlet_kot_counters.last_number + 1
    returning last_number into v_kot_num;

    insert into public.kots (
      tenant_id, outlet_id, order_id, batch_id, station_id, kot_number, status
    )
    values (
      p_tenant_id, p_outlet_id, p_order_id, v_batch.id, v_st_rec.station_id, v_kot_num, 'new'
    )
    returning id into v_kot_id;

    insert into public.kot_lines (
      tenant_id, outlet_id, kot_id, order_line_id,
      name_snapshot, variant_name_snapshot, modifiers_snapshot, quantity, notes, status
    )
    select
      p_tenant_id, p_outlet_id, v_kot_id, p.order_line_id,
      p.name_snapshot, p.variant_name_snapshot, p.modifiers_snapshot, p.quantity, p.notes, 'active'
    from _pending_kot_items p
    where p.station_id = v_st_rec.station_id;
  end loop;

  update public.order_lines
  set kot_sent_at = now()
  where order_id = p_order_id
    and kot_sent_at is null
    and status = 'active';

  return query
    select * from public.kots where batch_id = v_batch.id order by kot_number;
end;
$$;

revoke all on function public.send_to_kitchen(uuid, uuid, uuid, uuid, text, text, jsonb) from public, anon, authenticated;
grant execute on function public.send_to_kitchen(uuid, uuid, uuid, uuid, text, text, jsonb) to service_role;

-- 4. Update compute_order_bill_totals (exclude cancelled lines) and generate_bill (block unsent or fully cancelled)
create or replace function public.compute_order_bill_totals(
  p_order_id uuid,
  p_discount_paise integer default 0
)
returns table (
  subtotal_paise integer,
  discount_paise integer,
  cgst_paise integer,
  sgst_paise integer,
  total_paise integer
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_subtotal bigint := 0;
  v_cgst bigint := 0;
  v_sgst bigint := 0;
begin
  select coalesce(sum(unit_price_paise::bigint * quantity::bigint), 0)
  into v_subtotal
  from public.order_lines
  where order_id = p_order_id
    and status = 'active';

  if p_discount_paise < 0 or p_discount_paise > v_subtotal then
    raise exception 'Discount must be between 0 and subtotal';
  end if;

  with line_base as (
    select
      id,
      gst_rate_bps,
      (unit_price_paise::bigint * quantity::bigint) as line_sub,
      row_number() over (order by created_at, id) as rn
    from public.order_lines
    where order_id = p_order_id
      and status = 'active'
  ),
  line_floors as (
    select
      id,
      gst_rate_bps,
      line_sub,
      rn,
      case when v_subtotal = 0 then 0::bigint
           else div(p_discount_paise::bigint * line_sub, v_subtotal)
      end as floor_share,
      case when v_subtotal = 0 then 0::bigint
           else (p_discount_paise::bigint * line_sub) % v_subtotal
      end as rem
    from line_base
  ),
  rem_budget as (
    select (p_discount_paise::bigint - coalesce(sum(floor_share), 0)) as rem_total
    from line_floors
  ),
  ranked as (
    select
      lf.*,
      row_number() over (order by lf.rem desc, lf.rn asc) as rem_rank,
      rb.rem_total
    from line_floors lf
    cross join rem_budget rb
  ),
  line_taxable as (
    select
      gst_rate_bps,
      (line_sub - (floor_share + case when rem_rank <= rem_total then 1 else 0 end)) as taxable
    from ranked
  ),
  grouped as (
    select
      gst_rate_bps,
      sum(taxable) as group_taxable
    from line_taxable
    group by gst_rate_bps
  )
  select
    coalesce(sum(div(group_taxable::bigint * gst_rate_bps::bigint + 10000, 20000)), 0)::bigint,
    coalesce(sum(div(group_taxable::bigint * gst_rate_bps::bigint + 10000, 20000)), 0)::bigint
  into v_cgst, v_sgst
  from grouped;

  subtotal_paise := v_subtotal::integer;
  discount_paise := p_discount_paise;
  cgst_paise := v_cgst::integer;
  sgst_paise := v_sgst::integer;
  total_paise := (v_subtotal - p_discount_paise + v_cgst + v_sgst)::integer;
  return next;
end;
$$;

create or replace function public.generate_bill(
  p_actor_id uuid,
  p_tenant_id uuid,
  p_outlet_id uuid,
  p_order_id uuid
)
returns public.bills
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_order public.orders;
  v_existing public.bills;
  v_bill public.bills;
  v_bill_num integer;
  v_totals record;
  v_bill_status text;
  v_order_status text;
begin
  perform public.assert_actor_outlet_access(
    p_actor_id,
    p_tenant_id,
    p_outlet_id,
    array['owner', 'manager', 'cashier', 'waiter']
  );

  select *
  into v_order
  from public.orders
  where id = p_order_id
    and outlet_id = p_outlet_id
    and tenant_id = p_tenant_id
  for update;

  if not found then
    raise exception 'Order not found';
  end if;

  select *
  into v_existing
  from public.bills
  where order_id = p_order_id
    and outlet_id = p_outlet_id
    and tenant_id = p_tenant_id
    and status <> 'voided';

  if found then
    return v_existing;
  end if;

  if v_order.status <> 'open' then
    raise exception 'Cannot bill order with status %', v_order.status;
  end if;

  if not exists (
    select 1 from public.order_lines
    where order_id = p_order_id and status = 'active'
  ) then
    raise exception 'Cannot bill an order with no active lines';
  end if;

  if exists (
    select 1 from public.order_lines
    where order_id = p_order_id and status = 'active' and kot_sent_at is null
  ) then
    raise exception 'Cannot generate bill while active lines have not been sent to kitchen';
  end if;

  insert into public.outlet_bill_counters (outlet_id, last_number)
  values (p_outlet_id, 1)
  on conflict (outlet_id)
  do update set last_number = public.outlet_bill_counters.last_number + 1
  returning last_number into v_bill_num;

  select * into v_totals from public.compute_order_bill_totals(p_order_id, 0);

  if v_totals.total_paise = 0 then
    v_bill_status := 'paid';
    v_order_status := 'paid';
  else
    v_bill_status := 'unpaid';
    v_order_status := 'billed';
  end if;

  insert into public.bills (
    tenant_id,
    outlet_id,
    order_id,
    bill_number,
    subtotal_paise,
    discount_paise,
    cgst_paise,
    sgst_paise,
    total_paise,
    status,
    created_by
  )
  values (
    p_tenant_id,
    p_outlet_id,
    p_order_id,
    v_bill_num,
    v_totals.subtotal_paise,
    v_totals.discount_paise,
    v_totals.cgst_paise,
    v_totals.sgst_paise,
    v_totals.total_paise,
    v_bill_status,
    p_actor_id
  )
  returning * into v_bill;

  update public.orders
  set status = v_order_status
  where id = p_order_id;

  if v_order_status = 'paid' and v_order.table_id is not null then
    update public.floor_tables
    set status = 'available'
    where id = v_order.table_id;
  end if;

  return v_bill;
end;
$$;

-- --- 0016_kot_status_and_cancellations.sql ---
-- Phase 4 Slice 3: KOT status transitions, sent-line lock, cancel_kot_line, and void KOT cancellation

-- Allow 'cancel_kot_line' in audit_logs.action
alter table public.audit_logs
  drop constraint if exists audit_logs_action_check;

alter table public.audit_logs
  add constraint audit_logs_action_check
  check (action in ('discount', 'void_order', 'void_bill', 'cancel_kot_line'));

-- 1. advance_kot_status (locks order first, blocks cancelled KOTs)
create or replace function public.advance_kot_status(
  p_actor_id uuid,
  p_tenant_id uuid,
  p_outlet_id uuid,
  p_kot_id uuid,
  p_next_status text
)
returns public.kots
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_allowed_roles text[];
  v_order_id uuid;
  v_kot public.kots;
begin
  if p_next_status in ('preparing', 'ready') then
    v_allowed_roles := array['owner', 'manager', 'kitchen'];
  elsif p_next_status = 'served' then
    v_allowed_roles := array['owner', 'manager', 'cashier', 'waiter'];
  else
    raise exception 'Invalid target KOT status: %', p_next_status;
  end if;

  perform public.assert_actor_outlet_access(
    p_actor_id,
    p_tenant_id,
    p_outlet_id,
    v_allowed_roles
  );

  select order_id
  into v_order_id
  from public.kots
  where id = p_kot_id
    and outlet_id = p_outlet_id
    and tenant_id = p_tenant_id;

  if not found then
    raise exception 'KOT not found';
  end if;

  -- Consistent lock order: orders first
  perform 1 from public.orders where id = v_order_id for update;

  select *
  into v_kot
  from public.kots
  where id = p_kot_id
    and outlet_id = p_outlet_id
    and tenant_id = p_tenant_id
  for update;

  if v_kot.status = 'cancelled' then
    raise exception 'Cannot change status of a cancelled KOT';
  end if;

  if not (
    (v_kot.status = 'new' and p_next_status = 'preparing')
    or (v_kot.status = 'preparing' and p_next_status = 'ready')
    or (v_kot.status = 'ready' and p_next_status = 'served')
  ) then
    raise exception 'Invalid KOT transition from % to %', v_kot.status, p_next_status;
  end if;

  update public.kots
  set status = p_next_status
  where id = p_kot_id
  returning * into v_kot;

  return v_kot;
end;
$$;

revoke all on function public.advance_kot_status(uuid, uuid, uuid, uuid, text) from public, anon, authenticated;
grant execute on function public.advance_kot_status(uuid, uuid, uuid, uuid, text) to service_role;

-- 2. Block editing or removing sent or cancelled order lines
create or replace function public.update_order_line_qty(
  p_actor_id uuid,
  p_tenant_id uuid,
  p_outlet_id uuid,
  p_order_id uuid,
  p_line_id uuid,
  p_quantity integer
)
returns public.order_lines
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_status text;
  v_row public.order_lines;
begin
  perform public.assert_actor_outlet_access(
    p_actor_id,
    p_tenant_id,
    p_outlet_id,
    array['owner', 'manager', 'cashier', 'waiter']
  );

  if p_quantity <= 0 then
    raise exception 'Quantity must be positive';
  end if;

  select status
  into v_status
  from public.orders
  where id = p_order_id
    and outlet_id = p_outlet_id
    and tenant_id = p_tenant_id
  for update;

  if not found then
    raise exception 'Order not found';
  end if;

  if v_status <> 'open' then
    raise exception 'Only open orders can be modified';
  end if;

  select *
  into v_row
  from public.order_lines
  where id = p_line_id
    and order_id = p_order_id
    and outlet_id = p_outlet_id
    and tenant_id = p_tenant_id
  for update;

  if not found then
    raise exception 'Order line not found';
  end if;

  if v_row.status = 'cancelled' then
    raise exception 'Cancelled order lines cannot be edited';
  end if;

  if v_row.kot_sent_at is not null then
    raise exception 'Sent order lines cannot be edited';
  end if;

  update public.order_lines
  set quantity = p_quantity
  where id = p_line_id
  returning * into v_row;

  return v_row;
end;
$$;

create or replace function public.remove_order_line(
  p_actor_id uuid,
  p_tenant_id uuid,
  p_outlet_id uuid,
  p_order_id uuid,
  p_line_id uuid
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_status text;
  v_row public.order_lines;
begin
  perform public.assert_actor_outlet_access(
    p_actor_id,
    p_tenant_id,
    p_outlet_id,
    array['owner', 'manager', 'cashier', 'waiter']
  );

  select status
  into v_status
  from public.orders
  where id = p_order_id
    and outlet_id = p_outlet_id
    and tenant_id = p_tenant_id
  for update;

  if not found then
    raise exception 'Order not found';
  end if;

  if v_status <> 'open' then
    raise exception 'Only open orders can be modified';
  end if;

  select *
  into v_row
  from public.order_lines
  where id = p_line_id
    and order_id = p_order_id
    and outlet_id = p_outlet_id
    and tenant_id = p_tenant_id
  for update;

  if not found then
    raise exception 'Order line not found';
  end if;

  if v_row.status = 'cancelled' then
    raise exception 'Cancelled order lines cannot be removed';
  end if;

  if v_row.kot_sent_at is not null then
    raise exception 'Sent order lines cannot be removed; manager/owner must cancel with reason';
  end if;

  delete from public.order_lines where id = p_line_id;

  return p_line_id;
end;
$$;

-- 3. cancel_kot_line (owner/manager only, open orders only, audit logged)
create or replace function public.cancel_kot_line(
  p_actor_id uuid,
  p_tenant_id uuid,
  p_outlet_id uuid,
  p_order_line_id uuid,
  p_reason text
)
returns public.order_lines
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_role text;
  v_order_id uuid;
  v_order_status text;
  v_line public.order_lines;
  v_kot_id uuid;
begin
  v_role := public.assert_actor_outlet_access(
    p_actor_id,
    p_tenant_id,
    p_outlet_id,
    array['owner', 'manager']
  );

  if length(trim(coalesce(p_reason, ''))) = 0 then
    raise exception 'Cancellation reason is required';
  end if;

  select order_id
  into v_order_id
  from public.order_lines
  where id = p_order_line_id
    and outlet_id = p_outlet_id
    and tenant_id = p_tenant_id;

  if not found then
    raise exception 'Order line not found';
  end if;

  -- Lock order first
  select status
  into v_order_status
  from public.orders
  where id = v_order_id
  for update;

  if v_order_status <> 'open' then
    raise exception 'Can only cancel KOT lines while order is open';
  end if;

  select *
  into v_line
  from public.order_lines
  where id = p_order_line_id
  for update;

  if v_line.status = 'cancelled' then
    raise exception 'Order line is already cancelled';
  end if;

  if v_line.kot_sent_at is null then
    raise exception 'Unsent order line should be removed instead of cancelled';
  end if;

  update public.order_lines
  set status = 'cancelled',
      cancel_reason = trim(p_reason)
  where id = p_order_line_id
  returning * into v_line;

  update public.kot_lines
  set status = 'cancelled',
      cancel_reason = trim(p_reason)
  where order_line_id = p_order_line_id;

  for v_kot_id in
    select distinct kot_id
    from public.kot_lines
    where order_line_id = p_order_line_id
  loop
    if not exists (
      select 1 from public.kot_lines
      where kot_id = v_kot_id and status = 'active'
    ) then
      update public.kots set status = 'cancelled' where id = v_kot_id;
    end if;
  end loop;

  insert into public.audit_logs (
    tenant_id, outlet_id, actor_id, actor_role, action, entity_type, entity_id, reason, metadata
  )
  values (
    p_tenant_id,
    p_outlet_id,
    p_actor_id,
    v_role,
    'cancel_kot_line',
    'order_line',
    p_order_line_id,
    trim(p_reason),
    jsonb_build_object('order_id', v_order_id, 'item_name', v_line.name_snapshot)
  );

  return v_line;
end;
$$;

revoke all on function public.cancel_kot_line(uuid, uuid, uuid, uuid, text) from public, anon, authenticated;
grant execute on function public.cancel_kot_line(uuid, uuid, uuid, uuid, text) to service_role;

-- 4. Update void_order_or_bill to cancel KOTs and KOT lines
create or replace function public.void_order_or_bill(
  p_actor_id uuid,
  p_tenant_id uuid,
  p_outlet_id uuid,
  p_order_id uuid,
  p_reason text
)
returns public.orders
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_role text;
  v_order public.orders;
  v_bill public.bills;
  v_prev_status text;
begin
  v_role := public.assert_actor_outlet_access(
    p_actor_id,
    p_tenant_id,
    p_outlet_id,
    array['owner', 'manager']
  );

  if length(trim(coalesce(p_reason, ''))) = 0 then
    raise exception 'Void reason is required';
  end if;

  select *
  into v_order
  from public.orders
  where id = p_order_id
    and outlet_id = p_outlet_id
    and tenant_id = p_tenant_id
  for update;

  if not found then
    raise exception 'Order not found';
  end if;

  if v_order.status = 'voided' then
    raise exception 'Order is already voided';
  end if;

  v_prev_status := v_order.status;

  select *
  into v_bill
  from public.bills
  where order_id = p_order_id
    and status <> 'voided'
  for update;

  if found then
    if exists (select 1 from public.payments where bill_id = v_bill.id) then
      raise exception 'Cannot void a bill after payments have been recorded';
    end if;

    update public.bills set status = 'voided' where id = v_bill.id;

    insert into public.audit_logs (
      tenant_id, outlet_id, actor_id, actor_role, action, entity_type, entity_id, reason
    )
    values (
      p_tenant_id, p_outlet_id, p_actor_id, v_role, 'void_bill', 'bill', v_bill.id, trim(p_reason)
    );
  end if;

  update public.kots
  set status = 'cancelled'
  where order_id = p_order_id
    and status <> 'cancelled';

  update public.kot_lines
  set status = 'cancelled',
      cancel_reason = coalesce(cancel_reason, trim(p_reason))
  where kot_id in (select id from public.kots where order_id = p_order_id)
    and status <> 'cancelled';

  update public.orders
  set status = 'voided'
  where id = p_order_id
  returning * into v_order;

  if v_order.table_id is not null and v_prev_status in ('open', 'billed') then
    update public.floor_tables set status = 'available' where id = v_order.table_id;
  end if;

  insert into public.audit_logs (
    tenant_id, outlet_id, actor_id, actor_role, action, entity_type, entity_id, reason
  )
  values (
    p_tenant_id, p_outlet_id, p_actor_id, v_role, 'void_order', 'order', p_order_id, trim(p_reason)
  );

  return v_order;
end;
$$;

-- --- 0017_restrict_kitchen_billing_select.sql ---
-- 0017: Remove kitchen role from SELECT on bills and payments

drop policy if exists "members can select allowed bills" on public.bills;
create policy "members can select allowed bills"
  on public.bills
  for select
  to authenticated
  using (
    tenant_id = (select public.current_user_tenant_id())
    and (select public.current_user_role()) <> 'kitchen'
    and (
      (select public.current_user_role()) = 'owner'
      or outlet_id = (select public.current_user_outlet_id())
    )
  );

drop policy if exists "members can select allowed payments" on public.payments;
create policy "members can select allowed payments"
  on public.payments
  for select
  to authenticated
  using (
    tenant_id = (select public.current_user_tenant_id())
    and (select public.current_user_role()) <> 'kitchen'
    and (
      (select public.current_user_role()) = 'owner'
      or outlet_id = (select public.current_user_outlet_id())
    )
  );

-- --- 0018_empty_order_auto_void.sql ---
-- Auto-void open order and free table when the last unsent line is removed
-- (only when no KOTs and no non-voided bills exist for the order).

create or replace function public.remove_order_line(
  p_actor_id uuid,
  p_tenant_id uuid,
  p_outlet_id uuid,
  p_order_id uuid,
  p_line_id uuid
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_role text;
  v_status text;
  v_table_id uuid;
  v_row public.order_lines;
  v_remaining_lines integer;
begin
  v_role := public.assert_actor_outlet_access(
    p_actor_id,
    p_tenant_id,
    p_outlet_id,
    array['owner', 'manager', 'cashier', 'waiter']
  );

  select status, table_id
  into v_status, v_table_id
  from public.orders
  where id = p_order_id
    and outlet_id = p_outlet_id
    and tenant_id = p_tenant_id
  for update;

  if not found then
    raise exception 'Order not found';
  end if;

  if v_status <> 'open' then
    raise exception 'Only open orders can be modified';
  end if;

  select *
  into v_row
  from public.order_lines
  where id = p_line_id
    and order_id = p_order_id
    and outlet_id = p_outlet_id
    and tenant_id = p_tenant_id
  for update;

  if not found then
    raise exception 'Order line not found';
  end if;

  if v_row.status = 'cancelled' then
    raise exception 'Cancelled order lines cannot be removed';
  end if;

  if v_row.kot_sent_at is not null then
    raise exception 'Sent order lines cannot be removed; manager/owner must cancel with reason';
  end if;

  delete from public.order_lines where id = p_line_id;

  select count(*)
  into v_remaining_lines
  from public.order_lines
  where order_id = p_order_id;

  if v_remaining_lines = 0
    and not exists (select 1 from public.kots where order_id = p_order_id)
    and not exists (select 1 from public.bills where order_id = p_order_id and status <> 'voided')
  then
    update public.orders
    set status = 'voided'
    where id = p_order_id;

    if v_table_id is not null and not exists (
      select 1
      from public.orders o
      where o.table_id = v_table_id
        and o.id <> p_order_id
        and o.status in ('open', 'billed')
    ) then
      update public.floor_tables
      set status = 'available'
      where id = v_table_id
        and outlet_id = p_outlet_id
        and tenant_id = p_tenant_id;
    end if;

    insert into public.audit_logs (
      tenant_id, outlet_id, actor_id, actor_role, action, entity_type, entity_id, reason
    )
    values (
      p_tenant_id,
      p_outlet_id,
      p_actor_id,
      v_role,
      'void_order',
      'order',
      p_order_id,
      'Auto-voided after removing last unsent line'
    );
  end if;

  return p_line_id;
end;
$$;

-- --- 0019_kot_ready_at.sql ---
-- Track ready_at timestamp on KOTs so timers stop when a ticket is marked Ready.

alter table public.kots
  add column if not exists ready_at timestamptz null;

create or replace function public.advance_kot_status(
  p_actor_id uuid,
  p_tenant_id uuid,
  p_outlet_id uuid,
  p_kot_id uuid,
  p_next_status text
)
returns public.kots
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_allowed_roles text[];
  v_order_id uuid;
  v_kot public.kots;
begin
  if p_next_status in ('preparing', 'ready') then
    v_allowed_roles := array['owner', 'manager', 'kitchen'];
  elsif p_next_status = 'served' then
    v_allowed_roles := array['owner', 'manager', 'cashier', 'waiter'];
  else
    raise exception 'Invalid target KOT status: %', p_next_status;
  end if;

  perform public.assert_actor_outlet_access(
    p_actor_id,
    p_tenant_id,
    p_outlet_id,
    v_allowed_roles
  );

  select order_id
  into v_order_id
  from public.kots
  where id = p_kot_id
    and outlet_id = p_outlet_id
    and tenant_id = p_tenant_id;

  if not found then
    raise exception 'KOT not found';
  end if;

  -- Consistent lock order: orders first
  perform 1 from public.orders where id = v_order_id for update;

  select *
  into v_kot
  from public.kots
  where id = p_kot_id
    and outlet_id = p_outlet_id
    and tenant_id = p_tenant_id
  for update;

  if v_kot.status = 'cancelled' then
    raise exception 'Cannot change status of a cancelled KOT';
  end if;

  if not (
    (v_kot.status = 'new' and p_next_status = 'preparing')
    or (v_kot.status = 'preparing' and p_next_status = 'ready')
    or (v_kot.status = 'ready' and p_next_status = 'served')
  ) then
    raise exception 'Invalid KOT transition from % to %', v_kot.status, p_next_status;
  end if;

  update public.kots
  set
    status = p_next_status,
    ready_at = case
      when p_next_status = 'ready' then coalesce(ready_at, now())
      else ready_at
    end
  where id = p_kot_id
  returning * into v_kot;

  return v_kot;
end;
$$;

revoke all on function public.advance_kot_status(uuid, uuid, uuid, uuid, text) from public, anon, authenticated;
grant execute on function public.advance_kot_status(uuid, uuid, uuid, uuid, text) to service_role;
