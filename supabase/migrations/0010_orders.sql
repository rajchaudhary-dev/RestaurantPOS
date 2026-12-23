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
