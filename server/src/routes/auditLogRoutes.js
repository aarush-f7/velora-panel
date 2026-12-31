import { Router } from 'express';
import { listAuditLogs } from '../controllers/auditLogController.js';
import { protect, authorize } from '../middleware/auth.js';

const router = Router();

router.use(protect, authorize('admin'));
router.get('/', listAuditLogs);

export default router;
