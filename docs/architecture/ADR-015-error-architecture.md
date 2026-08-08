# ADR-015: Enterprise Error Architecture

**Status**: PROPOSED  
**Date**: 2026-07-30  
**Author**: Agent 4.1 — Error Architecture  

## Context

Current error handling is inconsistent across services:
- Some services use `errorResponse.ts` from `@Opseron/shared`, others define their own error format
- No standard error taxonomy (business vs. validation vs. infrastructure vs. security)
- No standard HTTP status code mapping
- Error messages are developer-oriented, not support-oriented
- No error codes for documentation/reference
- No retry hints for clients

## Decisions

### 1. Global Error Taxonomy

**Decision**: Every error MUST belong to exactly one category.

```typescript
enum ErrorCategory {
  // Validation: Client sent invalid data (4xx)
  VALIDATION = 'VALIDATION',
  
  // Business: Operation violates business rules (4xx)
  BUSINESS = 'BUSINESS',
  
  // Authorization: Client lacks permission (403)
  AUTHORIZATION = 'AUTHORIZATION',
  
  // Authentication: Client not authenticated (401)
  AUTHENTICATION = 'AUTHENTICATION',
  
  // Not Found: Resource doesn't exist (404)
  NOT_FOUND = 'NOT_FOUND',
  
  // Conflict: Resource state conflict (409)
  CONFLICT = 'CONFLICT',
  
  // Rate Limited: Too many requests (429)
  RATE_LIMITED = 'RATE_LIMITED',
  
  // Infrastructure: Database, cache, network failure (5xx)
  INFRASTRUCTURE = 'INFRASTRUCTURE',
  
  // External: Third-party service failure (5xx)
  EXTERNAL = 'EXTERNAL',
  
  // Security: Suspicious activity detected (403)
  SECURITY = 'SECURITY',
  
  // Internal: Unexpected error (500)
  INTERNAL = 'INTERNAL',
}
```

### 2. Standard Error Response Format

**Decision**: Every API error MUST follow this schema:

```typescript
interface ApiError {
  error: {
    // Machine-readable error code
    code: string;                // "LEAD_STATUS_INVALID", "INVOICE_ALREADY_PAID"
    
    // Human-readable message (support-oriented)
    message: string;             // "Cannot convert a lead that is already converted"
    
    // Category for client-side routing
    category: ErrorCategory;
    
    // HTTP status code
    status: number;
    
    // Unique identifier for this error instance (for support reference)
    requestId: string;           // UUID
    
    // Timestamp
    timestamp: string;           // ISO 8601
    
    // Retry hint (for transient errors)
    retryable: boolean;
    retryAfterMs?: number;       // For rate limiting / transient failures
    
    // Validation details (for VALIDATION errors)
    details?: ValidationError[];
    
    // Link to documentation
    docs?: string;               // URL to error documentation
    
    // Stack trace (development only)
    stack?: string;              // Only in non-production
  };
}

interface ValidationError {
  field: string;                 // "email"
  code: string;                  // "INVALID_FORMAT"
  message: string;               // "Email must be a valid email address"
  value?: unknown;               // The rejected value
}
```

### 3. Error Code Registry

**Decision**: All error codes MUST be registered in a central registry.

**Format**: `{MODULE}_{ENTITY}_{ERROR}` (e.g., `LEAD_STATUS_INVALID`)

| Code | Category | HTTP | Retryable | Description |
|------|----------|------|-----------|-------------|
| `AUTH_INVALID_CREDENTIALS` | AUTHENTICATION | 401 | No | Invalid email or password |
| `AUTH_TOKEN_EXPIRED` | AUTHENTICATION | 401 | No | Access token expired, refresh required |
| `AUTH_TOKEN_INVALID` | AUTHENTICATION | 401 | No | Access token signature invalid |
| `AUTH_MFA_REQUIRED` | AUTHENTICATION | 401 | No | MFA code required to complete login |
| `AUTH_SESSION_REVOKED` | AUTHENTICATION | 401 | No | Session has been revoked |
| `AUTH_ACCOUNT_LOCKED` | AUTHENTICATION | 423 | Yes (after lockout) | Account temporarily locked due to failed attempts |
| `AUTH_INSUFFICIENT_PERMISSIONS` | AUTHORIZATION | 403 | No | User lacks required permission |
| `AUTH_TENANT_SUSPENDED` | AUTHORIZATION | 403 | No | Tenant account is suspended |
| `AUTH_BRANCH_ACCESS_DENIED` | AUTHORIZATION | 403 | No | User cannot access this branch |
| `AUTH_SSO_REQUIRED` | AUTHORIZATION | 403 | No | Tenant enforces SSO authentication |
| `AUTH_FIELD_ACCESS_DENIED` | AUTHORIZATION | 403 | No | User cannot access this field |
| `TENANT_TIER_LIMIT` | BUSINESS | 403 | No | Feature not available on current tier |
| `TENANT_SEAT_LIMIT` | BUSINESS | 403 | No | Tenant has reached user seat limit |
| `LEAD_STATUS_INVALID` | BUSINESS | 409 | No | Cannot transition lead to requested status |
| `LEAD_ALREADY_CONVERTED` | CONFLICT | 409 | No | Lead has already been converted |
| `LEAD_DUPLICATE_DETECTED` | CONFLICT | 409 | No | Lead with same email already exists |
| `OPPORTUNITY_STAGE_INVALID` | BUSINESS | 409 | No | Cannot skip opportunity stages |
| `INVOICE_ALREADY_PAID` | CONFLICT | 409 | No | Invoice has already been paid |
| `INVOICE_OVERDUE` | BUSINESS | 409 | No | Invoice is past due date |
| `QUOTE_EXPIRED` | BUSINESS | 410 | No | Quote has expired |
| `TICKET_SLA_BREACHED` | BUSINESS | 409 | No | Ticket SLA has already breached |
| `PROJECT_BUDGET_EXCEEDED` | BUSINESS | 409 | No | Project budget allocation exceeded |
| `WORKFLOW_ALREADY_RUNNING` | CONFLICT | 409 | No | A workflow instance is already running |
| `WORKFLOW_APPROVAL_PENDING` | BUSINESS | 409 | No | Workflow paused pending approval |
| `EMPLOYEE_ALREADY_TERMINATED` | CONFLICT | 409 | No | Employee has already been terminated |
| `PAYROLL_ALREADY_PROCESSED` | CONFLICT | 409 | No | Payroll for this period already processed |
| `INVENTORY_INSUFFICIENT` | BUSINESS | 409 | No | Insufficient inventory for requested quantity |
| `VALIDATION_REQUIRED_FIELD` | VALIDATION | 422 | No | Required field is missing |
| `VALIDATION_INVALID_FORMAT` | VALIDATION | 422 | No | Field value format is invalid |
| `VALIDATION_MAX_LENGTH` | VALIDATION | 422 | No | Field value exceeds maximum length |
| `VALIDATION_UNIQUE_CONSTRAINT` | VALIDATION | 422 | No | Value must be unique |
| `VALIDATION_REFERENCE_NOT_FOUND` | VALIDATION | 422 | No | Referenced entity does not exist |
| `RATE_LIMIT_EXCEEDED` | RATE_LIMITED | 429 | Yes (after backoff) | Too many requests |
| `DB_CONNECTION_FAILED` | INFRASTRUCTURE | 503 | Yes | Database connection failed |
| `DB_TIMEOUT` | INFRASTRUCTURE | 503 | Yes | Database query timed out |
| `DB_MIGRATION_PENDING` | INFRASTRUCTURE | 503 | Yes | Database migration is pending |
| `CACHE_UNAVAILABLE` | INFRASTRUCTURE | 502 | Yes | Cache service unavailable |
| `KAFKA_UNAVAILABLE` | INFRASTRUCTURE | 502 | Yes | Message bus unavailable |
| `EXTERNAL_STRIPE_ERROR` | EXTERNAL | 502 | Yes | Stripe API returned an error |
| `EXTERNAL_EMAIL_FAILED` | EXTERNAL | 502 | Yes | Email service returned an error |
| `EXTERNAL_AI_TIMEOUT` | EXTERNAL | 504 | Yes | AI provider request timed out |
| `SECURITY_SUSPICIOUS_ACCESS` | SECURITY | 403 | No | Request flagged by security rules |
| `SECURITY_IP_BLOCKED` | SECURITY | 403 | No | IP address is blocked |
| `INTERNAL_UNEXPECTED` | INTERNAL | 500 | No | An unexpected error occurred |

### 4. Error Middleware

**Decision**: Standard error-handling middleware in every service.

```typescript
// In @Opseron/shared
import { AppError } from './AppError';

export class AppError extends Error {
  constructor(
    public readonly code: string,
    public readonly category: ErrorCategory,
    public readonly status: number,
    message: string,
    public readonly retryable: boolean = false,
    public readonly retryAfterMs?: number,
    public readonly details?: ValidationError[],
    public readonly docs?: string,
  ) {
    super(message);
    this.name = 'AppError';
  }
  
  toApiError(requestId: string): ApiError {
    return {
      error: {
        code: this.code,
        message: this.message,
        category: this.category,
        status: this.status,
        requestId,
        timestamp: new Date().toISOString(),
        retryable: this.retryable,
        retryAfterMs: this.retryAfterMs,
        details: this.details,
        docs: this.docs,
        stack: process.env.NODE_ENV === 'development' ? this.stack : undefined,
      },
    };
  }
}

// Error handler middleware
export function errorHandler(err: Error, req: Request, res: Response, next: NextFunction) {
  const requestId = req.headers['x-request-id'] as string || crypto.randomUUID();
  
  if (err instanceof AppError) {
    // Log structured error
    logger.error({ requestId, code: err.code, category: err.category, status: err.status }, err.message);
    return res.status(err.status).json(err.toApiError(requestId));
  }
  
  if (err instanceof ZodError) {
    const appErr = new AppError('VALIDATION_REQUEST', ErrorCategory.VALIDATION, 422, 
      'Request validation failed', false, undefined, 
      err.errors.map(e => ({ field: e.path.join('.'), code: e.code, message: e.message })));
    return res.status(422).json(appErr.toApiError(requestId));
  }
  
  // Unexpected error
  logger.error({ requestId, err }, 'Unhandled error');
  
  if (process.env.NODE_ENV === 'production') {
    return res.status(500).json({
      error: {
        code: 'INTERNAL_UNEXPECTED',
        message: 'An unexpected error occurred. Our team has been notified.',
        category: 'INTERNAL',
        status: 500,
        requestId,
        timestamp: new Date().toISOString(),
        retryable: false,
      },
    });
  }
  
  return res.status(500).json({
    error: {
      code: 'INTERNAL_UNEXPECTED',
      message: err.message,
      category: 'INTERNAL',
      status: 500,
      requestId,
      timestamp: new Date().toISOString(),
      retryable: false,
      stack: err.stack,
    },
  });
}
```

### 5. Error at Boundaries

**Decision**: Every system boundary must catch and transform errors.

| Boundary | Input | Output | Handler |
|----------|-------|--------|---------|
| API → Client | `AppError` | `ApiError` JSON | `errorHandler` middleware |
| Service → Kafka | `AppError` | DLQ message | `kafkaDlqHelper` |
| Service → External API | HTTP error | `AppError` (EXTERNAL) | Wrapper function |
| Workflow step | `Error` | Failed step status | Workflow engine |
| BullMQ job | `Error` | Failed job + retry | BullMQ retry mechanism |
| Database | `QueryError` | `AppError` (DB_*) | Repository wrapper |
| Cache | `RedisError` | `AppError` (CACHE_*) | Cache wrapper |
| File upload | `S3Error` | `AppError` (FILE_*) | File service wrapper |

### 6. Support-Oriented Error Messages

**Decision**: Error messages must be understandable by support staff, not just developers.

- **Good**: "This invoice has already been paid. A paid invoice cannot be modified. If you need to correct the invoice, please create a credit note."
- **Bad**: "Invoice status mismatch: expected 'draft' but got 'paid'"

**Guidelines**:
1. Start with what happened (in business terms)
2. Explain why it happened (the business rule violated)
3. Tell the user what to do next
4. Include error code for support reference
5. Never expose internal details (stack traces, SQL queries, file paths)

## Consequences

- +Support team can understand and resolve errors without developer involvement
- +Clients can programmatically handle errors (retry, show specific messages)
- +Consistent error format across all services
- -Migrating existing error handling to new format requires changes across all services
- -Error code registry must be maintained and documented
- -More verbose error responses (mitigated by docs URLs for common errors)
