import { useState, useEffect } from 'react';
import { Button, Input, Select, Card, CardContent, Badge, Modal, FormField, Spinner } from '../../components/ui';
import { useToast } from '../../hooks/useToast';
import { ToastContainer } from '../../components/ui';
import api from '../../lib/api';
import { Plus } from 'lucide-react';

const PROVIDERS = [
    { value: 'azure', label: '☁️ Azure OpenAI' },
    { value: 'ollama', label: '🦙 Ollama (local)' },
    { value: 'anthropic', label: '🤖 Anthropic Claude' },
    { value: 'openai', label: '🟢 OpenAI' },
    { value: 'gemini', label: '💎 Gemini' },
];

const PROVIDER_MODEL_FAMILIES = {
    azure: ['gpt-4', 'gpt-35-turbo', 'embedding-ada'],
    ollama: ['llama3.2', 'llama3.1', 'mistral', 'gemma3', 'qwen2.5', 'nomic-embed-text', 'mxbai-embed-large', 'custom'],
};

const PROVIDER_BADGE_COLOR = {
    azure: 'bg-blue-500/10 text-blue-400 border-blue-500/20',
    ollama: 'bg-green-500/10 text-green-400 border-green-500/20',
};

const emptyForm = {
    provider: 'azure',
    name: '',
    instance_url: '',
    deployment_name: '',
    api_key: '',
    model_family: '',
    model_type: '',
    context_window: '',
    price_per_1k_prompt: 0,
    price_per_1k_completion: 0,
};

const OLLAMA_DEFAULT_URL = 'http://localhost:11434';

export default function AdminAiInstances() {
    const [instances, setInstances] = useState([]);
    const [loading, setLoading] = useState(true);
    const [modal, setModal] = useState(null);
    const [form, setForm] = useState(emptyForm);
    const [saving, setSaving] = useState(false);
    const { toast, toasts, dismiss } = useToast();

    const load = () =>
        api
            .get('/admin/ai-instances')
            .then((r) => setInstances(r.data))
            .finally(() => setLoading(false));

    useEffect(() => {
        load();
    }, []);

    const openCreate = () => {
        setForm(emptyForm);
        setModal('create');
    };

    const openEdit = (inst) => {
        setForm({ ...inst, api_key: '' });
        setModal({ type: 'edit', id: inst._id });
    };

    const setVal = (key, value) => setForm((p) => ({ ...p, [key]: value }));

    const field = (key) => ({
        value: form[key] ?? '',
        onChange: (e) => setVal(key, e.target.value),
    });

    const handleProviderChange = (provider) => {
        setForm((p) => ({
            ...p,
            provider,
            deployment_name: '',
            api_key: '',
            model_family: '',
            instance_url: provider === 'ollama' ? OLLAMA_DEFAULT_URL : '',
        }));
    };

    const isAzure = form.provider === 'azure';
    const isOllama = form.provider === 'ollama';

    const handleSave = async () => {
        setSaving(true);
        try {
            const payload = {
                ...form,
                context_window: form.context_window ? Number(form.context_window) : null,
            };
            if (isOllama && !payload.api_key) delete payload.api_key;

            if (modal === 'create') {
                await api.post('/admin/ai-instances', payload);
                toast({ title: 'Instance created' });
            } else {
                if (!payload.api_key) delete payload.api_key;
                await api.put(`/admin/ai-instances/${modal.id}`, payload);
                toast({ title: 'Instance updated' });
            }
            setModal(null);
            load();
        } catch (err) {
            toast({ title: 'Error', description: err.response?.data?.message, variant: 'destructive' });
        } finally {
            setSaving(false);
        }
    };

    const handleDelete = async (id) => {
        if (!confirm('Delete this AI instance?')) return;
        await api.delete(`/admin/ai-instances/${id}`);
        toast({ title: 'Deleted' });
        load();
    };

    const providerLabel = (p) => PROVIDERS.find((x) => x.value === p)?.label ?? p;

    if (loading)
        return (
            <div className="flex h-full items-center justify-center">
                <Spinner className="text-primary h-6 w-6" />
            </div>
        );

    return (
        <div className="space-y-5 p-6">
            <div className="flex items-center justify-between">
                <div>
                    <h1 className="font-display text-2xl font-bold">AI Instances</h1>
                    <p className="text-muted-foreground mt-0.5 text-sm">Manage AI model deployments across providers</p>
                </div>
                <Button onClick={openCreate}>
                    <Plus className="h-4 w-4" />
                    Add Instance
                </Button>
            </div>

            <div className="space-y-3">
                {instances.map((inst) => (
                    <Card key={inst._id}>
                        <CardContent className="p-4">
                            <div className="flex items-start justify-between gap-4">
                                <div className="min-w-0 flex-1">
                                    <div className="mb-1.5 flex flex-wrap items-center gap-2">
                                        <span className="text-sm font-medium">{inst.name}</span>
                                        <Badge variant={inst.is_active ? 'default' : 'secondary'}>
                                            {inst.is_active ? 'Active' : 'Inactive'}
                                        </Badge>
                                        <Badge variant="outline">{inst.model_type}</Badge>
                                        {inst.provider && (
                                            <span
                                                className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-medium ${PROVIDER_BADGE_COLOR[inst.provider] ?? 'bg-secondary text-muted-foreground border-border'}`}
                                            >
                                                {providerLabel(inst.provider)}
                                            </span>
                                        )}
                                    </div>
                                    <p className="text-muted-foreground truncate font-mono text-xs">
                                        {inst.instance_url}
                                    </p>
                                    <p className="text-muted-foreground mt-1 text-xs">
                                        {inst.deployment_name && <>{inst.deployment_name} · </>}
                                        {inst.model_family} · {inst.context_window?.toLocaleString()} ctx
                                        {inst.price_per_1k_prompt > 0 && (
                                            <>
                                                {' '}
                                                · ${inst.price_per_1k_prompt}/1k prompt · $
                                                {inst.price_per_1k_completion}/1k completion
                                            </>
                                        )}
                                    </p>
                                </div>
                                <div className="flex shrink-0 items-center gap-2">
                                    <Button variant="outline" size="sm" onClick={() => openEdit(inst)}>
                                        Edit
                                    </Button>
                                    <Button variant="destructive" size="sm" onClick={() => handleDelete(inst._id)}>
                                        Delete
                                    </Button>
                                </div>
                            </div>
                        </CardContent>
                    </Card>
                ))}
                {instances.length === 0 && (
                    <div className="text-muted-foreground py-16 text-center text-sm">
                        No AI instances configured yet
                    </div>
                )}
            </div>

            <Modal
                open={!!modal}
                onClose={() => setModal(null)}
                title={modal === 'create' ? 'Add AI Instance' : 'Edit AI Instance'}
            >
                <div className="space-y-4">
                    <div className="grid grid-cols-2 gap-4">
                        <FormField label="Provider" className="col-span-2">
                            <Select
                                value={form.provider}
                                onChange={(v) => handleProviderChange(v)}
                                placeholder="Select provider"
                            >
                                {PROVIDERS.map((p) => (
                                    <option key={p.value} value={p.value}>
                                        {p.label}
                                    </option>
                                ))}
                            </Select>
                        </FormField>

                        <FormField label="Name" className="col-span-2">
                            <Input placeholder={isOllama ? 'Llama 3.2 Local' : 'Azure GPT-4'} {...field('name')} />
                        </FormField>

                        <FormField label={isOllama ? 'Ollama Base URL' : 'Instance URL'} className="col-span-2">
                            <Input
                                placeholder={
                                    isOllama ? 'http://localhost:11434' : 'https://my-resource.openai.azure.com'
                                }
                                {...field('instance_url')}
                            />
                        </FormField>

                        {isAzure && (
                            <FormField label="Deployment Name" className="col-span-2">
                                <Input placeholder="my-gpt4-deployment" {...field('deployment_name')} />
                            </FormField>
                        )}

                        {isAzure && (
                            <FormField label="API Key" className="col-span-2">
                                <Input
                                    type="password"
                                    placeholder={modal?.type === 'edit' ? 'Leave blank to keep current' : 'sk-...'}
                                    {...field('api_key')}
                                />
                            </FormField>
                        )}

                        <FormField label="Model Family">
                            <Select
                                value={form.model_family}
                                onChange={(v) => setVal('model_family', v)}
                                placeholder="Select or type below"
                            >
                                {(PROVIDER_MODEL_FAMILIES[form.provider] || []).map((f) => (
                                    <option key={f} value={f}>
                                        {f}
                                    </option>
                                ))}
                            </Select>
                        </FormField>

                        <FormField label="Custom model name (override)">
                            <Input
                                placeholder={isOllama ? 'e.g. llama3.2:8b-instruct-q4' : 'optional'}
                                value={form.model_family}
                                onChange={(e) => setVal('model_family', e.target.value)}
                                className="font-mono text-sm"
                            />
                        </FormField>

                        <FormField label="Model Type">
                            <Select
                                value={form.model_type}
                                onChange={(v) => setVal('model_type', v)}
                                placeholder="Select type"
                            >
                                <option value="chat">Chat</option>
                                <option value="embeddings">Embeddings</option>
                            </Select>
                        </FormField>

                        <FormField label="Context Window">
                            <Input
                                type="number"
                                placeholder={isOllama ? '128000' : '16000'}
                                {...field('context_window')}
                            />
                        </FormField>

                        {!isOllama && (
                            <>
                                <FormField label="Prompt $/1k tokens">
                                    <Input type="number" step="0.0001" {...field('price_per_1k_prompt')} />
                                </FormField>
                                <FormField label="Completion $/1k tokens">
                                    <Input type="number" step="0.0001" {...field('price_per_1k_completion')} />
                                </FormField>
                            </>
                        )}
                    </div>

                    {isOllama && (
                        <p className="text-muted-foreground bg-secondary/60 rounded-lg p-3 text-xs leading-relaxed">
                            💡 Make sure Ollama is running and the model is pulled:
                            <br />
                            <code className="font-mono">ollama pull {form.model_family || 'llama3.2'}</code>
                        </p>
                    )}

                    <div className="flex justify-end gap-3 pt-2">
                        <Button variant="outline" onClick={() => setModal(null)}>
                            Cancel
                        </Button>
                        <Button onClick={handleSave} disabled={saving}>
                            {saving && <Spinner />}
                            {modal === 'create' ? 'Create' : 'Save'}
                        </Button>
                    </div>
                </div>
            </Modal>

            <ToastContainer toasts={toasts} dismiss={dismiss} />
        </div>
    );
}
