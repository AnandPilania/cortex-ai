import mongoose from 'mongoose';

const emailLogSchema = new mongoose.Schema({
    tenantId: { type: mongoose.Schema.Types.ObjectId, ref: 'Tenant', required: true },
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    direction: { type: String, enum: ['inbound', 'outbound'], required: true },
    from: String,
    to: String,
    subject: String,
    body: String,
    analysis: {
        uid: Number,
        category: String,
        priority: String,
        summary: String,
        sentiment: String,
        suggested_action: String
    },
    status: { type: String, enum: ['pending', 'processed', 'sent', 'failed'], default: 'pending' }
}, { timestamps: true });

emailLogSchema.index({ tenantId: 1 });
emailLogSchema.index({ tenantId: 1, userId: 1 });

export default mongoose.model('EmailLog', emailLogSchema);
