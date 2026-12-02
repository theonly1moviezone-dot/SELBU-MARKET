#!/usr/bin/env bash

set +e

PASS=0
FAIL=0
WARN=0

ok() {
  echo "✅ $1"
  PASS=$((PASS + 1))
}

fail() {
  echo "❌ $1"
  FAIL=$((FAIL + 1))
}

warn() {
  echo "⚠️ $1"
  WARN=$((WARN + 1))
}

check_file() {
  if [ -f "$1" ]; then
    ok "File ipo: $1"
  else
    fail "File haipo: $1"
  fi
}

echo ""
echo "======================================"
echo "       SELBU MARKET QUICK CHECK"
echo "======================================"

echo ""
echo "1. PROJECT ROUTES"

for file in \
  src/app/account/page.tsx \
  src/app/account/AccountClient.tsx \
  src/app/account/wishlist/page.tsx \
  src/app/orders/page.tsx \
  'src/app/orders/[id]/page.tsx' \
  src/app/cart/page.tsx \
  src/app/checkout/page.tsx \
  src/app/login/page.tsx \
  src/app/register/page.tsx
do
  check_file "$file"
done

echo ""
echo "2. CORE PROVIDERS"

for file in \
  src/components/shared/AuthProvider.tsx \
  src/components/cart/CartProvider.tsx \
  src/lib/supabase.ts \
  src/lib/supabase-server.ts \
  src/lib/auth-config.ts
do
  check_file "$file"
done

echo ""
echo "3. DEPENDENCIES"

node -e '
const p = require("./package.json");
const required = [
  "next",
  "react",
  "@supabase/supabase-js",
  "@supabase/ssr"
];
let failed = false;

for (const name of required) {
  const version = p.dependencies?.[name];
  if (version) console.log("✅ " + name + ": " + version);
  else {
    console.log("❌ Missing dependency: " + name);
    failed = true;
  }
}
process.exit(failed ? 1 : 0);
'

if [ $? -eq 0 ]; then
  ok "Dependencies zimekaguliwa"
else
  fail "Kuna dependencies zinazokosekana"
fi

echo ""
echo "4. SUPABASE ENVIRONMENT VARIABLES"

if [ -f .env.local ]; then
  for key in \
    NEXT_PUBLIC_SUPABASE_URL \
    NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY
  do
    if grep -q "^${key}=." .env.local; then
      ok "$key ipo kwenye .env.local"
    else
      fail "$key haipo au haina value"
    fi
  done
else
  fail ".env.local haipo"
fi

echo ""
echo "5. GIT BRANCH AND CHANGES"

echo "Branch: $(git branch --show-current)"
git status --short

echo ""
echo "6. PRODUCTION BUILD"

npm run build

if [ $? -eq 0 ]; then
  ok "Production build imefanikiwa"
else
  fail "Production build imeshindwa"
fi

echo ""
echo "======================================"
echo "              RESULTS"
echo "======================================"
echo "PASS: $PASS"
echo "FAIL: $FAIL"
echo "WARN: $WARN"
echo "======================================"

if [ "$FAIL" -gt 0 ]; then
  echo "⚠️ Kuna matatizo yanahitaji kurekebishwa."
  exit 1
else
  echo "✅ Ukaguzi wa msingi umepita."
fi
