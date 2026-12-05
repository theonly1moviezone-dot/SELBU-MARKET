-- SELBU MARKET — Order-centric Customer Care upgrade
-- Apply once in Supabase SQL Editor after the existing Customer Care Command Center setup.
-- Additive only: does not delete or rewrite existing orders, payments, refunds, users, or tickets.

begin;

-- 1) Extend tickets with order/item linkage and the channel through which the customer initiated contact.
alter table public.customer_support_requests
  add column if not exists order_item_id uuid references public.order_items(id) on delete set null,
  add column if not exists channel text not null default 'website',
  add column if not exists customer_initiated boolean not null default true,
  add column if not exists intake_recorded_by uuid references auth.users(id) on delete set null,
  add column if not exists customer_verified_at timestamptz,
  add column if not exists customer_verification_method text,
  add column if not exists intake_note text;

alter table public.customer_support_requests
  drop constraint if exists customer_support_requests_channel_check;
alter table public.customer_support_requests
  add constraint customer_support_requests_channel_check
  check (channel in ('website','whatsapp','phone','email'));

create index if not exists customer_support_requests_order_number_idx
  on public.customer_support_requests(order_number, created_at desc);
create index if not exists customer_support_requests_channel_created_idx
  on public.customer_support_requests(channel, created_at desc);
create index if not exists customer_support_requests_order_item_idx
  on public.customer_support_requests(order_item_id)
  where order_item_id is not null;

-- 2) One SELBU-generated seller sub-order reference for each seller in a parent order.
--    A parent order remains orders.order_number. The seller sub-order is a child reference.
create table if not exists public.marketplace_seller_sub_orders (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders(id) on delete restrict,
  seller_id uuid not null references auth.users(id) on delete restrict,
  sub_order_number text not null unique,
  created_at timestamptz not null default now(),
  unique(order_id, seller_id)
);

create index if not exists marketplace_seller_sub_orders_order_idx
  on public.marketplace_seller_sub_orders(order_id);
create index if not exists marketplace_seller_sub_orders_seller_created_idx
  on public.marketplace_seller_sub_orders(seller_id, created_at desc);

alter table public.marketplace_seller_sub_orders enable row level security;
revoke all on public.marketplace_seller_sub_orders from public, anon, authenticated;

create or replace function public.marketplace_ensure_seller_sub_order_v1()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.marketplace_seller_sub_orders(order_id, seller_id, sub_order_number)
  values (
    new.order_id,
    new.seller_id,
    'SEL-SUB-' || pg_catalog.to_char(pg_catalog.now(), 'YYYYMMDD') || '-' ||
      pg_catalog.upper(pg_catalog.substr(pg_catalog.replace(gen_random_uuid()::text, '-', ''), 1, 8))
  )
  on conflict (order_id, seller_id) do nothing;
  return new;
end;
$$;

drop trigger if exists marketplace_ensure_seller_sub_order_trigger on public.order_items;
create trigger marketplace_ensure_seller_sub_order_trigger
after insert on public.order_items
for each row execute function public.marketplace_ensure_seller_sub_order_v1();

-- Backfill seller sub-order references for every existing order/seller pair.
insert into public.marketplace_seller_sub_orders(order_id, seller_id, sub_order_number)
select distinct
  oi.order_id,
  oi.seller_id,
  'SEL-SUB-' || pg_catalog.to_char(pg_catalog.now(), 'YYYYMMDD') || '-' ||
    pg_catalog.upper(pg_catalog.substr(pg_catalog.replace(gen_random_uuid()::text, '-', ''), 1, 8))
from public.order_items oi
on conflict (order_id, seller_id) do nothing;

-- 3) Validate buyer ownership of an order number before a ticket can reference it.
--    Order-related categories must carry a real Parent Order ID.
create or replace function public.customer_care_validate_ticket_order_link_v1()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_order_id uuid;
  v_order_number text;
  v_staff boolean := false;
begin
  select exists (
    select 1 from public.support_staff_memberships m
    where m.user_id = auth.uid() and m.is_active = true
  ) into v_staff;

  if not v_staff then
    new.channel := 'website';
    new.intake_recorded_by := null;
    new.intake_note := null;
    new.customer_verified_at := null;
    new.customer_verification_method := null;
  end if;

  if new.category in ('Order Issues','Payment Problems','Delivery Problems','Refund Requests','Product Complaints')
     and nullif(pg_catalog.btrim(coalesce(new.order_number,'')), '') is null then
    raise exception 'ORDER_NUMBER_REQUIRED: Please enter the Parent Order ID for this request.'
      using errcode = '22023';
  end if;

  if nullif(pg_catalog.btrim(coalesce(new.order_number,'')), '') is not null then
    select o.id, o.order_number
      into v_order_id, v_order_number
    from public.orders o
    where pg_catalog.upper(o.order_number) = pg_catalog.upper(pg_catalog.btrim(new.order_number))
      and o.buyer_id = new.user_id;

    if not found then
      raise exception 'ORDER_NOT_FOUND_OR_NOT_OWNED: This order number does not belong to this customer account.'
        using errcode = '42501';
    end if;

    new.order_number := v_order_number;

    if new.order_item_id is not null and not exists (
      select 1 from public.order_items oi
      where oi.id = new.order_item_id
        and oi.order_id = v_order_id
    ) then
      raise exception 'ORDER_ITEM_MISMATCH: The selected item does not belong to this order.'
        using errcode = '22023';
    end if;
  elsif new.order_item_id is not null then
    raise exception 'ORDER_NUMBER_REQUIRED: An item cannot be linked without its parent order.'
      using errcode = '22023';
  end if;

  return new;
end;
$$;

drop trigger if exists customer_care_validate_ticket_order_link_trigger on public.customer_support_requests;
create trigger customer_care_validate_ticket_order_link_trigger
before insert or update of user_id, category, order_number, order_item_id, channel
on public.customer_support_requests
for each row execute function public.customer_care_validate_ticket_order_link_v1();

-- 4) Extend the internal staff guard with narrowly scoped order, contact, analytics and inbound-ticket actions.
create or replace function public.customer_care_assert_staff_access(
  p_action text,
  p_limit integer,
  p_window_seconds integer
)
returns text
language plpgsql
security definer
set search_path = ''
as $cc$
declare
  v_actor uuid := auth.uid();
  v_role text;
  v_recent_count bigint;
begin
  if v_actor is null then
    raise exception 'Customer Care staff access required' using errcode = '42501';
  end if;
  if coalesce(auth.jwt() ->> 'aal', 'aal1') <> 'aal2' then
    raise exception 'MFA_REQUIRED: staff must complete MFA before accessing Customer Care'
      using errcode = '42501';
  end if;

  select m.role into v_role
  from public.support_staff_memberships m
  where m.user_id = v_actor and m.is_active = true;

  if not found then
    raise exception 'Active Customer Care staff membership required' using errcode = '42501';
  end if;

  if p_action not in (
    'list_requests','view_request_detail','update_request_status','claim_request',
    'assign_ticket','add_internal_note','send_customer_reply','escalate_ticket',
    'list_team','update_ticket_fields','lookup_order','reveal_order_contacts',
    'view_analytics','record_inbound_request'
  ) or p_limit < 1 or p_window_seconds < 1 then
    raise exception 'Invalid Customer Care access policy' using errcode = '22023';
  end if;

  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtext(v_actor::text),
    pg_catalog.hashtext(p_action)
  );

  select count(*) into v_recent_count
  from public.support_access_audit_logs l
  where l.actor_user_id = v_actor
    and l.action = p_action
    and l.created_at >= pg_catalog.now() - pg_catalog.make_interval(secs => p_window_seconds);

  if v_recent_count >= p_limit then
    raise exception 'RATE_LIMITED: too many Customer Care actions; wait and retry'
      using errcode = 'P4290';
  end if;
  return v_role;
end;
$cc$;

alter table public.support_access_audit_logs
  drop constraint if exists support_access_audit_logs_action_check;
alter table public.support_access_audit_logs
  add constraint support_access_audit_logs_action_check
  check (action in (
    'list_requests','view_request_detail','update_request_status','claim_request',
    'assign_ticket','add_internal_note','send_customer_reply','customer_reply',
    'escalate_ticket','list_team','update_ticket_fields','lookup_order',
    'reveal_order_contacts','view_analytics','record_inbound_request'
  ));

-- 5) Staff order lookup. Returns operational context and masked contacts only.
create or replace function public.customer_care_staff_lookup_order_v1(p_order_number text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid := auth.uid();
  v_role text;
  v_order public.orders%rowtype;
  v_result jsonb;
begin
  v_role := public.customer_care_assert_staff_access('lookup_order', 30, 60);

  if nullif(pg_catalog.btrim(coalesce(p_order_number,'')), '') is null
     or pg_catalog.length(pg_catalog.btrim(p_order_number)) > 120 then
    raise exception 'A valid Parent Order ID is required.' using errcode = '22023';
  end if;

  select o.* into v_order
  from public.orders o
  where pg_catalog.upper(o.order_number) = pg_catalog.upper(pg_catalog.btrim(p_order_number));

  if not found then
    raise exception 'ORDER_NOT_FOUND: No order matches this Parent Order ID.' using errcode = 'P0002';
  end if;

  if v_role not in ('supervisor','support_admin') and not exists (
    select 1
    from public.customer_support_requests r
    join public.support_ticket_assignments a on a.request_id = r.id
    where pg_catalog.upper(r.order_number) = pg_catalog.upper(v_order.order_number)
      and a.assigned_to = v_actor
  ) then
    raise exception 'ORDER_SCOPE_REQUIRED: Claim a ticket linked to this order before investigating it.'
      using errcode = '42501';
  end if;

  select pg_catalog.jsonb_build_object(
    'order', pg_catalog.jsonb_build_object(
      'id', v_order.id,
      'order_number', v_order.order_number,
      'status', v_order.status,
      'total_amount', v_order.total_amount,
      'created_at', v_order.created_at,
      'delivery_address', case when v_role in ('senior_agent','supervisor','support_admin') then v_order.delivery_address else null end,
      'delivery_phone_masked',
        case when pg_catalog.length(pg_catalog.regexp_replace(coalesce(v_order.delivery_phone,''),'[^0-9]','','g')) < 4
          then 'Hidden'
          else '***' || pg_catalog.right(pg_catalog.regexp_replace(coalesce(v_order.delivery_phone,''),'[^0-9]','','g'),4) end
    ),
    'buyer', coalesce((
      select pg_catalog.jsonb_build_object(
        'user_id', u.id,
        'full_name', coalesce(nullif(u.raw_user_meta_data->>'full_name',''), nullif(u.raw_user_meta_data->>'name',''), 'Mteja'),
        'email_masked', case when u.email is null then 'Hidden' else pg_catalog.left(u.email,1) || '***@' || pg_catalog.split_part(u.email,'@',2) end,
        'phone_masked', case when pg_catalog.length(pg_catalog.regexp_replace(coalesce(u.phone,v_order.delivery_phone,''),'[^0-9]','','g')) < 4
          then 'Hidden'
          else '***' || pg_catalog.right(pg_catalog.regexp_replace(coalesce(u.phone,v_order.delivery_phone,''),'[^0-9]','','g'),4) end
      )
      from auth.users u where u.id = v_order.buyer_id
    ), pg_catalog.jsonb_build_object('user_id',null,'full_name','Mteja','email_masked','Hidden','phone_masked','Hidden')),
    'items', coalesce((
      select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
        'order_item_id', oi.id,
        'sub_order_number', so.sub_order_number,
        'seller_id', oi.seller_id,
        'seller_name', coalesce(sa.business_name, nullif(su.raw_user_meta_data->>'business_name',''), nullif(su.raw_user_meta_data->>'full_name',''), 'Seller'),
        'seller_phone_masked', case
          when pg_catalog.length(pg_catalog.regexp_replace(coalesce(sa.phone,su.phone,''),'[^0-9]','','g')) < 4 then 'Hidden'
          else '***' || pg_catalog.right(pg_catalog.regexp_replace(coalesce(sa.phone,su.phone,''),'[^0-9]','','g'),4) end,
        'product_id', oi.product_id,
        'product_name', oi.product_name,
        'quantity', oi.quantity,
        'unit_price', oi.unit_price,
        'gross_amount', oi.gross_amount,
        'seller_amount', oi.seller_amount,
        'commission_amount', oi.commission_amount,
        'status', oi.status,
        'tracking_number', oi.tracking_number,
        'delivery_provider', oi.delivery_provider,
        'shipped_at', oi.shipped_at,
        'delivered_at', oi.delivered_at
      ) order by oi.created_at)
      from public.order_items oi
      left join public.marketplace_seller_sub_orders so
        on so.order_id = oi.order_id and so.seller_id = oi.seller_id
      left join public.seller_applications sa on sa.user_id = oi.seller_id
      left join auth.users su on su.id = oi.seller_id
      where oi.order_id = v_order.id
    ), '[]'::jsonb),
    'payments', coalesce((
      select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
        'provider_name', pt.provider_name,
        'payment_method', pt.payment_method,
        'provider_transaction_reference', pt.provider_transaction_reference,
        'amount', pt.amount,
        'currency', pt.currency,
        'payment_status', pt.payment_status,
        'verified_at', pt.verified_at,
        'created_at', pt.created_at
      ) order by pt.created_at desc)
      from public.marketplace_payment_transactions pt where pt.order_id = v_order.id
    ), '[]'::jsonb),
    'refunds', coalesce((
      select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
        'order_item_id', rt.order_item_id,
        'provider_name', rt.provider_name,
        'provider_refund_reference', rt.provider_refund_reference,
        'amount', rt.amount,
        'currency', rt.currency,
        'refund_status', rt.refund_status,
        'verified_at', rt.verified_at
      ) order by rt.created_at desc)
      from public.marketplace_refund_transactions rt where rt.order_id = v_order.id
    ), '[]'::jsonb),
    'refund_requests', coalesce((
      select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
        'request_reference', rr.request_reference,
        'order_item_id', rr.order_item_id,
        'reason_code', rr.reason_code,
        'request_status', rr.request_status,
        'item_refund_amount', rr.item_refund_amount,
        'created_at', rr.created_at
      ) order by rr.created_at desc)
      from public.order_item_refund_requests rr where rr.order_id = v_order.id
    ), '[]'::jsonb),
    'cancellation_requests', coalesce((
      select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
        'request_reference', cr.request_reference,
        'order_item_id', cr.order_item_id,
        'reason_code', cr.reason_code,
        'request_status', cr.request_status,
        'created_at', cr.created_at
      ) order by cr.created_at desc)
      from public.order_cancellation_requests cr where cr.order_id = v_order.id
    ), '[]'::jsonb),
    'payouts', coalesce((
      select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
        'order_item_id', pe.order_item_id,
        'seller_id', pe.seller_id,
        'gross_amount', pe.gross_amount,
        'commission_amount', pe.commission_amount,
        'net_amount', pe.net_amount,
        'eligibility_status', pe.eligibility_status,
        'hold_reason', pe.hold_reason,
        'evaluated_at', pe.evaluated_at
      ) order by pe.created_at desc)
      from public.seller_payout_eligibility pe where pe.order_id = v_order.id
    ), '[]'::jsonb)
  ) into v_result;

  insert into public.support_access_audit_logs(actor_user_id, action, details)
  values(v_actor, 'lookup_order', pg_catalog.jsonb_build_object(
    'order_id', v_order.id, 'order_number', v_order.order_number, 'staff_role', v_role
  ));

  return v_result;
end;
$$;

-- 6) Reveal buyer/seller contacts only on an explicit staff action, with a separate audit record.
create or replace function public.customer_care_staff_reveal_order_contacts_v1(p_order_number text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid := auth.uid();
  v_role text;
  v_order public.orders%rowtype;
  v_result jsonb;
begin
  v_role := public.customer_care_assert_staff_access('reveal_order_contacts', 10, 60);

  if v_role not in ('senior_agent','supervisor','support_admin') then
    raise exception 'CONTACT_REVEAL_REQUIRES_SENIOR_ROLE: Ask a senior agent or supervisor to reveal contacts.'
      using errcode = '42501';
  end if;

  select o.* into v_order
  from public.orders o
  where pg_catalog.upper(o.order_number) = pg_catalog.upper(pg_catalog.btrim(coalesce(p_order_number,'')));

  if not found then
    raise exception 'ORDER_NOT_FOUND: No order matches this Parent Order ID.' using errcode = 'P0002';
  end if;

  if v_role = 'senior_agent' and not exists (
    select 1
    from public.customer_support_requests r
    join public.support_ticket_assignments a on a.request_id = r.id
    where pg_catalog.upper(r.order_number) = pg_catalog.upper(v_order.order_number)
      and a.assigned_to = v_actor
  ) then
    raise exception 'ORDER_SCOPE_REQUIRED: Claim a ticket linked to this order before revealing contacts.'
      using errcode = '42501';
  end if;

  select pg_catalog.jsonb_build_object(
    'buyer', (
      select pg_catalog.jsonb_build_object(
        'name', coalesce(nullif(u.raw_user_meta_data->>'full_name',''), nullif(u.raw_user_meta_data->>'name',''), 'Mteja'),
        'email', u.email,
        'account_phone', u.phone,
        'delivery_phone', v_order.delivery_phone
      ) from auth.users u where u.id = v_order.buyer_id
    ),
    'sellers', coalesce((
      select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
        'seller_id', oi.seller_id,
        'sub_order_number', so.sub_order_number,
        'business_name', coalesce(sa.business_name, nullif(su.raw_user_meta_data->>'business_name',''), nullif(su.raw_user_meta_data->>'full_name',''), 'Seller'),
        'phone', coalesce(sa.phone, su.phone),
        'email', su.email
      ))
      from (
        select distinct seller_id from public.order_items where order_id = v_order.id
      ) oi
      left join public.marketplace_seller_sub_orders so
        on so.order_id = v_order.id and so.seller_id = oi.seller_id
      left join public.seller_applications sa on sa.user_id = oi.seller_id
      left join auth.users su on su.id = oi.seller_id
    ), '[]'::jsonb)
  ) into v_result;

  insert into public.support_access_audit_logs(actor_user_id, action, details)
  values(v_actor, 'reveal_order_contacts', pg_catalog.jsonb_build_object(
    'order_id', v_order.id, 'order_number', v_order.order_number, 'staff_role', v_role
  ));

  return v_result;
end;
$$;

-- 7) Accurate system-wide aggregate analytics, independent of the 150-ticket queue page.
create or replace function public.customer_care_staff_get_analytics_v1(
  p_from timestamptz default null,
  p_to timestamptz default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid := auth.uid();
  v_role text;
  v_from timestamptz := coalesce(p_from, pg_catalog.now() - interval '30 days');
  v_to timestamptz := coalesce(p_to, pg_catalog.now());
  v_result jsonb;
begin
  v_role := public.customer_care_assert_staff_access('view_analytics', 20, 60);
  if v_from >= v_to or v_to > pg_catalog.now() + interval '1 minute' then
    raise exception 'Invalid analytics date range.' using errcode = '22023';
  end if;

  select pg_catalog.jsonb_build_object(
    'from', v_from,
    'to', v_to,
    'tickets_total', (select count(*) from public.customer_support_requests r where r.created_at >= v_from and r.created_at < v_to),
    'affected_orders', (select count(distinct r.order_number) from public.customer_support_requests r where r.created_at >= v_from and r.created_at < v_to and r.order_number is not null),
    'open_tickets', (select count(*) from public.customer_support_requests r where r.created_at >= v_from and r.created_at < v_to and r.status = 'Open'),
    'in_progress_tickets', (select count(*) from public.customer_support_requests r where r.created_at >= v_from and r.created_at < v_to and r.status = 'In Progress'),
    'waiting_tickets', (select count(*) from public.customer_support_requests r where r.created_at >= v_from and r.created_at < v_to and r.status = 'Awaiting Customer Response'),
    'resolved_tickets', (select count(*) from public.customer_support_requests r where r.created_at >= v_from and r.created_at < v_to and r.status = 'Resolved'),
    'closed_tickets', (select count(*) from public.customer_support_requests r where r.created_at >= v_from and r.created_at < v_to and r.status = 'Closed'),
    'channels', (
      select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('channel', x.channel, 'count', x.total) order by x.channel), '[]'::jsonb)
      from (select r.channel, count(*) as total from public.customer_support_requests r
        where r.created_at >= v_from and r.created_at < v_to group by r.channel) x
    ),
    'categories', (
      select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('category', x.category, 'count', x.total) order by x.total desc), '[]'::jsonb)
      from (select r.category, count(*) as total from public.customer_support_requests r
        where r.created_at >= v_from and r.created_at < v_to group by r.category) x
    ),
    'follow_up_required', (select count(*) from public.customer_support_requests r where r.created_at >= v_from and r.created_at < v_to and r.status in ('Open','In Progress','Awaiting Customer Response')),
    'resolved_or_closed', (select count(*) from public.customer_support_requests r where r.created_at >= v_from and r.created_at < v_to and r.status in ('Resolved','Closed'))
  ) into v_result;

  insert into public.support_access_audit_logs(actor_user_id, action, details)
  values(v_actor, 'view_analytics', pg_catalog.jsonb_build_object('from',v_from,'to',v_to,'staff_role',v_role));

  return v_result;
end;
$$;

-- 8) Staff intake for customer-initiated WhatsApp/phone/email complaints.
--    Staff records the request only after verifying the customer's account and confirming the customer initiated contact.
drop function if exists public.customer_care_staff_record_inbound_request_v1(uuid,text,text,text,text,text,text,text);

create or replace function public.customer_care_staff_record_inbound_request_v1(
  p_buyer_id uuid,
  p_order_number text,
  p_category text,
  p_subject text,
  p_description text,
  p_channel text,
  p_customer_confirmed boolean,
  p_verification_method text,
  p_intake_note text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid := auth.uid();
  v_role text;
  v_order public.orders%rowtype;
  v_user auth.users%rowtype;
  v_reference text;
  v_request_id uuid;
begin
  v_role := public.customer_care_assert_staff_access('record_inbound_request', 15, 60);

  if p_customer_confirmed is not true then
    raise exception 'CUSTOMER_CONFIRMATION_REQUIRED: Record only complaints initiated and confirmed by the customer.'
      using errcode = '42501';
  end if;

  if p_channel not in ('whatsapp','phone','email')
     or p_category not in ('Order Issues','Payment Problems','Delivery Problems','Refund Requests','Product Complaints','Account Problems','Technical Issues','Other Inquiries')
     or nullif(pg_catalog.btrim(coalesce(p_subject,'')), '') is null
     or pg_catalog.char_length(p_subject) > 140
     or pg_catalog.char_length(pg_catalog.btrim(coalesce(p_description,''))) not between 15 and 5000
     or nullif(pg_catalog.btrim(coalesce(p_verification_method,'')), '') is null then
    raise exception 'Valid channel, category, subject, description and customer verification method are required.'
      using errcode = '22023';
  end if;

  if p_category in ('Order Issues','Payment Problems','Delivery Problems','Refund Requests','Product Complaints')
     and nullif(pg_catalog.btrim(coalesce(p_order_number,'')), '') is null then
    raise exception 'ORDER_NUMBER_REQUIRED: This complaint category requires a Parent Order ID.'
      using errcode = '22023';
  end if;

  if nullif(pg_catalog.btrim(coalesce(p_order_number,'')), '') is not null then
    select o.* into v_order from public.orders o
    where pg_catalog.upper(o.order_number) = pg_catalog.upper(pg_catalog.btrim(p_order_number))
      and o.buyer_id = p_buyer_id;
    if not found then
      raise exception 'ORDER_NOT_FOUND_OR_BUYER_MISMATCH: Verify the customer''s account and Parent Order ID.'
        using errcode = '42501';
    end if;
  end if;

  select u.* into v_user from auth.users u where u.id = p_buyer_id;
  if not found then raise exception 'Customer account not found.' using errcode = 'P0002'; end if;

  v_reference := 'SEL-' || pg_catalog.to_char(pg_catalog.now(),'YYYYMMDD') || '-' ||
    pg_catalog.upper(pg_catalog.substr(pg_catalog.replace(gen_random_uuid()::text,'-',''),1,8));

  insert into public.customer_support_requests(
    reference_number,user_id,full_name,email,phone,category,order_number,subject,description,
    channel,customer_initiated,intake_recorded_by,customer_verified_at,customer_verification_method,intake_note
  ) values (
    v_reference,p_buyer_id,
    coalesce(nullif(v_user.raw_user_meta_data->>'full_name',''),nullif(v_user.raw_user_meta_data->>'name',''),'Mteja'),
    coalesce(v_user.email,''),
    coalesce(v_user.phone, case when v_order.id is not null then v_order.delivery_phone else null end, ''),
    p_category,case when v_order.id is not null then v_order.order_number else null end,
    pg_catalog.btrim(p_subject),pg_catalog.btrim(p_description),p_channel,true,v_actor,
    pg_catalog.now(),pg_catalog.btrim(p_verification_method),nullif(pg_catalog.btrim(coalesce(p_intake_note,'')),'')
  ) returning id into v_request_id;

  insert into public.support_access_audit_logs(actor_user_id,action,request_id,details)
  values(v_actor,'record_inbound_request',v_request_id,pg_catalog.jsonb_build_object(
    'channel',p_channel,'buyer_id',p_buyer_id,'order_number',v_order.order_number,
    'customer_initiated',true,'verification_method',p_verification_method,'staff_role',v_role
  ));

  return pg_catalog.jsonb_build_object('request_id',v_request_id,'reference_number',v_reference);
end;
$$;

-- 9) Expose only the intended staff RPCs to authenticated sessions.
revoke all on function public.customer_care_assert_staff_access(text,integer,integer) from public, anon, authenticated;
revoke all on function public.marketplace_ensure_seller_sub_order_v1() from public, anon, authenticated;
revoke all on function public.customer_care_validate_ticket_order_link_v1() from public, anon, authenticated;
revoke all on function public.customer_care_staff_lookup_order_v1(text) from public, anon;
revoke all on function public.customer_care_staff_reveal_order_contacts_v1(text) from public, anon;
revoke all on function public.customer_care_staff_get_analytics_v1(timestamptz,timestamptz) from public, anon;
revoke all on function public.customer_care_staff_record_inbound_request_v1(uuid,text,text,text,text,text,boolean,text,text) from public, anon;

grant execute on function public.customer_care_staff_lookup_order_v1(text) to authenticated;
grant execute on function public.customer_care_staff_reveal_order_contacts_v1(text) to authenticated;
grant execute on function public.customer_care_staff_get_analytics_v1(timestamptz,timestamptz) to authenticated;
grant execute on function public.customer_care_staff_record_inbound_request_v1(uuid,text,text,text,text,text,boolean,text,text) to authenticated;

commit;
