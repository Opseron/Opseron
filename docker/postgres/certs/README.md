# Postgres TLS (dev) — docker/postgres/certs/

Server-side TLS for the local `postgres` service. **Development only.**

| File | Purpose |
|---|---|
| `root.crt` | Self-signed dev root CA certificate (public) |
| `root.key` | Dev root CA private key — **never commit, never deploy** |
| `server.crt` | Postgres server certificate (`CN=postgres`, SAN `DNS:postgres`, `IP:127.0.0.1`) |
| `server.key` | Postgres server private key — **never commit, never deploy** |

Both `.key` files are gitignored (`docker/postgres/certs/*.key`).

## How TLS is enabled

- `docker-compose.yml` mounts this directory at `/etc/postgresql-custom/certs:ro`
  and runs a root-only entrypoint wrapper that `chown`s the files to
  `postgres:postgres` and `chmod 600 server.key` before starting Postgres
  (bind-mounted Windows/host files keep host ownership).
- `docker/postgres/postgresql.conf` sets `ssl = on`,
  `ssl_cert_file/ssl_key_file/ssl_ca_file`, `ssl_min_protocol_version = 'TLSv1.2'`.
- Clients use `DB_SSL_MODE=verify-full` + the CA cert in production.

## Regenerating (dev)

```bash
# From this directory:
openssl req -x509 -newkey rsa:3072 -nodes -keyout root.key -out root.crt \
  -days 3650 -subj "/CN=Opseron Dev Root CA" \
  -addext "basicConstraints=critical,CA:TRUE" \
  -addext "keyUsage=critical,keyCertSign,cRLSign"

openssl req -newkey rsa:2048 -nodes -keyout server.key -out server.csr -subj "/CN=postgres"
# san.txt:  subjectAltName=DNS:postgres,IP:127.0.0.1
#           extendedKeyUsage=serverAuth
#           keyUsage=digitalSignature,keyEncipherment
openssl x509 -req -in server.csr -CA root.crt -CAkey root.key -CAcreateserial \
  -out server.crt -days 825 -extfile san.txt
rm server.csr root.srl san.txt
chmod 600 root.key server.key
# Verify:
openssl verify -CAfile root.crt server.crt
```

## Production

Never use these self-signed certs in production. Provision certificates from a
real CA (Let's Encrypt / internal PKI) and replace `server.crt`/`server.key`
via secrets management (SOPS / vault), keeping the same file paths so
`postgresql.conf` needs no changes. Rotate the CA (`root.crt`) on a schedule.
