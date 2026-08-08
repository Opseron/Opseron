#!/usr/bin/env bash
set -euo pipefail

# =============================================================================
# Opseron Database Restore Helper
# Lists available backups and restores the vadflow database from a chosen dump.
# Drops and recreates the target database before restoring.
# =============================================================================

# --- Configuration ------------------------------------------------------------
PG_HOST="${PG_HOST:-localhost}"
PG_PORT="${PG_PORT:-5432}"
PG_USER="${PG_USER:-postgres}"
PG_PASSWORD="${PG_PASSWORD:-postgres}"
PG_DB="${PG_DB:-vadflow}"

BACKUP_DIR="${BACKUP_DIR:-/mnt/backup}"
BACKUP_ENCRYPTION_PASSWORD="${BACKUP_ENCRYPTION_PASSWORD:-}"
LOG_FILE="${BACKUP_DIR}/backup.log"
PARALLEL_JOBS="${PARALLEL_JOBS:-4}"

# --- Helpers -----------------------------------------------------------------
info()  { echo "$(date '+%Y-%m-%d %H:%M:%S') INFO  $*" | tee -a "$LOG_FILE"; }
error() { echo "$(date '+%Y-%m-%d %H:%M:%S') ERROR $*" | tee -a "$LOG_FILE" >&2; }
die()   { error "$*"; exit 1; }

confirm() {
  echo ""
  echo "!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!"
  echo "!!  DESTRUCTIVE ACTION — ALL DATA IN ${PG_DB} WILL BE LOST  !!"
  echo "!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!"
  echo ""
  read -r -p "Are you absolutely sure? Type the database name (${PG_DB}) to confirm: " CONFIRM
  if [ "$CONFIRM" != "${PG_DB}" ]; then
    die "Confirmation failed — aborting."
  fi
}

# --- Pre-flight checks -------------------------------------------------------
command -v pg_restore >/dev/null 2>&1 || die "pg_restore not found"
command -v psql >/dev/null 2>&1 || die "psql not found"
export PGPASSWORD="$PG_PASSWORD"

# --- List backups ------------------------------------------------------------
list_backups() {
  echo ""
  echo "=== Available daily backups ==="
  find "${BACKUP_DIR}/daily" -name 'vadflow-*.dump.gz*' -type f 2>/dev/null | sort -r || echo "(none found)"
  echo ""
  echo "=== Available WAL archives ==="
  find "${BACKUP_DIR}/wal" -name 'wal-*.tar.gz' -type f 2>/dev/null | sort -r || echo "(none found)"
  echo ""
}

# --- Restore a specific dump -------------------------------------------------
restore_dump() {
  local DUMP_FILE="$1"
  local FILE_SIZE
  FILE_SIZE=$(stat -c%s "$DUMP_FILE" 2>/dev/null || stat -f%z "$DUMP_FILE" 2>/dev/null)

  info "Preparing to restore from: ${DUMP_FILE} (${FILE_SIZE} bytes)"
  confirm

  # Drop & recreate the database (terminate existing connections first)
  info "Terminating connections to ${PG_DB}..."
  psql -h "$PG_HOST" -p "$PG_PORT" -U "$PG_USER" -d postgres -c \
    "SELECT pg_terminate_backend(pg_stat_activity.pid)
     FROM pg_stat_activity
     WHERE pg_stat_activity.datname = '${PG_DB}'
       AND pid <> pg_backend_pid();" 2>/dev/null || true

  info "Dropping database ${PG_DB}..."
  psql -h "$PG_HOST" -p "$PG_PORT" -U "$PG_USER" -d postgres -c "DROP DATABASE IF EXISTS ${PG_DB};"

  info "Recreating database ${PG_DB}..."
  psql -h "$PG_HOST" -p "$PG_PORT" -U "$PG_USER" -d postgres -c "CREATE DATABASE ${PG_DB};"

  # Decompress and restore
  info "Restoring backup with pg_restore (${PARALLEL_JOBS} jobs)..."
  if [[ "$DUMP_FILE" == *.gpg ]]; then
    if [ -z "$BACKUP_ENCRYPTION_PASSWORD" ]; then
      die "BACKUP_ENCRYPTION_PASSWORD is required to decrypt ${DUMP_FILE}"
    fi
    info "Decrypting with GPG (AES-256 symmetric)..."
    gpg --batch --passphrase "$BACKUP_ENCRYPTION_PASSWORD" --decrypt "$DUMP_FILE" | gunzip -c | pg_restore \
      -h "$PG_HOST" \
      -p "$PG_PORT" \
      -U "$PG_USER" \
      -d "$PG_DB" \
      --clean \
      --if-exists \
      --jobs="$PARALLEL_JOBS" \
      --verbose
  elif [[ "$DUMP_FILE" == *.gz ]]; then
    gunzip -c "$DUMP_FILE" | pg_restore \
      -h "$PG_HOST" \
      -p "$PG_PORT" \
      -U "$PG_USER" \
      -d "$PG_DB" \
      --clean \
      --if-exists \
      --jobs="$PARALLEL_JOBS" \
      --verbose
  else
    pg_restore \
      -h "$PG_HOST" \
      -p "$PG_PORT" \
      -U "$PG_USER" \
      -d "$PG_DB" \
      --clean \
      --if-exists \
      --jobs="$PARALLEL_JOBS" \
      --verbose \
      "$DUMP_FILE"
  fi

  info "Restore completed successfully from: ${DUMP_FILE}"
  logger -t opseron-restore "Restore completed from: ${DUMP_FILE}"
}

# --- Find the latest backup --------------------------------------------------
find_latest() {
  LATEST=$(find "${BACKUP_DIR}/daily" -name 'vadflow-*.dump.gz*' -type f 2>/dev/null | sort -r | head -1)
  if [ -z "$LATEST" ]; then
    die "No daily backups found in ${BACKUP_DIR}/daily/"
  fi
  echo "$LATEST"
}

# --- Find backup by date -----------------------------------------------------
find_by_date() {
  local DATE_FILTER="$1"
  MATCHES=$(find "${BACKUP_DIR}/daily" -name "vadflow-${DATE_FILTER}*.dump.gz*" -type f 2>/dev/null | sort -r)
  if [ -z "$MATCHES" ]; then
    die "No backups found matching date ${DATE_FILTER}"
  fi
  echo "$MATCHES" | head -1
}

# --- Main --------------------------------------------------------------------
main() {
  if [ $# -eq 0 ]; then
    list_backups
    echo ""
    echo "Usage:"
    echo "  $0                    — list available backups"
    echo "  $0 latest             — restore the most recent backup"
    echo "  $0 YYYYMMDD           — restore the latest backup from a date"
    echo "  $0 /path/to/file.dump — restore a specific dump file"
    echo ""
    exit 0
  fi

  case "$1" in
    latest)
      DUMP_TO_RESTORE=$(find_latest)
      ;;
    [0-9][0-9][0-9][0-9][0-9][0-9][0-9][0-9])
      DUMP_TO_RESTORE=$(find_by_date "$1")
      ;;
    *)
      if [ -f "$1" ]; then
        DUMP_TO_RESTORE="$1"
      else
        die "Unknown argument or file not found: $1"
      fi
      ;;
  esac

  restore_dump "$DUMP_TO_RESTORE"
}

main "$@"
