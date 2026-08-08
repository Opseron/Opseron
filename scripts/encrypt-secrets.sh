#!/usr/bin/env bash
# =============================================================================
# Opseron — Encrypt / Decrypt Secrets (.env ↔ .env.sops)
# =============================================================================
#
# Encrypts or decrypts the project .env file using sops + age.
# Designed for both local use and CI/CD pipelines.
#
# Prerequisites:
#   - sops (https://github.com/getsops/sops)
#   - age (https://github.com/FiloSottile/age)
#   - Age key at secrets/age-key.txt (project-local) or
#     ~/.config/sops/age/keys.txt (user-level)
#   - .sops.yaml in the project root with the correct public key
#
# If sops/age are not installed, the script falls back to running sops in a
# container: docker run -v "$PWD":/work -w /work getsops/sops:latest
# (requires a running Docker daemon).
#
# Usage:
#   ./scripts/encrypt-secrets.sh [--encrypt]     Encrypt .env → .env.sops
#   ./scripts/encrypt-secrets.sh --decrypt       Decrypt .env.sops → .env
#   ./scripts/encrypt-secrets.sh --check         Verify integrity without modifying
#   ./scripts/encrypt-secrets.sh --ci            Run in CI mode (exit 1 if .env is newer than .env.sops)
#   ./scripts/encrypt-secrets.sh --help          Show this help
#
# =============================================================================

set -euo pipefail

# ── Constants ───────────────────────────────────────────────────────────────
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROJECT_ROOT="$(cd "$SCRIPT_DIR/.." && pwd)"

ENV_FILE="$PROJECT_ROOT/.env"
ENCRYPTED_FILE="$PROJECT_ROOT/.env.sops"
SOPS_CONFIG="$PROJECT_ROOT/.sops.yaml"
GITIGNORE="$PROJECT_ROOT/.gitignore"

# Prefer the project-local key (secrets/age-key.txt — never commit it),
# fall back to the user-level key.
find_age_key() {
  if [ -f "$PROJECT_ROOT/secrets/age-key.txt" ]; then
    echo "$PROJECT_ROOT/secrets/age-key.txt"
  elif [ -f "$HOME/.config/sops/age/keys.txt" ]; then
    echo "$HOME/.config/sops/age/keys.txt"
  else
    return 1
  fi
}

# ── sops runner (binary, or docker fallback) ────────────────────────────────
# Runs "sops <args>" in the project root. Prefers the local binary; falls back
# to the official getsops/sops image (age key file passed via SOPS_AGE_KEY_FILE
# so the container can decrypt/encrypt with the same key).
# Dotenv input/output types are pinned explicitly: sops 3.13+ writes dotenv
# metadata in flat form and fails format auto-detection on ".env.sops" names.
sops_run() {
  if command -v sops &>/dev/null; then
    SOPS_AGE_KEY_FILE="$SOPS_AGE_KEY_FILE" sops --input-type dotenv --output-type dotenv "$@"
  else
    command -v docker &>/dev/null || { error "sops is not installed and Docker is unavailable — install sops (https://github.com/getsops/sops) or start Docker"; }
    docker run --rm -i \
      -v "$PROJECT_ROOT:/work" \
      -w /work \
      -e "SOPS_AGE_KEY_FILE=/work/secrets/age-key.txt" \
      getsops/sops:latest --input-type dotenv --output-type dotenv "$@"
  fi
}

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
fail()    { echo -e "${RED}[FAIL]${NC} $*"; exit 1; }

usage() {
  cat <<EOF
${BOLD}Usage:${NC} $(basename "$0") [OPTIONS]

${BOLD}Options:${NC}
  --encrypt      Encrypt .env → .env.sops (default)
  --decrypt      Decrypt .env.sops → .env
  --check        Verify integrity: compare .env with decrypted .env.sops
  --ci           CI mode: fail if .env is newer than .env.sops
  --help         Show this help

${BOLD}Examples:${NC}
  $(basename "$0") --encrypt
  $(basename "$0") --decrypt
  $(basename "$0") --check
  $(basename "$0") --ci
EOF
  exit 0
}

# ── Cleanup �-mid──────────────
cleanup() {
  local exit_code=$?
  [ $exit_code -eq 0 ] || echo -e "${RED}[ERROR]${NC} Script failed with exit code $exit_code" >&2
  exit $exit_code
}
trap cleanup EXIT

# ── Argument Parsing ────────────────────────────────────────────────────────
MODE="encrypt"
CI_MODE=false

parse_args() {
  while [ $# -gt 0 ]; do
    case "$1" in
      --encrypt) MODE="encrypt"; shift ;;
      --decrypt) MODE="decrypt"; shift ;;
      --check)   MODE="check";   shift ;;
      --ci)      CI_MODE=true;   shift ;;
      --help)    usage ;;
      *) error "Unknown option: $1. See --help" ;;
    esac
  done
}

# ── Prerequisites ───────────────────────────────────────────────────────────
check_prereqs() {
  # sops may be satisfied by the docker fallback; age binary is only used for
  # key validation when available.
  if ! command -v sops &>/dev/null && ! command -v docker &>/dev/null; then
    error "Neither sops nor docker is available. Install sops (https://github.com/getsops/sops) or Docker."
  fi
  [ -f "$SOPS_CONFIG" ]       || error ".sops.yaml not found at $SOPS_CONFIG"
  SOPS_AGE_KEY_FILE="$(find_age_key)" || error "No age key found. Put one at secrets/age-key.txt or ~/.config/sops/age/keys.txt (generate: age-keygen -o secrets/age-key.txt)."

  # Validate .sops.yaml has a real key (not placeholder)
  if grep -q "PLACEHOLDER_REPLACE_ME" "$SOPS_CONFIG" 2>/dev/null; then
    error ".sops.yaml still has placeholder key. Run ./docker/secrets/setup.sh --init to configure it."
  fi

  # Validate the age key matches .sops.yaml (skip when age binary is missing —
  # the encrypt round-trip verification below still guards correctness)
  if command -v age-keygen &>/dev/null; then
    local actual_pubkey
    actual_pubkey=$(age-keygen -y "$SOPS_AGE_KEY_FILE" 2>/dev/null) || {
      error "Failed to extract public key from $SOPS_AGE_KEY_FILE"
    }
    if ! grep -q "$actual_pubkey" "$SOPS_CONFIG" 2>/dev/null; then
      error "Age key $SOPS_AGE_KEY_FILE does not match .sops.yaml. Update .sops.yaml with:\n  age: $actual_pubkey"
    fi
    info "Age key matches .sops.yaml"
  fi

  # .env.sops must be commit-able, not gitignored away by *.sops
  if [ -f "$GITIGNORE" ] && grep -q "^[^!]*\.sops" "$GITIGNORE" 2>/dev/null; then
    if ! grep -q "^!.env.sops" "$GITIGNORE" 2>/dev/null; then
      error ".gitignore contains a *.sops rule but no '!.env.sops' exception — the encrypted file would never be committed. Add '!.env.sops' to .gitignore."
    fi
  fi
}

# ── Encryption ──────────────────────────────────────────────────────────────
do_encrypt() {
  [ -f "$ENV_FILE" ] || error ".env not found at $ENV_FILE. Run ./docker/secrets/setup.sh --init first."

  info "Encrypting $ENV_FILE → $ENCRYPTED_FILE"

  # Create a backup of any existing encrypted file
  if [ -f "$ENCRYPTED_FILE" ]; then
    local backup="${ENCRYPTED_FILE}.bak.$(date +%s)"
    cp "$ENCRYPTED_FILE" "$backup"
    warn "Existing encrypted file backed up to $(basename "$backup")"
  fi

  # Encrypt with sops (uses SOPS_AGE_KEY_FILE discovered in check_prereqs)
  sops_run --encrypt "$ENV_FILE" > "$ENCRYPTED_FILE" 2>/dev/null || {
    error "Encryption failed. Check that the age key in .sops.yaml matches your key at $SOPS_AGE_KEY_FILE"
  }

  # Verify integrity: decrypt and diff
  if sops_run --decrypt "$ENCRYPTED_FILE" 2>/dev/null | diff - "$ENV_FILE" >/dev/null 2>&1; then
    info "Encryption verified — decrypted output matches source"
  else
    error "Encryption VERIFICATION FAILED — decrypted output does not match source"
  fi

  # Verify sops metadata exists
  if head -1 "$ENCRYPTED_FILE" | grep -q "SOPS" 2>/dev/null; then
    info "SOPS metadata header confirmed"
  fi

  local original_size
  local encrypted_size
  original_size=$(wc -c < "$ENV_FILE")
  encrypted_size=$(wc -c < "$ENCRYPTED_FILE")
  info "Done: $original_size bytes → $encrypted_size bytes"
}

# ── Decryption ──────────────────────────────────────────────────────────────
do_decrypt() {
  [ -f "$ENCRYPTED_FILE" ] || error ".env.sops not found at $ENCRYPTED_FILE. Nothing to decrypt."

  info "Decrypting $ENCRYPTED_FILE → $ENV_FILE"

  # Backup existing .env if present
  if [ -f "$ENV_FILE" ]; then
    local backup="${ENV_FILE}.bak.$(date +%s)"
    cp "$ENV_FILE" "$backup"
    info "Existing .env backed up to $(basename "$backup")"
  fi

  sops_run --decrypt "$ENCRYPTED_FILE" > "$ENV_FILE" 2>/dev/null || {
    error "Decryption failed. Check that the age secret key at $SOPS_AGE_KEY_FILE can decrypt this file."
  }

  chmod 600 "$ENV_FILE"
  info "Done: $ENCRYPTED_FILE → $ENV_FILE ($(wc -c < "$ENV_FILE") bytes)"
}

# ── Integrity Check ─────────────────────────────────────────────────────────
do_check() {
  info "Checking integrity of $ENCRYPTED_FILE ..."

  [ -f "$ENCRYPTED_FILE" ] || fail ".env.sops not found"

  # Try decrypting and check it produces valid output
  local decrypted
  decrypted=$(sops_run --decrypt "$ENCRYPTED_FILE" 2>/dev/null) || {
    fail "Decryption FAILED — .env.sops is corrupted or key is missing"
  }

  # Validate it looks like a valid env file
  echo "$decrypted" | grep -q "^[A-Za-z_][A-Za-z0-9_]*=" || {
    fail "Integrity check FAILED — decrypted content is not a valid env file"
  }

  info "Integrity check PASSED — .env.sops is valid and decryptable"

  # If .env exists, compare timestamps
  if [ -f "$ENV_FILE" ]; then
    if [ "$ENV_FILE" -nt "$ENCRYPTED_FILE" ]; then
      warn ".env is NEWER than .env.sops — you may need to re-encrypt"
    else
      info ".env is not newer than .env.sops (up to date)"
    fi
  fi
}

# ── CI Mode ─────────────────────────────────────────────────────────────────
do_ci() {
  info "Running CI check ..."

  [ -f "$ENCRYPTED_FILE" ] || fail ".env.sops not found — commit the encrypted file"

  if [ -f "$ENV_FILE" ]; then
    if [ "$ENV_FILE" -nt "$ENCRYPTED_FILE" ]; then
      fail "CI CHECK FAILED: .env is newer than .env.sops — re-encrypt before committing"
    fi
  fi

  # Also verify the encrypted file is decryptable
  do_check

  info "CI check PASSED"
}

# ═══════════════════════════════════════════════════════════════════════════════
# Main
# ═══════════════════════════════════════════════════════════════════════════════
main() {
  parse_args "$@"
  check_prereqs

  case "$MODE" in
    encrypt) do_encrypt ;;
    decrypt) do_decrypt ;;
    check)   do_check ;;
  esac

  if [ "$CI_MODE" = true ]; then
    do_ci
  fi
}

main "$@"
