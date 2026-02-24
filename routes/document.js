import express from 'express';
import multer from 'multer';
import { authenticate } from '../middleware/auth.js';
import { uploadDocument, listDocuments, deleteDocument } from '../controllers/documentController.js';

const storage = multer.memoryStorage();
const upload = multer({ storage, limits: { fileSize: 20 * 1024 * 1024 } });

const router = express.Router();
router.use(authenticate);

router.post('/upload', upload.single('file'), uploadDocument);
router.get('/', listDocuments);
router.delete('/:source', deleteDocument);

export default router;
