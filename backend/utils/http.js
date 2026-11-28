export class ApiError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

// Express 4 does not catch rejected promises, so every async handler is wrapped.
export const asyncHandler = (handler) => (req, res, next) => {
  Promise.resolve(handler(req, res, next)).catch(next);
};

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const isUuid = (value) => typeof value === 'string' && UUID_PATTERN.test(value);

// PostgreSQL error code for unique constraint violations
export const isUniqueViolation = (error) => error?.code === '23505';

export const parseAddress = (address) => {
  let parsed = address;
  if (typeof address === 'string') {
    try {
      parsed = JSON.parse(address);
    } catch {
      throw new ApiError(400, 'Invalid address format');
    }
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new ApiError(400, 'Invalid address format');
  }
  return {
    line1: String(parsed.line1 ?? '').trim().slice(0, 200),
    line2: String(parsed.line2 ?? '').trim().slice(0, 200),
  };
};
