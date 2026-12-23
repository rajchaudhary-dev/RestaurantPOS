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
