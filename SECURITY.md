# Security Policy

Opseron takes the security of its software and the data of its users seriously.
If you believe you have found a security vulnerability, we encourage you to let
us know right away. We will investigate all legitimate reports as a priority and
will fix the issue as quickly as possible.

## Supported Versions

| Version | Supported          |
| ------- | ------------------ |
| main    | :white_check_mark: |
| < main  | :x:                |

We actively maintain the `main` branch. Releases are cut from `main`; only the
latest release receives security patches.

## Reporting a Vulnerability

**Do not open a public GitHub issue for security vulnerabilities.**

Please report suspected vulnerabilities privately using one of these channels:

1. **GitHub Security Advisories** (preferred) — use the "Report a vulnerability"
   button at `https://github.com/Init-Abdellm/Opseron/security/advisories`.
2. **Email**: `security@opseron.com`

When reporting, please include:

- The type of issue (e.g., cross-site scripting, SQL injection, privilege
  escalation, remote code execution).
- Full paths of source files related to the issue, if known.
- Any special configuration required to reproduce the issue.
- Step-by-step instructions to reproduce the issue.
- Proof-of-concept or exploit code, if possible.
- Impact of the issue, including how an attacker might exploit it.

You will receive a response from us within **72 hours**. We ask that you give us
a reasonable time to fix the issue before any public disclosure, and that you do
not disclose details to third parties until the fix is released and announced.

## Scope

This policy applies to:

- All code in this repository (`services/`, `frontend/`, `lib/`, `infra/`).
- Infrastructure and deployment artifacts (`docker/`, `infra/`, CI workflows).

It does **not** cover dependencies; please report upstream issues to their
respective projects. If a dependency is misconfigured or misused in a way that
exposes a vulnerability, that is in scope.

## Security Disclosure Process

1. **Triage (≤ 72h)** — we acknowledge receipt and confirm the report is in scope.
2. **Investigation** — we reproduce and assess severity (CVSS).
3. **Fix** — a patch is developed, reviewed, and tested, typically on `main`.
4. **Release** — the fix ships in a release; a security advisory is published
   (including GitHub advisory listing, if the report was submitted there).
5. **Credit** — reporters are credited in the advisory unless they prefer to stay
   anonymous.

## Security Best Practices (for contributors)

- **Never commit secrets** — no keys, tokens, passwords, or private keys in the
  repository. The CI secret scan and `git-secrets`-style checks run on every PR.
- **Least privilege** — code that touches the database must scope by tenant and
  branch; use the shared `Repository` and permission helpers.
- **Validate all input** — every API endpoint must validate with Zod.
- **Idempotent consumers** — event consumers must use the `kafka_processed_events`
  ledger to be safe on replay.
- **Prefer parameterized queries** — always use Drizzle ORM query builders, never
  string-concatenated SQL.
