function origin(error: unknown): unknown {
  return error instanceof Error && error.cause !== undefined ? origin(error.cause) : error;
}

// Writes an unexpected error to the Worker's log. Error messages can repeat addresses, tokens or
// query values, so only the database's own messages are kept. Those name tables and columns.
export function report(where: string, error: unknown, requestId?: string): void {
  const cause = origin(error);
  const known = cause instanceof Error ? cause : new Error("Not an error object");
  console.error({
    where,
    requestId,
    error: known.name,
    code: "code" in known ? known.code : undefined,
    message: /D1_|SQLITE_/u.test(known.message) ? known.message : undefined,
    at: known.stack
      ?.split("\n")
      .filter((line) => /^\s+at /u.test(line))
      .slice(0, 6),
  });
}
