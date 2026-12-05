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
7. `supabase/migrations/20261205150000_product_video_cloudinary.sql`
8. `supabase/migrations/20261205160000_animals_plants_quantity_units.sql`
9. `supabase/migrations/20261205170000_services_marketplace_foundation.sql`
10. `supabase/migrations/20261205180000_marketplace_reliability_hardening.sql`

The Customer Care scope migration expects the order-centric upgrade SQL to exist in the database. If it has not been applied, review and apply `supabase/sql/customer_care_order_centric_upgrade.sql` after its prerequisite Customer Care migrations and before migration 3.

Do not assume that files in `supabase/migrations` are already live. The repository migration files and the actual Supabase schema must be reconciled before production deployment. Take a database backup first and apply one migration at a time.


## Product image gallery

The image gallery migration is additive. It creates `public.product_media` for additional JPG, PNG, and WebP images while retaining `products.image_url` as the primary image and legacy fallback. Existing product records and image URLs are not rewritten. The current seller upload flow limits each image to 5 MB and supports one primary image plus up to seven additional images. Gallery additions are restricted to listings pending moderation; adding gallery images to an already-approved listing requires a listing-content edit that returns the product to review. The editor can display and remove existing gallery entries.

The gallery table is extended by the following video migration to support one optional video per product. Video files are not stored in Supabase Storage; they are processed and stored by Cloudinary, while the `product_media` row remains in Supabase.

## Animals & Plants category and quantity units

The Animals & Plants category supports animal listings and plant/agricultural listings in the existing product marketplace. Sellers can set the stock unit for this category (individual item, pair, dozen, kg, grams, litres, bag, crate, bunch, seedling, tree, or ton). The selected unit is saved on the product and displayed in marketplace search, product details, homepage stock information, and the cart. Existing products retain the default unit of `piece`.

Migration 1600 adds `products.quantity_unit` and introduces `search_selbu_marketplace_products_v2`, preserving the existing search RPC for backward compatibility. Apply migration 1600 only after migrations 1400 and 1500 have been applied, because the deployment sequence is cumulative.

## Services marketplace foundation

Migration 1700 adds the separate Services marketplace (services are not treated as physical products), provider-owned service listings and private provider contacts, moderated service photos, buyer booking requests, provider approval/decline, appointment-overlap checks, buyer booking history, and provider booking management.

Service chat messages and both parties' phone contacts remain inaccessible until a verified payment is recorded by the service-role-only `confirm_service_booking_payment_v1` function. The payment confirmation function must only be called by a payment webhook after signature and transaction verification. The app does not currently have a live service payment provider, so an approved booking remains in `awaiting_payment`; do not simulate payment or mark it paid manually. The buyer's “Nimepokea huduma” action closes chat and records payout eligibility only; it does not transfer funds. “Ripoti tatizo / omba refund review” opens a dispute for Customer Care and does not itself execute a refund. Real advance collection, escrow custody, refund and payout execution require the selected provider integration.

Service listings enter moderation as pending/inactive. Only a SELBU marketplace administrator can approve or reject them. Providers cannot self-approve listings. Service appointment requests are checked for overlapping active bookings using the provider's configured service duration.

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

### Cloudinary product video setup

Create a Cloudinary account and add these server-only environment variables to the deployment environment (and local `.env.local` for development):

```env
CLOUDINARY_CLOUD_NAME=your_cloud_name
CLOUDINARY_API_KEY=your_api_key
CLOUDINARY_API_SECRET=your_api_secret
```

Never add the API secret to a `NEXT_PUBLIC_` variable or commit real credentials. The seller video endpoint uses the signed Cloudinary upload API and only accepts an authenticated, approved seller uploading to their own pending product. It accepts MP4, WebM, or MOV up to 20 MB before processing and rejects videos longer than 30 seconds. The incoming transformation removes the audio track (`ac_none`), limits the frame to 720 × 720 while preserving aspect ratio, converts to H.264 MP4, and applies automatic eco quality with a maximum video bitrate of 900 kbps. The app renders the processed asset with muted playback as an additional safeguard. SELBU does not add captions, subtitles, stickers, or watermarks. Text already embedded in a seller's source video cannot reliably be removed automatically; sellers should upload clean footage.

Cloudinary free-plan usage is quota-limited (the published plan currently lists 25 monthly credits); monitor usage in the Cloudinary console before production traffic. See the [Cloudinary upload documentation](https://cloudinary.com/documentation/node_image_and_video_upload), [audio transformations](https://cloudinary.com/documentation/audio_transformations), and [video optimization guidance](https://cloudinary.com/documentation/video_optimization), and [bitrate control](https://cloudinary.com/documentation/transformation_reference#br_bitrate).

## Production acceptance still required

After code review and migration deployment, run authenticated end-to-end tests for buyer checkout, seller listing/edit, admin moderation, Customer Care assignment and PII access, order lifecycle, refunds, and payout eligibility. Run load tests against a staging environment before making any claim of production-scale readiness.


## Marketplace reliability hardening (migration 1800)

Migration 1800 extends the Animals & Plants unit vocabulary with animal, plant, sack, bundle, and other labels. It deliberately preserves the existing integer stock model; fractional quantity checkout is not enabled because the current cart, order-item, and inventory paths are integer-based.

New service bookings receive a 24-hour provider-response deadline. When a provider approves a booking, a 30-minute payment deadline is assigned. Expired pending bookings are cancelled without changing any payment to paid, issuing refunds, or transferring funds. If pg_cron is already installed, the migration creates or refreshes a one-minute expiry job; it does not install the extension. Existing bookings are left without new expiry deadlines so that applying this migration does not unexpectedly cancel legacy customer bookings.

After applying migration 1800, verify the two expiry columns, the trigger, the expiry RPC grants, and (if pg_cron is enabled) the selbu-expire-service-bookings job in Supabase. If pg_cron is not installed, schedule public.expire_pending_service_bookings_v1() using an approved server-side scheduler with service-role credentials. Never call the payment confirmation RPC from a browser.
