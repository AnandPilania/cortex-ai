import { useState, useEffect } from 'react';
import { Card, CardHeader, CardTitle, CardContent, Spinner } from '../../components/ui';
import api from '../../lib/api';
import { Layers, MessageSquare, User, Users } from 'lucide-react';

function StatCard({ title, value, icon, color = 'primary' }) {
    return (
        <Card>
            <CardContent className="p-5">
                <div className="flex items-center justify-between">
                    <div>
                        <p className="text-muted-foreground mb-1 text-xs">{title}</p>
                        <p className="font-display text-2xl font-bold">{value ?? '—'}</p>
                    </div>
                    <div
                        className={`h-10 w-10 rounded-lg bg-${color}/10 border border-${color}/20 flex items-center justify-center text-${color}`}
                    >
                        {icon}
                    </div>
                </div>
            </CardContent>
        </Card>
    );
}

export default function AdminDashboard() {
    const [stats, setStats] = useState(null);
    const [loading, setLoading] = useState(true);

    useEffect(() => {
        api.get('/admin/stats')
            .then((r) => setStats(r.data))
            .finally(() => setLoading(false));
    }, []);

    if (loading)
        return (
            <div className="flex h-full items-center justify-center">
                <Spinner className="text-primary h-6 w-6" />
            </div>
        );

    return (
        <div className="space-y-6 p-6">
            <div>
                <h1 className="font-display text-2xl font-bold">Platform Overview</h1>
                <p className="text-muted-foreground mt-0.5 text-sm">Real-time platform metrics</p>
            </div>

            <div className="grid grid-cols-2 gap-4 xl:grid-cols-4">
                <StatCard title="Active Tenants" value={stats?.tenantCount} icon={<Users className="h-4 w-4" />} />
                <StatCard
                    title="Total Users"
                    value={stats?.userCount}
                    icon={<User className="h-4 w-4" />}
                    color="accent"
                />
                <StatCard
                    title="Chat Sessions"
                    value={stats?.sessionCount}
                    icon={<MessageSquare className="h-4 w-4" />}
                    color="primary"
                />
                <StatCard
                    title="Active AI Models"
                    value={stats?.instanceCount}
                    icon={<Layers className="h-4 w-4" />}
                    color="primary"
                />
            </div>
        </div>
    );
}
