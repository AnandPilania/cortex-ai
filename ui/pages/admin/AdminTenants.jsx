import { useState, useEffect } from 'react';
import {
    Button,
    Input,
    Select,
    Card,
    CardContent,
    Badge,
    Modal,
    FormField,
    Spinner,
    Separator,
} from '../../components/ui';
import { useToast } from '../../hooks/useToast';
import { ToastContainer } from '../../components/ui';
import api from '../../lib/api';
import { Plus } from 'lucide-react';

export default function AdminTenants() {
    const [tenants, setTenants] = useState([]);
    const [aiInstances, setAiInstances] = useState([]);
    const [loading, setLoading] = useState(true);
    const [modal, setModal] = useState(null);
    const [selected, setSelected] = useState(null);
    const [name, setName] = useState('');
    const [saving, setSaving] = useState(false);
    const { toast, toasts, dismiss } = useToast();

    const load = async () => {
        const [t, a] = await Promise.all([api.get('/admin/tenants'), api.get('/admin/ai-instances')]);
        setTenants(t.data);
        setAiInstances(a.data);
        setLoading(false);
    };

    useEffect(() => {
        load();
    }, []);

    const handleCreate = async () => {
        if (!name.trim()) return;
        setSaving(true);
        try {
            await api.post('/admin/tenants', { name });
            toast({ title: 'Tenant created' });
            setModal(null);
            setName('');
            load();
        } catch (err) {
            toast({ title: 'Error', description: err.response?.data?.message, variant: 'destructive' });
        } finally {
            setSaving(false);
        }
    };

    const handleStatusToggle = async (tenant) => {
        await api.put(`/admin/tenants/${tenant._id}`, { status: tenant.status === 'active' ? 'suspended' : 'active' });
        load();
    };

    const handleDelete = async (id) => {
        if (!confirm('Delete this tenant and all associated data?')) return;
        await api.delete(`/admin/tenants/${id}`);
        toast({ title: 'Tenant deleted' });
        load();
    };

    const openDetail = (tenant) => {
        setSelected({
            ...tenant,
            allowedModelIds: tenant.allowed_models?.map((m) => m._id || m) || [],
            defaultChatModel: tenant.default_chat_model?._id || tenant.default_chat_model || '',
            defaultEmbeddingModel: tenant.default_embedding_model?._id || tenant.default_embedding_model || '',
            dbConfig: {
                type: tenant.database_config?.type || '',
                host: '',
                port: '',
                database_name: '',
                username: '',
                password: '',
            },
            emailConfig: {
                imap_host: '',
                imap_port: 993,
                smtp_host: '',
                smtp_port: 587,
                email_address: '',
                email_password: '',
            },
        });
        setModal('detail');
    };

    const saveModelAccess = async () => {
        setSaving(true);
        try {
            await api.put(`/admin/tenants/${selected._id}/models`, {
                allowed_models: selected.allowedModelIds,
                default_chat_model: selected.defaultChatModel || null,
                default_embedding_model: selected.defaultEmbeddingModel || null,
            });
            toast({ title: 'Model access updated' });
            load();
        } catch (err) {
            toast({ title: 'Error', description: err.response?.data?.message, variant: 'destructive' });
        } finally {
            setSaving(false);
        }
    };

    const saveDbConfig = async () => {
        setSaving(true);
        try {
            await api.put(`/admin/tenants/${selected._id}`, { database_config: selected.dbConfig });
            toast({ title: 'Database config saved' });
        } catch (err) {
            toast({ title: 'Error', description: err.response?.data?.message, variant: 'destructive' });
        } finally {
            setSaving(false);
        }
    };

    const saveEmailConfig = async () => {
        setSaving(true);
        try {
            await api.put(`/admin/tenants/${selected._id}`, { email_config: selected.emailConfig });
            toast({ title: 'Email config saved' });
        } catch (err) {
            toast({ title: 'Error', description: err.response?.data?.message, variant: 'destructive' });
        } finally {
            setSaving(false);
        }
    };

    const toggleModelId = (id) => {
        setSelected((prev) => ({
            ...prev,
            allowedModelIds: prev.allowedModelIds.includes(id)
                ? prev.allowedModelIds.filter((m) => m !== id)
                : [...prev.allowedModelIds, id],
        }));
    };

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
                    <h1 className="font-display text-2xl font-bold">Tenants</h1>
                    <p className="text-muted-foreground mt-0.5 text-sm">Manage client organizations</p>
                </div>
                <Button onClick={() => setModal('create')}>
                    <Plus className="h-4 w-4" />
                    Add Tenant
                </Button>
            </div>

            <div className="space-y-3">
                {tenants.map((tenant) => (
                    <Card key={tenant._id}>
                        <CardContent className="p-4">
                            <div className="flex items-center justify-between gap-4">
                                <div className="min-w-0 flex-1">
                                    <div className="mb-1 flex items-center gap-2">
                                        <span className="text-sm font-medium">{tenant.name}</span>
                                        <Badge variant={tenant.status === 'active' ? 'default' : 'secondary'}>
                                            {tenant.status}
                                        </Badge>
                                    </div>
                                    <p className="text-muted-foreground text-xs">
                                        {tenant.allowed_models?.length || 0} models assigned
                                        {tenant.database_config?.type &&
                                            ` · ${tenant.database_config.type} DB configured`}
                                    </p>
                                </div>
                                <div className="flex shrink-0 items-center gap-2">
                                    <Button variant="outline" size="sm" onClick={() => openDetail(tenant)}>
                                        Configure
                                    </Button>
                                    <Button variant="outline" size="sm" onClick={() => handleStatusToggle(tenant)}>
                                        {tenant.status === 'active' ? 'Suspend' : 'Activate'}
                                    </Button>
                                    <Button variant="destructive" size="sm" onClick={() => handleDelete(tenant._id)}>
                                        Delete
                                    </Button>
                                </div>
                            </div>
                        </CardContent>
                    </Card>
                ))}
                {tenants.length === 0 && (
                    <div className="text-muted-foreground py-16 text-center text-sm">No tenants yet</div>
                )}
            </div>

            <Modal open={modal === 'create'} onClose={() => setModal(null)} title="Create Tenant">
                <div className="space-y-4">
                    <FormField label="Tenant Name">
                        <Input
                            value={name}
                            onChange={(e) => setName(e.target.value)}
                            placeholder="Acme Corp"
                            autoFocus
                        />
                    </FormField>
                    <div className="flex justify-end gap-3">
                        <Button variant="outline" onClick={() => setModal(null)}>
                            Cancel
                        </Button>
                        <Button onClick={handleCreate} disabled={saving}>
                            {saving && <Spinner />}Create
                        </Button>
                    </div>
                </div>
            </Modal>

            <Modal
                open={modal === 'detail' && !!selected}
                onClose={() => setModal(null)}
                title={`Configure: ${selected?.name}`}
                className="max-w-2xl"
            >
                {selected && (
                    <div className="space-y-6">
                        <div>
                            <h3 className="mb-3 text-sm font-medium">Model Access</h3>
                            <div className="mb-3 space-y-2">
                                {aiInstances.map((inst) => (
                                    <label
                                        key={inst._id}
                                        className="border-border hover:bg-secondary flex cursor-pointer items-center gap-3 rounded-md border p-2.5"
                                    >
                                        <input
                                            type="checkbox"
                                            checked={selected.allowedModelIds.includes(inst._id)}
                                            onChange={() => toggleModelId(inst._id)}
                                            className="accent-primary"
                                        />
                                        <span className="flex-1 text-sm">{inst.name}</span>
                                        <Badge variant="outline" className="text-xs">
                                            {inst.model_type}
                                        </Badge>
                                    </label>
                                ))}
                            </div>
                            <div className="mb-3 grid grid-cols-2 gap-3">
                                <FormField label="Default Chat Model">
                                    <Select
                                        value={selected.defaultChatModel}
                                        onChange={(v) => setSelected((p) => ({ ...p, defaultChatModel: v }))}
                                        placeholder="Select model"
                                    >
                                        {aiInstances
                                            .filter((i) => i.model_type === 'chat')
                                            .map((i) => (
                                                <option key={i._id} value={i._id}>
                                                    {i.name}
                                                </option>
                                            ))}
                                    </Select>
                                </FormField>
                                <FormField label="Default Embedding Model">
                                    <Select
                                        value={selected.defaultEmbeddingModel}
                                        onChange={(v) => setSelected((p) => ({ ...p, defaultEmbeddingModel: v }))}
                                        placeholder="Select model"
                                    >
                                        {aiInstances
                                            .filter((i) => i.model_type === 'embeddings')
                                            .map((i) => (
                                                <option key={i._id} value={i._id}>
                                                    {i.name}
                                                </option>
                                            ))}
                                    </Select>
                                </FormField>
                            </div>
                            <Button size="sm" onClick={saveModelAccess} disabled={saving}>
                                {saving && <Spinner />}Save Model Access
                            </Button>
                        </div>

                        <Separator />

                        <div>
                            <h3 className="mb-3 text-sm font-medium">Database Configuration</h3>
                            <div className="grid grid-cols-2 gap-3">
                                <FormField label="DB Type" className="col-span-2">
                                    <Select
                                        value={selected.dbConfig.type}
                                        onChange={(v) =>
                                            setSelected((p) => ({ ...p, dbConfig: { ...p.dbConfig, type: v } }))
                                        }
                                        placeholder="Select type"
                                    >
                                        <option value="postgres">PostgreSQL</option>
                                        <option value="mysql">MySQL</option>
                                        <option value="mongodb">MongoDB</option>
                                    </Select>
                                </FormField>
                                {['host', 'port', 'database_name', 'username', 'password'].map((k) => (
                                    <FormField key={k} label={k.replace('_', ' ')}>
                                        <Input
                                            type={k === 'password' ? 'password' : 'text'}
                                            placeholder={k === 'password' ? '••••••••' : k}
                                            value={selected.dbConfig[k]}
                                            onChange={(e) =>
                                                setSelected((p) => ({
                                                    ...p,
                                                    dbConfig: { ...p.dbConfig, [k]: e.target.value },
                                                }))
                                            }
                                        />
                                    </FormField>
                                ))}
                            </div>
                            <Button size="sm" className="mt-3" onClick={saveDbConfig} disabled={saving}>
                                {saving && <Spinner />}Save DB Config
                            </Button>
                        </div>

                        <Separator />

                        <div>
                            <h3 className="mb-3 text-sm font-medium">Email Configuration</h3>
                            <div className="grid grid-cols-2 gap-3">
                                {[
                                    { key: 'imap_host', label: 'IMAP Host' },
                                    { key: 'imap_port', label: 'IMAP Port', type: 'number' },
                                    { key: 'smtp_host', label: 'SMTP Host' },
                                    { key: 'smtp_port', label: 'SMTP Port', type: 'number' },
                                    { key: 'email_address', label: 'Email Address' },
                                    { key: 'email_password', label: 'Email Password', type: 'password' },
                                ].map(({ key, label, type = 'text' }) => (
                                    <FormField key={key} label={label}>
                                        <Input
                                            type={type}
                                            value={selected.emailConfig[key]}
                                            onChange={(e) =>
                                                setSelected((p) => ({
                                                    ...p,
                                                    emailConfig: { ...p.emailConfig, [key]: e.target.value },
                                                }))
                                            }
                                        />
                                    </FormField>
                                ))}
                            </div>
                            <Button size="sm" className="mt-3" onClick={saveEmailConfig} disabled={saving}>
                                {saving && <Spinner />}Save Email Config
                            </Button>
                        </div>
                    </div>
                )}
            </Modal>

            <ToastContainer toasts={toasts} dismiss={dismiss} />
        </div>
    );
}
