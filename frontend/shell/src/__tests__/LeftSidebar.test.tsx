// Unit tests for LeftSidebar design token migration — Requirements 9.5, 9.6
import React from "react";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { LeftSidebar } from "../components/layout/LeftSidebar";
import { withShellTestProviders } from "./shellTestProviders";
import { QuickActionsProvider } from "@shared/contexts/QuickActionsContext";
import type { NavRegistryGroup } from "../types/nav";

// ── Mocks ─────────────────────────────────────────────────────────────────────
vi.mock("@shared/contexts/AuthContext", () => ({
  useAuth: () => ({ user: { role: "admin", permissions: [] } }) }));

vi.mock("../contexts/NavRegistryContext", () => ({
  useNavRegistry: () => ({
    groups: [],
    loading: false,
    error: false,
    fromCache: false,
    refetch: vi.fn() }) }));

// ── Test fixtures ─────────────────────────────────────────────────────────────
const makeGroup = (overrides?: Partial<NavRegistryGroup>): NavRegistryGroup => ({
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
  ],
  ...overrides });

const defaultProps = {
  registry: [makeGroup()],
  currentPath: "/finance",
  collapsed: false,
  onToggleCollapse: vi.fn(),
  favorites: [],
  onPinToggle: vi.fn() };

function renderSidebar(props = defaultProps) {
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

function collectInlineStyles(container: HTMLElement): string[] {
  return Array.from(container.querySelectorAll("*"))
    .map(el => (el as HTMLElement).style.cssText)
    .filter(css => css.length > 0);
}

// ── Token-based style tests ───────────────────────────────────────────────────
describe("LeftSidebar — design token migration", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("inline styles use var(--op-*) tokens (no legacy --sidebar-*/--color-*/--c-* refs)", () => {
    const { container } = renderSidebar({ ...defaultProps, collapsed: false });

    const legacyPattern = /--sidebar-|--color-|--c-/;
    collectInlineStyles(container).forEach(css => {
      expect(legacyPattern.test(css), `Legacy token reference in inline style: "${css}"`).toBe(false);
    });
  });

  it("contains no hardcoded hex color literals in inline styles", () => {
    const { container } = renderSidebar({ ...defaultProps, collapsed: false });
    const hexPattern = /#[0-9a-fA-F]{3,8}\b/;
    collectInlineStyles(container).forEach(css => {
      expect(hexPattern.test(css), `Hardcoded hex in inline style: "${css}"`).toBe(false);
    });
  });

  it("nav element carries no inline background/border (CSS classes handle theming)", () => {
    const { getByRole } = renderSidebar({ ...defaultProps, collapsed: false });
    const nav = getByRole("navigation");
    expect(nav.style.background).toBe("");
    expect(nav.style.borderRight).toBe("");
  });
});

// ── Night Shift mode — no JS conditionals ─────────────────────────────────────
describe("LeftSidebar — Night Shift mode (CSS-only, no JS conditionals)", () => {
  it("does not read data-theme attribute in component logic", () => {
    document.documentElement.setAttribute("data-theme", "night-shift");

    const { getByRole } = renderSidebar({ ...defaultProps, collapsed: false });
    const nav = getByRole("navigation");

    // The component still renders the same token-driven markup — CSS handles the override
    expect(nav.style.background).toBe("");
    expect(nav.getAttribute("aria-label")).toBe("Primary navigation");

    // LeftSidebar itself never conditionally styles on the attribute:
    // the same markup is produced regardless of the data-theme value
    expect(nav.style.color).toBe("");

    document.documentElement.removeAttribute("data-theme");
  });

  it("renders identical inline styles in both light and night-shift modes", () => {
    document.documentElement.removeAttribute("data-theme");
    const { container: lightContainer, unmount: unmountLight } = renderSidebar({
      ...defaultProps,
      collapsed: false });
    const lightStyles = collectInlineStyles(lightContainer);
    unmountLight();

    document.documentElement.setAttribute("data-theme", "night-shift");
    const { container: darkContainer, unmount: unmountDark } = renderSidebar({
      ...defaultProps,
      collapsed: false });
    const darkStyles = collectInlineStyles(darkContainer);
    unmountDark();

    // Both modes produce identical inline styles — the CSS layer handles the actual color swap
    expect(darkStyles).toEqual(lightStyles);

    document.documentElement.removeAttribute("data-theme");
  });
});

// ── Preserved behaviors ───────────────────────────────────────────────────────
describe("LeftSidebar — preserved behaviors", () => {
  it("renders aria-label='Primary navigation' on nav element", () => {
    const { getByRole } = renderSidebar();
    const nav = getByRole("navigation");
    expect(nav.getAttribute("aria-label")).toBe("Primary navigation");
  });

  it("renders nav element with data-testid='left-sidebar'", () => {
    const { getByTestId } = renderSidebar();
    expect(getByTestId("left-sidebar")).toBeDefined();
  });

  it("renders the theme toggle with accessible aria-label", () => {
    const { getByRole } = renderSidebar();
    const toggle = getByRole("button", { name: /toggle theme/i });
    expect(toggle.getAttribute("aria-label")).toBe("Toggle theme");
  });

  it("renders Add Quick Action button with accessible aria-label", () => {
    const { getByRole } = renderSidebar();
    const addBtn = getByRole("button", { name: /add quick action/i });
    expect(addBtn.getAttribute("aria-label")).toBe("Add Quick Action");
  });

  it("renders Extensions button with accessible aria-label (developer module available)", () => {
    const { getByRole } = renderSidebar();
    const extensionsBtn = getByRole("button", { name: /extensions/i });
    expect(extensionsBtn.getAttribute("aria-label")).toBe("Extensions");
  });

  it("renders empty quick actions hint when no quick actions are registered", () => {
    const { container } = renderSidebar();
    const hint = Array.from(container.querySelectorAll("div"))
      .find(el => el.textContent === "No quick actions");
    expect(hint).toBeDefined();
  });
});
