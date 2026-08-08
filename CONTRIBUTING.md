# Contributing to Opseron

First off — thank you for considering a contribution. Opseron is an open-source, community-driven project, and every contribution counts: code, docs, translations, bug reports, and ideas.

Please take a moment to read this guide before getting started.

> **Please read our [Code of Conduct](./CODE_OF_CONDUCT.md)** — we expect everyone who participates in this project to uphold it.

---

## Table of Contents

- [Ways to Contribute](#ways-to-contribute)
- [Development Environment Setup](#development-environment-setup)
- [Repository Structure](#repository-structure)
- [Coding Standards](#coding-standards)
- [Pull Request Process](#pull-request-process)
- [Code Review](#code-review)
- [Issue Reporting](#issue-reporting)
- [Security Vulnerabilities](#security-vulnerabilities)
- [Getting Help](#getting-help)

---

## Ways to Contribute

| Type | How |
|------|-----|
| **Bug reports** | Open an issue with a clear reproduction. See [Issue Reporting](#issue-reporting). |
| **Feature requests** | Open a discussion first, then an issue once the direction is agreed. |
| **Code** | Pick a `good first issue`, fork, branch, implement, and open a PR. |
| **Documentation** | Typos, clearer guides, ADR additions, or `docs/` improvements are very welcome. |
| **Translations** | The public site supports 6 locales — see `frontend/website/src/i18n/`. |
| **Design** | UI polish, token improvements, and accessibility fixes. |

---

## Development Environment Setup

### Prerequisites

- **Node.js**: Version 22.x (the `preinstall` script enforces pnpm over npm/yarn).
- **pnpm**: Version 10.x.
- **Docker + Docker Compose v2**: For the full-stack environment (PostgreSQL, Redis, Kafka).
- **Go 1.25** (optional): Only needed if you work on `auth-service-go`.

### Initialization

```bash
# 1. Fork and clone your fork
git clone https://github.com/<your-username>/Opseron.git
cd Opseron
git remote add upstream https://github.com/Init-Abdellm/Opseron.git

# 2. Install dependencies
pnpm install

# 3. Environment configuration
cp .env.example .env   # fill in the CHANGE_ME values

# 4. Start the full stack
docker compose up -d --build

# 5. Apply database migrations
pnpm db:apply-schemas
```

### Subdomain Routing (local dev)

The app is split into module-specific subdomains (`.test` — not `.local`, which is reserved for mDNS and breaks cookies). Add these to your hosts file:

**Windows** — edit `C:\Windows\System32\drivers\etc\hosts` as Administrator:
**macOS/Linux** — edit `/etc/hosts`:

```
127.0.0.1  opseron.test
127.0.0.1  auth.opseron.test
127.0.0.1  app.opseron.test
127.0.0.1  leads.opseron.test
127.0.0.1  crm.opseron.test
127.0.0.1  marketing.opseron.test
127.0.0.1  vendors.opseron.test
127.0.0.1  projects.opseron.test
127.0.0.1  tickets.opseron.test
127.0.0.1  service.opseron.test
127.0.0.1  finance.opseron.test
127.0.0.1  hr.opseron.test
127.0.0.1  reports.opseron.test
127.0.0.1  config.opseron.test
127.0.0.1  onboarding.opseron.test
```

**Entry point:** use `http://auth.opseron.test` (or `http://app.opseron.test`) — not `localhost:5173`, which bypasses the nginx auth flow and breaks cookie scoping.

### Frontend-only development (hot reload)

```bash
pnpm dev            # shell on :8080 (Vite HMR)
pnpm dev:gateway    # API Gateway :3000
pnpm dev:leads      # Sales Service :3003
pnpm dev:projects   # Operations :3007
pnpm dev:config     # Platform :3009
pnpm dev:finance    # Finance :3015
```

### Seeds

Demo data for local development:

```bash
node services/scripts/opseron-demo.mjs    # full demo tenant
```

---

## Repository Structure

See the [README → Repository Structure](./README.md#repository-structure) for the full map. Quick orientation:

- `services/` — the 9 backend services + `shared` utilities.
- `frontend/shell/` — the app shell that bundles all 22 modules.
- `frontend/shared/` — shared components, hooks, ui-kit, token system.
- `lib/db/` — **the single source of truth** for the database schema.
- `lib/api-spec/openapi.yaml` — **the single source of truth** for the public API; clients are generated from it (`pnpm codegen`).
- `docs/` — ADRs, runbooks, onboarding, standards.

> **Schema golden rule:** never hand-edit generated code in `lib/api-client-react` or `lib/api-zod` — change `openapi.yaml` and run `pnpm codegen`. Never define new `pgTable()` outside `lib/db`.

---

## Coding Standards

The full standards live in [`docs/coding-standards.md`](./docs/coding-standards.md). Highlights:

### TypeScript
- Avoid `any` — prefer precise types. Use interfaces for data shapes, types for unions.
- Use Zod for request validation; derive types from schemas.
- No hardcoded hex colors or legacy `var(--c-*)` tokens — use the `var(--op-*)` token system (`scripts/check-token-usage.mjs` enforces this in CI).

### Backend
- **Drizzle ORM** for all DB access, via the **Repository/Service** pattern.
- Every service must enforce **tenant and branch scoping** on reads and writes.
- Every mutation should be wrapped in a transaction where multiple statements are involved.
- Consumer handlers must be **idempotent** (`kafka_processed_events` ledger).

### Database
- Add tables/columns to `lib/db` **and** the migration files in `docker/postgres/migrations/` (plus `docker/postgres/init.sql` parity).
- Every table needs a **unique index name** (CI verifies against the full set).

### Docs
- Keep the README and ADRs updated when you add architecture-level changes.
- Document new public API endpoints in `openapi.yaml`.

### Design tokens (frontend)
- Migrated everything to the `--op-*` token system — see `frontend/shared/styles/global.css`.
- CI gate: `pnpm design:check` fails on any legacy token or hardcoded hex.

---

## Pull Request Process

1. **Branch**: create a feature branch from `main` — pattern `feature/description` or `fix/issue-id`.
2. **Fork**: work in your fork, keep `upstream` synced.
3. **Verify locally** — all of these must pass before you open the PR:
   ```bash
   pnpm typecheck
   pnpm lint
   pnpm build
   pnpm design:check
   ```
4. **Open the PR** against the `main` branch. Describe what and why, reference the issue (`Closes #123`), and note any manual verification you ran.
5. **CI** will run the full pipeline (lint → typecheck → build → token guard → tests → drift check) on your PR. Wait for green.
6. **Review**: at least one maintainer approval is required.
7. **Merge**: PRs are merged with a squash commit to keep `main` history clean.

> **Tip:** keep PRs small and focused. One concern per PR reviews faster and lands faster.

---

## Code Review

- Be respectful and constructive. Assume good intent.
- Review for correctness, security, and the [standards](#coding-standards) — not style bikeshedding.
- Request changes with specific, actionable feedback; explain *why*.
- As an author, respond to review comments promptly and don't force-push over review history without discussion.

---

## Issue Reporting

When opening a bug issue, include:

1. **Environment**: OS, Node version, pnpm version, whether running via Docker or bare dev servers.
2. **Steps to reproduce**, with a minimal example if possible.
3. **Expected vs actual** behavior.
4. **Logs / screenshots** if relevant.

Good issues have a title like `[leads] Lead overview crashes when contact has no email` — not `Something is broken`.

---

## Security Vulnerabilities

**Do not open a public issue for security vulnerabilities.** Please report privately:

- Email or GitHub Security Advisories via the project's **[SECURITY.md](./SECURITY.md)**.

We'll acknowledge your report and keep you informed as we triage and fix it.

---

## Getting Help

- **Discussions**: use [GitHub Discussions](https://github.com/Init-Abdellm/Opseron/discussions) for questions and ideas.
- **Issue tracker**: for confirmed bugs and agreed features.
- **Architecture docs**: `docs/architecture/developer-onboarding.md` is the best first read.

---

<div align="center">

**Opseron is built by its community. Thank you for contributing.** 💙

</div>
