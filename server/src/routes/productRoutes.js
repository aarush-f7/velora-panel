import { Router } from 'express';
import {
  listProducts,
  getProduct,
  createProduct,
  updateProduct,
  deleteProduct,
} from '../controllers/productController.js';
import { protect, authorize } from '../middleware/auth.js';
import { blockInDemoMode } from '../middleware/demoMode.js';

const router = Router();

router.use(protect);

router.get('/', authorize('admin', 'manager', 'staff'), listProducts);
router.get('/:id', authorize('admin', 'manager', 'staff'), getProduct);
router.post('/', authorize('admin', 'manager'), createProduct);
router.patch('/:id', authorize('admin', 'manager'), updateProduct);
router.delete('/:id', authorize('admin'), blockInDemoMode, deleteProduct);

export default router;
