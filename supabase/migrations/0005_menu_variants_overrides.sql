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
