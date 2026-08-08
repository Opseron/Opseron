import { describe, it, expect } from "vitest";

// db.ts throws at import time when no DATABASE_URL is configured. The helper
// under test is pure and never touches the DB, so a placeholder is sufficient.
process.env.DATABASE_URL = "postgres://localhost:5432/vitest";

const { toCsv } = await import("./hrReports.js");

describe("toCsv", () => {
  it("emits a header row derived from the first row's keys", () => {
    expect(toCsv([{ name: "Ada", dept: "Eng" }, { name: "Bob", dept: "Ops" }])).toBe(
      "name,dept\nAda,Eng\nBob,Ops",
    );
  });

  it("returns an empty string for an empty row set", () => {
    expect(toCsv([])).toBe("");
  });

  it("quotes values containing commas", () => {
    expect(toCsv([{ name: "John, Jr." }])).toBe('name\n"John, Jr."');
  });

  it("escapes double quotes by doubling them", () => {
    expect(toCsv([{ note: 'say "hi"' }])).toBe('note\n"say ""hi"""');
  });

  it("renders null and undefined values as empty cells", () => {
    expect(toCsv([{ a: 1, b: null, c: undefined }])).toBe("a,b,c\n1,,");
  });

  it("serializes object values as JSON (quotes escaped per RFC-4180)", () => {
    expect(toCsv([{ meta: { x: 1 } }])).toBe('meta\n"{""x"":1}"');
  });

  it("honors a column override for ordering and filtering", () => {
    expect(toCsv([{ a: 1, b: 2 }], ["b", "a"])).toBe("b,a\n2,1");
    expect(toCsv([{ a: 1, b: 2 }], ["b"])).toBe("b\n2");
  });
});
