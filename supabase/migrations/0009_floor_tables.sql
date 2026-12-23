-- Phase 3 Slice 1: floor_tables (read-only under RLS, writes via service_role RPCs only)

create table if not exists public.floor_tables (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  outlet_id uuid not null,
  name text not null,
  capacity integer not null default 4 check (capacity > 0),
  status text not null default 'available' check (status in ('available', 'occupied')),
  created_at timestamptz not null default now(),
  unique (id, outlet_id, tenant_id),
  unique (outlet_id, name),
  foreign key (outlet_id, tenant_id)
    references public.outlets(id, tenant_id)
    on delete cascade
);

alter table public.floor_tables enable row level security;

revoke all on public.floor_tables from anon;

create policy "members can select allowed floor tables"
  on public.floor_tables
  for select
  to authenticated
  using (
    tenant_id = (select public.current_user_tenant_id())
    and (
      (select public.current_user_role()) = 'owner'
      or outlet_id = (select public.current_user_outlet_id())
    )
  );

-- Shared actor verification helper for all Phase 3 service_role RPCs
create or replace function public.assert_actor_outlet_access(
  p_actor_id uuid,
  p_tenant_id uuid,
  p_outlet_id uuid,
  p_allowed_roles text[]
)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_member record;
begin
  if p_actor_id is null or p_tenant_id is null or p_outlet_id is null then
    raise exception 'Actor, tenant, and outlet are required';
  end if;

  select tenant_id, outlet_id, role
  into v_member
  from public.tenant_members
  where user_id = p_actor_id;

  if not found then
    raise exception 'Actor is not a member of any tenant';
  end if;

  if v_member.tenant_id <> p_tenant_id then
    raise exception 'Cross-tenant access denied';
  end if;

  if not (v_member.role = any (p_allowed_roles)) then
    raise exception 'Role % is not permitted for this action', v_member.role;
  end if;

  if v_member.role <> 'owner' and v_member.outlet_id <> p_outlet_id then
    raise exception 'Cross-outlet access denied';
  end if;

  if not exists (
    select 1
    from public.outlets o
    where o.id = p_outlet_id
      and o.tenant_id = p_tenant_id
  ) then
    raise exception 'Outlet does not belong to tenant';
  end if;

  return v_member.role;
end;
$$;

revoke all on function public.assert_actor_outlet_access(uuid, uuid, uuid, text[]) from public, anon, authenticated;
grant execute on function public.assert_actor_outlet_access(uuid, uuid, uuid, text[]) to service_role;

create or replace function public.create_floor_table(
  p_actor_id uuid,
  p_tenant_id uuid,
  p_outlet_id uuid,
  p_name text,
  p_capacity integer default 4
)
returns public.floor_tables
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_row public.floor_tables;
begin
  perform public.assert_actor_outlet_access(
    p_actor_id,
    p_tenant_id,
    p_outlet_id,
    array['owner', 'manager']
  );

  if length(trim(coalesce(p_name, ''))) = 0 then
    raise exception 'Table name is required';
  end if;

  insert into public.floor_tables (tenant_id, outlet_id, name, capacity)
  values (p_tenant_id, p_outlet_id, trim(p_name), p_capacity)
  returning * into v_row;

  return v_row;
end;
$$;

revoke all on function public.create_floor_table(uuid, uuid, uuid, text, integer) from public, anon, authenticated;
grant execute on function public.create_floor_table(uuid, uuid, uuid, text, integer) to service_role;

create or replace function public.rename_floor_table(
  p_actor_id uuid,
  p_tenant_id uuid,
  p_outlet_id uuid,
  p_table_id uuid,
  p_name text,
  p_capacity integer
)
returns public.floor_tables
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_row public.floor_tables;
begin
  perform public.assert_actor_outlet_access(
    p_actor_id,
    p_tenant_id,
    p_outlet_id,
    array['owner', 'manager']
  );

  if length(trim(coalesce(p_name, ''))) = 0 then
    raise exception 'Table name is required';
  end if;

  update public.floor_tables
  set name = trim(p_name),
      capacity = p_capacity
  where id = p_table_id
    and outlet_id = p_outlet_id
    and tenant_id = p_tenant_id
  returning * into v_row;

  if not found then
    raise exception 'Floor table not found';
  end if;

  return v_row;
end;
$$;

revoke all on function public.rename_floor_table(uuid, uuid, uuid, uuid, text, integer) from public, anon, authenticated;
grant execute on function public.rename_floor_table(uuid, uuid, uuid, uuid, text, integer) to service_role;
