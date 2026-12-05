#!/usr/bin/env bash
set -o pipefail

LOG="selbu-diagnostic-report.txt"
exec > >(tee "$LOG") 2>&1

echo "======================================"
echo "       SELBU MARKET DIAGNOSTICS"
echo "======================================"
echo "Date: $(date)"
echo "Node: $(node -v 2>&1)"
echo "NPM: $(npm -v 2>&1)"
echo ""

echo "1. REQUIRED FILES"
for file in \
  package.json \
  package-lock.json \
  next.config.ts \
  .env.local \
  src/app/layout.tsx \
  src/app/page.tsx \
  src/lib/supabase.ts \
  src/lib/supabase-server.ts \
  src/app/api/ai/chat/route.ts
do
  if [ -f "$file" ]; then echo "[OK] $file"; else echo "[MISSING] $file"; fi
done
echo ""

echo "2. ENVIRONMENT VARIABLE PRESENCE (values are never printed)"
if [ -f .env.local ]; then
  for key in NEXT_PUBLIC_SUPABASE_URL NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY GROQ_API_KEY GROQ_MODEL
  do
    if grep -qE "^\${key}=.+" .env.local; then echo "[OK] $key is configured"; else echo "[MISSING] $key"; fi
  done
else
  echo "[MISSING] .env.local"
fi
echo ""

echo "3. DEPENDENCIES"
npm ls next react react-dom typescript @supabase/ssr @supabase/supabase-js openai lucide-react --depth=0
DEPS_STATUS=$?
echo ""

echo "4. ESLINT"
npm run lint
LINT_STATUS=$?
echo ""

echo "5. TYPESCRIPT"
npx tsc --noEmit
TS_STATUS=$?
echo ""

echo "6. NEXT.JS PRODUCTION BUILD"
npm run build
BUILD_STATUS=$?
echo ""

echo "7. PORT 3000 CHECK"
node -e '
const net = require("net");
const server = net.createServer();
server.once("error", e => { console.log("[BUSY/ERROR] Port 3000:", e.message); process.exitCode = 1; });
server.once("listening", () => { console.log("[OK] Port 3000 is available"); server.close(); });
server.listen(3000, "127.0.0.1");
'
PORT_STATUS=$?
echo ""

echo "======================================"
echo "FINAL DIAGNOSTIC SUMMARY"
echo "Dependencies: $DEPS_STATUS"
echo "ESLint: $LINT_STATUS"
echo "TypeScript: $TS_STATUS"
echo "Build: $BUILD_STATUS"
echo "Port check: $PORT_STATUS"
echo "Report saved to: $LOG"
echo "======================================"

if [ "$DEPS_STATUS" -ne 0 ] || [ "$LINT_STATUS" -ne 0 ] || [ "$TS_STATUS" -ne 0 ] || [ "$BUILD_STATUS" -ne 0 ]; then
  exit 1
fi
