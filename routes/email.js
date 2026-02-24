import express from 'express';
import { authenticate } from '../middleware/auth.js';
import { getEmailLogs, getEmailConfig, testEmailConfig, generateDraft, sendEmail, processInbox } from '../controllers/emailController.js';

const router = express.Router();

router.use(authenticate);

router.get('/logs', getEmailLogs);
router.get('/config', getEmailConfig);
router.post('/config/test', testEmailConfig);
router.post('/draft', generateDraft);
router.post('/send', sendEmail);
router.post('/process-inbox', processInbox);

export default router;
