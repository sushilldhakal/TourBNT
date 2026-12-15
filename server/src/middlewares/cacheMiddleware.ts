import { Request, Response, NextFunction } from 'express';
import { cacheGetWithEpoch, cacheSetIfEpoch } from '../config/redisClient';

/**
 * Response cache for read-only, side-effect-free public GET endpoints
 * (listings, search, category/destination lookups). Keyed on the full
 * request URL, so distinct query strings (page, filters, sort) each get
 * their own entry.
 *
 * Do not attach this to a route whose handler has a side effect (e.g. the
 * tour-detail route also increments a view counter) — a cache hit skips
 * the handler entirely, so that side effect would stop firing.
 *
 * Freshness: writes invalidate the affected keys right away (see
 * services/cacheInvalidation.ts); `ttlSeconds` is only the safety net for a
 * write path that doesn't. A response is only stored if no invalidation ran
 * while its handler was working (cacheSetIfEpoch), so a slow request can't
 * write an old answer back after the write that should have replaced it.
 */
export function cacheRoute(prefix: string, ttlSeconds: number, varyBy?: (req: Request) => string) {
  return async (req: Request, res: Response, next: NextFunction) => {
    const key = `route:${prefix}:${varyBy ? varyBy(req) + ':' : ''}${req.originalUrl}`;

    // `body` is stored as the finished JSON text, so a hit is sent as-is instead of being decoded and
    // re-encoded. (Entries written before this change hold an object; send() still answers those as JSON.)
    const { value: cached, epoch } = await cacheGetWithEpoch<{ status: number; body: unknown }>(key);
    if (cached) {
      if (typeof cached.body === 'string') res.status(cached.status).type('json').send(cached.body);
      else res.status(cached.status).json(cached.body);
      return;
    }

    res.json = ((body: unknown) => {
      const text = JSON.stringify(body);
      if (res.statusCode >= 200 && res.statusCode < 300 && text !== undefined) {
        void cacheSetIfEpoch(key, { status: res.statusCode, body: text }, ttlSeconds, epoch);
      }
      if (!res.get('Content-Type')) res.type('json');
      return res.send(text);
    }) as Response['json'];

    next();
  };
}
