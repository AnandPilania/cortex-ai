import logger from '../config/logger.js';

const TOKEN_COMPRESSION_THRESHOLD = 8000;
const KEEP_RECENT = 10;
const MIN_TO_COMPRESS = 10;

const estimateTokens = (messages) =>
    messages.reduce((sum, m) => sum + Math.ceil((m.content || '').length / 4), 0);

const buildCompressionPrompt = (messages, mode) => {
    const transcript = messages
        .map(m => `${m.role.toUpperCase()}: ${m.content}`)
        .join('\n\n');

    const modeInstructions = {
        database: `Pay special attention to:
- Database schema details and table/field names mentioned
- Query patterns that worked or failed
- Data relationships discovered
- Filter values and business logic uncovered`,
        document: `Pay special attention to:
- Document sources referenced and key excerpts
- Facts and data points established from documents
- Questions that were answered vs still open`,
        chat: `Pay special attention to:
- User goals and preferences established
- Decisions made or conclusions reached
- Any tasks in progress or follow-ups needed`
    };

    return `You are summarizing a conversation to compress it for context window efficiency.

Create a STRUCTURED SUMMARY of the conversation below. The summary will replace the compressed messages and must preserve all information needed to continue the conversation seamlessly.

Format your summary as:
## Conversation Summary
**Context:** [1-2 sentences about what this conversation is about]

**Key Facts Established:**
- [bullet list of important facts, names, values, decisions]

**What Was Done:**
- [bullet list of actions taken, queries run, documents reviewed]

**Current State:**
- [what the user is currently trying to accomplish]
- [any open questions or in-progress tasks]

${modeInstructions[mode] || modeInstructions.chat}

Keep it concise but complete. Do not lose any specific values, names, or numbers — these are critical for continuity.

---
CONVERSATION TO SUMMARIZE:
${transcript}`;
};

const compressSession = async (session, openaiChat, tenantId, modelId = null) => {
    const existingSummaries = session.messages.filter(m => m.isCompressed === true);
    const nonSummaryMessages = session.messages.filter(m => !m.isCompressed);
    const nonSystemMessages = nonSummaryMessages.filter(m => m.role !== 'system');

    if (nonSystemMessages.length < MIN_TO_COMPRESS + KEEP_RECENT) {
        return { compressed: false, reason: 'Not enough messages to compress' };
    }

    const toCompress = nonSystemMessages.slice(0, -KEEP_RECENT);
    const toKeep = nonSystemMessages.slice(-KEEP_RECENT);

    if (toCompress.length < MIN_TO_COMPRESS) {
        return { compressed: false, reason: 'Not enough old messages to justify compression' };
    }

    logger.info(`[Compression] Compressing ${toCompress.length} messages for session ${session._id}`);

    const allToCompress = existingSummaries.length > 0
        ? [...existingSummaries.map(s => ({ role: 'system', content: s.content })), ...toCompress]
        : toCompress;

    const prompt = buildCompressionPrompt(allToCompress, session.mode);
    const { content: summary } = await openaiChat(tenantId, [
        { role: 'user', content: prompt }
    ], modelId, 2);

    const tokensBefore = estimateTokens(session.messages);

    const compressedMessages = [
        {
            role: 'system',
            content: `## Conversation Summary\n*(Auto-compressed — ${toCompress.length} earlier messages summarized)*\n\n${summary}`,
            isCompressed: true,
            timestamp: new Date()
        },
        ...toKeep.map(m => ({
            role: m.role,
            content: m.content,
            isCompressed: false,
            timestamp: m.timestamp || new Date()
        }))
    ];

    session.messages = compressedMessages;
    session.markModified('messages');

    session.compression.isCompressed = true;
    session.compression.compressionCount = (session.compression.compressionCount || 0) + 1;
    session.compression.lastCompressedAt = new Date();
    session.markModified('compression');

    const tokensAfter = estimateTokens(compressedMessages);
    const savedMessages = allToCompress.length;

    logger.info(`[Compression] Done — ${savedMessages} messages → 1 summary. Tokens: ~${tokensBefore} → ~${tokensAfter}`);

    return {
        compressed: true,
        savedMessages,
        tokensBefore,
        tokensAfter,
        compressionCount: session.compression.compressionCount,
        summary
    };
};

const shouldCompress = (session) => {
    const estimatedTokens = estimateTokens(session.messages || []);
    return estimatedTokens >= TOKEN_COMPRESSION_THRESHOLD;
};

const autoCompressIfNeeded = async (session, openaiChat, tenantId, modelId = null) => {
    if (!shouldCompress(session)) return false;

    try {
        const result = await compressSession(session, openaiChat, tenantId, modelId);
        if (result.compressed) {
            await session.save();
            logger.info(
                `[Compression] Auto-compressed session ${session._id}: ` +
                `saved ${result.savedMessages} messages, tokens ${result.tokensBefore} → ${result.tokensAfter}`
            );
            return true;
        }
    } catch (err) {
        logger.error(`[Compression] Auto-compress failed for ${session._id}: ${err.message}`);
    }
    return false;
};

const getStats = (session) => {
    const messages = session.messages || [];
    const hasSummary = messages.some(m => m.isCompressed === true);
    const nonSystemCount = messages.filter(m => m.role !== 'system' && !m.isCompressed).length;
    const estimatedTokens = estimateTokens(messages);
    const tokenThreshold = TOKEN_COMPRESSION_THRESHOLD;
    const tokensUntilCompress = Math.max(0, tokenThreshold - estimatedTokens);

    return {
        messageCount: messages.length,
        nonSystemCount,
        estimatedTokens,
        tokenThreshold,
        tokensUntilCompress,
        isCompressed: hasSummary,
        compressionCount: session.compression?.compressionCount || 0,
        lastCompressedAt: session.compression?.lastCompressedAt || null,
        willCompressAtTokens: tokenThreshold,
        shouldCompress: estimatedTokens >= tokenThreshold
    };
};

export {
    compressSession,
    autoCompressIfNeeded,
    shouldCompress,
    getStats,
    TOKEN_COMPRESSION_THRESHOLD,
    KEEP_RECENT
};
