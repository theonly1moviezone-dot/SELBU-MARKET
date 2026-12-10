-- SELBU MARKET: independent buyer feedback channel.
-- Safe additive migration: does not alter Customer Care or payment/order data.

create table if not exists public.customer_feedback (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  message text not null,
  status text not null default 'new'
    check (status in ('new', 'reviewed', 'resolved')),
  created_at timestamptz not null default now(),
  constraint customer_feedback_message_length
    check (char_length(btrim(message)) between 10 and 3000)
);

create index if not exists customer_feedback_user_created_idx
  on public.customer_feedback (user_id, created_at desc);

alter table public.customer_feedback enable row level security;

drop policy if exists "Users can read their own feedback" on public.customer_feedback;
create policy "Users can read their own feedback"
  on public.customer_feedback
  for select
  to authenticated
  using (user_id = (select auth.uid()));

-- All writes go through the rate-limited RPC. No direct client INSERT/UPDATE/DELETE.
revoke all on table public.customer_feedback from anon, authenticated;
grant select on table public.customer_feedback to authenticated;

create or replace function public.customer_feedback_submit_v1(p_message text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
  v_message text := pg_catalog.btrim(coalesce(p_message, ''));
  v_feedback_id uuid;
  v_recent_count integer;
begin
  if v_user_id is null then
    raise exception 'Sign in is required to submit feedback'
      using errcode = '42501';
  end if;

  if pg_catalog.char_length(v_message) < 10
     or pg_catalog.char_length(v_message) > 3000 then
    raise exception 'Feedback must contain between 10 and 3000 characters'
      using errcode = '22023';
  end if;

  -- Serialize submissions per user to prevent concurrent rate-limit bypass.
  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(v_user_id::text, 0)
  );

  select pg_catalog.count(*)::integer
    into v_recent_count
  from public.customer_feedback f
  where f.user_id = v_user_id
    and f.created_at > pg_catalog.now() - interval '10 minutes';

  if v_recent_count >= 5 then
    raise exception 'Feedback limit reached. Try again in a few minutes.'
      using errcode = 'P0001';
  end if;

  insert into public.customer_feedback (user_id, message)
  values (v_user_id, v_message)
  returning id into v_feedback_id;

  return v_feedback_id;
end;
$$;

revoke all on function public.customer_feedback_submit_v1(text) from public, anon;
grant execute on function public.customer_feedback_submit_v1(text) to authenticated;
