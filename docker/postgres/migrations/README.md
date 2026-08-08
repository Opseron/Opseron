# Shared Platform Migrations

Frozen shared-platform schema migrations. **Owned by the Platform team** (frozen per
`docs/architecture/enterprise-architecture-freeze.md`, 2026-07-30). Do not edit
applied files without an architecture freeze change — the runner flags checksum
drift on applied versions.

## Files

| Version | File | Purpose |
|---|---|---|
| 001 | `001_rls_tenant_isolation.sql` | RLS tenant isolation (policies + auto-apply event trigger) |
| 002 | `002_branch_sharing.sql` | Cross-branch sharing + departments (auth-service-go) |
| 003 | `003_rls_enforcement.sql` | RLS coverage audit/remediation, `verify_rls_enabled()` |
| 004 | `004_tenant_features.sql` | Tenant feature flags / limits / provisioning + impersonation |
| 005 | `005_field_security.sql` | Field-level security policies (ADR-007) |
| 006 | `006_recycle_bin.sql` | `recycle_bin` soft-delete snapshot table |
| 007 | `007_p2_data_platform_fixes.sql` | P2 data-quality fixes (uniques, indexes, FK alignment, RLS removal) |
| 008 | `008_auth_security_port.sql` | Auth security port: MFA, password history, audit legal hold, magic links, refresh-token hardening, audit immutability trigger, custom roles (mirrors auth-service-go 0005/0010/0011/0012/0013) |

Each file carries a header documenting owner, purpose and rollback command, and
a `-- DOWN` marker line splitting UP and DOWN sections. Version = the leading
three digits of the filename.

## Applying

```sh
# Apply all pending migrations (creates schema_migrations if absent)
node scripts/apply-db-migrations.mjs

# With an explicit connection string (default: DATABASE_URL env var or .env)
node scripts/apply-db-migrations.mjs --url postgres://postgres:postgres@localhost:5432/vadflow
```

Each file runs inside a single transaction (`BEGIN; <file>; INSERT INTO
schema_migrations; COMMIT`). On failure the transaction is rolled back and the
script exits non-zero naming the failing file. The ledger table:

```sql
schema_migrations (version TEXT PRIMARY KEY, checksum TEXT NOT NULL,
                   applied_at TIMESTAMPTZ NOT NULL DEFAULT now())
```

`checksum` is the SHA-256 of the file bytes at apply time. `--status` lists
applied/pending versions and flags checksum drift for applied files.

## Status / Rollback

```sh
node scripts/apply-db-migrations.mjs --status            # applied vs pending
node scripts/apply-db-migrations.mjs --down 003          # run migration 003's DOWN section
```

`--down <version>` extracts everything after the `-- DOWN` marker in that file,
runs it in a transaction, then deletes the ledger row. Refuses to run if the
migration is not applied or has no DOWN section.

## Boot wiring (docker-compose)

At DB boot, `docker-compose.yml` mounts:

1. `init.sql` — roles + full bootstrap DDL (idempotent; grants everything to
   everything, including `USAGE ON SCHEMA public` for every role it creates).
2. `per-service-grants.sql` — the least-privilege enforcement layer, mounted
   last. Its REVOKE block supersedes init.sql's blanket grants; init.sql's
   `USAGE ON SCHEMA public` grants remain the schema-access source of truth.

The migrations folder is **not** mounted by compose — apply it with the runner
after first boot (fresh DBs get the DDL from init.sql anyway; migrations cover
freeze-era delta changes). Tables created only by migrations 002/005 (branch
tables, field-security policies) are absent at boot until the runner runs;
`per-service-grants.sql` guards those grants with `to_regclass` checks, so it
never fails on missing tables — re-run the grants file (or reboot) after the
migrations are applied to activate them.
