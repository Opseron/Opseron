# Opseron Database Backups

Multi-tier backup strategy for the vadflow Postgres database running in Docker.

## Backup Strategy

| Type      | Frequency | Retention | Location                        |
|-----------|-----------|-----------|---------------------------------|
| Daily     | Daily     | 14 days   | `/mnt/backup/daily/` + S3       |
| WAL       | Hourly    | 48 hours  | `/mnt/backup/wal/`   + S3       |

- Daily backups use `pg_dump -Fc` (custom compressed format).
- WAL archives use `pg_basebackup -X stream` (tar + gzip).
- All backups sync to Oracle Object Storage (S3-compatible) via `aws s3 sync`.
- Local files older than retention are pruned automatically.

## Configuration

All scripts read from environment variables (or a `.env` file):

```
PG_HOST=localhost
PG_PORT=5432
PG_USER=postgres
PG_PASSWORD=postgres
PG_DB=vadflow
BACKUP_DIR=/mnt/backup
RETENTION_DAYS=14
S3_ENDPOINT=https://<namespace>.compat.objectstorage.<region>.oraclecloud.com
S3_BUCKET=opseron-backups
DRY_RUN=false          # set to "true" to log actions without executing
```

S3 credentials must be available to the AWS CLI (`aws configure` or
`AWS_ACCESS_KEY_ID` / `AWS_SECRET_ACCESS_KEY` env vars).

## Cron Setup (on the host)

```cron
# Daily backup at 02:00 UTC
0 2 * * * root /opt/opseron/docker/backup/backup.sh

# WAL archive every hour
0 * * * * root /opt/opseron/docker/backup/archive-wal.sh
```

Place these in `/etc/cron.d/opseron-backup` or use `crontab -e`.

The scripts log to both `/mnt/backup/backup.log` and syslog (check with
`journalctl -t opseron-backup` or `-t opseron-wal`).

## Restoring

```bash
# List available backups
./restore.sh

# Restore the latest backup (WILL DELETE EXISTING DATA)
./restore.sh latest

# Restore a specific day
./restore.sh 20250719

# Restore a specific file
./restore.sh /mnt/backup/daily/vadflow-20250719-020000.dump.gz
```

The script will:
1. Terminate active connections to the `vadflow` database.
2. Drop and recreate the database.
3. Restore using `pg_restore --clean --if-exists --jobs=4`.
4. Prompt for confirmation (type the database name) before proceeding.

## Restore with Docker

If restoring to a local Docker Postgres:

```bash
cd /opt/opseron
docker compose exec -T db ./docker/backup/restore.sh latest
```

Or run directly on the host if `pg_restore` and `psql` are installed there.
