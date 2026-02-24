import { useState, useEffect, useRef, useCallback } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { Button, Input, Select, Badge, Spinner, Modal } from '../components/ui';
import { useToast } from '../hooks/useToast';
import { ToastContainer } from '../components/ui';
import { cn } from '../lib/utils';
import api from '../lib/api';
import DataVisualizer from '../components/DataVisualizer';
import { Prism as SyntaxHighlighter } from 'react-syntax-highlighter';
import { oneDark } from 'react-syntax-highlighter/dist/esm/styles/prism';
import {
    Archive,
    ArchiveIcon,
    ArrowLeft,
    Funnel,
    Mic,
    MicOff,
    Minimize2,
    Plus,
    Send,
    SquareCheckBig,
    SquarePen,
    SquareStop,
    Trash,
    TriangleAlert,
    Wrench,
} from 'lucide-react';

const MODE_LABELS = { chat: 'Chat', document: 'Document Q&A', database: 'Database Query' };
const MODE_ICONS = { chat: '💬', document: '📄', database: '🗄️' };

function useVoiceInput({ onTranscript, onFinalTranscript }) {
    const [listening, setListening] = useState(false);
    const [supported, setSupported] = useState(false);
    const [error, setError] = useState(null);
    const recogRef = useRef(null);
    const stoppedManuallyRef = useRef(false);

    useEffect(() => {
        const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
        if (SpeechRecognition) {
            setSupported(true);
            const recog = new SpeechRecognition();
            recog.continuous = false;
            recog.interimResults = true;
            recog.lang = 'en-US';

            recog.onresult = (e) => {
                let interim = '';
                let final = '';
                for (let i = e.resultIndex; i < e.results.length; i++) {
                    const transcript = e.results[i][0].transcript;
                    if (e.results[i].isFinal) final += transcript;
                    else interim += transcript;
                }
                if (interim) onTranscript?.(interim);
                if (final) onFinalTranscript?.(final);
            };

            recog.onend = () => {
                setListening(false);
                if (!stoppedManuallyRef.current) {
                    // auto-ended (silence)
                }
                stoppedManuallyRef.current = false;
            };

            recog.onerror = (e) => {
                if (e.error !== 'no-speech' && e.error !== 'aborted') {
                    setError(
                        e.error === 'not-allowed'
                            ? 'Microphone access denied. Check browser permissions.'
                            : `Voice error: ${e.error}`,
                    );
                }
                setListening(false);
            };

            recogRef.current = recog;
        }

        return () => {
            recogRef.current?.abort();
        };
    }, []);

    const start = useCallback(() => {
        if (!recogRef.current || listening) return;
        setError(null);
        stoppedManuallyRef.current = false;
        try {
            recogRef.current.start();
            setListening(true);
        } catch (e) {
            setError('Could not start microphone.');
        }
    }, [listening]);

    const stop = useCallback(() => {
        if (!recogRef.current || !listening) return;
        stoppedManuallyRef.current = true;
        recogRef.current.stop();
        setListening(false);
    }, [listening]);

    const toggle = useCallback(() => {
        listening ? stop() : start();
    }, [listening, start, stop]);

    return { listening, supported, error, toggle, stop };
}

function RenameModal({ session, onClose, onSave }) {
    const [title, setTitle] = useState('');
    const ref = useRef(null);
    useEffect(() => {
        setTitle(session?.title || '');
        setTimeout(() => ref.current?.focus(), 50);
    }, [session]);
    if (!session) return null;
    return (
        <Modal open title="Rename Chat" onClose={onClose}>
            <div className="space-y-4">
                <Input
                    ref={ref}
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    onKeyDown={(e) => {
                        if (e.key === 'Enter' && title.trim()) {
                            onSave(title.trim());
                            onClose();
                        }
                    }}
                    placeholder="Chat name"
                />
                <div className="flex justify-end gap-2">
                    <Button variant="outline" size="sm" onClick={onClose}>
                        Cancel
                    </Button>
                    <Button
                        size="sm"
                        disabled={!title.trim()}
                        onClick={() => {
                            if (title.trim()) {
                                onSave(title.trim());
                                onClose();
                            }
                        }}
                    >
                        Save
                    </Button>
                </div>
            </div>
        </Modal>
    );
}

function DocFilterModal({ docs, selected, onClose, onApply }) {
    const [local, setLocal] = useState(selected);
    const toggle = (src) => setLocal((prev) => (prev.includes(src) ? prev.filter((s) => s !== src) : [...prev, src]));
    return (
        <Modal open title="Filter Documents" onClose={onClose}>
            <div className="space-y-4">
                <p className="text-muted-foreground text-xs">
                    Select which indexed documents to search. Leave all un-checked to search across all your documents.
                </p>
                <div className="scrollbar-thin max-h-64 space-y-2 overflow-y-auto pr-1">
                    {docs.length === 0 ? (
                        <p className="text-muted-foreground py-4 text-center text-sm">No documents indexed yet.</p>
                    ) : (
                        docs.map((doc) => (
                            <label
                                key={doc.source}
                                className="hover:bg-secondary flex cursor-pointer items-center gap-2.5 rounded-lg px-2 py-1.5"
                            >
                                <input
                                    type="checkbox"
                                    checked={local.includes(doc.source)}
                                    onChange={() => toggle(doc.source)}
                                    className="accent-primary"
                                />
                                <span className="text-xs">{doc.source}</span>
                            </label>
                        ))
                    )}
                </div>
                <div className="flex justify-between gap-2">
                    <Button variant="outline" size="sm" onClick={() => setLocal([])}>
                        Clear {local.length > 0 ? `(${local.length})` : ''}
                    </Button>
                    <div className="flex gap-2">
                        <Button variant="outline" size="sm" onClick={onClose}>
                            Cancel
                        </Button>
                        <Button
                            size="sm"
                            onClick={() => {
                                onApply(local);
                                onClose();
                            }}
                        >
                            Apply
                        </Button>
                    </div>
                </div>
            </div>
        </Modal>
    );
}

function McpToolSelectorModal({ tools, selectedTools, onClose, onApply }) {
    const [local, setLocal] = useState(new Set(selectedTools));

    const groups = {};
    for (const tool of tools) {
        const desc = tool.function?.description || '';
        const serverMatch = desc.match(/^\[([^\]]+)\]/);
        const serverName = serverMatch ? serverMatch[1] : 'Unknown Server';
        if (!groups[serverName]) groups[serverName] = [];
        groups[serverName].push(tool);
    }

    const toggle = (name) =>
        setLocal((prev) => {
            const next = new Set(prev);
            next.has(name) ? next.delete(name) : next.add(name);
            return next;
        });

    const allNames = tools.map((t) => t.function?.name).filter(Boolean);
    const allSelected = allNames.every((n) => local.has(n));
    const toggleAll = () => setLocal(allSelected ? new Set() : new Set(allNames));

    return (
        <Modal open title="Select MCP Tools" onClose={onClose}>
            <div className="space-y-4">
                <p className="text-muted-foreground text-xs">
                    Check the tools you want available for this conversation. Leave all unchecked to let the AI pick
                    from every tool automatically.
                </p>

                <div className="border-border flex items-center justify-between border-b pb-2">
                    <span className="text-muted-foreground text-xs">
                        {local.size === 0
                            ? 'Auto mode — all tools available'
                            : `${local.size} tool${local.size !== 1 ? 's' : ''} selected`}
                    </span>
                    <button onClick={toggleAll} className="text-primary text-xs hover:underline">
                        {allSelected ? 'Clear all' : 'Select all'}
                    </button>
                </div>

                <div className="scrollbar-thin max-h-72 space-y-4 overflow-y-auto pr-1">
                    {Object.entries(groups).map(([serverName, serverTools]) => (
                        <div key={serverName}>
                            <p className="text-muted-foreground mb-1.5 text-[10px] font-semibold tracking-wider uppercase">
                                {serverName}
                            </p>
                            <div className="space-y-1">
                                {serverTools.map((tool) => {
                                    const name = tool.function?.name;
                                    const desc = tool.function?.description?.replace(/^\[[^\]]+\]\s*/, '') || name;
                                    return (
                                        <label
                                            key={name}
                                            className="hover:bg-secondary flex cursor-pointer items-start gap-2.5 rounded-lg px-2 py-1.5"
                                        >
                                            <input
                                                type="checkbox"
                                                checked={local.has(name)}
                                                onChange={() => toggle(name)}
                                                className="accent-primary mt-0.5 shrink-0"
                                            />
                                            <div className="min-w-0">
                                                <p className="truncate font-mono text-[11px] font-medium">
                                                    {name?.split('__').slice(2).join('__') || name}
                                                </p>
                                                <p className="text-muted-foreground text-[10px] leading-relaxed">
                                                    {desc}
                                                </p>
                                            </div>
                                        </label>
                                    );
                                })}
                            </div>
                        </div>
                    ))}
                </div>

                <div className="border-border flex justify-end gap-2 border-t pt-3">
                    <Button variant="outline" size="sm" onClick={onClose}>
                        Cancel
                    </Button>
                    <Button
                        size="sm"
                        onClick={() => {
                            onApply([...local]);
                            onClose();
                        }}
                    >
                        {local.size === 0 ? 'Use auto mode' : `Use ${local.size} tool${local.size !== 1 ? 's' : ''}`}
                    </Button>
                </div>
            </div>
        </Modal>
    );
}

function McpToolsModal({ tools, onClose }) {
    return (
        <Modal open title="Available MCP Tools" onClose={onClose}>
            <div className="space-y-3">
                {tools.length === 0 ? (
                    <div className="py-6 text-center">
                        <p className="text-muted-foreground text-sm">No tools discovered yet.</p>
                        <p className="text-muted-foreground mt-1 text-xs">
                            Go to <strong className="text-foreground">Settings → MCP Servers</strong> to configure.
                        </p>
                    </div>
                ) : (
                    tools.map((tool, i) => (
                        <div key={i} className="border-border rounded-lg border p-3">
                            <p className="font-mono text-xs font-medium">{tool.function?.name}</p>
                            <p className="text-muted-foreground mt-0.5 text-xs">{tool.function?.description}</p>
                        </div>
                    ))
                )}
            </div>
        </Modal>
    );
}

function RateLimitBanner({ retryAfter, onDismiss }) {
    const [secs, setSecs] = useState(retryAfter);
    useEffect(() => {
        if (secs <= 0) {
            onDismiss();
            return;
        }
        const t = setTimeout(() => setSecs((s) => s - 1), 1000);
        return () => clearTimeout(t);
    }, [secs, onDismiss]);
    return (
        <div className="mx-3 mb-2 flex items-center gap-2.5 rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 sm:mx-5">
            <TriangleAlert className="h-4 w-4" />
            <div className="flex-1 text-xs">
                <span className="font-semibold text-amber-300">Rate limit reached.</span>
                <span className="ml-1 text-amber-200/80">Retrying automatically in {secs}s…</span>
            </div>
            <button onClick={onDismiss} className="text-xs text-amber-400 hover:text-amber-200">
                ✕
            </button>
        </div>
    );
}

function Message({ msg }) {
    const isUser = msg.role === 'user';
    const isCompression = msg.isCompressed || msg.content?.startsWith('## Conversation Summary');

    if (isCompression) {
        return (
            <div className="flex justify-center">
                <div className="border-border bg-secondary/50 max-w-xl rounded-xl border px-4 py-3 text-center">
                    <p className="text-muted-foreground mb-1 text-[10px] font-semibold tracking-wider uppercase">
                        🗜 Conversation compressed
                    </p>
                    <p className="text-muted-foreground text-[11px]">
                        Earlier messages were summarized to save context space.
                    </p>
                </div>
            </div>
        );
    }

    return (
        <div className={cn('flex gap-2.5 sm:gap-3', isUser && 'flex-row-reverse')}>
            <div
                className={cn(
                    'flex h-7 w-7 shrink-0 items-center justify-center rounded-full border text-xs',
                    isUser
                        ? 'bg-primary/20 border-primary/30 text-primary'
                        : 'bg-secondary border-border text-muted-foreground',
                )}
            >
                {isUser ? 'U' : 'AI'}
            </div>
            <div
                className={cn(
                    'max-w-[85%] rounded-xl border px-3.5 py-2.5 sm:max-w-[78%]',
                    isUser ? 'bg-primary/10 border-primary/20 text-foreground' : 'bg-secondary border-border',
                )}
            >
                {isUser ? (
                    <p className="text-sm whitespace-pre-wrap">{msg.content}</p>
                ) : (
                    <>
                        <div className="prose prose-sm prose-invert prose-code:text-xs max-w-none break-all">
                            <ReactMarkdown
                                remarkPlugins={[remarkGfm]}
                                components={{
                                    code({ node, inline, className, children, ...props }) {
                                        const match = /language-(\w+)/.exec(className || '');
                                        return !inline && match ? (
                                            <SyntaxHighlighter
                                                style={oneDark}
                                                language={match[1]}
                                                PreTag="div"
                                                customStyle={{
                                                    margin: '1em 0',
                                                    borderRadius: '8px',
                                                    fontSize: '0.85rem',
                                                }}
                                                {...props}
                                            >
                                                {String(children).replace(/\n$/, '')}
                                            </SyntaxHighlighter>
                                        ) : (
                                            <code className="rounded bg-gray-800 px-1 text-pink-400" {...props}>
                                                {children}
                                            </code>
                                        );
                                    },
                                }}
                            >
                                {msg.content}
                            </ReactMarkdown>
                        </div>
                        <DataVisualizer content={msg.content} />
                    </>
                )}
            </div>
        </div>
    );
}

function MicButton({ listening, supported, onClick, disabled }) {
    if (!supported) return null;
    return (
        <button
            type="button"
            onClick={onClick}
            disabled={disabled}
            title={listening ? 'Stop recording' : 'Voice input'}
            className={cn(
                'relative flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border transition-all duration-200',
                listening
                    ? 'border-red-500/60 bg-red-500/15 text-red-400 hover:bg-red-500/25'
                    : 'border-border text-muted-foreground hover:text-foreground hover:border-primary/40 hover:bg-secondary',
                disabled && 'cursor-not-allowed opacity-40',
            )}
        >
            {listening && (
                <span className="absolute inset-0 animate-ping rounded-lg border border-red-500/50 opacity-60" />
            )}
            {listening ? <MicOff className="relative z-10 h-3.5 w-3.5" /> : <Mic className="h-3.5 w-3.5" />}
        </button>
    );
}

export default function ChatPage() {
    const [sessions, setSessions] = useState([]);
    const [activeSession, setActiveSession] = useState(null);
    const [loadingSessions, setLoadingSessions] = useState(true);
    const [showArchived, setShowArchived] = useState(false);

    const [input, setInput] = useState('');
    const [sending, setSending] = useState(false);
    const [streamingContent, setStreamingContent] = useState('');
    const [statusMsg, setStatusMsg] = useState('');
    const [rateLimitSecs, setRateLimitSecs] = useState(null);
    const [tokenInfo, setTokenInfo] = useState(null);

    const [tenantModels, setTenantModels] = useState([]);
    const [selectedChatModel, setSelectedChatModel] = useState('');
    const [selectedEmbedModel, setSelectedEmbedModel] = useState('');

    const [userDocs, setUserDocs] = useState([]);
    const [sourceFilter, setSourceFilter] = useState([]);
    const [showDocFilter, setShowDocFilter] = useState(false);

    const [renamingSession, setRenamingSession] = useState(null);
    const [newMode, setNewMode] = useState('chat');

    const [sidebarOpen, setSidebarOpen] = useState(false);
    const [showNewPicker, setShowNewPicker] = useState(false);

    const [useMcp, setUseMcp] = useState(false);
    const [mcpTools, setMcpTools] = useState([]);
    const [selectedTools, setSelectedTools] = useState([]);
    const [showMcpSelector, setShowMcpSelector] = useState(false);
    const [showMcpDetails, setShowMcpDetails] = useState(false);

    const [compressing, setCompressing] = useState(false);

    const [interimTranscript, setInterimTranscript] = useState('');

    const messagesEndRef = useRef(null);
    const inputRef = useRef(null);
    const abortRef = useRef(null);
    const { toast, toasts, dismiss } = useToast();

    const voice = useVoiceInput({
        onTranscript: (interim) => setInterimTranscript(interim),
        onFinalTranscript: (final) => {
            setInput((prev) => {
                const base = prev.trimEnd();
                return base ? `${base} ${final}` : final;
            });
            setInterimTranscript('');
        },
    });

    useEffect(() => {
        if (voice.error) toast({ title: voice.error, variant: 'destructive' });
    }, [voice.error]);

    const chatModels = tenantModels.filter((m) => m.model_type === 'chat');
    const embedModels = tenantModels.filter((m) => m.model_type === 'embeddings');

    useEffect(() => {
        loadSessions(false);
        api.get('/tenant/me')
            .then((r) => {
                const models = r.data?.allowed_models || [];
                setTenantModels(models);
                const dc = r.data?.default_chat_model;
                const de = r.data?.default_embedding_model;
                if (dc) setSelectedChatModel(String(dc._id || dc));
                else {
                    const m = models.find((m) => m.model_type === 'chat');
                    if (m) setSelectedChatModel(m._id);
                }
                if (de) setSelectedEmbedModel(String(de._id || de));
                else {
                    const m = models.find((m) => m.model_type === 'embeddings');
                    if (m) setSelectedEmbedModel(m._id);
                }
            })
            .catch(() => {});
        loadUserDocs();
        api.get('/mcp/tools')
            .then((r) => setMcpTools(r.data || []))
            .catch(() => setMcpTools([]));
    }, []);

    useEffect(() => {
        messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }, [activeSession?.messages, streamingContent]);

    const loadSessions = async (archived) => {
        setLoadingSessions(true);
        try {
            const r = await api.get('/chat/sessions', { params: { archived } });
            setSessions(r.data);
        } catch (e) {
        } finally {
            setLoadingSessions(false);
        }
    };

    const loadUserDocs = async () => {
        try {
            const r = await api.get('/documents');
            setUserDocs(r.data);
        } catch {}
    };

    const toggleArchiveView = () => {
        const next = !showArchived;
        setShowArchived(next);
        setActiveSession(null);
        setStreamingContent('');
        loadSessions(next);
    };

    const openSession = async (s) => {
        try {
            const r = await api.get(`/chat/sessions/${s._id}`);
            setActiveSession(r.data);
            setStreamingContent('');
            setStatusMsg('');
            setTokenInfo(null);
            setSourceFilter([]);
            setUseMcp(false);
            setSelectedTools([]);
            setSidebarOpen(false);
        } catch (e) {
            toast({ title: 'Failed to load session', variant: 'destructive' });
        }
    };

    const createSession = async (mode) => {
        try {
            const r = await api.post('/chat/sessions', { mode, model_used: selectedChatModel || null });
            setSessions((prev) => [r.data, ...prev]);
            setActiveSession(r.data);
            setStreamingContent('');
            setStatusMsg('');
            setTokenInfo(null);
            setSourceFilter([]);
            setUseMcp(false);
            setSelectedTools([]);
            setSidebarOpen(false);
            setShowNewPicker(false);
            setTimeout(() => inputRef.current?.focus(), 100);
        } catch (e) {
            toast({ title: 'Failed to create session', variant: 'destructive' });
        }
    };

    const deleteSession = async (id, e) => {
        e.stopPropagation();
        if (!confirm('Delete this chat? This cannot be undone.')) return;
        if (abortRef.current) abortRef.current.abort();
        await api.delete(`/chat/sessions/${id}`);
        setSessions((prev) => prev.filter((s) => s._id !== id));
        if (activeSession?._id === id) {
            setActiveSession(null);
            setStreamingContent('');
        }
    };

    const archiveToggle = async (session, e) => {
        e.stopPropagation();
        const newArchived = !session.archived;
        await api.patch(`/chat/sessions/${session._id}/archive`, { archived: newArchived });
        setSessions((prev) => prev.filter((s) => s._id !== session._id));
        if (activeSession?._id === session._id) {
            setActiveSession(null);
            setStreamingContent('');
        }
        toast({ title: newArchived ? 'Chat archived' : 'Chat restored' });
    };

    const handleRename = async (newTitle) => {
        if (!renamingSession) return;
        try {
            const r = await api.patch(`/chat/sessions/${renamingSession._id}/rename`, { title: newTitle });
            setSessions((prev) => prev.map((s) => (s._id === r.data._id ? { ...s, title: r.data.title } : s)));
            if (activeSession?._id === r.data._id) setActiveSession((prev) => ({ ...prev, title: r.data.title }));
        } catch {
            toast({ title: 'Rename failed', variant: 'destructive' });
        }
    };

    const downloadChat = (format) => {
        if (!activeSession) return;
        const token = localStorage.getItem('token');
        const url = `/api/chat/sessions/${activeSession._id}/export?format=${format}`;
        fetch(url, { headers: { Authorization: `Bearer ${token}` } })
            .then((r) => r.blob())
            .then((blob) => {
                const a = document.createElement('a');
                a.href = URL.createObjectURL(blob);
                a.download = `${activeSession.title.replace(/[^a-z0-9]/gi, '_')}.${format}`;
                a.click();
                URL.revokeObjectURL(a.href);
            })
            .catch(() => toast({ title: 'Download failed', variant: 'destructive' }));
    };

    const handleCompress = async () => {
        if (!activeSession || compressing) return;
        setCompressing(true);
        try {
            const result = await api.post(`/chat/sessions/${activeSession._id}/compress`, {
                model_id: selectedChatModel || null,
            });
            if (result.data.compressed) {
                const r = await api.get(`/chat/sessions/${activeSession._id}`);
                setActiveSession(r.data);
                toast({
                    title: 'Conversation compressed',
                    description: `${result.data.savedMessages} messages → summary. Saved ~${result.data.tokensBefore - result.data.tokensAfter} tokens.`,
                });
            } else {
                toast({ title: 'Nothing to compress', description: result.data.reason });
            }
        } catch {
            toast({ title: 'Compression failed', variant: 'destructive' });
        } finally {
            setCompressing(false);
        }
    };

    const sendMessage = useCallback(async () => {
        if (!input.trim() || !activeSession || sending) return;
        if (voice.listening) voice.stop();
        setInterimTranscript('');

        const content = input.trim();
        setInput('');
        setSending(true);
        setStreamingContent('');
        setStatusMsg('');
        setTokenInfo(null);
        setRateLimitSecs(null);

        setActiveSession((prev) => ({
            ...prev,
            messages: [...prev.messages, { role: 'user', content, timestamp: new Date() }],
        }));

        const payload = { content };
        if (selectedChatModel) payload.chat_model_id = selectedChatModel;
        if (selectedEmbedModel && activeSession.mode !== 'chat') payload.embedding_model_id = selectedEmbedModel;
        if (sourceFilter.length > 0 && activeSession.mode === 'document') payload.source_filter = sourceFilter;
        if (useMcp && activeSession.mode === 'chat') {
            payload.use_mcp = true;
            if (selectedTools.length > 0) payload.selected_tools = selectedTools;
        }

        try {
            abortRef.current = new AbortController();
            const response = await fetch(`/api/chat/sessions/${activeSession._id}/stream`, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    Authorization: `Bearer ${localStorage.getItem('token')}`,
                },
                body: JSON.stringify(payload),
                signal: abortRef.current.signal,
            });

            if (!response.ok) {
                const err = await response.json().catch(() => ({ message: 'Request failed' }));
                if (response.status === 429) {
                    setRateLimitSecs(60);
                    setSending(false);
                    return;
                }
                throw new Error(err.message || 'Request failed');
            }

            const reader = response.body.getReader();
            const decoder = new TextDecoder();
            let buffer = '';

            while (true) {
                const { done, value } = await reader.read();
                if (done) break;
                buffer += decoder.decode(value, { stream: true });
                const parts = buffer.split('\n\n');
                buffer = parts.pop() || '';

                for (const part of parts) {
                    const lines = part.split('\n');
                    let evt = 'message',
                        dataStr = '';
                    for (const line of lines) {
                        if (line.startsWith('event: ')) evt = line.slice(7).trim();
                        else if (line.startsWith('data: ')) dataStr = line.slice(6).trim();
                    }
                    if (!dataStr) continue;
                    let parsed;
                    try {
                        parsed = JSON.parse(dataStr);
                    } catch {
                        continue;
                    }

                    if (evt === 'status') {
                        setStatusMsg(parsed.message || '');
                    } else if (evt === 'chunk') {
                        setStatusMsg('');
                        setStreamingContent((prev) => prev + (parsed.text || ''));
                    } else if (evt === 'usage') {
                        setTokenInfo(parsed);
                    } else if (evt === 'done') {
                        setStreamingContent('');
                        setStatusMsg('');
                        const fullMessages = parsed.messages || [];
                        setActiveSession((prev) => ({ ...prev, title: parsed.session.title, messages: fullMessages }));
                        setSessions((prev) =>
                            prev.map((s) =>
                                s._id === parsed.session._id
                                    ? { ...s, title: parsed.session.title, updatedAt: parsed.session.updatedAt }
                                    : s,
                            ),
                        );
                    } else if (evt === 'error') {
                        setStreamingContent('');
                        setStatusMsg('');
                        if (parsed.isRateLimit) {
                            setRateLimitSecs(parsed.retryAfter || 60);
                        } else {
                            toast({ title: 'Error', description: parsed.message, variant: 'destructive' });
                        }
                        setActiveSession((prev) => ({ ...prev, messages: prev.messages.slice(0, -1) }));
                    }
                }
            }
        } catch (err) {
            if (err.name === 'AbortError') {
                // User cancelled — keep messages as-is
            } else {
                toast({ title: 'Connection error', description: err.message, variant: 'destructive' });
                setActiveSession((prev) => ({ ...prev, messages: prev.messages.slice(0, -1) }));
            }
            setStreamingContent('');
            setStatusMsg('');
        } finally {
            setSending(false);
            abortRef.current = null;
        }
    }, [
        input,
        activeSession,
        sending,
        selectedChatModel,
        selectedEmbedModel,
        sourceFilter,
        useMcp,
        selectedTools,
        voice,
    ]);

    const stopStream = () => {
        if (abortRef.current) abortRef.current.abort();
    };

    const docFilterLabel =
        sourceFilter.length > 0 ? `${sourceFilter.length} doc${sourceFilter.length > 1 ? 's' : ''}` : 'All docs';

    const mcpToolsLabel =
        selectedTools.length === 0
            ? 'Auto'
            : selectedTools.length === 1
              ? selectedTools[0].split('__').slice(2).join('__') || 'tool'
              : `${selectedTools.length} tools`;

    const visibleMessages = (activeSession?.messages || []).filter(
        (m) => m.role !== 'system' || m.isCompressed || m.content?.startsWith('## Conversation Summary'),
    );

    const displayValue =
        voice.listening && interimTranscript ? (input ? `${input} ${interimTranscript}` : interimTranscript) : input;

    return (
        <div className="relative flex h-full overflow-hidden">
            {sidebarOpen && (
                <div className="fixed inset-0 z-30 bg-black/50 md:hidden" onClick={() => setSidebarOpen(false)} />
            )}

            <aside
                className={cn(
                    'border-border bg-card/80 z-40 flex w-64 shrink-0 flex-col border-r transition-transform duration-200',
                    'fixed inset-y-0 left-0 md:relative md:translate-x-0',
                    sidebarOpen ? 'translate-x-0' : '-translate-x-full',
                )}
            >
                <div className="border-border flex items-center justify-between border-b px-3 py-3">
                    <span className="text-sm font-semibold">Chats</span>
                    <div className="flex items-center gap-1">
                        <button
                            onClick={toggleArchiveView}
                            className={cn(
                                'rounded-md p-1.5 text-xs transition-colors',
                                showArchived ? 'text-primary' : 'text-muted-foreground hover:text-foreground',
                            )}
                            title={showArchived ? 'Show active chats' : 'Show archived'}
                        >
                            <Archive className="h-3 w-3" />
                        </button>
                        <button
                            onClick={() => setShowNewPicker(true)}
                            className="text-muted-foreground hover:text-foreground rounded-md p-1.5 transition-colors"
                            title="New chat"
                        >
                            <Plus className="h-4 w-4" />
                        </button>
                    </div>
                </div>

                <div className="scrollbar-thin flex-1 overflow-y-auto py-1">
                    {loadingSessions ? (
                        <div className="flex justify-center pt-8">
                            <Spinner className="h-5 w-5" />
                        </div>
                    ) : sessions.length === 0 ? (
                        <p className="text-muted-foreground px-3 py-6 text-center text-xs">
                            {showArchived ? 'No archived chats.' : 'No chats yet. Create one to start.'}
                        </p>
                    ) : (
                        sessions.map((s) => (
                            <div
                                key={s._id}
                                onClick={() => openSession(s)}
                                className={cn(
                                    'group hover:bg-secondary/60 flex cursor-pointer items-center gap-2 px-3 py-2 transition-colors',
                                    activeSession?._id === s._id && 'bg-secondary',
                                )}
                            >
                                <span className="shrink-0 text-sm">{MODE_ICONS[s.mode] || '💬'}</span>
                                <span className="min-w-0 flex-1 truncate text-xs">{s.title}</span>
                                <div className="flex shrink-0 gap-1 opacity-0 transition-opacity group-hover:opacity-100">
                                    <button
                                        onClick={(e) => {
                                            e.stopPropagation();
                                            setRenamingSession(s);
                                        }}
                                        className="text-muted-foreground hover:text-foreground rounded p-0.5"
                                    >
                                        <SquarePen className="h-3 w-3" />
                                    </button>
                                    <button
                                        onClick={(e) => archiveToggle(s, e)}
                                        className="text-muted-foreground hover:text-foreground rounded p-0.5"
                                    >
                                        <ArchiveIcon className="h-3 w-3" />
                                    </button>
                                    <button
                                        onClick={(e) => deleteSession(s._id, e)}
                                        className="text-muted-foreground hover:text-destructive rounded p-0.5"
                                    >
                                        <Trash className="h-3 w-3" />
                                    </button>
                                </div>
                            </div>
                        ))
                    )}
                </div>

                {activeSession && (
                    <div className="border-border border-t px-3 py-2">
                        <p className="text-muted-foreground mb-1.5 text-[10px] tracking-wider uppercase">Export</p>
                        <div className="flex gap-2">
                            <button
                                onClick={() => downloadChat('txt')}
                                className="text-muted-foreground hover:text-foreground text-xs underline-offset-2 hover:underline"
                            >
                                TXT
                            </button>
                            <button
                                onClick={() => downloadChat('json')}
                                className="text-muted-foreground hover:text-foreground text-xs underline-offset-2 hover:underline"
                            >
                                JSON
                            </button>
                        </div>
                    </div>
                )}
            </aside>

            <div className="flex min-w-0 flex-1 flex-col">
                <div className="border-border flex items-center gap-3 border-b px-3 py-2.5 sm:px-5">
                    <button
                        onClick={() => setSidebarOpen(true)}
                        className="text-muted-foreground hover:text-foreground md:hidden"
                    >
                        <ArrowLeft className="h-4 w-4" />
                    </button>
                    {!activeSession ? (
                        <div className="min-w-0 flex-1">
                            <p className="text-sm font-medium">Cortex Chat</p>
                        </div>
                    ) : (
                        <div className="min-w-0 flex-1">
                            <p className="truncate text-sm font-medium">{activeSession.title}</p>
                            <p className="text-muted-foreground text-[10px]">{MODE_LABELS[activeSession.mode]}</p>
                        </div>
                    )}
                    {activeSession && (
                        <div className="flex items-center gap-2">
                            {chatModels.length > 1 && (
                                <Select
                                    value={selectedChatModel}
                                    onChange={(e) => setSelectedChatModel(e.target.value)}
                                    size="sm"
                                    className="text-xs"
                                >
                                    {chatModels.map((m) => (
                                        <option key={m._id} value={m._id}>
                                            {m.name}
                                        </option>
                                    ))}
                                </Select>
                            )}
                            {embedModels.length > 1 && activeSession.mode !== 'chat' && (
                                <Select
                                    value={selectedEmbedModel}
                                    onChange={(e) => setSelectedEmbedModel(e.target.value)}
                                    className="text-xs"
                                    size="sm"
                                >
                                    {embedModels.map((m) => (
                                        <option key={m._id} value={m._id}>
                                            {m.name}
                                        </option>
                                    ))}
                                </Select>
                            )}

                            <button
                                onClick={handleCompress}
                                disabled={compressing || sending}
                                title="Compress conversation to save context space"
                                className={cn(
                                    'flex items-center gap-1 rounded-full border px-2.5 py-1 text-xs transition-colors',
                                    'border-border text-muted-foreground hover:text-foreground hover:border-primary/30',
                                    compressing && 'cursor-not-allowed opacity-50',
                                )}
                            >
                                {compressing ? <Spinner className="h-3 w-3" /> : <Minimize2 className="h-3 w-3" />}
                                Compress
                            </button>
                        </div>
                    )}
                </div>

                {!activeSession ? (
                    <div className="flex flex-1 flex-col items-center justify-center gap-4 p-6">
                        <div className="text-center">
                            <p className="font-display text-xl font-bold">Cortex Chat</p>
                            <p className="text-muted-foreground mt-1 text-sm">Select a chat or create a new one</p>
                        </div>
                        <Button onClick={() => setShowNewPicker(true)}>New Chat</Button>
                        {showNewPicker && (
                            <Modal open title="New Chat" onClose={() => setShowNewPicker(false)}>
                                <div className="space-y-3">
                                    {['chat', 'document', 'database'].map((mode) => (
                                        <button
                                            key={mode}
                                            onClick={() => createSession(mode)}
                                            className="border-border hover:bg-secondary flex w-full items-center gap-3 rounded-xl border px-4 py-3 text-left transition-colors"
                                        >
                                            <span className="text-2xl">{MODE_ICONS[mode]}</span>
                                            <div>
                                                <p className="text-sm font-medium">{MODE_LABELS[mode]}</p>
                                            </div>
                                        </button>
                                    ))}
                                </div>
                            </Modal>
                        )}
                    </div>
                ) : (
                    <>
                        <div className="border-border bg-card/50 border-b px-3 py-1.5 sm:px-5">
                            <div className="flex flex-wrap items-center gap-2">
                                {activeSession.mode === 'document' && (
                                    <>
                                        <button
                                            onClick={() => setShowDocFilter(true)}
                                            className={cn(
                                                'flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs transition-colors',
                                                sourceFilter.length > 0
                                                    ? 'border-primary/50 bg-primary/10 text-primary'
                                                    : 'border-border text-muted-foreground hover:text-foreground hover:border-primary/30',
                                            )}
                                        >
                                            <Funnel className="h-3 w-3" />
                                            {docFilterLabel}
                                        </button>
                                        {sourceFilter.length > 0 && (
                                            <button
                                                onClick={() => setSourceFilter([])}
                                                className="text-muted-foreground hover:text-foreground text-[10px]"
                                            >
                                                clear
                                            </button>
                                        )}
                                        <button
                                            onClick={loadUserDocs}
                                            className="text-muted-foreground hover:text-foreground ml-auto text-[10px]"
                                        >
                                            ↻ refresh
                                        </button>
                                    </>
                                )}

                                {activeSession.mode === 'chat' && (
                                    <div className="flex flex-wrap items-center gap-2">
                                        <button
                                            onClick={() => {
                                                setUseMcp((v) => !v);
                                                if (useMcp) setSelectedTools([]);
                                            }}
                                            className={cn(
                                                'flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs transition-colors',
                                                useMcp
                                                    ? 'border-violet-500/50 bg-violet-500/10 text-violet-400'
                                                    : 'border-border text-muted-foreground hover:text-foreground hover:border-primary/30',
                                            )}
                                            title={
                                                mcpTools.length === 0
                                                    ? 'No MCP tools — configure in Settings → MCP Servers'
                                                    : 'Toggle MCP agentic mode'
                                            }
                                        >
                                            <Wrench className="h-3 w-3" />
                                            MCP
                                            {mcpTools.length > 0 && (
                                                <span
                                                    className={cn(
                                                        'ml-0.5 rounded-full px-1.5 py-0.5 text-[10px] font-medium',
                                                        useMcp
                                                            ? 'bg-violet-500/30 text-violet-300'
                                                            : 'bg-secondary text-muted-foreground',
                                                    )}
                                                >
                                                    {mcpTools.length}
                                                </span>
                                            )}
                                        </button>

                                        {useMcp && mcpTools.length > 0 && (
                                            <>
                                                <button
                                                    onClick={() => setShowMcpSelector(true)}
                                                    className={cn(
                                                        'flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs transition-colors',
                                                        selectedTools.length > 0
                                                            ? 'border-violet-500/50 bg-violet-500/10 text-violet-300'
                                                            : 'border-border text-muted-foreground hover:text-foreground hover:border-primary/30',
                                                    )}
                                                    title="Choose which tools to use"
                                                >
                                                    <SquareCheckBig className="h-3 w-3" />
                                                    {mcpToolsLabel}
                                                </button>

                                                {selectedTools.length > 0 && (
                                                    <button
                                                        onClick={() => setSelectedTools([])}
                                                        className="text-muted-foreground hover:text-foreground text-[10px]"
                                                        title="Switch back to auto mode"
                                                    >
                                                        reset
                                                    </button>
                                                )}

                                                <button
                                                    onClick={() => setShowMcpDetails(true)}
                                                    className="text-muted-foreground hover:text-foreground border-border hover:bg-secondary rounded-md border px-2 py-1 text-xs transition-colors"
                                                >
                                                    View details
                                                </button>
                                            </>
                                        )}

                                        {useMcp && mcpTools.length === 0 && (
                                            <span className="text-[11px] text-amber-400">
                                                No tools found —{' '}
                                                <a href="/app/settings/mcp" className="underline">
                                                    configure MCP servers
                                                </a>
                                            </span>
                                        )}
                                    </div>
                                )}

                                {tokenInfo && (
                                    <span className="text-muted-foreground ml-auto text-[10px]">
                                        {tokenInfo.total?.toLocaleString()} tokens · {tokenInfo.model}
                                    </span>
                                )}
                            </div>
                        </div>

                        {rateLimitSecs !== null && (
                            <RateLimitBanner retryAfter={rateLimitSecs} onDismiss={() => setRateLimitSecs(null)} />
                        )}

                        <div className="scrollbar-thin flex-1 space-y-5 overflow-y-auto px-3 py-5 sm:px-5">
                            {visibleMessages.length === 0 && !sending && (
                                <div className="pt-10 text-center">
                                    <p className="text-muted-foreground text-sm">
                                        {activeSession.mode === 'document' &&
                                            'Upload documents in the Documents page, then ask questions here.'}
                                        {activeSession.mode === 'database' &&
                                            'Ask questions about your database in plain English.'}
                                        {activeSession.mode === 'chat' && 'Type a message to start the conversation.'}
                                    </p>
                                </div>
                            )}

                            {visibleMessages.map((msg, i) => (
                                <Message key={i} msg={msg} />
                            ))}

                            {sending && (
                                <div className="flex gap-2.5 sm:gap-3">
                                    <div className="bg-secondary border-border text-muted-foreground flex h-7 w-7 shrink-0 items-center justify-center rounded-full border text-xs">
                                        AI
                                    </div>
                                    <div className="bg-secondary border-border max-w-[85%] flex-1 rounded-xl border px-3.5 py-2.5 sm:max-w-[78%]">
                                        {statusMsg && !streamingContent && (
                                            <div className="flex items-center gap-2">
                                                <Spinner className="text-muted-foreground h-3.5 w-3.5 shrink-0" />
                                                <span className="text-muted-foreground text-xs">{statusMsg}</span>
                                            </div>
                                        )}
                                        {streamingContent && (
                                            <div className="prose prose-sm prose-invert prose-code:text-xs max-w-none">
                                                <ReactMarkdown remarkPlugins={[remarkGfm]}>
                                                    {streamingContent}
                                                </ReactMarkdown>
                                                <span className="bg-primary ml-0.5 inline-block h-4 w-1.5 animate-pulse rounded-sm align-middle" />
                                            </div>
                                        )}
                                        {!statusMsg && !streamingContent && (
                                            <div className="flex items-center gap-2">
                                                <div className="flex gap-0.5">
                                                    {[0, 1, 2].map((i) => (
                                                        <div
                                                            key={i}
                                                            className="bg-muted-foreground h-1.5 w-1.5 animate-bounce rounded-full"
                                                            style={{ animationDelay: `${i * 0.15}s` }}
                                                        />
                                                    ))}
                                                </div>
                                            </div>
                                        )}
                                    </div>
                                </div>
                            )}

                            <div ref={messagesEndRef} />
                        </div>

                        <div className="border-border bg-background border-t px-3 py-4 sm:px-5">
                            <div className="mx-auto max-w-4xl">
                                <div
                                    className={cn(
                                        'relative flex flex-col overflow-hidden rounded-2xl border shadow-sm transition-all duration-200',
                                        'bg-secondary/20 focus-within:bg-background focus-within:ring-primary/10 focus-within:border-primary/30 focus-within:ring-2',
                                        voice.listening ? 'border-red-500/50 bg-red-500/5' : 'border-border',
                                    )}
                                >
                                    {voice.listening && (
                                        <div className="animate-in fade-in slide-in-from-top-1 flex items-center gap-2 px-4 pt-3">
                                            <span className="relative flex h-2 w-2">
                                                <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-red-400 opacity-75" />
                                                <span className="relative inline-flex h-2 w-2 rounded-full bg-red-500" />
                                            </span>
                                            <span className="text-[10px] font-bold tracking-widest text-red-500 uppercase">
                                                Listening...
                                            </span>
                                        </div>
                                    )}

                                    <div className="flex items-end gap-2 p-2">
                                        <div className="relative min-w-0 flex-1">
                                            <textarea
                                                ref={inputRef}
                                                value={displayValue}
                                                rows={1}
                                                placeholder={
                                                    voice.listening
                                                        ? "I'm listening..."
                                                        : activeSession.mode === 'database'
                                                          ? 'Ask about your data...'
                                                          : 'Type a message...'
                                                }
                                                className={cn(
                                                    'w-full resize-none bg-transparent px-3 text-sm outline-none',
                                                    'max-h-[200px] leading-relaxed',
                                                    'placeholder:text-muted-foreground/50',
                                                    '[&::-webkit-scrollbar]:hidden',
                                                    '[-ms-overflow-style:none] [scrollbar-width:none]',
                                                )}
                                                disabled={sending || rateLimitSecs !== null}
                                                onChange={(e) => {
                                                    if (!voice.listening || !interimTranscript) {
                                                        setInput(e.target.value);
                                                    }
                                                    e.target.style.height = 'auto';
                                                    e.target.style.height = `${Math.min(e.target.scrollHeight, 200)}px`;
                                                }}
                                                onKeyDown={(e) => {
                                                    if (e.key === 'Enter' && !e.shiftKey) {
                                                        e.preventDefault();
                                                        if (interimTranscript) {
                                                            setInput((prev) => {
                                                                const base = prev.trimEnd();
                                                                return base
                                                                    ? `${base} ${interimTranscript}`
                                                                    : interimTranscript;
                                                            });
                                                            setInterimTranscript('');
                                                        }
                                                        sendMessage();
                                                        setTimeout(() => {
                                                            if (e.target) e.target.style.height = 'auto';
                                                        }, 0);
                                                    }
                                                }}
                                            />
                                        </div>

                                        <div className="flex shrink-0 items-center gap-1.5 pr-1">
                                            <MicButton
                                                listening={voice.listening}
                                                supported={voice.supported}
                                                onClick={voice.toggle}
                                                disabled={sending || rateLimitSecs !== null}
                                                className={cn(
                                                    'h-9 w-9 rounded-full transition-all',
                                                    voice.listening
                                                        ? 'bg-red-500 text-white shadow-md shadow-red-500/20 hover:bg-red-600'
                                                        : 'hover:bg-secondary text-muted-foreground hover:text-foreground',
                                                )}
                                            />

                                            {sending ? (
                                                <Button
                                                    variant="ghost"
                                                    size="icon"
                                                    onClick={stopStream}
                                                    className="bg-secondary hover:bg-destructive/10 hover:text-destructive h-9 w-9 rounded-full"
                                                >
                                                    <SquareStop className="h-4 w-4" />
                                                </Button>
                                            ) : (
                                                <Button
                                                    onClick={sendMessage}
                                                    disabled={!displayValue.trim() || rateLimitSecs !== null}
                                                    size="icon"
                                                    className={cn(
                                                        'h-9 w-9 rounded-full shadow-sm transition-all',
                                                        !displayValue.trim()
                                                            ? 'cursor-not-allowed opacity-30'
                                                            : 'hover:shadow-md',
                                                    )}
                                                >
                                                    <Send className="h-4 w-4" />
                                                </Button>
                                            )}
                                        </div>
                                    </div>
                                </div>

                                <div className="text-muted-foreground/50 mt-2.5 flex items-center justify-between px-2 text-[10px]">
                                    <div className="flex gap-4">
                                        <span>
                                            <b>Enter</b> to send
                                        </span>
                                        <span>
                                            <b>Shift + Enter</b> for new line
                                        </span>
                                    </div>
                                    {rateLimitSecs && (
                                        <span className="text-destructive animate-pulse font-medium">
                                            Rate limited: {rateLimitSecs}s
                                        </span>
                                    )}
                                </div>
                            </div>
                        </div>
                    </>
                )}
            </div>

            <RenameModal session={renamingSession} onClose={() => setRenamingSession(null)} onSave={handleRename} />
            {showDocFilter && (
                <DocFilterModal
                    docs={userDocs}
                    selected={sourceFilter}
                    onClose={() => setShowDocFilter(false)}
                    onApply={setSourceFilter}
                />
            )}
            {showMcpSelector && (
                <McpToolSelectorModal
                    tools={mcpTools}
                    selectedTools={selectedTools}
                    onClose={() => setShowMcpSelector(false)}
                    onApply={setSelectedTools}
                />
            )}
            {showMcpDetails && <McpToolsModal tools={mcpTools} onClose={() => setShowMcpDetails(false)} />}
            <ToastContainer toasts={toasts} dismiss={dismiss} />
        </div>
    );
}
