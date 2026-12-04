import React, { useEffect, useState } from 'react';
import { BrowserRouter, HashRouter, Link, Navigate, Outlet, Route, Routes } from 'react-router-dom';
import { ThemeProvider } from './contexts/ThemeContext';
import { ToastProvider } from './contexts/ToastContext';
import { AuthProvider, useAuth } from './contexts/AuthContext';
import { AppShell } from './components/AppShell';
import { ChatBoatLogo } from './components/ChatBoatLogo';
import { WifiOff, Loader2 } from 'lucide-react';

import { RegisterPage } from './pages/RegisterPage';
import { LoginPage } from './pages/LoginPage';
import { ProfileSetupPage } from './pages/ProfileSetupPage';
import { DashboardPage } from './pages/DashboardPage';
import { PrivateChatPage } from './pages/PrivateChatPage';
import { UserProfilePage } from './pages/UserProfilePage';
import { GlobalSearchPage } from './pages/GlobalSearchPage';
import { CreateGroupPage } from './pages/CreateGroupPage';
import { GroupInfoPage } from './pages/GroupInfoPage';
import { GroupChatPage } from './pages/GroupChatPage';
import { CreateChannelPage } from './pages/CreateChannelPage';
import { ChannelPage } from './pages/ChannelPage';
import { ChannelInfoPage } from './pages/ChannelInfoPage';
import { SettingsPage } from './pages/SettingsPage';
import { AdminDashboardPage } from './pages/AdminDashboardPage';
import { AdminUsersPage } from './pages/AdminUsersPage';
import { AdminNumbersPage } from './pages/AdminNumbersPage';
import { AdminGroupsPage } from './pages/AdminGroupsPage';
import { AdminChannelsPage } from './pages/AdminChannelsPage';
import { AdminReportsPage } from './pages/AdminReportsPage';
import { AdminAuditLogPage } from './pages/AdminAuditLogPage';
import { NotFoundPage } from './pages/NotFoundPage';

function OfflineBanner() {
  const [isOnline, setIsOnline] = useState(typeof navigator !== 'undefined' ? navigator.onLine : true);
  const [checking, setChecking] = useState(false);

  useEffect(() => {
    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);

    const timer = setInterval(() => {
      setChecking(true);
      fetch('https://chatboat.orgs.bd/api/health', { method: 'HEAD', mode: 'no-cors' })
        .then(() => setIsOnline(true))
        .catch(() => setIsOnline(false))
        .finally(() => setChecking(false));
    }, 1000);

    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
      clearInterval(timer);
    };
  }, []);

  if (isOnline) return null;

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/95 backdrop-blur-md flex flex-col items-center justify-center p-6 text-center text-white">
      <div className="w-16 h-16 rounded-3xl bg-amber-500/20 text-amber-400 flex items-center justify-center mb-4 animate-pulse">
        <WifiOff className="w-8 h-8" />
      </div>
      <h2 className="text-xl font-bold font-display">No Internet Connection</h2>
      <p className="mt-2 text-sm text-slate-400 max-w-sm">
        You are currently offline. ChatBoat is attempting to reconnect to chatboat.orgs.bd every second...
      </p>
      <div className="mt-6 inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-slate-800 text-xs font-medium text-slate-300">
        <Loader2 className="w-4 h-4 animate-spin text-sky-400" />
        <span>{checking ? 'Checking connection...' : 'Waiting for network...'}</span>
      </div>
    </div>
  );
}

function LoadingScreen() {
  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 flex flex-col items-center justify-center gap-3">
      <ChatBoatLogo size={48} />
      <p className="text-sm text-slate-500 dark:text-slate-400">Loading ChatBoat...</p>
    </div>
  );
}

function RequireAuth({ children }: { children: React.ReactNode }) {
  const { user, loading } = useAuth();
  if (loading) return <LoadingScreen />;
  if (!user) return <Navigate to="/register" replace />;
  return <>{children}</>;
}

function SearchRouteElement() {
  const { user, loading } = useAuth();
  if (loading) return <LoadingScreen />;
  if (user) return <Navigate to="/app?search=1" replace />;
  return <GlobalSearchPage />;
}

function PublicOrAppShell() {
  const { user, loading } = useAuth();
  if (loading) return <LoadingScreen />;
  if (user) return <AppShell />;

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 dark:bg-slate-950">
      <header className="h-14 px-4 sm:px-6 bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
        <Link to="/register" className="flex items-center gap-2 font-display font-bold text-slate-900 dark:text-white">
          <ChatBoatLogo size={28} />
          <span>ChatBoat</span>
        </Link>
        <div className="flex items-center gap-3 text-sm">
          <Link to="/login" className="text-slate-600 dark:text-slate-300 hover:underline">
            Sign In
          </Link>
          <Link to="/register" className="px-3.5 py-1.5 rounded-xl bg-sky-600 text-white font-medium">
            Create Account
          </Link>
        </div>
      </header>
      <div className="flex-1 flex flex-col min-h-0">
        <Outlet />
      </div>
    </div>
  );
}

export default function App() {
  const Router = typeof window !== 'undefined' && window.location.protocol === 'file:' ? HashRouter : BrowserRouter;

  return (
    <ThemeProvider>
      <ToastProvider>
        <AuthProvider>
          <OfflineBanner />
          <Router>
            <Routes>
              {/* Public & Auth Pages — Root defaults to RegisterPage */}
              <Route path="/" element={<Navigate to="/register" replace />} />
              <Route path="/register" element={<RegisterPage />} />
              <Route path="/login" element={<LoginPage />} />
              <Route
                path="/setup-profile"
                element={
                  <RequireAuth>
                    <ProfileSetupPage />
                  </RequireAuth>
                }
              />

              {/* Shareable Public Routes */}
              <Route element={<PublicOrAppShell />}>
                <Route path="/search" element={<SearchRouteElement />} />
                <Route path="/u/:username" element={<UserProfilePage />} />
                <Route path="/b/:username" element={<UserProfilePage />} />
                <Route path="/users/:uid" element={<UserProfilePage />} />
                <Route path="/c/:username" element={<ChannelPage />} />
                <Route path="/c/:username/info" element={<ChannelInfoPage />} />
                <Route path="/channels/:channelId/info" element={<ChannelInfoPage />} />
                <Route path="/g/:username" element={<GroupInfoPage />} />
                <Route path="/groups/:groupId/info" element={<GroupInfoPage />} />
              </Route>

              {/* Authenticated App Workspace */}
              <Route
                element={
                  <RequireAuth>
                    <AppShell />
                  </RequireAuth>
                }
              >
                <Route path="/app" element={<DashboardPage />} />
                <Route path="/chats/:chatId" element={<PrivateChatPage />} />
                <Route path="/groups/new" element={<CreateGroupPage />} />
                <Route path="/groups/join/:inviteCode" element={<GroupInfoPage />} />
                <Route path="/groups/:groupId" element={<GroupChatPage />} />
                <Route path="/channels/new" element={<CreateChannelPage />} />
                <Route path="/channels/:channelId" element={<ChannelPage />} />
                <Route path="/notifications" element={<Navigate to="/app" replace />} />
                <Route path="/settings" element={<SettingsPage />} />

                {/* Owner Admin Console */}
                <Route path="/admin" element={<AdminDashboardPage />} />
                <Route path="/admin/users" element={<AdminUsersPage />} />
                <Route path="/admin/numbers" element={<AdminNumbersPage />} />
                <Route path="/admin/groups" element={<AdminGroupsPage />} />
                <Route path="/admin/channels" element={<AdminChannelsPage />} />
                <Route path="/admin/reports" element={<AdminReportsPage />} />
                <Route path="/admin/reports/:targetId" element={<AdminReportsPage />} />
                <Route path="/admin/audit-log" element={<AdminAuditLogPage />} />
              </Route>

              {/* 404 */}
              <Route path="*" element={<NotFoundPage />} />
            </Routes>
          </Router>
        </AuthProvider>
      </ToastProvider>
    </ThemeProvider>
  );
}
