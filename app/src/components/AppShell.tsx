import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import {
  ArrowDownCircle,
  MessageSquare,
  Moon,
  Pin,
  Plus,
  Radio,
  Search,
  Settings,
  ShieldAlert,
  Sun,
  Users,
  VolumeX,
  LogOut,
  Archive,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useTheme } from '../contexts/ThemeContext';
import { useToast } from '../contexts/ToastContext';
import { apiFetch, formatRelativeTime } from '../lib/api';
import { filterConversationsByCategory } from '../lib/categories';
import { APP_VERSION, compareSemver, formatAppSize, normalizeVersionString } from '../lib/version';
import type { Channel, Chat, Group, NotificationItem } from '../types/chatboat';
import { ChatBoatLogo } from './ChatBoatLogo';
import { Avatar } from './Avatar';
import { EntityName } from './EntityBadges';
import { StoriesBar } from './StoriesUI';
import { UnifiedSearchPanel } from './UnifiedSearchPanel';
import { BannedEntityModal } from './Modals';

export function AppShell() {
  const { user, wsConnected, logout, subscribeWs } = useAuth();
  const { resolvedTheme, setTheme } = useTheme();
  const { showToast } = useToast();
  const location = useLocation();
  const navigate = useNavigate();

  const [chats, setChats] = useState<Chat[]>([]);
  const [groups, setGroups] = useState<Group[]>([]);
  const [channels, setChannels] = useState<Channel[]>([]);
  const [listLoading, setListLoading] = useState(true);
  const [filter, setFilter] = useState<string>('all');
  const [searchOpen, setSearchOpen] = useState(false);
  const [plusMenuOpen, setPlusMenuOpen] = useState(false);
  const [appUpdate, setAppUpdate] = useState<{ version: string; size: string; apkDownloadUrl: string }>({
    version: '',
    size: '',
    apkDownloadUrl: '',
  });
  const [bannedModal, setBannedModal] = useState<{
    entityType: 'channel' | 'group';
    entityId: string;
    entityName?: string;
  } | null>(null);
  const plusMenuRef = useRef<HTMLDivElement>(null);

  const openBannedModal = useCallback(
    (payload: { entityType: 'channel' | 'group'; entityId: string; entityName?: string }) => {
      setBannedModal(payload);
    },
    []
  );

  useEffect(() => {
    if (!plusMenuOpen) return;
    const handlePointerDown = (e: MouseEvent) => {
      if (plusMenuRef.current && !plusMenuRef.current.contains(e.target as Node)) {
        setPlusMenuOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setPlusMenuOpen(false);
    };
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [plusMenuOpen]);

  const loadSidebarData = useCallback(async () => {
    if (!user || user.isBanned) return;
    try {
      const [cRes, gRes, chRes] = await Promise.all([
        apiFetch<{ chats: Chat[] }>('/api/chats'),
        apiFetch<{ groups: Group[] }>('/api/groups'),
        apiFetch<{ channels: Channel[] }>('/api/channels'),
      ]);
      setChats(cRes.chats);
      setGroups(gRes.groups);
      setChannels(chRes.channels.filter((c) => c.isSubscribed || c.myRole === 'owner' || c.myRole === 'admin'));
    } catch {
      // handled silently in sidebar
    } finally {
      setListLoading(false);
    }
  }, [user]);

  useEffect(() => {
    void loadSidebarData();
  }, [loadSidebarData]);

  const loadAppUpdateInfo = useCallback(async () => {
    try {
      const res = await apiFetch<{
        appUpdateVersion?: string;
        appUpdateSize?: string;
        apkDownloadUrl?: string;
      }>('/api/stats/public', { cache: 'no-store' });
      const next = {
        version: normalizeVersionString(res.appUpdateVersion || ''),
        size: String(res.appUpdateSize || '').trim(),
        apkDownloadUrl: String(res.apkDownloadUrl || '').trim(),
      };
      setAppUpdate(next);
      return next;
    } catch {
      // silent background check
      return null;
    }
  }, []);

  useEffect(() => {
    void loadAppUpdateInfo();
    const timer = setInterval(() => {
      if (typeof document === 'undefined' || document.visibilityState === 'visible') {
        void loadAppUpdateInfo();
      }
    }, 30000);
    const onFocus = () => void loadAppUpdateInfo();
    window.addEventListener('focus', onFocus);
    return () => {
      clearInterval(timer);
      window.removeEventListener('focus', onFocus);
    };
  }, [loadAppUpdateInfo]);

  // Real-time sidebar updates
  useEffect(() => {
    const unsub1 = subscribeWs('chat:message', () => void loadSidebarData());
    const unsub1b = subscribeWs('chat:message:update', () => void loadSidebarData());
    const unsub1c = subscribeWs('chat:message:deleted', () => void loadSidebarData());
    const unsub2 = subscribeWs('chat:read', () => void loadSidebarData());
    const unsub3 = subscribeWs('group:message', () => void loadSidebarData());
    const unsub3b = subscribeWs('group:message:update', () => void loadSidebarData());
    const unsub3c = subscribeWs('group:message:deleted', () => void loadSidebarData());
    const unsub4 = subscribeWs('channel:post', () => void loadSidebarData());
    const unsub4b = subscribeWs('channel:post:update', () => void loadSidebarData());
    const unsub4c = subscribeWs('channel:post:delete', () => void loadSidebarData());
    const unsub5 = subscribeWs('chat:deleted', () => void loadSidebarData());
    const unsub6 = subscribeWs('group:deleted', () => void loadSidebarData());
    const unsub6b = subscribeWs('group:updated', () => void loadSidebarData());
    const unsub7 = subscribeWs('channel:deleted', () => void loadSidebarData());
    const unsub7b = subscribeWs('channel:updated', () => void loadSidebarData());
    const unsub7c = subscribeWs('user:updated', () => void loadSidebarData());
    const unsub7d = subscribeWs('story:updated', () => void loadSidebarData());
    const unsub8 = subscribeWs('presence:update', (payload) => {
      const p = payload as { uid: string; isOnline: boolean; lastSeen: number };
      setChats((prev) =>
        prev.map((c) =>
          c.otherUser && c.otherUser.uid === p.uid
            ? { ...c, otherUser: { ...c.otherUser, isOnline: p.isOnline, lastSeen: p.lastSeen } }
            : c
        )
      );
    });
    const unsub9 = subscribeWs('notification:new', (payload) => {
      const notif = payload as NotificationItem;
      if (notif?.type === 'admin_notice') {
        showToast(`${notif.title}: ${notif.body}`, 'info');
        void loadSidebarData();
      }
    });
    const unsub10 = subscribeWs('app:update', (payload) => {
      const data = payload as { appUpdateVersion?: string; appUpdateSize?: string; apkDownloadUrl?: string };
      setAppUpdate((prev) => ({
        version: data.appUpdateVersion !== undefined ? normalizeVersionString(data.appUpdateVersion) : prev.version,
        size: data.appUpdateSize !== undefined ? String(data.appUpdateSize).trim() : prev.size,
        apkDownloadUrl: data.apkDownloadUrl !== undefined ? String(data.apkDownloadUrl).trim() : prev.apkDownloadUrl,
      }));
    });
    return () => {
      unsub1();
      unsub1b();
      unsub1c();
      unsub2();
      unsub3();
      unsub3b();
      unsub3c();
      unsub4();
      unsub4b();
      unsub4c();
      unsub5();
      unsub6();
      unsub6b();
      unsub7();
      unsub7b();
      unsub7c();
      unsub7d();
      unsub8();
      unsub9();
      unsub10();
    };
  }, [subscribeWs, loadSidebarData, showToast]);

  // HTTP polling fallback when WebSocket is unavailable (e.g. behind PHP reverse proxy)
  useEffect(() => {
    if (wsConnected || !user || user.isBanned) return;
    const timer = setInterval(() => {
      if (typeof document === 'undefined' || document.visibilityState === 'visible') {
        void loadSidebarData();
      }
    }, 8000);
    return () => clearInterval(timer);
  }, [wsConnected, user, loadSidebarData]);

  const isConversationScreen = useMemo(() => {
    return (
      location.pathname.startsWith('/chats/') ||
      (location.pathname.startsWith('/groups/') && location.pathname !== '/groups/new') ||
      (location.pathname.startsWith('/channels/') && location.pathname !== '/channels/new') ||
      location.pathname.startsWith('/c/')
    );
  }, [location.pathname]);

  const showConversationSidebar = useMemo(() => {
    return (
      location.pathname === '/app' ||
      location.pathname.startsWith('/chats/') ||
      location.pathname.startsWith('/groups/') ||
      location.pathname.startsWith('/channels/') ||
      location.pathname.startsWith('/c/')
    );
  }, [location.pathname]);

  const openUnifiedSearch = useCallback(() => {
    setSearchOpen(true);
    if (!showConversationSidebar && location.pathname !== '/app') {
      navigate('/app');
    }
  }, [location.pathname, navigate, showConversationSidebar]);

  useEffect(() => {
    const params = new URLSearchParams(location.search);
    if (params.get('search') === '1') {
      setSearchOpen(true);
      navigate(location.pathname, { replace: true });
    }
  }, [location.pathname, location.search, navigate]);

  // Desktop keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        openUnifiedSearch();
      } else if (e.altKey && e.key === '1') {
        e.preventDefault();
        setSearchOpen(false);
        navigate('/app');
      } else if (e.altKey && e.key === '2') {
        e.preventDefault();
        openUnifiedSearch();
      } else if (e.altKey && e.key === '3') {
        e.preventDefault();
        navigate('/settings');
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [navigate, openUnifiedSearch]);

  // Keep AppShell pinned to the visible viewport when mobile soft keyboard opens
  useEffect(() => {
    const docEl = document.documentElement;
    const body = document.body;
    docEl.classList.add('cb-shell-locked');
    body.classList.add('cb-shell-locked');

    let t1: ReturnType<typeof setTimeout> | null = null;
    let t2: ReturnType<typeof setTimeout> | null = null;

    const syncViewport = () => {
      const vv = window.visualViewport;
      if (vv) {
        docEl.style.setProperty('--cb-vv-height', `${Math.round(vv.height)}px`);
        docEl.style.setProperty('--cb-vv-top', `${Math.round(vv.offsetTop)}px`);
      } else {
        docEl.style.setProperty('--cb-vv-height', `${window.innerHeight}px`);
        docEl.style.setProperty('--cb-vv-top', '0px');
      }
      if (window.scrollY !== 0 || window.scrollX !== 0) {
        window.scrollTo(0, 0);
      }
    };

    const handleFocusChange = () => {
      syncViewport();
      requestAnimationFrame(syncViewport);
      if (t1) clearTimeout(t1);
      if (t2) clearTimeout(t2);
      t1 = setTimeout(syncViewport, 80);
      t2 = setTimeout(syncViewport, 280);
    };

    syncViewport();
    const vv = window.visualViewport;
    vv?.addEventListener('resize', syncViewport);
    vv?.addEventListener('scroll', syncViewport);
    window.addEventListener('resize', syncViewport);
    window.addEventListener('scroll', syncViewport);
    document.addEventListener('focusin', handleFocusChange);
    document.addEventListener('focusout', handleFocusChange);

    return () => {
      if (t1) clearTimeout(t1);
      if (t2) clearTimeout(t2);
      vv?.removeEventListener('resize', syncViewport);
      vv?.removeEventListener('scroll', syncViewport);
      window.removeEventListener('resize', syncViewport);
      window.removeEventListener('scroll', syncViewport);
      document.removeEventListener('focusin', handleFocusChange);
      document.removeEventListener('focusout', handleFocusChange);
      docEl.classList.remove('cb-shell-locked');
      body.classList.remove('cb-shell-locked');
      docEl.style.removeProperty('--cb-vv-height');
      docEl.style.removeProperty('--cb-vv-top');
    };
  }, []);


  const categories = useMemo(() => user?.chatCategories || [], [user?.chatCategories]);

  useEffect(() => {
    if (filter !== 'all' && !categories.some((c) => c.id === filter)) {
      setFilter('all');
    }
  }, [categories, filter]);

  const filteredItems = useMemo(() => {
    return filterConversationsByCategory({
      chats,
      groups,
      channels,
      uid: user?.uid || '',
      activeCategoryId: filter,
      categories,
      searchQuery: '',
    });
  }, [chats, groups, channels, filter, categories, user?.uid]);

  if (!user) return null;

  // Banned user lock screen
  if (user.isBanned) {
    return (
      <div className="min-h-screen bg-slate-50 dark:bg-slate-950 flex items-center justify-center p-6">
        <div className="max-w-md w-full rounded-2xl bg-white dark:bg-slate-900 border border-red-200 dark:border-red-900/50 p-8 text-center shadow-sm">
          <div className="w-14 h-14 mx-auto rounded-2xl bg-red-50 dark:bg-red-950/60 text-red-600 dark:text-red-400 flex items-center justify-center">
            <ShieldAlert className="w-7 h-7" />
          </div>
          <h1 className="mt-4 text-xl font-bold text-slate-900 dark:text-slate-100">Account Suspended</h1>
          <p className="mt-2 text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
            Your ChatBoat account (<span className="font-mono">@{user.username}</span>) has been suspended for
            violating platform policies. Access to messaging, groups, and channels is disabled.
          </p>
          <button
            onClick={() => logout().then(() => navigate('/login'))}
            className="mt-6 w-full py-2.5 px-4 rounded-xl bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-sm font-medium inline-flex items-center justify-center gap-2 hover:opacity-90"
          >
            <LogOut className="w-4 h-4" />
            <span>Sign Out</span>
          </button>
        </div>
      </div>
    );
  }

  const toggleThemeQuick = async () => {
    const next = resolvedTheme === 'dark' ? 'light' : 'dark';
    setTheme(next);
    try {
      await apiFetch('/api/users/me', {
        method: 'PATCH',
        body: JSON.stringify({ themePreference: next }),
      });
    } catch {
      // ignore
    }
  };

  const totalUnreadChats = chats.reduce((acc, c) => acc + (c.unreadCounts[user.uid] || 0), 0);

  return (
    <div className="cb-app-viewport overflow-hidden flex flex-col bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100">
      <div className="flex-1 min-h-0 flex overflow-hidden">
        {/* Desktop Navigation Rail */}
        <aside className="hidden lg:flex flex-col items-center w-[68px] shrink-0 bg-white dark:bg-slate-900 border-r border-slate-200 dark:border-slate-800 py-4 justify-between">
          <div className="flex flex-col items-center gap-3 w-full">
            <Link to="/app" title="ChatBoat" className="mb-2">
              <ChatBoatLogo size={40} />
            </Link>

            <NavLink
              to="/app"
              onClick={() => setSearchOpen(false)}
              title="Messages (Alt+1)"
              className={({ isActive }) =>
                `relative w-11 h-11 rounded-xl flex items-center justify-center transition-colors ${
                  !searchOpen && (isActive || isConversationScreen)
                    ? 'bg-sky-600 text-white shadow-sm shadow-sky-600/20'
                    : 'text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-slate-100'
                }`
              }
            >
              <MessageSquare className="w-5 h-5" />
              {totalUnreadChats > 0 && (
                <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-sky-500 text-white text-[10px] font-semibold tabular-nums flex items-center justify-center border-2 border-white dark:border-slate-900">
                  {totalUnreadChats > 99 ? '99+' : totalUnreadChats}
                </span>
              )}
            </NavLink>

            <button
              type="button"
              onClick={openUnifiedSearch}
              title="Search & Explore (Ctrl+K)"
              aria-label="Search & Explore"
              className={`w-11 h-11 rounded-xl flex items-center justify-center transition-colors ${
                searchOpen
                  ? 'bg-sky-600 text-white shadow-sm shadow-sky-600/20'
                  : 'text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-slate-100'
              }`}
            >
              <Search className="w-5 h-5" />
            </button>

            <NavLink
              to="/groups/new"
              title="Create Group"
              className={({ isActive }) =>
                `w-11 h-11 rounded-xl flex items-center justify-center transition-colors ${
                  isActive
                    ? 'bg-sky-600 text-white shadow-sm shadow-sky-600/20'
                    : 'text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-slate-100'
                }`
              }
            >
              <Users className="w-5 h-5" />
            </NavLink>

            <NavLink
              to="/channels/new"
              title="Create Public Channel"
              className={({ isActive }) =>
                `w-11 h-11 rounded-xl flex items-center justify-center transition-colors ${
                  isActive
                    ? 'bg-sky-600 text-white shadow-sm shadow-sky-600/20'
                    : 'text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-slate-100'
                }`
              }
            >
              <Radio className="w-5 h-5" />
            </NavLink>

            {user.isOwner && (
              <NavLink
                to="/admin"
                title="Owner Admin Panel"
                className={({ isActive }) =>
                  `w-11 h-11 rounded-xl flex items-center justify-center transition-colors ${
                    isActive || location.pathname.startsWith('/admin')
                      ? 'bg-amber-500 text-white shadow-sm shadow-amber-500/20'
                      : 'text-amber-600 dark:text-amber-400 hover:bg-amber-50 dark:hover:bg-amber-950/40'
                  }`
                }
              >
                <ShieldAlert className="w-5 h-5" />
              </NavLink>
            )}
          </div>

          <div className="flex flex-col items-center gap-3">
            <button
              onClick={toggleThemeQuick}
              title={`Switch to ${resolvedTheme === 'dark' ? 'Light' : 'Dark'} mode`}
              aria-label="Toggle theme"
              className="w-11 h-11 rounded-xl flex items-center justify-center text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-slate-100 transition-colors"
            >
              {resolvedTheme === 'dark' ? <Sun className="w-5 h-5" /> : <Moon className="w-5 h-5" />}
            </button>

            <NavLink
              to="/settings"
              title="Settings (Alt+3)"
              className={({ isActive }) =>
                `w-11 h-11 rounded-xl flex items-center justify-center transition-colors ${
                  isActive
                    ? 'bg-sky-600 text-white shadow-sm shadow-sky-600/20'
                    : 'text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-slate-100'
                }`
              }
            >
              <Settings className="w-5 h-5" />
            </NavLink>

            <Link to={`/u/${user.username}`} title={`${user.displayName} (@${user.username})`} className="mt-1">
              <Avatar
                src={user.photoURL}
                name={user.displayName}
                size="sm"
                isOnline
                storyCount={user.storyCount}
                hasUnviewedStories={user.hasUnviewedStories}
              />
            </Link>
          </div>
        </aside>

        {/* Desktop Conversation Sidebar */}
        {showConversationSidebar && (
          <aside className="hidden lg:flex flex-col w-[320px] shrink-0 bg-white dark:bg-slate-900 border-r border-slate-200 dark:border-slate-800">
            {searchOpen ? (
              <UnifiedSearchPanel
                compact
                chats={chats}
                groups={groups}
                channels={channels}
                uid={user.uid}
                onClose={() => setSearchOpen(false)}
              />
            ) : (
              <>
                <div className="p-4 border-b border-slate-200 dark:border-slate-800 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <h2 className="text-lg font-bold tracking-tight text-slate-900 dark:text-slate-100">ChatBoat</h2>
                      <p className="text-xs text-slate-500 dark:text-slate-400">Sail Into Conversations</p>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => setSearchOpen(true)}
                        title="Search & Explore"
                        aria-label="Search & Explore"
                        className="w-8 h-8 rounded-lg bg-sky-600 hover:bg-sky-700 text-white flex items-center justify-center transition-colors"
                      >
                        <Search className="w-4 h-4" />
                      </button>
                      <div ref={plusMenuRef} className="relative">
                        <button
                          type="button"
                          onClick={() => setPlusMenuOpen((v) => !v)}
                          title="Create Group or Channel"
                          aria-label="Create Group or Channel"
                          aria-expanded={plusMenuOpen}
                          className="w-8 h-8 rounded-lg bg-sky-600 hover:bg-sky-700 text-white flex items-center justify-center transition-colors"
                        >
                          <Plus className="w-4 h-4" />
                        </button>
                        {plusMenuOpen && (
                          <div className="absolute right-0 mt-1.5 w-48 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-xl py-1 z-40">
                            <Link
                              to="/groups/new"
                              onClick={() => setPlusMenuOpen(false)}
                              className="flex items-center gap-2.5 px-3.5 py-2.5 text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                            >
                              <Users className="w-4 h-4 text-sky-600 shrink-0" />
                              <span>New Group</span>
                            </Link>
                            <Link
                              to="/channels/new"
                              onClick={() => setPlusMenuOpen(false)}
                              className="flex items-center gap-2.5 px-3.5 py-2.5 text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                            >
                              <Radio className="w-4 h-4 text-sky-600 shrink-0" />
                              <span>New Channel</span>
                            </Link>
                          </div>
                        )}
                      </div>
                    </div>
                  </div>

                  {categories.length > 0 && (
                    <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800/80 rounded-xl overflow-x-auto">
                      <button
                        type="button"
                        onClick={() => setFilter('all')}
                        className={`px-2.5 py-1 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 ${
                          filter === 'all'
                            ? 'bg-white dark:bg-slate-900 text-sky-600 dark:text-sky-400 shadow-xs'
                            : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                        }`}
                      >
                        All
                      </button>
                      {categories.map((cat) => (
                        <button
                          key={cat.id}
                          type="button"
                          onClick={() => setFilter(cat.id)}
                          className={`px-2.5 py-1 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 ${
                            filter === cat.id
                              ? 'bg-white dark:bg-slate-900 text-sky-600 dark:text-sky-400 shadow-xs'
                              : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                          }`}
                        >
                          {cat.name}
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                <StoriesBar compact />

                <div className="flex-1 overflow-y-auto p-2 space-y-0.5">
                  {listLoading ? (
                    <div className="space-y-2 p-2">
                      {[1, 2, 3, 4, 5].map((n) => (
                        <div key={n} className="flex items-center gap-3 p-2 rounded-xl animate-pulse">
                          <div className="w-11 h-11 rounded-full bg-slate-200 dark:bg-slate-800 shrink-0" />
                          <div className="flex-1 space-y-2">
                            <div className="h-3.5 w-2/3 rounded bg-slate-200 dark:bg-slate-800" />
                            <div className="h-3 w-4/5 rounded bg-slate-100 dark:bg-slate-800/60" />
                          </div>
                        </div>
                      ))}
                    </div>
                  ) : filteredItems.length === 0 ? (
                    <div className="py-12 px-4 text-center">
                      <div className="w-11 h-11 rounded-2xl bg-sky-50 dark:bg-sky-950/50 text-sky-600 dark:text-sky-400 flex items-center justify-center mx-auto">
                        {filter === 'archived' ? <Archive className="w-5 h-5" /> : <MessageSquare className="w-5 h-5" />}
                      </div>
                      <p className="mt-3 text-sm font-medium text-slate-900 dark:text-slate-100">
                        {filter === 'archived' ? 'No archived chats' : 'No conversations yet'}
                      </p>
                      <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                        Search for people, join a group, or subscribe to a public channel.
                      </p>
                      <button
                        type="button"
                        onClick={() => setSearchOpen(true)}
                        className="mt-4 inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-xs font-medium"
                      >
                        <Search className="w-3.5 h-3.5" />
                        <span>Search ChatBoat</span>
                      </button>
                    </div>
                  ) : (
                filteredItems.map((item) => {
                  if (item.kind === 'chat') {
                    const c = item.data;
                    const active = location.pathname === `/chats/${c.chatId}`;
                    return (
                      <Link
                        key={c.chatId}
                        to={`/chats/${c.chatId}`}
                        className={`flex items-center gap-3 px-3 py-2.5 rounded-xl transition-colors ${
                          active
                            ? 'bg-sky-50 dark:bg-sky-950/60 text-sky-950 dark:text-sky-100'
                            : 'hover:bg-slate-100/80 dark:hover:bg-slate-800/60'
                        }`}
                      >
                        <Avatar
                          src={c.otherUser?.photoURL}
                          name={c.otherUser?.displayName || 'Deleted User'}
                          size="md"
                          isDeleted={Boolean(c.otherUser?.isDeleted)}
                          isOnline={Boolean(c.otherUser?.isOnline && !c.otherUser?.isDeleted)}
                          storyCount={c.otherUser?.storyCount}
                          hasUnviewedStories={c.otherUser?.hasUnviewedStories}
                        />
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center justify-between gap-2">
                            <EntityName
                              name={c.otherUser?.isDeleted ? 'Deleted User' : (c.otherUser?.displayName || 'Deleted User')}
                              isOfficial={!c.otherUser?.isDeleted && c.otherUser?.isOfficial}
                              isVerified={!c.otherUser?.isDeleted && c.otherUser?.isVerified}
                              badgeSize={14}
                              nameClassName="text-sm font-semibold text-slate-900 dark:text-slate-100"
                            />
                            <span className="text-[11px] text-slate-400 tabular-nums shrink-0">
                              {formatRelativeTime(c.lastMessageAt)}
                            </span>
                          </div>
                          <div className="mt-0.5 flex items-center justify-between gap-2">
                            <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                              {c.lastMessage || (c.otherUser?.isDeleted ? 'Deleted account' : `@${c.otherUser?.username}`)}
                            </p>
                            <div className="flex items-center gap-1 shrink-0">
                              {item.muted && <VolumeX className="w-3.5 h-3.5 text-slate-400" />}
                              {item.pinned && <Pin className="w-3.5 h-3.5 text-sky-500" />}
                              {item.unread > 0 && (
                                <span className="min-w-[20px] h-5 px-1.5 rounded-full bg-sky-600 text-white text-[11px] font-semibold tabular-nums flex items-center justify-center">
                                  {item.unread}
                                </span>
                              )}
                            </div>
                          </div>
                        </div>
                      </Link>
                    );
                  }

                  if (item.kind === 'group') {
                    const g = item.data;
                    const active = location.pathname.startsWith(`/groups/${g.groupId}`);
                    const blockedForViewer = Boolean(g.isBanned && g.ownerId !== user.uid);
                    return (
                      <Link
                        key={g.groupId}
                        to={`/groups/${g.groupId}`}
                        onClick={(e) => {
                          if (blockedForViewer) {
                            e.preventDefault();
                            setBannedModal({
                              entityType: 'group',
                              entityId: g.groupId,
                              entityName: g.name,
                            });
                          }
                        }}
                        className={`flex items-center gap-3 px-3 py-2.5 rounded-xl transition-colors ${
                          active
                            ? 'bg-sky-50 dark:bg-sky-950/60'
                            : 'hover:bg-slate-100/80 dark:hover:bg-slate-800/60'
                        }`}
                      >
                        <Avatar src={g.photoURL} name={g.name} size="md" />
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center justify-between gap-2">
                            <EntityName
                              name={g.name}
                              isOfficial={g.isOfficial}
                              isVerified={g.isVerified}
                              isBanned={Boolean(g.isBanned)}
                              badgeSize={14}
                              nameClassName="text-sm font-semibold text-slate-900 dark:text-slate-100"
                            />
                            <span className="text-[11px] text-slate-400 tabular-nums shrink-0">
                              {formatRelativeTime(g.lastMessageAt)}
                            </span>
                          </div>
                          <div className="mt-0.5 flex items-center justify-between gap-2">
                            <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                              {g.isBanned ? 'Group · Restricted' : `Group · ${g.lastMessage}`}
                            </p>
                            {item.muted && <VolumeX className="w-3.5 h-3.5 text-slate-400 shrink-0" />}
                          </div>
                        </div>
                      </Link>
                    );
                  }

                  const ch = item.data;
                  const active =
                    location.pathname === `/channels/${ch.channelId}` ||
                    location.pathname === `/c/${ch.username}`;
                  const blockedForViewer = Boolean(ch.isBanned && ch.ownerId !== user.uid);
                  return (
                    <Link
                      key={ch.channelId}
                      to={`/channels/${ch.channelId}`}
                      onClick={(e) => {
                        if (blockedForViewer) {
                          e.preventDefault();
                          setBannedModal({
                            entityType: 'channel',
                            entityId: ch.channelId,
                            entityName: ch.name,
                          });
                        }
                      }}
                      className={`flex items-center gap-3 px-3 py-2.5 rounded-xl transition-colors ${
                        active
                          ? 'bg-sky-50 dark:bg-sky-950/60'
                          : 'hover:bg-slate-100/80 dark:hover:bg-slate-800/60'
                      }`}
                    >
                      <Avatar src={ch.photoURL} name={ch.name} size="md" />
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center justify-between gap-2">
                          <EntityName
                            name={ch.name}
                            isOfficial={ch.isOfficial}
                            isVerified={ch.isVerified}
                            isBanned={Boolean(ch.isBanned)}
                            badgeSize={14}
                            nameClassName="text-sm font-semibold text-slate-900 dark:text-slate-100"
                          />
                          <span className="text-[11px] text-slate-400 tabular-nums shrink-0">
                            {formatRelativeTime(ch.lastPostAt)}
                          </span>
                        </div>
                        <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400 truncate">
                          {ch.isBanned ? 'Channel · Restricted' : `Channel · ${ch.lastPostText}`}
                        </p>
                      </div>
                    </Link>
                  );
                })
              )}
                </div>
              </>
            )}
          </aside>
        )}

        {/* Main Center Viewport */}
        <main className="flex-1 min-w-0 flex flex-col overflow-hidden bg-slate-50 dark:bg-slate-950">
          <Outlet
            context={{
              chats,
              groups,
              channels,
              listLoading,
              refreshSidebar: loadSidebarData,
              searchOpen,
              setSearchOpen,
              openBannedModal,
            }}
          />
        </main>
      </div>

      {/* iOS-Style App Update Button (shown on home page above Chats & Settings bar for older versions only) */}
      {!isConversationScreen &&
        location.pathname === '/app' &&
        !searchOpen &&
        appUpdate.version &&
        compareSemver(appUpdate.version, APP_VERSION) > 0 && (() => {
          const displayVersion = `v${normalizeVersionString(appUpdate.version)}`;
          const displaySize = formatAppSize(appUpdate.size);
          const safeDownloadUrl = (() => {
            const raw = appUpdate.apkDownloadUrl.trim();
            if (!raw) return '';
            try {
              const parsed = new URL(raw);
              return parsed.protocol === 'http:' || parsed.protocol === 'https:' ? parsed.toString() : '';
            } catch {
              return '';
            }
          })();
          const isAndroidWebView =
            typeof window !== 'undefined' &&
            (window.location.protocol === 'file:' ||
              window.location.hostname === 'appassets.androidplatform.net' ||
              window.location.hostname === 'localhost.localdomain');

          const navigateToDownload = (targetUrl: string) => {
            const win = window as unknown as {
              ChatBoatAndroid?: { openExternalUrl?: (url: string) => void };
            };
            if (win.ChatBoatAndroid?.openExternalUrl) {
              win.ChatBoatAndroid.openExternalUrl(targetUrl);
              return;
            }
            if (isAndroidWebView) {
              window.location.assign(targetUrl);
              return;
            }
            const link = document.createElement('a');
            link.href = targetUrl;
            link.target = '_blank';
            link.rel = 'noopener noreferrer';
            document.body.appendChild(link);
            link.click();
            link.remove();
          };

          const cardContent = (
            <>
              <span className="inline-flex items-center gap-2.5 min-w-0">
                <span className="w-8 h-8 rounded-xl bg-[#007AFF] dark:bg-[#0A84FF] text-white flex items-center justify-center shadow-xs shrink-0">
                  <ArrowDownCircle className="w-[18px] h-[18px]" />
                </span>
                <span className="text-[15px] font-semibold tracking-tight text-slate-900 dark:text-white inline-flex items-center gap-1.5">
                  <span>Update</span>
                  <span className="text-[#007AFF] dark:text-[#0A84FF] text-base leading-none" aria-hidden="true">
                    •
                  </span>
                </span>
              </span>
              <span className="flex flex-col items-end justify-center gap-0.5 leading-tight shrink-0 text-right tabular-nums">
                <span className="block text-[12px] font-semibold text-[#007AFF] dark:text-[#0A84FF]">
                  {displayVersion}
                </span>
                {displaySize && (
                  <span className="block text-[11px] font-medium text-slate-500 dark:text-slate-400">
                    {displaySize}
                  </span>
                )}
              </span>
            </>
          );
          const cardClasses =
            'w-full flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-2xl bg-white/90 dark:bg-slate-800/95 backdrop-blur-xl border border-black/[0.08] dark:border-white/[0.12] shadow-[0_6px_22px_rgba(15,23,42,0.10)] dark:shadow-[0_6px_22px_rgba(0,0,0,0.4)] active:scale-[0.985] transition-all';

          return (
            <div className="lg:hidden shrink-0 px-3 pt-1.5 pb-2 bg-slate-50/90 dark:bg-slate-950/90 z-30">
              {safeDownloadUrl ? (
                <a
                  href={safeDownloadUrl}
                  target={isAndroidWebView ? undefined : '_blank'}
                  rel={isAndroidWebView ? undefined : 'noopener noreferrer'}
                  onClick={(e) => {
                    const win = window as unknown as {
                      ChatBoatAndroid?: { openExternalUrl?: (url: string) => void };
                    };
                    if (win.ChatBoatAndroid?.openExternalUrl) {
                      e.preventDefault();
                      win.ChatBoatAndroid.openExternalUrl(safeDownloadUrl);
                    }
                  }}
                  className={cardClasses}
                >
                  {cardContent}
                </a>
              ) : (
                <button
                  type="button"
                  onClick={async () => {
                    const fresh = await loadAppUpdateInfo();
                    const freshUrl = fresh?.apkDownloadUrl?.trim() || '';
                    if (freshUrl) {
                      try {
                        const parsed = new URL(freshUrl);
                        if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
                          navigateToDownload(parsed.toString());
                          return;
                        }
                      } catch {
                        // fall through to toast
                      }
                    }
                    showToast(
                      `ChatBoat ${displayVersion}${displaySize ? ` (${displaySize})` : ''} is available! App download link is not set yet.`,
                      'info'
                    );
                  }}
                  className={cardClasses}
                >
                  {cardContent}
                </button>
              )}
            </div>
          );
        })()}

      {/* Mobile Bottom Navigation Bar (hidden inside active conversations so keyboard & composer stay unobstructed) */}
      {!isConversationScreen && (
        <nav className="lg:hidden shrink-0 h-16 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md border-t border-slate-200 dark:border-slate-800 grid grid-cols-2 items-center px-2 z-30">
          <NavLink
            to="/app"
            onClick={() => setSearchOpen(false)}
            className={({ isActive }) =>
              `min-h-[44px] flex flex-col items-center justify-center gap-1 text-[11px] font-medium ${
                isActive && !searchOpen ? 'text-sky-600 dark:text-sky-400' : 'text-slate-500 dark:text-slate-400'
              }`
            }
          >
            <div className="relative">
              <MessageSquare className="w-5 h-5" />
              {totalUnreadChats > 0 && (
                <span className="absolute -top-1.5 -right-2 min-w-[16px] h-4 px-1 rounded-full bg-sky-600 text-white text-[9px] font-bold tabular-nums flex items-center justify-center">
                  {totalUnreadChats}
                </span>
              )}
            </div>
            <span>Chats</span>
          </NavLink>

          <NavLink
            to="/settings"
            onClick={() => setSearchOpen(false)}
            className={({ isActive }) =>
              `min-h-[44px] flex flex-col items-center justify-center gap-1 text-[11px] font-medium ${
                isActive ? 'text-sky-600 dark:text-sky-400' : 'text-slate-500 dark:text-slate-400'
              }`
            }
          >
            <Settings className="w-5 h-5" />
            <span>Settings</span>
          </NavLink>
        </nav>
      )}

      <BannedEntityModal
        open={Boolean(bannedModal)}
        entityType={bannedModal?.entityType || 'channel'}
        entityId={bannedModal?.entityId || ''}
        entityName={bannedModal?.entityName}
        onLeft={() => void loadSidebarData()}
        onClose={() => setBannedModal(null)}
      />
    </div>
  );
}
