-- 0017: Remove kitchen role from SELECT on bills and payments

drop policy if exists "members can select allowed bills" on public.bills;
create policy "members can select allowed bills"
  on public.bills
  for select
  to authenticated
  using (
    tenant_id = (select public.current_user_tenant_id())
    and (select public.current_user_role()) <> 'kitchen'
    and (
      (select public.current_user_role()) = 'owner'
      or outlet_id = (select public.current_user_outlet_id())
    )
  );

drop policy if exists "members can select allowed payments" on public.payments;
create policy "members can select allowed payments"
  on public.payments
  for select
  to authenticated
  using (
    tenant_id = (select public.current_user_tenant_id())
    and (select public.current_user_role()) <> 'kitchen'
    and (
      (select public.current_user_role()) = 'owner'
      or outlet_id = (select public.current_user_outlet_id())
    )
  );
