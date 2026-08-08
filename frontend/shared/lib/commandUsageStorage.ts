interface CommandUsageRecord {
  commandId: string;
  label: string;
  count: number;
  lastUsed: number;
}

const STORAGE_KEY = "op:command:usage";

function loadRecords(): Record<string, CommandUsageRecord> {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

function saveRecords(records: Record<string, CommandUsageRecord>): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(records));
  } catch { /* storage unavailable */ }
}

export function recordCommandUsage(commandId: string, label: string): void {
  const records = loadRecords();
  const existing = records[commandId];
  records[commandId] = {
    commandId,
    label,
    count: (existing?.count ?? 0) + 1,
    lastUsed: Date.now(),
  };
  saveRecords(records);
}

export function getMostUsedCommands(limit = 10): CommandUsageRecord[] {
  const records = loadRecords();
  return Object.values(records)
    .sort((a, b) => b.count - a.count || b.lastUsed - a.lastUsed)
    .slice(0, limit);
}

export function getRecentCommands(limit = 5): CommandUsageRecord[] {
  const records = loadRecords();
  return Object.values(records)
    .filter((r) => r.count > 0)
    .sort((a, b) => b.lastUsed - a.lastUsed)
    .slice(0, limit);
}

export function clearCommandUsageRecords(): void {
  try {
    localStorage.removeItem(STORAGE_KEY);
  } catch { /* storage unavailable */ }
}
