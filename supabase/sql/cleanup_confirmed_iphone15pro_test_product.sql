-- One-time, guarded removal of the confirmed SELBU MARKET test product.
-- Run manually in Supabase SQL Editor after taking a database backup.
-- This script aborts if any foreign-key table still references product ID 1.
BEGIN;

DO $cleanup$
DECLARE
  v_product public.products%ROWTYPE;
  v_fk record;
  v_has_reference boolean;
  v_image_shared boolean;
BEGIN
  SELECT * INTO v_product
  FROM public.products
  WHERE id = 1
    AND name = 'iPhone 15 Pro'
    AND seller_id IS NULL
    AND status = 'active'
    AND moderation_status = 'pending'
    AND is_active = true
    AND price = 1800000
    AND category = 'Electronics'
    AND image_url = 'https://ecnpqfythyiynptxjjuz.supabase.co/storage/v1/object/public/product-images/images.jpg'
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Safety stop: the exact confirmed test product was not found or its attributes changed. No row was deleted.';
  END IF;

  FOR v_fk IN
    SELECT
      ns.nspname AS schema_name,
      rel.relname AS table_name,
      att.attname AS column_name
    FROM pg_catalog.pg_constraint con
    JOIN pg_catalog.pg_class rel ON rel.oid = con.conrelid
    JOIN pg_catalog.pg_namespace ns ON ns.oid = rel.relnamespace
    JOIN pg_catalog.pg_attribute att
      ON att.attrelid = con.conrelid AND att.attnum = con.conkey[1]
    JOIN pg_catalog.pg_attribute ref_att
      ON ref_att.attrelid = con.confrelid AND ref_att.attnum = con.confkey[1]
    WHERE con.contype = 'f'
      AND con.confrelid = 'public.products'::regclass
      AND ref_att.attname = 'id'
      AND pg_catalog.array_length(con.conkey, 1) = 1
  LOOP
    EXECUTE pg_catalog.format(
      'SELECT EXISTS (SELECT 1 FROM %I.%I WHERE %I = $1)',
      v_fk.schema_name, v_fk.table_name, v_fk.column_name
    ) INTO v_has_reference USING 1;

    IF v_has_reference THEN
      RAISE EXCEPTION 'Safety stop: product ID 1 is still referenced by %.%. No row was deleted.',
        v_fk.schema_name, v_fk.table_name;
    END IF;
  END LOOP;

  SELECT EXISTS (
    SELECT 1 FROM public.products
    WHERE id <> 1 AND image_url = v_product.image_url
  ) INTO v_image_shared;

  DELETE FROM public.products
  WHERE id = 1
    AND name = 'iPhone 15 Pro'
    AND seller_id IS NULL
    AND status = 'active'
    AND moderation_status = 'pending'
    AND is_active = true
    AND price = 1800000
    AND category = 'Electronics'
    AND image_url = 'https://ecnpqfythyiynptxjjuz.supabase.co/storage/v1/object/public/product-images/images.jpg';

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Safety stop: product row was not deleted. Transaction will roll back.';
  END IF;

  IF v_image_shared THEN
    RAISE NOTICE 'Database product row deleted, but its image URL is shared by another product. Keep product-images/images.jpg.';
  ELSE
    RAISE NOTICE 'Database product row deleted. Its image URL is not referenced by another product; inspect the Storage object and remove it through Supabase Storage API/UI if it is the matching test file.';
  END IF;
END;
$cleanup$;

COMMIT;

-- Storage object removal is deliberately NOT done by deleting storage.objects rows.
-- After confirming no other product uses the URL, remove this exact object via
-- Supabase Dashboard > Storage > product-images > images.jpg.
