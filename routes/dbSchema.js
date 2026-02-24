import express from 'express';
import { authenticate, requireRole } from '../middleware/auth.js';
import Tenant from '../models/Tenant.js';
import schemaIndexService from '../services/schemaIndexService.js';
import openaiService from '../services/openaiService.js';
import { getDecryptedDbConfig } from '../services/dbQueryService.js';

const router = express.Router();
router.use(authenticate);

router.get('/stats', async (req, res, next) => {
    try {
        const stats = await schemaIndexService.getIndexStats(req.user.tenantId);
        const tenant = await Tenant.findById(req.user.tenantId);
        const cfg = getDecryptedDbConfig(tenant);
        res.json({
            ...stats,
            dbConfigured: !!cfg,
            dbType: cfg?.type || null
        });
    } catch (err) { next(err); }
});

router.post('/index', requireRole('tenant_admin', 'platform_admin'), async (req, res, next) => {
    try {
        const tenant = await Tenant.findById(req.user.tenantId);
        const result = await schemaIndexService.indexSchema(tenant, openaiService);
        res.json({ message: 'Schema indexed successfully', ...result });
    } catch (err) { next(err); }
});

router.delete('/index', requireRole('tenant_admin', 'platform_admin'), async (req, res, next) => {
    try {
        await schemaIndexService.clearIndex(req.user.tenantId);
        res.json({ message: 'Schema index cleared' });
    } catch (err) { next(err); }
});

router.get('/pairs', requireRole('tenant_admin', 'platform_admin'), async (req, res, next) => {
    try {
        const pairs = await schemaIndexService.listQueryPairs(req.user.tenantId, 200);
        res.json(pairs);
    } catch (err) { next(err); }
});

router.delete('/pairs/:id', requireRole('tenant_admin', 'platform_admin'), async (req, res, next) => {
    try {
        await schemaIndexService.deleteQueryPair(req.user.tenantId, req.params.id);
        res.json({ message: 'Pair deleted' });
    } catch (err) { next(err); }
});

router.post('/pairs', requireRole('tenant_admin', 'platform_admin'), async (req, res, next) => {
    try {
        const { question, sql } = req.body;
        if (!question || !sql) return res.status(400).json({ message: 'question and sql required' });
        await schemaIndexService.storeQueryPair(req.user.tenantId, question, sql, openaiService);
        res.status(201).json({ message: 'Training pair added' });
    } catch (err) { next(err); }
});

export default router;
