-- Customer-owned delivery addresses and support requests.
-- Apply with: supabase db push (or run this migration in Supabase SQL Editor).

create table if not exists public.customer_addresses (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  label text not null default 'Home',
  full_name text not null,
  phone text not null,
  alternative_phone text,
  country text not null default 'Tanzania',
  region text not null,
  district text not null,
  ward text not null,
  street text not null,
  house_number text,
  delivery_instructions text,
  is_default boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists customer_addresses_user_id_idx on public.customer_addresses(user_id);
create unique index if not exists customer_addresses_one_default_idx on public.customer_addresses(user_id) where is_default = true;
alter table public.customer_addresses enable row level security;
drop policy if exists "Customers read own addresses" on public.customer_addresses;
create policy "Customers read own addresses" on public.customer_addresses for select to authenticated using (auth.uid() = user_id);
drop policy if exists "Customers insert own addresses" on public.customer_addresses;
create policy "Customers insert own addresses" on public.customer_addresses for insert to authenticated with check (auth.uid() = user_id);
drop policy if exists "Customers update own addresses" on public.customer_addresses;
create policy "Customers update own addresses" on public.customer_addresses for update to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id);
drop policy if exists "Customers delete own addresses" on public.customer_addresses;
create policy "Customers delete own addresses" on public.customer_addresses for delete to authenticated using (auth.uid() = user_id);

create table if not exists public.customer_support_requests (
  id uuid primary key default gen_random_uuid(),
  reference_number text not null unique,
  user_id uuid not null references auth.users(id) on delete cascade,
  full_name text not null,
  email text not null,
  phone text not null,
  category text not null check (category in ('Order Issues','Payment Problems','Delivery Problems','Refund Requests','Product Complaints','Account Problems','Technical Issues','Other Inquiries')),
  order_number text,
  subject text not null,
  description text not null,
  status text not null default 'Open' check (status in ('Open','In Progress','Awaiting Customer Response','Resolved','Closed')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists customer_support_requests_user_created_idx on public.customer_support_requests(user_id, created_at desc);
alter table public.customer_support_requests enable row level security;
drop policy if exists "Customers read own support requests" on public.customer_support_requests;
create policy "Customers read own support requests" on public.customer_support_requests for select to authenticated using (auth.uid() = user_id);
drop policy if exists "Customers submit own support requests" on public.customer_support_requests;
create policy "Customers submit own support requests" on public.customer_support_requests for insert to authenticated with check (auth.uid() = user_id);
