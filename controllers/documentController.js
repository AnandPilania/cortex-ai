import { PDFParse } from 'pdf-parse';
import mammoth from 'mammoth';
import { v4 as uuidv4 } from 'uuid';
import { embed } from '../services/aiService.js';
import { deleteDocumentsBySource, listUserDocuments, addDocuments } from '../services/chromaService.js';

const chunkText = (text, chunkSize = 1000, overlap = 200) => {
    const chunks = [];
    let start = 0;
    while (start < text.length) {
        chunks.push(text.slice(start, Math.min(start + chunkSize, text.length)));
        start += chunkSize - overlap;
    }
    return chunks.filter(c => c.trim().length > 0);
};

const extractText = async (buffer, mimetype, originalname) => {
    if (mimetype === 'application/pdf') return (await (new PDFParse(new Uint8Array(buffer))).getText()).text;
    if (mimetype === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' || originalname.endsWith('.docx')) {
        return (await mammoth.extractRawText({ buffer })).value;
    }
    return buffer.toString('utf-8');
};

const uploadDocument = async (req, res, next) => {
    try {
        if (!req.file) return res.status(400).json({ message: 'No file uploaded' });
        const embeddingModelId = req.body.embedding_model_id || null;
        const text = await extractText(req.file.buffer, req.file.mimetype, req.file.originalname);
        const chunks = chunkText(text);
        if (chunks.length === 0) return res.status(400).json({ message: 'No text could be extracted from this file' });

        const embeddings = await embed(req.user.tenantId, chunks, embeddingModelId);
        const ids = chunks.map(() => uuidv4());
        const metadatas = chunks.map((_, i) => ({
            source: req.file.originalname,
            chunk: i,
            tenantId: req.user.tenantId.toString(),
            userId: req.user._id.toString()
        }));

        await addDocuments(req.user.tenantId, req.user._id, chunks, embeddings, ids, metadatas);
        res.json({ message: `Indexed ${chunks.length} chunks from ${req.file.originalname}`, chunks: chunks.length, source: req.file.originalname });
    } catch (err) {
        next(err);
    }
};

const listDocuments = async (req, res, next) => {
    try {
        const docs = await listUserDocuments(req.user.tenantId, req.user._id);
        res.json(docs);
    } catch (err) {
        next(err);
    }
};

const deleteDocument = async (req, res, next) => {
    try {
        const source = decodeURIComponent(req.params.source);
        const deleted = await deleteDocumentsBySource(req.user.tenantId, req.user._id, source);
        res.json({ message: `Removed ${deleted} chunks for ${source}` });
    } catch (err) {
        next(err);
    }
};

export { uploadDocument, listDocuments, deleteDocument };
