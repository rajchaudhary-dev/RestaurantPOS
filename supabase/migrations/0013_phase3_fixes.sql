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
