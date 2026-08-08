<div align="center">

<img src="frontend/shell/public/icon.png" alt="Opseron Logo" width="120" />

<img src="docs/ascii-logo.svg" alt="OPSERON" />

**The AI-native, all-in-one enterprise platform — ERP · CRM · MRP · HRM · SCM · BI**

*One platform. Every operation. Zero re-entry.*

[![License](https://img.shields.io/badge/License-AGPL--3.0-red?logo=gnu)](./LICENSE)
[![CI](https://img.shields.io/github/actions/workflow/status/Init-Abdellm/Opseron/ci.yml?label=CI&logo=githubactions&logoColor=white)](https://github.com/Init-Abdellm/Opseron/actions/workflows/ci.yml)
[![Enterprise Checks](https://img.shields.io/github/actions/workflow/status/Init-Abdellm/Opseron/enterprise-checks.yml?label=Enterprise%20Checks&logo=githubactions&logoColor=white)](https://github.com/Init-Abdellm/Opseron/actions/workflows/enterprise-checks.yml)
[![Security Scans](https://img.shields.io/github/actions/workflow/status/Init-Abdellm/Opseron/security-scans.yml?label=Security%20Scans&logo=githubactions&logoColor=white)](https://github.com/Init-Abdellm/Opseron/actions/workflows/security-scans.yml)
[![Node](https://img.shields.io/badge/Node-22-339933?logo=node.js&logoColor=white)](https://nodejs.org)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.9-3178C6?logo=typescript&logoColor=white)](https://www.typescriptlang.org)
[![Go](https://img.shields.io/badge/Go-1.25-00ADD8?logo=go&logoColor=white)](https://go.dev)
[![React](https://img.shields.io/badge/React-19.1-61DAFB?logo=react&logoColor=black)](https://react.dev)
[![PostgreSQL](https://img.shields.io/badge/PostgreSQL-16-4169E1?logo=postgresql&logoColor=white)](https://www.postgresql.org)
[![Kafka](https://img.shields.io/badge/Kafka-3.7.0-231F20?logo=apachekafka&logoColor=white)](https://kafka.apache.org)
[![Docker](https://img.shields.io/badge/Docker-Compose-2496ED?logo=docker&logoColor=white)](https://docs.docker.com/compose)
[![PRs Welcome](https://img.shields.io/badge/PRs-welcome-brightgreen)](./CONTRIBUTING.md)

</div>

---

<div align="center">
  <div style="display: flex; justify-content: center; align-items: center; gap: 24px; flex-wrap: wrap;">

  <a href="https://buymeacoffee.com/recipevisualizer" target="_blank" rel="noopener noreferrer">
    <img src="https://cdn.buymeacoffee.com/buttons/v2/default-yellow.png" style="height: 60px; width: auto;" alt="Buy Me A Coffee" />
  </a>

  <a href="https://paypal.me/Abdellm" target="_blank" rel="noopener noreferrer">
    <img src="https://www.paypalobjects.com/en_US/i/btn/btn_donateCC_LG.gif" style="height: 60px; width: auto;" alt="Donate with PayPal" />
  </a>

  </div>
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

<div align="center">
  <div style="max-width: 820px; margin: 0 auto; text-align: left; color: #334155; font-size: 16px; line-height: 1.7;">

Most growing companies run their business on **eight to twelve disconnected tools** — a CRM here, an ERP there, a helpdesk, a payroll system, a spreadsheet for procurement, another tool for projects. Every handoff between them is manual. Every customer record lives in three places. Every month-end close is a detective story.

<p align="center" style="color:#0F172A; font-size:22px; font-weight:800; margin: 28px 0;"><span style="color:#0EA5A4;">Opseron exists to end that.</span></p>

It is a **single, unified enterprise platform** covering sales, operations, finance, supply chain, people, and analytics on one codebase, one data model, one event bus, and one permission system.

  </div>
</div>

<table align="center" cellpadding="8" cellspacing="8" style="border-collapse: separate; border-spacing: 16px 16px; max-width: 1100px; margin-top: 8px;">
  <tr>
    <td style="border: 1px solid #e2e8f0; border-radius: 16px; padding: 22px 20px; width: 33%; background: #ffffff; box-shadow: 0 4px 20px rgba(15, 23, 42, 0.06); text-align: center; vertical-align: top;">
      <img src="docs/icons/workflow.svg" alt="Quote to Cash" width="42" />
      <p style="margin: 10px 0 6px; color: #0F172A; font-weight: 800;">One automated flow</p>
      <p style="margin: 0; color: #4B5563; font-size: 13.5px; line-height: 1.5;">A quote accepted creates a project. The project ships — an invoice is generated. It gets paid — the accounting entry posts. No integrations to configure. No data silos. No manual handoffs.</p>
    </td>
    <td style="border: 1px solid #e2e8f0; border-radius: 16px; padding: 22px 20px; width: 33%; background: linear-gradient(180deg, #F0FDFA 0%, #FFFFFF 100%); text-align: center; vertical-align: top;">
      <img src="docs/icons/copilot.svg" alt="AI-native" width="42" />
      <p style="margin: 10px 0 6px; color: #0F172A; font-weight: 800;">AI-native, not AI-added</p>
      <p style="margin: 0; color: #4B5563; font-size: 13.5px; line-height: 1.5;">A copilot lives inside every module — drafting proposals, flagging churn risk, explaining anomalies, recommending the next best action. Not a chat bolted onto the side.</p>
    </td>
    <td style="border: 1px solid #e2e8f0; border-radius: 16px; padding: 22px 20px; width: 33%; background: #ffffff; box-shadow: 0 4px 20px rgba(15, 23, 42, 0.06); text-align: center; vertical-align: top;">
      <img src="docs/icons/global.svg" alt="Global & Enterprise" width="42" />
      <p style="margin: 10px 0 6px; color: #0F172A; font-weight: 800;">Built for the global mid-market</p>
      <p style="margin: 0; color: #4B5563; font-size: 13.5px; line-height: 1.5;">Multi-tenant with branch hierarchies, role-based and ABAC permissions, GDPR and CNDP (Morocco's data protection law) built in, Arabic RTL UI, and fiscal frameworks for Morocco alongside configurable global tax.</p>
    </td>
  </tr>
</table>

> **Why open source?** Opseron has been built in the open — **more than 1,700 commits** shipped before we ever called it ready to share. We believe enterprise software should be owned by its users, so the full history, every decision, and every line of code are public. Opseron's source is auditable and improvable by everyone — while the project stays sustainable through [GitHub Sponsors](#support-the-project).

---

## What's Inside

Six domains, one codebase, one experience — swap your siloed tool stack for a single platform where every operation already knows each other.

<table align="center" cellpadding="8" cellspacing="8" style="border-collapse: separate; border-spacing: 16px 16px; max-width: 1100px;">
  <tr>
    <td style="border: 1px solid #e2e8f0; border-radius: 16px; padding: 24px 20px; width: 33%; background: #ffffff; box-shadow: 0 4px 20px rgba(15, 23, 42, 0.06); text-align: center; vertical-align: top;">
      <img src="docs/icons/sales.svg" alt="Sales" width="44" /><br/>
      <p style="margin: 10px 0 6px; color: #0F172A; font-weight: 800; font-size: 17px;">Sales &amp; Revenue</p>
      <p style="margin: 0 0 12px; color: #4B5563; font-size: 14px; line-height: 1.5;">Leads · Presales · Quotations · CRM · Vendors · Marketing · Commerce</p>
      <p style="margin: 0; display: inline-block; background: #F0FDFA; color: #0EA5A4; border: 1px solid #99F6E4; border-radius: 999px; padding: 2px 12px; font-size: 12px; font-weight: 600;">Replaces Salesforce · HubSpot</p>
    </td>
    <td style="border: 1px solid #e2e8f0; border-radius: 16px; padding: 24px 20px; width: 33%; background: #ffffff; box-shadow: 0 4px 20px rgba(15, 23, 42, 0.06); text-align: center; vertical-align: top;">
      <img src="docs/icons/operations.svg" alt="Operations" width="46" />
      <p style="margin: 10px 0 6px; color: #0F172A; font-weight: 800; font-size: 17px;">Operations &amp; Delivery</p>
      <p style="margin: 0 0 12px; color: #4B5563; font-size: 14px; line-height: 1.5;">Projects · Tickets · Workflows · Knowledge · Collaboration · MRP</p>
      <p style="margin: 0; display: inline-block; background: #F0FDFA; color: #0EA5A4; border: 1px solid #99F6E4; border-radius: 999px; padding: 2px 12px; font-size: 12px; font-weight: 600;">Replaces Jira · Zendesk · Odoo Mfg</p>
    </td>
    <td style="border: 1px solid #e2e8f0; border-radius: 16px; padding: 24px 20px; width: 33%; background: #ffffff; box-shadow: 0 4px 20px rgba(15, 23, 42, 0.06); text-align: center; vertical-align: top;">
      <img src="docs/icons/finance.svg" alt="Finance" width="46" />
      <p style="margin: 10px 0 6px; color: #0F172A; font-weight: 800; font-size: 17px;">Finance &amp; Spend</p>
      <p style="margin: 0 0 12px; color: #4B5563; font-size: 14px; line-height: 1.5;">Finance · Payroll · Procurement</p>
      <p style="margin: 0; display: inline-block; background: #F0FDFA; color: #0EA5A4; border: 1px solid #99F6E4; border-radius: 999px; padding: 2px 12px; font-size: 12px; font-weight: 600;">Replaces SAP FI · QuickBooks</p>
    </td>
  </tr>
  <tr>
    <td style="border: 1px solid #e2e8f0; border-radius: 16px; padding: 24px 20px; width: 33%; background: #ffffff; box-shadow: 0 4px 20px rgba(15, 23, 42, 0.06); text-align: center; vertical-align: top;">
      <img src="docs/icons/people.svg" alt="People" width="46" />
      <p style="margin: 10px 0 6px; color: #0F172A; font-weight: 800; font-size: 17px;">People &amp; Talent</p>
      <p style="margin: 0 0 12px; color: #4B5563; font-size: 14px; line-height: 1.5;">HR · Onboarding</p>
      <p style="margin: 0; display: inline-block; background: #F0FDFA; color: #0EA5A4; border: 1px solid #99F6E4; border-radius: 999px; padding: 2px 12px; font-size: 12px; font-weight: 600;">Replaces BambooHR · Sage HR</p>
    </td>
    <td style="border: 1px solid #e2e8f0; border-radius: 16px; padding: 24px 20px; width: 33%; background: #ffffff; box-shadow: 0 4px 20px rgba(15, 23, 42, 0.06); text-align: center; vertical-align: top;">
      <img src="docs/icons/growth.svg" alt="Growth" width="46" />
      <p style="margin: 10px 0 6px; color: #0F172A; font-weight: 800; font-size: 17px;">Growth &amp; Insight</p>
      <p style="margin: 0 0 12px; color: #4B5563; font-size: 14px; line-height: 1.5;">Reports · Analytics (BI)</p>
      <p style="margin: 0; display: inline-block; background: #F0FDFA; color: #0EA5A4; border: 1px solid #99F6E4; border-radius: 999px; padding: 2px 12px; font-size: 12px; font-weight: 600;">Replaces Tableau · Power BI</p>
    </td>
    <td style="border: 1px solid #e2e8f0; border-radius: 16px; padding: 24px 20px; width: 33%; background: #ffffff; box-shadow: 0 4px 20px rgba(15, 23, 42, 0.06); text-align: center; vertical-align: top;">
      <img src="docs/icons/platform.svg" alt="Platform" width="46" />
      <p style="margin: 10px 0 6px; color: #0F172A; font-weight: 800; font-size: 17px;">Platform &amp; AI</p>
      <p style="margin: 0 0 12px; color: #4B5563; font-size: 14px; line-height: 1.5;">Config · Developer · Integration · Compliance · Launcher · Service · <strong>AI Copilot</strong></p>
      <p style="margin: 0; display: inline-block; background: #F0FDFA; color: #0EA5A4; border: 1px solid #99F6E4; border-radius: 999px; padding: 2px 12px; font-size: 12px; font-weight: 600;">Replaces many SaaS tools</p>
    </td>
  </tr>
</table>

#### Standout Features

<table align="center" cellpadding="8" cellspacing="8" style="border-collapse: separate; border-spacing: 16px 16px; max-width: 1100px;">
  <tr>
    <td style="border: 1px solid #e2e8f0; border-radius: 16px; padding: 20px; width: 33%; background: linear-gradient(180deg, #F0FDFA 0%, #FFFFFF 100%); text-align: center; vertical-align: top;">
      <img src="docs/icons/copilot.svg" alt="AI Copilot" width="40" />
      <p style="margin: 8px 0 4px; color: #0F172A; font-weight: 800;">AI Copilot everywhere</p>
      <p style="margin: 0; color: #4B5563; font-size: 13.5px; line-height: 1.5;">5 providers (Gemini, OpenAI, Anthropic, OpenRouter, Ollama) with automatic fallback, streaming SSE, and per-module skill packs.</p>
    </td>
    <td style="border: 1px solid #e2e8f0; border-radius: 16px; padding: 20px; width: 33%; background: linear-gradient(180deg, #F0FDFA 0%, #FFFFFF 100%); text-align: center; vertical-align: top;">
      <img src="docs/icons/workflow.svg" alt="Workflow Automation" width="40" />
      <p style="margin: 8px 0 4px; color: #0F172A; font-weight: 800;">Automation engine</p>
      <p style="margin: 0; color: #4B5563; font-size: 13.5px; line-height: 1.5;">Visual drag-and-drop editor (XYFlow) with 6 trigger types and 12 action types. No-code business rules, end to end.</p>
    </td>
    <td style="border: 1px solid #e2e8f0; border-radius: 16px; padding: 20px; width: 33%; background: #ffffff; text-align: center; vertical-align: top;">
      <img src="docs/icons/widgets.svg" alt="Dashboards" width="40" />
      <p style="margin: 8px 0 4px; color: #0F172A; font-weight: 800;">15 dashboard widget types</p>
      <p style="margin: 0; color: #4B5563; font-size: 13.5px; line-height: 1.5;">KPI, charts, gauges, maps, org charts and more — all role-gated and tenant-scoped.</p>
    </td>
  </tr>
  <tr>
    <td style="border: 1px solid #e2e8f0; border-radius: 16px; padding: 20px; width: 33%; background: #ffffff; text-align: center; vertical-align: top;">
      <img src="docs/icons/relationship.svg" alt="Relationship Engine" width="40" />
      <p style="margin: 8px 0 4px; color: #0F172A; font-weight: 800;">Relationship engine</p>
      <p style="margin: 0; color: #4B5563; font-size: 13.5px; line-height: 1.5;">Objects relate one-to-one, one-to-many, and many-to-many — visualized as an interactive graph.</p>
    </td>
    <td style="border: 1px solid #e2e8f0; border-radius: 16px; padding: 20px; width: 33%; background: #ffffff; text-align: center; vertical-align: top;">
      <img src="docs/icons/security.svg" alt="Enterprise Security" width="40" />
      <p style="margin: 8px 0 4px; color: #0F172A; font-weight: 800;">Enterprise security</p>
      <p style="margin: 0; color: #4B5563; font-size: 13.5px; line-height: 1.5;">JWT auth, MFA, ABAC permissions, branch-level access, per-service least-privilege DB roles, and merkle-anchored audit.</p>
    </td>
    <td style="border: 1px solid #e2e8f0; border-radius: 16px; padding: 20px; width: 33%; background: #ffffff; text-align: center; vertical-align: top;">
      <img src="docs/icons/global.svg" alt="Global & Local" width="40" />
      <p style="margin: 8px 0 4px; color: #0F172A; font-weight: 800;">Global &amp; local</p>
      <p style="margin: 0; color: #4B5563; font-size: 13.5px; line-height: 1.5;">6-language public site, French/English/Arabic (RTL) UI, GDPR + CNDP compliance, and configurable tax frameworks.</p>
    </td>
  </tr>
  <tr>
    <td style="border: 1px solid #e2e8f0; border-radius: 16px; padding: 20px; width: 33%; background: #ffffff; text-align: center; vertical-align: top;">
      <img src="docs/icons/realtime.svg" alt="Real-time" width="40" />
      <p style="margin: 8px 0 4px; color: #0F172A; font-weight: 800;">Real-time</p>
      <p style="margin: 0; color: #4B5563; font-size: 13.5px; line-height: 1.5;">Kafka event bus + WebSockets. No page refreshes, ever.</p>
    </td>
    <td colspan="2" style="border: none; text-align: center;"></td>
  </tr>
</table>

---

<table align="center" cellpadding="10" cellspacing="10" style="border-collapse: separate; border-spacing: 20px 20px; max-width: 1100px;">
  <tr>
    <td style="border: 1px solid #e2e8f0; border-radius: 16px; padding: 12px; width: 50%; background: #ffffff; box-shadow: 0 4px 20px rgba(15, 23, 42, 0.06); text-align: center; vertical-align: top;">
      <a href="docs/screenshots/dashboard.png"><img src="docs/screenshots/dashboard.png" alt="Dashboard" style="max-width: 100%; max-height: 320px; height: auto; border-radius: 10px;" /></a>
      <p style="margin: 10px 0 4px; color: #0F172A;"><strong>Dashboard</strong></p>
      <p style="margin: 0 0 6px; color: #6B7280; font-size: 13px;">Live KPIs, charts, and widgets</p>
    </td>
    <td style="border: 1px solid #e2e8f0; border-radius: 16px; padding: 12px; width: 50%; background: #ffffff; box-shadow: 0 4px 20px rgba(15, 23, 42, 0.06); text-align: center; vertical-align: top;">
      <a href="docs/screenshots/app-launcher.png"><img src="docs/screenshots/app-launcher.png" alt="App Launcher" style="max-width: 100%; max-height: 320px; height: auto; border-radius: 10px;" /></a>
      <p style="margin: 8px 0 4px; color: #0F172A;"><strong>App Launcher</strong></p>
      <p style="margin: 0 0 6px; color: #6B7280; font-size: 13px;">Every module, one click away</p>
    </td>
  </tr>
  <tr>
    <td style="border: 1px solid #e2e8f0; border-radius: 16px; padding: 12px; width: 50%; background: #ffffff; box-shadow: 0 4px 20px rgba(15, 23, 42, 0.06); text-align: center; vertical-align: top;">
      <a href="docs/screenshots/leads.png"><img src="docs/screenshots/leads.png" alt="Leads" style="max-width: 100%; max-height: 320px; height: auto; border-radius: 10px;" /></a>
      <p style="margin: 8px 0 4px; color: #0F172A;"><strong>Leads</strong></p>
      <p style="margin: 0 0 6px; color: #6B7280; font-size: 13px;">Pipeline &amp; AI-assisted qualification</p>
    </td>
    <td style="border: 1px solid #e2e8f0; border-radius: 16px; padding: 12px; width: 50%; background: #ffffff; box-shadow: 0 4px 20px rgba(15, 23, 42, 0.06); text-align: center; vertical-align: top;">
      <a href="docs/screenshots/ai-copilot.png"><img src="docs/screenshots/ai-copilot.png" alt="AI Copilot" style="max-width: 100%; max-height: 320px; height: auto; border-radius: 10px;" /></a>
      <p style="margin: 8px 0 4px; color: #0F172A;"><strong>AI Copilot</strong></p>
      <p style="margin: 0 0 6px; color: #6B7280; font-size: 13px;">Inline insights &amp; actions</p>
    </td>
  </tr>
  <tr>
    <td style="border: 1px solid #e2e8f0; border-radius: 16px; padding: 12px; width: 50%; background: #ffffff; box-shadow: 0 4px 20px rgba(15, 23, 42, 0.06); text-align: center; vertical-align: top;">
      <a href="docs/screenshots/projects.png"><img src="docs/screenshots/projects.png" alt="Projects" style="max-width: 100%; max-height: 320px; height: auto; border-radius: 10px;" /></a>
      <p style="margin: 8px 0 4px; color: #0F172A;"><strong>Projects</strong></p>
      <p style="margin: 0 0 6px; color: #6B7280; font-size: 13px;">Kanban &amp; task tracking</p>
    </td>
    <td style="border: 1px solid #e2e8f0; border-radius: 16px; padding: 12px; width: 50%; background: #ffffff; box-shadow: 0 4px 20px rgba(15, 23, 42, 0.06); text-align: center; vertical-align: top;">
      <a href="docs/screenshots/workflow.png"><img src="docs/screenshots/workflow.png" alt="Workflow Automation" style="max-width: 100%; max-height: 320px; height: auto; border-radius: 10px;" /></a>
      <p style="margin: 8px 0 4px; color: #0F172A;"><strong>Workflow Automation</strong></p>
      <p style="margin: 0 0 6px; color: #6B7280; font-size: 13px;">No-code rules</p>
    </td>
  </tr>
  <tr>
    <td style="border: 1px solid #e2e8f0; border-radius: 16px; padding: 12px; width: 50%; background: #ffffff; box-shadow: 0 4px 20px rgba(15, 23, 42, 0.06); text-align: center; vertical-align: top;">
      <a href="docs/screenshots/finance.png"><img src="docs/screenshots/finance.png" alt="Finance" style="max-width: 100%; max-height: 320px; height: auto; border-radius: 10px;" /></a>
      <p style="margin: 8px 0 4px; color: #0F172A;"><strong>Finance</strong></p>
      <p style="margin: 0 0 6px; color: #6B7280; font-size: 13px;">Invoicing, payments, payroll</p>
    </td>
    <td style="border: 1px solid #e2e8f0; border-radius: 16px; padding: 12px; width: 50%; background: #ffffff; box-shadow: 0 4px 20px rgba(15, 23, 42, 0.06); text-align: center; vertical-align: top;">
      <a href="docs/screenshots/relationship-graph.png"><img src="docs/screenshots/relationship-graph.png" alt="Relationship Graph" style="max-width: 100%; max-height: 320px; height: auto; border-radius: 10px;" /></a>
      <p style="margin: 8px 0 4px; color: #0F172A;"><strong>Relationship Graph</strong></p>
      <p style="margin: 0 0 6px; color: #6B7280; font-size: 13px;">Objects, connected</p>
    </td>
  </tr>
</table>

> **Screenshots live in [`docs/screenshots/`](./docs/screenshots)** — drop PNG captures with the exact filenames above and they render here automatically. Each image keeps its natural aspect ratio (never squeezed), scaled to fit and capped at 320px tall; click any image to open the full-size capture.

---

## Key Numbers

<table align="center" cellpadding="10" cellspacing="10" style="border-collapse: separate; border-spacing: 16px 16px; max-width: 1100px;">
  <tr>
    <td style="border: 1px solid #e2e8f0; border-radius: 16px; padding: 24px 16px; width: 33%; background: #ffffff; box-shadow: 0 4px 20px rgba(15, 23, 42, 0.05); text-align: center; vertical-align: top;">
      <img src="docs/icons/server.svg" alt="Backend services" width="36" />
      <h3 style="margin: 8px 0 2px; color: #0EA5A4; font-size: 30px;">9</h3>
      <p style="margin: 0; color: #64748B; font-size: 13px;">Backend services<br/><span style="color:#94A3B8;">8 Node + 1 Go</span></p>
    </td>
    <td style="border: 1px solid #e2e8f0; border-radius: 16px; padding: 20px 16px; width: 33%; background: #ffffff; box-shadow: 0 4px 20px rgba(15, 23, 42, 0.05); text-align: center; vertical-align: top;">
      <img src="docs/icons/modules.svg" alt="Frontend packages" width="36" />
      <h3 style="margin: 8px 0 2px; color: #0EA5A4; font-size: 30px;">25</h3>
      <p style="margin: 0; color: #64748B; font-size: 13px;">Frontend packages<br/><span style="color:#94A3B8;">22 modules + shell + shared + website</span></p>
    </td>
    <td style="border: 1px solid #e2e8f0; border-radius: 16px; padding: 20px 16px; width: 33%; background: #ffffff; box-shadow: 0 4px 20px rgba(15, 23, 42, 0.05); text-align: center; vertical-align: top;">
      <img src="docs/icons/widgets.svg" alt="Dashboard widgets" width="36" />
      <h3 style="margin: 8px 0 2px; color: #0EA5A4; font-size: 30px;">15</h3>
      <p style="margin: 0; color: #64748B; font-size: 13px;">Dashboard widget types</p>
    </td>
  </tr>
  <tr>
    <td style="border: 1px solid #e2e8f0; border-radius: 16px; padding: 20px 16px; width: 33%; background: #ffffff; box-shadow: 0 4px 20px rgba(15, 23, 42, 0.05); text-align: center; vertical-align: top;">
      <img src="docs/icons/workflow.svg" alt="Workflow triggers/actions" width="36" />
      <h3 style="margin: 8px 0 2px; color: #0EA5A4; font-size: 30px;">6 / 12+</h3>
      <p style="margin: 0; color: #64748B; font-size: 13px;">Workflow trigger / action types</p>
    </td>
    <td style="border: 1px solid #e2e8f0; border-radius: 16px; padding: 20px 16px; width: 33%; background: #ffffff; box-shadow: 0 4px 20px rgba(15, 23, 42, 0.05); text-align: center; vertical-align: top;">
      <img src="docs/icons/copilot.svg" alt="AI providers" width="36" />
      <h3 style="margin: 8px 0 2px; color: #0EA5A4; font-size: 30px;">5</h3>
      <p style="margin: 0; color: #64748B; font-size: 13px;">AI providers<br/><span style="color:#94A3B8;">Gemini · OpenAI · Anthropic · OpenRouter · Ollama</span></p>
    </td>
    <td style="border: 1px solid #e2e8f0; border-radius: 16px; padding: 20px 16px; width: 33%; background: #ffffff; box-shadow: 0 4px 20px rgba(15, 23, 42, 0.05); text-align: center; vertical-align: top;">
      <img src="docs/icons/plug.svg" alt="External integrations" width="36" />
      <h3 style="margin: 8px 0 2px; color: #0EA5A4; font-size: 30px;">5+</h3>
      <p style="margin: 0; color: #64748B; font-size: 13px;">External integrations<br/><span style="color:#94A3B8;">Stripe · Salesforce · Slack · Microsoft 365 · Xero</span></p>
    </td>
  </tr>
  <tr>
    <td style="border: 1px solid #e2e8f0; border-radius: 16px; padding: 20px 16px; width: 33%; background: #ffffff; box-shadow: 0 4px 20px rgba(15, 23, 42, 0.05); text-align: center; vertical-align: top;">
      <img src="docs/icons/layers.svg" alt="Network isolation layers" width="36" />
      <h3 style="margin: 8px 0 2px; color: #0EA5A4; font-size: 30px;">3</h3>
      <p style="margin: 0; color: #64748B; font-size: 13px;">Network isolation layers</p>
    </td>
    <td style="border: 1px solid #e2e8f0; border-radius: 16px; padding: 20px 16px; width: 33%; background: #ffffff; box-shadow: 0 4px 20px rgba(15, 23, 42, 0.05); text-align: center; vertical-align: top;">
      <img src="docs/icons/database.svg" alt="Database roles" width="36" />
      <h3 style="margin: 8px 0 2px; color: #0EA5A4; font-size: 30px;">30+</h3>
      <p style="margin: 0; color: #64748B; font-size: 13px;">Database roles<br/><span style="color:#94A3B8;">least-privilege, one per service</span></p>
    </td>
    <td style="border: 1px solid #e2e8f0; border-radius: 16px; padding: 20px 16px; width: 33%; background: #ffffff; box-shadow: 0 4px 20px rgba(15, 23, 42, 0.05); text-align: center; vertical-align: top;">
      <img src="docs/icons/languages.svg" alt="Languages" width="36" />
      <h3 style="margin: 8px 0 2px; color: #0EA5A4; font-size: 30px;">6</h3>
      <p style="margin: 0; color: #64748B; font-size: 13px;">Languages<br/><span style="color:#94A3B8;">EN · FR · DE · ES · ZH · AR</span></p>
    </td>
  </tr>
</table>

---

## Technical Depth

> **Architecture, platform map, service mesh, events, stack, repo structure, CI/CD, security — all the deep technical details live in [`ARCHITECTURE.md`](./ARCHITECTURE.md).** Everything below is a quick taste.

<table align="center" cellpadding="10" cellspacing="10" style="border-collapse: separate; border-spacing: 16px 16px; max-width: 1100px;">
  <tr>
    <td style="border: 1px solid #e2e8f0; border-radius: 16px; padding: 20px; width: 33%; background: #ffffff; box-shadow: 0 4px 20px rgba(15, 23, 42, 0.06); text-align: center; vertical-align: top;">
      <img src="docs/icons/modules.svg" alt="Monorepo" width="40" />
      <p style="margin: 8px 0 4px; color: #0F172A; font-weight: 800;">Monorepo</p>
      <p style="margin: 0; color: #4B5563; font-size: 13.5px; line-height: 1.5;">pnpm workspaces · 9 services · 25 frontend packages</p>
    </td>
    <td style="border: 1px solid #e2e8f0; border-radius: 16px; padding: 20px; width: 33%; background: linear-gradient(180deg, #F0FDFA 0%, #FFFFFF 100%); text-align: center; vertical-align: top;">
      <img src="docs/icons/realtime.svg" alt="Event-driven" width="40" />
      <p style="margin: 8px 0 4px; color: #0F172A; font-weight: 800;">Event-driven</p>
      <p style="margin: 0; color: #4B5563; font-size: 13.5px; line-height: 1.5;">Kafka + versioned envelope (ADR-003) · idempotent consumers</p>
    </td>
    <td style="border: 1px solid #e2e8f0; border-radius: 16px; padding: 20px; width: 33%; background: #ffffff; box-shadow: 0 4px 20px rgba(15, 23, 42, 0.06); text-align: center; vertical-align: top;">
      <img src="docs/icons/platform.svg" alt="Micro-frontends" width="40" />
      <p style="margin: 8px 0 4px; color: #0F172A; font-weight: 800;">Micro-frontends</p>
      <p style="margin: 0; color: #4B5563; font-size: 13.5px; line-height: 1.5;">One Vite shell · 22 modules · shared tokens, queries, i18n</p>
    </td>
  </tr>
  <tr>
    <td style="border: 1px solid #e2e8f0; border-radius: 16px; padding: 20px; width: 33%; background: #ffffff; box-shadow: 0 4px 20px rgba(15, 23, 42, 0.06); text-align: center; vertical-align: top;">
      <img src="docs/icons/database.svg" alt="Least-privilege DB" width="40" />
      <p style="margin: 8px 0 4px; color: #0F172A; font-weight: 800;">Least-privilege DB</p>
      <p style="margin: 0; color: #4B5563; font-size: 13.5px; line-height: 1.5;">1 Postgres · 1 role per service · own tables only</p>
    </td>
    <td style="border: 1px solid #e2e8f0; border-radius: 16px; padding: 20px; width: 33%; background: #ffffff; box-shadow: 0 4px 20px rgba(15, 23, 42, 0.06); text-align: center; vertical-align: top;">
      <img src="docs/icons/security.svg" alt="Security-first" width="40" />
      <p style="margin: 8px 0 4px; color: #0F172A; font-weight: 800;">Security-first</p>
      <p style="margin: 0; color: #4B5563; font-size: 13.5px; line-height: 1.5;">distroless auth · read-only FS · dropped capabilities</p>
    </td>
    <td style="border: 1px solid #e2e8f0; border-radius: 16px; padding: 20px; width: 33%; background: #ffffff; box-shadow: 0 4px 20px rgba(15, 23, 42, 0.06); text-align: center; vertical-align: top;">
      <img src="docs/icons/layers.svg" alt="Network layers" width="40" />
      <p style="margin: 8px 0 4px; color: #0F172A; font-weight: 800;">3 network layers</p>
      <p style="margin: 0; color: #4B5563; font-size: 13.5px; line-height: 1.5;">gateway-only exposure · tenant &amp; branch isolation</p>
    </td>
  </tr>
</table>

<div align="center" style="max-width: 1100px; margin: 20px auto 0; padding: 14px 20px; border: 1px solid #E0F2FE; border-radius: 12px; background: #F0F9FF; color: #0369A1; font-size: 14px;">

**Quick stack:** React 19 · Vite 7 · Express 5 · Go/Gin · PostgreSQL 16 · Redis 7 · Kafka 3.7 · BullMQ · Drizzle ORM · Zod · Tailwind CSS 4 · Docker Compose · GitHub Actions

</div>

---

## Quick Start

```bash
git clone https://github.com/Init-Abdellm/Opseron.git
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
- **Discussions:** open a [GitHub Discussion](https://github.com/Init-Abdellm/Opseron/discussions) for questions and ideas.

---

## Support the Project

Opseron is **free and open source** (AGPL-3.0). If it saves you money, time, or sanity, here's how you can give back:

<table align="center" cellpadding="10" cellspacing="10" style="border-collapse: separate; border-spacing: 16px 16px; max-width: 1100px; margin-top: 8px;">
  <tr>
    <td style="border: 1px solid #e2e8f0; border-radius: 14px; padding: 20px 16px; width: 50%; background: #ffffff; box-shadow: 0 4px 20px rgba(15, 23, 42, 0.06); text-align: center; vertical-align: top;">
      <img src="docs/icons/star.svg" alt="Star" width="32" />
      <p style="margin: 10px 0 4px; color: #0F172A; font-weight: 800;">Star the repo</p>
      <p style="margin: 0; color: #4B5563; font-size: 13.5px; line-height: 1.5;">It helps others discover it.</p>
    </td>
    <td style="border: 1px solid #e2e8f0; border-radius: 14px; padding: 20px 16px; width: 50%; background: linear-gradient(180deg, #F0FDFA 0%, #FFFFFF 100%); text-align: center; vertical-align: top;">
      <img src="docs/icons/github.svg" alt="GitHub Sponsors" width="32" />
      <p style="margin: 10px 0 4px; color: #0F172A; font-weight: 800;">Sponsor via GitHub Sponsors</p>
      <p style="margin: 0; color: #4B5563; font-size: 13.5px; line-height: 1.5;">Keeps development funded and sustainable. <a href="https://github.com/sponsors/Init-Abdellm">Become a sponsor</a>.</p>
    </td>
  </tr>
  <tr>
    <td style="border: 1px solid #e2e8f0; border-radius: 14px; padding: 20px 16px; width: 50%; background: #ffffff; box-shadow: 0 4px 20px rgba(15, 23, 42, 0.06); text-align: center; vertical-align: top;">
      <img src="docs/icons/bug.svg" alt="Report bugs" width="32" />
      <p style="margin: 10px 0 4px; color: #0F172A; font-weight: 800;">Report bugs &amp; open PRs</p>
      <p style="margin: 0; color: #4B5563; font-size: 13.5px; line-height: 1.5;">Every contribution counts.</p>
    </td>
    <td style="border: 1px solid #e2e8f0; border-radius: 14px; padding: 20px 16px; width: 50%; background: #ffffff; box-shadow: 0 4px 20px rgba(15, 23, 42, 0.06); text-align: center; vertical-align: top;">
      <img src="docs/icons/share.svg" alt="Spread the word" width="32" />
      <p style="margin: 10px 0 4px; color: #0F172A; font-weight: 800;">Spread the word</p>
      <p style="margin: 0; color: #4B5563; font-size: 13.5px; line-height: 1.5;">Tell your network about a real open-source alternative to the big ERP suites.</p>
    </td>
  </tr>
</table>

<div align="center">
  <div style="display: flex; justify-content: center; align-items: center; gap: 16px; flex-wrap: wrap; margin-top: 2px;">

  <a href="https://buymeacoffee.com/recipevisualizer" target="_blank" rel="noopener noreferrer">
    <img src="https://cdn.buymeacoffee.com/buttons/v2/default-yellow.png" style="height: 32px; width: auto;" alt="Buy Me A Coffee" />
  </a>

  <a href="https://paypal.me/Abdellm" target="_blank" rel="noopener noreferrer">
    <img src="https://www.paypalobjects.com/en_US/i/btn/btn_donateCC_LG.gif" style="height: 32px; width: auto;" alt="Donate with PayPal" />
  </a>

  </div>
</div>

---

## License

**Opseron** is licensed under the [GNU Affero General Public License v3.0](./LICENSE).

In short: you are free to use, modify, and distribute Opseron, provided any network-facing modified version also makes its source code available under AGPL-3.0. This protects the community and ensures improvements flow back. See [`LICENSE`](./LICENSE) for the full terms.

---

<div align="center">

**Opseron** — built for the businesses that power the world's economy.

*Casablanca · Morocco · 2026*

</div>
