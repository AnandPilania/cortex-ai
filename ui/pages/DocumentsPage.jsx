import { useState, useEffect, useRef } from 'react';
import { Button, Card, CardContent, Badge, Spinner } from '../components/ui';
import { useToast } from '../hooks/useToast';
import { ToastContainer } from '../components/ui';
import api from '../lib/api';
import { File, Trash, Upload } from 'lucide-react';

function formatBytes(bytes) {
    if (!bytes) return '';
    if (bytes < 1024) return bytes + ' B';
    if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + ' KB';
    return (bytes / (1024 * 1024)).toFixed(1) + ' MB';
}

export default function DocumentsPage() {
    const [docs, setDocs] = useState([]);
    const [loading, setLoading] = useState(true);
    const [uploading, setUploading] = useState(false);
    const [deleting, setDeleting] = useState(null);
    const [dragOver, setDragOver] = useState(false);
    const fileRef = useRef(null);
    const { toast, toasts, dismiss } = useToast();

    const loadDocs = () => {
        setLoading(true);
        api.get('/documents')
            .then((r) => setDocs(r.data))
            .catch(() => setDocs([]))
            .finally(() => setLoading(false));
    };

    useEffect(() => {
        loadDocs();
    }, []);

    const upload = async (file) => {
        if (!file) return;
        setUploading(true);
        const formData = new FormData();
        formData.append('file', file);
        try {
            const res = await api.post('/documents/upload', formData, {
                headers: { 'Content-Type': 'multipart/form-data' },
            });
            toast({ title: 'Document indexed', description: `${res.data.chunks} chunks from "${file.name}"` });
            loadDocs();
        } catch (err) {
            toast({
                title: 'Upload failed',
                description: err.response?.data?.message || err.message,
                variant: 'destructive',
            });
        } finally {
            setUploading(false);
            if (fileRef.current) fileRef.current.value = '';
        }
    };

    const handleFiles = (files) => {
        const allowed = ['.pdf', '.txt', '.docx'];
        for (const file of Array.from(files)) {
            const ext = '.' + file.name.split('.').pop().toLowerCase();
            if (!allowed.includes(ext)) {
                toast({
                    title: 'Unsupported file',
                    description: `${file.name} — only PDF, TXT, DOCX allowed`,
                    variant: 'destructive',
                });
                continue;
            }
            upload(file);
        }
    };

    const deleteDoc = async (source) => {
        setDeleting(source);
        try {
            await api.delete(`/documents/${encodeURIComponent(source)}`);
            toast({ title: 'Document removed', description: source });
            setDocs((prev) => prev.filter((d) => d.source !== source));
        } catch (err) {
            toast({ title: 'Delete failed', description: err.response?.data?.message, variant: 'destructive' });
        } finally {
            setDeleting(null);
        }
    };

    const onDrop = (e) => {
        e.preventDefault();
        setDragOver(false);
        handleFiles(e.dataTransfer.files);
    };

    const extIcon = (source) => {
        const ext = source.split('.').pop().toLowerCase();
        const colors = { pdf: 'text-red-400', docx: 'text-blue-400', txt: 'text-green-400' };
        const labels = { pdf: 'PDF', docx: 'DOCX', txt: 'TXT' };
        return { color: colors[ext] || 'text-muted-foreground', label: labels[ext] || ext.toUpperCase() };
    };

    return (
        <div className="flex h-full flex-col overflow-hidden">
            <div className="border-border flex shrink-0 items-center justify-between border-b px-4 py-4 sm:px-6">
                <div>
                    <h1 className="font-display text-xl font-bold">My Documents</h1>
                    <p className="text-muted-foreground mt-0.5 text-xs">Files indexed for Document Q&amp;A</p>
                </div>
                <div className="flex items-center gap-2">
                    <input
                        ref={fileRef}
                        type="file"
                        className="hidden"
                        multiple
                        accept=".pdf,.txt,.docx"
                        onChange={(e) => handleFiles(e.target.files)}
                    />
                    <Button size="sm" onClick={() => fileRef.current?.click()} disabled={uploading}>
                        {uploading ? <Spinner /> : <Upload className="h-3 w-3" />}
                        <span className="hidden sm:inline">{uploading ? 'Indexing…' : 'Upload'}</span>
                    </Button>
                </div>
            </div>

            <div className="scrollbar-thin flex-1 overflow-y-auto p-4 sm:p-6">
                <div
                    onDragOver={(e) => {
                        e.preventDefault();
                        setDragOver(true);
                    }}
                    onDragLeave={() => setDragOver(false)}
                    onDrop={onDrop}
                    onClick={() => !uploading && fileRef.current?.click()}
                    className={`mb-6 cursor-pointer rounded-xl border-2 border-dashed px-6 py-10 text-center transition-all ${
                        dragOver
                            ? 'border-primary bg-primary/10'
                            : 'border-border hover:border-primary/50 hover:bg-primary/5'
                    }`}
                >
                    {uploading ? (
                        <div className="flex flex-col items-center gap-3">
                            <Spinner className="text-primary h-6 w-6" />
                            <p className="text-muted-foreground text-sm">Indexing document…</p>
                        </div>
                    ) : (
                        <div className="flex flex-col items-center gap-2">
                            <div className="bg-primary/10 mb-1 flex h-10 w-10 items-center justify-center rounded-xl">
                                <Upload className="h-5 w-5" />
                            </div>
                            <p className="text-sm font-medium">
                                {dragOver ? 'Drop to upload' : 'Drag & drop or click to upload'}
                            </p>
                            <p className="text-muted-foreground text-xs">PDF, DOCX, TXT · Max 20 MB</p>
                        </div>
                    )}
                </div>

                {loading ? (
                    <div className="flex justify-center py-12">
                        <Spinner className="text-primary h-6 w-6" />
                    </div>
                ) : docs.length === 0 ? (
                    <div className="py-12 text-center">
                        <div className="bg-secondary mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-xl">
                            <File className="h-5 w-5" />
                        </div>
                        <p className="text-muted-foreground text-sm">No documents indexed yet</p>
                        <p className="text-muted-foreground mt-1 text-xs">
                            Upload files above to use Document Q&A mode
                        </p>
                    </div>
                ) : (
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
                        {docs.map((doc) => {
                            const { color, label } = extIcon(doc.source);
                            return (
                                <Card key={doc.source} className="group hover:border-primary/30 transition-colors">
                                    <CardContent className="p-4">
                                        <div className="mb-3 flex items-start justify-between gap-2">
                                            <div
                                                className={`bg-secondary rounded px-1.5 py-0.5 font-mono text-xs font-bold ${color}`}
                                            >
                                                {label}
                                            </div>
                                            <button
                                                onClick={() => deleteDoc(doc.source)}
                                                disabled={deleting === doc.source}
                                                className="text-muted-foreground hover:text-destructive hover:bg-destructive/10 rounded p-1 opacity-0 transition-all group-hover:opacity-100 disabled:opacity-50"
                                                title="Remove document"
                                            >
                                                {deleting === doc.source ? (
                                                    <Spinner className="h-3 w-3" />
                                                ) : (
                                                    <Trash className="h-3 w-3" />
                                                )}
                                            </button>
                                        </div>
                                        <p
                                            className="mb-2 line-clamp-2 text-sm leading-tight font-medium break-all"
                                            title={doc.source}
                                        >
                                            {doc.source}
                                        </p>
                                        <div className="flex items-center gap-2">
                                            <Badge variant="secondary" className="text-[10px]">
                                                {doc.chunks} chunks
                                            </Badge>
                                        </div>
                                    </CardContent>
                                </Card>
                            );
                        })}
                    </div>
                )}
            </div>

            <ToastContainer toasts={toasts} dismiss={dismiss} />
        </div>
    );
}
