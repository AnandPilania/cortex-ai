import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { Button, Input, Label, Spinner } from '../components/ui';
import { Layers } from 'lucide-react';

export default function LoginPage() {
    const [email, setEmail] = useState('');
    const [password, setPassword] = useState('');
    const [error, setError] = useState('');
    const [loading, setLoading] = useState(false);
    const { login } = useAuth();
    const navigate = useNavigate();

    const handleSubmit = async (e) => {
        e.preventDefault();
        setError('');
        setLoading(true);
        try {
            const user = await login(email, password);
            if (user.role === 'platform_admin') navigate('/admin');
            else navigate('/app/chat');
        } catch (err) {
            setError(err.response?.data?.message || 'Login failed');
        } finally {
            setLoading(false);
        }
    };

    return (
        <div className="flex min-h-screen items-center justify-center px-4">
            <div className="w-full max-w-sm">
                <div className="mb-8 text-center">
                    <div className="mb-4 inline-flex items-center gap-2">
                        <div className="bg-primary/20 border-primary/30 flex h-8 w-8 items-center justify-center rounded-lg border">
                            <Layers className="h-4 w-4" />
                        </div>
                        <span className="font-display text-xl font-bold tracking-tight">Cortex</span>
                    </div>
                    <p className="text-muted-foreground text-sm">AI Orchestration Platform</p>
                </div>

                <form onSubmit={handleSubmit} className="glass space-y-4 rounded-xl p-6">
                    <div className="space-y-1.5">
                        <Label>Email</Label>
                        <Input
                            type="email"
                            value={email}
                            onChange={(e) => setEmail(e.target.value)}
                            placeholder="you@company.com"
                            required
                            autoFocus
                        />
                    </div>
                    <div className="space-y-1.5">
                        <Label>Password</Label>
                        <Input
                            type="password"
                            value={password}
                            onChange={(e) => setPassword(e.target.value)}
                            placeholder="••••••••"
                            required
                        />
                    </div>

                    {error && (
                        <p className="text-destructive bg-destructive/10 border-destructive/20 rounded-md border px-3 py-2 text-xs">
                            {error}
                        </p>
                    )}

                    <Button type="submit" className="w-full" disabled={loading}>
                        {loading && <Spinner />}
                        Sign in
                    </Button>
                </form>
            </div>
        </div>
    );
}
