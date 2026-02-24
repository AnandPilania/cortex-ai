import mongoose from 'mongoose';

const tenantSchema = new mongoose.Schema({
    name: { type: String, required: true, unique: true },
    status: { type: String, enum: ['active', 'suspended'], default: 'active' },
    database_config: {
        type: { type: String, enum: ['postgres', 'mysql', 'mongodb'] },
        host: String,
        port: String,
        database_name: String,
        username: String,
        password: String
    },
    email_config: {
        imap_host: String,
        imap_port: Number,
        smtp_host: String,
        smtp_port: Number,
        email_address: String,
        email_password: String
    },
    allowed_models: [{ type: mongoose.Schema.Types.ObjectId, ref: 'AiInstance' }],
    default_chat_model: { type: mongoose.Schema.Types.ObjectId, ref: 'AiInstance' },
    default_embedding_model: { type: mongoose.Schema.Types.ObjectId, ref: 'AiInstance' }
}, { timestamps: true });

export default mongoose.model('Tenant', tenantSchema);
