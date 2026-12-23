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
