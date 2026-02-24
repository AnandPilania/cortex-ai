import { useState, useEffect, useRef, useCallback } from 'react';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../hooks/useToast';
import { Button, Spinner, Input } from '../components/ui';
import { ToastContainer } from '../components/ui';
import { cn } from '../lib/utils';
import api from '../lib/api';
import { Check, Info, Play, Plus, Search, Trash } from 'lucide-react';

function Card({ children, className }) {
    return <div className={cn('border-border bg-card rounded-xl border', className)}>{children}</div>;
}
function CardHeader({ children, className }) {
    return <div className={cn('border-border border-b px-5 py-4', className)}>{children}</div>;
}
function CardBody({ children, className }) {
    return <div className={cn('px-5 py-4', className)}>{children}</div>;
}

function IndexStatusBadge({ status }) {
    if (status?.indexing)
        return (
            <span className="inline-flex items-center gap-1.5 rounded-full border border-blue-500/30 bg-blue-500/15 px-2.5 py-1 text-xs text-blue-400">
                <Spinner className="h-2.5 w-2.5" /> Indexing…
            </span>
        );
    if (status?.indexed)
        return (
            <span className="inline-flex items-center gap-1.5 rounded-full border border-green-500/30 bg-green-500/15 px-2.5 py-1 text-xs text-green-400">
                <Check className="h-2 w-2" />
                Indexed
            </span>
        );
    if (status?.error)
        return (
            <span className="bg-destructive/15 text-destructive border-destructive/30 inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs">
                ✕ Error
            </span>
        );
    return (
        <span className="bg-secondary text-muted-foreground border-border inline-flex items-center rounded-full border px-2.5 py-1 text-xs">
            Not indexed
        </span>
    );
}

function SchemaIndexTab({ isAdmin }) {
    const [status, setStatus] = useState(null);
    const [syncing, setSyncing] = useState(false);
    const [loading, setLoading] = useState(true);
    const pollRef = useRef(null);
    const { toast } = useToast();

    const loadStatus = useCallback(async () => {
        try {
            const r = await api.get('/tenant/schema/status');
            setStatus(r.data);
            if (!r.data.indexing && pollRef.current) {
                clearInterval(pollRef.current);
                pollRef.current = null;
                setSyncing(false);
            }
        } catch {}
    }, []);

    useEffect(() => {
        loadStatus().finally(() => setLoading(false));
        return () => {
            if (pollRef.current) clearInterval(pollRef.current);
        };
    }, []);

    const syncSchema = async () => {
        setSyncing(true);
        try {
            await api.post('/tenant/schema/sync');
            toast({ title: 'Indexing started', description: 'This may take 1–3 minutes for large schemas' });
            pollRef.current = setInterval(loadStatus, 2500);
        } catch (err) {
            toast({
                title: 'Sync failed',
                description: err.response?.data?.message || err.message,
                variant: 'destructive',
            });
            setSyncing(false);
        }
    };

    const clearIndex = async () => {
        if (!confirm('Clear the schema index? You will need to re-sync before database queries work.')) return;
        try {
            await api.delete('/tenant/schema/index');
            setStatus(null);
            toast({ title: 'Index cleared' });
        } catch (err) {
            toast({ title: 'Failed', description: err.response?.data?.message, variant: 'destructive' });
        }
    };

    if (loading)
        return (
            <div className="flex justify-center py-12">
                <Spinner className="text-primary h-5 w-5" />
            </div>
        );

    const hasDb = status?.dbConfigured;

    return (
        <div className="space-y-5">
            <Card>
                <CardBody className="flex items-center gap-4">
                    <div
                        className={cn(
                            'mt-0.5 h-2.5 w-2.5 shrink-0 rounded-full',
                            hasDb ? 'bg-green-500' : 'bg-muted-foreground',
                        )}
                    />
                    <div className="flex-1">
                        <p className="text-sm font-medium">
                            {hasDb ? `Database connected: ${status.dbType?.toUpperCase()}` : 'No database configured'}
                        </p>
                        <p className="text-muted-foreground mt-0.5 text-xs">
                            {hasDb
                                ? 'Schema indexing is available'
                                : 'Contact your platform admin to configure a database connection'}
                        </p>
                    </div>
                </CardBody>
            </Card>

            <Card>
                <CardHeader>
                    <div className="flex items-center justify-between">
                        <h3 className="text-sm font-semibold">Schema Index</h3>
                        <IndexStatusBadge status={status} />
                    </div>
                </CardHeader>
                <CardBody className="space-y-4">
                    <div className="bg-primary/5 border-primary/15 space-y-3 rounded-lg border p-4">
                        <p className="text-primary text-xs font-semibold tracking-wide uppercase">How it works</p>
                        <div className="grid gap-2.5 sm:grid-cols-3">
                            {[
                                {
                                    step: '1',
                                    icon: '🔍',
                                    title: 'Index Once',
                                    desc: 'All tables and columns are embedded as vectors in ChromaDB. One-time setup, ~1–3 min.',
                                },
                                {
                                    step: '2',
                                    icon: '🎯',
                                    title: 'Retrieve Relevant',
                                    desc: 'When you ask a question, only the most relevant 5–15 tables are fetched via semantic search.',
                                },
                                {
                                    step: '3',
                                    icon: '🧠',
                                    title: 'Generate + Learn',
                                    desc: 'Successful queries are saved as examples. The system improves with every question.',
                                },
                            ].map((s) => (
                                <div key={s.step} className="flex gap-3">
                                    <span className="text-lg leading-none">{s.icon}</span>
                                    <div>
                                        <p className="text-xs font-semibold">{s.title}</p>
                                        <p className="text-muted-foreground mt-0.5 text-[11px] leading-relaxed">
                                            {s.desc}
                                        </p>
                                    </div>
                                </div>
                            ))}
                        </div>
                        <p className="text-muted-foreground border-primary/10 border-t pt-1 text-[11px]">
                            Works with any database size — even Salesforce-scale schemas with thousands of tables and
                            hundreds of columns each. The LLM always sees fewer than ~1,500 tokens of schema.
                        </p>
                    </div>

                    {status?.indexed && (
                        <div className="grid grid-cols-3 gap-3">
                            <div className="bg-secondary rounded-lg p-3 text-center">
                                <p className="text-primary font-mono text-2xl font-bold">
                                    {status.tableCount?.toLocaleString() ?? '—'}
                                </p>
                                <p className="text-muted-foreground mt-0.5 text-[10px]">Tables indexed</p>
                            </div>
                            <div className="bg-secondary rounded-lg p-3 text-center">
                                <p className="text-foreground text-xl font-bold">
                                    {status.dbType?.toUpperCase() ?? '—'}
                                </p>
                                <p className="text-muted-foreground mt-0.5 text-[10px]">Database type</p>
                            </div>
                            <div className="bg-secondary rounded-lg p-3 text-center">
                                <p className="text-foreground text-xs leading-tight font-medium">
                                    {status.ts
                                        ? new Date(status.ts).toLocaleString(undefined, {
                                              dateStyle: 'short',
                                              timeStyle: 'short',
                                          })
                                        : '—'}
                                </p>
                                <p className="text-muted-foreground mt-1 text-[10px]">Last synced</p>
                            </div>
                        </div>
                    )}

                    {(status?.indexing || syncing) && (
                        <div className="flex items-center gap-3 rounded-lg border border-blue-500/20 bg-blue-500/5 px-4 py-3">
                            <Spinner className="h-4 w-4 shrink-0 text-blue-400" />
                            <div>
                                <p className="text-xs font-medium text-blue-300">Indexing in progress…</p>
                                <p className="text-muted-foreground mt-0.5 text-xs">
                                    Introspecting schema and generating embeddings. Large databases may take 2–5
                                    minutes.
                                </p>
                            </div>
                        </div>
                    )}

                    {status?.error && (
                        <div className="border-destructive/30 bg-destructive/10 rounded-lg border px-4 py-3">
                            <p className="text-destructive mb-1 text-xs font-semibold">Sync failed</p>
                            <p className="text-muted-foreground font-mono text-xs break-all">{status.error}</p>
                        </div>
                    )}

                    <div className="flex flex-wrap items-center gap-3 pt-1">
                        <Button
                            onClick={syncSchema}
                            disabled={!hasDb || !isAdmin || syncing || status?.indexing}
                            size="sm"
                        >
                            {syncing || status?.indexing ? (
                                <>
                                    <Spinner className="h-3.5 w-3.5" /> Indexing…
                                </>
                            ) : (
                                <>
                                    <Play className="h-3 w-3" />
                                    {status?.indexed ? 'Re-sync Schema' : 'Sync Schema'}
                                </>
                            )}
                        </Button>

                        {status?.indexed && isAdmin && (
                            <Button variant="outline" size="sm" onClick={clearIndex}>
                                Clear Index
                            </Button>
                        )}

                        {!isAdmin && (
                            <p className="text-muted-foreground text-xs">
                                Tenant Admin role required to manage the schema index
                            </p>
                        )}
                    </div>
                </CardBody>
            </Card>

            <Card>
                <CardHeader>
                    <h3 className="text-sm font-semibold">Example Questions</h3>
                </CardHeader>
                <CardBody className="divide-border space-y-0 divide-y pt-0">
                    {[
                        {
                            q: 'How many accounts are there?',
                            hint: 'Simple count — finds the right table automatically',
                        },
                        { q: 'Show me the top 10 orders by value this month', hint: 'Date filter + ORDER BY' },
                        {
                            q: 'Which users signed up in the last 7 days?',
                            hint: 'Date range on created_at / signup_date',
                        },
                        {
                            q: 'List all products with stock below 10',
                            hint: 'Works across any column naming convention',
                        },
                        {
                            q: 'What is the average deal size per sales rep?',
                            hint: 'GROUP BY aggregation across joined tables',
                        },
                        {
                            q: 'Show opportunities closing this quarter by stage',
                            hint: 'Salesforce-style query with date + grouping',
                        },
                    ].map(({ q, hint }) => (
                        <div key={q} className="flex items-start gap-3 py-3 first:pt-4">
                            <Info className="h-3 w-3" />
                            <div>
                                <p className="text-xs font-medium">"{q}"</p>
                                <p className="text-muted-foreground mt-0.5 text-[11px]">{hint}</p>
                            </div>
                        </div>
                    ))}
                </CardBody>
            </Card>
        </div>
    );
}

function TrainingPairsTab({ isAdmin }) {
    const [pairs, setPairs] = useState([]);
    const [loading, setLoading] = useState(true);
    const [newQ, setNewQ] = useState('');
    const [newSql, setNewSql] = useState('');
    const [adding, setAdding] = useState(false);
    const [showAdd, setShowAdd] = useState(false);
    const [filter, setFilter] = useState('');
    const { toast } = useToast();

    const loadPairs = async () => {
        try {
            const r = await api.get('/tenant/schema/pairs');
            setPairs(r.data);
        } catch {
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        loadPairs();
    }, []);

    const addPair = async () => {
        if (!newQ.trim() || !newSql.trim()) return;
        setAdding(true);
        try {
            await api.post('/tenant/schema/pairs', { question: newQ.trim(), sql: newSql.trim() });
            toast({ title: 'Training pair added' });
            setNewQ('');
            setNewSql('');
            setShowAdd(false);
            loadPairs();
        } catch (err) {
            toast({ title: 'Failed', description: err.response?.data?.message, variant: 'destructive' });
        } finally {
            setAdding(false);
        }
    };

    const deletePair = async (id) => {
        if (!confirm('Remove this training example?')) return;
        try {
            await api.delete(`/tenant/schema/pairs/${id}`);
            setPairs((prev) => prev.filter((p) => p.id !== id));
            toast({ title: 'Pair removed' });
        } catch (err) {
            toast({ title: 'Failed', description: err.response?.data?.message, variant: 'destructive' });
        }
    };

    const filtered = pairs.filter(
        (p) =>
            !filter ||
            p.question?.toLowerCase().includes(filter.toLowerCase()) ||
            p.sql?.toLowerCase().includes(filter.toLowerCase()),
    );

    if (loading)
        return (
            <div className="flex justify-center py-12">
                <Spinner className="text-primary h-5 w-5" />
            </div>
        );

    return (
        <div className="space-y-4">
            <Card>
                <CardBody>
                    <div className="flex items-start gap-3">
                        <span className="text-2xl">🎓</span>
                        <div>
                            <p className="text-sm font-semibold">Training Pairs</p>
                            <p className="text-muted-foreground mt-1 text-xs leading-relaxed">
                                Every successful query is automatically saved as a training example. When you ask a
                                similar question later, these examples are retrieved and shown to the AI as few-shot
                                guidance — making it more accurate over time. You can also add your own examples or
                                remove incorrect ones.
                            </p>
                        </div>
                    </div>
                </CardBody>
            </Card>

            <div className="flex flex-wrap items-center gap-3">
                <div className="relative min-w-48 flex-1">
                    <Search className="h-3 w-3" />
                    <Input
                        value={filter}
                        onChange={(e) => setFilter(e.target.value)}
                        placeholder={`Search ${pairs.length} training examples…`}
                        className="pl-8 text-xs"
                    />
                </div>
                {isAdmin && (
                    <Button
                        size="sm"
                        variant={showAdd ? 'outline-solid' : 'default'}
                        onClick={() => setShowAdd((p) => !p)}
                    >
                        {showAdd ? (
                            'Cancel'
                        ) : (
                            <>
                                <Plus className="h-3 w-3" />
                                Add Example
                            </>
                        )}
                    </Button>
                )}
            </div>

            {showAdd && (
                <Card className="border-primary/30 bg-primary/5">
                    <CardBody className="space-y-3">
                        <p className="text-primary text-xs font-semibold">New Training Example</p>
                        <div>
                            <label className="text-muted-foreground mb-1 block text-xs">
                                Natural language question
                            </label>
                            <Input
                                value={newQ}
                                onChange={(e) => setNewQ(e.target.value)}
                                placeholder="How many active accounts are there?"
                            />
                        </div>
                        <div>
                            <label className="text-muted-foreground mb-1 block text-xs">SQL / MongoDB query</label>
                            <textarea
                                value={newSql}
                                onChange={(e) => setNewSql(e.target.value)}
                                placeholder="SELECT COUNT(*) FROM accounts WHERE status = 'active'"
                                rows={3}
                                className="border-border bg-background focus:ring-ring placeholder:text-muted-foreground w-full resize-y rounded-md border px-3 py-2 font-mono text-xs focus:ring-1 focus:outline-hidden"
                            />
                        </div>
                        <div className="flex justify-end gap-2">
                            <Button
                                variant="outline"
                                size="sm"
                                onClick={() => {
                                    setShowAdd(false);
                                    setNewQ('');
                                    setNewSql('');
                                }}
                            >
                                Cancel
                            </Button>
                            <Button size="sm" onClick={addPair} disabled={adding || !newQ.trim() || !newSql.trim()}>
                                {adding ? (
                                    <>
                                        <Spinner className="h-3 w-3" /> Adding…
                                    </>
                                ) : (
                                    'Add Example'
                                )}
                            </Button>
                        </div>
                    </CardBody>
                </Card>
            )}

            {filtered.length === 0 ? (
                <div className="text-muted-foreground py-12 text-center">
                    <p className="text-sm">
                        {pairs.length === 0 ? 'No training examples yet.' : 'No results match your search.'}
                    </p>
                    <p className="mt-1 text-xs">
                        {pairs.length === 0
                            ? 'They are created automatically after each successful database query.'
                            : ''}
                    </p>
                </div>
            ) : (
                <div className="space-y-2.5">
                    {filtered.map((pair) => (
                        <Card key={pair.id} className="group">
                            <CardBody className="space-y-2 py-3">
                                <div className="flex items-start justify-between gap-3">
                                    <div className="min-w-0 flex-1 space-y-2">
                                        <div className="flex items-start gap-2">
                                            <span className="text-muted-foreground mt-0.5 shrink-0 text-[10px] font-bold tracking-wide uppercase">
                                                Q
                                            </span>
                                            <p className="text-xs font-medium">{pair.question}</p>
                                        </div>
                                        <div className="flex items-start gap-2">
                                            <span className="text-primary mt-0.5 shrink-0 text-[10px] font-bold tracking-wide uppercase">
                                                SQL
                                            </span>
                                            <pre className="text-muted-foreground font-mono text-[11px] break-all whitespace-pre-wrap">
                                                {pair.sql}
                                            </pre>
                                        </div>
                                        {pair.createdAt && (
                                            <p className="text-muted-foreground/60 text-[10px]">
                                                {new Date(pair.createdAt).toLocaleString()}
                                            </p>
                                        )}
                                    </div>
                                    {isAdmin && (
                                        <button
                                            onClick={() => deletePair(pair.id)}
                                            className="text-muted-foreground hover:text-destructive hover:bg-destructive/10 shrink-0 rounded p-1.5 opacity-0 transition-all group-hover:opacity-100"
                                            title="Remove example"
                                        >
                                            <Trash className="h-3 w-3" />
                                        </button>
                                    )}
                                </div>
                            </CardBody>
                        </Card>
                    ))}
                    {filtered.length < pairs.length && (
                        <p className="text-muted-foreground pt-1 text-center text-xs">
                            Showing {filtered.length} of {pairs.length} pairs
                        </p>
                    )}
                </div>
            )}
        </div>
    );
}

const TABS = [
    { id: 'index', label: 'Schema Index', icon: '🗄️' },
    { id: 'pairs', label: 'Training Pairs', icon: '🎓' },
];

export default function DatabaseSettingsPage() {
    const { user } = useAuth();
    const [tab, setTab] = useState('index');
    const { toasts, dismiss } = useToast();
    const isAdmin = ['tenant_admin', 'platform_admin'].includes(user?.role);

    return (
        <div className="scrollbar-thin h-full overflow-y-auto">
            <div className="mx-auto max-w-3xl space-y-6 px-4 py-6 sm:px-6">
                <div>
                    <h1 className="font-display text-xl font-bold">Database Settings</h1>
                    <p className="text-muted-foreground mt-1 text-sm">
                        Manage your schema index and training data for AI-powered database queries
                    </p>
                </div>

                <div className="bg-secondary/60 flex w-fit gap-1 rounded-lg p-1">
                    {TABS.map((t) => (
                        <button
                            key={t.id}
                            onClick={() => setTab(t.id)}
                            className={cn(
                                'flex items-center gap-2 rounded-md px-3 py-1.5 text-sm font-medium transition-colors',
                                tab === t.id
                                    ? 'bg-card text-foreground shadow-xs'
                                    : 'text-muted-foreground hover:text-foreground',
                            )}
                        >
                            <span>{t.icon}</span>
                            {t.label}
                        </button>
                    ))}
                </div>

                {tab === 'index' && <SchemaIndexTab isAdmin={isAdmin} />}
                {tab === 'pairs' && <TrainingPairsTab isAdmin={isAdmin} />}
            </div>
            <ToastContainer toasts={toasts} dismiss={dismiss} />
        </div>
    );
}
