import { useState, useEffect } from 'react';
import { Button, Input, Textarea, Card, CardContent, Badge, Spinner, FormField, Separator } from '../components/ui';
import { useToast } from '../hooks/useToast';
import { ToastContainer } from '../components/ui';
import { useAuth } from '../context/AuthContext';
import { cn } from '../lib/utils';
import api from '../lib/api';
import { CircleAlert, Layers } from 'lucide-react';

const PRIORITY_VARIANT = { high: 'destructive', medium: 'default', low: 'secondary' };
const SENTIMENT_EMOJI = { positive: '😊', neutral: '😐', negative: '😞' };

function fmtDate(iso) {
    if (!iso) return '';
    const d = new Date(iso);
    const now = new Date();
    const diff = (now - d) / 1000;
    if (diff < 60) return 'just now';
    if (diff < 3600) return Math.floor(diff / 60) + 'm ago';
    if (diff < 86400) return Math.floor(diff / 3600) + 'h ago';
    return d.toLocaleDateString();
}

function ConfigBanner({ config, onTest, testing, onSettingsClick }) {
    if (config === null) return null;
    if (!config?.isConfigured) {
        return (
            <div className="mx-4 mt-4 flex items-start gap-3 rounded-lg border border-amber-500/30 bg-amber-500/10 px-4 py-3 sm:mx-5">
                <CircleAlert className="h-4 w-4" />
                <p className="flex-1 text-xs text-amber-300">
                    Email not configured.
                    {onSettingsClick && (
                        <button onClick={onSettingsClick} className="ml-1 underline">
                            Configure in Email Settings →
                        </button>
                    )}
                </p>
            </div>
        );
    }
    return (
        <div className="border-primary/20 bg-primary/5 mx-4 mt-4 flex flex-wrap items-center gap-3 rounded-lg border px-4 py-2.5 sm:mx-5">
            <div className="flex min-w-0 flex-1 items-center gap-2">
                <div className="h-2 w-2 shrink-0 rounded-full bg-green-500" />
                <p className="text-primary truncate text-xs">
                    <span className="font-medium">{config.email_address}</span>
                    <span className="text-muted-foreground ml-2 hidden sm:inline">
                        IMAP :{config.imap_port} · SMTP :{config.smtp_port}
                    </span>
                </p>
            </div>
            <Button variant="outline" size="sm" onClick={onTest} disabled={testing}>
                {testing ? <Spinner /> : 'Test Connection'}
            </Button>
        </div>
    );
}

export default function EmailPage() {
    const { user } = useAuth();
    const [logs, setLogs] = useState([]);
    const [total, setTotal] = useState(0);
    const [page, setPage] = useState(1);
    const [loadingLogs, setLoadingLogs] = useState(true);
    const [config, setConfig] = useState(null);
    const [tab, setTab] = useState('inbox');
    const [processing, setProcessing] = useState(false);
    const [testing, setTesting] = useState(false);
    const [expandedLog, setExpandedLog] = useState(null);

    const [to, setTo] = useState('');
    const [subject, setSubject] = useState('');
    const [cc, setCc] = useState('');
    const [body, setBody] = useState('');
    const [prompt, setPrompt] = useState('');
    const [generating, setGenerating] = useState(false);
    const [sending, setSending] = useState(false);

    const { toast, toasts, dismiss } = useToast();
    const isAdmin = ['tenant_admin', 'platform_admin'].includes(user?.role);
    const LIMIT = 30;

    const loadLogs = async (p = 1) => {
        setLoadingLogs(true);
        try {
            const direction = tab === 'inbox' ? 'inbound' : tab === 'outbox' ? 'outbound' : undefined;
            const params = { page: p, limit: LIMIT };
            if (direction) params.direction = direction;
            const res = await api.get('/email/logs', { params });
            setLogs(res.data.logs || []);
            setTotal(res.data.total || 0);
            setPage(p);
        } catch {
            setLogs([]);
        } finally {
            setLoadingLogs(false);
        }
    };

    const loadConfig = async () => {
        try {
            const r = await api.get('/email/config');
            setConfig(r.data);
        } catch {
            setConfig({ isConfigured: false });
        }
    };

    useEffect(() => {
        loadConfig();
    }, []);
    useEffect(() => {
        if (tab !== 'compose') loadLogs(1);
    }, [tab]);

    const testConnection = async () => {
        setTesting(true);
        try {
            const r = await api.post('/email/config/test');
            toast({
                title: r.data.smtp && r.data.imap ? '✓ Connection successful' : 'Partial failure',
                variant: r.data.smtp && r.data.imap ? 'default' : 'destructive',
            });
        } catch (err) {
            toast({ title: 'Test failed', description: err.response?.data?.message, variant: 'destructive' });
        } finally {
            setTesting(false);
        }
    };

    const processInbox = async () => {
        setProcessing(true);
        try {
            const r = await api.post('/email/process-inbox');
            toast({ title: `Fetched ${r.data.processed} emails` });
            if (tab === 'inbox') loadLogs(1);
        } catch (err) {
            toast({ title: 'Fetch failed', description: err.response?.data?.message, variant: 'destructive' });
        } finally {
            setProcessing(false);
        }
    };

    const generateDraft = async () => {
        if (!prompt.trim()) return;
        setGenerating(true);
        try {
            const r = await api.post('/email/draft', { prompt, to, subject });
            setBody(r.data.draft);
        } catch (err) {
            toast({ title: 'Error', description: err.response?.data?.message, variant: 'destructive' });
        } finally {
            setGenerating(false);
        }
    };

    const sendEmail = async () => {
        if (!to || !subject || !body) return;
        setSending(true);
        try {
            await api.post('/email/send', { to, subject, body, cc: cc || undefined });
            toast({ title: 'Email sent' });
            setTo('');
            setSubject('');
            setCc('');
            setBody('');
            setPrompt('');
            setTab('outbox');
        } catch (err) {
            toast({ title: 'Send failed', description: err.response?.data?.message, variant: 'destructive' });
        } finally {
            setSending(false);
        }
    };

    const inbox = logs.filter((l) => l.direction === 'inbound');
    const outbox = logs.filter((l) => l.direction === 'outbound');
    const totalPages = Math.ceil(total / LIMIT);

    const TABS = [
        { key: 'inbox', label: 'Inbox', count: tab === 'inbox' ? total : undefined },
        { key: 'outbox', label: 'Sent', count: tab === 'outbox' ? total : undefined },
        { key: 'compose', label: 'Compose' },
    ];

    return (
        <div className="flex h-full flex-col overflow-hidden">
            <div className="border-border flex shrink-0 items-center justify-between border-b px-4 py-4 sm:px-5">
                <h1 className="font-display text-xl font-bold">Email</h1>
                <div className="flex items-center gap-2">
                    {tab !== 'compose' && (
                        <Button
                            variant="outline"
                            size="sm"
                            onClick={processInbox}
                            disabled={processing || !config?.isConfigured}
                        >
                            {processing ? (
                                <Spinner />
                            ) : (
                                <svg
                                    width="13"
                                    height="13"
                                    viewBox="0 0 24 24"
                                    fill="none"
                                    stroke="currentColor"
                                    strokeWidth="2"
                                >
                                    <path d="M21.5 2v6h-6M2.5 22v-6h6M2 11.5a10 10 0 0 1 18.8-4.3M22 12.5a10 10 0 0 1-18.8 4.2" />
                                </svg>
                            )}
                            <span className="hidden sm:inline">{processing ? 'Fetching…' : 'Fetch Inbox'}</span>
                        </Button>
                    )}
                    <Button size="sm" onClick={() => setTab('compose')}>
                        <svg
                            width="13"
                            height="13"
                            viewBox="0 0 24 24"
                            fill="none"
                            stroke="currentColor"
                            strokeWidth="2"
                        >
                            <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7" />
                            <path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z" />
                        </svg>
                        <span className="hidden sm:inline">Compose</span>
                    </Button>
                </div>
            </div>

            <ConfigBanner config={config} onTest={testConnection} testing={testing} />

            <div className="border-border mt-2 flex shrink-0 border-b px-1">
                {TABS.map(({ key, label, count }) => (
                    <button
                        key={key}
                        onClick={() => setTab(key)}
                        className={cn(
                            'flex items-center gap-1.5 border-b-2 px-3 py-2.5 text-sm font-medium transition-colors sm:px-5',
                            tab === key
                                ? 'border-primary text-primary'
                                : 'text-muted-foreground hover:text-foreground border-transparent',
                        )}
                    >
                        {label}
                        {count !== undefined && count > 0 && (
                            <span className="bg-primary/20 text-primary rounded-full px-1.5 text-[10px]">{count}</span>
                        )}
                    </button>
                ))}
            </div>

            <div className="scrollbar-thin flex-1 overflow-y-auto">
                {tab !== 'compose' && (
                    <div className="space-y-3 p-4 sm:p-5">
                        {loadingLogs ? (
                            <div className="flex justify-center py-16">
                                <Spinner className="text-primary h-5 w-5" />
                            </div>
                        ) : logs.length === 0 ? (
                            <div className="py-16 text-center">
                                <p className="text-muted-foreground text-sm">
                                    {tab === 'inbox'
                                        ? 'No inbound emails. Click "Fetch Inbox" to pull new emails.'
                                        : 'No sent emails yet.'}
                                </p>
                            </div>
                        ) : (
                            <>
                                {logs.map((email) => (
                                    <Card
                                        key={email._id}
                                        className={cn(
                                            'hover:border-border/80 cursor-pointer transition-all',
                                            expandedLog === email._id && 'border-primary/40',
                                        )}
                                    >
                                        <CardContent
                                            className="p-4"
                                            onClick={() => setExpandedLog(expandedLog === email._id ? null : email._id)}
                                        >
                                            <div className="flex items-start justify-between gap-3">
                                                <div className="min-w-0 flex-1">
                                                    <p className="truncate text-sm font-medium">
                                                        {email.subject || '(no subject)'}
                                                    </p>
                                                    <p className="text-muted-foreground mt-0.5 truncate text-xs">
                                                        {tab === 'inbox' ? `From: ${email.from}` : `To: ${email.to}`}
                                                        {isAdmin && email.userId && (
                                                            <span className="text-primary/70 ml-2">
                                                                · {email.userId.name || email.userId.email}
                                                            </span>
                                                        )}
                                                    </p>
                                                </div>
                                                <div className="flex shrink-0 items-center gap-1.5">
                                                    {email.analysis?.priority && (
                                                        <Badge
                                                            variant={
                                                                PRIORITY_VARIANT[email.analysis.priority] || 'secondary'
                                                            }
                                                            className="hidden text-[10px] sm:flex"
                                                        >
                                                            {email.analysis.priority}
                                                        </Badge>
                                                    )}
                                                    {email.analysis?.sentiment && (
                                                        <span className="text-sm leading-none">
                                                            {SENTIMENT_EMOJI[email.analysis.sentiment]}
                                                        </span>
                                                    )}
                                                    <span className="text-muted-foreground text-[10px]">
                                                        {fmtDate(email.createdAt)}
                                                    </span>
                                                </div>
                                            </div>

                                            {email.analysis?.summary && (
                                                <p className="text-muted-foreground mt-2 text-xs leading-relaxed">
                                                    {email.analysis.summary}
                                                </p>
                                            )}

                                            {email.analysis?.category && (
                                                <div className="mt-2 flex flex-wrap items-center gap-2">
                                                    <Badge variant="outline" className="text-[10px]">
                                                        {email.analysis.category}
                                                    </Badge>
                                                    {email.analysis.suggested_action && (
                                                        <Badge variant="secondary" className="font-mono text-[10px]">
                                                            {email.analysis.suggested_action}
                                                        </Badge>
                                                    )}
                                                </div>
                                            )}

                                            {expandedLog === email._id && email.body && (
                                                <div className="border-border mt-3 border-t pt-3">
                                                    <p className="text-muted-foreground scrollbar-thin max-h-48 overflow-y-auto font-mono text-xs leading-relaxed whitespace-pre-wrap">
                                                        {email.body}
                                                    </p>
                                                </div>
                                            )}
                                        </CardContent>
                                    </Card>
                                ))}

                                {totalPages > 1 && (
                                    <div className="flex items-center justify-center gap-3 pt-4">
                                        <Button
                                            variant="outline"
                                            size="sm"
                                            disabled={page === 1}
                                            onClick={() => loadLogs(page - 1)}
                                        >
                                            ← Prev
                                        </Button>
                                        <span className="text-muted-foreground text-xs">
                                            {page} / {totalPages}
                                        </span>
                                        <Button
                                            variant="outline"
                                            size="sm"
                                            disabled={page >= totalPages}
                                            onClick={() => loadLogs(page + 1)}
                                        >
                                            Next →
                                        </Button>
                                    </div>
                                )}
                            </>
                        )}
                    </div>
                )}

                {tab === 'compose' && (
                    <div className="mx-auto max-w-2xl space-y-4 p-4 sm:p-6">
                        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                            <FormField label="To" className="sm:col-span-2">
                                <Input
                                    value={to}
                                    onChange={(e) => setTo(e.target.value)}
                                    placeholder="recipient@example.com"
                                    type="email"
                                />
                            </FormField>
                            <FormField label="Subject">
                                <Input
                                    value={subject}
                                    onChange={(e) => setSubject(e.target.value)}
                                    placeholder="Subject"
                                />
                            </FormField>
                            <FormField label="CC (optional)">
                                <Input
                                    value={cc}
                                    onChange={(e) => setCc(e.target.value)}
                                    placeholder="cc@example.com"
                                />
                            </FormField>
                        </div>

                        <Separator />

                        <div className="bg-secondary/40 space-y-3 rounded-lg p-4">
                            <p className="text-muted-foreground text-xs font-semibold tracking-wider uppercase">
                                AI Draft Generator
                            </p>
                            <Textarea
                                value={prompt}
                                onChange={(e) => setPrompt(e.target.value)}
                                placeholder="e.g., Follow up on the Q4 proposal sent last week, ask if they need more info…"
                                className="h-16"
                            />
                            <Button
                                variant="outline"
                                size="sm"
                                onClick={generateDraft}
                                disabled={generating || !prompt.trim()}
                            >
                                {generating ? <Spinner /> : <Layers className="h-3 w-3" />}
                                Generate Draft
                            </Button>
                        </div>

                        <FormField label="Message">
                            <Textarea
                                value={body}
                                onChange={(e) => setBody(e.target.value)}
                                placeholder="Email body…"
                                className="h-48"
                            />
                        </FormField>

                        <div className="flex flex-wrap items-center gap-3">
                            <Button
                                onClick={sendEmail}
                                disabled={sending || !to || !subject || !body || !config?.isConfigured}
                            >
                                {sending ? (
                                    <Spinner />
                                ) : (
                                    <svg
                                        width="13"
                                        height="13"
                                        viewBox="0 0 24 24"
                                        fill="none"
                                        stroke="currentColor"
                                        strokeWidth="2"
                                    >
                                        <line x1="22" y1="2" x2="11" y2="13" />
                                        <polygon points="22 2 15 22 11 13 2 9 22 2" />
                                    </svg>
                                )}
                                Send Email
                            </Button>
                            <Button
                                variant="ghost"
                                size="sm"
                                onClick={() => {
                                    setTo('');
                                    setSubject('');
                                    setCc('');
                                    setBody('');
                                    setPrompt('');
                                }}
                            >
                                Clear
                            </Button>
                            {!config?.isConfigured && (
                                <p className="text-xs text-amber-400">Email not configured — contact your admin</p>
                            )}
                        </div>
                    </div>
                )}
            </div>

            <ToastContainer toasts={toasts} dismiss={dismiss} />
        </div>
    );
}
