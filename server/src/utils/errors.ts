import createHttpError from 'http-errors';

/**
 * Typed access to the parts of a thrown value we use. Anything can be thrown, so these take `unknown`.
 */

/** The message of an Error (or of anything carrying a string `message`). */
export const errorMessage = (err: unknown): string | undefined => {
  if (err instanceof Error) return err.message;
  const message = (err as { message?: unknown } | null)?.message;
  return typeof message === 'string' ? message : undefined;
};

/** The HTTP status an error asks for (http-errors sets `status` and `statusCode`). */
export const errorStatus = (err: unknown): number | undefined => {
  const e = err as { status?: unknown; statusCode?: unknown } | null;
  const status = e?.statusCode ?? e?.status;
  return typeof status === 'number' ? status : undefined;
};

/** The fields of a Postgres error we use. */
export interface PostgresErrorFields {
  code?: string;
  detail?: string;
  constraint_name?: string;
}

/**
 * The Postgres error behind `err`: the error itself, or (as Drizzle reports them, "Failed query: ...")
 * the database error it wraps as `cause`.
 */
export const postgresErrorOf = (err: unknown): PostgresErrorFields | undefined => {
  for (let e: unknown = err, depth = 0; e && typeof e === 'object' && depth < 3; e = (e as { cause?: unknown }).cause, depth++) {
    const fields = e as PostgresErrorFields;
    if (typeof fields.code === 'string' && /^[0-9A-Z]{5}$/.test(fields.code)) return fields;
  }
  return undefined;
};

/** True for a unique-constraint violation (SQL state 23505). */
export const isUniqueViolation = (err: unknown): boolean => postgresErrorOf(err)?.code === '23505';

/** True when a foreign key refused a change (23503), including a delete refused by ON DELETE RESTRICT (23001). */
export const isForeignKeyViolation = (err: unknown): boolean => ['23503', '23001'].includes(postgresErrorOf(err)?.code ?? '');

/**
 * The HTTP status for anything thrown. Postgres refusing a value the client sent (too long, missing, out of
 * range, not a date, a NUL character, ...) is the client's mistake, not a server error.
 */
export const failureStatus = (err: unknown): number => {
  const code = postgresErrorOf(err)?.code;
  if (code === '23505') return 409;
  if (code && (code.startsWith('22') || ['23502', '23503', '23514'].includes(code))) return 400;
  return errorStatus(err) ?? 500;
};

/**
 * What a reply may say about `err`. Drizzle's messages carry the whole query and its values, so only messages
 * written for the client (http-errors) are passed on.
 */
export const publicErrorMessage = (err: unknown, fallback = 'Internal Server Error'): string => {
  if (postgresErrorOf(err)) {
    const status = failureStatus(err);
    if (status === 409) return 'Already exists';
    return status === 400 ? 'One of the values sent is missing or not valid' : fallback;
  }
  return (errorStatus(err) !== undefined && errorMessage(err)) || fallback;
};

/** What a catch block passes to next(): `err` itself when the client caused it, otherwise a 500 saying `message`. */
export const failure = (err: unknown, message: string): Error =>
  failureStatus(err) < 500 && err instanceof Error ? err : createHttpError(500, message);
