import React from 'react';
import { BrowserRouter, HashRouter, Link, Navigate, Outlet, Route, Routes } from 'react-router-dom';
import { ThemeProvider } from './contexts/ThemeContext';
import { ToastProvider } from './contexts/ToastContext';
import { AuthProvider, useAuth } from './contexts/AuthContext';
import { AppShell } from './components/AppShell';
import { ChatBoatLogo } from './components/ChatBoatLogo';
import { OfflinePage } from './components/OfflinePage';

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
import { AdminBotsPage } from './pages/AdminBotsPage';
import { AdminNumbersPage } from './pages/AdminNumbersPage';
import { AdminGroupsPage } from './pages/AdminGroupsPage';
import { AdminChannelsPage } from './pages/AdminChannelsPage';
import { AdminReportsPage } from './pages/AdminReportsPage';
import { AdminAuditLogPage } from './pages/AdminAuditLogPage';
import { BotDocsPage } from './pages/BotDocsPage';
import { NotFoundPage } from './pages/NotFoundPage';

function LoadingScreen() {
  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 flex flex-col items-center justify-center gap-3">
      <ChatBoatLogo size={48} />
      <p className="text-sm text-slate-500 dark:text-slate-400">Loading ChatBoat...</p>
    </div>
  );
}

function HomeRegisterRoute() {
  const { user, loading } = useAuth();
  if (loading) return <LoadingScreen />;
  if (user) {
    return <Navigate to={user.profileSetupComplete ? '/app' : '/setup-profile'} replace />;
  }
  return <RegisterPage />;
}

function RequireAuth({ children }: { children: React.ReactNode }) {
  const { user, loading } = useAuth();
  if (loading) return <LoadingScreen />;
  if (!user) return <Navigate to="/login" replace />;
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
        <Link to="/" className="flex items-center gap-2 font-display font-bold text-slate-900 dark:text-white">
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
          <OfflinePage />
          <Router>
            <Routes>
              {/* Public & Auth Pages — opens directly on Registration */}
              <Route path="/" element={<HomeRegisterRoute />} />
              <Route path="/bot" element={<Navigate to="/docs/bots" replace />} />
              <Route path="/api" element={<Navigate to="/" replace />} />
              <Route path="/register" element={<HomeRegisterRoute />} />
              <Route path="/login" element={<LoginPage />} />
              <Route
                path="/setup-profile"
                element={
                  <RequireAuth>
                    <ProfileSetupPage />
                  </RequireAuth>
                }
              />
              <Route path="/docs" element={<BotDocsPage />} />
              <Route path="/docs/bots" element={<BotDocsPage />} />

              {/* Shareable Public Routes (renders AppShell when authenticated, clean header when guest) */}
              <Route element={<PublicOrAppShell />}>
                <Route path="/search" element={<SearchRouteElement />} />
                <Route path="/u/:username" element={<UserProfilePage />} />
                <Route path="/b/:username" element={<UserProfilePage />} />
                <Route path="/bot/:username" element={<UserProfilePage />} />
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
                <Route path="/admin/bots" element={<AdminBotsPage />} />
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
