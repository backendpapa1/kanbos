export class KanbosError extends Error {
  constructor(
    public readonly code: string,
    message: string
  ) {
    super(message)
    this.name = 'KanbosError'
  }
}

export const ERROR_STATUS: Record<string, number> = {
  NOT_FOUND: 404,
  ALREADY_CLAIMED: 409,
  NOT_CLAIM_HOLDER: 403,
  INVALID_TRANSITION: 400,
  PENDING_REQUEST: 409,
  VALIDATION_ERROR: 400,
  QA_ALREADY_EXISTS: 409,
  QA_NOT_FOUND: 404,
}
