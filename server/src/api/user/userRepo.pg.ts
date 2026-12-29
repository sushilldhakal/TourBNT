import { db, users } from '../../db';
import { eq, sql, type SQLWrapper } from 'drizzle-orm';
import type { SellerInfo, SellerStatus } from '@tourbnt/shared';
import { cacheGet, cacheSet, cacheDel } from '../../config/redisClient';
import { invalidateUser } from '../../services/cacheInvalidation';

/**
 * Postgres-backed user repository — Drizzle is the single source of truth
 * for identity across the whole app.
 */

export type PgUser = typeof users.$inferSelect;
export type NewPgUser = typeof users.$inferInsert;

/**
 * Case-insensitive: older rows were stored with the casing typed at sign-up, so "Ann@x.com" must still match
 * "ann@x.com" (new writes are lower-cased). An exact match wins if two rows differ only by case.
 */
export async function findUserByEmail(email: string): Promise<PgUser | undefined> {
  const wanted = email.trim();
  const [user] = await db
    .select()
    .from(users)
    .where(sql`lower(${users.email}) = lower(${wanted})`)
    .orderBy(sql`(${users.email} = ${wanted}) desc`, users.createdAt)
    .limit(1);
  return user;
}

export async function findUserById(id: string): Promise<PgUser | undefined> {
  const [user] = await db.select().from(users).where(eq(users.id, id)).limit(1);
  return user;
}

const USER_CACHE_TTL_SECONDS = 60;
const userCacheKey = (id: string) => `user:${id}`;

/**
 * Same as findUserById, but cached in Redis for USER_CACHE_TTL_SECONDS.
 * For the hot path — every authenticated request looks a user up by id —
 * where a short staleness window is an acceptable trade for skipping a
 * Postgres round trip. Writes that go through updateUser/removeUser below
 * invalidate the key immediately; a write elsewhere in the codebase that
 * bypasses this repo can leave a stale cached row for up to the TTL.
 */
export async function findUserByIdCached(id: string): Promise<PgUser | undefined> {
  const cached = await cacheGet<PgUser>(userCacheKey(id));
  if (cached) return cached;

  const user = await findUserById(id);
  if (user) await cacheSet(userCacheKey(id), user, USER_CACHE_TTL_SECONDS);
  return user;
}

/**
 * Drop the cached row for a user whose `users` row was written outside updateUser/removeUser (role, seller info,
 * media folder, commission...). Without it the auth middleware and /users/me keep serving the old row for up to
 * USER_CACHE_TTL_SECONDS — e.g. a newly approved seller still has the 'user' role.
 */
export async function clearCachedUser(id: string): Promise<void> {
  await cacheDel(userCacheKey(id));
}

export async function createUser(data: NewPgUser): Promise<PgUser> {
  const [user] = await db.insert(users).values(data).returning();
  return user;
}

export async function updateUser(
  id: string,
  patch: Partial<Omit<NewPgUser, 'id' | 'createdAt'>>
): Promise<PgUser | undefined> {
  const [user] = await db
    .update(users)
    .set({ ...patch, updatedAt: new Date() })
    .where(eq(users.id, id))
    .returning();
  if (user) {
    await cacheDel(userCacheKey(id));
    await invalidateUser(id, Object.keys(patch));
  }
  return user;
}

export async function removeUser(id: string): Promise<PgUser | undefined> {
  const [user] = await db.delete(users).where(eq(users.id, id)).returning();
  if (user) {
    await cacheDel(userCacheKey(id));
    await invalidateUser(id);
  }
  return user;
}

export function computeSellerStatus(sellerInfo: SellerInfo | null | undefined): SellerStatus {
  if (!sellerInfo) return 'none';
  if (sellerInfo.isApproved) return 'approved';
  // The reason is optional, so a rejection without one is recognised by its date.
  if (sellerInfo.rejectionReason || sellerInfo.rejectedAt) return 'rejected';
  // sellerInfo also holds other things (bank details, a hotel's submitted destinations); without a company
  // there is no application.
  return sellerInfo.companyName ? 'pending' : 'none';
}

/** The rules of computeSellerStatus as SQL conditions on a seller_info column. Keep the two in step. */
export function sellerStatusSql(info: SQLWrapper) {
  const approved = sql`((${info}->>'isApproved')::boolean IS TRUE)`;
  const rejected = sql`(${info} IS NOT NULL AND NOT ${approved} AND (coalesce(${info}->>'rejectionReason', '') <> '' OR ${info}->>'rejectedAt' IS NOT NULL))`;
  const pending = sql`(${info} IS NOT NULL AND NOT ${approved} AND NOT ${rejected} AND coalesce(${info}->>'companyName', '') <> '')`;
  return { approved, rejected, pending };
}

/** Strips the password hash before a user row goes into an API response. */
export function withoutPassword<T extends { password?: unknown }>(user: T): Omit<T, 'password'> {
  const { password, ...rest } = user;
  return rest;
}
