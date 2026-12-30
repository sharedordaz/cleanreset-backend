// Domain error carrying only a public HTTP status, contract code, and optional field name.
export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    readonly field?: string,
  ) {
    super(code);
    this.name = "ApiError";
  }
}
