import type { NextFunction, Request, Response } from 'express';
import { validationResult } from 'express-validator';
import { sendValidationError } from '../utils/apiResponse';

/**
 * The validators listed on each route only collect errors; something has to act on them. Without this the
 * rules (a valid email, a password of at least 6 characters, ...) were never enforced.
 */
export function rejectInvalid(req: Request, res: Response, next: NextFunction) {
    const errors = validationResult(req);
    if (errors.isEmpty()) return next();
    const list = errors.array().map((e) => ({ field: e.type === 'field' ? e.path : e.type, message: String(e.msg) }));
    return sendValidationError(res, list[0]?.message ?? 'Invalid input', list);
}
