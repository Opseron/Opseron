import { describe, it, expect } from "vitest";

// db.ts throws at import time when no DATABASE_URL is configured. The pure
// validateBalance function never touches the DB, so a placeholder URL is
// sufficient to allow the module graph to load.
process.env.DATABASE_URL = "postgres://localhost:5432/vitest";

const { validateBalance, ValidationError } = await import("./journalEntries.js");

interface TestLine {
  accountId: string;
  debit: string;
  credit: string;
  description?: string;
}

function line(debit: string, credit: string, accountId = "00000000-0000-0000-0000-000000000001"): TestLine {
  return { accountId, debit, credit, description: "test line" };
}

function expectValidationError(fn: () => void, code: string): void {
  let thrown: unknown;
  try {
    fn();
  } catch (err) {
    thrown = err;
  }
  expect(thrown).toBeInstanceOf(ValidationError);
  expect((thrown as InstanceType<typeof ValidationError>).code).toBe(code);
}

describe("validateBalance", () => {
  it("throws INSUFFICIENT_LINES when fewer than 2 lines are provided", () => {
    expectValidationError(() => validateBalance([]), "INSUFFICIENT_LINES");
    expectValidationError(() => validateBalance([line("100.00", "0")]), "INSUFFICIENT_LINES");
  });

  it("throws AMBIGUOUS_LINE when a line has both debit and credit greater than zero", () => {
    expectValidationError(
      () =>
        validateBalance([
          line("100.00", "50.00"),
          line("0", "50.00"),
        ]),
      "AMBIGUOUS_LINE"
    );
  });

  it("throws UNBALANCED_ENTRY when total debits do not equal total credits", () => {
    expectValidationError(
      () =>
        validateBalance([
          line("100.00", "0"),
          line("0", "90.00"),
        ]),
      "UNBALANCED_ENTRY"
    );
  });

  it("passes for a balanced 2-line entry", () => {
    expect(() =>
      validateBalance([
        line("100.00", "0"),
        line("0", "100.00"),
      ])
    ).not.toThrow();
  });

  it("passes for a balanced entry at the tolerance boundary (difference 0.00005)", () => {
    expect(() =>
      validateBalance([
        line("100.00005", "0"),
        line("0", "100.00000"),
      ])
    ).not.toThrow();
  });
});
