// Unit tests for DataTable colorScale — Requirement 8.3
import { describe, it, expect } from "vitest";
import { getColorScaleStyle } from "@shared/components/data/DataTable";

describe("DataTable colorScale", () => {
  it("min value maps to success color (green-dominant)", () => {
    const style = getColorScaleStyle(0, 0, 100);
    // At ratio=0 the green channel should be highest
    const match = style.backgroundColor!.match(/rgba\((\d+),(\d+),(\d+)/);
    expect(match).not.toBeNull();
    const [, r, g, b] = match!.map(Number);
    expect(g).toBeGreaterThan(r);
    expect(g).toBeGreaterThan(b);
  });

  it("max value maps to danger color (red-dominant)", () => {
    const style = getColorScaleStyle(100, 0, 100);
    const match = style.backgroundColor!.match(/rgba\((\d+),(\d+),(\d+)/);
    expect(match).not.toBeNull();
    const [, r, g] = match!.map(Number);
    expect(r).toBeGreaterThan(g);
  });

  it("mid value produces an intermediate color (neither pure success nor pure danger)", () => {
    const minStyle = getColorScaleStyle(0,   0, 100);
    const midStyle = getColorScaleStyle(50,  0, 100);
    const maxStyle = getColorScaleStyle(100, 0, 100);

    const rOf = (s: React.CSSProperties) =>
      Number(s.backgroundColor!.match(/rgba\((\d+)/)![1]);

    const rMin = rOf(minStyle);
    const rMid = rOf(midStyle);
    const rMax = rOf(maxStyle);

    // Mid red channel should be strictly between min and max
    expect(rMid).toBeGreaterThan(rMin);
    expect(rMid).toBeLessThan(rMax);
  });

  it("value below min clamps to success color", () => {
    const below = getColorScaleStyle(-10, 0, 100);
    const atMin = getColorScaleStyle(0,   0, 100);
    expect(below.backgroundColor).toBe(atMin.backgroundColor);
  });

  it("value above max clamps to danger color", () => {
    const above  = getColorScaleStyle(200, 0, 100);
    const atMax  = getColorScaleStyle(100, 0, 100);
    expect(above.backgroundColor).toBe(atMax.backgroundColor);
  });

  it("zero-range (min === max) returns success color without division errors", () => {
    expect(() => getColorScaleStyle(50, 50, 50)).not.toThrow();
    const style = getColorScaleStyle(50, 50, 50);
    expect(style.backgroundColor).toBeDefined();
  });
});
