/**
 * Snapshot tests for ModuleDashboard
 * Requirements: 3.1, 3.4, 3.5
 *
 * Tests:
 * - Snapshot ModuleDashboard structure for Finance, HR, CRM, MRP, Marketing, and IT dashboards
 * - Snapshot LeftSidebar collapsed and expanded states
 * - Snapshot ModuleDashboard with data-theme="night-shift" applied
 */

import React from "react";
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, cleanup } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { ModuleDashboard } from "@shared/src/components/ModuleDashboard";
import { LeftSidebar } from "../../components/layout/LeftSidebar";
import { withShellTestProviders } from "../shellTestProviders";
import { QuickActionsProvider } from "@shared/contexts/QuickActionsContext";
import type { KpiCard } from "@shared/src/components/ModuleDashboard";
import type { NavRegistryGroup } from "../../types/nav";

// ── Mocks ─────────────────────────────────────────────────────────────────────

vi.mock("@shared/contexts/AuthContext", () => ({
  useAuth: () => ({ user: { role: "admin", permissions: [] } }) }));

vi.mock("../../contexts/NavRegistryContext", () => ({
  useNavRegistry: () => ({
    groups: [],
    loading: false,
    error: false,
    fromCache: false,
    refetch: vi.fn() }) }));

// ── Helpers ───────────────────────────────────────────────────────────────────

function makeGroup(overrides?: Partial<NavRegistryGroup>): NavRegistryGroup {
  return {
    groupId: "core",
    label: "Core",
    items: [
      {
        id: "finance",
        label: "Finance",
        route: "/finance",
        icon: "fin",
        group: "core",
        requiredRoles: [],
        requiredPermissions: [],
        sortOrder: 1 },
      {
        id: "hr",
        label: "HR",
        route: "/hr",
        icon: "hr",
        group: "core",
        requiredRoles: [],
        requiredPermissions: [],
        sortOrder: 2 },
      {
        id: "crm",
        label: "CRM",
        route: "/crm",
        icon: "crm",
        group: "core",
        requiredRoles: [],
        requiredPermissions: [],
        sortOrder: 3 },
    ],
    ...overrides };
}

const sidebarProps = {
  registry: [makeGroup()],
  currentPath: "/finance",
  collapsed: false,
  onToggleCollapse: vi.fn(),
  favorites: [],
  onPinToggle: vi.fn() };

function renderSidebar(props = sidebarProps) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } } });

  return render(
    withShellTestProviders(
      <QueryClientProvider client={queryClient}>
        <QuickActionsProvider>
          <LeftSidebar {...props} />
        </QuickActionsProvider>
      </QueryClientProvider>
    )
  );
}

// ── Module-specific KPI data ──────────────────────────────────────────────────

const financeKpis: KpiCard[] = [
  { label: "Total Revenue", value: "$4.2M", trend: { value: 12, direction: "up" } },
  { label: "Operating Expenses", value: "$1.8M" },
  { label: "Gross Margin", value: "57.1%" },
  { label: "Cash on Hand", value: "$2.1M" },
  { label: "Current Ratio", value: "2.34" },
];

const hrKpis: KpiCard[] = [
  { label: "Total Headcount", value: "342" },
  { label: "Open Positions", value: "18" },
  { label: "Monthly Payroll", value: "$1.2M" },
  { label: "Turnover Rate", value: "4.2%" },
  { label: "Pending Leave", value: "7" },
];

const crmKpis: KpiCard[] = [
  { label: "Total Revenue", value: "$3.8M", trend: { value: 8, direction: "up" } },
  { label: "Closed Deals", value: "124" },
  { label: "Pipeline Value", value: "$12.4M" },
  { label: "New Leads", value: "89" },
  { label: "Win Rate", value: "34.2%" },
];

const mrpKpis: KpiCard[] = [
  { label: "Production Efficiency", value: "87.3%" },
  { label: "Inventory Turns", value: "6.2" },
  { label: "WIP Units", value: "1,240" },
  { label: "On-Time Delivery", value: "92.1%" },
  { label: "Resource Utilization", value: "78.5%" },
];

const marketingKpis: KpiCard[] = [
  { label: "Total Leads", value: "2,847" },
  { label: "Conversion Rate", value: "3.4%" },
  { label: "MQL to SQL", value: "28.7%" },
  { label: "ROAS", value: "4.2x" },
  { label: "CPA", value: "$42.50" },
];

const itKpis: KpiCard[] = [
  { label: "Critical Alerts", value: "3", alertState: "critical" },
  { label: "Network Uptime", value: "99.97%" },
  { label: "Pending Tickets", value: "47" },
  { label: "MTTR", value: "2.4h" },
  { label: "SLA Compliance", value: "94.8%" },
];

// ── Snapshot tests for module dashboards ─────────────────────────────────────

describe("ModuleDashboard — snapshot tests", () => {
  afterEach(() => cleanup());

  it("Finance dashboard snapshot: KPI bar + chart area + table structure", () => {
    const { container } = render(
      <ModuleDashboard
        title="Finance"
        kpis={financeKpis}
        primaryChart={
          <div data-testid="finance-chart">
            <div>Revenue by Region</div>
            <div>Monthly Net Income Trend</div>
          </div>
        }
        secondaryPanel={
          <div data-testid="finance-secondary">Expense Categories</div>
        }
        tables={
          <div data-testid="finance-tables">
            <div>Top Overdue Invoices</div>
            <div>Budget vs Actuals</div>
            <div>AR Aging Summary</div>
          </div>
        }
        quickActions={[
          { label: "New Journal Entry", onClick: vi.fn() },
          { label: "Bank Reconciliation", onClick: vi.fn() },
          { label: "View Reports", onClick: vi.fn() },
        ]}
      />
    );

    expect(container).toMatchSnapshot();
  });

  it("HR dashboard snapshot: KPI bar + chart area + table structure", () => {
    const { container } = render(
      <ModuleDashboard
        title="Human Resources"
        kpis={hrKpis}
        primaryChart={
          <div data-testid="hr-chart">
            <div>Headcount by Department</div>
            <div>Turnover Trend</div>
          </div>
        }
        secondaryPanel={
          <div data-testid="hr-secondary">Leave Distribution</div>
        }
        tables={
          <div data-testid="hr-tables">
            <div>Upcoming Reviews</div>
            <div>Recent Hires</div>
            <div>Open Positions</div>
          </div>
        }
        quickActions={[
          { label: "New Employee", onClick: vi.fn() },
          { label: "Leave Calendar", onClick: vi.fn() },
          { label: "Payroll Runs", onClick: vi.fn() },
        ]}
      />
    );

    expect(container).toMatchSnapshot();
  });

  it("CRM dashboard snapshot: KPI bar + chart area + table structure", () => {
    const { container } = render(
      <ModuleDashboard
        title="CRM"
        kpis={crmKpis}
        primaryChart={
          <div data-testid="crm-chart">
            <div>Sales Pipeline by Stage</div>
            <div>Revenue Forecast vs Actual</div>
          </div>
        }
        secondaryPanel={
          <div data-testid="crm-secondary">Lead Source Effectiveness</div>
        }
        tables={
          <div data-testid="crm-tables">
            <div>Top Opportunities</div>
          </div>
        }
        quickActions={[
          { label: "New Opportunity", onClick: vi.fn() },
          { label: "View Pipeline", onClick: vi.fn() },
          { label: "Reports", onClick: vi.fn() },
        ]}
      />
    );

    expect(container).toMatchSnapshot();
  });

  it("MRP dashboard snapshot: KPI bar + chart area + table structure", () => {
    const { container } = render(
      <ModuleDashboard
        title="MRP"
        kpis={mrpKpis}
        primaryChart={
          <div data-testid="mrp-chart">
            <div>Production Schedule by Line</div>
            <div>Demand Forecast vs Actuals</div>
          </div>
        }
        secondaryPanel={
          <div data-testid="mrp-secondary">Inventory by Warehouse</div>
        }
        tables={
          <div data-testid="mrp-tables">
            <div>Material Shortages</div>
            <div>Work Orders by Status</div>
            <div>Supply Chain Alerts</div>
          </div>
        }
        quickActions={[
          { label: "New Work Order", onClick: vi.fn() },
          { label: "Production Schedule", onClick: vi.fn() },
          { label: "Inventory", onClick: vi.fn() },
        ]}
      />
    );

    expect(container).toMatchSnapshot();
  });

  it("Marketing dashboard snapshot: KPI bar + chart area + table structure", () => {
    const { container } = render(
      <ModuleDashboard
        title="Marketing"
        kpis={marketingKpis}
        primaryChart={
          <div data-testid="marketing-chart">
            <div>Marketing Funnel</div>
            <div>Campaign ROI Leaderboard</div>
          </div>
        }
        secondaryPanel={
          <div data-testid="marketing-secondary">Lead Sources</div>
        }
        tables={
          <div data-testid="marketing-tables">
            <div>Active Campaigns</div>
            <div>Top Performing Ads</div>
          </div>
        }
        quickActions={[
          { label: "New Campaign", onClick: vi.fn() },
          { label: "Lead Sources", onClick: vi.fn() },
          { label: "Analytics", onClick: vi.fn() },
        ]}
      />
    );

    expect(container).toMatchSnapshot();
  });

  it("IT dashboard snapshot: KPI bar with critical alert state + chart area + table structure", () => {
    const { container } = render(
      <ModuleDashboard
        title="IT Command Center"
        kpis={itKpis}
        primaryChart={
          <div data-testid="it-chart">
            <div>Incident Volume by Severity</div>
          </div>
        }
        secondaryPanel={
          <div data-testid="it-secondary">System Status Grid</div>
        }
        tables={
          <div data-testid="it-tables">
            <div>Support Team Performance</div>
            <div>Open Critical Incidents</div>
          </div>
        }
        quickActions={[
          { label: "New Ticket", onClick: vi.fn() },
          { label: "SLA Management", onClick: vi.fn() },
          { label: "Agent Workload", onClick: vi.fn() },
        ]}
      />
    );

    expect(container).toMatchSnapshot();
  });
});

// ── LeftSidebar snapshot tests ────────────────────────────────────────────────

describe("LeftSidebar — snapshot tests", () => {
  afterEach(() => cleanup());

  it("LeftSidebar expanded state snapshot", () => {
    const { container } = renderSidebar({ ...sidebarProps, collapsed: false });

    expect(container).toMatchSnapshot();
  });

  it("LeftSidebar collapsed state snapshot", () => {
    const { container } = renderSidebar({ ...sidebarProps, collapsed: true });

    expect(container).toMatchSnapshot();
  });

  it("LeftSidebar with active item snapshot", () => {
    const { container } = renderSidebar({ ...sidebarProps, currentPath: "/hr", collapsed: false });

    expect(container).toMatchSnapshot();
  });

  it("LeftSidebar with favorites snapshot", () => {
    const { container } = renderSidebar({ ...sidebarProps, favorites: ["finance", "hr"], collapsed: false });

    expect(container).toMatchSnapshot();
  });
});

// ── Night Shift mode snapshot tests ──────────────────────────────────────────

describe("ModuleDashboard — night-shift theme snapshot", () => {
  beforeEach(() => {
    document.documentElement.setAttribute("data-theme", "night-shift");
  });

  afterEach(() => {
    document.documentElement.removeAttribute("data-theme");
    cleanup();
  });

  it("Finance dashboard with data-theme='night-shift' snapshot", () => {
    const { container } = render(
      <ModuleDashboard
        title="Finance"
        kpis={financeKpis}
        primaryChart={<div data-testid="finance-chart">Revenue by Region</div>}
        secondaryPanel={<div data-testid="finance-secondary">Expense Categories</div>}
        tables={<div data-testid="finance-tables">Top Overdue Invoices</div>}
      />
    );

    // Verify night-shift attribute is set on documentElement
    expect(document.documentElement.getAttribute("data-theme")).toBe("night-shift");
    expect(container).toMatchSnapshot();
  });

  it("CRM dashboard with data-theme='night-shift' snapshot", () => {
    const { container } = render(
      <ModuleDashboard
        title="CRM"
        kpis={crmKpis}
        primaryChart={<div data-testid="crm-chart">Sales Pipeline</div>}
        secondaryPanel={<div data-testid="crm-secondary">Lead Sources</div>}
        tables={<div data-testid="crm-tables">Top Opportunities</div>}
      />
    );

    expect(document.documentElement.getAttribute("data-theme")).toBe("night-shift");
    expect(container).toMatchSnapshot();
  });

  it("ModuleDashboard uses design tokens (not hardcoded hex) in night-shift mode", () => {
    const { container } = render(
      <ModuleDashboard
        title="Finance"
        kpis={financeKpis}
        primaryChart={<div>Chart</div>}
      />
    );

    // Verify no hardcoded hex colors in inline styles
    const allElements = container.querySelectorAll("*");
    const hexPattern = /#[0-9a-fA-F]{3,8}\b/;
    allElements.forEach(el => {
      const style = (el as HTMLElement).style.cssText;
      // Allow hex in background-image gradients (used for colorScale)
      // but not in color, background, border, etc.
      const styleWithoutGradients = style.replace(/linear-gradient\([^)]+\)/g, "");
      expect(
        hexPattern.test(styleWithoutGradients),
        `Element <${el.tagName.toLowerCase()}> has hardcoded hex in style: "${style}"`
      ).toBe(false);
    });
  });
});

// ── Loading state snapshot ────────────────────────────────────────────────────

describe("ModuleDashboard — loading state snapshot", () => {
  afterEach(() => cleanup());

  it("Finance dashboard loading state snapshot (all skeletons)", () => {
    const { container } = render(
      <ModuleDashboard
        title="Finance"
        kpis={financeKpis}
        isLoading={true}
        primaryChart={<div>Chart</div>}
        secondaryPanel={<div>Secondary</div>}
        tables={<div>Tables</div>}
      />
    );

    expect(container).toMatchSnapshot();
  });
});
