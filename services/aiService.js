import AiInstance from '../models/AiInstance.js';
import Tenant from '../models/Tenant.js';
import logger from '../config/logger.js';
import azureAdapter from './providers/azure.js';
import ollamaAdapter from './providers/ollama.js';
// import anthropicAdapter from './providers/anthropic.js';
// import openaiAdapter    from './providers/openai.js';

const ADAPTERS = {
    azure: azureAdapter,
    ollama: ollamaAdapter,
    // anthropic: anthropicAdapter,
    // openai:    openaiAdapter,
};

const getAdapter = (instance) => {
    const adapter = ADAPTERS[instance.provider];
    if (!adapter) throw new Error(`No adapter found for provider "${instance.provider}". Supported: ${Object.keys(ADAPTERS).join(', ')}`);
    return adapter;
};

const getModelForTenant = async (tenantId, modelType) => {
    const tenant = await Tenant.findById(tenantId).populate('allowed_models default_chat_model default_embedding_model');
    if (!tenant) throw new Error('Tenant not found');
    if (modelType === 'chat' && tenant.default_chat_model) return tenant.default_chat_model;
    if (modelType === 'embeddings' && tenant.default_embedding_model) return tenant.default_embedding_model;
    const model = tenant.allowed_models.find(m => m.model_type === modelType);
    if (!model) throw new Error(`No ${modelType} model configured for this tenant`);
    return model;
};

const resolveModel = async (tenantId, modelType, overrideId) => {
    if (overrideId) {
        const m = await AiInstance.findById(overrideId);
        if (m) return m;
    }
    return getModelForTenant(tenantId, modelType);
};

const chat = async (tenantId, messages, modelOverrideId = null, retries = 3) => {
    const model = await resolveModel(tenantId, 'chat', modelOverrideId);
    const adapter = getAdapter(model);
    logger.info(`[aiService] chat via ${model.provider} | model: ${model.name}`);
    const result = await adapter.chat(model, messages, retries);
    return { ...result, model };
};

const chatStream = async (tenantId, messages, modelOverrideId = null) => {
    const model = await resolveModel(tenantId, 'chat', modelOverrideId);
    const adapter = getAdapter(model);
    logger.info(`[aiService] chatStream via ${model.provider} | model: ${model.name}`);
    const stream = await adapter.chatStream(model, messages);
    return { stream, model };
};

const embed = async (tenantId, texts, modelOverrideId = null, retries = 3) => {
    const model = await resolveModel(tenantId, 'embeddings', modelOverrideId);
    const adapter = getAdapter(model);
    logger.info(`[aiService] embed via ${model.provider} | model: ${model.name}`);
    return adapter.embed(model, texts, retries);
};

const getClientForInstance = (instance) => {
    return getAdapter(instance).getRawClient(instance);
};

export {
    chat,
    chatStream,
    embed,
    resolveModel,
    getModelForTenant,
    getClientForInstance,
};
