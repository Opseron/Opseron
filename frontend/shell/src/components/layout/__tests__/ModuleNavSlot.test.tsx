import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { ModuleNavSlot } from "../ModuleNavSlot";

describe("ModuleNavSlot", () => {
  it("renders no navigation UI", () => {
    render(
      <MemoryRouter>
        <ModuleNavSlot />
      </MemoryRouter>
    );
    expect(screen.queryByTestId("module-nav-tabs")).toBeNull();
    expect(document.querySelectorAll('[data-testid="module-nav-tabs"]')).toHaveLength(0);
  });
});
