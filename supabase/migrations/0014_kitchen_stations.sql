-- Phase 4 Slice 1: kitchen_stations, item_station_assignments, default station backfill & trigger

create table if not exists public.kitchen_stations (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  outlet_id uuid not null,
  name text not null,
  is_default boolean not null default false,
  created_at timestamptz not null default now(),
  unique (id, outlet_id, tenant_id),
  unique (outlet_id, name),
  foreign key (outlet_id, tenant_id)
    references public.outlets(id, tenant_id)
    on delete cascade
);

create unique index if not exists kitchen_stations_one_default_per_outlet
  on public.kitchen_stations (outlet_id)
  where (is_default = true);

alter table public.kitchen_stations enable row level security;
revoke all on public.kitchen_stations from anon;

drop policy if exists "members can select allowed kitchen stations" on public.kitchen_stations;
create policy "members can select allowed kitchen stations"
  on public.kitchen_stations
  for select
  to authenticated
  using (
    tenant_id = (select public.current_user_tenant_id())
    and (
      (select public.current_user_role()) = 'owner'
      or outlet_id = (select public.current_user_outlet_id())
    )
  );

create table if not exists public.item_station_assignments (
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  outlet_id uuid not null,
  item_id uuid not null,
  station_id uuid not null,
  created_at timestamptz not null default now(),
  primary key (outlet_id, item_id),
  foreign key (outlet_id, tenant_id)
    references public.outlets(id, tenant_id)
    on delete cascade,
  foreign key (item_id, tenant_id)
    references public.menu_items(id, tenant_id)
    on delete cascade,
  foreign key (station_id, outlet_id, tenant_id)
    references public.kitchen_stations(id, outlet_id, tenant_id)
    on delete cascade
);

alter table public.item_station_assignments enable row level security;
revoke all on public.item_station_assignments from anon;

drop policy if exists "members can select allowed item station assignments" on public.item_station_assignments;
create policy "members can select allowed item station assignments"
  on public.item_station_assignments
  for select
  to authenticated
  using (
    tenant_id = (select public.current_user_tenant_id())
    and (
      (select public.current_user_role()) = 'owner'
      or outlet_id = (select public.current_user_outlet_id())
    )
  );

-- Backfill default station for all existing outlets
insert into public.kitchen_stations (tenant_id, outlet_id, name, is_default)
select o.tenant_id, o.id, 'Main Kitchen', true
from public.outlets o
where not exists (
  select 1
  from public.kitchen_stations ks
  where ks.outlet_id = o.id
    and ks.is_default = true
)
on conflict (outlet_id, name) do update set is_default = true;

-- Auto-create default station for new outlets
create or replace function public.create_default_kitchen_station_for_outlet()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.kitchen_stations (tenant_id, outlet_id, name, is_default)
  values (new.tenant_id, new.id, 'Main Kitchen', true)
  on conflict (outlet_id, name) do nothing;
  return new;
end;
$$;

drop trigger if exists outlets_create_default_kitchen_station on public.outlets;
create trigger outlets_create_default_kitchen_station
  after insert on public.outlets
  for each row
  execute function public.create_default_kitchen_station_for_outlet();

-- Service-role RPCs
create or replace function public.create_kitchen_station(
  p_actor_id uuid,
  p_tenant_id uuid,
  p_outlet_id uuid,
  p_name text
)
returns public.kitchen_stations
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_row public.kitchen_stations;
begin
  perform public.assert_actor_outlet_access(
    p_actor_id,
    p_tenant_id,
    p_outlet_id,
    array['owner', 'manager']
  );

  if length(trim(coalesce(p_name, ''))) = 0 then
    raise exception 'Station name is required';
  end if;

  insert into public.kitchen_stations (tenant_id, outlet_id, name, is_default)
  values (p_tenant_id, p_outlet_id, trim(p_name), false)
  returning * into v_row;

  return v_row;
end;
$$;

revoke all on function public.create_kitchen_station(uuid, uuid, uuid, text) from public, anon, authenticated;
grant execute on function public.create_kitchen_station(uuid, uuid, uuid, text) to service_role;

create or replace function public.rename_kitchen_station(
  p_actor_id uuid,
  p_tenant_id uuid,
  p_outlet_id uuid,
  p_station_id uuid,
  p_name text
)
returns public.kitchen_stations
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_row public.kitchen_stations;
begin
  perform public.assert_actor_outlet_access(
    p_actor_id,
    p_tenant_id,
    p_outlet_id,
    array['owner', 'manager']
  );

  if length(trim(coalesce(p_name, ''))) = 0 then
    raise exception 'Station name is required';
  end if;

  update public.kitchen_stations
  set name = trim(p_name)
  where id = p_station_id
    and outlet_id = p_outlet_id
    and tenant_id = p_tenant_id
  returning * into v_row;

  if not found then
    raise exception 'Kitchen station not found';
  end if;

  return v_row;
end;
$$;

revoke all on function public.rename_kitchen_station(uuid, uuid, uuid, uuid, text) from public, anon, authenticated;
grant execute on function public.rename_kitchen_station(uuid, uuid, uuid, uuid, text) to service_role;

create or replace function public.assign_item_station(
  p_actor_id uuid,
  p_tenant_id uuid,
  p_outlet_id uuid,
  p_item_id uuid,
  p_station_id uuid
)
returns public.item_station_assignments
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_row public.item_station_assignments;
begin
  perform public.assert_actor_outlet_access(
    p_actor_id,
    p_tenant_id,
    p_outlet_id,
    array['owner', 'manager']
  );

  insert into public.item_station_assignments (tenant_id, outlet_id, item_id, station_id)
  values (p_tenant_id, p_outlet_id, p_item_id, p_station_id)
  on conflict (outlet_id, item_id)
  do update set station_id = excluded.station_id
  returning * into v_row;

  return v_row;
end;
$$;

revoke all on function public.assign_item_station(uuid, uuid, uuid, uuid, uuid) from public, anon, authenticated;
grant execute on function public.assign_item_station(uuid, uuid, uuid, uuid, uuid) to service_role;
