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
