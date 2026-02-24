import express from 'express';
import { authenticate, requireRole } from '../middleware/auth.js';
import McpServer from '../models/McpServer.js';
import { getToolsForTenant, discoverTools } from '../services/mcpService.js';
import logger from '../config/logger.js';

const router = express.Router();
router.use(authenticate);

router.get('/servers', async (req, res, next) => {
    try {
        const servers = await McpServer.find({ tenantId: req.user.tenantId }).sort({ createdAt: -1 });
        res.json(servers);
    } catch (err) { next(err); }
});

router.post('/servers', requireRole('tenant_admin', 'platform_admin'), async (req, res, next) => {
    try {
        const { name, description, transport, command, args, env, url } = req.body;

        if (!name?.trim()) return res.status(400).json({ message: 'name is required' });
        if (!transport || !['stdio', 'sse'].includes(transport)) {
            return res.status(400).json({ message: 'transport must be "stdio" or "sse"' });
        }
        if (transport === 'stdio' && !command?.trim()) {
            return res.status(400).json({ message: 'command is required for stdio transport' });
        }
        if (transport === 'sse' && !url?.trim()) {
            return res.status(400).json({ message: 'url is required for sse transport' });
        }

        const server = await McpServer.create({
            tenantId: req.user.tenantId,
            name: name.trim(),
            description: description || '',
            transport,
            command: command || null,
            args: args || [],
            env: env || {},
            url: url || null,
            enabled: true,
            tools: []
        });

        res.status(201).json(server);
    } catch (err) { next(err); }
});

router.put('/servers/:id', requireRole('tenant_admin', 'platform_admin'), async (req, res, next) => {
    try {
        const { name, description, transport, command, args, env, url, enabled } = req.body;
        const server = await McpServer.findOneAndUpdate(
            { _id: req.params.id, tenantId: req.user.tenantId },
            { name, description, transport, command, args, env, url, enabled, tools: [] },
            { new: true, runValidators: true }
        );
        if (!server) return res.status(404).json({ message: 'Server not found' });

        res.json(server);
    } catch (err) { next(err); }
});

router.delete('/servers/:id', requireRole('tenant_admin', 'platform_admin'), async (req, res, next) => {
    try {
        const count = await McpServer.findOneAndDelete({ _id: req.params.id, tenantId: req.user.tenantId });
        if (!count) return res.status(404).json({ message: 'Server not found' });
        res.json({ message: 'Server deleted' });
    } catch (err) { next(err); }
});

router.post('/servers/:id/connect', requireRole('tenant_admin', 'platform_admin'), async (req, res, next) => {
    try {
        const server = await McpServer.findOne({ _id: req.params.id, tenantId: req.user.tenantId });
        if (!server) return res.status(404).json({ message: 'Server not found' });

        const tools = await discoverTools(server);
        res.json({ message: 'Connected', toolCount: tools.length, tools });
    } catch (err) {
        logger.error(`[MCP] Connect failed for ${req.params.id}: ${err.message}`);
        res.status(502).json({ message: `Connection failed: ${err.message}` });
    }
});

router.patch('/servers/:id/toggle', requireRole('tenant_admin', 'platform_admin'), async (req, res, next) => {
    try {
        const server = await McpServer.findOne({ _id: req.user.tenantId ? { $exists: true } : undefined, _id: req.params.id, tenantId: req.user.tenantId });
        if (!server) return res.status(404).json({ message: 'Server not found' });
        server.enabled = !server.enabled;
        await server.save();
        res.json(server);
    } catch (err) { next(err); }
});

router.get('/tools', async (req, res, next) => {
    try {
        const tools = await getToolsForTenant(req.user.tenantId);
        res.json(tools.map(({ _mcpServerId, _mcpToolName, ...t }) => ({
            ...t,
            serverId: _mcpServerId,
            toolName: _mcpToolName
        })));
    } catch (err) { next(err); }
});

export default router;
