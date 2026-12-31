import { Router } from 'express';
import { listUsers, deleteUser } from '../controllers/userController.js';
import { protect, authorize } from '../middleware/auth.js';
import { blockInDemoMode } from '../middleware/demoMode.js';

const router = Router();

router.use(protect, authorize('admin'));

router.get('/', listUsers);
router.delete('/:id', blockInDemoMode, deleteUser);

export default router;
