import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { AuthProvider, useAuth } from './context/AuthContext';
import LoginPage from './pages/LoginPage';
import AdminLayout from './components/AdminLayout';
import AdminDashboard from './pages/admin/AdminDashboard';
import AdminAiInstances from './pages/admin/AdminAiInstances';
import AdminTenants from './pages/admin/AdminTenants';
import AppLayout from './components/AppLayout';
import ChatPage from './pages/ChatPage';
import EmailPage from './pages/EmailPage';
import DocumentsPage from './pages/DocumentsPage';
import EmailSettingsPage from './pages/EmailSettingsPage';
import { Spinner } from './components/ui';
import DatabaseSettingsPage from './pages/DatabaseSettingsPage';
import McpSettingsPage from './pages/McpSettingsPage';

function ProtectedRoute({ children, roles }) {
    const { user, loading } = useAuth();
    if (loading)
        return (
            <div className="flex h-screen items-center justify-center">
                <Spinner className="text-primary h-6 w-6" />
            </div>
        );
    if (!user) return <Navigate to="/login" replace />;
    if (roles && !roles.includes(user.role)) return <Navigate to="/app/chat" replace />;
    return children;
}

export default function App() {
    return (
        <AuthProvider>
            <BrowserRouter>
                <Routes>
                    <Route path="/login" element={<LoginPage />} />

                    <Route
                        path="/admin"
                        element={
                            <ProtectedRoute roles={['platform_admin']}>
                                <AdminLayout />
                            </ProtectedRoute>
                        }
                    >
                        <Route index element={<AdminDashboard />} />
                        <Route path="ai-instances" element={<AdminAiInstances />} />
                        <Route path="tenants" element={<AdminTenants />} />
                    </Route>

                    <Route
                        path="/app"
                        element={
                            <ProtectedRoute>
                                <AppLayout />
                            </ProtectedRoute>
                        }
                    >
                        <Route index element={<Navigate to="chat" replace />} />
                        <Route path="chat" element={<ChatPage />} />
                        <Route path="documents" element={<DocumentsPage />} />
                        <Route path="email" element={<EmailPage />} />
                        <Route
                            path="settings/email"
                            element={
                                <ProtectedRoute roles={['tenant_admin', 'platform_admin']}>
                                    <EmailSettingsPage />
                                </ProtectedRoute>
                            }
                        />
                        <Route path="settings/database" element={<DatabaseSettingsPage />} />
                        <Route path="settings/mcp" element={<McpSettingsPage />} />
                    </Route>

                    <Route path="*" element={<Navigate to="/login" replace />} />
                </Routes>
            </BrowserRouter>
        </AuthProvider>
    );
}
