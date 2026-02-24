import { AzureOpenAI } from 'openai';
import { decrypt } from '../../utils/encryption.js';
import logger from '../../config/logger.js';

const RATE_LIMIT_RETRY_MS = 65000;
const sleep = (ms) => new Promise(r => setTimeout(r, ms));

const extractRetryAfter = (err) => {
    const msg = err?.message || '';
    const match = msg.match(/retry after (\d+) second/i);
    if (match) return parseInt(match[1]) * 1000 + 2000;
    if (err?.status === 429 || err?.statusCode === 429) return RATE_LIMIT_RETRY_MS;
    return null;
};

const getClient = (instance) => new AzureOpenAI({
    endpoint: instance.instance_url,
    apiKey: decrypt(instance.api_key),
    deployment: instance.deployment_name,
    apiVersion: '2024-02-01'
});

const chat = async (instance, messages, retries = 3) => {
    const client = getClient(instance);
    for (let attempt = 1; attempt <= retries; attempt++) {
        try {
            const response = await client.chat.completions.create({
                messages,
                model: instance.deployment_name,
                max_tokens: 4096
            });
            const usage = response.usage;
            if (usage) logger.info(`[Azure] chat tokens — prompt: ${usage.prompt_tokens}, completion: ${usage.completion_tokens} | model: ${instance.name}`);
            return { content: response.choices[0].message.content, usage };
        } catch (err) {
            const retryAfter = extractRetryAfter(err);
            if (retryAfter && attempt < retries) {
                logger.warn(`[Azure] Rate limited on ${instance.name}. Retrying after ${retryAfter}ms (attempt ${attempt}/${retries})`);
                await sleep(retryAfter);
                continue;
            }
            if (retryAfter) {
                const e = new Error(`Rate limit reached for model "${instance.name}". Please wait 60 seconds and try again.`);
                e.statusCode = 429; e.isRateLimit = true;
                throw e;
            }
            throw err;
        }
    }
};

const chatStream = async (instance, messages) => {
    const client = getClient(instance);
    try {
        const stream = await client.chat.completions.create({
            messages,
            model: instance.deployment_name,
            stream: true,
            max_tokens: 4096
        });
        return stream;
    } catch (err) {
        const retryAfter = extractRetryAfter(err);
        if (retryAfter) {
            const e = new Error(`Rate limit reached for model "${instance.name}". Please wait ~60s and try again.`);
            e.statusCode = 429; e.isRateLimit = true;
            throw e;
        }
        throw err;
    }
};

const embed = async (instance, texts, retries = 3) => {
    const client = getClient(instance);
    const input = Array.isArray(texts) ? texts : [texts];
    for (let attempt = 1; attempt <= retries; attempt++) {
        try {
            const response = await client.embeddings.create({ input, model: instance.deployment_name });
            const usage = response.usage;
            if (usage) logger.info(`[Azure] embed tokens — total: ${usage.total_tokens} | model: ${instance.name}`);
            return response.data.map(d => d.embedding);
        } catch (err) {
            const retryAfter = extractRetryAfter(err);
            if (retryAfter && attempt < retries) {
                logger.warn(`[Azure] Rate limited on embed ${instance.name}. Retrying after ${retryAfter}ms`);
                await sleep(retryAfter);
                continue;
            }
            if (retryAfter) {
                const e = new Error(`Embedding rate limit reached for "${instance.name}". Please wait and try again.`);
                e.statusCode = 429; e.isRateLimit = true;
                throw e;
            }
            throw err;
        }
    }
};

const getRawClient = (instance) => getClient(instance);

export default { chat, chatStream, embed, getRawClient };
