import { useState, useEffect, useCallback, useMemo } from 'react';
import { useAuth } from '../context/AuthContext';
import { Button, Input, Modal, Spinner } from '../components/ui';
import { useToast } from '../hooks/useToast';
import { ToastContainer } from '../components/ui';
import { cn } from '../lib/utils';
import api from '../lib/api';
import { ChevronDown, Plus, Search, SquarePen, Trash, Bug } from 'lucide-react';
import MCP_REGISTRY from '../../mcp-servers.json';

const CATEGORIES = ['All', ...Array.from(new Set(MCP_REGISTRY.map((s) => s.category)))];

function buildCommand(entry, configValues) {
    let args = entry.args;
    for (const field of entry.configFields || []) {
        args = args.replace(`{${field.key}}`, configValues[field.key] || field.placeholder || '');
    }
    const parts = [entry.command, ...args.trim().split(/\s+/)];
    const env = {};
    for (const field of entry.configFields || []) {
        // config fields go into args (already interpolated), not env
    }
    for (const field of entry.envFields || []) {
        if (configValues[field.key]) env[field.key] = configValues[field.key];
    }
    return { command: parts[0], argsParsed: parts.slice(1), env };
}

function ErrorDetail({ error, command }) {
    const [expanded, setExpanded] = useState(false);
    const isUvxMissing =
        error.includes('uvx') && (error.includes('not found') || error.includes('ENOENT') || error.includes('spawn'));
    const isNpxMissing =
        error.includes('npx') && (error.includes('not found') || error.includes('ENOENT') || error.includes('spawn'));
    const isEnoent = error.includes('ENOENT') || error.includes('not found');

    return (
        <div className="mt-1.5">
            <button
                onClick={() => setExpanded((v) => !v)}
                className="flex items-center gap-1.5 text-left text-[11px] text-red-400 transition-colors hover:text-red-300"
            >
                <Bug className="h-2 w-2" />✗ Connection failed — click to {expanded ? 'hide' : 'see'} details
            </button>
            {expanded && (
                <div className="mt-1.5 space-y-1.5">
                    <pre className="max-h-32 overflow-y-auto rounded-md border border-red-500/20 bg-red-500/5 px-3 py-2 font-mono text-[10px] break-all whitespace-pre-wrap text-red-300">
                        {error}
                    </pre>
                    {(isUvxMissing || (isEnoent && command === 'uvx')) && (
                        <div className="rounded-md border border-amber-500/20 bg-amber-500/5 px-3 py-2">
                            <p className="mb-1 text-[11px] font-semibold text-amber-400">💡 Fix: Install uv/uvx</p>
                            <code className="block font-mono text-[10px] text-amber-300/80">
                                curl -LsSf https://astral.sh/uv/install.sh | sh
                            </code>
                            <p className="text-muted-foreground mt-1 text-[10px]">
                                Then restart the Cortex server so the new PATH is picked up.
                            </p>
                        </div>
                    )}
                    {(isNpxMissing || (isEnoent && command === 'npx')) && (
                        <div className="rounded-md border border-amber-500/20 bg-amber-500/5 px-3 py-2">
                            <p className="mb-1 text-[11px] font-semibold text-amber-400">
                                💡 Fix: Install Node.js / npm
                            </p>
                            <code className="block font-mono text-[10px] text-amber-300/80">
                                curl -fsSL https://fnm.vercel.app/install | bash
                            </code>
                            <p className="text-muted-foreground mt-1 text-[10px]">
                                Or install Node from nodejs.org, then restart the Cortex server.
                            </p>
                        </div>
                    )}
                </div>
            )}
        </div>
    );
}

function ServerCard({ server, onEdit, onDelete, onConnect, onToggle, connecting }) {
    const [expanded, setExpanded] = useState(false);
    const hasTools = (server.tools || []).length > 0;
    const isConnected = !!server.last_connected && !server.last_error;

    return (
        <div
            className={cn(
                'border-border bg-card/60 rounded-xl border transition-opacity',
                !server.enabled && 'opacity-55',
            )}
        >
            <div className="flex items-start gap-3 p-4">
                <div
                    className={cn(
                        'flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-sm',
                        server.transport === 'stdio'
                            ? 'bg-violet-500/15 text-violet-400'
                            : 'bg-blue-500/15 text-blue-400',
                    )}
                >
                    {server.transport === 'stdio' ? '⚡' : '🌐'}
                </div>

                <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                        <span
                            className={cn(
                                'mt-0.5 h-2 w-2 shrink-0 rounded-full',
                                server.last_error
                                    ? 'bg-red-500'
                                    : isConnected
                                      ? 'bg-emerald-500'
                                      : 'bg-muted-foreground/30',
                            )}
                            title={server.last_error || (isConnected ? 'Connected' : 'Not connected')}
                        />
                        <span className="text-sm font-semibold">{server.name}</span>
                        <span
                            className={cn(
                                'rounded-full px-2 py-0.5 text-[10px] font-semibold tracking-wide uppercase',
                                server.transport === 'stdio'
                                    ? 'bg-violet-500/10 text-violet-400'
                                    : 'bg-blue-500/10 text-blue-400',
                            )}
                        >
                            {server.transport}
                        </span>
                        {hasTools && (
                            <span className="rounded-full bg-emerald-500/10 px-2 py-0.5 text-[10px] text-emerald-400">
                                {server.tools.length} tool{server.tools.length !== 1 ? 's' : ''}
                            </span>
                        )}
                    </div>

                    {server.description && (
                        <p className="text-muted-foreground mt-0.5 text-xs leading-relaxed">{server.description}</p>
                    )}
                    {server.last_error && <ErrorDetail error={server.last_error} command={server.command} />}
                    {server.last_connected && !server.last_error && (
                        <p className="text-muted-foreground mt-1 text-[10px]">
                            ✓ Connected {new Date(server.last_connected).toLocaleString()} ·{' '}
                            {(server.tools || []).length} tool{(server.tools || []).length !== 1 ? 's' : ''}
                        </p>
                    )}
                    {!server.last_connected && !server.last_error && (
                        <p className="text-muted-foreground mt-1 text-[10px]">
                            Not connected — click Connect to discover tools
                        </p>
                    )}
                </div>

                <div className="flex shrink-0 items-center gap-1">
                    <button
                        onClick={() => onToggle(server)}
                        className={cn(
                            'rounded-md px-2 py-1 text-[11px] font-medium transition-colors',
                            server.enabled
                                ? 'bg-secondary text-muted-foreground hover:text-destructive'
                                : 'bg-primary/10 text-primary hover:bg-primary/20',
                        )}
                        title={server.enabled ? 'Disable' : 'Enable'}
                    >
                        {server.enabled ? 'Enabled' : 'Disabled'}
                    </button>
                    <button
                        onClick={() => onConnect(server)}
                        disabled={connecting === server._id}
                        className="border-border hover:bg-secondary rounded-md border px-2 py-1 text-[11px] transition-colors disabled:opacity-50"
                        title="Connect and discover tools"
                    >
                        {connecting === server._id ? <Spinner className="h-3 w-3" /> : '↻ Connect'}
                    </button>
                    <button
                        onClick={() => onEdit(server)}
                        className="text-muted-foreground hover:text-foreground rounded-md p-1.5 transition-colors"
                        title="Edit"
                    >
                        <SquarePen className="h-2 w-2" />
                    </button>
                    <button
                        onClick={() => onDelete(server)}
                        className="text-muted-foreground hover:text-destructive rounded-md p-1.5 transition-colors"
                        title="Delete"
                    >
                        <Trash className="h-2 w-2" />
                    </button>
                    {hasTools && (
                        <button
                            onClick={() => setExpanded((v) => !v)}
                            className="text-muted-foreground hover:text-foreground rounded-md p-1.5 transition-colors"
                            title="Toggle tools"
                        >
                            <ChevronDown className="h-3 w-3" />
                        </button>
                    )}
                </div>
            </div>

            {expanded && hasTools && (
                <div className="border-border/50 border-t px-4 pt-3 pb-4">
                    <p className="text-muted-foreground mb-2 text-[10px] font-semibold tracking-wider uppercase">
                        Tools
                    </p>
                    <div className="space-y-1.5">
                        {server.tools.map((tool) => (
                            <div key={tool.name} className="bg-secondary/50 rounded-lg px-3 py-2">
                                <p className="font-mono text-xs font-semibold">{tool.name}</p>
                                {tool.description && (
                                    <p className="text-muted-foreground mt-0.5 text-[11px]">{tool.description}</p>
                                )}
                            </div>
                        ))}
                    </div>
                </div>
            )}
        </div>
    );
}

function RegistryCard({ entry, isInstalled, onInstall }) {
    return (
        <div
            className={cn(
                'border-border bg-card/40 hover:bg-card/70 group relative flex flex-col rounded-xl border p-4 transition-colors',
                isInstalled && 'border-emerald-500/30 bg-emerald-500/5',
            )}
        >
            <div className="flex items-start gap-3">
                <span className="text-2xl">{entry.icon}</span>
                <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                        <span className="text-sm font-semibold">{entry.name}</span>
                        {entry.popular && (
                            <span className="rounded-full bg-amber-500/10 px-1.5 py-0.5 text-[9px] font-semibold tracking-wide text-amber-400 uppercase">
                                Popular
                            </span>
                        )}
                        {isInstalled && (
                            <span className="rounded-full bg-emerald-500/10 px-1.5 py-0.5 text-[9px] font-semibold tracking-wide text-emerald-400 uppercase">
                                ✓ Added
                            </span>
                        )}
                    </div>
                    <p className="text-muted-foreground mt-0.5 line-clamp-2 text-[11px] leading-relaxed">
                        {entry.description}
                    </p>
                    <div className="mt-2 flex flex-wrap items-center gap-1">
                        <span className="text-muted-foreground text-[10px]">by {entry.author}</span>
                        <span className="text-muted-foreground">·</span>
                        <span className="text-muted-foreground font-mono text-[10px]">{entry.transport}</span>
                    </div>
                </div>
            </div>

            <div className="mt-3 flex items-center justify-between gap-2">
                <div className="flex flex-wrap gap-1">
                    {entry.tags.slice(0, 3).map((t) => (
                        <span
                            key={t}
                            className="bg-secondary text-muted-foreground rounded-full px-2 py-0.5 text-[10px]"
                        >
                            {t}
                        </span>
                    ))}
                </div>
                <Button
                    size="sm"
                    variant={isInstalled ? 'outline' : 'default'}
                    onClick={() => onInstall(entry)}
                    className="h-7 shrink-0 text-xs"
                >
                    {isInstalled ? 'Configure again' : '+ Add'}
                </Button>
            </div>
        </div>
    );
}

function InstallModal({ entry, onClose, onSave, saving }) {
    const [configValues, setConfigValues] = useState(() => {
        const init = {};
        for (const f of [...(entry.configFields || []), ...(entry.envFields || [])]) {
            init[f.key] = '';
        }
        return init;
    });

    const hasRequiredFields = [...(entry.configFields || []), ...(entry.envFields || [])].some((f) => f.required);

    const handleInstall = () => {
        const { command, argsParsed, env } = buildCommand(entry, configValues);
        const envFromFields = {};
        for (const f of entry.envFields || []) {
            if (configValues[f.key]) envFromFields[f.key] = configValues[f.key];
        }
        onSave({
            name: entry.name,
            description: entry.description,
            transport: entry.transport,
            command,
            args: argsParsed,
            env: envFromFields,
            url: '',
        });
    };

    const allFields = [...(entry.configFields || []), ...(entry.envFields || [])];
    const missingRequired = allFields.filter((f) => f.required && !configValues[f.key].trim());

    return (
        <Modal open title={`Add ${entry.name}`} onClose={onClose}>
            <div className="space-y-4">
                <div className="border-border bg-secondary/30 rounded-xl border p-3">
                    <div className="mb-1 flex items-center gap-2">
                        <span className="text-xl">{entry.icon}</span>
                        <span className="text-sm font-semibold">{entry.name}</span>
                        <span className="text-muted-foreground text-xs">by {entry.author}</span>
                    </div>
                    <p className="text-muted-foreground text-xs">{entry.description}</p>
                    <div className="mt-2 rounded-md bg-black/20 px-3 py-2">
                        <p className="text-muted-foreground mb-0.5 text-[10px] tracking-wider uppercase">Command</p>
                        <code className="font-mono text-[11px] text-emerald-400">
                            {entry.command}{' '}
                            {entry.args.replace(/\{[^}]+\}/g, (m) => {
                                const key = m.slice(1, -1);
                                return configValues[key] || m;
                            })}
                        </code>
                    </div>
                </div>

                {allFields.length > 0 ? (
                    <div className="space-y-3">
                        <p className="text-foreground text-xs font-medium">Configuration</p>
                        {allFields.map((field) => (
                            <div key={field.key}>
                                <div className="mb-1 flex items-center justify-between">
                                    <label className="text-muted-foreground text-xs">
                                        {field.label}
                                        {field.required && <span className="ml-1 text-red-400">*</span>}
                                    </label>
                                    {field.link && (
                                        <a
                                            href={field.link}
                                            target="_blank"
                                            rel="noreferrer"
                                            className="text-primary text-[10px] hover:underline"
                                        >
                                            Get key →
                                        </a>
                                    )}
                                </div>
                                <Input
                                    value={configValues[field.key]}
                                    onChange={(e) => setConfigValues((p) => ({ ...p, [field.key]: e.target.value }))}
                                    placeholder={field.placeholder}
                                    type={
                                        field.key.toLowerCase().includes('key') ||
                                        field.key.toLowerCase().includes('token') ||
                                        field.key.toLowerCase().includes('secret')
                                            ? 'password'
                                            : 'text'
                                    }
                                    className="font-mono text-sm"
                                />
                            </div>
                        ))}
                    </div>
                ) : (
                    <div className="rounded-lg border border-emerald-500/20 bg-emerald-500/5 p-3 text-center">
                        <p className="text-xs font-medium text-emerald-400">✓ No configuration required</p>
                        <p className="text-muted-foreground mt-0.5 text-[11px]">
                            This server runs without any API keys or setup.
                        </p>
                    </div>
                )}

                <div className="flex justify-end gap-2 pt-1">
                    <Button variant="outline" size="sm" onClick={onClose}>
                        Cancel
                    </Button>
                    <Button
                        size="sm"
                        onClick={handleInstall}
                        disabled={saving || missingRequired.length > 0}
                        title={
                            missingRequired.length > 0
                                ? `Missing: ${missingRequired.map((f) => f.label).join(', ')}`
                                : undefined
                        }
                    >
                        {saving ? <Spinner className="mr-1.5 h-3.5 w-3.5" /> : null}
                        Add Server
                    </Button>
                </div>
            </div>
        </Modal>
    );
}

const EMPTY_FORM = { name: '', description: '', transport: 'stdio', command: '', args: '', env: '', url: '' };

function ServerModal({ server, onClose, onSave, saving }) {
    const [form, setForm] = useState(() =>
        server
            ? {
                  name: server.name || '',
                  description: server.description || '',
                  transport: server.transport || 'stdio',
                  command: server.command || '',
                  args: (server.args || []).join(' '),
                  env: server.env
                      ? Object.entries(server.env)
                            .map(([k, v]) => `${k}=${v}`)
                            .join('\n')
                      : '',
                  url: server.url || '',
              }
            : EMPTY_FORM,
    );

    const set = (key) => (e) => setForm((p) => ({ ...p, [key]: e.target.value }));
    const setVal = (key, val) => setForm((p) => ({ ...p, [key]: val }));

    const handleSave = () => {
        if (!form.name.trim()) return;
        const payload = { name: form.name.trim(), description: form.description.trim(), transport: form.transport };
        if (form.transport === 'stdio') {
            payload.command = form.command.trim();
            payload.args = form.args.trim().split(/\s+/).filter(Boolean);
            payload.env = Object.fromEntries(
                form.env
                    .split('\n')
                    .filter((l) => l.includes('='))
                    .map((l) => {
                        const [k, ...v] = l.split('=');
                        return [k.trim(), v.join('=').trim()];
                    }),
            );
        } else {
            payload.url = form.url.trim();
        }
        onSave(payload);
    };

    return (
        <Modal open title={server ? 'Edit MCP Server' : 'Add Custom Server'} onClose={onClose}>
            <div className="space-y-4">
                <div>
                    <label className="text-muted-foreground mb-1.5 block text-xs font-medium">Transport</label>
                    <div className="bg-secondary/60 flex w-fit gap-1 rounded-lg p-1">
                        {['stdio', 'sse'].map((t) => (
                            <button
                                key={t}
                                onClick={() => setVal('transport', t)}
                                className={cn(
                                    'rounded-md px-4 py-1.5 text-xs font-medium transition-all',
                                    form.transport === t
                                        ? 'bg-card text-foreground shadow-sm'
                                        : 'text-muted-foreground hover:text-foreground',
                                )}
                            >
                                {t === 'stdio' ? '⚡ stdio (local)' : '🌐 SSE (remote)'}
                            </button>
                        ))}
                    </div>
                </div>

                <div className="grid gap-3">
                    <div>
                        <label className="text-muted-foreground mb-1 block text-xs">Name *</label>
                        <Input value={form.name} onChange={set('name')} placeholder="My MCP Server" />
                    </div>
                    <div>
                        <label className="text-muted-foreground mb-1 block text-xs">Description</label>
                        <Input
                            value={form.description}
                            onChange={set('description')}
                            placeholder="What does this server do?"
                        />
                    </div>
                    {form.transport === 'stdio' ? (
                        <>
                            <div>
                                <label className="text-muted-foreground mb-1 block text-xs">Command *</label>
                                <Input
                                    value={form.command}
                                    onChange={set('command')}
                                    placeholder="npx"
                                    className="font-mono text-sm"
                                />
                            </div>
                            <div>
                                <label className="text-muted-foreground mb-1 block text-xs">Arguments</label>
                                <Input
                                    value={form.args}
                                    onChange={set('args')}
                                    placeholder="-y @modelcontextprotocol/server-filesystem /tmp"
                                    className="font-mono text-sm"
                                />
                                <p className="text-muted-foreground mt-1 text-[11px]">Space-separated</p>
                            </div>
                            <div>
                                <label className="text-muted-foreground mb-1 block text-xs">
                                    Environment Variables
                                </label>
                                <textarea
                                    value={form.env}
                                    onChange={set('env')}
                                    placeholder={'GITHUB_TOKEN=ghp_xxx\nAPI_KEY=abc123'}
                                    rows={3}
                                    className="border-border bg-background placeholder:text-muted-foreground focus:ring-ring w-full resize-none rounded-md border px-3 py-2 font-mono text-xs focus:ring-1 focus:outline-hidden"
                                />
                                <p className="text-muted-foreground mt-1 text-[11px]">One KEY=VALUE per line</p>
                            </div>
                        </>
                    ) : (
                        <div>
                            <label className="text-muted-foreground mb-1 block text-xs">SSE URL *</label>
                            <Input
                                value={form.url}
                                onChange={set('url')}
                                placeholder="http://localhost:3001/sse"
                                className="font-mono text-sm"
                            />
                        </div>
                    )}
                </div>

                <div className="flex justify-end gap-2 pt-1">
                    <Button variant="outline" size="sm" onClick={onClose}>
                        Cancel
                    </Button>
                    <Button size="sm" onClick={handleSave} disabled={saving || !form.name.trim()}>
                        {saving && <Spinner className="mr-1.5 h-3.5 w-3.5" />}
                        {server ? 'Save changes' : 'Add server'}
                    </Button>
                </div>
            </div>
        </Modal>
    );
}

export default function McpSettingsPage() {
    const { user } = useAuth();
    const { toast, toasts, dismiss } = useToast();
    const isAdmin = ['tenant_admin', 'platform_admin'].includes(user?.role);

    const [servers, setServers] = useState([]);
    const [loading, setLoading] = useState(true);
    const [modal, setModal] = useState(null); // null | 'add' | server object
    const [installEntry, setInstallEntry] = useState(null);
    const [connecting, setConnecting] = useState(null);
    const [saving, setSaving] = useState(false);

    const [tab, setTab] = useState('installed'); // 'installed' | 'marketplace'
    const [search, setSearch] = useState('');
    const [category, setCategory] = useState('All');

    const load = useCallback(async () => {
        setLoading(true);
        try {
            const r = await api.get('/mcp/servers');
            setServers(r.data);
        } catch {
            toast({ title: 'Failed to load servers', variant: 'destructive' });
        } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => {
        load();
    }, [load]);

    const handleSave = async (payload) => {
        setSaving(true);
        try {
            if (modal && modal._id) {
                await api.put(`/mcp/servers/${modal._id}`, payload);
                toast({ title: 'Server updated' });
                setModal(null);
            } else {
                await api.post('/mcp/servers', payload);
                toast({ title: 'Server added — click Connect to discover tools' });
                setModal(null);
                setInstallEntry(null);
                setTab('installed');
            }
            load();
        } catch (err) {
            toast({ title: 'Save failed', description: err.response?.data?.message, variant: 'destructive' });
        } finally {
            setSaving(false);
        }
    };

    const handleDelete = async (server) => {
        if (!confirm(`Delete "${server.name}"?`)) return;
        try {
            await api.delete(`/mcp/servers/${server._id}`);
            toast({ title: 'Deleted' });
            load();
        } catch {
            toast({ title: 'Delete failed', variant: 'destructive' });
        }
    };

    const handleConnect = async (server) => {
        setConnecting(server._id);
        try {
            const r = await api.post(`/mcp/servers/${server._id}/connect`);
            toast({ title: `Connected — ${r.data.toolCount} tool${r.data.toolCount !== 1 ? 's' : ''} discovered` });
            load();
        } catch (err) {
            toast({ title: 'Connection failed', description: err.response?.data?.message, variant: 'destructive' });
            load();
        } finally {
            setConnecting(null);
        }
    };

    const handleToggle = async (server) => {
        try {
            await api.patch(`/mcp/servers/${server._id}/toggle`);
            load();
        } catch {
            toast({ title: 'Toggle failed', variant: 'destructive' });
        }
    };

    const installedNames = useMemo(() => new Set(servers.map((s) => s.name.toLowerCase())), [servers]);

    const filteredRegistry = useMemo(() => {
        const q = search.toLowerCase();
        return MCP_REGISTRY.filter((entry) => {
            const matchCat = category === 'All' || entry.category === category;
            const matchSearch =
                !q ||
                entry.name.toLowerCase().includes(q) ||
                entry.description.toLowerCase().includes(q) ||
                entry.tags.some((t) => t.includes(q)) ||
                entry.author.toLowerCase().includes(q);
            return matchCat && matchSearch;
        });
    }, [search, category]);

    const totalTools = servers.reduce((sum, s) => sum + (s.tools?.length || 0), 0);

    return (
        <div className="scrollbar-thin h-full overflow-y-auto">
            <div className="mx-auto max-w-4xl space-y-6 px-4 py-6 sm:px-6">
                <div className="flex items-start justify-between gap-4">
                    <div>
                        <h1 className="font-display text-xl font-bold">MCP Servers</h1>
                        <p className="text-muted-foreground mt-1 text-sm">
                            Connect tools and external services to your AI assistant via the Model Context Protocol
                        </p>
                    </div>
                    {isAdmin && (
                        <Button size="sm" onClick={() => setModal('add')} className="shrink-0">
                            <Plus className="h-3 w-3" />
                            Custom Server
                        </Button>
                    )}
                </div>

                <div className="border-border bg-secondary/30 flex w-fit gap-0 rounded-xl border p-1">
                    {[
                        { id: 'installed', label: `Installed${servers.length > 0 ? ` (${servers.length})` : ''}` },
                        { id: 'marketplace', label: `Marketplace (${MCP_REGISTRY.length})` },
                    ].map((t) => (
                        <button
                            key={t.id}
                            onClick={() => setTab(t.id)}
                            className={cn(
                                'rounded-lg px-4 py-1.5 text-sm font-medium transition-all',
                                tab === t.id
                                    ? 'bg-card text-foreground shadow-sm'
                                    : 'text-muted-foreground hover:text-foreground',
                            )}
                        >
                            {t.label}
                        </button>
                    ))}
                </div>

                {tab === 'installed' && (
                    <div className="space-y-4">
                        {loading ? (
                            <div className="flex justify-center py-12">
                                <Spinner className="text-primary h-5 w-5" />
                            </div>
                        ) : servers.length === 0 ? (
                            <div className="border-border rounded-xl border border-dashed py-16 text-center">
                                <p className="mb-2 text-3xl">🔌</p>
                                <p className="text-sm font-medium">No MCP servers configured</p>
                                <p className="text-muted-foreground mt-1 text-xs">
                                    Browse the Marketplace to add tools in one click
                                </p>
                                <div className="mt-4 flex justify-center gap-2">
                                    <Button size="sm" variant="outline" onClick={() => setTab('marketplace')}>
                                        Browse Marketplace
                                    </Button>
                                    {isAdmin && (
                                        <Button size="sm" onClick={() => setModal('add')}>
                                            Custom Server
                                        </Button>
                                    )}
                                </div>
                            </div>
                        ) : (
                            <div className="space-y-3">
                                {servers.map((server) => (
                                    <ServerCard
                                        key={server._id}
                                        server={server}
                                        onEdit={setModal}
                                        onDelete={handleDelete}
                                        onConnect={handleConnect}
                                        onToggle={handleToggle}
                                        connecting={connecting}
                                    />
                                ))}
                            </div>
                        )}

                        {totalTools > 0 && (
                            <div className="rounded-xl border border-emerald-500/20 bg-emerald-500/5 p-4">
                                <p className="mb-1 text-xs font-semibold text-emerald-400">
                                    ✓ {totalTools} tool{totalTools !== 1 ? 's' : ''} ready to use
                                </p>
                                <p className="text-muted-foreground text-xs">
                                    In Chat, click the <strong className="text-foreground">MCP</strong> button in the
                                    input toolbar to enable agentic mode. Select specific tools or let the AI choose
                                    automatically.
                                </p>
                            </div>
                        )}
                    </div>
                )}

                {tab === 'marketplace' && (
                    <div className="space-y-4">
                        <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
                            <div className="relative flex-1">
                                <Search className="h-3 w-3" />
                                <Input
                                    value={search}
                                    onChange={(e) => setSearch(e.target.value)}
                                    placeholder="Search servers, tools, authors…"
                                    className="pl-8"
                                />
                            </div>
                            <div className="flex flex-wrap gap-1.5">
                                {CATEGORIES.map((cat) => (
                                    <button
                                        key={cat}
                                        onClick={() => setCategory(cat)}
                                        className={cn(
                                            'rounded-full border px-2.5 py-1 text-xs font-medium transition-colors',
                                            category === cat
                                                ? 'border-primary/50 bg-primary/10 text-primary'
                                                : 'border-border text-muted-foreground hover:text-foreground hover:border-primary/30',
                                        )}
                                    >
                                        {cat}
                                    </button>
                                ))}
                            </div>
                        </div>

                        <p className="text-muted-foreground text-xs">
                            {filteredRegistry.length} server{filteredRegistry.length !== 1 ? 's' : ''}
                            {search && ` matching "${search}"`}
                            {category !== 'All' && ` in ${category}`}
                        </p>

                        {filteredRegistry.length === 0 ? (
                            <div className="border-border rounded-xl border border-dashed py-12 text-center">
                                <p className="text-muted-foreground text-sm">No servers match your search.</p>
                                <button
                                    onClick={() => {
                                        setSearch('');
                                        setCategory('All');
                                    }}
                                    className="text-primary mt-2 text-xs hover:underline"
                                >
                                    Clear filters
                                </button>
                            </div>
                        ) : (
                            <div className="grid gap-3 sm:grid-cols-2">
                                {filteredRegistry.map((entry) => (
                                    <RegistryCard
                                        key={entry.id}
                                        entry={entry}
                                        isInstalled={installedNames.has(entry.name.toLowerCase())}
                                        onInstall={(e) =>
                                            isAdmin
                                                ? setInstallEntry(e)
                                                : toast({ title: 'Admin access required', variant: 'destructive' })
                                        }
                                    />
                                ))}
                            </div>
                        )}

                        <p className="text-muted-foreground text-center text-xs">
                            Sources:{' '}
                            <a
                                href="https://github.com/modelcontextprotocol/servers"
                                target="_blank"
                                rel="noreferrer"
                                className="hover:underline"
                            >
                                github.com/modelcontextprotocol/servers
                            </a>{' '}
                            ·{' '}
                            <a
                                href="https://mcpmarket.com"
                                target="_blank"
                                rel="noreferrer"
                                className="hover:underline"
                            >
                                mcpmarket.com
                            </a>
                        </p>
                    </div>
                )}
            </div>

            {(modal === 'add' || (modal && modal._id)) && (
                <ServerModal
                    server={modal === 'add' ? null : modal}
                    onClose={() => setModal(null)}
                    onSave={handleSave}
                    saving={saving}
                />
            )}
            {installEntry && (
                <InstallModal
                    entry={installEntry}
                    onClose={() => setInstallEntry(null)}
                    onSave={handleSave}
                    saving={saving}
                />
            )}
            <ToastContainer toasts={toasts} dismiss={dismiss} />
        </div>
    );
}
