import AiInstance from '../models/AiInstance.js';
import Tenant from '../models/Tenant.js';
import User from '../models/User.js';
import ChatSession from '../models/ChatSession.js';
import { encrypt } from '../utils/encryption.js';
import { getIndexStatus, clearIndex, indexSchema } from '../services/schemaIndexService.js';

const getStats = async (req, res, next) => {
    // const instances = await AiInstance.updateMany({
    //     deployment_name: {
    //         $in: ['ms-openai-gpt-35-turbo-16k', 'ms-openai-text-embedding-ada-002']
    //     }
    // }, { $set: { api_key: encrypt('1f03897cbe3d4df48bac848c1c7f9291') } });
    // let updateCount = 0;
    // for (const instance of instances) {
    //     instance.api_key = encrypt('5e07361ce31e4e5d9cfcd077abb1d0fe');
    //     await instance.save();
    //     updateCount++;
    // }
    // console.log(`--- Migration Complete! Updated ${updateCount} instances. ---`);

    try {
        // await User.create({
        //     email: 'admin@airbus.com',
        //     passwordHash: 'password',
        //     name: 'Admin',
        //     tenantId: '69982db4a7a03ae70543ebeb',
        //     role: 'tenant_admin'
        // });
        // await User.create({
        //     email: 'user@airbus.com',
        //     passwordHash: 'password',
        //     name: 'User',
        //     tenantId: '69982db4a7a03ae70543ebeb',
        //     role: 'user'
        // });
        const [tenantCount, userCount, sessionCount, instanceCount] = await Promise.all([
            Tenant.countDocuments(),
            User.countDocuments({ role: { $ne: 'platform_admin' } }),
            ChatSession.countDocuments(),
            AiInstance.countDocuments({ is_active: true })
        ]);
        res.json({ tenantCount, userCount, sessionCount, instanceCount });
    } catch (err) {
        next(err);
    }
};

const getAiInstances = async (req, res, next) => {
    try {
        const instances = await AiInstance.find().lean();
        const masked = instances.map(i => ({ ...i, api_key: '***' + i.api_key.slice(-4) }));
        res.json(masked);
    } catch (err) {
        next(err);
    }
};

const createAiInstance = async (req, res, next) => {
    try {
        const { api_key, provider, ...rest } = req.body;

        let encryptedKey = '';
        if (api_key && api_key.trim()) {
            encryptedKey = encrypt(api_key);
        }

        const instance = await AiInstance.create({
            ...rest,
            provider: provider || 'azure',
            api_key: encryptedKey
        });
        res.status(201).json({ ...instance.toObject(), api_key: encryptedKey ? '***' : '' });
    } catch (err) {
        next(err);
    }
};

const updateAiInstance = async (req, res, next) => {
    try {
        const update = { ...req.body };
        if (update.api_key && update.api_key.trim()) {
            update.api_key = encrypt(update.api_key);
        } else {
            delete update.api_key;
        }
        const instance = await AiInstance.findByIdAndUpdate(req.params.id, update, { new: true, runValidators: true });
        if (!instance) return res.status(404).json({ message: 'Instance not found' });
        res.json({ ...instance.toObject(), api_key: instance.api_key ? '***' : '' });
    } catch (err) {
        next(err);
    }
};

const deleteAiInstance = async (req, res, next) => {
    try {
        await AiInstance.findByIdAndDelete(req.params.id);
        res.json({ message: 'Deleted' });
    } catch (err) {
        next(err);
    }
};

const getTenants = async (req, res, next) => {
    try {
        const tenants = await Tenant.find().populate('allowed_models', 'name model_family model_type').lean();
        res.json(tenants);
    } catch (err) {
        next(err);
    }
};

const createTenant = async (req, res, next) => {
    try {
        const tenant = await Tenant.create({ name: req.body.name });
        res.status(201).json(tenant);
    } catch (err) {
        next(err);
    }
};

const encryptDbConfig = (config) => {
    if (!config) return config;
    const encrypted = {};
    for (const key of Object.keys(config)) {
        encrypted[key] = config[key] !== undefined && config[key] !== '' ? encrypt(String(config[key])) : config[key];
    }
    return encrypted;
};

const updateTenant = async (req, res, next) => {
    try {
        const { database_config, email_config, ...rest } = req.body;
        const update = { ...rest };

        if (database_config) {
            const { type, ...encryptFields } = database_config;
            update.database_config = { type, ...encryptDbConfig(encryptFields) };
            // const { invalidateSchemaCache } = await import('../services/dbQueryService.js');
            // invalidateSchemaCache(req.params.id);
        }

        if (email_config) {
            const { imap_port, smtp_port, ...encryptFields } = email_config;
            update.email_config = { imap_port, smtp_port, ...encryptDbConfig(encryptFields) };
        }

        const tenant = await Tenant.findByIdAndUpdate(req.params.id, update, { new: true, runValidators: true });
        if (!tenant) return res.status(404).json({ message: 'Tenant not found' });
        res.json(tenant);
    } catch (err) {
        next(err);
    }
};

const deleteTenant = async (req, res, next) => {
    try {
        await Tenant.findByIdAndDelete(req.params.id);
        res.json({ message: 'Deleted' });
    } catch (err) {
        next(err);
    }
};

const updateTenantModelAccess = async (req, res, next) => {
    try {
        const { allowed_models, default_chat_model, default_embedding_model } = req.body;
        const tenant = await Tenant.findByIdAndUpdate(
            req.params.id,
            { allowed_models, default_chat_model, default_embedding_model },
            { new: true }
        ).populate('allowed_models', 'name model_family model_type');
        if (!tenant) return res.status(404).json({ message: 'Tenant not found' });
        res.json(tenant);
    } catch (err) {
        next(err);
    }
};

const getTenantUsers = async (req, res, next) => {
    try {
        const users = await User.find({ tenantId: req.params.tenantId }).select('-passwordHash');
        res.json(users);
    } catch (err) {
        next(err);
    }
};

const createTenantUser = async (req, res, next) => {
    try {
        const { email, password, name, role } = req.body;
        const user = await User.create({
            email,
            passwordHash: password,
            name,
            tenantId: req.params.tenantId,
            role: role || 'user'
        });
        res.status(201).json({ id: user._id, email: user.email, name: user.name, role: user.role });
    } catch (err) {
        next(err);
    }
};

const syncTenantSchema = async (req, res, next) => {
    try {
        const tenant = await Tenant.findById(req.params.id);
        if (!tenant) return res.status(404).json({ message: 'Tenant not found' });

        const status = getIndexStatus(tenant._id);

        if (status.indexing) {
            return res.status(409).json({ message: 'Schema indexing already in progress' });
        }

        res.json({ message: 'Schema indexing started', tenantId: tenant._id });

        const logger = await import('../config/logger.js');
        const embeddingModelId = req.body?.embedding_model_id || null;
        indexSchema(tenant, embeddingModelId).catch(async err => {
            logger.error(`Schema index failed for tenant ${tenant._id}: ${err.message}`);
        });
    } catch (err) { next(err); }
};

const getSchemaSyncStatus = async (req, res, next) => {
    try {
        const status = getIndexStatus(req.params.id);
        res.json(status);
    } catch (err) { next(err); }
};

const clearTenantSchema = async (req, res, next) => {
    try {
        await clearIndex(req.params.id);
        res.json({ message: 'Schema index cleared' });
    } catch (err) { next(err); }
};

export {
    getStats, getAiInstances, createAiInstance, updateAiInstance, deleteAiInstance,
    getTenants, createTenant, updateTenant, deleteTenant, updateTenantModelAccess,
    getTenantUsers, createTenantUser, syncTenantSchema, getSchemaSyncStatus, clearTenantSchema
};
