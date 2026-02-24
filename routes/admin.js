import express from 'express';
import { body } from 'express-validator';
import { authenticate, requireRole } from '../middleware/auth.js';
import validate from '../middleware/validate.js';
import {
    getAiInstances, createAiInstance, updateAiInstance, deleteAiInstance,
    getTenants, createTenant, updateTenant, deleteTenant,
    getTenantUsers, createTenantUser, updateTenantModelAccess,
    getStats
} from '../controllers/adminController.js';

const router = express.Router();

router.use(authenticate, requireRole('platform_admin'));

router.get('/stats', getStats);

router.get('/ai-instances', getAiInstances);
router.post('/ai-instances',
    [
        body('name').trim().notEmpty().withMessage('name is required'),
        body('provider').isIn(['azure', 'ollama']).withMessage('provider must be azure or ollama'),
        body('instance_url').notEmpty().withMessage('instance_url is required'),
        body('model_family').trim().notEmpty().withMessage('model_family is required'),
        body('model_type').isIn(['chat', 'embeddings']).withMessage('model_type must be chat or embeddings'),
        body('context_window').optional({ nullable: true }).isInt({ min: 1 }),
        body('deployment_name').if(body('provider').equals('azure')).trim().notEmpty().withMessage('deployment_name is required for Azure'),
        body('api_key').if(body('provider').equals('azure')).trim().notEmpty().withMessage('api_key is required for Azure'),
    ],
    validate,
    createAiInstance
);
router.put('/ai-instances/:id', updateAiInstance);
router.delete('/ai-instances/:id', deleteAiInstance);

router.get('/tenants', getTenants);
router.post('/tenants', [body('name').trim().notEmpty()], validate, createTenant);
router.put('/tenants/:id', updateTenant);
router.delete('/tenants/:id', deleteTenant);
router.put('/tenants/:id/models', updateTenantModelAccess);

router.get('/tenants/:tenantId/users', getTenantUsers);
router.post('/tenants/:tenantId/users', createTenantUser);

export default router;
