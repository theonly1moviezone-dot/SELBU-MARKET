-- Atomic default-address selection and updated_at maintenance.
create or replace function public.set_customer_default_address(p_address_id uuid)
returns void
language plpgsql
security invoker
set search_path = public
as $$
begin
  if auth.uid() is null then
    raise exception 'Authentication required';
  end if;

  if not exists (
    select 1 from public.customer_addresses
    where id = p_address_id and user_id = auth.uid()
  ) then
    raise exception 'Address not found';
  end if;

  update public.customer_addresses
  set is_default = false
  where user_id = auth.uid() and is_default = true;

  update public.customer_addresses
  set is_default = true, updated_at = now()
  where id = p_address_id and user_id = auth.uid();
end;
$$;

grant execute on function public.set_customer_default_address(uuid) to authenticated;

create or replace function public.set_customer_account_updated_at()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists customer_addresses_updated_at on public.customer_addresses;
create trigger customer_addresses_updated_at
before update on public.customer_addresses
for each row execute function public.set_customer_account_updated_at();

drop trigger if exists customer_support_requests_updated_at on public.customer_support_requests;
create trigger customer_support_requests_updated_at
before update on public.customer_support_requests
for each row execute function public.set_customer_account_updated_at();
