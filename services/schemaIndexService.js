import { ChromaClient } from 'chromadb';
import { v4 as uuidv4 } from 'uuid';
import { decrypt } from '../utils/encryption.js';
import { embed } from './aiService.js';
import logger from '../config/logger.js';

let _chromaClient = null;
const getChromaClient = () => {
    if (!_chromaClient) _chromaClient = new ChromaClient({ path: process.env.CHROMA_URL || 'http://localhost:8000' });
    return _chromaClient;
};

const schemaCollectionName = (tenantId) => `schema_idx_${String(tenantId)}`;

const indexStatus = new Map();

const getDecryptedDbConfig = (tenant) => {
    const cfg = tenant?.database_config;
    if (!cfg?.type) return null;
    return {
        type: cfg.type,
        host: cfg.host ? decrypt(cfg.host) : 'localhost',
        port: cfg.port ? parseInt(decrypt(cfg.port)) : null,
        database_name: cfg.database_name ? decrypt(cfg.database_name) : null,
        username: cfg.username ? decrypt(cfg.username) : null,
        password: cfg.password ? decrypt(cfg.password) : null,
    };
};

const introspectPostgres = async (config) => {
    const { Client } = await import('pg');
    const client = new Client({
        host: config.host, port: config.port,
        database: config.database_name, user: config.username, password: config.password,
        ssl: process.env.NODE_ENV === 'production' ? { rejectUnauthorized: false } : false,
        connectionTimeoutMillis: 8000, statement_timeout: 20000
    });
    await client.connect();
    try {
        const r = await client.query(`
      SELECT
        c.table_name,
        c.column_name,
        c.data_type,
        c.is_nullable,
        CASE WHEN pk.column_name IS NOT NULL THEN true ELSE false END as is_primary,
        CASE WHEN fk.column_name IS NOT NULL THEN true ELSE false END as is_foreign,
        fk.foreign_table_name
      FROM information_schema.columns c
      LEFT JOIN (
        SELECT ku.table_name, ku.column_name
        FROM information_schema.table_constraints tc
        JOIN information_schema.key_column_usage ku
          ON tc.constraint_name = ku.constraint_name
          AND tc.table_schema = ku.table_schema
        WHERE tc.constraint_type = 'PRIMARY KEY' AND tc.table_schema = 'public'
      ) pk ON c.table_name = pk.table_name AND c.column_name = pk.column_name
      LEFT JOIN (
        SELECT ku.table_name, ku.column_name, ccu.table_name AS foreign_table_name
        FROM information_schema.table_constraints tc
        JOIN information_schema.key_column_usage ku
          ON tc.constraint_name = ku.constraint_name
          AND tc.table_schema = ku.table_schema
        JOIN information_schema.constraint_column_usage ccu
          ON tc.constraint_name = ccu.constraint_name
        WHERE tc.constraint_type = 'FOREIGN KEY' AND tc.table_schema = 'public'
      ) fk ON c.table_name = fk.table_name AND c.column_name = fk.column_name
      WHERE c.table_schema = 'public'
      ORDER BY c.table_name, c.ordinal_position
    `);

        const tables = new Map();
        for (const row of r.rows) {
            if (!tables.has(row.table_name)) tables.set(row.table_name, []);
            tables.get(row.table_name).push({
                name: row.column_name,
                type: row.data_type,
                nullable: row.is_nullable === 'YES',
                isPrimary: row.is_primary,
                isForeign: row.is_foreign,
                references: row.foreign_table_name || null
            });
        }
        return [...tables.entries()].map(([name, columns]) => ({ name, columns }));
    } finally {
        await client.end();
    }
};

const introspectMysql = async (config) => {
    const mysql = await import('mysql2/promise');
    const conn = await mysql.createConnection({
        host: config.host, port: config.port,
        database: config.database_name, user: config.username, password: config.password,
        connectTimeout: 8000
    });
    try {
        const [rows] = await conn.execute(`
      SELECT
        c.TABLE_NAME as table_name,
        c.COLUMN_NAME as column_name,
        c.DATA_TYPE as data_type,
        c.IS_NULLABLE as is_nullable,
        CASE WHEN c.COLUMN_KEY = 'PRI' THEN 1 ELSE 0 END as is_primary,
        CASE WHEN c.COLUMN_KEY = 'MUL' THEN 1 ELSE 0 END as is_foreign,
        kcu.REFERENCED_TABLE_NAME as foreign_table_name
      FROM INFORMATION_SCHEMA.COLUMNS c
      LEFT JOIN INFORMATION_SCHEMA.KEY_COLUMN_USAGE kcu
        ON c.TABLE_SCHEMA = kcu.TABLE_SCHEMA
        AND c.TABLE_NAME = kcu.TABLE_NAME
        AND c.COLUMN_NAME = kcu.COLUMN_NAME
        AND kcu.REFERENCED_TABLE_NAME IS NOT NULL
      WHERE c.TABLE_SCHEMA = ?
      ORDER BY c.TABLE_NAME, c.ORDINAL_POSITION
    `, [config.database_name]);

        const tables = new Map();
        for (const row of rows) {
            if (!tables.has(row.table_name)) tables.set(row.table_name, []);
            tables.get(row.table_name).push({
                name: row.column_name,
                type: row.data_type,
                nullable: row.is_nullable === 'YES',
                isPrimary: !!row.is_primary,
                isForeign: !!row.is_foreign,
                references: row.foreign_table_name || null
            });
        }
        return [...tables.entries()].map(([name, columns]) => ({ name, columns }));
    } finally {
        await conn.end();
    }
};

const introspectMongo = async (config) => {
    const { MongoClient } = await import('mongodb');
    const auth = config.username && config.password
        ? `${encodeURIComponent(config.username)}:${encodeURIComponent(config.password)}@` : '';
    const uri = `mongodb://${auth}${config.host}:${config.port || 27017}/${config.database_name}?authSource=admin`;
    const client = new MongoClient(uri, { serverSelectionTimeoutMS: 8000 });
    await client.connect();
    try {
        const db = client.db(config.database_name);
        const colList = await db.listCollections().toArray();
        const tables = [];
        for (const col of colList) {
            const samples = await db.collection(col.name).find({}).limit(5).toArray();
            const fieldMap = new Map();
            for (const doc of samples) {
                const flatten = (obj, prefix = '') => {
                    for (const [k, v] of Object.entries(obj)) {
                        const key = prefix ? `${prefix}.${k}` : k;
                        if (!fieldMap.has(key)) {
                            fieldMap.set(key, Array.isArray(v) ? 'array' : v instanceof Date ? 'date' : typeof v);
                        }
                        if (v && typeof v === 'object' && !Array.isArray(v) && !(v instanceof Date) && prefix === '') {
                            flatten(v, key);
                        }
                    }
                };
                flatten(doc);
            }
            tables.push({
                name: col.name,
                columns: [...fieldMap.entries()]
                    .slice(0, 100)
                    .map(([name, type]) => ({ name, type, isPrimary: name === '_id' }))
            });
        }
        return tables;
    } finally {
        await client.close();
    }
};

const tableCache = new Map();
const TABLE_CACHE_TTL = 60 * 60 * 1000; // 1 hour

const MAX_DOC_CHARS = 2000; // ~500 tokens — safe for batches of 50

const buildTableDocument = (table) => {
    const colDescs = table.columns.map(c => {
        const flags = [];
        if (c.isPrimary) flags.push('PK');
        if (c.isForeign && c.references) flags.push(`FK→${c.references}`);
        const flag = flags.length ? ` [${flags.join(',')}]` : '';
        return `${c.name} (${c.type}${flag})`;
    });

    const humanName = table.name.replace(/_/g, ' ').replace(/([a-z])([A-Z])/g, '$1 $2');
    const colNames = table.columns.map(c => c.name.replace(/_/g, ' ')).join(', ');

    const full = [
        `Table: ${table.name}`,
        `Description: ${humanName} data`,
        `Columns: ${colDescs.join(', ')}`,
        `Fields: ${colNames}`,
    ].join(' | ');

    return full.length > MAX_DOC_CHARS ? full.slice(0, MAX_DOC_CHARS) : full;
};

const indexSchema = async (tenant, embeddingModelId = null) => {
    const tenantId = String(tenant._id);
    const config = getDecryptedDbConfig(tenant);
    if (!config) throw new Error('No database configured for this tenant');

    indexStatus.set(tenantId, { indexed: false, tableCount: 0, ts: null, indexing: true, error: null });
    logger.info(`[SchemaIndex] Starting index for tenant ${tenantId} (${config.type})`);

    try {
        let tables;
        if (config.type === 'postgres') tables = await introspectPostgres(config);
        else if (config.type === 'mysql') tables = await introspectMysql(config);
        else if (config.type === 'mongodb') tables = await introspectMongo(config);
        else throw new Error(`Unsupported DB type: ${config.type}`);

        if (!tables.length) throw new Error('No tables/collections found in database');
        logger.info(`[SchemaIndex] Introspected ${tables.length} tables for tenant ${tenantId}`);

        const documents = tables.map(buildTableDocument);
        const ids = tables.map(t => `${tenantId}_${t.name}`);
        const metadatas = tables.map(t => ({
            table_name: t.name,
            column_count: String(t.columns.length),
            db_type: config.type,
            tenantId
        }));

        const BATCH = 50;
        const allEmbeddings = [];
        for (let i = 0; i < documents.length; i += BATCH) {
            const batch = documents.slice(i, i + BATCH);
            const batchEmbeddings = await embed(tenantId, batch, embeddingModelId);
            allEmbeddings.push(...batchEmbeddings);
            if (documents.length > BATCH) {
                logger.info(`[SchemaIndex] Embedded batch ${Math.floor(i / BATCH) + 1}/${Math.ceil(documents.length / BATCH)}`);
            }
        }

        const chroma = getChromaClient();
        const colName = schemaCollectionName(tenantId);
        try { await chroma.deleteCollection({ name: colName }); } catch (_) { }
        const collection = await chroma.createCollection({
            name: colName,
            metadata: { tenantId, db_type: config.type, table_count: String(tables.length) }
        });

        for (let i = 0; i < ids.length; i += BATCH) {
            await collection.add({
                ids: ids.slice(i, i + BATCH),
                embeddings: allEmbeddings.slice(i, i + BATCH),
                documents: documents.slice(i, i + BATCH),
                metadatas: metadatas.slice(i, i + BATCH)
            });
        }

        indexStatus.set(tenantId, {
            indexed: true,
            tableCount: tables.length,
            ts: new Date(),
            indexing: false,
            error: null,
            dbType: config.type
        });

        tableCache.set(tenantId, { tables, ts: Date.now() });

        logger.info(`[SchemaIndex] Indexed ${tables.length} tables for tenant ${tenantId}`);
        return { tables: tables.length, dbType: config.type };

    } catch (err) {
        indexStatus.set(tenantId, { indexed: false, tableCount: 0, ts: null, indexing: false, error: err.message });
        logger.error(`[SchemaIndex] Failed for tenant ${tenantId}: ${err.message}`);
        throw err;
    }
};

const retrieveRelevantSchema = async (tenantId, question, embeddingModelId = null, topK = 12) => {
    const chroma = getChromaClient();
    const colName = schemaCollectionName(String(tenantId));

    let collection;
    try {
        collection = await chroma.getCollection({ name: colName });
    } catch {
        throw new Error('Schema not indexed yet. Please click "Sync Schema" in the database settings.');
    }

    const totalCount = await collection.count();
    if (totalCount === 0) {
        throw new Error('Schema index is empty. Please re-sync the schema.');
    }

    const [questionEmbedding] = await embed(String(tenantId), question, embeddingModelId);
    const results = await collection.query({
        queryEmbeddings: [questionEmbedding],
        nResults: Math.min(topK, totalCount),
        include: ['documents', 'metadatas', 'distances']
    });

    const tableNames = (results.metadatas[0] || []).map(m => m.table_name);
    const tableDocTexts = results.documents[0] || [];

    const cached = tableCache.get(String(tenantId));
    const cachedTables = cached && (Date.now() - cached.ts < TABLE_CACHE_TTL) ? cached.tables : null;

    let schemaText;
    if (cachedTables) {
        const matched = cachedTables.filter(t => tableNames.includes(t.name));
        schemaText = matched.map(t => {
            const cols = t.columns.map(c => {
                const flags = [];
                if (c.isPrimary) flags.push('PK');
                if (c.isForeign && c.references) flags.push(`FK→${c.references}`);
                return flags.length ? `${c.name} (${c.type} [${flags.join(',')}])` : `${c.name} (${c.type})`;
            }).join(', ');
            return `${t.name}: ${cols}`;
        }).join('\n');
    } else {
        schemaText = tableDocTexts
            .map(doc => doc.replace(/^Table: |Description: .* \| /g, '').replace(' | Fields: ', '\n  Fields: '))
            .join('\n');
    }

    logger.info(`[SchemaIndex] Retrieved ${tableNames.length}/${totalCount} tables for query: "${question.slice(0, 60)}"`);
    return {
        schemaText,
        tables: tableNames,
        totalIndexed: totalCount,
        topK: tableNames.length
    };
};

const getIndexStatus = (tenantId) => {
    return indexStatus.get(String(tenantId)) || { indexed: false, tableCount: 0, ts: null, indexing: false, error: null };
};

const clearIndex = async (tenantId) => {
    const chroma = getChromaClient();
    try { await chroma.deleteCollection({ name: schemaCollectionName(String(tenantId)) }); } catch (_) { }
    indexStatus.delete(String(tenantId));
    tableCache.delete(String(tenantId));
};

const sqlPairsCollectionName = (tenantId) => `sqlpairs_${String(tenantId)}`;

const getSqlPairsCollection = async (tenantId) => {
    const chroma = getChromaClient();
    return chroma.getOrCreateCollection({
        name: sqlPairsCollectionName(tenantId),
        metadata: { type: 'sqlpairs', tenantId: String(tenantId) }
    });
};

const storeQueryPair = async (tenantId, question, sql, embeddingModelId = null) => {
    try {
        const col = await getSqlPairsCollection(tenantId);
        const [embedding] = await embed(String(tenantId), question, embeddingModelId);
        await col.add({
            ids: [`pair_${uuidv4()}`],
            embeddings: [embedding],
            documents: [sql],
            metadatas: [{
                question,
                tenantId: String(tenantId),
                createdAt: new Date().toISOString()
            }]
        });
    } catch (err) {
        logger.warn(`[SchemaIndex] storeQueryPair failed: ${err.message}`);
    }
};

const retrieveSimilarPairs = async (tenantId, question, embeddingModelId = null, k = 5) => {
    try {
        const col = await getSqlPairsCollection(tenantId);
        const count = await col.count();
        if (count === 0) return [];

        const [embedding] = await embed(String(tenantId), question, embeddingModelId);
        const results = await col.query({
            queryEmbeddings: [embedding],
            nResults: Math.min(k, count),
            include: ['documents', 'metadatas', 'distances']
        });

        const docs = results.documents[0] || [];
        const metas = results.metadatas[0] || [];
        const dists = results.distances[0] || [];

        return docs
            .map((sql, i) => ({ question: metas[i]?.question, sql, distance: dists[i] }))
            .filter(p => p.distance < 1.2 && p.question && p.sql);
    } catch {
        return [];
    }
};

const listQueryPairs = async (tenantId, limit = 200) => {
    try {
        const col = await getSqlPairsCollection(tenantId);
        const count = await col.count();
        if (count === 0) return [];
        const result = await col.get({
            limit: Math.min(limit, count),
            include: ['documents', 'metadatas']
        });
        return (result.ids || []).map((id, i) => ({
            id,
            question: result.metadatas[i]?.question,
            sql: result.documents[i],
            createdAt: result.metadatas[i]?.createdAt
        })).sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
    } catch { return []; }
};

const deleteQueryPair = async (tenantId, pairId) => {
    const col = await getSqlPairsCollection(tenantId);
    await col.delete({ ids: [pairId] });
};

export {
    indexSchema,
    retrieveRelevantSchema,
    retrieveSimilarPairs,
    storeQueryPair,
    listQueryPairs,
    deleteQueryPair,
    getIndexStatus,
    clearIndex,
    getDecryptedDbConfig
};
