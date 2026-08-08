/**
 * Formula Evaluator — computes values for formula-type custom fields.
 *
 * Supports:
 *   - Arithmetic operators: +, -, *, /
 *   - Field references: {fieldName} syntax
 *   - Functions: SUM, AVG, MIN, MAX, IF, CONCAT, ROUND, DATEDIFF
 *
 * Design principles:
 *   - Division by zero returns null (never throws)
 *   - Type mismatches return null
 *   - Unknown field references return null
 *   - Output type is consistent for a given formula + record shape
 */

export type FormulaValue = number | string | boolean | null;
export type RecordData = Record<string, unknown>;

// ── Tokenizer ─────────────────────────────────────────────────────────────────

type TokenType =
  | "NUMBER"
  | "STRING"
  | "FIELD"
  | "IDENT"
  | "LPAREN"
  | "RPAREN"
  | "COMMA"
  | "PLUS"
  | "MINUS"
  | "STAR"
  | "SLASH"
  | "EOF";

interface Token {
  type: TokenType;
  value: string;
}

function tokenize(formula: string): Token[] {
  const tokens: Token[] = [];
  let i = 0;

  while (i < formula.length) {
    const ch = formula[i]!;

    // Whitespace
    if (/\s/.test(ch)) { i++; continue; }

    // Numbers (integer or decimal)
    if (/[0-9]/.test(ch) || (ch === "-" && /[0-9]/.test(formula[i + 1] ?? ""))) {
      let num = ch;
      i++;
      while (i < formula.length && /[0-9.]/.test(formula[i]!)) {
        num += formula[i]!;
        i++;
      }
      tokens.push({ type: "NUMBER", value: num });
      continue;
    }

    // String literals (single or double quoted)
    if (ch === '"' || ch === "'") {
      const quote = ch;
      let str = "";
      i++;
      while (i < formula.length && formula[i] !== quote) {
        str += formula[i]!;
        i++;
      }
      i++; // closing quote
      tokens.push({ type: "STRING", value: str });
      continue;
    }

    // Field references: {fieldName}
    if (ch === "{") {
      let field = "";
      i++;
      while (i < formula.length && formula[i] !== "}") {
        field += formula[i]!;
        i++;
      }
      i++; // closing }
      tokens.push({ type: "FIELD", value: field.trim() });
      continue;
    }

    // Identifiers / function names
    if (/[A-Za-z_]/.test(ch)) {
      let ident = "";
      while (i < formula.length && /[A-Za-z0-9_]/.test(formula[i]!)) {
        ident += formula[i]!;
        i++;
      }
      tokens.push({ type: "IDENT", value: ident.toUpperCase() });
      continue;
    }

    // Operators and punctuation
    switch (ch) {
      case "(": tokens.push({ type: "LPAREN", value: "(" }); break;
      case ")": tokens.push({ type: "RPAREN", value: ")" }); break;
      case ",": tokens.push({ type: "COMMA", value: "," }); break;
      case "+": tokens.push({ type: "PLUS", value: "+" }); break;
      case "-": tokens.push({ type: "MINUS", value: "-" }); break;
      case "*": tokens.push({ type: "STAR", value: "*" }); break;
      case "/": tokens.push({ type: "SLASH", value: "/" }); break;
    }
    i++;
  }

  tokens.push({ type: "EOF", value: "" });
  return tokens;
}

// ── Parser / Evaluator ────────────────────────────────────────────────────────

class FormulaParser {
  private tokens: Token[];
  private pos = 0;
  private record: RecordData;

  constructor(tokens: Token[], record: RecordData) {
    this.tokens = tokens;
    this.record = record;
  }

  private peek(): Token {
    return this.tokens[this.pos] ?? { type: "EOF", value: "" };
  }

  private consume(): Token {
    const t = this.tokens[this.pos] ?? { type: "EOF", value: "" };
    this.pos++;
    return t;
  }

  private expect(type: TokenType): Token {
    const t = this.consume();
    if (t.type !== type) throw new Error(`Expected ${type}, got ${t.type} ("${t.value}")`);
    return t;
  }

  /** Entry point: additive expression */
  parseExpr(): FormulaValue {
    return this.parseAdditive();
  }

  private parseAdditive(): FormulaValue {
    let left = this.parseMultiplicative();

    while (this.peek().type === "PLUS" || this.peek().type === "MINUS") {
      const op = this.consume().type;
      const right = this.parseMultiplicative();

      if (op === "PLUS") {
        // String concatenation if either side is a string
        if (typeof left === "string" || typeof right === "string") {
          left = String(left ?? "") + String(right ?? "");
        } else if (typeof left === "number" && typeof right === "number") {
          left = left + right;
        } else {
          left = null;
        }
      } else {
        if (typeof left === "number" && typeof right === "number") {
          left = left - right;
        } else {
          left = null;
        }
      }
    }

    return left;
  }

  private parseMultiplicative(): FormulaValue {
    let left = this.parseUnary();

    while (this.peek().type === "STAR" || this.peek().type === "SLASH") {
      const op = this.consume().type;
      const right = this.parseUnary();

      if (typeof left === "number" && typeof right === "number") {
        if (op === "SLASH") {
          // Division by zero → null (never throws)
          left = right === 0 ? null : left / right;
        } else {
          left = left * right;
        }
      } else {
        left = null;
      }
    }

    return left;
  }

  private parseUnary(): FormulaValue {
    if (this.peek().type === "MINUS") {
      this.consume();
      const val = this.parsePrimary();
      return typeof val === "number" ? -val : null;
    }
    return this.parsePrimary();
  }

  private parsePrimary(): FormulaValue {
    const t = this.peek();

    if (t.type === "NUMBER") {
      this.consume();
      return parseFloat(t.value);
    }

    if (t.type === "STRING") {
      this.consume();
      return t.value;
    }

    if (t.type === "FIELD") {
      this.consume();
      const raw = this.record[t.value];
      return coerceValue(raw);
    }

    if (t.type === "IDENT") {
      return this.parseFunction();
    }

    if (t.type === "LPAREN") {
      this.consume();
      const val = this.parseExpr();
      this.expect("RPAREN");
      return val;
    }

    return null;
  }

  private parseFunction(): FormulaValue {
    const name = this.consume().value; // already uppercased
    this.expect("LPAREN");

    const args: FormulaValue[] = [];
    while (this.peek().type !== "RPAREN" && this.peek().type !== "EOF") {
      args.push(this.parseExpr());
      if (this.peek().type === "COMMA") this.consume();
    }
    this.expect("RPAREN");

    return applyFunction(name, args);
  }
}

// ── Built-in functions ────────────────────────────────────────────────────────

function applyFunction(name: string, args: FormulaValue[]): FormulaValue {
  switch (name) {
    case "SUM": {
      const nums = args.filter((a): a is number => typeof a === "number");
      return nums.length === 0 ? null : nums.reduce((acc, n) => acc + n, 0);
    }

    case "AVG": {
      const nums = args.filter((a): a is number => typeof a === "number");
      if (nums.length === 0) return null;
      return nums.reduce((acc, n) => acc + n, 0) / nums.length;
    }

    case "MIN": {
      const nums = args.filter((a): a is number => typeof a === "number");
      return nums.length === 0 ? null : Math.min(...nums);
    }

    case "MAX": {
      const nums = args.filter((a): a is number => typeof a === "number");
      return nums.length === 0 ? null : Math.max(...nums);
    }

    case "IF": {
      // IF(condition, trueValue, falseValue)
      if (args.length < 2) return null;
      const condition = args[0];
      const trueVal = args[1] ?? null;
      const falseVal = args[2] ?? null;
      return isTruthy(condition) ? trueVal : falseVal;
    }

    case "CONCAT": {
      return args.map((a) => (a === null ? "" : String(a))).join("");
    }

    case "ROUND": {
      // ROUND(value, decimals?)
      const val = args[0];
      const decimals = typeof args[1] === "number" ? Math.max(0, Math.floor(args[1])) : 0;
      if (typeof val !== "number") return null;
      const factor = Math.pow(10, decimals);
      return Math.round(val * factor) / factor;
    }

    case "DATEDIFF": {
      // DATEDIFF(date1, date2) → difference in days (date1 - date2)
      const d1 = parseDate(args[0]);
      const d2 = parseDate(args[1]);
      if (d1 === null || d2 === null) return null;
      const diffMs = d1.getTime() - d2.getTime();
      return Math.round(diffMs / (1000 * 60 * 60 * 24));
    }

    default:
      return null;
  }
}

// ── Helpers ───────────────────────────────────────────────────────────────────

function coerceValue(raw: unknown): FormulaValue {
  if (raw === null || raw === undefined) return null;
  if (typeof raw === "number") return raw;
  if (typeof raw === "boolean") return raw;
  if (typeof raw === "string") {
    const n = Number(raw);
    if (!isNaN(n) && raw.trim() !== "") return n;
    return raw;
  }
  return null;
}

function isTruthy(val: FormulaValue): boolean {
  if (val === null || val === false || val === 0 || val === "") return false;
  return true;
}

function parseDate(val: FormulaValue): Date | null {
  if (val === null) return null;
  if (typeof val === "string") {
    const d = new Date(val);
    return isNaN(d.getTime()) ? null : d;
  }
  if (typeof val === "number") return new Date(val);
  return null;
}

// ── Public API ────────────────────────────────────────────────────────────────

/**
 * Evaluates a formula string against a record data object.
 *
 * @param formula - Formula expression, e.g. "{price} * {qty}" or "ROUND({total}, 2)"
 * @param record  - Key-value map of field names to their current values
 * @returns Computed value, or null on any error (type mismatch, division by zero, etc.)
 *
 * @example
 * evaluateFormula("{price} * {qty}", { price: 10, qty: 3 }) // → 30
 * evaluateFormula("ROUND({total} / {count}, 2)", { total: 10, count: 0 }) // → null
 * evaluateFormula("IF({score} > 50, 'pass', 'fail')", { score: 75 }) // → "pass"
 */
export function evaluateFormula(formula: string, record: RecordData): FormulaValue {
  if (!formula || formula.trim() === "") return null;

  try {
    const tokens = tokenize(formula.trim());
    const parser = new FormulaParser(tokens, record);
    return parser.parseExpr();
  } catch {
    return null;
  }
}

/**
 * Field-definition shape accepted by {@link evaluateFormulaField} — matches
 * the custom-object field definitions (`dataType`, optional `formula`, and the
 * legacy `defaultValue` slot used to carry the expression).
 */
export interface FormulaFieldDef {
  dataType: string;
  formula?: unknown;
  defaultValue?: unknown;
}

/**
 * Evaluates a formula-typed field definition against a record.
 *
 * The expression is read from the field's `formula` key, falling back to a
 * non-empty string `defaultValue` (legacy custom-object field definitions
 * stored the expression there). The result is a string/number/boolean as the
 * formula produces, or null when the field is not a formula / has no
 * expression / evaluation fails (division by zero, unknown references, ...).
 *
 * @example
 * evaluateFormulaField({ dataType: "formula", formula: "{price} * {qty}" }, { price: 10, qty: 3 }) // → 30
 */
export function evaluateFormulaField(field: FormulaFieldDef, record: RecordData): FormulaValue {
  if (field.dataType !== "formula") return null;
  const raw =
    typeof field.formula === "string" && field.formula.trim() !== ""
      ? field.formula
      : typeof field.defaultValue === "string" && field.defaultValue.trim() !== ""
        ? field.defaultValue
        : null;
  if (raw === null) return null;
  return evaluateFormula(raw, record);
}

const rollupPattern = /^(SUM|AVG|MIN|MAX|COUNT)\(\{([a-zA-Z_][a-zA-Z0-9_]*)(?:\.([a-zA-Z_][a-zA-Z0-9_]*))?\}\)$/i;

export interface RollupReference {
  func: "SUM" | "AVG" | "MIN" | "MAX" | "COUNT";
  /** Declared relation field the rollup aggregates over. */
  relationField: string;
  /** Target-object field being aggregated (null for COUNT({rel})). */
  targetField: string | null;
}

/**
 * Parses a rollup-style expression: SUM({rel.amount}) / AVG({rel.price}) /
 * COUNT({rel}) — `rel` must be a declared relation field on the main object.
 * Returns null when the expression is not a rollup.
 */
export function parseRollupFormula(formula: string): RollupReference | null {
  if (!formula || formula.trim() === "") return null;
  const match = formula.trim().match(rollupPattern);
  if (!match) return null;
  return {
    func: match[1]!.toUpperCase() as RollupReference["func"],
    relationField: match[2]!,
    targetField: match[3] ?? null,
  };
}

export function evaluateRollupFormula(
  formula: string,
  mainRecord: RecordData,
  relatedRecords: RecordData[],
): FormulaValue {
  const parsed = parseRollupFormula(formula);
  if (!parsed) {
    return evaluateFormula(formula, mainRecord);
  }

  if (parsed.func === "COUNT") {
    return relatedRecords.length;
  }

  if (!parsed.targetField) return null;

  const values = relatedRecords
    .map((r) => r[parsed.targetField!])
    .filter((v): v is number => typeof v === "number");

  if (values.length === 0) return null;

  switch (parsed.func) {
    case "SUM": return values.reduce((acc, n) => acc + n, 0);
    case "AVG": return values.reduce((acc, n) => acc + n, 0) / values.length;
    case "MIN": return Math.min(...values);
    case "MAX": return Math.max(...values);
    default: return null;
  }
}

// ── Cross-record reference validation ─────────────────────────────────────────

export interface FormulaFieldReference {
  /** Set when the reference is dotted ({rel.field}) — the relation field name. */
  relation: string | null;
  /** Plain field name ({field}) or the target field after the dot. */
  field: string;
}

/**
 * Extracts every {field} reference from a formula using the same tokenizer the
 * evaluator uses (brace tokens inside string literals are ignored).
 */
export function parseFormulaReferences(formula: string): FormulaFieldReference[] {
  if (!formula || formula.trim() === "") return [];
  const refs: FormulaFieldReference[] = [];
  for (const token of tokenize(formula)) {
    if (token.type !== "FIELD") continue;
    const parts = token.value.split(".");
    if (parts.length === 2) {
      refs.push({ relation: parts[0]!, field: parts[1]! });
    } else {
      refs.push({ relation: null, field: parts[0]! });
    }
  }
  return refs;
}

/**
 * Validates that every field reference in a formula resolves to a declared
 * field. Plain references must exist in `fieldNames`; dotted rollup references
 * ({rel.field}) must have `rel` in `relationFieldNames`. Returns an error
 * message or null when the formula is valid.
 */
export function validateFormulaReferences(
  formula: string,
  fieldNames: ReadonlySet<string>,
  relationFieldNames: ReadonlySet<string>,
): string | null {
  for (const ref of parseFormulaReferences(formula)) {
    if (ref.relation) {
      if (!relationFieldNames.has(ref.relation)) {
        return `Formula references '${ref.relation}' which is not a declared relation field`;
      }
    } else if (!fieldNames.has(ref.field)) {
      return `Formula references unknown field '${ref.field}'`;
    }
  }
  return null;
}
