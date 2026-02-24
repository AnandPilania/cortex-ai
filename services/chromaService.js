import { ChromaClient } from 'chromadb';
import logger from '../config/logger.js';

let _client = null;
const getClient = () => {
    if (!_client) _client = new ChromaClient({
        host: 'localhost',
        port: 8000,
        // ssl: false,
        // tenant: "default_tenant",
        // database: "default_database",
    });
    return _client;
};

const collectionName = (tenantId, userId) => `t_${String(tenantId)}_u_${String(userId)}`;

const getOrCreateCollection = async (tenantId, userId) => {
    return getClient().getOrCreateCollection({
        name: collectionName(tenantId, userId),
        metadata: { tenantId: String(tenantId), userId: String(userId) }
    });
};

const addDocuments = async (tenantId, userId, documents, embeddings, ids, metadatas) => {
    const col = await getOrCreateCollection(tenantId, userId);
    await col.add({ ids, embeddings, documents, metadatas });
};

const query = async (tenantId, userId, queryEmbedding, nResults = 5, sourceFilter = null) => {
    const col = await getOrCreateCollection(tenantId, userId);
    const count = await col.count();
    if (count === 0) return { documents: [[]], metadatas: [[]], distances: [[]] };

    const queryParams = {
        queryEmbeddings: [queryEmbedding],
        nResults: Math.min(nResults, count),
        include: ['documents', 'metadatas', 'distances']
    };

    if (sourceFilter) {
        if (Array.isArray(sourceFilter) && sourceFilter.length === 1) {
            queryParams.where = { source: sourceFilter[0] };
        } else if (Array.isArray(sourceFilter) && sourceFilter.length > 1) {
            queryParams.where = { source: { $in: sourceFilter } };
        } else if (typeof sourceFilter === 'string') {
            queryParams.where = { source: sourceFilter };
        }
    }

    return col.query(queryParams);
};

const listUserDocuments = async (tenantId, userId) => {
    try {
        const col = await getOrCreateCollection(tenantId, userId);
        const count = await col.count();
        if (count === 0) return [];

        const result = await col.get({ limit: count, include: ['metadatas'] });
        const map = new Map();
        for (const meta of (result.metadatas || [])) {
            if (!meta?.source) continue;
            if (!map.has(meta.source)) {
                map.set(meta.source, { source: meta.source, chunks: 0, indexed_at: meta.indexed_at || null });
            }
            map.get(meta.source).chunks++;
        }
        return Array.from(map.values()).sort((a, b) => a.source.localeCompare(b.source));
    } catch (err) {
        logger.warn(`listUserDocuments: ${err.message}`);
        return [];
    }
};

const deleteDocumentsBySource = async (tenantId, userId, source) => {
    const col = await getOrCreateCollection(tenantId, userId);
    const result = await col.get({ where: { source }, include: [] });
    if (result.ids?.length) {
        await col.delete({ ids: result.ids });
        return result.ids.length;
    }
    return 0;
};

const deleteUserCollection = async (tenantId, userId) => {
    try {
        await getClient().deleteCollection({ name: collectionName(tenantId, userId) });
    } catch (err) {
        logger.warn(`deleteUserCollection: ${err.message}`);
    }
};

export { addDocuments, query, listUserDocuments, deleteDocumentsBySource, deleteUserCollection, collectionName };
