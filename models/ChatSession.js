import mongoose from 'mongoose';

const messageSchema = new mongoose.Schema({
    role: { type: String, enum: ['user', 'assistant', 'system'], required: true },
    content: { type: String, required: true },
    isCompressed: { type: Boolean, default: false },
    timestamp: { type: Date, default: Date.now }
});

const chatSessionSchema = new mongoose.Schema({
    tenantId: { type: mongoose.Schema.Types.ObjectId, ref: 'Tenant', required: true },
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    title: { type: String, default: 'New Chat' },
    model_used: { type: mongoose.Schema.Types.ObjectId, ref: 'AiInstance' },
    mode: { type: String, enum: ['chat', 'database', 'document'], default: 'chat' },
    archived: { type: Boolean, default: false },
    messages: [messageSchema],
    compression: {
        isCompressed: { type: Boolean, default: false },
        compressionCount: { type: Number, default: 0 },
        lastCompressedAt: { type: Date }
    }
}, { timestamps: true });

chatSessionSchema.index({ tenantId: 1, userId: 1, archived: 1 });

export default mongoose.model('ChatSession', chatSessionSchema);
