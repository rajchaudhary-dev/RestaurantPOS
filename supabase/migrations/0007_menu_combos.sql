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
