import express from 'express';
import { authenticate, requireRole } from '../middleware/auth.js';
import Tenant from '../models/Tenant.js';
import User from '../models/User.js';
import { encrypt, decrypt } from '../utils/encryption.js';
import { indexSchema, getIndexStatus, getDecryptedDbConfig, clearIndex, listQueryPairs, deleteQueryPair, storeQueryPair } from '../services/schemaIndexService.js';

const router = express.Router();
router.use(authenticate);

router.get('/me', async (req, res, next) => {
    try {
        if (!req.user.tenantId) return res.status(404).json({ message: 'No tenant associated' });
        const tenant = await Tenant.findById(req.user.tenantId)
            .populate('allowed_models', 'name model_family model_type context_window')
            .populate('default_chat_model', 'name model_family model_type')
            .populate('default_embedding_model', 'name model_family model_type');
        res.json(tenant);
    } catch (err) {
        next(err);
    }
});

router.get('/email-config', requireRole('tenant_admin', 'platform_admin'), async (req, res, next) => {
    try {
        const tenant = await Tenant.findById(req.user.tenantId);
        const cfg = tenant?.email_config;
        const hasConfig = !!(cfg?.email_address && cfg?.smtp_host && cfg?.imap_host);
        res.json({
            isConfigured: hasConfig,
            imap_host: cfg?.imap_host ? '***' + decrypt(cfg.imap_host).slice(-8) : null,
            imap_port: cfg?.imap_port || null,
            smtp_host: cfg?.smtp_host ? '***' + decrypt(cfg.smtp_host).slice(-8) : null,
            smtp_port: cfg?.smtp_port || null,
            email_address: cfg?.email_address ? decrypt(cfg.email_address) : null
        });
    } catch (err) {
        next(err);
    }
});

router.put('/email-config', requireRole('tenant_admin', 'platform_admin'), async (req, res, next) => {
    try {
        const { imap_host, imap_port, smtp_host, smtp_port, email_address, email_password } = req.body;
        if (!imap_host || !smtp_host || !email_address || !email_password) {
            return res.status(400).json({ message: 'imap_host, smtp_host, email_address, email_password are required' });
        }
        const update = {
            'email_config.imap_host': encrypt(imap_host),
            'email_config.imap_port': Number(imap_port) || 993,
            'email_config.smtp_host': encrypt(smtp_host),
            'email_config.smtp_port': Number(smtp_port) || 587,
            'email_config.email_address': encrypt(email_address),
            'email_config.email_password': encrypt(email_password)
        };
        await Tenant.findByIdAndUpdate(req.user.tenantId, { $set: update });
        res.json({ message: 'Email configuration saved' });
    } catch (err) {
        next(err);
    }
});

router.delete('/email-config', requireRole('tenant_admin', 'platform_admin'), async (req, res, next) => {
    try {
        await Tenant.findByIdAndUpdate(req.user.tenantId, { $unset: { email_config: 1 } });
        res.json({ message: 'Email configuration removed' });
    } catch (err) {
        next(err);
    }
});

router.get('/users', requireRole('tenant_admin', 'platform_admin'), async (req, res, next) => {
    try {
        const users = await User.find({ tenantId: req.user.tenantId }).select('-passwordHash');
        res.json(users);
    } catch (err) {
        next(err);
    }
});

router.post('/users', requireRole('tenant_admin', 'platform_admin'), async (req, res, next) => {
    try {
        const { email, password, name, role } = req.body;
        const allowed = ['user', 'tenant_admin'];
        const user = await User.create({
            email,
            passwordHash: password,
            name,
            tenantId: req.user.tenantId,
            role: allowed.includes(role) ? role : 'user'
        });
        res.status(201).json({ id: user._id, email: user.email, name: user.name, role: user.role });
    } catch (err) {
        next(err);
    }
});

router.get('/schema/status', requireRole('tenant_admin', 'platform_admin'), async (req, res, next) => {
    try {
        const tenant = await Tenant.findById(req.user.tenantId);
        const cfg = getDecryptedDbConfig(tenant);
        const status = getIndexStatus(req.user.tenantId);
        res.json({ ...status, dbConfigured: !!cfg, dbType: cfg?.type || null });
    } catch (err) { next(err); }
});

router.post('/schema/sync', requireRole('tenant_admin', 'platform_admin'), async (req, res, next) => {
    try {
        const tenant = await Tenant.findById(req.user.tenantId);
        if (!tenant) return res.status(404).json({ message: 'Tenant not found' });
        const cfg = getDecryptedDbConfig(tenant);
        if (!cfg) return res.status(400).json({ message: 'No database configured for this tenant' });
        const status = getIndexStatus(tenant._id);
        if (status.indexing) return res.status(409).json({ message: 'Already indexing' });
        const logger = await import('../config/logger.js');
        indexSchema(tenant, req.body?.embedding_model_id || null).catch(err => {
            logger.error(`[SchemaIndex] ${err.message}`);
        });
        res.json({ message: 'Schema indexing started' });
    } catch (err) { next(err); }
});

router.delete('/schema/index', requireRole('tenant_admin', 'platform_admin'), async (req, res, next) => {
    try {
        await clearIndex(req.user.tenantId);
        res.json({ message: 'Schema index cleared' });
    } catch (err) { next(err); }
});

router.get('/schema/pairs', requireRole('tenant_admin', 'platform_admin'), async (req, res, next) => {
    try {
        const pairs = await listQueryPairs(req.user.tenantId, 200);
        res.json(pairs);
    } catch (err) { next(err); }
});

router.post('/schema/pairs', requireRole('tenant_admin', 'platform_admin'), async (req, res, next) => {
    try {
        const { question, sql } = req.body;
        if (!question?.trim() || !sql?.trim()) return res.status(400).json({ message: 'question and sql are required' });
        await storeQueryPair(req.user.tenantId, question.trim(), sql.trim());
        res.status(201).json({ message: 'Training pair added' });
    } catch (err) { next(err); }
});

router.delete('/schema/pairs/:id', requireRole('tenant_admin', 'platform_admin'), async (req, res, next) => {
    try {
        await deleteQueryPair(req.user.tenantId, req.params.id);
        res.json({ message: 'Pair deleted' });
    } catch (err) { next(err); }
});

export default router;
