export enum ErrorCategory {
  VALIDATION = 'VALIDATION',
  BUSINESS = 'BUSINESS',
  AUTHORIZATION = 'AUTHORIZATION',
  AUTHENTICATION = 'AUTHENTICATION',
  NOT_FOUND = 'NOT_FOUND',
  CONFLICT = 'CONFLICT',
  RATE_LIMITED = 'RATE_LIMITED',
  INFRASTRUCTURE = 'INFRASTRUCTURE',
  EXTERNAL = 'EXTERNAL',
  SECURITY = 'SECURITY',
  INTERNAL = 'INTERNAL',
}

export interface ValidationDetail {
  field: string;
  code: string;
  message: string;
  value?: unknown;
}

export interface ApiErrorResponse {
  error: {
    code: string;
    message: string;
    category: ErrorCategory;
    status: number;
    requestId: string;
    timestamp: string;
    retryable: boolean;
    retryAfterMs?: number;
    details?: ValidationDetail[];
    docs?: string;
    stack?: string;
  };
}

export class AppError extends Error {
  constructor(
    public readonly code: string,
    public readonly category: ErrorCategory,
    public readonly status: number,
    message: string,
    public readonly retryable: boolean = false,
    public readonly retryAfterMs?: number,
    public readonly details?: ValidationDetail[],
    public readonly docs?: string,
  ) {
    super(message);
    this.name = 'AppError';
  }

  toApiError(requestId: string): ApiErrorResponse {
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
