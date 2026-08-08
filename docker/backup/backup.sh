#!/usr/bin/env bash
set -euo pipefail

# =============================================================================
# Opseron Daily Database Backup
# Dumps the vadflow Postgres database, syncs to S3, rotates local files.
# =============================================================================

# --- Configuration (overridable via environment) -----------------------------
PG_HOST="${PG_HOST:-localhost}"
PG_PORT="${PG_PORT:-5432}"
PG_USER="${PG_USER:-postgres}"
PG_PASSWORD="${PG_PASSWORD:-postgres}"
PG_DB="${PG_DB:-vadflow}"

BACKUP_DIR="${BACKUP_DIR:-/mnt/backup}"
RETENTION_DAYS="${RETENTION_DAYS:-14}"

S3_ENDPOINT="${S3_ENDPOINT:-}"
S3_BUCKET="${S3_BUCKET:-}"
BACKUP_ENCRYPTION_PASSWORD="${BACKUP_ENCRYPTION_PASSWORD:-}"
# Explicit opt-out for non-production environments only. When unset, uploading
# an unencrypted backup is an ERROR (customer data must be encrypted at rest).
BACKUP_ALLOW_PLAINTEXT="${BACKUP_ALLOW_PLAINTEXT:-false}"

DRY_RUN="${DRY_RUN:-false}"

# --- Derived paths -----------------------------------------------------------
TIMESTAMP=$(date +'%Y%m%d-%H%M%S')
DUMP_NAME="vadflow-${TIMESTAMP}.dump"
DUMP_PATH="${BACKUP_DIR}/daily/${DUMP_NAME}"
COMPRESSED_PATH="${DUMP_PATH}.gz"
ENCRYPTED_PATH="${COMPRESSED_PATH}.gpg"
LOG_FILE="${BACKUP_DIR}/backup.log"

# --- Helpers -----------------------------------------------------------------
info()  { echo "$(date '+%Y-%m-%d %H:%M:%S') INFO  $*" | tee -a "$LOG_FILE"; }
error() { echo "$(date '+%Y-%m-%d %H:%M:%S') ERROR $*" | tee -a "$LOG_FILE" >&2; }
dry()   {
  if [ "$DRY_RUN" = "true" ]; then
    info "[DRY-RUN] Would run: $*"
    return 0
  fi
  "$@"
}

cleanup_on_fail() {
  error "Backup failed — cleaning up partial artifacts."
  rm -f "$DUMP_PATH" "$COMPRESSED_PATH" "$ENCRYPTED_PATH"
  exit 1
}

# --- Pre-flight checks -------------------------------------------------------
mkdir -p "${BACKUP_DIR}/daily"
command -v pg_dump >/dev/null 2>&1 || { error "pg_dump not found — is postgres-client installed?"; exit 1; }

# --- Step 1: pg_dump (custom / compressed format) ----------------------------
info "Starting daily backup of ${PG_DB} on ${PG_HOST}:${PG_PORT}"

export PGPASSWORD="$PG_PASSWORD"

if ! dry pg_dump \
  -h "$PG_HOST" \
  -p "$PG_PORT" \
  -U "$PG_USER" \
  -d "$PG_DB" \
  -Fc \
  -f "$DUMP_PATH"; then
  cleanup_on_fail
fi
info "pg_dump complete: $(stat -c%s "$DUMP_PATH" 2>/dev/null || stat -f%z "$DUMP_PATH" 2>/dev/null) bytes"

# --- Step 2: gzip compression (level 9) --------------------------------------
info "Compressing with gzip -9"
if ! dry gzip -9 -f "$DUMP_PATH"; then
  cleanup_on_fail
fi
info "Compressed: $(stat -c%s "$COMPRESSED_PATH" 2>/dev/null || stat -f%z "$COMPRESSED_PATH" 2>/dev/null) bytes"

# --- Step 3: GPG encryption (symmetric AES-256) -------------------------------
if [ -n "$BACKUP_ENCRYPTION_PASSWORD" ]; then
  info "Encrypting with GPG (AES-256 symmetric)..."
  if ! dry gpg --batch --passphrase "$BACKUP_ENCRYPTION_PASSWORD" --symmetric --cipher-algo AES256 -o "$ENCRYPTED_PATH" "$COMPRESSED_PATH"; then
    cleanup_on_fail
  fi
  info "Encrypted: $(stat -c%s "$ENCRYPTED_PATH" 2>/dev/null || stat -f%z "$ENCRYPTED_PATH" 2>/dev/null) bytes"
  UPLOAD_PATTERN="*.dump.gz.gpg"
  FINAL_BACKUP="$ENCRYPTED_PATH"
else
  warn "BACKUP_ENCRYPTION_PASSWORD not set — skipping GPG encryption. Uploads will be refused unless BACKUP_ALLOW_PLAINTEXT=true."
  UPLOAD_PATTERN="*.dump.gz"
  FINAL_BACKUP="$COMPRESSED_PATH"
fi

# --- Step 4: Sync to S3-compatible storage ------------------------------------
S3_TARGET="s3://${S3_BUCKET}/backups/daily/"

if [ -n "$S3_ENDPOINT" ] && [ -n "$S3_BUCKET" ]; then
  # Security gate: never upload plaintext backups unless explicitly opted out.
  if [ -z "$BACKUP_ENCRYPTION_PASSWORD" ]; then
    if [ "$BACKUP_ALLOW_PLAINTEXT" = "true" ]; then
      warn "BACKUP_ENCRYPTION_PASSWORD is unset and BACKUP_ALLOW_PLAINTEXT=true — uploading an UNENCRYPTED backup (non-production override)."
    else
      error "Refusing to upload: BACKUP_ENCRYPTION_PASSWORD is required for S3 uploads (encrypt backups at rest). Set it in the environment, or set BACKUP_ALLOW_PLAINTEXT=true ONLY in non-production environments."
      exit 1
    fi
  fi
  if command -v aws &>/dev/null; then
    info "Syncing to S3 via aws-cli: ${S3_TARGET}"
    dry aws s3 sync "${BACKUP_DIR}/daily/" "$S3_TARGET" \
      --endpoint-url "$S3_ENDPOINT" \
      --no-progress \
      --exclude "*" \
      --include "$UPLOAD_PATTERN"
  elif command -v rclone &>/dev/null; then
    info "Syncing to S3 via rclone"
    dry rclone copy "${BACKUP_DIR}/daily/" ":s3,env_auth=false,endpoint=${S3_ENDPOINT}:/${S3_BUCKET}/backups/daily/" \
      --include "$UPLOAD_PATTERN" \
      --progress
  else
    error "Neither aws-cli nor rclone found — cannot sync to S3. Backup remains local."
    cleanup_on_fail
  fi
else
  info "S3_ENDPOINT or S3_BUCKET not set — skipping S3 sync."
fi

# --- Step 5: Rotate local files older than RETENTION_DAYS ---------------------
info "Removing local daily backups older than ${RETENTION_DAYS} days"
dry find "${BACKUP_DIR}/daily" -name 'vadflow-*.dump.gz*' -type f -mtime "+${RETENTION_DAYS}" -delete

# --- Done ---------------------------------------------------------------------
info "Daily backup completed successfully: ${FINAL_BACKUP}"
logger -t opseron-backup "Daily backup completed: ${FINAL_BACKUP}"
