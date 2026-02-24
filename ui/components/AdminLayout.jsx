import { NavLink, Outlet, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { Button } from './ui';
import { cn } from '../lib/utils';
import { Layers, LayoutDashboard, LogOut, Users } from 'lucide-react';

const nav = [
    {
        to: '/admin',
        label: 'Dashboard',
        icon: <LayoutDashboard className="h-4 w-4" />,
    },
    {
        to: '/admin/ai-instances',
        label: 'AI Instances',
        icon: <Layers className="h-4 w-4" />,
    },
    {
        to: '/admin/tenants',
        label: 'Tenants',
        icon: <Users className="h-4 w-4" />,
    },
];

export default function AdminLayout() {
    const { user, logout } = useAuth();
    const navigate = useNavigate();

    const handleLogout = () => {
        logout();
        navigate('/login');
    };

    return (
        <div className="flex h-screen overflow-hidden">
            <aside className="glass border-border flex w-56 shrink-0 flex-col border-r">
                <div className="border-border flex items-center gap-2 border-b p-4">
                    <div className="bg-primary/20 border-primary/30 flex h-7 w-7 shrink-0 items-center justify-center rounded-md border">
                        <Layers stroke="hsl(204 90% 60%)" className="h-4 w-4" />
                    </div>
                    <div>
                        <span className="font-display text-sm font-bold">Cortex</span>
                        <p className="text-muted-foreground text-[10px]">Admin</p>
                    </div>
                </div>

                <nav className="flex-1 space-y-0.5 p-3">
                    {nav.map((item) => (
                        <NavLink
                            key={item.to}
                            to={item.to}
                            end={item.to === '/admin'}
                            className={({ isActive }) =>
                                cn(
                                    'flex items-center gap-2.5 rounded-md px-3 py-2 text-sm transition-colors',
                                    isActive
                                        ? 'bg-primary/15 text-primary'
                                        : 'text-muted-foreground hover:text-foreground hover:bg-secondary',
                                )
                            }
                        >
                            {item.icon}
                            {item.label}
                        </NavLink>
                    ))}
                </nav>

                <div className="border-border border-t p-3">
                    <div className="mb-2 flex items-center gap-2 px-2 py-1.5">
                        <div className="bg-primary/20 text-primary flex h-6 w-6 items-center justify-center rounded-full text-xs font-medium">
                            {user?.name?.[0]?.toUpperCase()}
                        </div>
                        <div className="min-w-0 flex-1">
                            <p className="truncate text-xs font-medium">{user?.name}</p>
                            <p className="text-muted-foreground truncate text-[10px]">{user?.email}</p>
                        </div>
                    </div>
                    <Button
                        variant="ghost"
                        size="sm"
                        className="text-muted-foreground w-full justify-start text-xs"
                        onClick={handleLogout}
                    >
                        <LogOut className="h-4 w-4" />
                        Sign out
                    </Button>
                </div>
            </aside>

            <main className="scrollbar-thin flex-1 overflow-auto">
                <Outlet />
            </main>
        </div>
    );
}
