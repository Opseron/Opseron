#!/bin/bash
# Opseron k3s setup for Oracle Cloud (Ubuntu 24.04 ARM)
# Instance: VM.Standard.A1.Flex — 4 OCPU / 24 GB RAM
# Region:   af-casablanca-1 (Casablanca, Morocco)
# Public IP: configured externally (DEPLOY_HOST) | Username: ubuntu
#
# Usage: OPSERON_DOMAIN=opseron.com EMAIL=admin@opseron.com bash infra/k3s/setup.sh

set -euo pipefail

OPSERON_DOMAIN="${OPSERON_DOMAIN:-opseron.com}"
EMAIL="${EMAIL:-admin@opseron.com}"

echo "==> Setting up Opseron on Oracle Cloud with k3s"
echo "    Domain: ${OPSERON_DOMAIN}"
echo "    Email:  ${EMAIL}"

# ── Oracle Cloud firewall (iptables) ─────────────────────────────────────────
echo "==> Opening required ports in OS firewall..."
sudo iptables -I INPUT -p tcp --dport 80 -j ACCEPT
sudo iptables -I INPUT -p tcp --dport 443 -j ACCEPT
sudo iptables -I INPUT -p tcp --dport 6443 -j ACCEPT   # k3s API
sudo iptables -I INPUT -p tcp --dport 8080 -j ACCEPT
sudo apt-get install -y iptables-persistent
sudo netfilter-persistent save

# ── k3s ──────────────────────────────────────────────────────────────────────
echo "==> Installing k3s..."
curl -sfL https://get.k3s.io | INSTALL_K3S_EXEC="server \
  --disable traefik \
  --write-kubeconfig-mode 644 \
  --tls-san $(curl -s ifconfig.me)" sh -

echo "==> Waiting for k3s to be ready..."
sleep 15
until kubectl get nodes 2>/dev/null | grep -q "Ready"; do
  echo "    Waiting..."
  sleep 3
done
echo "    k3s ready."

# ── Helm ──────────────────────────────────────────────────────────────────────
echo "==> Installing Helm..."
curl https://raw.githubusercontent.com/helm/helm/main/scripts/get-helm-3 | bash

# ── cert-manager (TLS via Let's Encrypt) ─────────────────────────────────────
echo "==> Installing cert-manager..."
kubectl apply -f https://github.com/cert-manager/cert-manager/releases/latest/download/cert-manager.yaml
kubectl wait --for=condition=available --timeout=180s deployment/cert-manager -n cert-manager
kubectl wait --for=condition=available --timeout=180s deployment/cert-manager-webhook -n cert-manager

cat <<EOF | kubectl apply -f -
apiVersion: cert-manager.io/v1
kind: ClusterIssuer
metadata:
  name: letsencrypt-prod
spec:
  acme:
    server: https://acme-v02.api.letsencrypt.org/directory
    email: ${EMAIL}
    privateKeySecretRef:
      name: letsencrypt-prod
    solvers:
      - http01:
          ingress:
            class: nginx
EOF

# ── NGINX Ingress ─────────────────────────────────────────────────────────────
echo "==> Installing nginx ingress..."
helm repo add ingress-nginx https://kubernetes.github.io/ingress-nginx
helm repo update
helm upgrade --install ingress-nginx ingress-nginx/ingress-nginx \
  --namespace ingress-nginx --create-namespace \
  --set controller.service.type=LoadBalancer \
  --set controller.service.externalTrafficPolicy=Local

# ── Namespace ─────────────────────────────────────────────────────────────────
kubectl create namespace opseron --dry-run=client -o yaml | kubectl apply -f -

# ── Print kubeconfig ──────────────────────────────────────────────────────────
SERVER_IP=$(curl -s ifconfig.me)
echo ""
echo "============================================================"
echo "  Setup complete!"
echo "============================================================"
echo ""
echo "  Server IP: ${SERVER_IP}"
echo ""
echo "  DNS: Point ${OPSERON_DOMAIN} A record → ${SERVER_IP}"
echo ""
echo "  KUBECONFIG (add as GitHub secret KUBECONFIG):"
echo "------------------------------------------------------------"
cat /etc/rancher/k3s/k3s.yaml | sed "s/127.0.0.1/${SERVER_IP}/g"
echo "------------------------------------------------------------"
echo ""
echo "  Next steps:"
echo "  1. Add DNS A record: ${OPSERON_DOMAIN} → ${SERVER_IP}"
echo "  2. Add kubeconfig above as GitHub secret KUBECONFIG"
echo "  3. Deploy: helm upgrade --install opseron ./infra/helm/revocharts \\"
echo "       -f infra/helm/revocharts/values-production.yaml \\"
echo "       --namespace opseron --create-namespace \\"
echo "       --set ingress.host=${OPSERON_DOMAIN} \\"
echo "       --set ingress.tls.enabled=true"
