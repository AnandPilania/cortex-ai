import 'dotenv/config'
import express from 'express';
import path from 'path';
import fs from 'fs';
import cors from 'cors';
import helmet from 'helmet';
import morgan from 'morgan';
import rateLimit from 'express-rate-limit';
import connectDB from './config/db.js';
import logger from './config/logger.js';
import authRoutes from './routes/auth.js';
import adminRoutes from './routes/admin.js';
import tenantRoutes from './routes/tenant.js';
import chatRoutes from './routes/chat.js';
import documentRoutes from './routes/document.js';
import emailRoutes from './routes/email.js';
import mcpRoutes from './routes/mcp.js';
import errorHandler from './middleware/errorHandler.js';
import startEmailScheduler from './services/emailScheduler.js';
import { disconnectAll } from './services/mcpService.js';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const app = express();
const isProd = process.env.NODE_ENV === 'production';
const DIST = path.join(__dirname, 'dist');

app.use(helmet({
    contentSecurityPolicy: false,
}));
app.use(cors({
    origin: process.env.CLIENT_URL || (isProd ? true : 'http://localhost:5173'),
    credentials: true,
}));
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true }));
app.use(morgan('combined', { stream: { write: msg => logger.info(msg.trim()) } }));

app.set('trust proxy', 1);
const limiter = rateLimit({
    windowMs: 1 * 60 * 1000,
    max: 100,
    message: {
        status: 429,
        error: "You're sending messages too fast. Please wait a moment."
    },
    standardHeaders: true,
    legacyHeaders: false
});
app.use('/api', limiter);

app.use('/api/auth', authRoutes);
app.use('/api/admin', adminRoutes);
app.use('/api/tenant', tenantRoutes);
app.use('/api/chat', chatRoutes);
app.use('/api/documents', documentRoutes);
app.use('/api/email', emailRoutes);
app.use('/api/mcp', mcpRoutes);

app.use(errorHandler);

if (isProd && fs.existsSync(DIST)) {
    app.use(express.static(DIST));

    app.get('/{*path}', (req, res, next) => {
        if (req.path.startsWith('/api')) return next();
        res.sendFile(path.join(DIST, 'index.html'));
    });

    logger.info(`[cortex] Serving built frontend from ${DIST}`);
} else if (!isProd) {
    app.use((req, res, next) => {
        if (req.path.startsWith('/api')) return next();
        const devUrl = `http://localhost:5173${req.url}`;
        res.redirect(devUrl);
    });
} else {
    app.get('/{*path}', (req, res, next) => {
        if (req.path.startsWith('/api')) return next();
        res.status(503).send(
            `<h1>Frontend not built</h1>` +
            `<p>Run <code>npm run build</code> first, or use <code>npx aicortexx</code> which builds automatically.</p>`
        );
    });
    logger.warn('[cortex] No dist/ folder found. Run "npm run build" to build the frontend.');
}

const PORT = parseInt(process.env.PORT || '5000', 10);

async function bootstrapAdmin() {
    const email = process.env.ADMIN_EMAIL;
    const password = process.env.ADMIN_PASSWORD;
    if (!email || !password) return;

    try {
        const User = (await import('./models/User.js')).default;
        const existing = await User.findOne({ email: email.toLowerCase() });
        if (existing) return;

        await User.create({
            email: email.toLowerCase(),
            password: password,
            name: 'Admin',
            role: 'platform_admin',
            is_active: true,
        });
        logger.info(`[cortex] Created initial admin: ${email}`);
    } catch (err) {
        logger.warn(`[cortex] Could not create initial admin: ${err.message}`);
    }
}

async function startApp() {
    try {
        await connectDB();
        await bootstrapAdmin();

        const server = app.listen(PORT, () => {
            logger.info(`[cortex] Server running on http://localhost:${PORT} (${isProd ? 'production' : 'development'})`);
            startEmailScheduler();
        });

        const shutdown = () => {
            logger.info('[cortex] Shutting down...');
            disconnectAll();
            server.close(() => {
                logger.info('[cortex] Server closed.');
                process.exit(0);
            });
        };

        process.on('SIGTERM', shutdown);
        process.on('SIGINT', shutdown);
    } catch (error) {
        logger.error(`[cortex] Fatal startup error: ${error.message}`);
        process.exit(1);
    }
};

startApp();
