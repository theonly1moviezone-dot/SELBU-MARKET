BEGIN;

SELECT plan(12);

SELECT ok(
  NOT has_column_privilege('anon', 'public.products', 'price', 'SELECT'),
  'anonymous visitors cannot select seller base product prices'
);

SELECT ok(
  NOT has_column_privilege('authenticated', 'public.products', 'price', 'SELECT'),
  'signed-in buyers cannot select seller base product prices directly'
);

SELECT ok(
  has_column_privilege('anon', 'public.products', 'name', 'SELECT'),
  'anonymous visitors can select public product names'
);

SELECT ok(
  has_column_privilege('authenticated', 'public.products', 'name', 'SELECT'),
  'signed-in users can select public product names'
);

SELECT ok(
  NOT has_table_privilege('anon', 'public.product_price_offers', 'SELECT'),
  'anonymous visitors cannot read internal offer rows'
);

SELECT ok(
  NOT has_table_privilege('authenticated', 'public.product_price_offers', 'SELECT'),
  'signed-in users cannot read internal offer rows'
);

SELECT ok(
  NOT has_function_privilege('anon', 'public.seller_list_own_products_v1()', 'EXECUTE'),
  'anonymous visitors cannot call seller product listing RPC'
);

SELECT ok(
  has_function_privilege('authenticated', 'public.seller_list_own_products_v1()', 'EXECUTE'),
  'authenticated role can call seller listing RPC which performs an owner check'
);

SELECT ok(
  NOT has_function_privilege('anon', 'public.admin_list_pending_products_v1()', 'EXECUTE'),
  'anonymous visitors cannot call admin moderation queue RPC'
);

SELECT ok(
  has_function_privilege('authenticated', 'public.admin_list_pending_products_v1()', 'EXECUTE'),
  'authenticated role can call admin queue RPC which checks admin allow-list'
);

SELECT ok(
  NOT has_function_privilege('anon', 'public.get_selbu_product_customer_prices(bigint[])', 'EXECUTE'),
  'anonymous visitors cannot call legacy RPC that returned seller price fields'
);

SELECT ok(
  has_function_privilege('anon', 'public.get_selbu_product_customer_prices_v2(bigint[])', 'EXECUTE'),
  'anonymous visitors can call customer-safe pricing RPC'
);

SELECT * FROM finish();
ROLLBACK;
