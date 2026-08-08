# Opseron Helm Chart (revocharts)

Deploys all Opseron services to k3s / Kubernetes: Deployments, Services (ClusterIP),
Ingress, ConfigMaps, Secrets, HPAs, plus bundled Redis and monitoring
(prometheus-config, grafana-dashboards) and the loki-stack chart for logs.

```bash
helm upgrade --install opseron . \
  -f values-production.yaml \
  --namespace opseron
```

## Secrets — SOPS-encrypted values files (recommended)

`templates/secret.yaml` renders Kubernetes `Secret` resources from
`.Values.secrets.*` (`databaseUrl`, `jwtSecret`, `s3AccessKeyId`,
`s3SecretAccessKey`, `smtpPass`, `apiKey`, `redisUrl`), base64-encoded via
`b64enc`. Never commit real values in `values.yaml` — the defaults are empty
strings and render empty Secrets.

For production, keep the real values in a **SOPS-encrypted values file** that
is committed but unreadable without the age key:

```bash
# 1. Create values-prod.yaml (plaintext) with the real .Values.secrets.*
#    (copy the secrets block from values.yaml and fill the values).

# 2. Encrypt with the project age key (see docs/secrets-management.md):
sops --encrypt values-prod.yaml > values-prod.sops.yaml
#    or via Docker: docker run --rm -v "$PWD:/work" -w /work \
#      -e SOPS_AGE_KEY_FILE=/work/secrets/age-key.txt \
#      getsops/sops:latest --encrypt values-prod.yaml > values-prod.sops.yaml

# 3. Decrypt at deploy time in CI (age key is a CI secret, never in git):
sops --decrypt values-prod.sops.yaml > values-prod.yaml
helm upgrade --install opseron . -f values-prod.yaml --namespace opseron
```

Rules:

- Never commit `values-prod.yaml` (plaintext) — it matches the gitignore
  pattern `values-secrets*.yaml` / `*.secret.yaml`; use `values-prod.sops.yaml`.
- Never commit the age private key (`secrets/age-key.txt`).
- The `b64enc` fallback still works if you prefer to manage Secret values by
  hand — base64-encode them offline and keep the file out of git.
- `tests/helm.test.ts` (repo root `tests/`) verifies Secret rendering:
  non-empty values must be valid base64 and round-trip; empty defaults must
  produce no data keys. Keep that contract when editing `templates/secret.yaml`.

## Monitoring

- `templates/monitoring/prometheus-config.yaml` — Prometheus scrape config
  (kubernetes_sd_configs, pod role, `prometheus.io/scrape` annotations).
- Every service Deployment is annotated `prometheus.io/scrape: "true"` +
  `prometheus.io/port` + `prometheus.io/path: "/metrics"`.
- Compose deployments use `docker/prometheus/` instead (see docker-compose.yml).
