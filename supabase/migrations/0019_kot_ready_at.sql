-- Track ready_at timestamp on KOTs so timers stop when a ticket is marked Ready.

alter table public.kots
  add column if not exists ready_at timestamptz null;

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
  set
    status = p_next_status,
    ready_at = case
      when p_next_status = 'ready' then coalesce(ready_at, now())
      else ready_at
    end
  where id = p_kot_id
  returning * into v_kot;

  return v_kot;
end;
$$;

revoke all on function public.advance_kot_status(uuid, uuid, uuid, uuid, text) from public, anon, authenticated;
grant execute on function public.advance_kot_status(uuid, uuid, uuid, uuid, text) to service_role;
