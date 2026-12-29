import { Request, Response, NextFunction } from 'express';
import {
  db,
  businessPartners,
  businessPartnerCapacity,
  businessPartnerCapacityOverrides,
  itineraryPartnerRequests,
  tours,
  itineraryRequestStatusEnum,
} from '../../db';
import { eq, and, desc, count } from 'drizzle-orm';
import { sendSuccess, sendPaginatedResponse, sendValidationError, sendNotFoundError, sendForbiddenError, handleUnauthorized } from '../../utils/apiResponse';
import { isIsoDate } from '@tourbnt/shared';
import { ItineraryRequestService } from '../tours/services/itineraryRequestService';

const DEFAULT_UNIT_LABEL: Record<string, string> = {
  hotel: 'room',
  guesthouse: 'room',
  restaurant: 'seat',
  transport: 'seat',
  guide: 'slot',
  advertiser: 'unit',
};

/** A number of rooms/seats the integer columns can hold. */
export const isUnitCount = (value: unknown): value is number => Number.isInteger(value) && (value as number) >= 0 && (value as number) <= 2_147_483_647;

export async function assertOwnerOrAdmin(businessPartnerId: string, req: Request): Promise<boolean> {
  const isAdmin = req.user?.roles?.includes('admin') ?? false;
  if (isAdmin) return true;
  const [partner] = await db.select({ ownerId: businessPartners.ownerId }).from(businessPartners).where(eq(businessPartners.id, businessPartnerId)).limit(1);
  return !!partner && partner.ownerId === req.user?.id;
}

// GET /business-partners/:businessPartnerId/capacity
export const getMyCapacity = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { businessPartnerId } = req.params;
    if (!req.user) return handleUnauthorized(res, 'Not authenticated');
    const [partner] = await db.select().from(businessPartners).where(eq(businessPartners.id, businessPartnerId)).limit(1);
    if (!partner) return sendNotFoundError(res, 'Business not found');
    if (!(await assertOwnerOrAdmin(businessPartnerId, req))) return sendForbiddenError(res, 'Not authorized to view this business\'s capacity');

    const [capacity] = await db.select().from(businessPartnerCapacity).where(eq(businessPartnerCapacity.businessPartnerId, businessPartnerId)).limit(1);
    return sendSuccess(res, capacity ?? {
      businessPartnerId,
      unitLabel: DEFAULT_UNIT_LABEL[partner.type] ?? 'unit',
      defaultDailyCapacity: 0,
    }, 'Capacity retrieved successfully');
  } catch (error) {
    next(error);
  }
};

// PATCH /business-partners/:businessPartnerId/capacity
export const updateMyCapacity = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { businessPartnerId } = req.params;
    if (!req.user) return handleUnauthorized(res, 'Not authenticated');
    if (!(await assertOwnerOrAdmin(businessPartnerId, req))) return sendForbiddenError(res, 'Not authorized to update this business\'s capacity');

    const { unitLabel, defaultDailyCapacity } = req.body as { unitLabel?: string; defaultDailyCapacity?: number };
    if (defaultDailyCapacity !== undefined && !isUnitCount(defaultDailyCapacity)) {
      return sendValidationError(res, 'Validation failed', [{ field: 'defaultDailyCapacity', message: 'Must be a whole number of 0 or more' }]);
    }

    const [updated] = await db.insert(businessPartnerCapacity).values({
      businessPartnerId,
      unitLabel: unitLabel || 'unit',
      defaultDailyCapacity: defaultDailyCapacity ?? 0,
    }).onConflictDoUpdate({
      target: businessPartnerCapacity.businessPartnerId,
      set: {
        ...(unitLabel !== undefined && { unitLabel }),
        ...(defaultDailyCapacity !== undefined && { defaultDailyCapacity }),
        updatedAt: new Date(),
      },
    }).returning();

    return sendSuccess(res, updated, 'Capacity updated successfully');
  } catch (error) {
    next(error);
  }
};

// GET /business-partners/:businessPartnerId/capacity/overrides
export const getCapacityOverrides = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { businessPartnerId } = req.params;
    if (!req.user) return handleUnauthorized(res, 'Not authenticated');
    if (!(await assertOwnerOrAdmin(businessPartnerId, req))) return sendForbiddenError(res, 'Not authorized to view this business\'s capacity');

    const overrides = await db.select().from(businessPartnerCapacityOverrides)
      .where(eq(businessPartnerCapacityOverrides.businessPartnerId, businessPartnerId))
      .orderBy(businessPartnerCapacityOverrides.date);
    return sendSuccess(res, overrides, 'Capacity overrides retrieved successfully');
  } catch (error) {
    next(error);
  }
};

// PUT /business-partners/:businessPartnerId/capacity/overrides/:date
export const setCapacityOverride = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { businessPartnerId, date } = req.params;
    if (!req.user) return handleUnauthorized(res, 'Not authenticated');
    if (!(await assertOwnerOrAdmin(businessPartnerId, req))) return sendForbiddenError(res, 'Not authorized to update this business\'s capacity');

    if (!isIsoDate(date)) return sendValidationError(res, 'Validation failed', [{ field: 'date', message: 'date must be YYYY-MM-DD' }]);
    const { capacity } = req.body as { capacity?: number };
    if (!isUnitCount(capacity)) {
      return sendValidationError(res, 'Validation failed', [{ field: 'capacity', message: 'Must be a whole number of 0 or more' }]);
    }

    const [updated] = await db.insert(businessPartnerCapacityOverrides).values({
      businessPartnerId,
      date,
      capacity,
    }).onConflictDoUpdate({
      target: [businessPartnerCapacityOverrides.businessPartnerId, businessPartnerCapacityOverrides.date],
      set: { capacity, updatedAt: new Date() },
    }).returning();

    return sendSuccess(res, updated, 'Capacity override saved successfully');
  } catch (error) {
    next(error);
  }
};

// GET /business-partners/:businessPartnerId/requests?status=pending
export const getMyItineraryRequests = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { businessPartnerId } = req.params;
    if (!req.user) return handleUnauthorized(res, 'Not authenticated');
    if (!(await assertOwnerOrAdmin(businessPartnerId, req))) return sendForbiddenError(res, 'Not authorized to view this business\'s requests');

    const { status } = req.query as { status?: string };
    const { page, limit, skip } = req.pagination || { page: 1, limit: 10, skip: 0 };
    const pageLimit = typeof limit === 'number' ? limit : 10;

    const conditions = [eq(itineraryPartnerRequests.businessPartnerId, businessPartnerId)];
    const known = itineraryRequestStatusEnum.enumValues.find((s) => s === status);
    if (known) conditions.push(eq(itineraryPartnerRequests.status, known));
    const where = and(...conditions);

    const [rows, [{ value: totalItems }]] = await Promise.all([
      db.select({ request: itineraryPartnerRequests, tourTitle: tours.title, tourId: tours.id })
        .from(itineraryPartnerRequests)
        .innerJoin(tours, eq(itineraryPartnerRequests.tourId, tours.id))
        .where(where)
        .orderBy(desc(itineraryPartnerRequests.serviceDate))
        .limit(pageLimit)
        .offset(skip),
      db.select({ value: count() }).from(itineraryPartnerRequests).where(where),
    ]);

    const items = rows.map(({ request, tourTitle, tourId }) => ({ ...request, tour: { id: tourId, title: tourTitle } }));

    return sendPaginatedResponse(res, items, {
      page,
      limit: pageLimit,
      totalItems,
      totalPages: Math.ceil(totalItems / pageLimit),
    }, 'Itinerary requests retrieved successfully');
  } catch (error) {
    next(error);
  }
};

// PATCH /business-partners/:businessPartnerId/requests/:requestId
export const respondToItineraryRequest = async (req: Request, res: Response, next: NextFunction) => {
  try {
    if (!req.user) return handleUnauthorized(res, 'Not authenticated');
    const { requestId } = req.params;
    const { action, units, notes, counterUnits, counterDate, counterTime } = req.body as {
      action?: 'hold' | 'confirm' | 'decline' | 'counter';
      units?: number;
      notes?: string;
      counterUnits?: number;
      counterDate?: string;
      counterTime?: string;
    };

    if (!action || !['hold', 'confirm', 'decline', 'counter'].includes(action)) {
      return sendValidationError(res, 'Validation failed', [{ field: 'action', message: 'action must be "hold", "confirm", "decline", or "counter"' }]);
    }

    // null and text pass a "more than is free" comparison, so they could confirm without holding any capacity.
    if (units !== undefined && !isUnitCount(units)) {
      return sendValidationError(res, 'Validation failed', [{ field: 'units', message: 'Must be a whole number of 0 or more' }]);
    }
    if (counterUnits !== undefined && counterUnits !== null && !isUnitCount(counterUnits)) {
      return sendValidationError(res, 'Validation failed', [{ field: 'counterUnits', message: 'Must be a whole number of 0 or more' }]);
    }

    const isAdmin = req.user.roles?.includes('admin') ?? false;
    const updated = await ItineraryRequestService.respondToRequest(requestId, { id: req.user.id, isAdmin }, action, { units, notes, counterUnits, counterDate, counterTime });

    return sendSuccess(res, updated, `Request ${action} applied successfully`);
  } catch (error) {
    next(error);
  }
};

// GET /business-partners/:businessPartnerId/available-capacity?date=YYYY-MM-DD
export const getAvailableCapacityForDate = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { businessPartnerId } = req.params;
    const { date, unitTypeId } = req.query as { date?: string; unitTypeId?: string };
    if (!req.user) return handleUnauthorized(res, 'Not authenticated');
    if (!(await assertOwnerOrAdmin(businessPartnerId, req))) return sendForbiddenError(res, 'Not authorized to view this business\'s capacity');
    if (!date) return sendValidationError(res, 'Validation failed', [{ field: 'date', message: 'date is required' }]);
    if (typeof date !== 'string' || !isIsoDate(date)) return sendValidationError(res, 'Validation failed', [{ field: 'date', message: 'date must be YYYY-MM-DD' }]);

    const available = await ItineraryRequestService.getAvailableCapacity(businessPartnerId, date, undefined, unitTypeId || undefined);
    return sendSuccess(res, { date, available }, 'Available capacity retrieved successfully');
  } catch (error) {
    next(error);
  }
};
