// Unit tests for StatusBadge — Requirement 8.4
import React from "react";
import { describe, it, expect } from "vitest";
import { render } from "@testing-library/react";
import { StatusBadge } from "@shared/components/ui/StatusBadge";

describe("StatusBadge", () => {
  const cases: Array<[string, string]> = [
    ["critical",    "op-badge--critical"],
    ["open",        "op-badge--open"],
    ["closed",      "op-badge--closed"],
    ["pending",     "op-badge--pending"],
    ["active",      "op-badge--active"],
    ["draft",       "op-badge--draft"],
    ["approved",    "op-badge--success"],
    ["rejected",    "op-badge--danger"],
    ["in-progress", "op-badge--info"],
    ["on-hold",     "op-badge--neutral"],
    ["won",         "op-badge--won"],
    ["lost",        "op-badge--lost"],
    ["new",         "op-badge--new"],
    ["success",     "op-badge--success"],
    ["warning",     "op-badge--warning"],
    ["danger",      "op-badge--danger"],
    ["info",        "op-badge--info"],
  ];

  it.each(cases)('status "%s" renders CSS class "%s"', (status, expectedClass) => {
    const { container } = render(<StatusBadge status={status} />);
    const span = container.querySelector("span");
    expect(span).not.toBeNull();
    expect(span!.className).toContain(expectedClass);
    expect(span!.className).toContain("op-badge");
  });

  it("unknown status falls back to op-badge--neutral", () => {
    const { container } = render(<StatusBadge status="unknown-xyz" />);
    const span = container.querySelector("span");
    expect(span!.className).toContain("op-badge--neutral");
  });

  it("size sm applies smaller font-size style", () => {
    const { container } = render(<StatusBadge status="active" size="sm" />);
    const span = container.querySelector("span") as HTMLSpanElement;
    expect(span.style.fontSize).toBe("0.6875rem");
  });

  it("size md applies no extra inline style", () => {
    const { container } = render(<StatusBadge status="active" size="md" />);
    const span = container.querySelector("span") as HTMLSpanElement;
    expect(span.style.fontSize).toBe("");
  });

  it("renders the status text as content", () => {
    const { getByText } = render(<StatusBadge status="pending" />);
    expect(getByText("pending")).toBeDefined();
  });
});
