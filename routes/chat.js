import express from 'express';
import { authenticate } from '../middleware/auth.js';
import {
    getSessions, createSession, getSession, deleteSession,
    renameSession, archiveSession, exportSession,
    compressSession, getCompressionStats,
    sendMessage, streamMessage
} from '../controllers/chatController.js';

const router = express.Router();
router.use(authenticate);

router.get('/sessions', getSessions);
router.post('/sessions', createSession);
router.get('/sessions/:id', getSession);
router.delete('/sessions/:id', deleteSession);
router.patch('/sessions/:id/rename', renameSession);
router.patch('/sessions/:id/archive', archiveSession);
router.get('/sessions/:id/export', exportSession);
router.post('/sessions/:id/message', sendMessage);
router.post('/sessions/:id/stream', streamMessage);

router.post('/sessions/:id/compress', compressSession);
router.get('/sessions/:id/compression-stats', getCompressionStats);

export default router;
