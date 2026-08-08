# Opseron Infrastructure

## Production Environment

| Property | Value |
|----------|-------|
| **Cloud** | Oracle Cloud Infrastructure (OCI) |
| **Region** | `af-casablanca-1` — Casablanca, Morocco |
| **Shape** | `VM.Standard.A1.Flex` — ARM Ampere A1 |
| **Resources** | 4 OCPU / 24 GB RAM |
| **OS** | Ubuntu 24.04 aarch64 |
| **Public IP** | Configured via `DEPLOY_HOST` (not committed) |
| **SSH User** | `ubuntu` |
| **SSH Key** | Configured via `DEPLOY_SSH_KEY` (not committed) |
| **Domain** | `opseron.com` |

```bash
# SSH into the server (set DEPLOY_HOST/DEPLOY_SSH_KEY in your env)
ssh -i ~/.ssh/$DEPLOY_SSH_KEY $DEPLOY_USER@$DEPLOY_HOST
```

---

## Current Setup: Oracle Cloud + Docker Compose

**Server:** Oracle Cloud VM (ARM or x86)
**Database:** PostgreSQL (self-hosted on same VM or separate VM)
**Domain:** Your custom domain with DNS pointing to Oracle VM public IP
**TLS:** Let's Encrypt via Caddy or Nginx

---

## Option A — Docker Compose (current, recommended for now)

**Cost:** Free (Oracle Always Free tier) | **Setup:** 1 hour | **HA:** No

### Prerequisites
- Oracle Cloud VM: Ubuntu 22.04, min 4 vCPU / 24 GB RAM (ARM Ampere A1 free tier)
- Domain DNS A record pointing to your VM's public IP
- Docker + Docker Compose installed

### Steps

```bash
# 1. SSH into your Oracle VM (set DEPLOY_HOST/DEPLOY_SSH_KEY in your env)
ssh -i ~/.ssh/$DEPLOY_SSH_KEY $DEPLOY_USER@$DEPLOY_HOST

# 2. Install Docker
curl -fsSL https://get.docker.com | sh
sudo usermod -aG docker $USER && newgrp docker

# 3. Clone the repo
git clone https://github.com/your-org/opseron.git
cd opseron

# 4. Configure environment
cp .env.example .env
# Edit .env — set DATABASE_URL, JWT secrets, domain, etc.

# 5. Start everything
docker compose up -d

# 6. Run DB migrations
docker compose exec auth-service pnpm run db:push
# Repeat for each service or use: pnpm run db:push:all
```

### Domain + TLS with Caddy (recommended)

```bash
# Install Caddy
sudo apt install -y debian-keyring debian-archive-keyring apt-transport-https
curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/gpg.key' | sudo gpg --dearmor -o /usr/share/keyrings/caddy-stable-archive-keyring.gpg
curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/debian.deb.txt' | sudo tee /etc/apt/sources.list.d/caddy-stable.list
sudo apt update && sudo apt install caddy
```

Create `/etc/caddy/Caddyfile`:
```
opseron.com {
    reverse_proxy localhost:8080
}

api.opseron.com {
    reverse_proxy localhost:3000
}
```

```bash
sudo systemctl enable --now caddy
```

Caddy automatically provisions and renews Let's Encrypt TLS certificates.

### Oracle Cloud firewall rules

Open these ports in your Oracle Cloud Security List:
- `22` — SSH
- `80` — HTTP (Caddy redirect)
- `443` — HTTPS
- `8080` — Frontend (if not using Caddy)
- `3000` — API Gateway (if not using Caddy)

Also open in the VM's OS firewall:
```bash
sudo iptables -I INPUT -p tcp --dport 80 -j ACCEPT
sudo iptables -I INPUT -p tcp --dport 443 -j ACCEPT
sudo iptables -I INPUT -p tcp --dport 8080 -j ACCEPT
sudo iptables -I INPUT -p tcp --dport 3000 -j ACCEPT
sudo netfilter-persistent save
```

---

## Option B — k3s on Oracle Cloud (upgrade path, recommended next step)

**Cost:** Free (Oracle Always Free) | **Setup:** 2 hours | **HA:** Partial

This is the recommended upgrade when you need rolling deploys and better resource isolation. k3s is lightweight Kubernetes that runs comfortably on Oracle's free ARM VMs.

### Steps

```bash
# On your Oracle VM (set DEPLOY_HOST in your env):
export OPSERON_DOMAIN=opseron.com
export EMAIL=admin@opseron.com
bash infra/k3s/setup.sh
```

Then deploy with Helm:
```bash
helm upgrade --install opseron ./infra/helm/revocharts \
  -f infra/helm/revocharts/values-production.yaml \
  --namespace opseron --create-namespace \
  --set ingress.host=opseron.com \
  --set ingress.tls.enabled=true
```

---

## Option C — Managed Kubernetes (future, when scaling)

When you outgrow a single VM, consider:
- **Oracle OKE** (Oracle Kubernetes Engine) — free control plane, pay for nodes
- **DigitalOcean DOKS** — simple, $12/node/mo
- **Hetzner K3s** — cheapest managed-like option (~€5/node/mo)

The Terraform in `infra/terraform/` targets DigitalOcean. For Oracle OKE, use the OCI Terraform provider.

---

## GitHub Secrets needed for CI/CD

| Secret | Value / Description |
|--------|---------------------|
| `DOCKER_REGISTRY` | e.g. `ghcr.io/init-abdellm` |
| `DOCKER_USERNAME` | GitHub username or registry user |
| `DOCKER_PASSWORD` | GitHub PAT or registry password |
| `SSH_HOST` | Deployment host (set as a GitHub secret, e.g. `DEPLOY_HOST`) |
| `SSH_USER` | SSH username (e.g. `ubuntu`) |
| `SSH_PRIVATE_KEY` | Contents of your private key (set as a GitHub secret, never committed) |
| `DATABASE_URL` | PostgreSQL connection string |
| `JWT_SECRET` | `openssl rand -hex 32` |

---

## Decision Guide

| Situation | Recommendation |
|-----------|---------------|
| < 100 users, 1 VM | Docker Compose |
| 100–1000 users, 1 VM | Docker Compose + Caddy |
| Need zero-downtime deploys | k3s on Oracle |
| > 1000 users, need HA | Oracle OKE or DOKS |
| Team has DevOps capacity | Full K8s |
