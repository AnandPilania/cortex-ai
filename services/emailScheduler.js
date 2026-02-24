import cron from 'node-cron';
import Tenant from '../models/Tenant.js';
import { fetchAndAnalyzeInbox } from '../controllers/emailController.js';
import logger from '../config/logger.js';

export default () => {
    cron.schedule('*/10 * * * *', async () => {
        logger.info('Email scheduler: starting inbox sweep');
        try {
            const tenants = await Tenant.find({ status: 'active', 'email_config.email_address': { $exists: true } });
            for (const tenant of tenants) {
                try {
                    const emails = await fetchAndAnalyzeInbox(tenant._id, null);
                    if (emails.length > 0) logger.info(`Email scheduler: processed ${emails.length} emails for tenant ${tenant.name}`);
                } catch (err) {
                    logger.warn(`Email scheduler: failed for tenant ${tenant.name}: ${err.message}`);
                }
            }
        } catch (err) {
            logger.error(`Email scheduler: error: ${err.message}`);
        }
    });
    logger.info('Email scheduler started (every 10 minutes)');
};
