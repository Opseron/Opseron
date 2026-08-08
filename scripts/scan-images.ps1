# Run Trivy image scan on all Opseron service images
$images = @(
  "opseron/api-gateway:latest",
  "opseron/auth-service:latest",
  "opseron/sales-svc:latest",
  "opseron/platform-svc:latest",
  "opseron/shell:latest",
  "opseron/nginx:latest"
)

foreach ($image in $images) {
  Write-Host "Scanning $image..."
  & trivy image --config .trivy.yaml $image
  Write-Host "---"
}

Write-Host "Scan complete."
