# SELBU MARKET SECURITY DEFINER audit — Phase 5A.2

**Status: IN PROGRESS — not a security sign-off.**  
**Production project:** SELBU MARKET (ecnpqfythyiynptxjjuz)  
**Snapshot point:** integration branch HEAD 092de76508e617d7bf6809cbe767380af7f454ed; production catalog queried read-only on 2026-12-15.

## Scope and evidence

The production catalog previously reported 111 SECURITY DEFINER functions across public and private; 13 were executable by anon, 73 by authenticated, and all 111 had an explicit search_path setting. Those counts are catalog observations, not proof of safety.

A focused production query inspected the Customer Care function family and functions whose source references customer_support_requests. The complete 111-function source/authorization/return-value inventory has **not** yet been completed. Do not describe the remaining functions as reviewed.

## Customer Care focused inventory

The following functions were observed in production. All returned owner=postgres and search_path empty (requiring schema-qualified object references). EXECUTE ACL shown below is the catalog ACL snapshot; authenticated execution is not itself evidence of authorization.

| Function | EXECUTE ACL observed | Guard observation | Review state |
|---|---|---|---|
| customer_care_assert_staff_access(text,integer,integer) | postgres, service_role | auth.uid(), aal2, active membership, explicit action permission and rate limit | Focused source review; service-only |
| customer_care_customer_create_request_v1(...) | postgres, authenticated, service_role | Customer-facing entry point | Partially reviewed |
| customer_care_customer_get_conversation_v1(uuid) | postgres, authenticated, service_role | Customer-facing entry point | Partially reviewed |
| customer_care_customer_send_reply_v1(uuid,text) | postgres, authenticated, service_role | Customer-facing entry point | Partially reviewed |
| customer_care_staff_add_internal_note_v1(uuid,text) | postgres, authenticated, service_role | Calls shared staff guard | Partially reviewed |
| customer_care_staff_assign_request_v1(uuid,uuid) | postgres, authenticated, service_role | Calls shared staff guard | Partially reviewed |
| customer_care_staff_claim_request_v3(uuid) | postgres, authenticated, service_role | Calls shared staff guard | Partially reviewed |
| customer_care_staff_escalate_ticket_v1(uuid,text) | postgres, authenticated, service_role | Calls shared staff guard | Partially reviewed |
| customer_care_staff_get_analytics_v1(timestamptz,timestamptz) | postgres, authenticated, service_role | Calls shared staff guard | Partially reviewed |
| customer_care_staff_get_conversation_v1(uuid) | postgres, authenticated, service_role | Calls shared staff guard | Partially reviewed |
| customer_care_staff_get_request_detail_v2(uuid) | postgres, service_role | No shared guard detected in source scan | Legacy reachability review |
| customer_care_staff_get_request_detail_v3(uuid) | postgres, authenticated, service_role | Calls shared staff guard | Partially reviewed |
| customer_care_staff_get_request_detail_v4(uuid) | postgres, authenticated, service_role | Calls shared staff guard | Partially reviewed |
| customer_care_staff_list_requests() | postgres, service_role | No shared guard detected in source scan | Legacy reachability review |
| customer_care_staff_list_requests_v2() | postgres, service_role | No shared guard detected in source scan | Legacy reachability review |
| customer_care_staff_list_requests_v3() | postgres, authenticated, service_role | Calls shared staff guard | Partially reviewed |
| customer_care_staff_list_requests_v4(text,text,text,text,integer) | postgres, authenticated, service_role | Calls shared staff guard | Partially reviewed |
| customer_care_staff_list_team_v1() | postgres, authenticated, service_role | Calls shared staff guard | Partially reviewed |
| customer_care_staff_lookup_order_v1(text) | postgres, authenticated, service_role | Calls shared staff guard | Partially reviewed |
| customer_care_staff_record_inbound_request_v1(...) | postgres, authenticated, service_role | Calls shared staff guard | Partially reviewed |
| customer_care_staff_reveal_order_contacts_v1(text) | postgres, authenticated, service_role | Calls shared staff guard | Partially reviewed |
| customer_care_staff_send_reply_v1(uuid,text) | postgres, authenticated, service_role | Calls shared staff guard | Partially reviewed |
| customer_care_staff_update_request_status(uuid,text) | postgres, service_role | Legacy implementation checks active membership only | Legacy MFA/permission review |
| customer_care_staff_update_request_status_v2(uuid,text) | postgres, service_role | Legacy implementation checks active membership only | Legacy MFA/permission review |
| customer_care_staff_update_request_status_v3(uuid,text) | postgres, authenticated, service_role | Calls shared staff guard | Partially reviewed |
| customer_care_staff_update_request_status_v4(uuid,text) | postgres, authenticated, service_role | Calls shared staff guard | Partially reviewed |
| customer_care_staff_update_ticket_fields_v1(uuid,text,text) | postgres, authenticated, service_role | Calls shared staff guard | Partially reviewed |

Ellipses indicate that the catalog signature was collected but the complete argument list is not expanded in this summary.

## Confirmed observations and risks

1. The shared Customer Care guard rejects null auth.uid(), requires JWT AAL2, active staff membership, explicitly enabled action permission, and applies a transaction-scoped advisory lock plus action-specific rate limit.
2. Legacy staff RPC versions exist. Earlier list/detail/status function versions are service_role-only in the observed ACL snapshot. Two status functions have older membership-only authorization in source. Effective exposure through PUBLIC and application call sites still requires review.
3. Current staff RPCs use SECURITY DEFINER and remain privileged API endpoints. Empty search_path helps only when all object references are safely schema-qualified.
4. Table ACLs are independent of RLS. Staff RPCs update the support table as owner; ordinary customer grants need not include UPDATE or DELETE.
5. No claim is made that all 111 functions have been reviewed. Full source, callers, grants, sensitive references, authorization and returned fields remain outstanding for non-Customer-Care functions.

## Customer Support least-privilege change

Migration 20261215160000_customer_support_requests_least_privilege.sql revokes table and per-column privileges from PUBLIC, anon and authenticated, then grants authenticated only SELECT and INSERT. It leaves service_role and postgres privileges unchanged. Customer Care mutations remain behind staff RPCs.

The migration deliberately does not enable FORCE RLS. The table owner is postgres and privileged SECURITY DEFINER staff workflows need a deliberate owner/bypass model. RLS remains enabled. This choice is not a blanket statement that FORCE RLS is never appropriate.

## Remaining work

- Complete all 111 function signatures, owners, ACLs, search_path, source, referenced tables, auth/ownership checks, validation, outputs and application call sites.
- Deep-review order, wallet, payout, delivery PIN, tracking, notifications, audit and platform-admin functions.
- Review EXECUTE inherited through PUBLIC and role membership.
- Run migration and adversarial row-level tests on a genuine disposable database after baseline recovery.
- Verify staff UI uses only reviewed v3/v4 RPCs.
- Do not apply changes to production without separate authorization.
