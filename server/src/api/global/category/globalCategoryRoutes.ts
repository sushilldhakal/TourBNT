import express, { type Request, type Response } from 'express';
import { makeGetAvailable, makeBulkAdd } from '../bulkAdd';
import {
  getCategoryById,
  getApprovedCategories,
  getCategoriesByType,
  searchCategories,
  getSellerCategories,
  getUserCategories,
  submitCategory,
  updateCategory,
  updateCategoryPreferences,
  deleteCategory,
  getCategoryUsage,
  getEnabledCategories,
  getFavoriteCategories,
  getPendingCategories,
  approveCategory,
  rejectCategory,
  toggleFavoriteCategory,
  toggleCategoryActiveStatus,
  addExistingCategoryToSeller,
  removeExistingCategoryFromSeller,
  getAllCategoriesAdmin,
  getChangeRequests,
  changeRequestNotFound,
} from './globalCategoryController';
import { authenticate, authorizeRoles } from '../../../middlewares/authenticate';
import { uploadNone } from '../../../middlewares/multer';
import { paginationMiddleware } from '../../../middlewares/pagination';
import { cacheRoute } from '../../../middlewares/cacheMiddleware';
import { invalidateOnWrite, TOUR_LISTING_PREFIXES } from '../../../services/cacheInvalidation';

const router = express.Router();

// Cached category lists, the home feed and every tour listing (tours embed category names) go stale on any write here.
router.use(invalidateOnWrite(['categories', 'categories-approved', 'categories-by-type', 'category-by-id', 'home-feed', ...TOUR_LISTING_PREFIXES]));

// Wrapper functions to handle :id parameter for RESTful routes
const updateCategoryById = (req: Request, res: Response) => {
  req.params.categoryId = req.params.id;
  return updateCategory(req, res);
};

const deleteCategoryById = (req: Request, res: Response) => {
  req.params.categoryId = req.params.id;
  return deleteCategory(req, res);
};

// RESTful routes - PUBLIC
/**
 * @swagger
 * /api/v1/global/categories:
 *   get:
 *     summary: Get all categories
 *     description: Retrieve all approved global categories with pagination
 *     tags: [Global]
 *     parameters:
 *       - in: query
 *         name: page
 *         schema:
 *           type: integer
 *           default: 1
 *         description: Page number
 *       - in: query
 *         name: limit
 *         schema:
 *           type: integer
 *           default: 10
 *         description: Items per page
 *     responses:
 *       200:
 *         description: Categories retrieved successfully
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 success:
 *                   type: boolean
 *                 data:
 *                   type: array
 *                   items:
 *                     $ref: '#/components/schemas/Category'
 *                 pagination:
 *                   type: object
 *                   properties:
 *                     total:
 *                       type: integer
 *                     page:
 *                       type: integer
 *                     limit:
 *                       type: integer
 *                     totalPages:
 *                       type: integer
 */
router.get('/', cacheRoute('categories', 120), paginationMiddleware(), getApprovedCategories);

// RESTful routes - ADMIN ONLY
/**
 * @swagger
 * /api/v1/global/categories:
 *   post:
 *     summary: Create new category
 *     description: Suggest a new category. It waits for an admin's approval (admins and sellers)
 *     tags: [Global]
 *     security:
 *       - bearerAuth: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required:
 *               - name
 *               - description
 *             properties:
 *               name:
 *                 type: string
 *               description:
 *                 type: string
 *               slug:
 *                 type: string
 *     responses:
 *       201:
 *         description: Category created successfully
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Category'
 *       401:
 *         description: Unauthorized
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/ErrorResponse'
 *       403:
 *         description: Forbidden - Admin access required
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/ErrorResponse'
 */
router.post('/', authenticate, authorizeRoles('admin', 'seller'), uploadNone, submitCategory);

/**
 * @swagger
 * /api/v1/global/categories/{id}:
 *   patch:
 *     summary: Update category
 *     description: Update a category. Sellers can change only their own, which then goes back for review (admins and sellers)
 *     tags: [Global]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: string
 *         description: Category ID
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             properties:
 *               name:
 *                 type: string
 *               description:
 *                 type: string
 *     responses:
 *       200:
 *         description: Category updated successfully
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Category'
 *       401:
 *         description: Unauthorized
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/ErrorResponse'
 *       403:
 *         description: Forbidden - Admin access required
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/ErrorResponse'
 *       404:
 *         description: Category not found
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/ErrorResponse'
 */
router.patch('/:id', authenticate, authorizeRoles('admin', 'seller'), uploadNone, updateCategoryById);

/**
 * @swagger
 * /api/v1/global/categories/{id}:
 *   delete:
 *     summary: Delete category (Admin only)
 *     description: Delete a category (admin only)
 *     tags: [Global]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: string
 *         description: Category ID
 *     responses:
 *       200:
 *         description: Category deleted successfully
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 success:
 *                   type: boolean
 *                 message:
 *                   type: string
 *       401:
 *         description: Unauthorized
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/ErrorResponse'
 *       403:
 *         description: Forbidden - Admin access required
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/ErrorResponse'
 *       404:
 *         description: Category not found
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/ErrorResponse'
 */
router.delete('/:id', authenticate, authorizeRoles('admin'), deleteCategoryById);

// Legacy route for backward compatibility
/**
 * @swagger
 * /api/v1/global/categories/approved:
 *   get:
 *     summary: Get approved categories (legacy)
 *     description: Retrieve all approved global categories
 *     tags: [Global]
 *     deprecated: true
 *     responses:
 *       200:
 *         description: Approved categories retrieved successfully
 *         content:
 *           application/json:
 *             schema:
 *               type: array
 *               items:
 *                 $ref: '#/components/schemas/Category'
 */
router.get('/approved', cacheRoute('categories-approved', 120), getApprovedCategories);

/**
 * @swagger
 * /api/v1/global/categories/type/{type}:
 *   get:
 *     summary: Get categories by type
 *     description: Retrieve categories filtered by type
 *     tags: [Global]
 *     parameters:
 *       - in: path
 *         name: type
 *         required: true
 *         schema:
 *           type: string
 *         description: Category type
 *     responses:
 *       200:
 *         description: Categories retrieved successfully
 *         content:
 *           application/json:
 *             schema:
 *               type: array
 *               items:
 *                 $ref: '#/components/schemas/Category'
 */
router.get('/type/:type', cacheRoute('categories-by-type', 120), getCategoriesByType);

// The single-category public page called this exact path and always got a
// 404 — the only GET-by-id route that existed (further down, bare
// `/:categoryId`) was misplaced after the auth barrier below, and nothing
// in the frontend actually calls that bare path anyway.
router.get('/public/:categoryId', cacheRoute('category-by-id', 60), getCategoryById);

// Authenticated routes
router.use(authenticate);

// Seller routes (specific routes must come before parameterized routes)
router.get('/user-categories', getUserCategories); // New route for user-specific categories
router.get('/available', makeGetAvailable('category'));
router.post('/bulk-add', makeBulkAdd('category'));
router.get('/seller/visible', getSellerCategories);
router.get('/seller/search', searchCategories);
router.get('/seller/enabled', getEnabledCategories);
router.get('/seller/favorites', getFavoriteCategories);

// Parameterized routes (must come after specific routes)
/**
 * @swagger
 * /api/v1/global/categories/{categoryId}:
 *   get:
 *     summary: Get category by ID
 *     description: Retrieve a specific category by its ID
 *     tags: [Global]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: categoryId
 *         required: true
 *         schema:
 *           type: string
 *         description: Category ID
 *     responses:
 *       200:
 *         description: Category retrieved successfully
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Category'
 *       404:
 *         description: Category not found
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/ErrorResponse'
 */
router.get('/:categoryId', getCategoryById);

/**
 * @swagger
 * /api/v1/global/categories/submit:
 *   post:
 *     summary: Submit new category (legacy)
 *     description: Submit a new category for approval (admin/seller only)
 *     tags: [Global]
 *     deprecated: true
 *     security:
 *       - bearerAuth: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required:
 *               - name
 *             properties:
 *               name:
 *                 type: string
 *               description:
 *                 type: string
 *               slug:
 *                 type: string
 *     responses:
 *       201:
 *         description: Category submitted successfully
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Category'
 *       401:
 *         description: Unauthorized
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/ErrorResponse'
 */
// Categories stay seller+admin only — a category describes what a tour is
// (rafting, trekking), which only the seller building the tour decides.
// Business partners (hotel/restaurant/guide/transport/advertiser) don't
// author tour categories; unlike destinations, they have no analogous
// "location" use for a category. See globalDestinationRoutes.ts.
router.post('/submit', uploadNone, authorizeRoles('admin', 'seller'), submitCategory);
// Before /:categoryId, which would take "preferences" for an id.
router.put('/preferences', authorizeRoles('admin', 'seller'), updateCategoryPreferences);
router.put('/:categoryId', uploadNone, authorizeRoles('admin', 'seller'), updateCategory);
router.patch('/:categoryId', uploadNone, authorizeRoles('admin', 'seller'), updateCategory);
router.put('/:categoryId/favorite', toggleFavoriteCategory);
router.patch('/:categoryId/toggle-active', toggleCategoryActiveStatus);
router.post('/:categoryId/add-to-list', authenticate, addExistingCategoryToSeller);
router.post('/:categoryId/remove-from-list', authenticate, removeExistingCategoryFromSeller);

// Admin routes
router.get('/admin/pending', getPendingCategories);
router.get('/admin/all', authorizeRoles('admin'), getAllCategoriesAdmin);
router.get('/admin/change-requests', authorizeRoles('admin'), getChangeRequests);
router.put('/admin/change-requests/:changeRequestId/approve', authorizeRoles('admin'), changeRequestNotFound);
router.put('/admin/change-requests/:changeRequestId/reject', authorizeRoles('admin'), changeRequestNotFound);
router.put('/admin/:categoryId/approve', approveCategory);
router.put('/admin/:categoryId/reject', rejectCategory);
router.get('/admin/:categoryId/usage', authorizeRoles('admin'), getCategoryUsage);
router.delete('/admin/:categoryId', authorizeRoles('admin'), deleteCategory);

export default router;
