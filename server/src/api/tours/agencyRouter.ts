import express from 'express';
import { cacheRoute } from '../../middlewares/cacheMiddleware';
import { sendSuccess, sendError } from '../../utils/apiResponse';
import { getAgencyWithTours, listAgencies } from './services/tourBusinessService';
import { failureStatus, publicErrorMessage } from '../../utils/errors';
import { parseLimit, parsePage } from '../../utils/paginationUtils';

const agencyRouter = express.Router();

// Public directory of tour agencies that currently run at least one published tour.
agencyRouter.get('/', cacheRoute('agencies-list', 60), async (req, res) => {
  const page = parsePage(req.query.page);
  const limit = parseLimit(req.query.limit, 24, 60);
  const search = typeof req.query.search === 'string' && req.query.search.trim() ? req.query.search.trim() : undefined;
  try {
    return sendSuccess(res, await listAgencies({ page, limit, search }), 'Agencies retrieved successfully');
  } catch (err) {
    return sendError(res, publicErrorMessage(err, 'Could not load agencies'), failureStatus(err));
  }
});

// One agency: its details and its active (published) tours.
agencyRouter.get('/:agencyId', cacheRoute('agency-detail', 60), async (req, res) => {
  try {
    return sendSuccess(res, await getAgencyWithTours(req.params.agencyId), 'Agency retrieved successfully');
  } catch (err) {
    return sendError(res, publicErrorMessage(err, 'Could not load agency'), failureStatus(err));
  }
});

export default agencyRouter;
