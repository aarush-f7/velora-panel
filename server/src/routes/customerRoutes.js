import { Router } from 'express';
import {
  listCustomers,
  getCustomer,
  createCustomer,
  updateCustomer,
  deleteCustomer,
} from '../controllers/customerController.js';
import { protect, authorize } from '../middleware/auth.js';
import { blockInDemoMode } from '../middleware/demoMode.js';

const router = Router();

router.use(protect);

router.get('/', authorize('admin', 'manager', 'staff'), listCustomers);
router.get('/:id', authorize('admin', 'manager', 'staff'), getCustomer);
router.post('/', authorize('admin', 'manager'), createCustomer);
router.patch('/:id', authorize('admin', 'manager'), updateCustomer);
router.delete('/:id', authorize('admin'), blockInDemoMode, deleteCustomer);

export default router;
