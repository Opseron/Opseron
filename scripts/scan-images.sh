#!/bin/bash
# Run Trivy image scan on all Opseron service images
set -euo pipefail

IMAGES=(
  "opseron/api-gateway:latest"
  "opseron/auth-service:latest"
  "opseron/sales-svc:latest"
  "opseron/platform-svc:latest"
  "opseron/shell:latest"
  "opseron/nginx:latest"
)

for image in "${IMAGES[@]}"; do
  echo "Scanning $image..."
  trivy image --config .trivy.yaml "$image" || true
done

echo "Scan complete."
