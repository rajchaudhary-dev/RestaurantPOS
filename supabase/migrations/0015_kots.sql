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
