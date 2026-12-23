export class HttpError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly options: {
      /** Extra properties merged into the JSON `error` object. */
      details?: Record<string, unknown>;
      fields?: Record<string, string[]>;
      headers?: Record<string, string>;
    } = {},
  ) {
    super(message);
    this.name = "HttpError";
  }
}
