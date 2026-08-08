// Feature: federated-dashboard-ui, Property 9: KPI Alert State Rendering
import React from "react";
import { describe, it, expect } from "vitest";
import * as fc from "fast-check";
import { render } from "@testing-library/react";
import { ModuleKpiCard } from "@shared/src/components/ModuleKpiCard";

/**
 * Property 9: KPI Alert State Rendering
 * For any KpiCard with alertState="critical", rendered accent stripe and value use var(--op-danger).
 * For any KpiCard with alertState="warning", rendered accent stripe and value use var(--op-warning).
 * Validates: Requirements 2.9, 2.10
 */

function getStripe(container: HTMLElement): HTMLElement {
  const el = container.querySelector(".op-module-kpi-card__stripe") as HTMLElement;
  if (!el) throw new Error("No .op-module-kpi-card__stripe element found");
  return el;
}

function getValue(container: HTMLElement): HTMLElement {
  const el = container.querySelector(".op-module-kpi-card__value") as HTMLElement;
  if (!el) throw new Error("No .op-module-kpi-card__value element found");
  return el;
}

describe("Feature: federated-dashboard-ui, Property 9: KPI Alert State Rendering", () => {
  it("alertState=critical renders accent stripe with var(--op-danger)", () => {
    fc.assert(
      fc.property(
        fc.record({
          label: fc.string({ minLength: 1, maxLength: 30 }),
          value: fc.oneof(fc.string({ minLength: 1 }), fc.integer()) }),
        ({ label, value }) => {
          const { container } = render(
            <ModuleKpiCard label={label} value={value} alertState="critical" />
          );
          const stripe = getStripe(container);
          expect(stripe.style.background).toBe("var(--op-danger)");
        }
      ),
      { numRuns: 100 }
    );
  });

  it("alertState=critical renders value with var(--op-danger) color", () => {
    fc.assert(
      fc.property(
        fc.record({
          label: fc.string({ minLength: 1, maxLength: 30 }),
          value: fc.oneof(fc.string({ minLength: 1 }), fc.integer()) }),
        ({ label, value }) => {
          const { container } = render(
            <ModuleKpiCard label={label} value={value} alertState="critical" />
          );
          const valueEl = getValue(container);
          expect(valueEl.style.color).toBe("var(--op-danger)");
        }
      ),
      { numRuns: 100 }
    );
  });

  it("alertState=warning renders accent stripe with var(--op-warning)", () => {
    fc.assert(
      fc.property(
        fc.record({
          label: fc.string({ minLength: 1, maxLength: 30 }),
          value: fc.oneof(fc.string({ minLength: 1 }), fc.integer()) }),
        ({ label, value }) => {
          const { container } = render(
            <ModuleKpiCard label={label} value={value} alertState="warning" />
          );
          const stripe = getStripe(container);
          expect(stripe.style.background).toBe("var(--op-warning)");
        }
      ),
      { numRuns: 100 }
    );
  });

  it("alertState=warning renders value with var(--op-warning) color", () => {
    fc.assert(
      fc.property(
        fc.record({
          label: fc.string({ minLength: 1, maxLength: 30 }),
          value: fc.oneof(fc.string({ minLength: 1 }), fc.integer()) }),
        ({ label, value }) => {
          const { container } = render(
            <ModuleKpiCard label={label} value={value} alertState="warning" />
          );
          const valueEl = getValue(container);
          expect(valueEl.style.color).toBe("var(--op-warning)");
        }
      ),
      { numRuns: 100 }
    );
  });

  it("alertState=normal (or omitted) renders default accent stripe without danger/warning", () => {
    fc.assert(
      fc.property(
        fc.record({
          label: fc.string({ minLength: 1, maxLength: 30 }),
          value: fc.oneof(fc.string({ minLength: 1 }), fc.integer()),
          alertState: fc.constantFrom("normal" as const, undefined) }),
        ({ label, value, alertState }) => {
          const { container } = render(
            <ModuleKpiCard label={label} value={value} alertState={alertState} />
          );
          const stripe = getStripe(container);
          expect(stripe.style.background).toBe("var(--op-chart-5)");
          expect(stripe.style.background).not.toBe("var(--op-danger)");
          expect(stripe.style.background).not.toBe("var(--op-warning)");
        }
      ),
      { numRuns: 100 }
    );
  });

  it("alertState=normal renders value with var(--op-text) color", () => {
    fc.assert(
      fc.property(
        fc.record({
          label: fc.string({ minLength: 1, maxLength: 30 }),
          value: fc.oneof(fc.string({ minLength: 1 }), fc.integer()) }),
        ({ label, value }) => {
          const { container } = render(
            <ModuleKpiCard label={label} value={value} alertState="normal" />
          );
          const valueEl = getValue(container);
          expect(valueEl.style.color).toBe("var(--op-text)");
        }
      ),
      { numRuns: 100 }
    );
  });
});
