import { useState } from 'react';
import { NavLink, Outlet, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { Button } from '../components/ui';
import { cn } from '../lib/utils';
import { Database, File, Layers, LogOut, Mail, Menu, MessageSquare, Settings, Wrench } from 'lucide-react';

const NAV = [
    {
        to: '/app/chat',
        label: 'Chat',
        icon: <MessageSquare className="h-4 w-4" />,
    },
    {
        to: '/app/documents',
        label: 'Documents',
        icon: <File className="h-4 w-4" />,
    },
    {
        to: '/app/email',
        label: 'Email',
        icon: <Mail className="h-4 w-4" />,
    },
];

const ADMIN_NAV = [
    {
        to: '/app/settings/email',
        label: 'Email Settings',
        icon: <Settings className="h-4 w-4" />,
    },
    {
        to: '/app/settings/database',
        label: 'DB Settings',
        icon: <Database className="h-4 w-4" />,
    },
    {
        to: '/app/settings/mcp',
        label: 'MCP Servers',
        icon: <Wrench className="h-4 w-4" />,
    },
];

export default function AppLayout() {
    const { user, logout } = useAuth();
    const navigate = useNavigate();
    const [sidebarOpen, setSidebarOpen] = useState(false);
    const isAdmin = ['tenant_admin', 'platform_admin'].includes(user?.role);

    const handleLogout = () => {
        logout();
        navigate('/login');
    };

    const SidebarContent = () => (
        <>
            <div className="border-border flex flex-shrink-0 items-center gap-2.5 border-b p-4">
                <div className="bg-primary/20 border-primary/30 flex h-7 w-7 flex-shrink-0 items-center justify-center rounded-md border">
                    <Layers stroke="hsl(204 90% 60%)" className="h-4 w-4" />
                </div>
                <span className="font-display text-sm font-bold">Cortex</span>
            </div>

            <nav className="flex-1 space-y-0.5 overflow-y-auto p-3">
                {NAV.map((item) => (
                    <NavLink
                        key={item.to}
                        to={item.to}
                        onClick={() => setSidebarOpen(false)}
                        className={({ isActive }) =>
                            cn(
                                'flex items-center gap-2.5 rounded-md px-3 py-2 text-sm transition-colors',
                                isActive
                                    ? 'bg-primary/15 text-primary'
                                    : 'text-muted-foreground hover:text-foreground hover:bg-secondary',
                            )
                        }
                    >
                        {item.icon} {item.label}
                    </NavLink>
                ))}

                {isAdmin && (
                    <>
                        <div className="pt-3 pb-1">
                            <p className="text-muted-foreground px-3 text-[10px] font-semibold tracking-wider uppercase">
                                Admin
                            </p>
                        </div>
                        {ADMIN_NAV.map((item) => (
                            <NavLink
                                key={item.to}
                                to={item.to}
                                onClick={() => setSidebarOpen(false)}
                                className={({ isActive }) =>
                                    cn(
                                        'flex items-center gap-2.5 rounded-md px-3 py-2 text-sm transition-colors',
                                        isActive
                                            ? 'bg-primary/15 text-primary'
                                            : 'text-muted-foreground hover:text-foreground hover:bg-secondary',
                                    )
                                }
                            >
                                {item.icon} {item.label}
                            </NavLink>
                        ))}
                    </>
                )}
            </nav>

            <div className="border-border flex-shrink-0 border-t p-3">
                <div className="mb-2 flex items-center gap-2 px-2 py-1.5">
                    <div className="bg-primary/20 text-primary flex h-7 w-7 flex-shrink-0 items-center justify-center rounded-full text-xs font-bold">
                        {user?.name?.[0]?.toUpperCase()}
                    </div>
                    <div className="min-w-0 flex-1">
                        <p className="truncate text-xs font-medium">{user?.name}</p>
                        <p className="text-muted-foreground truncate text-[10px]">{user?.role}</p>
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
        </>
    );

    return (
        <div className="flex h-screen overflow-hidden">
            {sidebarOpen && (
                <div
                    className="fixed inset-0 z-40 bg-black/60 backdrop-blur-sm md:hidden"
                    onClick={() => setSidebarOpen(false)}
                />
            )}

            <aside
                className={cn(
                    'glass border-border fixed inset-y-0 left-0 z-50 flex w-52 flex-col border-r transition-transform duration-200',
                    'md:relative md:translate-x-0',
                    sidebarOpen ? 'translate-x-0' : '-translate-x-full',
                )}
            >
                <SidebarContent />
            </aside>

            <div className="flex flex-1 flex-col overflow-hidden">
                <div className="border-border flex h-12 shrink-0 items-center gap-3 border-b px-4 md:hidden">
                    <button
                        onClick={() => setSidebarOpen(true)}
                        className="text-muted-foreground hover:text-foreground"
                    >
                        <Menu className="h-4 w-4" />
                    </button>
                    <span className="font-display text-sm font-bold">Cortex</span>
                </div>

                <main className="flex-1 overflow-hidden">
                    <Outlet />
                </main>
            </div>
        </div>
    );
}
