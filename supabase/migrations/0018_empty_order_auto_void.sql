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
