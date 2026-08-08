import type { TourStep } from "@shared/components/ProductTour";

export const CRM_TOUR_ID = "crm-v1";

export const CRM_TOUR_STEPS: TourStep[] = [
  {
    title: "Welcome to your CRM",
    body: "This quick tour shows you the key places you'll work every day — pipeline, accounts, contacts, and AI insights.",
    placement: "center",
  },
  {
    selector: "[data-tour='crm-subnav']",
    title: "Module navigation",
    body: "Jump between Dashboard, Accounts, Contacts, Pipeline, Leads and more. Your active page is always highlighted.",
    placement: "bottom",
  },
  {
    selector: "[data-tour='crm-kpis']",
    title: "Daily KPIs",
    body: "Pipeline value, win rate, new accounts and overdue tasks — click any KPI to drill into the source records.",
    placement: "bottom",
  },
  {
    selector: "[data-tour='crm-pipeline-link']",
    title: "Sales pipeline",
    body: "Drag deals between stages, forecast revenue, and spot at-risk opportunities at a glance.",
    placement: "right",
  },
  {
    selector: "[data-tour='crm-ai']",
    title: "AI Intelligence",
    body: "Get next-best-action recommendations, deal risk scoring, and AI-drafted follow-ups.",
    placement: "right",
  },
  {
    selector: "[data-tour='global-search']",
    title: "Search anything (⌘K)",
    body: "Find any account, contact, deal or report instantly. Press ⌘K from anywhere.",
    placement: "bottom",
  },
  {
    title: "You're all set",
    body: "Press ? anywhere to see keyboard shortcuts. You can replay this tour from the Help menu.",
    placement: "center",
  },
];
