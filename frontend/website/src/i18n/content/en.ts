import type { PageContent } from "../types";

const content: PageContent = {
  home: {
    title: "Opseron — All-in-one ERP, CRM, MRP & HRM platform",
    description:
      "All-in-one ERP, CRM, MRP, HRM, SCM and BI on a single platform — quotes become orders and invoices automatically, live in under 24 hours at mid-market prices.",
    ogTitle: "Every operation. One system.",
    ogDesc:
      "CRM, ERP, MRP, HRM and BI on a single data model. Zero re-entry. Live in under 24 hours.",
    hero: {
      kicker: "THE ENTERPRISE OPERATING SYSTEM",
      titleA: "Every operation.",
      titleEm: "One",
      titleB: "system.",
      sub: "Opseron unifies CRM, ERP, MRP, HRM, SCM and BI on a single platform — so a quote becomes an order, an order becomes an invoice, and nothing is ever typed twice.",
      ctas: [
        { label: "Book a demo", href: "/contact" },
        { label: "Explore the platform", href: "/platform" },
      ],
      note: "No credit card. Deployment in under 24 hours.",
      trust: [
        "Live in < 24h",
        "5× lower TCO than legacy suites",
        "6 languages · full RTL",
        "AI-native core",
      ],
    },
    console: {
      caption: "FIG. 01 — LIVE OPERATIONS CONSOLE",
      label: "OPERATIONS CONSOLE",
      statusLabel: "ALL SYSTEMS",
      statusValue: "NOMINAL",
      healthLabel: "SUITE HEALTH",
      healthValue: "98.4%",
      colLead: "LEAD",
      colPipeline: "PIPELINE",
      colDelivered: "DELIVERED",
      kpiOrders: "ORDERS TODAY",
      kpiRevenue: "REVENUE (YTD)",
      kpiWip: "WORK ORDERS",
      kpiSlots: "CAPACITY",
      feedTitle: "EVENT STREAM — ALL MODULES, ONE PIPE",
      feed: [
        { time: "09:41", text: "Quote Q-2041 accepted · order created · stock reserved" },
        { time: "09:52", text: "WO-1042 completed · finished goods credited to WH-01" },
        { time: "10:07", text: "Order OR-883 shipped · invoice generated · tax applied" },
        { time: "10:19", text: "Invoice INV-521 paid · journal entry posted · reconciled" },
        { time: "10:33", text: "Stock alert: SKU TEX-2201 below reorder point · PO drafted" },
      ],
    },
    ticker: [
      "CRM", "ERP", "MRP", "HRM", "SCM", "BI", "CPQ", "FINANCE",
      "SERVICE DESK", "PROCUREMENT", "MANUFACTURING", "PROJECTS",
    ],
    problem: {
      label: "01 — THE COST OF FRAGMENTATION",
      titleA: "Eight to twelve tools.",
      titleEm: "Zero",
      titleB: "connects them.",
      lede: "Most companies run on a patchwork: accounting software, a CRM, an HR tool, spreadsheets holding it all together. Data gets copied by hand, decisions run on stale numbers, and every subscription quietly adds up.",
      items: [
        {
          title: "Data lives in silos",
          desc: "The CRM holds one version of the customer, the ledger another, inventory a third. Nobody sees the whole picture.",
        },
        {
          title: "Everything is typed twice",
          desc: "The same quote becomes an order, then an invoice, then a journal entry — each time re-entered by a person.",
        },
        {
          title: "Decisions run on stale numbers",
          desc: "Reports are assembled in Excel at month-end. By the time they're done, they describe last month.",
        },
        {
          title: "Subscriptions stack up",
          desc: "Eight to twelve tools cost more than one complete suite — before you pay for the integrations that sort of work.",
        },
      ],
      stats: [
        { value: "8–12", label: "tools replaced by one platform" },
        { value: "40%", label: "of operational time lost to re-entry" },
        { value: "5×", label: "cheaper than legacy enterprise suites" },
        { value: "<24h", label: "from purchase to first invoice" },
      ],
    },
    chain: {
      label: "02 — CONNECTED BY DESIGN",
      titleA: "Accept the quote.",
      titleEm: "Everything else",
      titleB: "follows.",
      lede: "Opseron is one data model wrapped in an event bus. When something happens in one module, every other module already knows — no sync jobs, no middleware, no double entry.",
      steps: [
        {
          title: "Quote accepted",
          desc: "An order is created, stock is reserved, and the sales pipeline updates itself.",
          auto: "AUTOMATIC",
        },
        {
          title: "Order delivered",
          desc: "An invoice is generated with the right tax rules, and inventory decrements in the same instant.",
          auto: "AUTOMATIC",
        },
        {
          title: "Invoice paid",
          desc: "The journal entry is posted, the bank reconciliation opens, and customer health updates.",
          auto: "AUTOMATIC",
        },
        {
          title: "Contract renewed",
          desc: "Recurring billing continues, the support SLA resets, and the account team gets a heads-up.",
          auto: "AUTOMATIC",
        },
      ],
      footer: "No integrations to configure. No scripts to maintain. The chain is the platform.",
    },
    modules: {
      label: "03 — TWENTY-FOUR MODULES, ONE DATA MODEL",
      titleA: "One platform, built like a",
      titleEm: "complete",
      titleB: "system.",
      lede: "Every module shares the same customers, products, teams and events. That is the difference between a suite of tools and an operating system for your company.",
      cta: { label: "See all features", href: "/features" },
    },
    dark: {
      label: "04 — REAL-TIME BY DEFAULT",
      titleA: "Reactions happen in",
      titleEm: "milliseconds,",
      titleB: "not overnight.",
      lede: "A modern company doesn't wait for the nightly batch. Opseron is event-driven at the core — every change is visible to everyone who needs it, instantly.",
      cards: [
        {
          num: "01",
          title: "AI Copilot",
          desc: "An assistant that lives inside your data. It flags the customer about to churn, the stock that runs out in three weeks, the opportunity that won't close.",
          bullets: ["Predictive alerts across modules", "Drafts emails, proposals, summaries", "Plugs into 5 AI providers"],
        },
        {
          num: "02",
          title: "Workflow automation",
          desc: "No-code rules that run your follow-ups: late invoices get dunned, low stock gets reordered, SLA breaches get escalated — by the system, not by a person.",
          bullets: ["Visual builder, zero code", "Triggers on any event", "Full execution history"],
        },
        {
          num: "03",
          title: "Event-driven core",
          desc: "Kafka and WebSockets under the hood. Two people editing the same record are detected live; every user sees changes without refreshing.",
          bullets: ["Real-time notifications", "Conflict detection and resolution", "Event audit for every action"],
        },
      ],
    },
    why: {
      label: "05 — THE MATH",
      titleA: "Enterprise grade.",
      titleEm: "Mid-market",
      titleB: "price.",
      lede: "Legacy suites price their stack per module. Opseron prices the platform. Here is the comparison against the incumbent stacks, per user, per month.",
      table: {
        head: ["PLATFORM", "PRICE / USER / MO", "FULL SUITE", "GO-LIVE"],
        rows: [
          { name: "Opseron", price: "Free", suite: "Yes", deploy: "< 24h", highlight: true },
          { name: "Odoo Standard", price: "$31", suite: "Partial", deploy: "1–4 weeks" },
          { name: "HubSpot Sales Pro", price: "$100", suite: "CRM only", deploy: "Days" },
          { name: "Microsoft Dynamics", price: "$110", suite: "Yes", deploy: "2–6 months" },
          { name: "SAP S/4HANA Cloud", price: "$150–180", suite: "Yes", deploy: "6–18 months" },
          { name: "Salesforce Enterprise", price: "$165", suite: "CRM only", deploy: "2–6 months" },
        ],
      },
      note: "Prices are published list prices, per user per month, for comparable mid-market editions. Your mileage may vary — it usually favors us.",
    },
    blog: {
      label: "06 — FROM THE JOURNAL",
      title: "Notes on running a company.",
      viewAll: "All articles",
    },
    cta: {
      kicker: "READY WHEN YOU ARE",
      titleA: "Run the whole company on",
      titleEm: "one",
      titleB: "system.",
      sub: "See it on your own data in a 30-minute demo. Live deployment in under 24 hours.",
      primary: { label: "Book a demo", href: "/contact" },
      secondary: { label: "Talk to sales", href: "/contact" },
    },
  },

  platform: {
    title: "Platform — unified data, real-time core | Opseron",
    description:
      "Opseron is a single data model wrapped in an event bus: one platform where CRM, ERP, MRP, HRM and BI share customers, products and events in real time.",
    ogTitle: "One data model. Event-driven core.",
    ogDesc:
      "Every module shares the same customers, products, teams and events — in real time.",
    hero: {
      kicker: "THE PLATFORM",
      titleA: "Not a suite of tools.",
      titleEm: "An operating system",
      titleB: "for your company.",
      sub: "Opseron is one data model wrapped in an event bus. When something happens in any module, every other module already knows.",
      ctas: [
        { label: "Book a demo", href: "/contact" },
        { label: "See the features", href: "/features" },
      ],
    },
    pillars: {
      label: "FOUR PRINCIPLES",
      title: "Built the way operations actually work",
      lede: "Every architectural decision traces back to one question: does this remove re-entry, or add it?",
      items: [
        {
          title: "One data model",
          desc: "Customers, products, teams and documents are defined once and shared everywhere. No duplicate masters, no reconciliation.",
        },
        {
          title: "Event-driven core",
          desc: "A typed event bus connects every module. Actions cascade automatically — quote to order to invoice to journal.",
        },
        {
          title: "Real-time by default",
          desc: "Every change streams to the people who need it. Conflict detection is live. Reports describe the present, not last month.",
        },
        {
          title: "Open everywhere",
          desc: "A complete REST API, webhooks, and a plugin system. Your data is yours — export anything, integrate anything.",
        },
      ],
    },
    arch: {
      label: "HOW IT FITS TOGETHER",
      titleA: "Four layers,",
      titleEm: "one",
      titleB: "source of truth.",
      lede: "From your browser to the database, every layer is engineered so that data is written once and trusted everywhere.",
      layers: [
        {
          title: "Applications",
          desc: "Twenty-four modules — CRM, finance, MRP, HR, projects, support and more — on one shared interface and one permission model.",
        },
        {
          title: "Services",
          desc: "Modular services with a single public API behind the gateway. Each domain owns its data; every call is permissioned and audited.",
        },
        {
          title: "Data & events",
          desc: "A single relational schema with an event bus between domains. Kafka streams power notifications, analytics and automation.",
        },
        {
          title: "Infrastructure",
          desc: "Runs on your cloud or ours, in the region you choose. Backups, monitoring, and security updates are handled by the platform.",
        },
      ],
    },
    realtime: {
      label: "THE EVENT BUS",
      title: "Everything is connected to everything",
      lede: "When a quote is accepted, an order is created. When it ships, an invoice. When it's paid, a journal entry. No scripts, no batch jobs, no manual handoffs.",
      bullets: [
        "Quote accepted → order + stock reservation",
        "Order delivered → invoice + inventory decrement",
        "Invoice paid → journal entry + reconciliation",
        "Employee hired → HR record + payroll eligibility",
        "SLA breached → escalation + notification",
      ],
    },
    modules: {
      label: "THE MODULES",
      title: "Twenty-four modules. One system.",
      lede: "Each one is deep on its own. Together they are the difference between software and an operating system.",
      cta: { label: "See all features", href: "/features" },
    },
    global: {
      label: "MADE FOR EVERYWHERE",
      title: "Your company, in your language",
      lede: "Opseron ships with six interface languages, full right-to-left support, multi-currency and multi-entity — so one platform can run a group on three continents.",
      items: [
        {
          title: "Six languages, full RTL",
          desc: "English, Français, Deutsch, Español, 中文 and العربية — including complete right-to-left layout for Arabic.",
        },
        {
          title: "Multi-entity & multi-branch",
          desc: "Run several entities on one instance with fully isolated data, consolidated reporting, and per-branch permissions.",
        },
        {
          title: "Multicurrency",
          desc: "Transactions in any currency with configurable rates, per-entity defaults and real-time consolidation.",
        },
        {
          title: "Data residency you choose",
          desc: "Host in the region your compliance requires. Your data is yours — export it at any time, in open formats.",
        },
      ],
    },
    cta: {
      kicker: "SEE IT MOVE",
      titleA: "Watch the chain",
      titleEm: "react",
      titleB: "in real time.",
      sub: "A 30-minute demo, on your own scenarios, on your own timeline.",
      primary: { label: "Book a demo", href: "/contact" },
      secondary: { label: "Compare pricing", href: "/pricing" },
    },
  },

  features: {
    title: "Features — every module of the Opseron platform",
    description:
      "CRM, quotations and CPQ, finance, HR and payroll, procurement and inventory, manufacturing (MRP), projects, support, AI and automation — all in one platform.",
    ogTitle: "Twenty-four modules, one platform.",
    ogDesc: "From first lead to final ledger — every operation in one system.",
    hero: {
      kicker: "THE FEATURES",
      titleA: "Deep in every domain.",
      titleEm: "United",
      titleB: "in one system.",
      sub: "Each module is serious on its own. Together they share one data model — which is what makes the whole company run as one.",
      ctas: [
        { label: "Book a demo", href: "/contact" },
        { label: "See the platform", href: "/platform" },
      ],
    },
    groups: [
      {
        id: "crm-sales",
        num: "01",
        title: "CRM & Sales",
        desc: "From first touch to signed contract — with the context that wins deals.",
        items: [
          "Lead capture from any source: web, phone, email, event, social",
          "Pipeline with stages, owners and probability-weighted forecasts",
          "Behavioral lead scoring that tells you who to call today",
          "Territories and teams with role-based access",
          "Customer health scores with at-risk signals",
          "AI recommendations for the next best action on every deal",
        ],
      },
      {
        id: "cpq-quotations",
        num: "02",
        title: "Quotations & CPQ",
        desc: "Professional quotes in minutes, approved and signed without leaving the platform.",
        items: [
          "Quote builder with price, discount and margin rules",
          "Approval workflows with configurable thresholds",
          "Electronic signature and quote-view tracking (who opened it, when, from where)",
          "CPQ rules: inclusions, exclusions, recommendations",
          "Win/loss analytics with cycle-time and conversion metrics",
          "Versioned history of every revision",
        ],
      },
      {
        id: "finance",
        num: "03",
        title: "Finance & Accounting",
        desc: "A complete ledger that stays in sync with the rest of the company automatically.",
        items: [
          "Full chart of accounts with journal entries",
          "Customer invoicing with payment follow-up",
          "Vendor invoices and payments",
          "Automatic bank reconciliation",
          "Fixed assets with automatic depreciation",
          "Annual budgets with real-time variance",
          "Expense reports with approval routing",
          "Multicurrency with configurable exchange rates",
          "Recurring entries and cost/profit centers",
        ],
      },
      {
        id: "hr-payroll",
        num: "04",
        title: "HR & Payroll",
        desc: "From offer letter to payslip — one employee record, no duplicates.",
        items: [
          "Complete employee records: contract, position, manager, history",
          "Leave requests with balances and accrual rules",
          "Time and attendance tracking",
          "Payroll with statutory contributions and deductions",
          "Payslip generation and employee self-service",
          "Recruitment: job posts, applicants, interview pipeline",
          "Performance reviews and individual objectives",
        ],
      },
      {
        id: "procurement-inventory",
        num: "05",
        title: "Procurement & Inventory",
        desc: "Buy well, stock smartly, trace everything.",
        items: [
          "Purchase requisitions with approval routing",
          "Tenders to multiple suppliers with offer comparison",
          "Purchase orders with partial delivery tracking",
          "Multi-warehouse inventory with precise locations",
          "Lot and serial number traceability",
          "FIFO-based real inventory costing",
          "Demand forecasts that flag shortages before they happen",
          "Supplier evaluation on quality, delivery and price",
        ],
      },
      {
        id: "mrp-manufacturing",
        num: "06",
        title: "Manufacturing (MRP)",
        desc: "Plan, produce and control quality — from BOM to finished goods.",
        items: [
          "Bill of materials with scrap, yield and substitutes",
          "Work orders with full lifecycle and status history",
          "Capacity planning across work centers and calendars",
          "Material requirements from customer orders",
          "Quality control with inspection plans, NCR and CAPA",
          "Production costing: materials, labor and overhead",
          "Inventory decrement and finished-goods receipt at completion",
        ],
      },
      {
        id: "projects-services",
        num: "07",
        title: "Projects & Services",
        desc: "Deliver on time, on budget — and know your real margin.",
        items: [
          "Projects with milestones, tasks and dependencies",
          "Time tracking per team member and task",
          "Budgets with actual vs. planned cost",
          "Profitability per project, client or service line",
          "Automatic conversion of won opportunities into projects",
          "Resource planning across the portfolio",
        ],
      },
      {
        id: "support-knowledge",
        num: "08",
        title: "Support & Knowledge",
        desc: "Resolve fast, escalate automatically, and let customers help themselves.",
        items: [
          "Tickets with priorities and SLA monitoring",
          "Automatic escalation with breach detection",
          "Customer portal: submit and track without an account",
          "Internal and external knowledge base with smart search",
          "Suggested articles to resolve tickets faster",
          "SLA analytics and first-response metrics",
        ],
      },
      {
        id: "marketing",
        num: "09",
        title: "Marketing",
        desc: "Campaigns that feed the pipeline — measured, not guessed.",
        items: [
          "Email campaigns with open, click and unsubscribe tracking",
          "A/B testing that picks the better message for you",
          "Automated lead scoring from behavior and profile",
          "Automation sequences: the right email at the right day",
          "Suppression lists for compliance",
          "Multi-touch attribution reporting",
        ],
      },
      {
        id: "ai-automation",
        num: "10",
        title: "AI & Automation",
        desc: "The platform handles the follow-up so your team handles the judgment.",
        items: [
          "AI copilot across every module with 5 provider options",
          "Proactive alerts: churn risk, shortages, unlikely wins",
          "No-code workflow builder with any-event triggers",
          "Full execution history for every automation",
          "Email, proposal and summary drafting",
          "Anomaly detection and plain-language explanations",
        ],
      },
      {
        id: "compliance-security",
        num: "11",
        title: "Compliance & Security",
        desc: "Data protection by design, audit by default.",
        items: [
          "Role-based access across every module and record",
          "Row-level isolation per entity and branch",
          "Immutable, tamper-evident audit logs",
          "CNDP Loi 09-08 and GDPR-ready data protection",
          "Encryption in transit and at rest",
          "Export your data anytime, in open formats",
        ],
      },
      {
        id: "analytics-reports",
        num: "12",
        title: "Analytics & BI",
        desc: "Dashboards that describe the present — cross-module by default.",
        items: [
          "Real-time dashboards per department",
          "Cross-module profitability: sales + projects + support + costs",
          "KPI library for sales, finance, production and support",
          "PDF and Excel exports on every report",
          "Custom dashboards per role",
          "Widgets you can compose per workspace",
        ],
      },
    ],
    cta: {
      kicker: "SEE IT ON YOUR DATA",
      titleA: "Every feature is better",
      titleEm: "together",
      titleB: "than alone.",
      sub: "See the modules working as one system in a 30-minute demo.",
      primary: { label: "Book a demo", href: "/contact" },
      secondary: { label: "Compare pricing", href: "/pricing" },
    },
  },

  pricing: {
    title: "Pricing — full suite, one platform | Opseron",
    description:
      "Free open-source (AGPL-3.0) self-hosting, plus a fair per-user price for the full platform. No per-module upselling — live in under 24 hours.",
    ogTitle: "Enterprise grade. One platform.",
    ogDesc: "Full suite. No per-module upselling.",
    hero: {
      kicker: "PRICING",
      titleA: "One platform,",
      titleEm: "one",
      titleB: "fair price.",
      sub: "No per-module price lists. No per-feature upselling. You pay per user, and you get the platform.",
      ctas: [
        { label: "Book a demo", href: "/contact" },
        { label: "Talk to sales", href: "/contact" },
      ],
      note: "All prices in USD, per user per month. Annual billing. Free onboarding.",
    },
    tiers: [
      {
        name: "Essentials",
        price: "Free",
        unit: "per user / month",
        tagline: "For teams that need finance, inventory and HR in one place.",
        features: [
          "Finance & accounting",
          "Inventory & procurement",
          "HR records & leave",
          "Dashboards & reports",
          "Email support",
        ],
        cta: { label: "Book a demo", href: "/contact", variant: "ghost" },
      },
      {
        name: "Growth",
        price: "Free",
        unit: "per user / month",
        tagline: "The full suite. Every module, one system. The default choice.",
        features: [
          "Everything in Essentials",
          "CRM, quotations & marketing",
          "Manufacturing (MRP) & projects",
          "Support desk & knowledge base",
          "AI copilot & workflow automation",
          "API, webhooks & integrations",
          "Priority support",
        ],
        cta: { label: "Book a demo", href: "/contact" },
        featured: true,
      },
      {
        name: "Enterprise",
        price: "Custom",
        unit: "annual agreement",
        tagline: "For groups and regulated industries with special requirements.",
        features: [
          "Everything in Growth",
          "Multi-entity consolidation",
          "Data residency in your region",
          "Custom integrations & plugins",
          "Dedicated support & SLA",
          "On-site deployment options",
        ],
        cta: { label: "Talk to sales", href: "/contact", variant: "ghost" },
      },
    ],
    compare: {
      label: "THE COMPARISON",
      title: "What you actually pay",
      lede: "Published list prices for comparable mid-market editions, per user per month.",
      head: ["PLATFORM", "PRICE / USER / MO", "FULL SUITE", "GO-LIVE", "AI NATIVE"],
      rows: [
        ["Opseron", "Free", "Yes", "< 24h", "Yes"],
        ["Odoo Standard", "$31", "Partial", "1–4 weeks", "No"],
        ["HubSpot Sales Pro", "$100", "CRM only", "Days", "Partial"],
        ["Microsoft Dynamics", "$110", "Yes", "2–6 months", "Partial"],
        ["SAP S/4HANA Cloud", "$150–180", "Yes", "6–18 months", "Partial"],
        ["Salesforce Enterprise", "$165", "CRM only", "2–6 months", "Partial"],
      ],
    },
    questions: {
      label: "COMMON QUESTIONS",
      title: "Asked before every contract",
      items: [
        {
          q: "Is there a free trial?",
          a: "Yes. Book a demo and we will set up a sandbox on your own scenarios the same day. You decide the length; most teams validate in two weeks.",
        },
        {
          q: "How fast is deployment really?",
          a: "Standard deployments go live in under 24 hours — data import, users, permissions and training included. Complex migrations take longer, and we plan them with you.",
        },
        {
          q: "Can we migrate our existing data?",
          a: "Yes. We import from Excel, CSV and common formats, and provide mapping tools for data from other ERP and CRM systems.",
        },
        {
          q: "Where is our data hosted?",
          a: "Wherever your compliance requires. We run in multiple regions and offer customer-chosen residency and on-premise options at Enterprise level.",
        },
        {
          q: "Do we pay extra for modules?",
          a: "No. Every plan includes the whole platform. We price per user, not per feature — growth should never mean renegotiating your contract.",
        },
      ],
    },
    cta: {
      kicker: "ZERO COMMITMENT",
      titleA: "Start with a",
      titleEm: "demo,",
      titleB: "stay for the system.",
      sub: "30 minutes, your scenarios, no sales pressure. Live in under 24 hours if you like it.",
      primary: { label: "Book a demo", href: "/contact" },
      secondary: { label: "Read our pricing FAQ", href: "/pricing#questions" },
    },
  },

  solutions: {
    manufacturing: {
      title: "ERP & MRP for manufacturers | Opseron",
      description:
        "BOMs, work orders, capacity planning, quality and traceability — one manufacturing platform that also runs your finance, HR and sales. Live in under 24 hours.",
      ogTitle: "Manufacturing runs on one system.",
      ogDesc: "MRP, quality, finance and sales — together at last.",
      hero: {
        kicker: "SOLUTION — MANUFACTURING",
        titleA: "From BOM to",
        titleEm: "finished goods,",
        titleB: "one system.",
        sub: "Plan materials from customer orders, schedule capacity, track work orders, control quality — and let the same platform bill, pay and report.",
        ctas: [
          { label: "Book a demo", href: "/contact" },
          { label: "See the features", href: "/features#mrp-manufacturing" },
        ],
      },
      challenges: {
        label: "THE PAIN",
        title: "Where manufacturing usually breaks",
        lede: "Production data lives in a spreadsheet, costing in accounting, and sales in a CRM. The result is the same everywhere.",
        items: [
          {
            title: "Material shortages arrive as surprises",
            desc: "Nobody connected customer orders to what's in stock, so buying happens reactively.",
          },
          {
            title: "Capacity is guesswork",
            desc: "Work centers are scheduled in meetings and whiteboards, not against real load.",
          },
          {
            title: "Costs are discovered after the month",
            desc: "By the time accounting closes, the margin picture is already wrong.",
          },
          {
            title: "Quality is paperwork",
            desc: "Non-conformities are tracked in emails, and corrective actions disappear.",
          },
        ],
      },
      how: {
        label: "HOW OPSERON HELPS",
        title: "The chain from order to cost",
        lede: "When a customer order is confirmed, the material plan, the work orders and the costing all respond — automatically.",
        items: [
          {
            module: "MRP",
            points: [
              "Material requirements calculated from real customer orders",
              "Capacity planning per work center, calendar-aware",
              "Work orders with full lifecycle and status history",
              "Production costing: materials, labor, overhead",
            ],
          },
          {
            module: "Quality",
            points: [
              "Inspection plans at routing steps",
              "NCR and CAPA with status workflows",
              "Quality metrics and defect Pareto",
              "Traceability by lot and serial number",
            ],
          },
          {
            module: "Finance",
            points: [
              "Inventory costing (FIFO) stays in sync with movements",
              "Finished-goods receipt credits stock automatically",
              "Vendor invoices match purchase orders",
              "Real cost-vs-sales margin per product",
            ],
          },
          {
            module: "Sales & CRM",
            points: [
              "Order entry checks stock and commitment",
              "Promised dates informed by capacity",
              "Quotes that become orders without re-entry",
            ],
          },
        ],
      },
      outcomes: {
        label: "WHAT CHANGES",
        title: "The month after go-live",
        items: [
          "Shortage alerts arrive weeks before stock runs out",
          "Work centers are scheduled against real load",
          "Product cost and margin are visible at any moment",
          "Non-conformities are tracked to a corrective action",
          "Finance closes with production data already inside",
        ],
      },
      stats: [
        { value: "<24h", label: "to a running MRP + ERP" },
        { value: "0", label: "spreadsheets in the production loop" },
        { value: "5×", label: "lower TCO than legacy suites" },
      ],
      other: {
        label: "RELATED SOLUTIONS",
        title: "Also for you",
        items: [
          {
            title: "Distribution & wholesale",
            desc: "Multi-warehouse inventory, lots, and orders that become invoices.",
            cta: { label: "Explore distribution", href: "/solutions/distribution" },
          },
          {
            title: "Professional services",
            desc: "Projects, time and profitability for ESNs and consultancies.",
            cta: { label: "Explore services", href: "/solutions/services" },
          },
        ],
      },
      cta: {
        kicker: "SHOP FLOOR, MEET LEDGER",
        titleA: "Run the plant and",
        titleEm: "the books",
        titleB: "on one system.",
        sub: "See the MRP chain live in a 30-minute demo.",
        primary: { label: "Book a demo", href: "/contact" },
        secondary: { label: "See pricing", href: "/pricing" },
      },
    },

    distribution: {
      title: "Distribution ERP — wholesale & multi-warehouse | Opseron",
      description:
        "Multi-warehouse inventory, purchase orders, lots and traceability, plus invoicing and AR — one platform for wholesalers. Live in under 24 hours.",
      ogTitle: "Distribution without the duct tape.",
      ogDesc: "Warehouses, orders and invoices — one system.",
      hero: {
        kicker: "SOLUTION — DISTRIBUTION & WHOLESALE",
        titleA: "Many warehouses.",
        titleEm: "One",
        titleB: "source of truth.",
        sub: "Requisitions, tenders, purchase orders, multi-warehouse stock, lot traceability — and invoicing that follows the order automatically.",
        ctas: [
          { label: "Book a demo", href: "/contact" },
          { label: "See the features", href: "/features#procurement-inventory" },
        ],
      },
      challenges: {
        label: "THE PAIN",
        title: "Where distribution usually breaks",
        lede: "Stock in one system, orders in another, and accounting somewhere else entirely.",
        items: [
          {
            title: "Warehouses don't see each other",
            desc: "Stock accuracy depends on whoever last updated the spreadsheet.",
          },
          {
            title: "Orders and invoices are typed twice",
            desc: "Every order becomes an invoice by hand — with the errors that implies.",
          },
          {
            title: "Traceability is a paper trail",
            desc: "Finding a lot or serial number after the fact takes hours.",
          },
          {
            title: "Buying is reactive",
            desc: "Reorder points are feelings, not signals.",
          },
        ],
      },
      how: {
        label: "HOW OPSERON HELPS",
        title: "Buy, stock, sell, invoice — in one loop",
        lede: "Every movement updates stock, cost and the ledger in the same transaction.",
        items: [
          {
            module: "Procurement & Inventory",
            points: [
              "Multi-warehouse stock with precise locations",
              "Lot and serial number traceability",
              "Reorder points and automatic shortage alerts",
              "Tenders with automated offer comparison",
            ],
          },
          {
            module: "Commerce",
            points: [
              "Orders with partial delivery tracking",
              "Order-to-invoice without re-entry",
              "Return orders handled cleanly",
              "Price lists and volume pricing per customer",
            ],
          },
          {
            module: "Finance",
            points: [
              "Customer invoicing with payment follow-up",
              "Vendor invoices matched to purchase orders",
              "FIFO costing that never drifts from the ledger",
              "Dunning automation for late payments",
            ],
          },
          {
            module: "Sales & CRM",
            points: [
              "Customer history with health scores",
              "Quotes converted to orders in one click",
              "Territory and team pipelines",
            ],
          },
        ],
      },
      outcomes: {
        label: "WHAT CHANGES",
        title: "The month after go-live",
        items: [
          "Stock accuracy stops depending on memory",
          "Invoices appear when orders ship — automatically",
          "A lot number is found in seconds, not hours",
          "Low-stock alerts trigger purchase drafts",
          "Accounts receivable follows up by itself",
        ],
      },
      stats: [
        { value: "0", label: "double entry between order and invoice" },
        { value: "<24h", label: "to a running distribution ERP" },
        { value: "5×", label: "lower TCO than legacy suites" },
      ],
      other: {
        label: "RELATED SOLUTIONS",
        title: "Also for you",
        items: [
          {
            title: "Manufacturing",
            desc: "BOMs, work orders and capacity for producer-distributors.",
            cta: { label: "Explore manufacturing", href: "/solutions/manufacturing" },
          },
          {
            title: "Retail & e-commerce",
            desc: "Point-of-sale and online channels on the same stock.",
            cta: { label: "Explore retail", href: "/solutions/retail" },
          },
        ],
      },
      cta: {
        kicker: "ONE LOOP, END TO END",
        titleA: "Buy, stock, sell and",
        titleEm: "invoice",
        titleB: "in one loop.",
        sub: "See it on your product catalog in a 30-minute demo.",
        primary: { label: "Book a demo", href: "/contact" },
        secondary: { label: "See pricing", href: "/pricing" },
      },
    },

    services: {
      title: "ERP for professional services & consulting | Opseron",
      description:
        "Projects, time tracking, budgets and profitability — with CRM, invoicing and HR around them. One platform for consultancies, agencies and ESNs.",
      ogTitle: "Services run on projects — and margins.",
      ogDesc: "Projects, time, budgets and invoicing in one system.",
      hero: {
        kicker: "SOLUTION — PROFESSIONAL SERVICES",
        titleA: "Every hour,",
        titleEm: "every margin,",
        titleB: "accounted for.",
        sub: "Projects with milestones and budgets, time tracking that feeds billing, and profitability per client and per engagement.",
        ctas: [
          { label: "Book a demo", href: "/contact" },
          { label: "See the features", href: "/features#projects-services" },
        ],
      },
      challenges: {
        label: "THE PAIN",
        title: "Where services usually break",
        lede: "The work happens in one tool, the billing in another, and nobody knows the real margin until the year-end review.",
        items: [
          {
            title: "Time is collected, not captured",
            desc: "Timesheets arrive late and get corrected by memory.",
          },
          {
            title: "Billing is a monthly scramble",
            desc: "Invoices are assembled from notes and email trails.",
          },
          {
            title: "Margins are a mystery",
            desc: "Costs, time and revenue live in different places.",
          },
          {
            title: "Talent and pipeline don't talk",
            desc: "Recruiting plans ignore the delivery forecast.",
          },
        ],
      },
      how: {
        label: "HOW OPSERON HELPS",
        title: "From opportunity to margin — connected",
        lede: "A won opportunity becomes a project. Tracked time becomes an invoice. Costs and revenue settle into one margin number.",
        items: [
          {
            module: "Projects",
            points: [
              "Milestones, tasks and dependencies",
              "Time tracking per task, member and project",
              "Budgets with actual vs. planned",
              "Automatic conversion of won deals into projects",
            ],
          },
          {
            module: "Finance",
            points: [
              "Timesheet-driven invoicing",
              "Expense approval and reimbursement",
              "Profitability per project, client and service line",
              "Multicurrency for cross-border engagements",
            ],
          },
          {
            module: "HR",
            points: [
              "Utilization visibility per consultant",
              "Leave and time-off planning against projects",
              "Performance and objectives tied to delivery",
            ],
          },
          {
            module: "CRM & CPQ",
            points: [
              "Opportunity pipeline with forecasts",
              "Quotes with effort and rate-based pricing",
              "Renewal tracking for retainers",
            ],
          },
        ],
      },
      outcomes: {
        label: "WHAT CHANGES",
        title: "The quarter after go-live",
        items: [
          "Invoices leave the same week the time is entered",
          "Margin is visible per engagement, any day",
          "Utilization drives staffing decisions",
          "Retainers renew on schedule, automatically tracked",
          "Finance closes in days, not weeks",
        ],
      },
      stats: [
        { value: "1", label: "system for projects, time and billing" },
        { value: "0", label: "monthly invoice scramble" },
        { value: "5×", label: "lower TCO than legacy suites" },
      ],
      other: {
        label: "RELATED SOLUTIONS",
        title: "Also for you",
        items: [
          {
            title: "Retail & e-commerce",
            desc: "Direct and online sales on the same platform.",
            cta: { label: "Explore retail", href: "/solutions/retail" },
          },
          {
            title: "Distribution & wholesale",
            desc: "Order and inventory flows that feed the ledger.",
            cta: { label: "Explore distribution", href: "/solutions/distribution" },
          },
        ],
      },
      cta: {
        kicker: "HOURS IN, MARGIN OUT",
        titleA: "Track the hours.",
        titleEm: "Know",
        titleB: "the margin.",
        sub: "See the services chain live in a 30-minute demo.",
        primary: { label: "Book a demo", href: "/contact" },
        secondary: { label: "See pricing", href: "/pricing" },
      },
    },

    retail: {
      title: "Retail & e-commerce ERP — one stock, all channels | Opseron",
      description:
        "POS, online orders, inventory and invoicing on one platform. Reconcile channels, forecast demand and serve customers without double entry.",
      ogTitle: "Every channel. One stock.",
      ogDesc: "Retail and e-commerce on one system.",
      hero: {
        kicker: "SOLUTION — RETAIL & E-COMMERCE",
        titleA: "Every channel.",
        titleEm: "One",
        titleB: "stock.",
        sub: "Store, online, wholesale — one inventory, one ledger, one customer record. Sell anywhere without re-entering anything.",
        ctas: [
          { label: "Book a demo", href: "/contact" },
          { label: "See the features", href: "/features#crm-sales" },
        ],
      },
      challenges: {
        label: "THE PAIN",
        title: "Where retail usually breaks",
        lede: "Channels multiply faster than the tools meant to manage them.",
        items: [
          {
            title: "Channels don't share stock",
            desc: "Selling online what's already sold in store is a daily event.",
          },
          {
            title: "Reconciliation is manual",
            desc: "Payments from four channels are matched by hand.",
          },
          {
            title: "Customers are fragments",
            desc: "The same shopper exists in three systems with three histories.",
          },
          {
            title: "Demand is a guess",
            desc: "Reorders happen when the shelf is already empty.",
          },
        ],
      },
      how: {
        label: "HOW OPSERON HELPS",
        title: "One inventory, every channel",
        lede: "Every sale decrements the same stock, feeds the same ledger, and updates the same customer record — wherever it happened.",
        items: [
          {
            module: "Commerce",
            points: [
              "Orders from every channel in one queue",
              "Order-to-invoice automation",
              "Returns handled against the original order",
              "Price lists per channel and customer",
            ],
          },
          {
            module: "Inventory",
            points: [
              "Real-time stock across stores and warehouses",
              "Transfer orders between locations",
              "Demand forecasts per SKU",
              "Cycle counts that find discrepancies early",
            ],
          },
          {
            module: "CRM & Marketing",
            points: [
              "One customer record per shopper",
              "Behavioral scoring and segments",
              "Campaigns with attribution",
              "Loyalty-friendly customer history",
            ],
          },
          {
            module: "Finance",
            points: [
              "Channel-wise revenue reporting",
              "Payment reconciliation per channel",
              "Vendor invoices matched to POs",
              "Multicurrency for cross-border sales",
            ],
          },
        ],
      },
      outcomes: {
        label: "WHAT CHANGES",
        title: "The month after go-live",
        items: [
          "Over-selling stops — stock is shared by design",
          "Reconciliation time drops by an order of magnitude",
          "A shopper's history is one file, not three",
          "Reorder decisions follow forecasts",
          "Month-end closes with all channels inside",
        ],
      },
      stats: [
        { value: "1×", label: "stock counted once, everywhere" },
        { value: "<24h", label: "to a running retail ERP" },
        { value: "5×", label: "lower TCO than legacy suites" },
      ],
      other: {
        label: "RELATED SOLUTIONS",
        title: "Also for you",
        items: [
          {
            title: "Distribution & wholesale",
            desc: "Multi-warehouse flow for the back of your business.",
            cta: { label: "Explore distribution", href: "/solutions/distribution" },
          },
          {
            title: "Professional services",
            desc: "Projects and billing for service-led retailers.",
            cta: { label: "Explore services", href: "/solutions/services" },
          },
        ],
      },
      cta: {
        kicker: "SELL ANYWHERE, COUNT ONCE",
        titleA: "One stock.",
        titleEm: "Every",
        titleB: "channel.",
        sub: "See the retail chain live in a 30-minute demo.",
        primary: { label: "Book a demo", href: "/contact" },
        secondary: { label: "See pricing", href: "/pricing" },
      },
    },
  },

  security: {
    title: "Security & compliance — CNDP, GDPR-ready | Opseron",
    description:
      "Encryption, role-based access, row-level isolation and immutable audit logs. CNDP Loi 09-08 and GDPR-ready by design. Data residency in the region you choose.",
    ogTitle: "Trust is a feature, not an add-on.",
    ogDesc: "Encryption, isolation, immutable audit. Built-in.",
    hero: {
      kicker: "SECURITY & COMPLIANCE",
      titleA: "Trust is",
      titleEm: "engineered,",
      titleB: "not promised.",
      sub: "Role-based access, row-level isolation, immutable audit trails and encryption — built into the core of the platform, not bolted on.",
      ctas: [
        { label: "Book a demo", href: "/contact" },
        { label: "Read the platform docs", href: "/platform" },
      ],
    },
    pillars: {
      label: "THE PILLARS",
      title: "Security as architecture",
      lede: "Every data path goes through the same controls — there is no back door where a module skips them.",
      items: [
        {
          title: "Access control",
          desc: "Permissions are role-based at module level and record level, with row-level isolation per entity and branch.",
          bullets: ["RBAC on every route", "Row-level isolation by branch/entity", "Least-privilege defaults"],
        },
        {
          title: "Immutable audit",
          desc: "Every sensitive action is recorded in a tamper-evident, chain-anchored audit log.",
          bullets: ["Merkle-chained audit roots", "No deletion, no silent edits", "Full event history per record"],
        },
        {
          title: "Encryption",
          desc: "Data is encrypted in transit and at rest, with key management handled by the platform.",
          bullets: ["TLS in transit", "At-rest encryption", "Secure secrets handling"],
        },
        {
          title: "Data protection",
          desc: "CNDP Loi 09-08 and GDPR-ready processing, with data subject rights supported by design.",
          bullets: ["CNDP Loi 09-08 support", "GDPR-ready workflows", "Suppression and consent management"],
        },
        {
          title: "Data residency",
          desc: "Choose the region where your data lives. Export anytime in open formats.",
          bullets: ["Customer-chosen regions", "Open-format exports", "On-premise options for Enterprise"],
        },
        {
          title: "Operational security",
          desc: "Backups, monitoring and security updates are part of the platform, not your problem.",
          bullets: ["Automated backups", "Uptime monitoring", "Dependency and security patching"],
        },
      ],
    },
    ops: {
      label: "OPERATIONS",
      title: "What keeps it running",
      lede: "The same engineering discipline that makes the platform fast is what keeps it safe.",
      items: [
        {
          title: "Backup & recovery",
          desc: "Automated backups with tested recovery procedures and point-in-time restore.",
        },
        {
          title: "Monitoring & alerts",
          desc: "Service health, latency and error tracking across the platform, with proactive alerting.",
        },
        {
          title: "Updates without downtime",
          desc: "Continuous deployment with zero-downtime releases and scheduled maintenance windows.",
        },
        {
          title: "Access reviews",
          desc: "Administrative actions are logged and reviewed; permissions follow roles, not habits.",
        },
      ],
    },
    compliance: {
      label: "COMPLIANCE",
      title: "Regulatory-ready, worldwide",
      lede: "Opseron is designed so that compliance programs can be built on it — not so that compliance becomes your project.",
      items: [
        {
          title: "CNDP Loi 09-08",
          desc: "Data subject rights, consent and suppression built into CRM and marketing modules.",
        },
        {
          title: "GDPR",
          desc: "Processing records, export and erasure workflows, and audit trails that support accountability.",
        },
        {
          title: "Local fiscal rules",
          desc: "Tax rates, statutory deductions and reporting rules are configurable per country — including TVA, VAT, sales tax and social contributions.",
        },
        {
          title: "Contractual guarantees",
          desc: "Enterprise agreements include data processing terms, availability commitments and security addenda.",
        },
      ],
    },
    cta: {
      kicker: "AUDIT US",
      titleA: "See the",
      titleEm: "controls",
      titleB: "in the demo.",
      sub: "30 minutes, your scenarios — including the security architecture.",
      primary: { label: "Book a demo", href: "/contact" },
      secondary: { label: "Talk to sales", href: "/contact" },
    },
  },

  about: {
    title: "About Opseron — the company behind the platform",
    description:
      "Opseron exists because companies should run on one system, not a patchwork of tools. Learn about our mission, principles and the engineering behind the platform.",
    hero: {
      kicker: "ABOUT OPSERON",
      titleA: "Companies should run on",
      titleEm: "one",
      titleB: "system.",
      sub: "We build the enterprise operating system: CRM, ERP, MRP, HRM and BI on a single data model, at prices a mid-market company can actually pay.",
    },
    story: {
      label: "THE STORY",
      title: "Built from the ground up, not stitched together",
      paragraphs: [
        "Opseron began with a simple observation: most companies don't have a software problem, they have a sprawl problem. Eight tools, twelve logins, five spreadsheets — and the person who connects them is usually an employee with a full-time job already.",
        "So we built the opposite: one data model, wrapped in an event bus, with every module sharing the same customers, products, teams and events. A quote becomes an order, an order becomes an invoice, an invoice becomes a journal entry — automatically, every time, without a person in the middle.",
        "We are an engineering-led company, headquartered nowhere in particular and everywhere at once. Our team works worldwide, the platform runs on your choice of infrastructure, and the product is published, not promised.",
      ],
    },
    numbers: [
      { value: "24+", label: "modules on one data model" },
      { value: "30+", label: "services behind the API" },
      { value: "6", label: "interface languages, full RTL" },
      { value: "<24h", label: "standard deployment time" },
    ],
    values: {
      label: "THE VALUES",
      title: "What we optimize for",
      items: [
        {
          title: "Zero re-entry",
          desc: "Every feature is judged by one question: does this remove typing, or add it?",
        },
        {
          title: "One source of truth",
          desc: "Data is written once and trusted everywhere. No master duels, no reconciliation puzzles.",
        },
        {
          title: "Real time, always",
          desc: "Batch thinking is for batch companies. The platform reacts as events happen.",
        },
        {
          title: "Customer velocity",
          desc: "The point of software is that Monday is better than Friday was. We ship accordingly.",
        },
      ],
    },
    principles: {
      label: "THE PRINCIPLES",
      title: "How we build",
      items: [
        "Ship small, ship often — deployments are continuous and non-breaking.",
        "Open by default — APIs, webhooks and exports are first-class citizens.",
        "Security is architecture, not a checklist.",
        "Support a human in the loop — automation proposes, people decide.",
        "The platform should be boring to run: backups, monitoring and updates handled.",
      ],
    },
    cta: {
      kicker: "COME SEE IT",
      titleA: "Meet the",
      titleEm: "system,",
      titleB: "not the slides.",
      sub: "A working platform, your scenarios, thirty minutes.",
      primary: { label: "Book a demo", href: "/contact" },
      secondary: { label: "Read the blog", href: "/blog" },
    },
  },

  contact: {
    title: "Contact Opseron — book a demo or talk to sales",
    description:
      "Book a 30-minute demo on your own scenarios, or talk to our team about pricing, migration and deployment. Response within 24 hours.",
    hero: {
      kicker: "CONTACT",
      titleA: "Talk to",
      titleEm: "humans",
      titleB: "who ship.",
      sub: "Book a demo, ask about migration, or just ask a hard question. A real person answers within 24 hours.",
    },
    form: {
      name: "Full name",
      email: "Work email",
      company: "Company",
      size: "Company size",
      sizes: ["1–19 people", "20–99 people", "100–499 people", "500–999 people", "1,000+ people"],
      country: "Country / region",
      message: "What are you trying to run on one system?",
      messagePlaceholder: "e.g. sales, manufacturing and finance for a 120-person company...",
      submit: "Send message",
      submitMailto: "Send",
      error: "Please fill in your name, email and message.",
      success: "Thanks — your message is ready in your email app. We'll reply within 24 hours.",
      required: "Required",
    },
    info: {
      label: "DIRECT LINES",
      title: "Or reach us directly",
      lede: "For everything else, there are humans.",
      items: [
        { title: "Sales", desc: "sales@opseron.com", href: "mailto:sales@opseron.com" },
        { title: "General", desc: "hello@opseron.com", href: "mailto:hello@opseron.com" },
        { title: "Platform", desc: "Explore the platform", href: "/platform" },
        { title: "Docs", desc: "Developer & admin documentation", href: "https://github.com/Opseron/Opseron" },
      ],
    },
    response: {
      label: "RESPONSE TIMES",
      title: "What happens next",
      items: [
        { title: "24 hours", desc: "A human replies to your message — not a bot, not a sequence." },
        { title: "Same-week demo", desc: "We schedule your 30-minute demo with an engineer who knows the product." },
        { title: "24-hour deployment", desc: "If you choose to move forward, your sandbox becomes your production system." },
      ],
    },
  },

  blogIndex: {
    title: "Blog — running a company on one system | Opseron",
    description:
      "Practical writing on ERP, CRM, MRP, HR, data protection and running operations without the tool sprawl. From the Opseron team.",
    hero: {
      kicker: "THE JOURNAL",
      titleA: "Notes on running",
      titleEm: "a company",
      titleB: "well.",
      sub: "Practical writing on operations, software and the math of tool sprawl. No press releases.",
    intro: [
      "This journal is where the Opseron team writes about what it takes to run a company on one system: ERP, CRM, MRP, HRM and supply chain decisions, the math of tool sprawl, data protection, and the operational rituals that separate organisations that scale from ones that stall.",
      "We do not publish press releases. Every article starts from a problem we saw in a live deployment — a quote that died in a spreadsheet, an audit trail that took three weeks to reconstruct, a go-live that should have taken a day and took a quarter. When we write about pricing, modules or architecture, the numbers are the ones our own customers pay and our own platform runs on.",
    ],
    },
    readTime: "min read",
    noPosts: "No articles in this language yet. The English edition has more.",
    backToBlog: "Back to the journal",
    categories: ["Operations", "ERP", "MRP", "Compliance"],
  },

  notFound: {
    kicker: "ERROR 404 — COORDINATES LOST",
    titleA: "This page",
    titleEm: "doesn't",
    titleB: "exist.",
    sub: "The system found nothing at this address. Everything else is running normally.",
    home: { label: "Back to home", href: "/" },
    explore: { label: "Explore the platform", href: "/platform" },
  },

  legal: {
    privacy: {
      title: "Privacy Policy | Opseron",
      description: "How Opseron Technologies collects, uses and protects personal data — CNDP Loi 09-08 and GDPR-ready by design.",
      heading: "Privacy Policy",
      updated: "Last updated: August 4, 2026",
      intro: "This policy explains how Opseron Technologies (Opseron, we, us) collects, uses and protects personal data when you visit our website or use the Opseron platform.",
      sections: [
        {
          heading: "Who we are",
          body: "Opseron Technologies is the company operating this website and the Opseron platform. For privacy questions, contact hello@opseron.com — a human replies.",
        },
        {
          heading: "What we collect",
          body: "We collect the information you give us and the information generated by your use of the service.",
          list: [
            "Account data: name, work email, company and credentials.",
            "Usage data: pages visited, features used, session activity and performance signals.",
            "Transactional data: records of your orders, invoices and support requests.",
            "Communications: messages you send us through forms or email.",
            "End-user data: if you are a customer of one of our customers, we process data on their behalf under a data processing agreement.",
          ],
        },
        {
          heading: "How we use it",
          body: "We use personal data to deliver the service, keep it secure, provide support, improve the product and — with your consent — send product news.",
          list: [
            "Operate, maintain and secure the platform.",
            "Provide support and respond to requests.",
            "Send service notifications and, with consent, marketing.",
            "Analyze usage to improve performance and features.",
            "Comply with legal obligations.",
          ],
        },
        {
          heading: "Legal bases",
          body: "We process personal data on the following legal bases: performance of a contract, legitimate interest, consent and legal obligation. You can withdraw consent at any time.",
        },
        {
          heading: "Sharing and processors",
          body: "We never sell personal data. We share data with processors who help us operate the service (hosting, email delivery, support tools), under contracts that bind them to your instructions. A full subprocessor list is available on request.",
        },
        {
          heading: "Retention and security",
          body: "Data is kept only as long as needed for the purposes above, or as required by law. Data in transit and at rest is encrypted; access is role-based and audited. In the event of a breach affecting your data, we notify you and the relevant authorities as required by law.",
          list: [
            "Encryption in transit (TLS) and at rest.",
            "Role-based access control and audit logs.",
            "Automated backups with tested recovery.",
            "Deletion on request, with no silent retention.",
          ],
        },
        {
          heading: "Your rights",
          body: "Depending on where you are, you may have the right to access, correct, delete or export your personal data, to object to or restrict processing, and to data portability. We honor these rights under CNDP Loi 09-08 (Morocco) and the GDPR (Europe), including for our customers' end users, through the customer.",
          list: [
            "Right of access",
            "Right of rectification",
            "Right of erasure",
            "Right to data portability",
            "Right to object and restrict processing",
          ],
        },
        {
          heading: "Cookies and similar technologies",
          body: "We use essential cookies to run the service and optional analytics cookies to understand aggregate usage. You can control cookies in your browser; the platform works without optional cookies.",
        },
        {
          heading: "International transfers",
          body: "We offer data residency in the region you choose. Where data moves across borders, we rely on standard contractual clauses and equivalent safeguards.",
        },
        {
          heading: "Changes to this policy",
          body: "We may update this policy as the service evolves. Material changes are announced on this page and, where required, by email. The effective date above always shows the latest version.",
        },
      ],
      contact: "Questions about this policy or your data? Write to us — we answer within 72 hours.",
    },
    terms: {
      title: "Terms of Service | Opseron",
      description: "The terms that govern the use of opseron.com and the Opseron platform by customers and visitors.",
      heading: "Terms of Service",
      updated: "Last updated: August 4, 2026",
      intro: "These terms govern your use of the Opseron platform and this website. By creating an account or using the service, you accept them. For customers, the order form and these terms form the agreement.",
      sections: [
        {
          heading: "The service",
          body: "Opseron provides an integrated business management platform (ERP, CRM, MRP, HRM and more) accessible over the internet. We keep improving it: features may be added, changed or removed with reasonable notice.",
        },
        {
          heading: "Accounts and access",
          body: "You are responsible for the accounts in your workspace, including your users' actions and the confidentiality of credentials. We may suspend access that is used in violation of these terms.",
          list: [
            "One account per person, with role-based permissions.",
            "Keep credentials confidential; report misuse promptly.",
            "Provide accurate company and billing information.",
          ],
        },
        {
          heading: "Fees and payment",
          body: "Plans are billed per user per month (or per agreement). Invoices are due on the stated terms. Late payment may result in suspension after notice. Price changes for the next renewal period are announced at least 30 days in advance.",
        },
        {
          heading: "Acceptable use",
          body: "You must not use the service to break the law, to send unsolicited commercial messages, to store illegal content, or to attempt to gain unauthorized access to the platform, our systems or other customers' data.",
          list: [
            "No unlawful or infringing content.",
            "No spam or abuse of messaging features.",
            "No probing, scraping or unauthorized automation.",
            "No reverse engineering beyond what the law allows.",
          ],
        },
        {
          heading: "Customer data",
          body: "The data you put into the platform is yours. We process it to provide the service, we do not sell it, and we delete it on termination. As processor for our customers' end-user data, we follow their instructions under a data processing agreement.",
        },
        {
          heading: "Availability and support",
          body: "We target 99.9% monthly availability for the platform, excluding scheduled maintenance. Standard plans include support with stated response times; Enterprise agreements add dedicated SLAs and support contacts.",
        },
        {
          heading: "Intellectual property",
          body: "The platform, its design and its documentation belong to Opseron Technologies. You keep all rights to your data. We grant you a non-exclusive, non-transferable right to use the service for your business during your subscription.",
        },
        {
          heading: "Confidentiality",
          body: "Each party keeps the other's non-public information confidential. This covers your data, our pricing and architecture, and anything marked or reasonably understood as confidential.",
        },
        {
          heading: "Limitation of liability",
          body: "The service is provided with reasonable care. To the extent permitted by law, our total liability is limited to the fees you paid in the twelve months preceding the claim. We are not liable for indirect or consequential damages, including lost profits or lost data.",
        },
        {
          heading: "Term and termination",
          body: "Your subscription renews for the agreed term. You can cancel at renewal; the workspace remains available until the end of the paid period, and your data can be exported until the account is closed. We may terminate with notice if you breach these terms and do not remedy the breach within 30 days.",
        },
        {
          heading: "Changes and applicable law",
          body: "We may update these terms with reasonable notice; continued use after the notice means acceptance. These terms are governed by the laws of the Kingdom of Morocco, and the parties submit to the jurisdiction of its courts.",
        },
      ],
      contact: "Questions about these terms? Write to us — we reply to every message.",
    },
  },
};

export default content;
