export class ApiError extends Error {
  constructor(status, error_code, message) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = error_code;
    this.error_code = error_code;
  }
}
