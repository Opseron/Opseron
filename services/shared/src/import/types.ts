export interface ImportOptions {
  entityType: string;
  tenantId: string;
  userId: string;
  fieldMappings: FieldMapping[];
  batchSize?: number;
  maxErrors?: number;
}

export interface ImportResult {
  imported: number;
  skipped: number;
  errors: ValidationError[];
  duplicates: DuplicateMatch[];
  totalRows: number;
  durationMs: number;
}

export interface DryRunResult {
  validCount: number;
  errorCount: number;
  duplicateCount: number;
  errors: ValidationError[];
  duplicates: DuplicateMatch[];
  preview: Record<string, unknown>[];
}

export interface ValidationError {
  row: number;
  field: string;
  message: string;
  value?: unknown;
}

export interface DuplicateMatch {
  row: number;
  matchedField: string;
  matchedValue: string;
  existingId: string;
}

export interface FieldMapping {
  sourceField: string;
  targetField: string;
  transform?: 'string' | 'number' | 'boolean' | 'date' | 'lowercase' | 'uppercase' | 'trim';
  required?: boolean;
  defaultValue?: unknown;
  alias?: string[];
}

export interface ScheduledExportOptions {
  id?: string;
  tenantId: string;
  userId: string;
  entityType: string;
  format: 'csv' | 'xlsx';
  cron: string;
  filters?: Record<string, unknown>;
  fieldMappings?: FieldMapping[];
  recipients?: string[];
}

export interface ScheduledExport {
  id: string;
  tenantId: string;
  userId: string;
  entityType: string;
  format: 'csv' | 'xlsx';
  cron: string;
  filters: Record<string, unknown>;
  fieldMappings: FieldMapping[];
  recipients: string[];
  nextRunAt: string | null;
  lastRunAt: string | null;
  isActive: boolean;
  createdAt: string;
}

export interface ImportJobRecord {
  id: string;
  tenantId: string;
  userId: string;
  entityType: string;
  fileName: string;
  fileFormat: 'csv' | 'xlsx';
  status: 'pending' | 'processing' | 'completed' | 'failed';
  progress: number;
  totalRows: number;
  imported: number;
  skipped: number;
  errorCount: number;
  errors: ValidationError[];
  startedAt?: string;
  completedAt?: string;
  createdAt: string;
}

export interface ImportJobPayload {
  importJobId: string;
  tenantId: string;
  userId: string;
  entityType: string;
  fileName: string;
  fileFormat: 'csv' | 'xlsx';
  fieldMappings: FieldMapping[];
  fileBuffer?: string;
  fileKey?: string;
  batchSize: number;
  maxErrors: number;
}
