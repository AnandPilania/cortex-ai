import nodemailer from 'nodemailer';
import { ImapFlow } from 'imapflow';
import Tenant from '../models/Tenant.js';
import EmailLog from '../models/EmailLog.js';
import { chat } from '../services/aiService.js';
import { decrypt } from '../utils/encryption.js';
import logger from '../config/logger.js';

const decryptEmailConfig = (tenant) => {
    const cfg = tenant?.email_config;
    if (!cfg?.email_address || !cfg?.smtp_host || !cfg?.imap_host) return null;
    return {
        imap_host: decrypt(cfg.imap_host),
        imap_port: Number(cfg.imap_port) || 993,
        smtp_host: decrypt(cfg.smtp_host),
        smtp_port: Number(cfg.smtp_port) || 587,
        email_address: decrypt(cfg.email_address),
        email_password: decrypt(cfg.email_password)
    };
};

const makeSmtp = (cfg) => nodemailer.createTransport({
    host: cfg.smtp_host,
    port: cfg.smtp_port,
    secure: cfg.smtp_port === 465,
    auth: { user: cfg.email_address, pass: cfg.email_password },
    tls: { rejectUnauthorized: false }
});

const makeImap = (cfg) => new ImapFlow({
    host: cfg.imap_host,
    port: cfg.imap_port,
    secure: cfg.imap_port === 993,
    auth: { user: cfg.email_address, pass: cfg.email_password },
    logger: false,
    tls: { rejectUnauthorized: false }
});

const getEmailLogs = async (req, res, next) => {
    try {
        const { direction, page = 1, limit = 30 } = req.query;
        const filter = { tenantId: req.user.tenantId };
        if (!['tenant_admin', 'platform_admin'].includes(req.user.role)) {
            filter.userId = req.user._id;
        }
        if (direction) filter.direction = direction;
        const skip = (parseInt(page) - 1) * parseInt(limit);
        const [logs, total] = await Promise.all([
            EmailLog.find(filter).sort({ createdAt: -1 }).skip(skip).limit(parseInt(limit)).populate('userId', 'name email'),
            EmailLog.countDocuments(filter)
        ]);
        res.json({ logs, total, page: parseInt(page) });
    } catch (err) {
        next(err);
    }
};

const getEmailConfig = async (req, res, next) => {
    try {
        const tenant = await Tenant.findById(req.user.tenantId);
        const cfg = tenant?.email_config;
        const isConfigured = !!(cfg?.email_address && cfg?.smtp_host && cfg?.imap_host);
        res.json({
            isConfigured,
            email_address: isConfigured ? decrypt(cfg.email_address) : null,
            imap_port: cfg?.imap_port || null,
            smtp_port: cfg?.smtp_port || null
        });
    } catch (err) {
        next(err);
    }
};

const testEmailConfig = async (req, res, next) => {
    try {
        const tenant = await Tenant.findById(req.user.tenantId);
        const cfg = decryptEmailConfig(tenant);
        if (!cfg) return res.status(400).json({ message: 'Email not configured' });

        const results = { smtp: false, imap: false, errors: {} };

        await makeSmtp(cfg).verify().then(() => { results.smtp = true; }).catch(e => { results.errors.smtp = e.message; });

        const imapClient = makeImap(cfg);
        await imapClient.connect().then(async () => { await imapClient.logout(); results.imap = true; }).catch(e => { results.errors.imap = e.message; });

        res.json(results);
    } catch (err) {
        next(err);
    }
};

const generateDraft = async (req, res, next) => {
    try {
        const { prompt, to, subject, context } = req.body;
        if (!prompt) return res.status(400).json({ message: 'prompt is required' });
        const systemContent = context
            ? `You are a professional email writer. Context: ${context}\n\nGenerate only the email body.`
            : 'You are a professional email writer. Generate only the email body. Keep it professional and concise.';
        const result = await chat(req.user.tenantId, [
            { role: 'system', content: systemContent },
            { role: 'user', content: prompt }
        ]);
        res.json({ draft: result.content, to, subject });
    } catch (err) {
        next(err);
    }
};

const sendEmail = async (req, res, next) => {
    try {
        const { to, subject, body, cc, bcc, replyTo } = req.body;
        if (!to || !subject || !body) return res.status(400).json({ message: 'to, subject, body required' });

        const tenant = await Tenant.findById(req.user.tenantId);
        const cfg = decryptEmailConfig(tenant);
        if (!cfg) return res.status(400).json({ message: 'Email not configured for this tenant' });

        const mailOptions = { from: cfg.email_address, to, subject, text: body };
        if (cc) mailOptions.cc = cc;
        if (bcc) mailOptions.bcc = bcc;
        if (replyTo) mailOptions.replyTo = replyTo;

        await makeSmtp(cfg).sendMail(mailOptions);

        await EmailLog.create({
            tenantId: req.user.tenantId,
            userId: req.user._id,
            direction: 'outbound',
            from: cfg.email_address,
            to, subject, body,
            status: 'sent'
        });

        res.json({ message: 'Email sent successfully' });
    } catch (err) {
        logger.error(`sendEmail: ${err.message}`);
        next(err);
    }
};

const fetchAndAnalyzeInbox = async (tenantId, callingUserId) => {
    const tenant = await Tenant.findById(tenantId);
    const cfg = decryptEmailConfig(tenant);
    if (!cfg) throw new Error('Email not configured for this tenant');

    const imapClient = makeImap(cfg);
    await imapClient.connect();

    const lock = await imapClient.getMailboxLock('INBOX');
    const rawEmails = [];

    try {
        for await (const msg of imapClient.fetch({ seen: false, limit: 20 }, { uid: true, envelope: true })) {
            rawEmails.push({ uid: msg.uid, from: msg.envelope?.from?.[0]?.address || 'unknown', subject: msg.envelope?.subject || '(no subject)' });
            if (rawEmails.length >= 20) break;
        }

        for (const raw of rawEmails) {
            for await (const msg of imapClient.fetch(String(raw.uid), { bodyParts: ['TEXT'] })) {
                const textPart = msg.bodyParts?.get('TEXT');
                raw.body = textPart ? textPart.toString().slice(0, 3000) : '';
            }
        }
    } finally {
        lock.release();
    }

    await imapClient.logout();

    const results = [];
    for (const email of rawEmails) {
        const existing = await EmailLog.findOne({ tenantId, 'analysis.uid': email.uid });
        if (existing) { results.push(existing); continue; }

        let analysis = { uid: email.uid };
        try {
            const aiResult = await chat(tenantId, [
                { role: 'system', content: 'You are an email triage assistant. Return ONLY a valid JSON object with keys: category (support/invoice/spam/inquiry/other), priority (high/medium/low), summary (max 100 chars), sentiment (positive/neutral/negative), suggested_action (create_ticket/forward_to_sales/ignore/reply). No markdown, no preamble.' },
                { role: 'user', content: `From: ${email.from}\nSubject: ${email.subject}\n\n${email.body || ''}` }
            ]);
            const parsed = JSON.parse(aiResult.content.replace(/```json|```/g, '').trim());
            analysis = { ...parsed, uid: email.uid };
        } catch (e) {
            analysis.summary = 'Could not parse AI analysis';
        }

        const log = await EmailLog.create({
            tenantId,
            userId: callingUserId,
            direction: 'inbound',
            from: email.from,
            subject: email.subject,
            body: email.body,
            analysis,
            status: 'processed'
        });
        results.push(log);
    }

    return results;
};

const processInbox = async (req, res, next) => {
    try {
        const emails = await fetchAndAnalyzeInbox(req.user.tenantId, req.user._id);
        res.json({ processed: emails.length, emails });
    } catch (err) {
        logger.error(`processInbox: ${err.message}`);
        next(err);
    }
};

export { getEmailLogs, getEmailConfig, testEmailConfig, generateDraft, sendEmail, processInbox, fetchAndAnalyzeInbox };
