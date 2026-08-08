#!/bin/bash
# =============================================================================
# Opseron Production Setup — Oracle Cloud VM
# Run this ONCE on the server after deploying the code.
# IP: <deployment host>  |  Domain: opseron.com (Cloudflare)
# =============================================================================
set -e

DOMAIN="opseron.com"
EMAIL="info@opseron.com"

echo "==> [1/4] Opening firewall ports (Oracle iptables)"
# Oracle Cloud uses iptables by default — open 80 and 443
sudo iptables -I INPUT 6 -m state --state NEW -p tcp --dport 80 -j ACCEPT
sudo iptables -I INPUT 6 -m state --state NEW -p tcp --dport 443 -j ACCEPT
sudo netfilter-persistent save

echo "==> [2/4] Installing Certbot"
sudo apt-get update -y
sudo apt-get install -y certbot

echo "==> [3/4] Issuing wildcard SSL certificate via DNS challenge"
echo ""
echo "  Certbot will ask you to add a TXT record to Cloudflare."
echo "  Go to Cloudflare DNS and add:"
echo "    Type: TXT"
echo "    Name: _acme-challenge.${DOMAIN}"
echo "    Value: (shown by certbot)"
echo "  Then press Enter to continue."
echo ""
sudo certbot certonly \
  --manual \
  --preferred-challenges dns \
  --agree-tos \
  --email "$EMAIL" \
  -d "*.${DOMAIN}" \
  -d "${DOMAIN}"

echo "==> [4/4] Setting up auto-renewal"
(sudo crontab -l 2>/dev/null; echo "0 3 * * * certbot renew --quiet && docker compose -f /opt/opseron/docker-compose.yml restart subdomain-proxy") | sudo crontab -

echo ""
echo "==> Done! Now run: docker compose up -d --build"
