/**
 * One immediate change to a download: sends it, adopts the returned download, reports failures.
 * Resolves false when it did not happen. `fieldMessage` picks a clearer text out of the error.
 */
export type Mutate = (
  method: "post" | "patch" | "put" | "delete",
  path: string,
  body?: unknown,
  done?: string,
  fieldMessage?: (error: unknown) => string | false | undefined,
) => Promise<boolean>;
