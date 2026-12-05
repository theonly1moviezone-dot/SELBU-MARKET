# SELBU MARKET remediation deployment guide

## Branch and scope

- Remediation branch: `fix/full-system-audit-remediation`
- Base branch: `feature/customer-care-command-center`
- The existing marketplace application is being extended in place. This work does not replace the application or its Supabase project.

## Database migrations

Review and apply the new migrations in timestamp order after confirming that the existing prerequisite migrations are already applied:

1. `supabase/migrations/20261205090000_product_moderation_integrity.sql`
2. `supabase/migrations/20261205100000_customer_pricing_search_rpcs.sql`
3. `supabase/migrations/20261205110000_customer_care_assignment_scope_hardening.sql`
4. `supabase/migrations/20261205120000_customer_support_request_insert_guard.sql`
5. `supabase/migrations/20261205130000_checkout_idempotency_and_price_snapshot.sql`
6. `supabase/migrations/20261205140000_product_image_gallery.sql`

The Customer Care scope migration expects the order-centric upgrade SQL to exist in the database. If it has not been applied, review and apply `supabase/sql/customer_care_order_centric_upgrade.sql` after its prerequisite Customer Care migrations and before migration 3.

Do not assume that files in `supabase/migrations` are already live. The repository migration files and the actual Supabase schema must be reconciled before production deployment. Take a database backup first and apply one migration at a time.


## Product image gallery

The image gallery migration is additive. It creates `public.product_media` for additional JPG, PNG, and WebP images while retaining `products.image_url` as the primary image and legacy fallback. Existing product records and image URLs are not rewritten. The current seller upload flow limits each image to 5 MB and supports one primary image plus up to seven additional images. Gallery additions are restricted to listings pending moderation; adding gallery images to an already-approved listing requires a listing-content edit that returns the product to review. The editor can display and remove existing gallery entries.

Do not enable video uploads until the live Supabase Storage bucket's allowed MIME types and maximum object size have been verified. The current gallery migration intentionally supports images only.

## Confirmed test-product cleanup

The user confirmed that `iPhone 15 Pro`, product ID `1`, is a test record. The guarded one-time script is:

`supabase/sql/cleanup_confirmed_iphone15pro_test_product.sql`

It verifies the exact record and checks all single-column foreign keys referencing `products.id`. It aborts rather than deleting if a reference is found. Run it in Supabase SQL Editor only after reviewing the live database and taking a backup.

The product image URL points to the `product-images` bucket object `images.jpg`. The SQL script deliberately does not delete rows directly from `storage.objects`. Before removing the file, verify that no other product uses the same image URL and inspect the Storage object. If it is unique, remove it through Supabase Dashboard > Storage > `product-images` > `images.jpg` (or the Storage API).

Read-only Storage preflight:

```sql
SELECT name, bucket_id, created_at, updated_at, metadata
FROM storage.objects
WHERE bucket_id = 'product-images'
  AND name = 'images.jpg';

SELECT id, name, image_url
FROM public.products
WHERE image_url LIKE '%/product-images/images.jpg';
```

## Checks added to GitHub Actions

The workflow runs:

- `npm ci`
- `npm test` (Node test runner; product-listing policy tests)
- `npm run lint`
- `npx tsc --noEmit`
- `npm run build`

A green CI run proves these repository checks passed. It does not prove that Supabase migrations were applied, that a payment provider is live, or that authenticated buyer/seller/admin flows work against production data.

## Integrations still requiring external setup

No real payment provider has been activated in this branch. A production payment adapter and verified webhook/refund/payout execution require the selected provider's current API documentation, merchant account approval, callback/signature requirements, and secrets configured in the deployment environment. Do not mark orders paid or transfer/refund money without server-side provider verification.

Product video upload also requires confirmation of the live `product-images` bucket's file-size limit and allowed MIME types before changing Storage policy/configuration.

## Production acceptance still required

After code review and migration deployment, run authenticated end-to-end tests for buyer checkout, seller listing/edit, admin moderation, Customer Care assignment and PII access, order lifecycle, refunds, and payout eligibility. Run load tests against a staging environment before making any claim of production-scale readiness.
