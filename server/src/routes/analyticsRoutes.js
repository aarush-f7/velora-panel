import { Router } from 'express';
import {
  exportAnalyticsCsv,
  getActionCenter,
  getCategoryShare,
  getExpiryTimeline,
  getLowStock,
  getOrdersBySkinType,
  getSalesTrend,
  getTopProducts,
} from '../controllers/analyticsController.js';
import { protect, authorize } from '../middleware/auth.js';

const router = Router();

router.use(protect);

// Available to Admin, Manager, and Staff (revenue fields omitted server-side for Staff)
router.get('/sales-trend', authorize('admin', 'manager', 'staff'), getSalesTrend);
router.get('/category-share', authorize('admin', 'manager', 'staff'), getCategoryShare);
router.get('/top-products', authorize('admin', 'manager', 'staff'), getTopProducts);
router.get('/orders-by-skin-type', authorize('admin', 'manager', 'staff'), getOrdersBySkinType);
router.get('/expiry-timeline', authorize('admin', 'manager', 'staff'), getExpiryTimeline);
router.get('/low-stock', authorize('admin', 'manager', 'staff'), getLowStock);
router.get('/action-center', authorize('admin', 'manager', 'staff'), getActionCenter);

// CSV export restricted to Admin and Manager only
router.get('/export', authorize('admin', 'manager'), exportAnalyticsCsv);

export default router;
