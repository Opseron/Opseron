import type { FieldMapping } from './types.js';

function applyTransform(value: unknown, transform: NonNullable<FieldMapping['transform']>): unknown {
  if (value === null || value === undefined) return value;
  const str = String(value);
  switch (transform) {
    case 'string':
      return str;
    case 'number': {
      const n = Number(str);
      return Number.isNaN(n) ? value : n;
    }
    case 'boolean': {
      const lower = str.toLowerCase().trim();
      if (['true', '1', 'yes', 'y', 'on'].includes(lower)) return true;
      if (['false', '0', 'no', 'n', 'off'].includes(lower)) return false;
      return value;
    }
    case 'date': {
      const d = new Date(str);
      return Number.isNaN(d.getTime()) ? value : d.toISOString();
    }
    case 'lowercase':
      return str.toLowerCase();
    case 'uppercase':
      return str.toUpperCase();
    case 'trim':
      return str.trim();
  }
}

function resolveSourceField(headers: string[], mapping: FieldMapping): string | undefined {
  if (headers.includes(mapping.sourceField)) return mapping.sourceField;
  if (mapping.alias) {
    for (const a of mapping.alias) {
      if (headers.includes(a)) return a;
    }
  }
  return undefined;
}

export function mapFields(rows: Record<string, unknown>[], mappings: FieldMapping[]): Record<string, unknown>[] {
  return rows.map(row => {
    const mapped: Record<string, unknown> = {};
    for (const m of mappings) {
      const key = Object.keys(row).find(k => k === m.sourceField) ?? undefined;
      let rawValue: unknown = key !== undefined ? row[key] : undefined;
      if (rawValue === undefined || rawValue === null || rawValue === '') {
        if (m.required && m.defaultValue === undefined) {
          continue;
        }
        rawValue = m.defaultValue;
      }
      if (m.transform) {
        mapped[m.targetField] = applyTransform(rawValue, m.transform);
      } else {
        mapped[m.targetField] = rawValue;
      }
    }
    return mapped;
  });
}

export function detectFieldMapping(headers: string[], knownMappings: FieldMapping[]): FieldMapping[] {
  const matched: FieldMapping[] = [];
  for (const m of knownMappings) {
    if (resolveSourceField(headers, m)) {
      matched.push(m);
    }
  }
  return matched;
}

export function suggestFieldMapping(
  sourceHeaders: string[],
  targetFields: { name: string; aliases: string[] }[],
): FieldMapping[] {
  const suggestions: FieldMapping[] = [];
  const headerLower = sourceHeaders.map(h => h.toLowerCase());

  for (const tf of targetFields) {
    const allNames = [tf.name.toLowerCase(), ...tf.aliases.map(a => a.toLowerCase())];
    const idx = headerLower.findIndex(h => allNames.includes(h));
    if (idx >= 0) {
      suggestions.push({
        sourceField: sourceHeaders[idx]!,
        targetField: tf.name,
      });
      continue;
    }
    const partialIdx = headerLower.findIndex(h => allNames.some(n => h.includes(n) || n.includes(h)));
    if (partialIdx >= 0) {
      suggestions.push({
        sourceField: sourceHeaders[partialIdx]!,
        targetField: tf.name,
      });
    }
  }

  return suggestions;
}
