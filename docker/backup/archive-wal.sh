#!/usr/bin/env bash
set -euo pipefail

# =============================================================================
# Opseron WAL Archive (Hourly)
# Captures WAL via pg_basebackup and syncs to S3. Retains 48 h locally.
# =============================================================================

# --- Configuration (overridable via environment) -----------------------------
PG_HOST="${PG_HOST:-localhost}"
PG_PORT="${PG_PORT:-5432}"
PG_USER="${PG_USER:-postgres}"
PG_PASSWORD="${PG_PASSWORD:-postgres}"

BACKUP_DIR="${BACKUP_DIR:-/mnt/backup}"
WAL_RETENTION_HOURS="${WAL_RETENTION_HOURS:-48}"

S3_ENDPOINT="${S3_ENDPOINT:-}"
S3_BUCKET="${S3_BUCKET:-}"

DRY_RUN="${DRY_RUN:-false}"

# --- Derived paths -----------------------------------------------------------
TIMESTAMP=$(date +'%Y%m%d-%H%M%S')
WAL_DIR="${BACKUP_DIR}/wal/${TIMESTAMP}"
ARCHIVE_NAME="wal-${TIMESTAMP}.tar.gz"
ARCHIVE_PATH="${BACKUP_DIR}/wal/${ARCHIVE_NAME}"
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
  error "WAL archive failed — cleaning up."
  rm -rf "$WAL_DIR" "$ARCHIVE_PATH"
  exit 1
}

# --- Pre-flight checks -------------------------------------------------------
mkdir -p "${BACKUP_DIR}/wal"
command -v pg_basebackup >/dev/null 2>&1 || { error "pg_basebackup not found"; exit 1; }

export PGPASSWORD="$PG_PASSWORD"

# --- Step 1: pg_basebackup with WAL streaming --------------------------------
info "Starting WAL archive to ${WAL_DIR}"

if ! dry pg_basebackup \
  -h "$PG_HOST" \
  -p "$PG_PORT" \
  -U "$PG_USER" \
  -D "$WAL_DIR" \
  -X stream \
  -F tar \
  -z \
  -P \
  -l "opseron-wal-${TIMESTAMP}"; then
  cleanup_on_fail
fi
info "WAL archive complete"

# --- Step 2: Move the tar to a dated file ------------------------------------
if [ "$DRY_RUN" = "false" ]; then
  # pg_basebackup -Ft -z creates base.tar.gz inside WAL_DIR
  if [ -f "${WAL_DIR}/base.tar.gz" ]; then
    mv "${WAL_DIR}/base.tar.gz" "$ARCHIVE_PATH"
    rm -rf "$WAL_DIR"
    info "WAL archive packaged: ${ARCHIVE_PATH}"
  else
    # Fallback: tar the whole directory
    tar czf "$ARCHIVE_PATH" -C "$WAL_DIR" .
    rm -rf "$WAL_DIR"
    info "WAL directory archived: ${ARCHIVE_PATH}"
  fi
fi

# --- Step 3: Sync to S3 -------------------------------------------------------
S3_TARGET="s3://${S3_BUCKET}/backups/wal/"

if [ -n "$S3_ENDPOINT" ] && [ -n "$S3_BUCKET" ]; then
  if command -v aws &>/dev/null; then
    info "Syncing WAL to S3: ${S3_TARGET}"
    dry aws s3 cp "$ARCHIVE_PATH" "${S3_TARGET}${ARCHIVE_NAME}" \
      --endpoint-url "$S3_ENDPOINT" \
      --no-progress
  elif command -v rclone &>/dev/null; then
    info "Syncing WAL via rclone"
    dry rclone copy "$ARCHIVE_PATH" \
      ":s3,env_auth=false,endpoint=${S3_ENDPOINT}:/${S3_BUCKET}/backups/wal/" \
      --progress
  else
    error "Neither aws-cli nor rclone found — WAL remains local only."
    cleanup_on_fail
  fi
else
  info "S3 not configured — WAL remains local only."
fi

# --- Step 4: Retain only last N hours locally --------------------------------
info "Removing local WAL archives older than ${WAL_RETENTION_HOURS} hours"
dry find "${BACKUP_DIR}/wal" -name 'wal-*.tar.gz' -type f -mmin "+$((WAL_RETENTION_HOURS * 60))" -delete

# --- Done --------------------------------------------------------------------
info "WAL archive completed: ${ARCHIVE_NAME}"
logger -t opseron-wal "WAL archive completed: ${ARCHIVE_NAME}"
