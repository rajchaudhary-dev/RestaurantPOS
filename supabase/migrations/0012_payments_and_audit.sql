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
