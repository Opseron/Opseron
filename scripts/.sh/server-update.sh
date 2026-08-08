#!/bin/bash
set -e
cd /home/ubuntu/opseron

echo "=== Reset local changes (keep untracked) ==="
git checkout -- frontend/hr/src/widgets.ts 2>/dev/null || true

echo "=== Remove untracked new files that conflict ==="
rm -f frontend/shared/components/CrossModuleLink.tsx
rm -f frontend/shared/components/KpiStrip.tsx
rm -f frontend/shared/components/RecordDetailShell.tsx
rm -f frontend/shared/components/RelatedRecordList.tsx
rm -f frontend/shared/components/index.ts
rm -f frontend/shared/components/ModuleKpiCard.tsx

echo "=== Git Pull ==="
git pull origin main

echo "=== Git Log ==="
git log --oneline -3

echo "=== Docker Build (shell only, no-cache) ==="
docker compose build --no-cache shell 2>&1 | tee /home/ubuntu/build-shell-latest.log
echo "BUILD_EXIT:$?"

echo "=== Check for errors ==="
grep -E "ERROR|error during build|failed to solve|ERR_PNPM" /home/ubuntu/build-shell-latest.log | head -20 || echo "No errors found"
