import { Request, Response } from 'express';
import { TourService } from '../services/tourService';
import { extractTourFields } from '../utils/dataProcessors';
import { sendSuccess, sendError, sendPaginatedResponse, HTTP_STATUS } from '../../../utils/apiResponse';
import { asyncAuthHandler } from '../../../utils/routeWrapper';
import { optionalViewer } from '../../../middlewares/optionalViewer';
import { RESPONSE_MESSAGES } from '../utils/constants';
import { generateUniqueCode } from '../utils/codeGenerator';
import { errorMessage, errorStatus } from '../../../utils/errors';
import type { StoredTourFact } from '../tourTypes';

/** ?limit= as a whole number from 1 to 100; missing or nonsense means 10. */
const clampLimit = (value: unknown) => Math.min(100, Math.max(1, parseInt(String(value)) || 10));

/**
 * Tour Controller
 * Thin HTTP layer over TourService (Drizzle/Postgres).
 */

/**
 * Get all tours with filtering and pagination
 * Automatically filters by user role:
 * - Admin: Returns all tours (published and unpublished)
 * - Seller: Returns only their own tours
 */
export const getAllTours = asyncAuthHandler(async (req: Request, res: Response) => {
  try {
    const { page, limit } = req.pagination!;
    const { field: sortBy, order: sortOrder } = req.sort!;

    const filters: { destination?: string; category?: string; status?: string } = {};
    if (req.filters) {
      if (req.filters.destination) filters.destination = req.filters.destination;
      if (req.filters.category) filters.category = req.filters.category;
      if (req.filters.status) filters.status = req.filters.status;
    }

    // Public endpoint (no auth required): admins see every tour, everyone
    // else sees only published ones.
    const isAdmin = req.user?.roles?.includes('admin') || false;

    const result = await TourService.getAllTours(
      filters,
      { page, limit: limit as number, sortBy, sortOrder, cursor: typeof req.query.cursor === 'string' ? req.query.cursor : undefined },
      { field: sortBy, order: sortOrder },
      isAdmin
    );

    return sendPaginatedResponse(res, result.items, {
      page: result.page,
      limit: result.limit,
      totalItems: result.totalItems,
      totalPages: result.totalPages,
      ...(result.nextCursor !== undefined ? { nextCursor: result.nextCursor } : {}),
    }, 'Tours retrieved successfully');
  } catch (error) {
    return sendError(res, errorMessage(error) || 'Failed to fetch tours', HTTP_STATUS.INTERNAL_SERVER_ERROR);
  }
});

/**
 * Get a single tour by ID
 */
export const getTour = asyncAuthHandler(async (req: Request, res: Response) => {
  const { tourId } = req.params;
  const tour = await TourService.getTourById(tourId);

  // A draft is only for its authors and admins (the dashboard editor loads it here); to everyone else it
  // doesn't exist yet. Archived tours stay viewable so old links from past travellers still work.
  if (tour.tourStatus === 'Draft') {
    const viewer = await optionalViewer(req);
    const authorIds = tour.author.map((a) => a.id);
    if (!viewer || (!viewer.isAdmin && !authorIds.includes(viewer.id))) {
      return sendError(res, 'Tour not found', HTTP_STATUS.NOT_FOUND);
    }
  }

  if (tour.facts) {
    // Multi-select values stored as { label, value } pairs go out as plain values.
    tour.facts = (tour.facts as StoredTourFact[]).map((fact) => {
      const value = Array.isArray(fact.value) && fact.value.length > 0 && typeof fact.value[0] === 'object' && (fact.value[0] as { value?: unknown })?.value
        ? fact.value.map((item: { value?: unknown }) => item.value)
        : fact.value;
      return { ...fact, value };
    });
  }

  const breadcrumbs = [{ label: tour.title, url: `/tours/${tour.id}` }];
  sendSuccess(res, { tour, breadcrumbs }, RESPONSE_MESSAGES.TOUR_RETRIEVED);
});

/**
 * Create a new tour
 */
export const createTour = asyncAuthHandler(async (req: Request, res: Response) => {
  const userId = req.user?.id;
  if (!userId) {
    return sendError(res, RESPONSE_MESSAGES.UNAUTHORIZED, HTTP_STATUS.UNAUTHORIZED);
  }

  const tourData = extractTourFields(req);
  if (!tourData.code) {
    tourData.code = await generateUniqueCode();
  }
  tourData.author = userId;

  const newTour = await TourService.createTour(tourData, userId);
  sendSuccess(res, newTour, RESPONSE_MESSAGES.TOUR_CREATED, HTTP_STATUS.CREATED);
});

/**
 * Update an existing tour
 */
export const updateTour = asyncAuthHandler(async (req: Request, res: Response) => {
  const userId = req.user?.id;
  const isAdmin = req.user?.roles.includes('admin') || false;
  const { tourId } = req.params;

  if (!userId) {
    return sendError(res, RESPONSE_MESSAGES.UNAUTHORIZED, HTTP_STATUS.UNAUTHORIZED);
  }

  const updateData = extractTourFields(req, { partial: true });
  Object.keys(updateData).forEach((key) => {
    if (updateData[key] === undefined) delete updateData[key];
  });

  const authorId = isAdmin ? undefined : userId;
  const updatedTour = await TourService.updateTour(tourId, updateData, authorId);

  sendSuccess(res, updatedTour, RESPONSE_MESSAGES.TOUR_UPDATED, HTTP_STATUS.OK);
});

/**
 * Delete a tour
 */
export const deleteTour = asyncAuthHandler(async (req: Request, res: Response) => {
  const userId = req.user?.id;
  const isAdmin = req.user?.roles.includes('admin') || false;
  const { tourId } = req.params;

  if (!userId) {
    return sendError(res, RESPONSE_MESSAGES.UNAUTHORIZED, HTTP_STATUS.UNAUTHORIZED);
  }

  const authorId = isAdmin ? undefined : userId;
  await TourService.deleteTour(tourId, authorId);
  res.status(HTTP_STATUS.NO_CONTENT).send();
});

/**
 * Search tours
 */
export const searchTours = asyncAuthHandler(async (req: Request, res: Response) => {
  const { keyword, destination, minPrice, maxPrice, rating, category } = req.query;
  // Dates arrive as YYYY-MM-DD or a full ISO timestamp; keep the date part, ignore anything that isn't one.
  // A date-shaped string that isn't a real date (2026-13-45) used to reach Postgres's ::date cast and fail with a 500.
  const asDate = (v: unknown) => {
    if (typeof v !== 'string' || !/^\d{4}-\d{2}-\d{2}/.test(v)) return undefined;
    const day = v.slice(0, 10);
    const parsed = new Date(`${day}T00:00:00Z`);
    return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === day ? day : undefined;
  };
  const page = Math.max(1, parseInt(req.query.page as string) || 1);
  const limit = clampLimit(req.query.limit);

  const searchParams = {
    keyword: keyword as string,
    destination: destination as string,
    minPrice: minPrice ? parseFloat(minPrice as string) : undefined,
    maxPrice: maxPrice ? parseFloat(maxPrice as string) : undefined,
    rating: rating ? parseFloat(rating as string) : undefined,
    category: category as string,
    startDate: asDate(req.query.startDate),
    endDate: asDate(req.query.endDate),
  };

  const result = await TourService.searchTours(searchParams, { page, limit });
  return sendPaginatedResponse(res, result.items, {
    page: result.page,
    limit: result.limit,
    totalItems: result.totalItems,
    totalPages: result.totalPages
  }, 'Tours retrieved successfully');
});

/**
 * Get latest tours
 */
export const getLatestTours = asyncAuthHandler(async (req: Request, res: Response) => {
  const limit = clampLimit(req.query.limit);
  const tours = await TourService.getToursBy('latest', limit);
  sendSuccess(res, tours, RESPONSE_MESSAGES.TOURS_RETRIEVED);
});

/**
 * Get tours by rating
 */
export const getToursByRating = asyncAuthHandler(async (req: Request, res: Response) => {
  const limit = clampLimit(req.query.limit);
  const tours = await TourService.getToursBy('rating', limit);
  sendSuccess(res, tours, RESPONSE_MESSAGES.TOURS_RETRIEVED);
});

/**
 * Get discounted tours
 */
export const getDiscountedTours = asyncAuthHandler(async (req: Request, res: Response) => {
  const limit = clampLimit(req.query.limit);
  const tours = await TourService.getToursBy('discounted', limit);
  sendSuccess(res, tours, RESPONSE_MESSAGES.TOURS_RETRIEVED);
});

/**
 * Get special offer tours
 */
export const getSpecialOfferTours = asyncAuthHandler(async (req: Request, res: Response) => {
  const limit = clampLimit(req.query.limit);
  const tours = await TourService.getToursBy('special-offers', limit);
  sendSuccess(res, tours, RESPONSE_MESSAGES.TOURS_RETRIEVED);
});

/**
 * Get user's tour titles
 */
export const getUserToursTitle = asyncAuthHandler(async (req: Request, res: Response) => {
  const { userId } = req.params;

  const isAdmin = req.user?.roles.includes('admin') || false;
  if (!isAdmin && req.user?.id !== userId) {
    return sendError(res, 'Access denied: Cannot access other user\'s tours', HTTP_STATUS.FORBIDDEN);
  }

  const tours = await TourService.getUserTourTitles(userId);
  sendSuccess(res, tours, RESPONSE_MESSAGES.TOURS_RETRIEVED);
});

/** POST /tours/titles { ids }: names for a list of tour ids (the dashboard's "featured tours" lists). */
export const getTourTitlesByIds = asyncAuthHandler(async (req: Request, res: Response) => {
  const ids: unknown = req.body?.ids;
  if (!Array.isArray(ids) || ids.length > 500 || !ids.every((id) => typeof id === 'string')) {
    return sendError(res, 'ids must be a list of up to 500 tour ids', HTTP_STATUS.BAD_REQUEST);
  }
  const titles = await TourService.getTourTitlesByIds(ids, req.user!.id, req.user!.roles.includes('admin'));
  return sendSuccess(res, titles, RESPONSE_MESSAGES.TOURS_RETRIEVED);
});

/**
 * Get current user's tours (httpOnly cookie auth)
 * - Admin: Returns all tours (published and unpublished)
 * - Seller/User: Returns only their own tours
 */
export const getMyTours = asyncAuthHandler(async (req: Request, res: Response) => {
  const userId = req.user!.id;
  const isAdmin = req.user?.roles?.includes('admin') || false;

  const page = Math.max(1, parseInt(req.query.page as string) || 1);
  const limitParam = req.query.limit as string;
  // `all` used to mean unbounded; cap it so one request can't read the whole table.
  const limit = limitParam === 'all' ? 100 : clampLimit(limitParam);

  const result = await TourService.getUserTours(userId, isAdmin, { page, limit }, typeof req.query.q === 'string' ? req.query.q.trim() : '');

  const items = result.items.map((tour) => ({
    id: tour.id,
    title: tour.title,
    coverImage: tour.coverImage,
    author: tour.author,
    price: tour.price,
    tourStatus: tour.tourStatus,
    code: tour.code,
    createdAt: tour.createdAt,
    updatedAt: tour.updatedAt,
  }));

  return sendPaginatedResponse(res, items, {
    page: result.page,
    limit: result.limit,
    totalItems: result.totalItems,
    totalPages: result.totalPages,
  }, 'Tours retrieved successfully');
});

/**
 * Increment tour views
 */
export const incrementTourViews = asyncAuthHandler(async (req: Request, res: Response) => {
  const { tourId } = req.params;
  const views = await TourService.incrementTourViews(tourId);
  sendSuccess(res, { views }, RESPONSE_MESSAGES.VIEW_INCREMENTED);
});


/**
 * Check tour availability for a specific date
 */
export const checkTourAvailability = asyncAuthHandler(async (req: Request, res: Response) => {
  const { tourId } = req.params;
  const { date } = req.query;

  if (!date) {
    return sendError(res, 'Date parameter is required', HTTP_STATUS.BAD_REQUEST);
  }

  const departureDate = new Date(date as string);
  if (isNaN(departureDate.getTime())) {
    return sendError(res, 'Invalid date format', HTTP_STATUS.BAD_REQUEST);
  }

  const { BookingService } = await import('../../bookings/services/bookingService');
  const availability = await BookingService.checkAvailability(tourId, departureDate);

  return sendSuccess(res, availability, 'Tour availability checked successfully');
});

/**
 * Read-only per-day partner confirmation status for the tour editor —
 * lets a seller see at a glance which linked hotel/restaurant/guide/
 * transport providers have confirmed availability, and for which dates.
 */
export const getTourLogisticsStatus = asyncAuthHandler(async (req: Request, res: Response) => {
  const { tourId } = req.params;
  const { ItineraryRequestService } = await import('../services/itineraryRequestService');
  const isAdmin = req.user?.roles?.includes('admin') ?? false;
  const requests = await ItineraryRequestService.getRequestsForTour(tourId, { id: req.user!.id, isAdmin });
  return sendSuccess(res, requests, 'Logistics status retrieved successfully');
});

/** Agency sends a request on demand for a day/role link that has no request yet. */
export const sendItineraryPartnerRequest = asyncAuthHandler(async (req: Request, res: Response) => {
  const { linkId } = req.params;
  const { serviceDate, serviceTime } = req.body as { serviceDate?: string; serviceTime?: string };
  if (!serviceDate) return sendError(res, 'serviceDate is required', HTTP_STATUS.BAD_REQUEST);

  const { ItineraryRequestService } = await import('../services/itineraryRequestService');
  const isAdmin = req.user?.roles?.includes('admin') ?? false;
  const created = await ItineraryRequestService.createManualRequest(linkId, { id: req.user!.id, isAdmin }, serviceDate, serviceTime);
  return sendSuccess(res, created, 'Request sent successfully', HTTP_STATUS.CREATED);
});

/** Agency accepts or declines a partner's counter-offer. */
export const respondToItineraryCounterOffer = asyncAuthHandler(async (req: Request, res: Response) => {
  const { requestId } = req.params;
  const { accept } = req.body as { accept?: boolean };
  if (typeof accept !== 'boolean') return sendError(res, 'accept (boolean) is required', HTTP_STATUS.BAD_REQUEST);

  const { ItineraryRequestService } = await import('../services/itineraryRequestService');
  const isAdmin = req.user?.roles?.includes('admin') ?? false;
  const updated = await ItineraryRequestService.respondToCounter(requestId, { id: req.user!.id, isAdmin }, accept);
  return sendSuccess(res, updated, 'Counter-offer response recorded successfully');
});

/** Agency resurrects a declined/expired request back to pending. */
export const reopenItineraryPartnerRequest = asyncAuthHandler(async (req: Request, res: Response) => {
  const { requestId } = req.params;
  const { ItineraryRequestService } = await import('../services/itineraryRequestService');
  const isAdmin = req.user?.roles?.includes('admin') ?? false;
  const updated = await ItineraryRequestService.reopenRequest(requestId, { id: req.user!.id, isAdmin });
  return sendSuccess(res, updated, 'Request reopened successfully');
});

/** Agency swaps the business partner linked to a day/role in place. */
export const replaceItineraryPartner = asyncAuthHandler(async (req: Request, res: Response) => {
  const { linkId } = req.params;
  const { businessPartnerId, name } = req.body as { businessPartnerId?: string; name?: string };
  if (!businessPartnerId || !name) return sendError(res, 'businessPartnerId and name are required', HTTP_STATUS.BAD_REQUEST);

  const { ItineraryRequestService } = await import('../services/itineraryRequestService');
  const isAdmin = req.user?.roles?.includes('admin') ?? false;
  const result = await ItineraryRequestService.replaceSupplier(linkId, { id: req.user!.id, isAdmin }, businessPartnerId, name);
  return sendSuccess(res, result, 'Supplier replaced successfully');
});

/** Public: lettered day-by-day route (1A, 1B, 2A…) with coordinates, for the tour page map. */
export const getTourRouteMap = async (req: Request, res: Response) => {
  const { buildTourRouteMap } = await import('../services/tourRouteMapService');
  try {
    return sendSuccess(res, await buildTourRouteMap(req.params.tourId), 'Route map retrieved successfully');
  } catch (err) {
    return sendError(res, errorMessage(err) ?? 'Could not build route map', errorStatus(err) ?? HTTP_STATUS.INTERNAL_SERVER_ERROR);
  }
};

/** Public: the business behind a tour (company name, contact details, rating across all its tours). */
export const getTourBusinessInfo = async (req: Request, res: Response) => {
  const { getTourBusiness } = await import('../services/tourBusinessService');
  try {
    return sendSuccess(res, await getTourBusiness(req.params.tourId), 'Business retrieved successfully');
  } catch (err) {
    return sendError(res, errorMessage(err) ?? 'Could not load business', errorStatus(err) ?? HTTP_STATUS.INTERNAL_SERVER_ERROR);
  }
};
