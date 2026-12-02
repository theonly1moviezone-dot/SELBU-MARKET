#!/usr/bin/env bash

set +e

echo ""
echo "=========================================="
echo "       SELBU MARKET ACCOUNT AUDIT"
echo "=========================================="

echo ""
echo "1. ACCOUNT ROUTES"
find src/app -type f \( -name "page.tsx" -o -name "layout.tsx" \) \
  | grep -E 'account|orders|wishlist|seller' \
  | sort

echo ""
echo "2. ACCOUNT COMPONENTS"
find src/components -type f \
  | grep -Ei 'account|profile|auth|wishlist|notification|support|payment|order|cart' \
  | sort

echo ""
echo "3. ACCOUNT FEATURES REFERENCES"
grep -RniE \
  'wishlist|notifications|profile|address|payment|support|password|signOut|orders|seller' \
  src/app/account src/components \
  --include="*.tsx" --include="*.ts" \
  | head -200

echo ""
echo "4. SUPABASE TABLE REFERENCES"
grep -RniE \
  '\.from\("|\.from\('\''|\.rpc\("' \
  src/app/account src/app/orders src/components \
  --include="*.tsx" --include="*.ts" \
  | head -200

echo ""
echo "5. ACCOUNT NAVIGATION LINKS"
grep -RniE \
  'href=.*(account|orders|wishlist|cart|support|payment|profile)' \
  src/app src/components \
  --include="*.tsx" --include="*.ts" \
  | head -150

echo ""
echo "6. ACCOUNT PAGE FILE SIZES"
wc -l \
  src/app/account/page.tsx \
  src/app/account/AccountClient.tsx \
  src/app/orders/page.tsx \
  "src/app/orders/[id]/page.tsx" 2>/dev/null

echo ""
echo "7. TYPESCRIPT CHECK"
npx tsc --noEmit

echo ""
echo "=========================================="
echo "AUDIT COMPLETE"
echo "=========================================="
