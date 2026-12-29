import type { NextFunction, Request, Response } from 'express';
import createHttpError from 'http-errors';

/** True when a string anywhere in `value` (object keys included) has a NUL character in it. */
export function hasNul(value: unknown): boolean {
  if (typeof value === 'string') return value.includes('\0');
  if (Array.isArray(value)) return value.some(hasNul);
  if (value && typeof value === 'object') return Object.entries(value).some(([k, v]) => k.includes('\0') || hasNul(v));
  return false;
}

/** 400 for a NUL character in the path, query or body. (Multipart fields are read later; the database refuses those.) */
export function rejectNulCharacters(req: Request, _res: Response, next: NextFunction) {
  if (/%00/.test(req.path) || hasNul(req.query) || hasNul(req.body)) {
    return next(createHttpError(400, 'Text cannot contain NUL characters'));
  }
  next();
}
