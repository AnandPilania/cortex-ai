import { decrypt } from '../utils/encryption.js';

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

const assertReadOnly = (sql) => {
    const upper = sql.trim().toUpperCase();
    const dangerous = ['DROP ', 'DELETE ', 'INSERT ', 'UPDATE ', 'ALTER ', 'TRUNCATE ', 'CREATE ', 'GRANT ', 'REVOKE ', 'EXEC ', 'EXECUTE '];
    for (const kw of dangerous) {
        if (upper.startsWith(kw) || upper.includes(`; ${kw}`) || upper.includes(`;\n${kw}`)) {
            throw new Error('Only SELECT queries are permitted');
        }
    }
};

const enforceLimit = (sql, maxRows = 100) => {
    const trimmed = sql.trim().replace(/;+$/, '');
    const limitMatch = trimmed.match(/LIMIT\s+(\d+)/i);
    if (limitMatch) {
        const n = parseInt(limitMatch[1]);
        return n <= maxRows ? trimmed : trimmed.replace(/LIMIT\s+\d+/i, `LIMIT ${maxRows}`);
    }
    return `${trimmed} LIMIT ${maxRows}`;
};

const executePostgres = async (config, sql) => {
    const { Client } = await import('pg');
    const client = new Client({
        host: config.host, port: config.port,
        database: config.database_name, user: config.username, password: config.password,
        ssl: process.env.NODE_ENV === 'production' ? { rejectUnauthorized: false } : false,
        connectionTimeoutMillis: 5000, statement_timeout: 15000
    });
    await client.connect();
    try {
        const r = await client.query(enforceLimit(sql));
        return r.rows;
    } finally {
        await client.end();
    }
};

const executeMysql = async (config, sql) => {
    const mysql = await import('mysql2/promise');
    const conn = await mysql.createConnection({
        host: config.host, port: config.port,
        database: config.database_name, user: config.username, password: config.password,
        connectTimeout: 5000
    });
    try {
        const [rows] = await conn.execute(enforceLimit(sql));
        return rows;
    } finally {
        await conn.end();
    }
};

const executeMongo = async (config, queryStr) => {
    const { MongoClient } = await import('mongodb');
    const auth = config.username && config.password
        ? `${encodeURIComponent(config.username)}:${encodeURIComponent(config.password)}@` : '';
    const uri = `mongodb://${auth}${config.host}:${config.port || 27017}/${config.database_name}?authSource=admin`;
    const client = new MongoClient(uri, { serverSelectionTimeoutMS: 5000 });
    await client.connect();
    try {
        const db = client.db(config.database_name);
        let parsed;
        try { parsed = JSON.parse(queryStr); } catch {
            throw new Error('MongoDB query must be valid JSON: {"collection":"name","operation":"find","filter":{}}');
        }

        const { collection, operation, filter = {}, pipeline = [], options = {} } = parsed;
        if (!collection) throw new Error('Query must include "collection"');

        const allowed = ['find', 'aggregate', 'countDocuments', 'distinct'];
        if (!allowed.includes(operation)) throw new Error(`Allowed: ${allowed.join(', ')}`);

        const col = db.collection(collection);

        if (operation === 'find') {
            const { limit = 100, skip = 0, sort, projection } = options;
            let cursor = col.find(filter, { projection });
            if (sort) cursor = cursor.sort(sort);
            return await cursor.skip(skip).limit(Math.min(limit, 100)).toArray();
        }
        if (operation === 'aggregate') {
            const hasLimit = pipeline.some(s => '$limit' in s);
            return await col.aggregate(hasLimit ? pipeline : [...pipeline, { $limit: 100 }]).toArray();
        }
        if (operation === 'countDocuments') {
            return [{ count: await col.countDocuments(filter) }];
        }
        if (operation === 'distinct') {
            const { field } = options;
            if (!field) throw new Error('distinct requires options.field');
            return (await col.distinct(field, filter)).slice(0, 200).map(v => ({ value: v }));
        }
    } finally {
        await client.close();
    }
};

const executeQuery = async (tenant, queryStr) => {
    const config = getDecryptedDbConfig(tenant);
    if (!config) throw new Error('No database configured');

    if (config.type === 'mongodb') return executeMongo(config, queryStr);

    assertReadOnly(queryStr);
    if (config.type === 'postgres') return executePostgres(config, queryStr);
    if (config.type === 'mysql') return executeMysql(config, queryStr);
    throw new Error(`Unsupported database type: ${config.type}`);
};

const safeResultStr = (rows, maxRows = 50, maxChars = 4000) => {
    if (!rows || rows.length === 0) return '(no results)';
    const capped = rows.slice(0, maxRows);
    const full = JSON.stringify(capped, null, 1);
    if (full.length <= maxChars) {
        return rows.length > maxRows
            ? `${full}\n... (showing ${maxRows} of ${rows.length} rows)`
            : full;
    }
    const truncated = full.slice(0, maxChars);
    const lastBrace = truncated.lastIndexOf('\n }');
    return (lastBrace > 0 ? truncated.slice(0, lastBrace + 2) : truncated)
        + `\n... (truncated, ${rows.length} total rows)`;
};

export { executeQuery, getDecryptedDbConfig, safeResultStr };
