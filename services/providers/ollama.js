import { OpenAI } from 'openai';
import logger from '../../config/logger.js';

const getClient = (instance) => new OpenAI({
    baseURL: `${instance.instance_url.replace(/\/$/, '')}/v1`,
    apiKey: 'ollama'
});

const chat = async (instance, messages) => {
    const client = getClient(instance);
    try {
        const response = await client.chat.completions.create({
            model: instance.deployment_name,
            messages,
            max_tokens: 4096
        });
        const usage = response.usage;
        if (usage) logger.info(`[Ollama] chat tokens — prompt: ${usage.prompt_tokens}, completion: ${usage.completion_tokens} | model: ${instance.name}`);
        return { content: response.choices[0].message.content, usage };
    } catch (err) {
        logger.error(`[Ollama] chat error: ${err.message}`);
        throw err;
    }
};

const chatStream = async (instance, messages) => {
    const client = getClient(instance);
    try {
        const stream = await client.chat.completions.create({
            model: instance.deployment_name,
            messages,
            stream: true,
            max_tokens: 4096
        });
        return stream;
    } catch (err) {
        logger.error(`[Ollama] chatStream error: ${err.message}`);
        throw err;
    }
};

const embed = async (instance, texts) => {
    const client = getClient(instance);
    const input = Array.isArray(texts) ? texts : [texts];
    try {
        const response = await client.embeddings.create({
            model: instance.deployment_name,
            input
        });
        logger.info(`[Ollama] embed done | model: ${instance.name}`);
        return response.data.map(d => d.embedding);
    } catch (err) {
        logger.error(`[Ollama] embed error: ${err.message}`);
        throw err;
    }
};

const getRawClient = (instance) => getClient(instance);

export default { chat, chatStream, embed, getRawClient };
