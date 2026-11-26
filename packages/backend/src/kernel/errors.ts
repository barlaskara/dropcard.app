export type DomainErrorCode =
  | "VALIDATION_ERROR"
  | "UNAUTHORIZED"
  | "FORBIDDEN"
  | "NOT_FOUND"
  | "CONFLICT"
  | "EXPIRED"
  | "RATE_LIMITED"
  | "INTERNAL_ERROR";

export class DomainError extends Error {
  readonly code: DomainErrorCode;
  readonly details?: Record<string, unknown>;

  constructor(
    code: DomainErrorCode,
    message: string,
    details?: Record<string, unknown>,
  ) {
    super(message);
    this.name = new.target.name;
    this.code = code;
    this.details = details;
  }
}

export class ValidationError extends DomainError {
  constructor(message: string, details?: Record<string, unknown>) {
    super("VALIDATION_ERROR", message, details);
  }
}

export class UnauthorizedError extends DomainError {
  constructor(message = "Unauthorized.", details?: Record<string, unknown>) {
    super("UNAUTHORIZED", message, details);
  }
}

export class ForbiddenError extends DomainError {
  constructor(message = "Forbidden.", details?: Record<string, unknown>) {
    super("FORBIDDEN", message, details);
  }
}

export class NotFoundError extends DomainError {
  constructor(message = "Not found.", details?: Record<string, unknown>) {
    super("NOT_FOUND", message, details);
  }
}

export class ConflictError extends DomainError {
  constructor(message = "Conflict.", details?: Record<string, unknown>) {
    super("CONFLICT", message, details);
  }
}

export class ExpiredError extends DomainError {
  constructor(message = "Expired.", details?: Record<string, unknown>) {
    super("EXPIRED", message, details);
  }
}

export class RateLimitedError extends DomainError {
  constructor(
    message = "Too many requests. Please wait a moment and try again.",
    details?: Record<string, unknown>,
  ) {
    super("RATE_LIMITED", message, details);
  }
}

export class InternalError extends DomainError {
  constructor(message = "Internal server error.", details?: Record<string, unknown>) {
    super("INTERNAL_ERROR", message, details);
  }
}
