#!/usr/bin/env bash
# =============================================================================
# Opseron — CI Encrypt Secrets (.env → .env.sops)
# =============================================================================
#
# Encrypts .env → .env.sops using sops + age for safe git storage.
# Designed for CI/CD pipelines (GitHub Actions, GitLab CI, etc.).
#
# Usage:
#   ./scripts/ci-encrypt-secrets.sh            Encrypt .env → .env.sops
#   ./scripts/ci-encrypt-secrets.sh --check    Verify integrity without encrypting
#   ./scripts/ci-encrypt-secrets.sh --help     Show this help
#
# Prerequisites (set up in CI environment):
#   - sops, age, age-keygen installed
#   - Age secret key available at ./secrets/age-key.txt (project-local)
#        or at $AGE_KEY_FILE (default: ~/.config/sops/age/keys.txt)
#   - .sops.yaml in project root with the matching public key
#
# =============================================================================

set -euo pipefail

# ── Constants ───────────────────────────────────────────────────────────────
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROJECT_ROOT="$(cd "$SCRIPT_DIR/.." && pwd)"

ENV_FILE="$PROJECT_ROOT/.env"
ENCRYPTED_FILE="$PROJECT_ROOT/.env.sops"
SOPS_CONFIG="$PROJECT_ROOT/.sops.yaml"

# Prefer project-local key, fall back to user-level key
PROJECT_AGE_KEY="$PROJECT_ROOT/secrets/age-key.txt"
USER_AGE_KEY="$HOME/.config/sops/age/keys.txt"

# ── Color output ────────────────────────────────────────────────────────────
if [ -t 1 ]; then
  RED='\033[0;31m'; GREEN='\033[0;32m'; YELLOW='\033[0;33m'; BOLD='\033[1m'; NC='\033[0m'
else
  RED=''; GREEN=''; YELLOW=''; BOLD=''; NC=''
fi

# ── Helpers ─────────────────────────────────────────────────────────────────
info()    { echo -e "${GREEN}[INFO]${NC}  $*"; }
warn()    { echo -e "${YELLOW}[WARN]${NC}  $*"; }
error()   { echo -e "${RED}[ERROR]${NC} $*"; exit 1; }

usage() {
  cat <<EOF
${BOLD}Usage:${NC} $(basename "$0") [OPTIONS]

${BOLD}Options:${NC}
  --check        Verify .env.sops integrity without encrypting
  --help         Show this help

${BOLD}Examples:${NC}
  $(basename "$0")         Encrypt .env → .env.sops
  $(basename "$0") --check Verify .env.sops is valid
EOF
  exit 0
}

# ── Find the age key file ───────────────────────────────────────────────────
find_age_key() {
  if [ -f "$PROJECT_AGE_KEY" ]; then
    echo "$PROJECT_AGE_KEY"
  elif [ -f "$USER_AGE_KEY" ]; then
    echo "$USER_AGE_KEY"
  else
    return 1
  fi
}

# ── Prerequisites ───────────────────────────────────────────────────────────
check_prereqs() {
  command -v sops &>/dev/null || error "sops is not installed. See https://github.com/getsops/sops"
  command -v age &>/dev/null  || error "age is not installed. See https://github.com/FiloSottile/age"
  command -v age-keygen &>/dev/null || error "age-keygen is not installed. Install age."
  [ -f "$SOPS_CONFIG" ]       || error ".sops.yaml not found at $SOPS_CONFIG"

  local key_file
  key_file=$(find_age_key) || error "No age key found. Place one at:\n  $PROJECT_AGE_KEY\n  $USER_AGE_KEY"

  info "Using age key: $key_file"

  # Validate .sops.yaml has a real key (not placeholder)
  if grep -q "PLACEHOLDER_REPLACE_ME" "$SOPS_CONFIG" 2>/dev/null; then
    error ".sops.yaml still has placeholder key. Run ./docker/secrets/setup.sh --init to configure it."
  fi

  # Validate the age key matches .sops.yaml
  local actual_pubkey
  actual_pubkey=$(age-keygen -y "$key_file" 2>/dev/null) || {
    error "Failed to extract public key from $key_file"
  }

  if ! grep -q "$actual_pubkey" "$SOPS_CONFIG" 2>/dev/null; then
    error "Age key $key_file does not match .sops.yaml. Update .sops.yaml with:\n  age: $actual_pubkey"
  fi

  info "Age key matches .sops.yaml — ready to encrypt"
}

# ── Encryption ──────────────────────────────────────────────────────────────
do_encrypt() {
  [ -f "$ENV_FILE" ] || error ".env not found at $ENV_FILE. Generate it first with ./docker/secrets/setup.sh --init"

  info "Encrypting $ENV_FILE → $ENCRYPTED_FILE"

  # Backup any existing encrypted file
  if [ -f "$ENCRYPTED_FILE" ]; then
    local backup="${ENCRYPTED_FILE}.bak.$(date +%s)"
    cp "$ENCRYPTED_FILE" "$backup"
    warn "Existing encrypted file backed up to $(basename "$backup")"
  fi

  # Export the age key for sops
  local key_file
  key_file=$(find_age_key)

  # Encrypt with sops using explicit age key
  SOPS_AGE_KEY_FILE="$key_file" sops --encrypt "$ENV_FILE" > "$ENCRYPTED_FILE" 2>/dev/null || {
    error "Encryption failed. Check that the age key in .sops.yaml matches the key at $key_file"
  }

  # Verify: decrypt and diff
  if SOPS_AGE_KEY_FILE="$key_file" sops --decrypt "$ENCRYPTED_FILE" 2>/dev/null | diff - "$ENV_FILE" >/dev/null 2>&1; then
    info "Encryption verified — decrypted output matches source"
  else
    error "Encryption VERIFICATION FAILED — decrypted output does not match source"
  fi

  local original_size
  local encrypted_size
  original_size=$(wc -c < "$ENV_FILE")
  encrypted_size=$(wc -c < "$ENCRYPTED_FILE")
  info "Done: $original_size bytes → $encrypted_size bytes"
}

# ── Integrity Check ─────────────────────────────────────────────────────────
do_check() {
  info "Checking integrity of $ENCRYPTED_FILE ..."

  [ -f "$ENCRYPTED_FILE" ] || error ".env.sops not found — nothing to check"

  local key_file
  key_file=$(find_age_key) || error "No age key found. Cannot decrypt."

  local decrypted
  decrypted=$(SOPS_AGE_KEY_FILE="$key_file" sops --decrypt "$ENCRYPTED_FILE" 2>/dev/null) || {
    error "Decryption FAILED — .env.sops is corrupted or key is missing"
  }

  echo "$decrypted" | grep -q "^[A-Za-z_][A-Za-z0-9_]*=" || {
    error "Integrity check FAILED — decrypted content is not a valid env file"
  }

  info "Integrity check PASSED — .env.sops is valid and decryptable"
}

# ═══════════════════════════════════════════════════════════════════════════════
# Main
# ═══════════════════════════════════════════════════════════════════════════════
main() {
  local mode="encrypt"

  while [ $# -gt 0 ]; do
    case "$1" in
      --check)  mode="check"; shift ;;
      --help)   usage ;;
      *) error "Unknown option: $1. See --help" ;;
    esac
  done

  check_prereqs

  case "$mode" in
    encrypt) do_encrypt ;;
    check)   do_check ;;
  esac

  info "CI encrypt secrets completed successfully"
}

main "$@"
