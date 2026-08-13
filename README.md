<div align="center">

<img src="frontend/shell/public/icon.png" alt="Opseron Logo" width="120" />

<img src="docs/ascii-logo.svg" alt="OPSERON" />

**The AI-native, all-in-one enterprise platform — ERP · CRM · MRP · HRM · SCM · BI**

*One platform. Every operation. Zero re-entry.*

[![License](https://img.shields.io/badge/License-AGPL--3.0-red?logo=gnu)](./LICENSE)
[![CI](https://img.shields.io/github/actions/workflow/status/Opseron/Opseron/ci.yml?label=CI&logo=githubactions&logoColor=white)](https://github.com/Opseron/Opseron/actions/workflows/ci.yml)
[![Enterprise Checks](https://img.shields.io/github/actions/workflow/status/Opseron/Opseron/enterprise-checks.yml?label=Enterprise%20Checks&logo=githubactions&logoColor=white)](https://github.com/Opseron/Opseron/actions/workflows/enterprise-checks.yml)
[![Security Scans](https://img.shields.io/github/actions/workflow/status/Opseron/Opseron/security-scans.yml?label=Security%20Scans&logo=githubactions&logoColor=white)](https://github.com/Opseron/Opseron/actions/workflows/security-scans.yml)
[![Node](https://img.shields.io/badge/Node-22-339933?logo=node.js&logoColor=white)](https://nodejs.org)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.9-3178C6?logo=typescript&logoColor=white)](https://www.typescriptlang.org)
[![Go](https://img.shields.io/badge/Go-1.25-00ADD8?logo=go&logoColor=white)](https://go.dev)
[![React](https://img.shields.io/badge/React-19.1-61DAFB?logo=react&logoColor=black)](https://react.dev)
[![PostgreSQL](https://img.shields.io/badge/PostgreSQL-16-4169E1?logo=postgresql&logoColor=white)](https://www.postgresql.org)
[![Kafka](https://img.shields.io/badge/Kafka-3.7.0-231F20?logo=apachekafka&logoColor=white)](https://kafka.apache.org)
[![Docker](https://img.shields.io/badge/Docker-Compose-2496ED?logo=docker&logoColor=white)](https://docs.docker.com/compose)
[![PRs Welcome](https://img.shields.io/badge/PRs-welcome-brightgreen)](./CONTRIBUTING.md)

[![Buy Me A Coffee](https://cdn.buymeacoffee.com/buttons/v2/default-yellow.png)](https://buymeacoffee.com/recipevisualizer)
[![Donate with PayPal](https://www.paypalobjects.com/en_US/i/btn/btn_donateCC_LG.gif)](https://paypal.me/Abdellm)

</div>

---

## Table of Contents

- [The Story](#the-story)
- [What's Inside](#whats-inside)
- [Screenshots](#screenshots)
- [Key Numbers](#key-numbers)
- [Technical Depth](#technical-depth)
- [Quick Start](#quick-start)
- [Contributing](#contributing)
- [Support the Project](#support-the-project)
- [License](#license)

---

## The Story

Most growing companies run their business on **eight to twelve disconnected tools** — a CRM here, an ERP there, a helpdesk, a payroll system, a spreadsheet for procurement, another tool for projects. Every handoff between them is manual. Every customer record lives in three places. Every month-end close is a detective story.

> ### Opseron exists to end that.

It is a **single, unified enterprise platform** covering sales, operations, finance, supply chain, people, and analytics on one codebase, one data model, one event bus, and one permission system.

- <img src="docs/icons/workflow.svg" width="18" alt=""/> **One automated flow** — a quote accepted creates a project. The project ships — an invoice is generated. It gets paid — the accounting entry posts. No integrations to configure, no data silos, no manual handoffs.

- <img src="docs/icons/copilot.svg" width="18" alt=""/> **AI-native, not AI-added** — a copilot lives inside every module: drafting proposals, flagging churn risk, explaining anomalies, recommending the next best action. Not a chat bolted onto the side.

- <img src="docs/icons/global.svg" width="18" alt=""/> **Built for the global mid-market** — multi-tenant with branch hierarchies, role-based and ABAC permissions, GDPR and CNDP (Morocco's data protection law) built in, Arabic RTL UI, and fiscal frameworks for Morocco alongside configurable global tax.

> **Why open source?** Opseron has been built in the open — **more than 1,700 commits** shipped before we ever called it ready to share. We believe enterprise software should be owned by its users, so the full history, every decision, and every line of code are public. Opseron's source is auditable and improvable by everyone, while the project stays sustainable through [GitHub Sponsors](#support-the-project).

---

## What's Inside

Six domains, one codebase, one experience — swap your siloed tool stack for a single platform where every operation already knows each other.

#### <img src="docs/icons/sales.svg" width="20" alt=""/> Sales & Revenue

Leads · Presales · Quotations · CRM · Vendors · Marketing · Commerce

*Replaces Salesforce, HubSpot*

#### <img src="docs/icons/operations.svg" width="20" alt=""/> Operations & Delivery

Projects · Tickets · Workflows · Knowledge · Collaboration · MRP

*Replaces Jira, Zendesk, Odoo Mfg*

#### <img src="docs/icons/finance.svg" width="20" alt=""/> Finance & Spend

Finance · Payroll · Procurement

*Replaces SAP FI, QuickBooks*

#### <img src="docs/icons/people.svg" width="20" alt=""/> People & Talent

HR · Onboarding

*Replaces BambooHR, Sage HR*

#### <img src="docs/icons/growth.svg" width="20" alt=""/> Growth & Insight

Reports · Analytics (BI)

*Replaces Tableau, Power BI*

#### <img src="docs/icons/platform.svg" width="20" alt=""/> Platform & AI

Config · Developer · Integration · Compliance · Launcher · Service · **AI Copilot**

*Replaces many point SaaS tools*

#### Standout Features

- <img src="docs/icons/copilot.svg" width="18" alt=""/> **AI Copilot everywhere** — 5 providers (Gemini, OpenAI, Anthropic, OpenRouter, Ollama) with automatic fallback, streaming SSE, and per-module skill packs.
- <img src="docs/icons/workflow.svg" width="18" alt=""/> **Automation engine** — visual drag-and-drop editor (XYFlow) with 6 trigger types and 12 action types. No-code business rules, end to end.
- <img src="docs/icons/widgets.svg" width="18" alt=""/> **15 dashboard widget types** — KPI, charts, gauges, maps, org charts, and more — all role-gated and tenant-scoped.
- <img src="docs/icons/relationship.svg" width="18" alt=""/> **Relationship engine** — objects relate one-to-one, one-to-many, and many-to-many, visualized as an interactive graph.
- <img src="docs/icons/security.svg" width="18" alt=""/> **Enterprise security** — JWT auth, MFA, ABAC permissions, branch-level access, per-service least-privilege DB roles, and merkle-anchored audit.
- <img src="docs/icons/global.svg" width="18" alt=""/> **Global & local** — 6-language public site, French/English/Arabic (RTL) UI, GDPR + CNDP compliance, and configurable tax frameworks.
- <img src="docs/icons/realtime.svg" width="18" alt=""/> **Real-time** — Kafka event bus + WebSockets. No page refreshes, ever.

---

## Screenshots

<p align="center">
  <img src="docs/screenshots/dashboard.png" alt="Dashboard" width="700" /><br/>
  <sub><b>Dashboard</b> — live KPIs, charts, and widgets</sub>
</p>

<p align="center">
  <img src="docs/screenshots/app-launcher.png" alt="App Launcher" width="700" /><br/>
  <sub><b>App Launcher</b> — every module, one click away</sub>
</p>

<p align="center">
  <img src="docs/screenshots/leads.png" alt="Leads" width="700" /><br/>
  <sub><b>Leads</b> — pipeline & AI-assisted qualification</sub>
</p>

<p align="center">
  <img src="docs/screenshots/ai-copilot.png" alt="AI Copilot" width="700" /><br/>
  <sub><b>AI Copilot</b> — inline insights & actions</sub>
</p>

<p align="center">
  <img src="docs/screenshots/projects.png" alt="Projects" width="700" /><br/>
  <sub><b>Projects</b> — Kanban & task tracking</sub>
</p>

<p align="center">
  <img src="docs/screenshots/workflow.png" alt="Workflow Automation" width="700" /><br/>
  <sub><b>Workflow Automation</b> — no-code rules</sub>
</p>

<p align="center">
  <img src="docs/screenshots/finance.png" alt="Finance" width="700" /><br/>
  <sub><b>Finance</b> — invoicing, payments, payroll</sub>
</p>

<p align="center">
  <img src="docs/screenshots/relationship-graph.png" alt="Relationship Graph" width="700" /><br/>
  <sub><b>Relationship Graph</b> — objects, connected</sub>
</p>

> Screenshots live in [`docs/screenshots/`](./docs/screenshots) — drop PNG captures with the exact filenames above and they'll render here automatically.

---

## Key Numbers

| Metric | Value |
|---|---|
| <img src="docs/icons/server.svg" width="16" alt=""/> Backend services | **9** (8 Node + 1 Go) |
| <img src="docs/icons/modules.svg" width="16" alt=""/> Frontend packages | **25** (22 modules + shell + shared + website) |
| <img src="docs/icons/widgets.svg" width="16" alt=""/> Dashboard widget types | **15** |
| <img src="docs/icons/workflow.svg" width="16" alt=""/> Workflow triggers / actions | **6 / 12+** |
| <img src="docs/icons/copilot.svg" width="16" alt=""/> AI providers | **5** (Gemini, OpenAI, Anthropic, OpenRouter, Ollama) |
| <img src="docs/icons/plug.svg" width="16" alt=""/> External integrations | **5+** (Stripe, Salesforce, Slack, Microsoft 365, Xero) |
| <img src="docs/icons/layers.svg" width="16" alt=""/> Network isolation layers | **3** |
| <img src="docs/icons/database.svg" width="16" alt=""/> Database roles | **30+** (least-privilege, one per service) |
| <img src="docs/icons/languages.svg" width="16" alt=""/> Languages | **6** (EN, FR, DE, ES, ZH, AR) |

---

## Technical Depth

> **Architecture, platform map, service mesh, events, stack, repo structure, CI/CD, security — all the deep technical details live in [`ARCHITECTURE.md`](./ARCHITECTURE.md).** Everything below is a quick taste.

- <img src="docs/icons/modules.svg" width="18" alt=""/> **Monorepo** — pnpm workspaces · 9 services · 25 frontend packages
- <img src="docs/icons/realtime.svg" width="18" alt=""/> **Event-driven** — Kafka + versioned envelope (ADR-003) · idempotent consumers
- <img src="docs/icons/platform.svg" width="18" alt=""/> **Micro-frontends** — one Vite shell · 22 modules · shared tokens, queries, i18n
- <img src="docs/icons/database.svg" width="18" alt=""/> **Least-privilege DB** — 1 Postgres · 1 role per service · own tables only
- <img src="docs/icons/security.svg" width="18" alt=""/> **Security-first** — distroless auth · read-only filesystem · dropped capabilities
- <img src="docs/icons/layers.svg" width="18" alt=""/> **3 network layers** — gateway-only exposure · tenant & branch isolation

**Quick stack:** React 19 · Vite 7 · Express 5 · Go/Gin · PostgreSQL 16 · Redis 7 · Kafka 3.7 · BullMQ · Drizzle ORM · Zod · Tailwind CSS 4 · Docker Compose · GitHub Actions

---

## Quick Start

```bash
git clone https://github.com/Opseron/Opseron.git
cd opseron
cp .env.example .env          # fill in the CHANGE_ME values
pnpm install
docker compose up -d --build
pnpm db:apply-schemas
# → http://auth.opseron.test
```

**Prerequisites:** Node.js 22, pnpm 10.30+, Docker + Docker Compose v2. Frontend-only hot reload, hosts entries, and demo seeds: see [`ARCHITECTURE.md`](./ARCHITECTURE.md#quick-start).

---

## Contributing

We welcome contributions of all kinds — code, documentation, translations, bug reports, and ideas.

Please read **[CONTRIBUTING.md](./CONTRIBUTING.md)** first — it covers the contribution workflow, coding standards, and how to open your first pull request.

- **Code of Conduct:** [`CODE_OF_CONDUCT.md`](./CODE_OF_CONDUCT.md)
- **Good first issues:** look for the `good first issue` label in the issue tracker.
- **Discussions:** open a [GitHub Discussion](https://github.com/Opseron/Opseron/discussions) for questions and ideas.

---

## Support the Project

Opseron is **free and open source** (AGPL-3.0). If it saves you money, time, or sanity, here's how you can give back:

- <img src="docs/icons/star.svg" width="18" alt=""/> **Star the repo** — it helps others discover it.
- <img src="docs/icons/github.svg" width="18" alt=""/> **[Sponsor via GitHub Sponsors](https://github.com/sponsors/Init-Abdellm)** — keeps development funded and sustainable.
- <img src="docs/icons/bug.svg" width="18" alt=""/> **Report bugs & open PRs** — every contribution counts.
- <img src="docs/icons/share.svg" width="18" alt=""/> **Spread the word** — tell your network about a real open-source alternative to the big ERP suites.

<p align="center">

[![Buy Me A Coffee](https://cdn.buymeacoffee.com/buttons/v2/default-yellow.png)](https://buymeacoffee.com/recipevisualizer)
[![Donate with PayPal](https://www.paypalobjects.com/en_US/i/btn/btn_donateCC_LG.gif)](https://paypal.me/Abdellm)

</p>

---

## License

**Opseron** is licensed under the [GNU Affero General Public License v3.0](./LICENSE).

In short: you are free to use, modify, and distribute Opseron, provided any network-facing modified version also makes its source code available under AGPL-3.0. This protects the community and ensures improvements flow back. See [`LICENSE`](./LICENSE) for the full terms.

---

<div align="center">

**Opseron** — built for the businesses that power the world's economy.

*Casablanca · Morocco · 2026*

</div>
