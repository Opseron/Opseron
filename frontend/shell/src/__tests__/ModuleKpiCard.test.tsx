// Unit tests for ModuleKpiCard — Requirements 2.8, 2.9, 2.10
import React from "react";
import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import { ModuleKpiCard } from "@shared/src/components/ModuleKpiCard";

function getStripe(container: HTMLElement): HTMLElement {
  return container.querySelector(".op-module-kpi-card__stripe") as HTMLElement;
}

function getLabel(container: HTMLElement): HTMLElement {
  return container.querySelector(".op-module-kpi-card__label") as HTMLElement;
}

function getValue(container: HTMLElement): HTMLElement {
  return container.querySelector(".op-module-kpi-card__value") as HTMLElement;
}

describe("ModuleKpiCard — alert state rendering", () => {
  it("renders default (green) accent stripe when no alertState", () => {
    const { container } = render(<ModuleKpiCard label="Revenue" value="$1M" />);
    expect(getStripe(container).style.background).toBe("var(--op-chart-5)");
    expect(getValue(container).style.color).toBe("var(--op-text)");
  });

  it("renders label color var(--op-muted) when no alertState", () => {
    const { container } = render(<ModuleKpiCard label="Revenue" value="$1M" />);
    expect(getLabel(container).style.color).toBe("var(--op-muted)");
  });

  it("alertState=normal renders default accent stripe", () => {
    const { container } = render(
      <ModuleKpiCard label="Revenue" value="$1M" alertState="normal" />
    );
    expect(getStripe(container).style.background).toBe("var(--op-chart-5)");
    expect(getValue(container).style.color).toBe("var(--op-text)");
  });

  it("alertState=critical renders var(--op-danger) accent stripe and value", () => {
    const { container } = render(
      <ModuleKpiCard label="Critical Alerts" value="5" alertState="critical" />
    );
    expect(getStripe(container).style.background).toBe("var(--op-danger)");
    expect(getValue(container).style.color).toBe("var(--op-danger)");
  });

  it("alertState=warning renders var(--op-warning) accent stripe and value", () => {
    const { container } = render(
      <ModuleKpiCard label="Warnings" value="3" alertState="warning" />
    );
    expect(getStripe(container).style.background).toBe("var(--op-warning)");
    expect(getValue(container).style.color).toBe("var(--op-warning)");
  });

  it("custom hex color prop maps to nearest named bento accent", () => {
    const { container } = render(
      <ModuleKpiCard label="Revenue" value="$1M" color="var(--op-chart-2, #f97316)" />
    );
    // #f97316 → orange bento accent
    expect(getStripe(container).style.background).toBe("var(--op-chart-2)");
  });
});

describe("ModuleKpiCard — loading op-skeleton", () => {
  it("renders op-skeleton elements when isLoading=true", () => {
    const { container } = render(
      <ModuleKpiCard label="Revenue" value="$1M" isLoading />
    );
    const skeletons = container.querySelectorAll(".op-skeleton");
    expect(skeletons.length).toBeGreaterThanOrEqual(2);
  });

  it("does not render label or value when isLoading=true", () => {
    const { container } = render(
      <ModuleKpiCard label="Revenue" value="$1M" isLoading />
    );
    expect(container.querySelector(".op-module-kpi-card__label")).toBeNull();
    expect(container.querySelector(".op-module-kpi-card__value")).toBeNull();
  });

  it("renders label and value when isLoading=false", () => {
    const { container } = render(
      <ModuleKpiCard label="Revenue" value="$1M" isLoading={false} />
    );
    expect(container.querySelector(".op-module-kpi-card__label")).not.toBeNull();
    expect(container.querySelector(".op-module-kpi-card__value")).not.toBeNull();
  });
});

describe("ModuleKpiCard — trend indicator", () => {
  it("renders trend pill for upward trend with positive color", () => {
    const { container, getByText } = render(
      <ModuleKpiCard
        label="Revenue"
        value="$1M"
        trend={{ value: 12, direction: "up" }}
      />
    );
    expect(getByText("12%")).toBeDefined();
    const trendEl = container.querySelector("[aria-hidden]")?.parentElement as HTMLElement;
    expect(trendEl?.style.color).toBe("var(--op-badge-green)");
  });

  it("renders trend pill for downward trend with danger color", () => {
    const { container, getByText } = render(
      <ModuleKpiCard
        label="Expenses"
        value="$500K"
        trend={{ value: 5, direction: "down" }}
      />
    );
    expect(getByText("5%")).toBeDefined();
    const trendEl = container.querySelector("[aria-hidden]")?.parentElement as HTMLElement;
    expect(trendEl?.style.color).toBe("var(--op-danger)");
  });

  it("does not render trend pill when trend is omitted", () => {
    render(<ModuleKpiCard label="Revenue" value="$1M" />);
    expect(screen.queryByText("Up")).toBeNull();
    expect(screen.queryByText("Down")).toBeNull();
  });

  it("renders trend pill using trendDirection alias", () => {
    const { container, getByText } = render(
      <ModuleKpiCard label="Revenue" value="$1M" trendDirection="up" />
    );
    expect(getByText("Up")).toBeDefined();
    const trendEl = container.querySelector("[aria-hidden]")?.parentElement as HTMLElement;
    expect(trendEl?.style.color).toBe("var(--op-badge-green)");
  });
});

describe("ModuleKpiCard — href link wrapping", () => {
  it("wraps content in an anchor when href is provided", () => {
    const { container } = render(
      <ModuleKpiCard label="Revenue" value="$1M" href="/finance" />
    );
    const anchor = container.querySelector("a");
    expect(anchor).not.toBeNull();
    expect(anchor?.getAttribute("href")).toBe("/finance");
  });

  it("anchor exposes an aria-label describing the KPI", () => {
    const { container } = render(
      <ModuleKpiCard label="Revenue" value="$1M" href="/finance" />
    );
    const anchor = container.querySelector("a");
    expect(anchor?.getAttribute("aria-label")).toBe("Revenue: $1M");
  });

  it("does not render anchor when href is omitted", () => {
    const { container } = render(<ModuleKpiCard label="Revenue" value="$1M" />);
    expect(container.querySelector("a")).toBeNull();
  });
});
