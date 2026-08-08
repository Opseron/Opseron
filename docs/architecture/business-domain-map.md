# Business Domain Map

**Date**: 2026-07-30 | **Author**: Agent 0.2 — Business Domain Architect

## Domain Overview

```
┌────────────────────────────────────────────────────────────────┐
│                     OPSERON PLATFORM                            │
│                                                                │
│  ┌──────────┐ ┌──────────┐ ┌──────────┐ ┌──────────────────┐  │
│  │  SALES   │ │  OPS     │ │  FINANCE │ │     PEOPLE       │  │
│  │  (CRM)   │ │ (PM/TS)  │ │  (ERP)   │ │     (HR)         │  │
│  ├──────────┤ ├──────────┤ ├──────────┤ ├──────────────────┤  │
│  │Leads     │ │Projects  │ │GL/AP/AR  │ │Employees         │  │
│  │Opps      │ │Tickets   │ │Invoicing │ │Payroll           │  │
│  │Accounts  │ │Workflows │ │Budget    │ │Recruitment       │  │
│  │Contacts  │ │MRP       │ │Fixed Ast │ │Performance       │  │
│  │Marketing │ │          │ │Procuremnt│ │Teams/Collab      │  │
│  │Quotes    │ │          │ │Inventory │ │Notifications     │  │
│  │Catalog   │ │          │ │          │ │                  │  │
│  │Commerce  │ │          │ │          │ │                  │  │
│  │Presales  │ │          │ │          │ │                  │  │
│  │Vendors   │ │          │ │          │ │                  │  │
│  └──────────┘ └──────────┘ └──────────┘ └──────────────────┘  │
│                                                                │
│  ┌────────────────────────────────────────────────────────┐   │
│  │                  PLATFORM                               │   │
│  │  Knowledge │ Reports │ Developer │ Compliance           │   │
│  │  Config    │ AI/Co   │ Integratns│ Files                │   │
│  │  Jobs      │ Launcher │ Service   │                      │   │
│  └────────────────────────────────────────────────────────┘   │
└────────────────────────────────────────────────────────────────┘
```

## Customer Pain → Module Mapping

### Why Would a Customer Buy This?

| Customer Pain | Module | Buying Reason | Department Owner |
|--------------|--------|---------------|------------------|
| Losing leads in Excel | Leads/CRM | "Stop losing deals" | Sales |
| Can't track sales pipeline | Opportunities | "Know what's closing this quarter" | Sales |
| Quotes take too long | Quotations/CPQ | "Close deals faster" | Sales |
| No customer history | CRM Accounts | "Know who we're talking to" | Sales/Support |
| Spreadsheet accounting | Finance | "Trust the numbers" | Finance |
| Late invoice payments | Finance/AR | "Get paid faster" | Finance |
| Inventory mismatch | Procurement/Inventory | "Know what we have" | Operations |
| Production delays | MRP | "Ship on time" | Operations |
| No project visibility | Projects | "Know who's doing what" | Operations |
| Support tickets lost | Tickets | "Never lose a customer issue" | Support |
| Manual employee onboarding | HR | "Onboard in minutes, not days" | HR |
| No performance data | HR/Performance | "Know who's performing" | HR/Managers |
| Can't find documents | Knowledge | "Find everything in one place" | All |
| No business intelligence | Reports/BI | "Know what happened this week" | Executives |
| Security compliance | Compliance | "Pass audits" | Legal/Compliance |
| Custom workflows | Workflows | "Automate without code" | Operations |
| Multiple departments disconnected | All | "One platform for everything" | CTO/CEO |

### Can This Module Disappear?

| Module | Can Disappear? | Absorbed By | Business Impact |
|--------|---------------|-------------|-----------------|
| Compliance | ✅ Yes | Config + Reports | Low — niche regulatory need |
| Developer | ✅ Yes | Config | Low — developer portal can become part of config |
| Vendors | ✅ Yes | Procurement + CRM | Low — vendor data belongs in procurement |
| Presales | ⚠️ Partial | CRM + Projects | Medium — could be CRM activity type + project phase |
| Launcher | ✅ Yes | Shell | Low — app launcher is UI concern |
| Service | ⚠️ Partial | Tickets + Projects | Medium — field service = tickets + scheduling |
| Commerce | ⚠️ Partial | Catalog + Finance | Medium — orders = catalog + invoicing |
| Marketing | ⚠️ Partial | CRM | Medium — campaigns = CRM activities |

### What Business Pain Does It Solve?

| Department | Pain | Solved By |
|-----------|------|-----------|
| Sales | Manual tracking, lost deals, slow quotes | Leads, CRM, Quotations |
| Support | Lost tickets, no SLA, no customer context | Tickets |
| Finance | Spreadsheets, late payments, no audit trail | Finance |
| Operations | Inventory gaps, production delays, no project data | Projects, MRP, Procurement |
| HR | Paper onboarding, no performance data, payroll errors | HR |
| Executive | No visibility, can't answer "what happened" | Reports/BI |
| All | Password fatigue, security compliance | Auth, Compliance |

### Department Ownership Matrix

| Department | Owns | Consumes |
|-----------|-------|----------|
| Sales | Leads, CRM, Quotations, Presales, Marketing | Reports, Knowledge, AI |
| Support | Tickets, Service | CRM, Knowledge, Notifications |
| Finance | Finance, Procurement | Reports, Compliance |
| Operations | Projects, MRP, Inventory | Reports, Notifications |
| HR | HR, Collaboration | Reports, Notifications |
| IT/Admin | Config, Developer, Compliance | Reports, Auth |
| Executive | Reports, AI | All dashboards |

## Strategic Module Assessment

### Core (Must-Have for MVP)
1. **Leads/CRM** — Primary acquisition and retention
2. **Tickets** — Customer support (post-sales)
3. **Finance** — Money in/out (core business need)
4. **Projects** — Service delivery
5. **HR** — People management
6. **Reports** — Decision making

### Growth (Phase 2 Enablement)
7. **MRP** — Manufacturing (depends on customer base needing production)
8. **Marketing** — Campaign automation (depends on lead volume)
9. **Commerce** — E-commerce (depends on B2C/B2B online sales)
10. **Procurement** — Supply chain (depends on inventory scale)

### Platform (Infrastructure)
11. **Auth** — Identity (P0)
12. **Config** — Customization
13. **Knowledge** — Self-service
14. **Compliance** — Regulatory
15. **Developer** — Extensibility
16. **AI/Copilot** — Intelligence layer
