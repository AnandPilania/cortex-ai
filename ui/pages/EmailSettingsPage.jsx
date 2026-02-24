import { useState, useEffect } from 'react';
import {
    Button,
    Input,
    Card,
    CardHeader,
    CardTitle,
    CardContent,
    FormField,
    Badge,
    Spinner,
    Separator,
} from '../components/ui';
import { useToast } from '../hooks/useToast';
import { ToastContainer } from '../components/ui';
import api from '../lib/api';
import { Eye, EyeOff, Save } from 'lucide-react';

const PRESETS = [
    { label: 'Gmail', imap_host: 'imap.gmail.com', imap_port: 993, smtp_host: 'smtp.gmail.com', smtp_port: 587 },
    {
        label: 'Outlook',
        imap_host: 'outlook.office365.com',
        imap_port: 993,
        smtp_host: 'smtp.office365.com',
        smtp_port: 587,
    },
    {
        label: 'Yahoo',
        imap_host: 'imap.mail.yahoo.com',
        imap_port: 993,
        smtp_host: 'smtp.mail.yahoo.com',
        smtp_port: 465,
    },
    { label: 'Custom', imap_host: '', imap_port: 993, smtp_host: '', smtp_port: 587 },
];

export default function EmailSettingsPage() {
    const [config, setConfig] = useState(null);
    const [loading, setLoading] = useState(true);
    const [saving, setSaving] = useState(false);
    const [testing, setTesting] = useState(false);
    const [removing, setRemoving] = useState(false);
    const [testResult, setTestResult] = useState(null);
    const [form, setForm] = useState({
        imap_host: '',
        imap_port: 993,
        smtp_host: '',
        smtp_port: 587,
        email_address: '',
        email_password: '',
    });
    const [showPassword, setShowPassword] = useState(false);
    const { toast, toasts, dismiss } = useToast();

    const loadConfig = async () => {
        setLoading(true);
        try {
            const res = await api.get('/tenant/email-config');
            setConfig(res.data);
            if (res.data.isConfigured) {
                setForm((prev) => ({
                    ...prev,
                    imap_port: res.data.imap_port || 993,
                    smtp_port: res.data.smtp_port || 587,
                    email_address: res.data.email_address || '',
                }));
            }
        } catch (err) {
            toast({ title: 'Failed to load config', variant: 'destructive' });
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        loadConfig();
    }, []);

    const applyPreset = (preset) => {
        setForm((prev) => ({
            ...prev,
            imap_host: preset.imap_host,
            imap_port: preset.imap_port,
            smtp_host: preset.smtp_host,
            smtp_port: preset.smtp_port,
        }));
    };

    const update = (key, val) => setForm((prev) => ({ ...prev, [key]: val }));

    const save = async () => {
        if (!form.imap_host || !form.smtp_host || !form.email_address || !form.email_password) {
            toast({
                title: 'All fields required',
                description: 'Fill in all fields before saving',
                variant: 'destructive',
            });
            return;
        }
        setSaving(true);
        setTestResult(null);
        try {
            await api.put('/tenant/email-config', form);
            toast({ title: 'Email configuration saved' });
            loadConfig();
        } catch (err) {
            toast({ title: 'Save failed', description: err.response?.data?.message, variant: 'destructive' });
        } finally {
            setSaving(false);
        }
    };

    const testConnection = async () => {
        setTesting(true);
        setTestResult(null);
        try {
            const res = await api.post('/email/config/test');
            setTestResult(res.data);
            if (res.data.smtp && res.data.imap) {
                toast({ title: '✓ Both SMTP and IMAP connected successfully' });
            } else {
                toast({ title: 'Partial connection failure', variant: 'destructive' });
            }
        } catch (err) {
            toast({ title: 'Test failed', description: err.response?.data?.message, variant: 'destructive' });
        } finally {
            setTesting(false);
        }
    };

    const removeConfig = async () => {
        if (!confirm('Remove email configuration? This will disable email features for all users in this tenant.'))
            return;
        setRemoving(true);
        try {
            await api.delete('/tenant/email-config');
            toast({ title: 'Email configuration removed' });
            setConfig(null);
            setForm({
                imap_host: '',
                imap_port: 993,
                smtp_host: '',
                smtp_port: 587,
                email_address: '',
                email_password: '',
            });
            setTestResult(null);
        } catch (err) {
            toast({ title: 'Failed to remove', description: err.response?.data?.message, variant: 'destructive' });
        } finally {
            setRemoving(false);
        }
    };

    if (loading)
        return (
            <div className="flex h-full items-center justify-center">
                <Spinner className="text-primary h-6 w-6" />
            </div>
        );

    return (
        <div className="scrollbar-thin h-full overflow-y-auto p-4 sm:p-6">
            <div className="mx-auto max-w-2xl space-y-6">
                <div>
                    <h1 className="font-display text-xl font-bold">Email Settings</h1>
                    <p className="text-muted-foreground mt-1 text-sm">
                        Configure IMAP and SMTP for your organization's email integration
                    </p>
                </div>

                <Card>
                    <CardContent className="flex items-center gap-4 p-4">
                        <div
                            className={`h-2.5 w-2.5 shrink-0 rounded-full ${config?.isConfigured ? 'bg-green-500' : 'bg-muted-foreground'}`}
                        />
                        <div className="flex-1">
                            <p className="text-sm font-medium">
                                {config?.isConfigured ? 'Email configured' : 'Not configured'}
                            </p>
                            {config?.isConfigured && (
                                <p className="text-muted-foreground text-xs">
                                    {config.email_address} · IMAP :{config.imap_port} · SMTP :{config.smtp_port}
                                </p>
                            )}
                        </div>
                        {config?.isConfigured && (
                            <div className="flex items-center gap-2">
                                <Button variant="outline" size="sm" onClick={testConnection} disabled={testing}>
                                    {testing ? <Spinner /> : 'Test'}
                                </Button>
                                <Button variant="destructive" size="sm" onClick={removeConfig} disabled={removing}>
                                    {removing ? <Spinner /> : 'Remove'}
                                </Button>
                            </div>
                        )}
                    </CardContent>
                </Card>

                {testResult && (
                    <Card
                        className={testResult.smtp && testResult.imap ? 'border-green-500/30' : 'border-destructive/30'}
                    >
                        <CardContent className="space-y-2 p-4">
                            <p className="text-muted-foreground mb-3 text-xs font-semibold tracking-wider uppercase">
                                Connection Test Results
                            </p>
                            <div className="flex items-center gap-3">
                                <span
                                    className={`text-sm font-medium ${testResult.smtp ? 'text-green-400' : 'text-destructive'}`}
                                >
                                    {testResult.smtp ? '✓' : '✗'} SMTP
                                </span>
                                {!testResult.smtp && testResult.errors?.smtp && (
                                    <span className="text-muted-foreground font-mono text-xs">
                                        {testResult.errors.smtp}
                                    </span>
                                )}
                            </div>
                            <div className="flex items-center gap-3">
                                <span
                                    className={`text-sm font-medium ${testResult.imap ? 'text-green-400' : 'text-destructive'}`}
                                >
                                    {testResult.imap ? '✓' : '✗'} IMAP
                                </span>
                                {!testResult.imap && testResult.errors?.imap && (
                                    <span className="text-muted-foreground font-mono text-xs">
                                        {testResult.errors.imap}
                                    </span>
                                )}
                            </div>
                        </CardContent>
                    </Card>
                )}

                <Card>
                    <CardHeader>
                        <CardTitle>Provider Presets</CardTitle>
                    </CardHeader>
                    <CardContent className="pt-0">
                        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                            {PRESETS.map((preset) => (
                                <button
                                    key={preset.label}
                                    onClick={() => applyPreset(preset)}
                                    className="border-border text-muted-foreground hover:text-foreground hover:border-primary/50 hover:bg-primary/5 rounded-md border px-3 py-2 text-center text-sm transition-all"
                                >
                                    {preset.label}
                                </button>
                            ))}
                        </div>
                    </CardContent>
                </Card>

                <Card>
                    <CardHeader>
                        <CardTitle>Connection Details</CardTitle>
                    </CardHeader>
                    <CardContent className="space-y-4 pt-0">
                        <FormField label="Email Address">
                            <Input
                                value={form.email_address}
                                onChange={(e) => update('email_address', e.target.value)}
                                placeholder="admin@yourcompany.com"
                                type="email"
                            />
                        </FormField>

                        <FormField label="Email Password / App Password">
                            <div className="relative">
                                <Input
                                    value={form.email_password}
                                    onChange={(e) => update('email_password', e.target.value)}
                                    placeholder={config?.isConfigured ? '••••••••' : 'Enter password or app password'}
                                    type={showPassword ? 'text' : 'password'}
                                    className="pr-10"
                                />
                                <button
                                    type="button"
                                    onClick={() => setShowPassword((p) => !p)}
                                    className="text-muted-foreground hover:text-foreground absolute top-1/2 right-3 -translate-y-1/2"
                                >
                                    {showPassword ? <Eye className="h-3 w-3" /> : <EyeOff className="h-3 w-3" />}
                                </button>
                            </div>
                            <p className="text-muted-foreground text-[10px]">
                                For Gmail/Outlook, use an App Password, not your regular password.
                            </p>
                        </FormField>

                        <Separator />

                        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                            <FormField label="IMAP Host">
                                <Input
                                    value={form.imap_host}
                                    onChange={(e) => update('imap_host', e.target.value)}
                                    placeholder="imap.gmail.com"
                                />
                            </FormField>
                            <FormField label="IMAP Port">
                                <Input
                                    value={form.imap_port}
                                    onChange={(e) => update('imap_port', Number(e.target.value))}
                                    type="number"
                                />
                            </FormField>
                        </div>

                        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                            <FormField label="SMTP Host">
                                <Input
                                    value={form.smtp_host}
                                    onChange={(e) => update('smtp_host', e.target.value)}
                                    placeholder="smtp.gmail.com"
                                />
                            </FormField>
                            <FormField label="SMTP Port">
                                <Input
                                    value={form.smtp_port}
                                    onChange={(e) => update('smtp_port', Number(e.target.value))}
                                    type="number"
                                />
                            </FormField>
                        </div>

                        <div className="flex flex-wrap items-center gap-3 pt-2">
                            <Button onClick={save} disabled={saving}>
                                {saving ? <Spinner /> : <Save className="h-3 w-3" />}
                                Save Configuration
                            </Button>
                            {config?.isConfigured && (
                                <Button variant="outline" onClick={testConnection} disabled={testing}>
                                    {testing ? <Spinner /> : 'Test Connection'}
                                </Button>
                            )}
                        </div>

                        <div className="bg-secondary/50 text-muted-foreground space-y-1 rounded-lg px-4 py-3 text-xs">
                            <p className="text-foreground font-medium">Auto-fetch schedule</p>
                            <p>
                                Once configured, the system automatically fetches and AI-triages new emails from INBOX
                                every 10 minutes for all users in your tenant. You can also trigger a manual fetch from
                                the Email page.
                            </p>
                        </div>
                    </CardContent>
                </Card>
            </div>

            <ToastContainer toasts={toasts} dismiss={dismiss} />
        </div>
    );
}
