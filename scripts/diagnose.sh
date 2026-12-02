#!/usr/bin/env bash

LOG="selbu-diagnostic-report.txt"

exec > >(tee "$LOG") 2>&1

echo "======================================"
echo "       SELBU MARKET DIAGNOSTICS"
echo "======================================"
echo "Date: $(date)"
echo ""

echo "1. SYSTEM INFORMATION"
echo "Node: $(node -v 2>&1)"
echo "NPM: $(npm -v 2>&1)"
echo ""

echo "2. REQUIRED FILES"
for file in \
  package.json \
  next.config.ts \
  .env.local \
  src/app/layout.tsx \
  src/app/page.tsx \
  src/lib/supabase.ts \
  src/lib/supabase-server.ts \
  src/app/api/ai/chat/route.ts \
  src/components/ai/SELBUChat.tsx
do
  if [ -f "$file" ]; then
    echo "[OK] $file"
  else
    echo "[MISSING] $file"
  fi
done
echo ""

echo "3. ENVIRONMENT VARIABLES"
if [ -f .env.local ]; then
  for key in NEXT_PUBLIC_SUPABASE_URL NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY OPENAI_API_KEY OPENAI_MODEL
  do
    if grep -qE "^${key}=.+" .env.local; then
      echo "[OK] $key is configured"
    else
      echo "[MISSING] $key"
    fi
  done
else
  echo "[MISSING] .env.local"
fi
echo ""

echo "4. REQUIRED DEPENDENCIES"
npm ls next react react-dom typescript @supabase/ssr @supabase/supabase-js openai lucide-react --depth=0 2>&1
echo ""

echo "5. TYPESCRIPT CHECK"
npx tsc --noEmit
TS_STATUS=$?
if [ $TS_STATUS -eq 0 ]; then
  echo "[OK] TypeScript passed"
else
  echo "[ERROR] TypeScript failed: exit $TS_STATUS"
fi
echo ""

echo "6. NEXT.JS PRODUCTION BUILD"
npm run build
BUILD_STATUS=$?
if [ $BUILD_STATUS -eq 0 ]; then
  echo "[OK] Next.js build passed"
else
  echo "[ERROR] Next.js build failed: exit $BUILD_STATUS"
fi
echo ""

echo "7. PORT 3000 CHECK"
node -e '
const net = require("net");
const server = net.createServer();
server.once("error", e => {
  console.log("[BUSY/ERROR] Port 3000:", e.message);
});
server.once("listening", () => {
  console.log("[OK] Port 3000 is available");
  server.close();
});
server.listen(3000, "127.0.0.1");
'
echo ""

echo "======================================"
echo "DIAGNOSTICS COMPLETED"
echo "Report saved to: $LOG"
echo "======================================"
