import { readFileSync, readdirSync } from "fs";
import { fileURLToPath } from "url";
import { dirname, join } from "path";

const __dirname = dirname(fileURLToPath(import.meta.url));
const SKILLS_DIR = join(__dirname, "../skills");

interface SkillEntry {
  id: string;
  triggerPatterns: string[];
  purpose: string;
}

let skillsCache: SkillEntry[] | null = null;

function loadSkills(): SkillEntry[] {
  if (skillsCache) return skillsCache;

  try {
    const files = readdirSync(SKILLS_DIR).filter((f: string) => f.endsWith(".md") && f !== "copilot.md");
    skillsCache = files.map((f: string) => {
      const id = f.replace(".md", "");
      const content = readFileSync(join(SKILLS_DIR, f), "utf-8");
      const lines = content.split("\n");

      let purpose = "";
      let triggerSection = false;
      const triggerPatterns: string[] = [];

      for (const line of lines) {
        const trimmed = line.trim().toLowerCase();
        if (trimmed.startsWith("## purpose")) {
          purpose = trimmed.replace("## purpose", "").trim();
        } else if (trimmed.startsWith("## trigger")) {
          triggerSection = true;
        } else if (trimmed.startsWith("## ") && triggerSection) {
          triggerSection = false;
        } else if (triggerSection && trimmed.startsWith("- ")) {
          triggerPatterns.push(trimmed.replace(/^- /, "").trim());
        }
      }

      return { id, triggerPatterns, purpose };
    });
  } catch {
    skillsCache = [];
  }

  return skillsCache;
}

const INTENT_KEYWORDS: Record<string, string[]> = {
  lead_scoring: [
    "lead score", "lead quality", "score lead", "prioritize lead", "lead grading",
    "qualify lead", "lead prioritization", "lead ranking", "score this lead",
    "how good is this lead", "is this lead good", "lead qualification",
  ],
  deal_risk: [
    "deal risk", "deal health", "opportunity risk", "risk assessment", "at risk deal",
    "deal probability", "will this deal close", "deal status", "opportunity health",
    "risk score", "deal analysis",
  ],
  churn_risk: [
    "churn", "churn risk", "customer at risk", "retention", "cancel", "leaving",
    "at risk customer", "customer churn", "subscription risk",
  ],
  collections: [
    "collection", "overdue invoice", "payment reminder", "dunning", "past due",
    "outstanding payment", "collect payment", "follow up payment",
  ],
  ticket_categorization: [
    "ticket category", "categorize ticket", "classify ticket", "ticket type",
    "support category", "triage ticket",
  ],
  ticket_deflection: [
    "ticket deflection", "self service", "knowledge base", "faq", "deflect ticket",
    "suggest article", "resolve without ticket",
  ],
  next_best_action: [
    "next action", "what should i do", "recommended action", "next step",
    "best next action", "suggest action", "what to do next",
  ],
  competitive_intel: [
    "competitor", "competitive", "competition", "market intelligence", "win rate",
    "loss analysis", "why did we lose", "competitive positioning",
  ],
  objection_handling: [
    "objection", "handle objection", "overcome objection", "customer concern",
    "customer said", "deal objection", "why customer said no",
  ],
  demand_forecasting: [
    "demand forecast", "forecast", "pipeline forecast", "revenue forecast",
    "projected revenue", "quarterly forecast", "sales forecast",
  ],
  resource_optimization: [
    "resource", "capacity", "team utilization", "workload", "resource allocation",
    "staffing", "overworked", "underutilized",
  ],
  performance_insights: [
    "performance", "kpi", "metrics", "dashboard", "analytics", "insight",
    "trend", "performance review", "team performance",
  ],
  anomaly_detection: [
    "anomaly", "unusual", "outlier", "suspicious", "irregular", "abnormal",
    "fraud detection", "unusual pattern",
  ],
  expense_audit: [
    "expense audit", "expense review", "expense report", "reimbursement",
    "approve expense", "expense policy",
  ],
  budget_alerting: [
    "budget", "budget alert", "overspend", "budget overrun", "spending limit",
    "budget remaining", "budget utilization",
  ],
  invoice_processing: [
    "invoice processing", "process invoice", "invoice approval", "invoice match",
    "invoice verification", "invoice status", "approve invoice",
  ],
  payment_reconciliation: [
    "payment reconciliation", "reconcile", "bank reconciliation", "match payment",
    "unreconciled", "payment matching",
  ],
};

export function detectSkill(userMessage: string): string | undefined {
  const text = userMessage.toLowerCase().trim();
  if (!text) return undefined;

  for (const [skillId, keywords] of Object.entries(INTENT_KEYWORDS)) {
    for (const kw of keywords) {
      if (text.includes(kw)) return skillId;
    }
  }

  const skills = loadSkills();
  for (const skill of skills) {
    for (const pattern of skill.triggerPatterns) {
      const normalized = pattern
        .replace(/^a\s+/i, "")
        .replace(/^an\s+/i, "")
        .replace(/^the\s+/i, "");
      if (text.includes(normalized.slice(0, 30))) return skill.id;
    }
  }

  return undefined;
}
