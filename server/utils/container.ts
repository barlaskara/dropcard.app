import {
  DomainError,
  createBackendServices,
  type BackendServices,
  type DomainErrorCode,
} from "@dropnote/backend";

const ERROR_STATUS_MAP: Record<DomainErrorCode, number> = {
  VALIDATION_ERROR: 400,
  UNAUTHORIZED: 401,
  FORBIDDEN: 403,
  NOT_FOUND: 404,
  CONFLICT: 409,
  EXPIRED: 410,
  RATE_LIMITED: 429,
  INTERNAL_ERROR: 500,
};

let _services: BackendServices | undefined;

export function getBackendServices(): BackendServices {
  if (!_services) {
    _services = createBackendServices();
  }
  return _services;
}

export function handleDomainError(err: unknown): never {
  if (err instanceof DomainError) {
    throw createError({
      statusCode: ERROR_STATUS_MAP[err.code] ?? 500,
      statusMessage: err.message,
      data: err.details,
    });
  }
  throw err;
}
