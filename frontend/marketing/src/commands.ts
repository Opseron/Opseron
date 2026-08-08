/** Marketing module command palette registrations (R10) */
export interface PlatformCommand {
  id: string;
  label: string;
  href: string;
  icon?: string;
  keywords: string[];
  module?: string;
}

export const commands: PlatformCommand[] = [
  { id: "marketing-campaigns",      label: "Marketing: Campaigns",            href: "/marketing/campaigns",        icon: "megaphone", keywords: ["campaigns", "marketing", "email"] },
  { id: "marketing-new-campaign",   label: "Marketing: New Campaign",         href: "/marketing?new=1",              icon: "plus",      keywords: ["new campaign", "create campaign"] },
  { id: "marketing-email-builder",  label: "Marketing: Email Builder",        href: "/marketing/email",              icon: "mail",      keywords: ["email builder", "email template", "newsletter"] },
  { id: "marketing-automation",     label: "Marketing: Automation Workflows", href: "/workflows?category=marketing", icon: "flow",      keywords: ["automation", "workflows", "triggers"] },
  { id: "marketing-analytics",      label: "Marketing: Analytics",            href: "/marketing/analytics",          icon: "chart",     keywords: ["analytics", "campaign performance", "metrics"] },
  { id: "marketing-attribution",    label: "Marketing: Attribution",          href: "/marketing/attribution",        icon: "link",      keywords: ["attribution", "multi-touch", "conversion"] },
  { id: "marketing-deliverability", label: "Marketing: Deliverability",       href: "/marketing/deliverability",     icon: "check",     keywords: ["deliverability", "bounce rate", "spam"] },
  { id: "marketing-lead-scoring",   label: "Marketing: Lead Scoring",         href: "/marketing/scoring",            icon: "star",      keywords: ["lead scoring", "scoring rules", "qualification"] },
  { id: "marketing-scoring-models", label: "Marketing: Scoring Models",       href: "/marketing/scoring/models",     icon: "layers",    keywords: ["scoring models", "ml scoring"] },
  { id: "marketing-calendar",       label: "Marketing: Campaign Calendar",    href: "/marketing/calendar",           icon: "calendar",  keywords: ["campaign calendar", "schedule", "timeline"] },
  { id: "marketing-compare",        label: "Marketing: Campaign Comparison",  href: "/marketing/compare",            icon: "columns",   keywords: ["compare campaigns", "a/b comparison"] },
];
