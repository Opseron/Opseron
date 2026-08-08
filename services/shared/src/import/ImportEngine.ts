import { parse } from 'csv-parse/sync';
import * as XLSX from 'xlsx';
import type { z } from 'zod';
import { mapFields } from './FieldMapper.js';
import type {
  ImportOptions,
  ImportResult,
  DryRunResult,
  ValidationError,
  DuplicateMatch,
} from './types.js';

function detectDelimiter(buffer: Buffer): string {
  const sample = buffer.toString('utf-8').split('\n').slice(0, 5).join('\n');
  const delimiters = [',', ';', '\t'];
  let best = ',';
  let maxCols = 0;
  for (const d of delimiters) {
    const colCounts = sample.split('\n').filter(line => line.trim()).map(line => line.split(d).length);
    if (colCounts.length === 0) continue;
    const avg = colCounts.reduce((a, b) => a + b, 0) / colCounts.length;
    if (avg > maxCols) {
      maxCols = avg;
      best = d;
    }
  }
  return best;
}

function isHeaderRow(row: Record<string, unknown>): boolean {
  const keys = Object.keys(row);
  if (keys.length === 0) return true;
  const values = Object.values(row);
  const stringCount = values.filter(v => typeof v === 'string').length;
  return stringCount === 0;
}

function coerceValue(value: unknown): unknown {
  if (value === null || value === undefined) return value;
  if (typeof value === 'string') {
    const trimmed = value.trim();
    if (trimmed === '') return undefined;
    const num = Number(trimmed);
    if (!Number.isNaN(num) && trimmed !== '') return num;
    if (trimmed.toLowerCase() === 'true' || trimmed.toLowerCase() === 'false') return trimmed.toLowerCase() === 'true';
  }
  return value;
}

export async function parseFile(buffer: Buffer, format: 'csv' | 'xlsx'): Promise<Record<string, unknown>[]> {
  if (format === 'csv') {
    const delimiter = detectDelimiter(buffer);
    const content = buffer.toString('utf-8');
    const records = parse(content, {
      delimiter,
      columns: true,
      skip_empty_lines: true,
      trim: true,
      relax_column_count: true,
    }) as Record<string, unknown>[];

    const rows = records.filter(r => {
      const keys = Object.keys(r);
      return keys.length > 0 && keys.some(k => r[k] !== undefined && r[k] !== null && String(r[k]).trim() !== '');
    });

    if (rows.length > 0 && isHeaderRow(rows[0]!)) {
      rows.shift();
    }

    return rows.map(r => {
      const coerced: Record<string, unknown> = {};
      for (const [k, v] of Object.entries(r)) {
        coerced[k] = coerceValue(v);
      }
      return coerced;
    });
  }

  const workbook = XLSX.read(buffer, { type: 'buffer' });
  const sheetName = workbook.SheetNames[0];
  if (!sheetName) return [];
  const sheet = workbook.Sheets[sheetName];
  const jsonData = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, { defval: null }) as Record<string, unknown>[];
  return jsonData.map((r: Record<string, unknown>) => {
    const coerced: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(r)) {
      coerced[k] = coerceValue(v);
    }
    return coerced;
  });
}

export function validateRows(
  rows: Record<string, unknown>[],
  schema: z.ZodSchema,
  options?: { maxErrors?: number },
): { valid: Record<string, unknown>[]; errors: ValidationError[] } {
  const valid: Record<string, unknown>[] = [];
  const errors: ValidationError[] = [];
  const maxErrors = options?.maxErrors ?? 100;

  for (let i = 0; i < rows.length; i++) {
    if (errors.length >= maxErrors) break;
    const result = schema.safeParse(rows[i]!);
    if (result.success) {
      valid.push(result.data as Record<string, unknown>);
    } else {
      const fieldErrors = result.error.flatten().fieldErrors;
      for (const [field, msgs] of Object.entries(fieldErrors)) {
        if (msgs) {
          for (const msg of msgs as string[]) {
            errors.push({
              row: i + 1,
              field,
              message: msg,
              value: rows[i]![field],
            });
          }
        }
      }
    }
  }

  return { valid, errors };
}

export function dryRun(
  rows: Record<string, unknown>[],
  options: ImportOptions,
): DryRunResult {
  const mapped = mapFields(rows, options.fieldMappings);
  const fieldErrorCount = mapped.reduce((count, row) => {
    let rowErrors = 0;
    for (const fm of options.fieldMappings) {
      if (fm.required && !fm.defaultValue) {
        const val = row[fm.targetField];
        if (val === undefined || val === null || val === '') {
          rowErrors++;
        }
      }
    }
    return count + rowErrors;
  }, 0);

  const preview = mapped.slice(0, 10);

  return {
    validCount: mapped.length - fieldErrorCount,
    errorCount: fieldErrorCount,
    duplicateCount: 0,
    errors: [],
    duplicates: [],
    preview,
  };
}

export async function executeImport(
  rows: Record<string, unknown>[],
  options: ImportOptions,
  persistFn: (batch: Record<string, unknown>[]) => Promise<number>,
  progressFn?: (percent: number) => Promise<void>,
): Promise<ImportResult> {
  const start = Date.now();
  const batchSize = options.batchSize ?? 500;
  const maxErrors = options.maxErrors ?? 100;
  const mapped = mapFields(rows, options.fieldMappings);
  const errors: ValidationError[] = [];
  const duplicates: DuplicateMatch[] = [];
  let imported = 0;
  let skipped = 0;
  let failures = 0;
  let rowsProcessed = 0;

  for (let i = 0; i < mapped.length; i += batchSize) {
    const batch = mapped.slice(i, i + batchSize);
    const batchNum = Math.floor(i / batchSize) + 1;
    const totalBatches = Math.ceil(mapped.length / batchSize);
    rowsProcessed += batch.length;

    try {
      const count = await persistFn(batch);
      imported += count;
      if (count < batch.length) {
        const failedCount = batch.length - count;
        skipped += failedCount;
        failures += failedCount;
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      errors.push({ row: i + 1, field: '_batch', message: `Batch ${batchNum} failed: ${msg}` });
      skipped += batch.length;
      failures += batch.length;
    }

    if (failures >= maxErrors) {
      const abortError = new Error(
        `Import aborted: ${failures} failed rows exceed maxErrors (${maxErrors}) after ${rowsProcessed} rows processed`,
      ) as Error & { summary?: { rowsProcessed: number; errors: ValidationError[] } };
      abortError.summary = { rowsProcessed, errors };
      throw abortError;
    }

    if (progressFn) {
      const percent = Math.round((batchNum / totalBatches) * 100);
      await progressFn(Math.min(percent, 100));
    }
  }

  return {
    imported,
    skipped,
    errors,
    duplicates,
    totalRows: mapped.length,
    durationMs: Date.now() - start,
  };
}

export async function detectDuplicates(
  rows: Record<string, unknown>[],
  options: ImportOptions,
  checkFn: (field: string, value: unknown) => Promise<{ id: string } | null>,
): Promise<DuplicateMatch[]> {
  const duplicates: DuplicateMatch[] = [];
  const checked = new Set<string>();

  for (let i = 0; i < rows.length; i++) {
    const row = rows[i]!;
    for (const fm of options.fieldMappings) {
      const value = row[fm.targetField];
      if (value === undefined || value === null || value === '') continue;
      const key = `${fm.targetField}:${String(value)}`;
      if (checked.has(key)) continue;
      checked.add(key);

      const existing = await checkFn(fm.targetField, value);
      if (existing) {
        duplicates.push({
          row: i + 1,
          matchedField: fm.targetField,
          matchedValue: String(value),
          existingId: existing.id,
        });
      }
    }
  }

  return duplicates;
}
