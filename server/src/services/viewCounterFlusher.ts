import { db, tours } from '../db';
import { sql } from 'drizzle-orm';
import { getRedisClient } from '../config/redisClient';

const DIRTY_SET_KEY = 'tour:views:dirty';
const pendingKey = (tourId: string) => `tour:views:pending:${tourId}`;

/**
 * Applies every tour's buffered view count (see TourService.incrementTourViews)
 * to Postgres in one statement, then clears it. Best-effort: if the update
 * fails, the counts are put back and retried on the next tick.
 */
export async function flushViewCounters(): Promise<void> {
  const redis = getRedisClient();
  let tourIds: string[];
  try {
    tourIds = await redis.smembers(DIRTY_SET_KEY);
  } catch (err) {
    console.error('View counter flush: could not read dirty set:', (err as Error).message);
    return;
  }
  if (tourIds.length === 0) return;

  // Read-and-reset every buffered count in one round trip (GETSET to 0, so a view buffered
  // mid-flush lands in the next tick instead of being lost).
  let deltas: Array<[string, number]>;
  try {
    const results = (await redis.pipeline(tourIds.map((id) => ['getset', pendingKey(id), '0'])).exec()) ?? [];
    deltas = tourIds
      .map((id, i): [string, number] => [id, parseInt(String(results[i]?.[1] ?? '0'), 10) || 0])
      .filter(([, delta]) => delta > 0);
  } catch (err) {
    console.error('View counter flush: could not read counts:', (err as Error).message);
    return;
  }

  if (deltas.length > 0) {
    try {
      const values = sql.join(deltas.map(([id, delta]) => sql`(${id}::text, ${delta}::int)`), sql`, `);
      await db.execute(sql`update ${tours} set views = ${tours.views} + v.delta from (values ${values}) as v(id, delta) where ${tours.id} = v.id`);
    } catch (err) {
      // Put the counts back so the next tick retries them; the tours stay in the dirty set.
      console.error('View counter flush failed, will retry next tick:', (err as Error).message);
      await redis.pipeline(deltas.map(([id, delta]) => ['incrby', pendingKey(id), delta])).exec().catch(() => undefined);
      return;
    }
  }

  await redis.srem(DIRTY_SET_KEY, ...tourIds).catch((err) => console.error('View counter flush: could not clear dirty set:', (err as Error).message));
}

let intervalHandle: ReturnType<typeof setInterval> | undefined;

/** Starts periodically flushing buffered tour views to Postgres. Call once at server boot. */
export function startViewCounterFlusher(intervalMs = 30_000): void {
  if (intervalHandle) return;
  intervalHandle = setInterval(() => {
    flushViewCounters().catch((err) => console.error('View counter flush tick failed:', err.message));
  }, intervalMs);
  intervalHandle.unref?.(); // don't keep the process alive just for this timer
}

export function stopViewCounterFlusher(): void {
  if (intervalHandle) {
    clearInterval(intervalHandle);
    intervalHandle = undefined;
  }
}
