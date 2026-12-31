import { Router } from 'express';
import {
  listOrders,
  getOrder,
  createOrder,
  updateOrderStatus,
} from '../controllers/orderController.js';
import { protect, authorize } from '../middleware/auth.js';

const router = Router();

router.use(protect);

router.get('/', authorize('admin', 'manager', 'staff'), listOrders);
router.get('/:id', authorize('admin', 'manager', 'staff'), getOrder);
router.post('/', authorize('admin', 'manager'), createOrder);
router.patch('/:id/status', authorize('admin', 'manager', 'staff'), updateOrderStatus);

export default router;
