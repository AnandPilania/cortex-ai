import mongoose from 'mongoose';

const mcpServerSchema = new mongoose.Schema({
    tenantId: { type: mongoose.Schema.Types.ObjectId, ref: 'Tenant', required: true },
    name: { type: String, required: true },
    description: { type: String, default: '' },
    transport: { type: String, enum: ['stdio', 'sse'], required: true },

    command: { type: String },
    args: [{ type: String }],
    env: { type: Map, of: String, default: {} },

    url: { type: String },

    enabled: { type: Boolean, default: true },
    tools: [{
        name: String,
        description: String,
        inputSchema: mongoose.Schema.Types.Mixed
    }],
    last_connected: { type: Date },
    last_error: { type: String }
}, { timestamps: true });

mcpServerSchema.index({ tenantId: 1, enabled: 1 });

export default mongoose.model('McpServer', mcpServerSchema);
