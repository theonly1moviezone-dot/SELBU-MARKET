-- SELBU MARKET: moderated, silent, optimized product videos stored in Cloudinary.
-- Depends on 20261205140000_product_image_gallery.sql.
ALTER TABLE public.product_media
  DROP CONSTRAINT IF EXISTS product_media_media_type_check;

ALTER TABLE public.product_media
  ADD CONSTRAINT product_media_media_type_check
  CHECK (media_type IN ('image', 'video'));

ALTER TABLE public.product_media
  ADD COLUMN IF NOT EXISTS cloudinary_public_id text,
  ADD COLUMN IF NOT EXISTS media_bytes bigint,
  ADD COLUMN IF NOT EXISTS video_duration_seconds numeric(8,2);

ALTER TABLE public.product_media
  ADD CONSTRAINT product_media_video_metadata_check
  CHECK (
    (media_type = 'image' AND cloudinary_public_id IS NULL AND video_duration_seconds IS NULL)
    OR
    (media_type = 'video'
      AND cloudinary_public_id IS NOT NULL
      AND video_duration_seconds IS NOT NULL
      AND video_duration_seconds > 0
      AND video_duration_seconds <= 30
      AND (media_bytes IS NULL OR media_bytes > 0))
  );

COMMENT ON COLUMN public.product_media.cloudinary_public_id IS
  'Cloudinary asset public ID used for secure cleanup; video is stored after silent/size-optimized incoming transformation.';
COMMENT ON COLUMN public.product_media.video_duration_seconds IS
  'Verified Cloudinary video duration in seconds; product videos are limited to 30 seconds.';
