import ChatSession from '../models/ChatSession.js';
import Tenant from '../models/Tenant.js';
import { chat, embed, chatStream } from '../services/aiService.js';
import { query } from '../services/chromaService.js';
import { executeQuery, getDecryptedDbConfig } from '../services/dbQueryService.js';
import { storeQueryPair, retrieveSimilarPairs, retrieveRelevantSchema } from '../services/schemaIndexService.js';
import { runWithTools } from '../services/mcpService.js';
import { compressSession as cCcompressSession, getStats, autoCompressIfNeeded } from '../services/compressionService.js';

const getSessions = async (req, res, next) => {
    try {
        const archived = req.query.archived === 'true';
        const filter = { userId: req.user._id, archived };
        if (req.user.role !== 'platform_admin') filter.tenantId = req.user.tenantId;
        const sessions = await ChatSession.find(filter).select('-messages').sort({ updatedAt: -1 });
        res.json(sessions);
    } catch (err) { next(err); }
};

const createSession = async (req, res, next) => {
    try {
        const { title, mode, model_used } = req.body;
        const session = await ChatSession.create({
            tenantId: req.user.tenantId,
            userId: req.user._id,
            title: title || 'New Chat',
            mode: mode || 'chat',
            model_used: model_used || null,
            messages: []
        });
        res.status(201).json(session);
    } catch (err) { next(err); }
};

const getSession = async (req, res, next) => {
    try {
        const session = await ChatSession.findOne({ _id: req.params.id, userId: req.user._id });
        if (!session) return res.status(404).json({ message: 'Session not found' });
        res.json(session);
    } catch (err) { next(err); }
};

const deleteSession = async (req, res, next) => {
    try {
        const session = await ChatSession.findOneAndDelete({ _id: req.params.id, userId: req.user._id });
        if (!session) return res.status(404).json({ message: 'Session not found' });
        res.json({ message: 'Deleted' });
    } catch (err) { next(err); }
};

const renameSession = async (req, res, next) => {
    try {
        const { title } = req.body;
        if (!title?.trim()) return res.status(400).json({ message: 'Title is required' });
        const session = await ChatSession.findOneAndUpdate(
            { _id: req.params.id, userId: req.user._id },
            { title: title.trim() },
            { new: true }
        ).select('-messages');
        if (!session) return res.status(404).json({ message: 'Session not found' });
        res.json(session);
    } catch (err) { next(err); }
};

const archiveSession = async (req, res, next) => {
    try {
        const archived = req.body.archived !== false;
        const session = await ChatSession.findOneAndUpdate(
            { _id: req.params.id, userId: req.user._id },
            { archived },
            { new: true }
        ).select('-messages');
        if (!session) return res.status(404).json({ message: 'Session not found' });
        res.json(session);
    } catch (err) { next(err); }
};

const exportSession = async (req, res, next) => {
    try {
        const format = req.query.format || 'json';
        const session = await ChatSession.findOne({ _id: req.params.id, userId: req.user._id })
            .populate('model_used', 'name');
        if (!session) return res.status(404).json({ message: 'Session not found' });

        if (format === 'txt') {
            const lines = [
                `Chat: ${session.title}`,
                `Mode: ${session.mode}`,
                `Date: ${session.createdAt.toISOString()}`,
                `Model: ${session.model_used?.name || 'unknown'}`,
                '',
                '─'.repeat(60),
                ''
            ];
            for (const msg of session.messages) {
                const role = msg.role === 'user' ? 'You' : 'Assistant';
                lines.push(`[${role}] ${new Date(msg.timestamp).toLocaleString()}`);
                lines.push(msg.content);
                lines.push('');
            }
            res.setHeader('Content-Type', 'text/plain; charset=utf-8');
            res.setHeader('Content-Disposition', `attachment; filename="${session.title.replace(/[^a-z0-9]/gi, '_')}.txt"`);
            return res.send(lines.join('\n'));
        }

        res.setHeader('Content-Type', 'application/json');
        res.setHeader('Content-Disposition', `attachment; filename="${session.title.replace(/[^a-z0-9]/gi, '_')}.json"`);
        res.json({
            id: session._id,
            title: session.title,
            mode: session.mode,
            model: session.model_used?.name,
            created_at: session.createdAt,
            updated_at: session.updatedAt,
            message_count: session.messages.length,
            messages: session.messages.map(m => ({
                role: m.role,
                content: m.content,
                timestamp: m.timestamp
            }))
        });
    } catch (err) { next(err); }
};

const compressSession = async (req, res, next) => {
    try {
        const session = await ChatSession.findOne({ _id: req.params.id, userId: req.user._id });
        if (!session) return res.status(404).json({ message: 'Session not found' });

        const result = await cCcompressSession(
            session,
            chat,
            req.user.tenantId,
            req.body.model_id || null
        );

        if (result.compressed) {
            await session.save();
        }

        res.json(result);
    } catch (err) { next(err); }
};

const getCompressionStats = async (req, res, next) => {
    try {
        const session = await ChatSession.findOne({ _id: req.params.id, userId: req.user._id });
        if (!session) return res.status(404).json({ message: 'Session not found' });
        res.json(getStats(session));
    } catch (err) { next(err); }
};

const buildContextMessages = async (session, content, tenantId, userId, activeEmbedModel, sourceFilter) => {
    if (session.mode === 'chat') {
        return session.messages.map(m => ({ role: m.role, content: m.content }));
    }

    if (session.mode === 'document') {
        const embeddings = await embed(tenantId, content, activeEmbedModel);
        const results = await query(tenantId, userId, embeddings[0], 6, sourceFilter);
        const chunks = results.documents[0] || [];

        if (chunks.length === 0) {
            return [
                { role: 'system', content: 'No document context available. Tell the user to upload and index documents first, then ask their question.' },
                { role: 'user', content }
            ];
        }

        const sourcesUsed = [...new Set((results.metadatas[0] || []).map(m => m?.source).filter(Boolean))];
        const contextHeader = sourcesUsed.length
            ? `You are a helpful assistant. Answer using the following context excerpts from: ${sourcesUsed.join(', ')}.`
            : 'You are a helpful assistant. Answer using the following context.';

        return [
            { role: 'system', content: `${contextHeader}\n\nContext:\n${chunks.join('\n\n---\n\n')}` },
            ...session.messages.map(m => ({ role: m.role, content: m.content }))
        ];
    }

    return session.messages.map(m => ({ role: m.role, content: m.content }));
};

const safeResultStr = (rows, maxChars = 3000) => {
    if (!rows?.length) return '(no rows returned)';
    const str = JSON.stringify(rows.slice(0, 30), null, 1);
    if (str.length <= maxChars) return str;
    const cut = str.slice(0, maxChars);
    const last = cut.lastIndexOf('\n },');
    return (last > 0 ? cut.slice(0, last + 3) : cut) + `\n... (truncated, ${rows.length} total rows)`;
};

const stripFences = (s) => s.replace(/```(?:sql|json|mongodb)?\s*/gi, '').replace(/```/g, '').trim();

const sanitizeMongoQuery = (queryObj, resolvedQ) => {
    try {
        if (!queryObj || queryObj.operation !== 'aggregate') return queryObj;

        const extractSearchTerm = (matchObj) => {
            if (!matchObj) return null;
            for (const [key, val] of Object.entries(matchObj)) {
                if (key === '$and' || key === '$or') continue;
                if (typeof val === 'string' && val.length > 0) return val;
                if (val && typeof val === 'object' && val.$regex) return val.$regex;
            }
            return null;
        };

        const fixMatchStage = (matchObj, collectionName) => {
            const term = extractSearchTerm(matchObj);
            if (!term) return matchObj;
            if (matchObj.name || matchObj.subject) return matchObj;
            const isCase = /case/i.test(collectionName || '');
            return { [isCase ? 'subject' : 'name']: { $regex: term, $options: 'i' } };
        };

        const matchAndSet = [], unionWiths = [];
        for (const stage of (queryObj.pipeline || [])) {
            if (stage.$match) matchAndSet.push({ $match: fixMatchStage(stage.$match, queryObj.collection) });
            else if (stage.$set) matchAndSet.push(stage);
            else if (stage.$unionWith) {
                const uw = stage.$unionWith;
                unionWiths.push({ $unionWith: { ...uw, pipeline: (uw.pipeline || []).map(s => s.$match ? { $match: fixMatchStage(s.$match, uw.coll) } : s) } });
            } else unionWiths.push(stage);
        }

        if (!matchAndSet.some(s => s.$match)) {
            const m = resolvedQ && resolvedQ.match(/"([^"]+)"|'([^']+)'/);
            const term = m ? (m[1] || m[2]) : null;
            if (term) {
                matchAndSet.unshift({ $match: { name: { $regex: term, $options: 'i' } } });
                matchAndSet.push({ $set: { source_collection: queryObj.collection } });
            }
        }

        return { ...queryObj, pipeline: [...matchAndSet, ...unionWiths] };
    } catch (_) { return queryObj; }
};

const resolveQuestion = async (content, history, tenantId, activeChatModel) => {
    if (!history || history.length < 2) return content;

    const hasFollowUpSignals = /\b(it|that|this|they|them|those|same|again|also|too|what is|what are|who are)\b/i.test(content)
        || content.trim().split(' ').length < 6;

    if (!hasFollowUpSignals) return content;

    try {
        const { content: resolved } = await chat(tenantId, [
            {
                role: 'system',
                content: `You are a query intent resolver for a database chat assistant.
Given conversation history and a new question, rewrite the question to be fully self-contained.
- Resolve pronouns (it, they, that, those) to their actual subjects from history
- If the previous query searched only one table but the user implies multiple tables, expand it
- If the user asks "what is X" or "who belongs to X", carry forward X from context
- Output ONLY the resolved question, nothing else. No explanation.`
            },
            ...history.slice(-6).map(m => ({ role: m.role, content: m.content })),
            { role: 'user', content: `Rewrite this as a fully standalone question: "${content}"` }
        ], activeChatModel, 1);

        return resolved.trim().replace(/^["']|["']$/g, '') || content;
    } catch (_) {
        return content;
    }
};

const handleDatabaseMode = async (content, tenantId, activeChatModel, activeEmbedModel, history = []) => {
    const tenant = await Tenant.findById(tenantId);
    const dbConfig = getDecryptedDbConfig(tenant);
    if (!dbConfig) throw new Error('No database configured for this session');
    const isMongo = dbConfig.type === 'mongodb';

    const resolvedQuestion = await resolveQuestion(content, history, tenantId, activeChatModel);

    let schemaText, relevantTables, totalIndexed;
    try {
        const retrieved = await retrieveRelevantSchema(tenantId, resolvedQuestion, activeEmbedModel, 12);
        schemaText = retrieved.schemaText;
        relevantTables = retrieved.tables;
        totalIndexed = retrieved.totalIndexed;
    } catch (err) {
        if (err.message.includes('not indexed') || err.message.includes('re-sync') || err.message.includes('Schema not')) {
            return `⚠️ **Schema not indexed yet.**\n\nGo to **Database Settings → Sync Schema** to enable database queries.\n\n*${err.message}*`;
        }
        throw err;
    }

    const similarPairs = await retrieveSimilarPairs(tenantId, resolvedQuestion, activeEmbedModel, 5);

    const relevantNote = totalIndexed > relevantTables.length
        ? `\n\n-- Using ${relevantTables.length} most relevant tables out of ${totalIndexed} total indexed`
        : '';

    const fewShotBlock = similarPairs.length > 0
        ? 'Examples of previously successful queries (use as style reference only — do not copy field names blindly):\n' +
        similarPairs.map(p => `-- Q: ${p.question}\n${p.sql}`).join('\n\n') + '\n\n'
        : '';

    let queryGenMessages;
    if (isMongo) {
        queryGenMessages = [
            {
                role: 'system',
                content: `You are a MongoDB expert. Output ONE JSON query object and NOTHING else — no explanation, no markdown.

Format: {"collection":"<n>","operation":"find|aggregate|countDocuments|distinct","filter":{},"pipeline":[],"options":{"limit":50}}

${fewShotBlock}RULES — these override any example above:

RULE 1 — FIELD MATCHING (most common mistake — read carefully):
When matching a value like a name, label, or identifier (e.g. "NIIT Team"):
- Match against the "name" field using regex: {"name": {"$regex": "VALUE", "$options": "i"}}
- For Case/Incident collections, also try "subject"
- NEVER use fields like "accountsource", "case_safe_id__c", "assigned_to_me__c" to match a name — these are metadata fields, not name fields
- "What is X" = find documents WHERE name matches X

RULE 2 — MULTI-COLLECTION (when question says "or", "from X or Y", "across", "any of"):
- Use aggregate with $unionWith for each collection
- Apply the SAME name regex filter in EVERY stage
- Add {"$set":{"source_collection":"<n>"}} in each stage
- The $match MUST come BEFORE $unionWith in the pipeline

CORRECT example for "what is NIIT Team regarding contact or case or account":
{"collection":"Account","operation":"aggregate","filter":{},"pipeline":[{"$match":{"name":{"$regex":"NIIT Team","$options":"i"}}},{"$set":{"source_collection":"Account"}},{"$unionWith":{"coll":"Contact","pipeline":[{"$match":{"name":{"$regex":"NIIT Team","$options":"i"}}},{"$set":{"source_collection":"Contact"}}]}},{"$unionWith":{"coll":"Case","pipeline":[{"$match":{"subject":{"$regex":"NIIT Team","$options":"i"}}},{"$set":{"source_collection":"Case"}}]}}],"options":{"limit":50}}

Relevant collections (${relevantTables.length} of ${totalIndexed} total):
${schemaText}${relevantNote}`
            },
            { role: 'user', content: resolvedQuestion }
        ];
    } else {
        queryGenMessages = [
            {
                role: 'system',
                content: `You are a ${dbConfig.type.toUpperCase()} expert. Output ONE valid SELECT statement and NOTHING else — no explanation, no markdown fences, no semicolon.

${fewShotBlock}RULES — these override any example above:

RULE 1 — FIELD MATCHING:
When matching a value like a name or identifier (e.g. "NIIT Team"):
- Match the "name" column: name ILIKE '%VALUE%'
- For tickets/cases also try: subject ILIKE '%VALUE%'
- NEVER guess custom columns for name matching

RULE 2 — MULTI-TABLE (when question says "or", "from X or Y", "across", "any", "all of"):
- Write UNION ALL, one SELECT per table
- Add a literal source_table column per SELECT

Relevant tables (${relevantTables.length} of ${totalIndexed} total):
${schemaText}${relevantNote}`
            },
            { role: 'user', content: resolvedQuestion }
        ];
    }

    const { content: rawQuery } = await chat(tenantId, queryGenMessages, activeChatModel, 2);
    let cleanQuery = stripFences(rawQuery);

    if (isMongo) {
        try {
            const parsed = JSON.parse(cleanQuery);
            cleanQuery = JSON.stringify(sanitizeMongoQuery(parsed, resolvedQuestion));
        } catch (_) { }
    }

    let queryData = [], execError = null;
    try {
        queryData = await executeQuery(tenant, cleanQuery);
    } catch (err) {
        execError = err.message;
    }

    if (execError) {
        const fixMessages = [
            { role: 'system', content: `Fix this ${isMongo ? 'MongoDB' : dbConfig.type.toUpperCase() + ' SQL'} query. Output ONLY the corrected query, nothing else.\nSchema:\n${schemaText}` },
            { role: 'user', content: `Question: ${resolvedQuestion}\nFailed query: ${cleanQuery}\nError: ${execError}\n\nFixed query:` }
        ];
        try {
            const { content: fixedRaw } = await chat(tenantId, fixMessages, activeChatModel, 1);
            const fixed = stripFences(fixedRaw);
            queryData = await executeQuery(tenant, fixed);
            execError = null;
            storeQueryPair(tenantId, resolvedQuestion, fixed, activeEmbedModel).catch(() => { });
            return buildResult(resolvedQuestion, fixed, queryData, isMongo, tenantId, activeChatModel, relevantTables, totalIndexed);
        } catch (retryErr) {
            return `**Generated Query:**\n\`\`\`${isMongo ? 'json' : 'sql'}\n${cleanQuery}\n\`\`\`\n\n**⚠ Execution Error:**\n${execError}\n\n**Auto-fix failed:** ${retryErr.message}\n\nTry rephrasing your question.`;
        }
    }

    const isQualityQuery = !isMongo || (() => {
        try {
            const str = JSON.stringify(JSON.parse(cleanQuery));
            return /"\$regex"/.test(str) && !/accountsource|case_safe_id__c|assigned_to_me__c/.test(str);
        } catch (_) { return false; }
    })();
    if (isQualityQuery) {
        storeQueryPair(tenantId, resolvedQuestion, cleanQuery, activeEmbedModel).catch(() => { });
    }

    return buildResult(resolvedQuestion, cleanQuery, queryData, isMongo, tenantId, activeChatModel, relevantTables, totalIndexed);
};

const buildResult = async (question, query, rows, isMongo, tenantId, modelId, usedTables = [], totalTables = 0) => {
    const rowCount = rows?.length || 0;
    const resultStr = safeResultStr(rows);
    const lang = isMongo ? 'json' : 'sql';
    const { content: summary } = await chat(tenantId, [
        {
            role: 'system',
            content: 'Answer the question based on query results. Be direct: state counts as numbers, use a short table for multiple rows, never repeat raw JSON. If results have a source_table or source_collection column, group and label results by it.'
        },
        { role: 'user', content: `Question: ${question}\n\nQuery: ${query}\n\nResults (${rowCount} row${rowCount !== 1 ? 's' : ''}):\n${resultStr}` }
    ], modelId, 2);
    const tableNote = totalTables > 0 ? `\n\n*Searched ${usedTables.length} of ${totalTables} indexed tables*` : '';
    return `**Query:**\n\`\`\`${lang}\n${query}\n\`\`\`\n\n**Answer:**\n${summary}${tableNote}`;
};

const sendMessage = async (req, res, next) => {
    try {
        const { content, chat_model_id, embedding_model_id, source_filter, use_mcp, selected_tools } = req.body;
        if (!content?.trim()) return res.status(400).json({ message: 'content is required' });

        const session = await ChatSession.findOne({ _id: req.params.id, userId: req.user._id });
        if (!session) return res.status(404).json({ message: 'Session not found' });

        const tenantId = req.user.tenantId;
        const userId = req.user._id;
        if (chat_model_id) session.model_used = chat_model_id;

        await autoCompressIfNeeded(session, chat, tenantId, chat_model_id || session.model_used);

        session.messages.push({ role: 'user', content });

        let aiResponse;
        try {
            if (session.mode === 'database') {
                const history = session.messages.slice(0, -1);
                aiResponse = await handleDatabaseMode(content, tenantId, chat_model_id || session.model_used, embedding_model_id, history);
            } else if (use_mcp) {
                const msgs = await buildContextMessages(session, content, tenantId, userId, embedding_model_id, source_filter || null);
                aiResponse = await runWithTools(
                    tenantId, msgs, aiService,
                    chat_model_id || session.model_used,
                    10,
                    Array.isArray(selected_tools) ? selected_tools : []
                );
            } else {
                const msgs = await buildContextMessages(session, content, tenantId, userId, embedding_model_id, source_filter || null);
                const result = await chat(tenantId, msgs, chat_model_id || session.model_used);
                aiResponse = result.content;
            }
        } catch (aiErr) {
            if (aiErr.isRateLimit || aiErr.statusCode === 429) {
                return res.status(429).json({ message: aiErr.message, isRateLimit: true });
            }
            throw aiErr;
        }

        session.messages.push({ role: 'assistant', content: aiResponse });
        if (!session.title || session.title === 'New Chat') session.title = content.slice(0, 60);
        await session.save();
        res.json({ message: aiResponse, session });
    } catch (err) { next(err); }
};

const streamMessage = async (req, res, next) => {
    const { content, chat_model_id, embedding_model_id, source_filter, use_mcp, selected_tools } = req.body;
    if (!content?.trim()) return res.status(400).json({ message: 'content is required' });

    let session;
    try {
        session = await ChatSession.findOne({ _id: req.params.id, userId: req.user._id });
        if (!session) return res.status(404).json({ message: 'Session not found' });
    } catch (err) { return next(err); }

    const tenantId = req.user.tenantId;
    const userId = req.user._id;
    if (chat_model_id) session.model_used = chat_model_id;

    await autoCompressIfNeeded(session, chat, tenantId, chat_model_id || session.model_used);

    const history = session.messages.slice(-10);
    session.messages.push({ role: 'user', content });

    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    res.flushHeaders();

    const sse = (event, data) => {
        try { res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`); } catch (_) { }
    };

    let fullContent = '';

    try {
        if (session.mode === 'database') {
            sse('status', { message: 'Analyzing question and schema…' });
            fullContent = await handleDatabaseMode(content, tenantId, chat_model_id || session.model_used, embedding_model_id, history);
            sse('chunk', { text: fullContent });

        } else if (use_mcp) {
            const toolCount = Array.isArray(selected_tools) && selected_tools.length > 0
                ? selected_tools.length
                : null;
            sse('status', {
                message: toolCount
                    ? `Running with ${toolCount} selected tool${toolCount > 1 ? 's' : ''}…`
                    : 'Running with MCP tools…'
            });
            const msgs = await buildContextMessages(session, content, tenantId, userId, embedding_model_id, source_filter || null);
            fullContent = await runWithTools(
                tenantId, msgs, aiService,
                chat_model_id || session.model_used,
                10,
                Array.isArray(selected_tools) ? selected_tools : []
            );
            sse('chunk', { text: fullContent });

        } else {
            if (session.mode === 'document') sse('status', { message: 'Searching document context…' });

            const msgs = await buildContextMessages(session, content, tenantId, userId, embedding_model_id, source_filter || null);
            sse('status', { message: 'Generating response…' });

            const { stream, model } = await chatStream(tenantId, msgs, chat_model_id || session.model_used);

            let promptTokens = 0, completionTokens = 0;
            for await (const chunk of stream) {
                const text = chunk.choices[0]?.delta?.content || '';
                if (text) { fullContent += text; sse('chunk', { text }); }
                if (chunk.usage) {
                    promptTokens = chunk.usage.prompt_tokens || 0;
                    completionTokens = chunk.usage.completion_tokens || 0;
                }
            }

            if (promptTokens || completionTokens) {
                sse('usage', { prompt_tokens: promptTokens, completion_tokens: completionTokens, total: promptTokens + completionTokens, model: model.name });
            }
        }

        session.messages.push({ role: 'assistant', content: fullContent });
        if (!session.title || session.title === 'New Chat') session.title = content.slice(0, 60);
        await session.save();

        sse('done', {
            session: { _id: session._id, title: session.title, updatedAt: session.updatedAt },
            messages: session.messages
        });
        res.end();

    } catch (err) {
        if (err.isRateLimit || err.statusCode === 429) {
            sse('error', { message: err.message, isRateLimit: true, retryAfter: 60 });
        } else {
            sse('error', { message: err.message || 'An error occurred' });
        }
        try { await session.save(); } catch (_) { }
        res.end();
    }
};

export {
    getSessions, createSession, getSession, deleteSession,
    renameSession, archiveSession, exportSession,
    compressSession, getCompressionStats,
    sendMessage, streamMessage
};
