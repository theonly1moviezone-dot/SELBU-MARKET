-- SELBU MARKET Customer Care: enforce assignment scope on sensitive staff actions.
-- Apply after 20261204160000_customer_care_command_center.sql and
-- supabase/sql/customer_care_order_centric_upgrade.sql.
-- Agents/senior agents may only mutate tickets assigned to them.
-- Supervisors/support admins retain audited operational oversight.
create or replace function public.customer_care_staff_update_ticket_fields_v1(
  p_request_id uuid,
  p_priority text,
  p_department text
)
returns void
language plpgsql
security definer
set search_path = ''
as $cc$
declare
  v_actor uuid := auth.uid();
  v_role text;
  v_old_priority text;
  v_old_department text;
  v_assigned_to uuid;
begin
  v_role := public.customer_care_assert_staff_access('update_ticket_fields', 15, 60);
  if v_role not in ('senior_agent','supervisor','support_admin') then
    raise exception 'Senior staff permission required to change ticket priority or department' using errcode = '42501';
  end if;
  if p_priority is null or p_department is null
     or p_priority not in ('low','normal','high','urgent')
     or p_department not in ('general','orders','payments','delivery','refunds','seller_support','account_security','technical') then
    raise exception 'Invalid ticket priority or department' using errcode = '22023';
  end if;
  select r.priority,r.department into v_old_priority,v_old_department
  from public.customer_support_requests r
  where r.id = p_request_id
  for update;
  if not found then
    raise exception 'Support request not found' using errcode = 'P0002';
  end if;
  select a.assigned_to into v_assigned_to
  from public.support_ticket_assignments a
  where a.request_id = p_request_id;
  if v_role not in ('supervisor','support_admin')
     and v_assigned_to is distinct from v_actor then
    raise exception 'Claim this request before changing its priority or department' using errcode = '42501';
  end if;
  update public.customer_support_requests
  set priority = p_priority, department = p_department, updated_at = pg_catalog.now()
  where id = p_request_id;
  insert into public.support_access_audit_logs(actor_user_id,action,request_id,details)
  values(v_actor,'update_ticket_fields',p_request_id,jsonb_build_object(
    'old_priority',v_old_priority,'new_priority',p_priority,
    'old_department',v_old_department,'new_department',p_department
  ));
end;
$cc$;

create or replace function public.customer_care_staff_escalate_ticket_v1(p_request_id uuid,p_reason text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid := auth.uid();
  v_role text;
  v_level integer;
  v_assigned_to uuid;
begin
  v_role := public.customer_care_assert_staff_access('escalate_ticket', 10, 60);
  if v_role not in ('senior_agent','supervisor','support_admin') then
    raise exception 'Senior staff permission required to escalate tickets' using errcode = '42501';
  end if;
  if p_reason is null or pg_catalog.char_length(pg_catalog.btrim(p_reason)) not between 5 and 1000 then
    raise exception 'Escalation reason must contain 5 to 1000 characters' using errcode = '22023';
  end if;
  select r.escalation_level, a.assigned_to
  into v_level, v_assigned_to
  from public.customer_support_requests r
  left join public.support_ticket_assignments a on a.request_id = r.id
  where r.id = p_request_id
  for update of r;
  if not found then raise exception 'Support request not found' using errcode = 'P0002'; end if;
  if v_role not in ('supervisor','support_admin')
     and v_assigned_to is distinct from v_actor then
    raise exception 'Claim this request before escalating it' using errcode = '42501';
  end if;
  update public.customer_support_requests
  set escalation_level = least(escalation_level + 1,5),
      priority = case when priority in ('low','normal') then 'high' else priority end,
      updated_at = pg_catalog.now()
  where id = p_request_id
  returning escalation_level into v_level;
  insert into public.support_access_audit_logs(actor_user_id,action,request_id,details)
  values(v_actor,'escalate_ticket',p_request_id,jsonb_build_object('reason',pg_catalog.btrim(p_reason),'escalation_level',v_level));
end;
$$;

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

REVOKE ALL ON FUNCTION public.customer_care_staff_update_ticket_fields_v1(uuid,text,text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.customer_care_staff_escalate_ticket_v1(uuid,text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.customer_care_staff_lookup_order_v1(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.customer_care_staff_update_ticket_fields_v1(uuid,text,text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.customer_care_staff_escalate_ticket_v1(uuid,text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.customer_care_staff_lookup_order_v1(text) TO authenticated;
