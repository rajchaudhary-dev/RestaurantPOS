-- Phase 1: outlets, roles, composite FKs, non-recursive RLS helpers, and owner onboarding RPC

-- 1. Outlets table
create table if not exists public.outlets (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  name text not null,
  created_at timestamptz not null default now(),
  unique (id, tenant_id)
);

alter table public.outlets enable row level security;

-- 2. Extend tenant_members with outlet_id, unique(user_id), composite FK, and backfill
alter table public.tenant_members
  add column if not exists outlet_id uuid;

do $$
declare
  rec record;
  v_outlet_id uuid;
begin
  -- Backfill any existing non-owner tenant_members rows that lack an outlet_id
  for rec in
    select distinct tenant_id
    from public.tenant_members
    where role <> 'owner' and outlet_id is null
  loop
    select id into v_outlet_id
    from public.outlets
    where tenant_id = rec.tenant_id
    order by created_at asc
    limit 1;

    if v_outlet_id is null then
      insert into public.outlets (tenant_id, name)
      values (rec.tenant_id, 'Main Outlet')
      returning id into v_outlet_id;
    end if;

    update public.tenant_members
    set outlet_id = v_outlet_id
    where tenant_id = rec.tenant_id
      and role <> 'owner'
      and outlet_id is null;
  end loop;
end $$;

alter table public.tenant_members
  add constraint tenant_members_user_id_unique unique (user_id);

alter table public.tenant_members
  add constraint tenant_members_outlet_tenant_fk
  foreign key (outlet_id, tenant_id)
  references public.outlets(id, tenant_id)
  on delete restrict;

alter table public.tenant_members
  add constraint tenant_members_role_outlet_check
  check (role = 'owner' or outlet_id is not null);

-- 3. Extend tenant_items with outlet_id, backfill existing rows, and add composite FK
alter table public.tenant_items
  add column if not exists outlet_id uuid;

do $$
declare
  rec record;
  v_outlet_id uuid;
begin
  for rec in
    select distinct tenant_id
    from public.tenant_items
    where outlet_id is null
  loop
    select id into v_outlet_id
    from public.outlets
    where tenant_id = rec.tenant_id
    order by created_at asc
    limit 1;

    if v_outlet_id is null then
      insert into public.outlets (tenant_id, name)
      values (rec.tenant_id, 'Main Outlet')
      returning id into v_outlet_id;
    end if;

    update public.tenant_items
    set outlet_id = v_outlet_id
    where tenant_id = rec.tenant_id
      and outlet_id is null;
  end loop;
end $$;

alter table public.tenant_items
  alter column outlet_id set not null;

alter table public.tenant_items
  add constraint tenant_items_outlet_tenant_fk
  foreign key (outlet_id, tenant_id)
  references public.outlets(id, tenant_id)
  on delete restrict;

-- 4. Security definer helper functions (avoid recursion on tenant_members)
create or replace function public.current_user_tenant_id()
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select tenant_id
  from public.tenant_members
  where user_id = auth.uid()
  limit 1;
$$;

create or replace function public.current_user_role()
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select role
  from public.tenant_members
  where user_id = auth.uid()
  limit 1;
$$;

create or replace function public.current_user_outlet_id()
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select outlet_id
  from public.tenant_members
  where user_id = auth.uid()
  limit 1;
$$;

revoke all on function public.current_user_tenant_id() from public, anon;
revoke all on function public.current_user_role() from public, anon;
revoke all on function public.current_user_outlet_id() from public, anon;
grant execute on function public.current_user_tenant_id() to authenticated;
grant execute on function public.current_user_role() to authenticated;
grant execute on function public.current_user_outlet_id() to authenticated;

-- 5. RLS policies
drop policy if exists "users can view own memberships" on public.tenant_members;
drop policy if exists "members can view own tenants" on public.tenants;
drop policy if exists "tenant members can select own items" on public.tenant_items;
drop policy if exists "tenant members can insert own items" on public.tenant_items;
drop policy if exists "tenant members can update own items" on public.tenant_items;
drop policy if exists "tenant members can delete own items" on public.tenant_items;

-- tenants
create policy "members can view own tenant"
  on public.tenants
  for select
  to authenticated
  using (id = public.current_user_tenant_id());

-- outlets
create policy "members can view allowed outlets"
  on public.outlets
  for select
  to authenticated
  using (
    tenant_id = public.current_user_tenant_id()
    and (
      public.current_user_role() = 'owner'
      or id = public.current_user_outlet_id()
    )
  );

create policy "owners can insert outlets"
  on public.outlets
  for insert
  to authenticated
  with check (
    tenant_id = public.current_user_tenant_id()
    and public.current_user_role() = 'owner'
  );

create policy "owners can update outlets"
  on public.outlets
  for update
  to authenticated
  using (
    tenant_id = public.current_user_tenant_id()
    and public.current_user_role() = 'owner'
  )
  with check (
    tenant_id = public.current_user_tenant_id()
    and public.current_user_role() = 'owner'
  );

-- tenant_members
create policy "users or owners can view memberships"
  on public.tenant_members
  for select
  to authenticated
  using (
    user_id = auth.uid()
    or (
      tenant_id = public.current_user_tenant_id()
      and public.current_user_role() = 'owner'
    )
  );

create policy "owners can insert non-owner staff"
  on public.tenant_members
  for insert
  to authenticated
  with check (
    tenant_id = public.current_user_tenant_id()
    and public.current_user_role() = 'owner'
    and user_id <> auth.uid()
    and role <> 'owner'
  );

create policy "owners can update non-owner staff"
  on public.tenant_members
  for update
  to authenticated
  using (
    tenant_id = public.current_user_tenant_id()
    and public.current_user_role() = 'owner'
    and user_id <> auth.uid()
    and role <> 'owner'
  )
  with check (
    tenant_id = public.current_user_tenant_id()
    and public.current_user_role() = 'owner'
    and user_id <> auth.uid()
    and role <> 'owner'
  );

create policy "owners can delete non-owner staff"
  on public.tenant_members
  for delete
  to authenticated
  using (
    tenant_id = public.current_user_tenant_id()
    and public.current_user_role() = 'owner'
    and user_id <> auth.uid()
    and role <> 'owner'
  );

-- tenant_items (outlet-scoped for staff, tenant-wide for owners)
create policy "members can select allowed items"
  on public.tenant_items
  for select
  to authenticated
  using (
    tenant_id = public.current_user_tenant_id()
    and (
      public.current_user_role() = 'owner'
      or outlet_id = public.current_user_outlet_id()
    )
  );

create policy "members can insert allowed items"
  on public.tenant_items
  for insert
  to authenticated
  with check (
    tenant_id = public.current_user_tenant_id()
    and (
      public.current_user_role() = 'owner'
      or outlet_id = public.current_user_outlet_id()
    )
  );

create policy "members can update allowed items"
  on public.tenant_items
  for update
  to authenticated
  using (
    tenant_id = public.current_user_tenant_id()
    and (
      public.current_user_role() = 'owner'
      or outlet_id = public.current_user_outlet_id()
    )
  )
  with check (
    tenant_id = public.current_user_tenant_id()
    and (
      public.current_user_role() = 'owner'
      or outlet_id = public.current_user_outlet_id()
    )
  );

create policy "members can delete allowed items"
  on public.tenant_items
  for delete
  to authenticated
  using (
    tenant_id = public.current_user_tenant_id()
    and (
      public.current_user_role() = 'owner'
      or outlet_id = public.current_user_outlet_id()
    )
  );

-- 6. Atomic owner onboarding RPC
create or replace function public.create_restaurant_and_outlet(
  restaurant_name text,
  outlet_name text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
  v_tenant_id uuid;
  v_outlet_id uuid;
begin
  if v_user_id is null then
    raise exception 'Authentication required';
  end if;

  if exists (
    select 1
    from public.tenant_members
    where user_id = v_user_id
  ) then
    raise exception 'User already belongs to a tenant';
  end if;

  if length(trim(coalesce(restaurant_name, ''))) = 0 then
    raise exception 'Restaurant name is required';
  end if;

  if length(trim(coalesce(outlet_name, ''))) = 0 then
    raise exception 'Outlet name is required';
  end if;

  insert into public.tenants (name)
  values (trim(restaurant_name))
  returning id into v_tenant_id;

  insert into public.outlets (tenant_id, name)
  values (v_tenant_id, trim(outlet_name))
  returning id into v_outlet_id;

  insert into public.tenant_members (tenant_id, user_id, role, outlet_id)
  values (v_tenant_id, v_user_id, 'owner', null);

  return jsonb_build_object(
    'tenant_id', v_tenant_id,
    'outlet_id', v_outlet_id
  );
end;
$$;

revoke all on function public.create_restaurant_and_outlet(text, text) from public, anon;
grant execute on function public.create_restaurant_and_outlet(text, text) to authenticated;
