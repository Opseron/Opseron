/**
 * Accessibility tests for LeftSidebar
 * Requirements: 11.6
 *
 * Tests:
 * - <nav> has aria-label="Primary navigation"
 * - Active module nav item has aria-current="page"
 * - Module nav items are natively focusable buttons
 * - Sidebar controls have non-empty accessible names
 */

import React, { useEffect } from "react";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, fireEvent } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { QuickActionsProvider } from "@shared/contexts/QuickActionsContext";
import { LeftSidebar } from "../../components/layout/LeftSidebar";
import { withShellTestProviders } from "../shellTestProviders";
import { ModuleNavProvider, useModuleNav } from "../../contexts/ModuleNavContext";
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

// ── Test fixtures ─────────────────────────────────────────────────────────────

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

const defaultProps = {
  registry: [makeGroup()],
  currentPath: "/finance",
  favorites: [],
  onPinToggle: vi.fn() };

/** Module nav items rendered by the hover-expand subpage panel. */
const SUBPAGE_ITEMS = [
  { label: "Finance", route: "/finance" },
  { label: "HR", route: "/hr" },
  { label: "CRM", route: "/crm" },
];

function ModuleNavRegistrar({ items }: { items: Array<{ label: string; route: string }> }) {
  const { register } = useModuleNav();
  useEffect(() => {
    register({ moduleId: "core", items });
  }, [register, items]);
  return null;
}

function renderSidebar(props = defaultProps) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } } });

  return render(
    withShellTestProviders(
      <QueryClientProvider client={queryClient}>
        <QuickActionsProvider>
          <ModuleNavProvider>
            <ModuleNavRegistrar items={SUBPAGE_ITEMS} />
            <LeftSidebar {...props} />
          </ModuleNavProvider>
        </QuickActionsProvider>
      </QueryClientProvider>
    )
  );
}

/** Opens the hover-expand subpage panel so nav items are visible to role queries. */
function openSubpagePanel(container: HTMLElement) {
  const trigger = container.querySelector('[data-testid="subpage-panel-trigger"]');
  expect(trigger).not.toBeNull();
  fireEvent.mouseEnter(trigger as Element);
}

// ── Accessibility tests ───────────────────────────────────────────────────────

describe("LeftSidebar — accessibility: nav aria-label", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("nav element has aria-label='Primary navigation'", () => {
    const { getByRole } = renderSidebar();
    const nav = getByRole("navigation");
    expect(nav.getAttribute("aria-label")).toBe("Primary navigation");
  });

  it("nav element has aria-label regardless of current path", () => {
    const paths = ["/finance", "/hr", "/crm", "/"];
    paths.forEach(path => {
      const { getByRole, unmount } = renderSidebar({ ...defaultProps, currentPath: path });
      const nav = getByRole("navigation");
      expect(nav.getAttribute("aria-label")).toBe("Primary navigation");
      unmount();
    });
  });

  it("nav element is a semantic <nav> element", () => {
    const { getByRole } = renderSidebar();
    const nav = getByRole("navigation");
    expect(nav.tagName.toLowerCase()).toBe("nav");
  });
});

describe("LeftSidebar — accessibility: active nav item aria-current", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("active module nav item has aria-current='page'", () => {
    const { getByRole, container } = renderSidebar({
      ...defaultProps,
      currentPath: "/finance" });
    openSubpagePanel(container);

    const activeItem = getByRole("button", { name: "Finance" });
    expect(activeItem.getAttribute("aria-current")).toBe("page");
  });

  it("inactive module nav items do NOT have aria-current", () => {
    const { getByRole, container } = renderSidebar({
      ...defaultProps,
      currentPath: "/finance" });
    openSubpagePanel(container);

    expect(getByRole("button", { name: "HR" }).getAttribute("aria-current")).toBeNull();
    expect(getByRole("button", { name: "CRM" }).getAttribute("aria-current")).toBeNull();
  });

  it("aria-current='page' moves to the correct item when path changes", () => {
    const { getByRole, container } = renderSidebar({
      ...defaultProps,
      currentPath: "/hr" });
    openSubpagePanel(container);

    expect(getByRole("button", { name: "HR" }).getAttribute("aria-current")).toBe("page");
    expect(getByRole("button", { name: "Finance" }).getAttribute("aria-current")).toBeNull();
  });

  it("only one nav item has aria-current='page' at a time", () => {
    const { container } = renderSidebar({
      ...defaultProps,
      currentPath: "/finance" });
    openSubpagePanel(container);

    const itemsWithCurrent = container.querySelectorAll('[aria-current="page"]');
    expect(itemsWithCurrent.length).toBe(1);
  });

  it("aria-current='page' is present for each possible active route", () => {
    const routes = [
      { path: "/finance", label: "Finance" },
      { path: "/hr", label: "HR" },
      { path: "/crm", label: "CRM" },
    ];

    routes.forEach(({ path, label }) => {
      const { getByRole, container, unmount } = renderSidebar({
        ...defaultProps,
        currentPath: path });
      openSubpagePanel(container);

      const activeItem = getByRole("button", { name: label });
      expect(
        activeItem.getAttribute("aria-current"),
        `Expected aria-current="page" on "${label}" when path is ${path}`
      ).toBe("page");

      unmount();
    });
  });
});

describe("LeftSidebar — accessibility: keyboard navigation", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("module nav items are natively focusable buttons", () => {
    const { getByRole, container } = renderSidebar({ ...defaultProps });
    openSubpagePanel(container);

    const financeItem = getByRole("button", { name: "Finance" });
    expect(financeItem.tagName.toLowerCase()).toBe("button");
  });

  it("theme toggle button has accessible aria-label", () => {
    const { getByRole } = renderSidebar({ ...defaultProps });
    const toggle = getByRole("button", { name: "Toggle theme" });
    const label = toggle.getAttribute("aria-label");
    expect(label).toBeTruthy();
    expect(label?.trim().length).toBeGreaterThan(0);
  });

  it("quick action buttons have non-empty aria-labels", () => {
    const { getByRole } = renderSidebar({ ...defaultProps });
    const addBtn = getByRole("button", { name: "Add Quick Action" });
    expect(addBtn.getAttribute("aria-label")).toBe("Add Quick Action");

    const extensionsBtn = getByRole("button", { name: "Extensions" });
    expect(extensionsBtn.getAttribute("aria-label")).toBe("Extensions");
  });
});
