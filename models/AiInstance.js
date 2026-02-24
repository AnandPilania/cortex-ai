import mongoose from 'mongoose';

const aiInstanceSchema = new mongoose.Schema({
    name: { type: String, required: true },
    provider: {
        type: String,
        enum: ['azure', 'ollama', 'anthropic', 'openai', 'gemini'],
        required: true,
        default: 'azure'
    },
    instance_url: { type: String, required: true },
    deployment_name: { type: String, default: '' },
    api_key: { type: String, default: '' },
    model_family: { type: String, required: true },
    model_type: { type: String, enum: ['chat', 'embeddings'], required: true },
    context_window: { type: Number, default: null },
    price_per_1k_prompt: { type: Number, default: 0 },
    price_per_1k_completion: { type: Number, default: 0 },
    is_active: { type: Boolean, default: true }
}, { timestamps: true });

export default mongoose.model('AiInstance', aiInstanceSchema);
