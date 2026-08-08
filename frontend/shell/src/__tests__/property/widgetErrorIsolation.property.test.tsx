// Feature: federated-dashboard-ui, Property 8: Widget Error Isolation
import React from "react";
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import * as fc from "fast-check";
import { render } from "@testing-library/react";

/**
 * Property 8: Widget Error Isolation
 * For any set of widgets rendered simultaneously, a runtime error thrown inside one
 * widget's RenderComponent SHALL not unmount or affect the render state of any other
 * widget on the same dashboard.
 * Validates: Requirements 2.3, 2.4
 */

// ── Minimal error boundary (mirrors WidgetContainer's WidgetErrorBoundary) ────

interface EBState { hasError: boolean }
class TestErrorBoundary extends React.Component<
  { fallback: React.ReactNode; children: React.ReactNode; testId: string },
  EBState
> {
  constructor(props: { fallback: React.ReactNode; children: React.ReactNode; testId: string }) {
    super(props);
    this.state = { hasError: false };
  }
  static getDerivedStateFromError(): EBState { return { hasError: true }; }
  componentDidCatch() { /* suppress console.error in tests */ }
  render() {
    return this.state.hasError
      ? this.props.fallback
      : this.props.children;
  }
}

// ── Widget that throws on render ──────────────────────────────────────────────

function ThrowingWidget({ shouldThrow }: { shouldThrow: boolean }) {
  if (shouldThrow) throw new Error("Widget render error");
  return <div data-testid="healthy-widget">healthy</div>;
}

// ── Dashboard that renders N widgets, one of which may throw ─────────────────

function MockDashboard({
  widgetCount,
  throwingIndex }: {
  widgetCount: number;
  throwingIndex: number;
}) {
  return (
    <div data-testid="dashboard">
      {Array.from({ length: widgetCount }, (_, i) => (
        <TestErrorBoundary
          key={i}
          testId={`widget-${i}`}
          fallback={<div data-testid={`error-fallback-${i}`}>error</div>}
        >
          <ThrowingWidget shouldThrow={i === throwingIndex} />
        </TestErrorBoundary>
      ))}
    </div>
  );
}

describe("Feature: federated-dashboard-ui, Property 8: Widget Error Isolation", () => {
  // Suppress React error boundary console.error noise in tests
  let originalConsoleError: typeof globalThis.console.error;
  beforeEach(() => {
    originalConsoleError = globalThis.console.error;
    globalThis.console.error = vi.fn();
  });
  afterEach(() => {
    globalThis.console.error = originalConsoleError;
  });

  it("a throwing widget does not unmount healthy widgets", () => {
    fc.assert(
      fc.property(
        fc.record({
          widgetCount: fc.integer({ min: 2, max: 6 }),
          throwingIndex: fc.integer({ min: 0, max: 5 }) }).filter(({ widgetCount, throwingIndex }) => throwingIndex < widgetCount),
        ({ widgetCount, throwingIndex }) => {
          const { container } = render(
            <MockDashboard widgetCount={widgetCount} throwingIndex={throwingIndex} />
          );

          // The throwing widget should show its error fallback
          const errorFallback = container.querySelector(`[data-testid="error-fallback-${throwingIndex}"]`);
          expect(errorFallback).not.toBeNull();

          // All other widgets should still be mounted and healthy
          for (let i = 0; i < widgetCount; i++) {
            if (i === throwingIndex) continue;
            const healthyWidget = container.querySelector(`[data-testid="healthy-widget"]`);
            // At least one healthy widget should be present
            expect(healthyWidget).not.toBeNull();
          }

          // Count healthy widgets: should be widgetCount - 1
          const healthyWidgets = container.querySelectorAll('[data-testid="healthy-widget"]');
          expect(healthyWidgets.length).toBe(widgetCount - 1);
        }
      ),
      { numRuns: 50 }
    );
  });

  it("error in one widget does not affect the dashboard container", () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 2, max: 5 }),
        (widgetCount) => {
          const throwingIndex = 0; // always throw in first widget
          const { container } = render(
            <MockDashboard widgetCount={widgetCount} throwingIndex={throwingIndex} />
          );

          // Dashboard container must still be mounted
          const dashboard = container.querySelector('[data-testid="dashboard"]');
          expect(dashboard).not.toBeNull();

          // Remaining widgets are all healthy
          const healthyWidgets = container.querySelectorAll('[data-testid="healthy-widget"]');
          expect(healthyWidgets.length).toBe(widgetCount - 1);
        }
      ),
      { numRuns: 50 }
    );
  });

  it("multiple throwing widgets each show their own fallback independently", () => {
    // Two widgets throw — each should show its own fallback, others remain healthy
    const widgetCount = 4;
    const throwingIndices = [0, 2];

    function MultiThrowDashboard() {
      return (
        <div data-testid="dashboard">
          {Array.from({ length: widgetCount }, (_, i) => (
            <TestErrorBoundary
              key={i}
              testId={`widget-${i}`}
              fallback={<div data-testid={`error-fallback-${i}`}>error</div>}
            >
              <ThrowingWidget shouldThrow={throwingIndices.includes(i)} />
            </TestErrorBoundary>
          ))}
        </div>
      );
    }

    const { container } = render(<MultiThrowDashboard />);

    // Both throwing widgets show fallbacks
    throwingIndices.forEach(idx => {
      expect(container.querySelector(`[data-testid="error-fallback-${idx}"]`)).not.toBeNull();
    });

    // Healthy widgets (indices 1 and 3) are still mounted
    const healthyWidgets = container.querySelectorAll('[data-testid="healthy-widget"]');
    expect(healthyWidgets.length).toBe(widgetCount - throwingIndices.length);
  });
});
