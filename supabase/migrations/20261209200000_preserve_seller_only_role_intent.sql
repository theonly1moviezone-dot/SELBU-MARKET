-- Correct legacy role backfill for accounts that explicitly registered as Seller-only.
-- This migration is safe after the initial role migration: it only removes the
-- migration-created Buyer role. A Buyer role explicitly activated later is preserved.
BEGIN;

WITH seller_only_users AS (
  SELECT u.id
  FROM auth.users u
  WHERE lower(coalesce(u.raw_user_meta_data->>'account_type','')) = 'seller'
),
deactivated AS (
  UPDATE public.user_account_roles r
  SET is_active = false,
      deactivated_at = coalesce(r.deactivated_at, pg_catalog.now()),
      updated_at = pg_catalog.now()
  FROM seller_only_users s
  WHERE r.user_id = s.id
    AND r.role = 'buyer'
    AND r.is_active = true
    AND r.grant_source = 'migration'
  RETURNING r.user_id
)
INSERT INTO public.user_account_role_events(user_id, actor_user_id, role, action, source, details)
SELECT d.user_id, NULL, 'buyer', 'deactivated', 'seller_only_legacy_backfill',
       pg_catalog.jsonb_build_object('reason','preserve_original_seller_only_registration')
FROM deactivated d;

UPDATE public.user_account_preferences p
SET active_mode = CASE
      WHEN EXISTS (
        SELECT 1 FROM public.user_account_roles r
        WHERE r.user_id = p.user_id AND r.role = 'seller' AND r.is_active = true
      ) THEN 'seller'
      ELSE NULL
    END,
    updated_at = pg_catalog.now()
FROM auth.users u
WHERE u.id = p.user_id
  AND lower(coalesce(u.raw_user_meta_data->>'account_type','')) = 'seller'
  AND NOT EXISTS (
    SELECT 1 FROM public.user_account_roles r
    WHERE r.user_id = p.user_id AND r.role = 'buyer' AND r.is_active = true
  );

COMMIT;
