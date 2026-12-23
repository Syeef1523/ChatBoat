import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useOutletContext } from 'react-router-dom';
import { MessageSquare, Pin, Plus, Radio, Search, Users, VolumeX } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { ChatBoatLogo } from '../components/ChatBoatLogo';
import { Avatar } from '../components/Avatar';
import { EntityName } from '../components/EntityBadges';
import { StoriesBar } from '../components/StoriesUI';
import { UnifiedSearchPanel } from '../components/UnifiedSearchPanel';
import { formatRelativeTime } from '../lib/api';
import { filterConversationsByCategory } from '../lib/categories';
import type { Channel, Chat, Group } from '../types/chatboat';

interface ShellContext {
  chats: Chat[];
  groups: Group[];
  channels: Channel[];
  listLoading: boolean;
  searchOpen?: boolean;
  setSearchOpen?: (open: boolean) => void;
  openBannedModal?: (payload: {
    entityType: 'channel' | 'group';
    entityId: string;
    entityName?: string;
  }) => void;
}

export function DashboardPage() {
  const { user } = useAuth();
  const context = useOutletContext<ShellContext | null>();
  const chats = context?.chats || [];
  const groups = context?.groups || [];
  const channels = context?.channels || [];
  const listLoading = context?.listLoading ?? false;
  const searchOpen = Boolean(context?.searchOpen);
  const setSearchOpen = context?.setSearchOpen;

  const [mobileFilter, setMobileFilter] = useState<string>('all');
  const [plusMenuOpen, setPlusMenuOpen] = useState(false);
  const plusMenuRef = useRef<HTMLDivElement>(null);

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

  const categories = useMemo(() => user?.chatCategories || [], [user?.chatCategories]);

  useEffect(() => {
    if (mobileFilter !== 'all' && !categories.some((c) => c.id === mobileFilter)) {
      setMobileFilter('all');
    }
  }, [categories, mobileFilter]);

  const mobileItems = useMemo(() => {
    const unified = filterConversationsByCategory({
      chats,
      groups,
      channels,
      uid: user?.uid || '',
      activeCategoryId: mobileFilter,
      categories,
      searchQuery: '',
    });
    return unified.map((item) => {
      if (item.kind === 'chat') {
        const c = item.data;
        return {
          kind: 'chat' as const,
          id: c.chatId,
          to: `/chats/${c.chatId}`,
          title: c.otherUser?.isDeleted ? 'Deleted User' : (c.otherUser?.displayName || 'Deleted User'),
          subtitle: c.lastMessage || (c.otherUser?.isDeleted ? 'Deleted account' : `@${c.otherUser?.username}`),
          avatar: c.otherUser?.photoURL || '',
          ts: c.lastMessageAt,
          unread: item.unread,
          isDeleted: Boolean(c.otherUser?.isDeleted),
          isOnline: c.otherUser?.isDeleted ? false : c.otherUser?.isOnline,
          isOfficial: !c.otherUser?.isDeleted && c.otherUser?.isOfficial,
          isVerified: !c.otherUser?.isDeleted && c.otherUser?.isVerified,
          storyCount: c.otherUser?.storyCount,
          hasUnviewedStories: c.otherUser?.hasUnviewedStories,
          pinned: item.pinned,
          muted: item.muted,
        };
      }
      if (item.kind === 'group') {
        const g = item.data;
        return {
          kind: 'group' as const,
          id: g.groupId,
          to: `/groups/${g.groupId}`,
          title: g.name,
          subtitle: g.isBanned ? 'Group · Restricted' : `Group · ${g.lastMessage}`,
          avatar: g.photoURL,
          ts: g.lastMessageAt,
          unread: 0,
          isOfficial: g.isOfficial,
          isVerified: g.isVerified,
          muted: g.isMuted,
          isBanned: Boolean(g.isBanned),
          ownerId: g.ownerId,
        };
      }
      const ch = item.data;
      return {
        kind: 'channel' as const,
        id: ch.channelId,
        to: `/channels/${ch.channelId}`,
        title: ch.name,
        subtitle: ch.isBanned ? 'Channel · Restricted' : `Channel · ${ch.lastPostText}`,
        avatar: ch.photoURL,
        ts: ch.lastPostAt,
        unread: 0,
        isOfficial: ch.isOfficial,
        isVerified: ch.isVerified,
        isBanned: Boolean(ch.isBanned),
        ownerId: ch.ownerId,
      };
    });
  }, [chats, groups, channels, mobileFilter, categories, user?.uid]);

  return (
    <div className="flex-1 flex flex-col min-h-0 overflow-hidden">
      {/* Mobile Full Chat List View */}
      <div className="lg:hidden flex-1 flex flex-col min-h-0 bg-white dark:bg-slate-950">
        {searchOpen ? (
          <UnifiedSearchPanel
            chats={chats}
            groups={groups}
            channels={channels}
            uid={user?.uid || ''}
            onClose={() => setSearchOpen?.(false)}
          />
        ) : (
          <>
            <header className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 space-y-3 bg-white dark:bg-slate-900">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2.5">
                  <ChatBoatLogo size={30} />
                  <h1 className="text-lg font-display font-bold text-slate-900 dark:text-white">ChatBoat</h1>
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setSearchOpen?.(true)}
                    aria-label="Search & Explore"
                    title="Search & Explore"
                    className="w-8 h-8 rounded-lg bg-sky-600 hover:bg-sky-700 text-white flex items-center justify-center transition-colors"
                  >
                    <Search className="w-4 h-4" />
                  </button>
                  <div ref={plusMenuRef} className="relative">
                    <button
                      type="button"
                      onClick={() => setPlusMenuOpen((v) => !v)}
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
                <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-xl overflow-x-auto">
                  <button
                    type="button"
                    onClick={() => setMobileFilter('all')}
                    className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 ${
                      mobileFilter === 'all'
                        ? 'bg-white dark:bg-slate-900 text-sky-600 dark:text-sky-400 shadow-xs'
                        : 'text-slate-600 dark:text-slate-400'
                    }`}
                  >
                    All
                  </button>
                  {categories.map((cat) => (
                    <button
                      key={cat.id}
                      type="button"
                      onClick={() => setMobileFilter(cat.id)}
                      className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 ${
                        mobileFilter === cat.id
                          ? 'bg-white dark:bg-slate-900 text-sky-600 dark:text-sky-400 shadow-xs'
                          : 'text-slate-600 dark:text-slate-400'
                      }`}
                    >
                      {cat.name}
                    </button>
                  ))}
                </div>
              )}
            </header>

            <StoriesBar />

            <div className="flex-1 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-900">
              {listLoading ? (
                <div className="p-4 space-y-3">
                  {[1, 2, 3, 4].map((n) => (
                    <div key={n} className="flex items-center gap-3 animate-pulse">
                      <div className="w-12 h-12 rounded-full bg-slate-200 dark:bg-slate-800" />
                      <div className="flex-1 space-y-2">
                        <div className="h-4 w-1/2 rounded bg-slate-200 dark:bg-slate-800" />
                        <div className="h-3 w-3/4 rounded bg-slate-100 dark:bg-slate-800" />
                      </div>
                    </div>
                  ))}
                </div>
              ) : mobileItems.length === 0 ? (
                <div className="py-16 px-6 text-center">
                  <MessageSquare className="w-10 h-10 text-sky-600 mx-auto" />
                  <p className="mt-3 text-base font-semibold text-slate-900 dark:text-white">No conversations yet</p>
                  <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
                    Find people by their @username or discover public channels.
                  </p>
                  <button
                    type="button"
                    onClick={() => setSearchOpen?.(true)}
                    className="mt-4 inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-sky-600 text-white text-sm font-medium"
                  >
                    <Search className="w-4 h-4" />
                    <span>Search & Explore</span>
                  </button>
                </div>
              ) : (
            mobileItems.map((item) => {
              const isBannedEntity = 'isBanned' in item && Boolean(item.isBanned);
              const blockedForViewer =
                isBannedEntity &&
                (item.kind === 'group' || item.kind === 'channel') &&
                'ownerId' in item &&
                item.ownerId !== user?.uid;
              return (
              <Link
                key={item.id}
                to={item.to}
                onClick={(e) => {
                  if (blockedForViewer && (item.kind === 'group' || item.kind === 'channel')) {
                    e.preventDefault();
                    context?.openBannedModal?.({
                      entityType: item.kind,
                      entityId: item.id,
                      entityName: item.title,
                    });
                  }
                }}
                className="flex items-center gap-3 px-4 py-3 hover:bg-slate-50 dark:hover:bg-slate-900 transition-colors"
              >
                <Avatar
                  src={item.avatar}
                  name={item.title}
                  size="md"
                  isDeleted={'isDeleted' in item && Boolean(item.isDeleted)}
                  isOnline={item.isOnline}
                  storyCount={'storyCount' in item ? item.storyCount : 0}
                  hasUnviewedStories={'hasUnviewedStories' in item ? item.hasUnviewedStories : true}
                />
                <div className="flex-1 min-w-0">
                  <div className="flex items-center justify-between gap-2">
                    <EntityName
                      name={item.title}
                      isOfficial={item.isOfficial}
                      isVerified={item.isVerified}
                      isBanned={isBannedEntity}
                      badgeSize={14}
                      nameClassName="text-sm font-semibold text-slate-900 dark:text-white"
                    />
                    <span className="text-xs text-slate-400 tabular-nums shrink-0">
                      {formatRelativeTime(item.ts)}
                    </span>
                  </div>
                  <div className="mt-0.5 flex items-center justify-between gap-2">
                    <p className="text-xs text-slate-500 dark:text-slate-400 truncate">{item.subtitle}</p>
                    <div className="flex items-center gap-1 shrink-0">
                      {item.muted && <VolumeX className="w-3.5 h-3.5 text-slate-400" />}
                      {item.pinned && <Pin className="w-3.5 h-3.5 text-sky-500" />}
                      {item.unread > 0 && (
                        <span className="min-w-[20px] h-5 px-1.5 rounded-full bg-sky-600 text-white text-[11px] font-bold tabular-nums flex items-center justify-center">
                          {item.unread}
                        </span>
                      )}
                    </div>
                  </div>
                </div>
              </Link>
              );
            })
          )}
        </div>
          </>
        )}
      </div>

      {/* Desktop Center Empty/Welcome Workspace */}
      <div className="hidden lg:flex flex-1 items-center justify-center p-8 overflow-y-auto">
        <div className="max-w-xl w-full text-center space-y-6">
          <div className="inline-flex">
            <ChatBoatLogo size={64} />
          </div>
          <div>
            <h1 className="text-2xl font-display font-bold text-slate-900 dark:text-white">
              Welcome aboard, {user?.displayName}
            </h1>
            <p className="mt-2 text-sm text-slate-500 dark:text-slate-400 max-w-md mx-auto">
              Select a conversation from the left sidebar, or start a new private chat, group, or public channel.
            </p>
          </div>

          <div className="grid sm:grid-cols-3 gap-3 text-left">
            <button
              type="button"
              onClick={() => setSearchOpen?.(true)}
              className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:border-sky-400 dark:hover:border-sky-700 transition-colors text-left"
            >
              <Search className="w-5 h-5 text-sky-600 dark:text-sky-400" />
              <p className="mt-2.5 text-sm font-semibold text-slate-900 dark:text-white">Search &amp; Explore</p>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                Search chats or find people, groups &amp; channels
              </p>
            </button>

            <Link
              to="/groups/new"
              className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:border-sky-400 dark:hover:border-sky-700 transition-colors"
            >
              <Users className="w-5 h-5 text-sky-600 dark:text-sky-400" />
              <p className="mt-2.5 text-sm font-semibold text-slate-900 dark:text-white">Create Group</p>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                Public or invite-only private room
              </p>
            </Link>

            <Link
              to="/channels/new"
              className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:border-sky-400 dark:hover:border-sky-700 transition-colors"
            >
              <Radio className="w-5 h-5 text-sky-600 dark:text-sky-400" />
              <p className="mt-2.5 text-sm font-semibold text-slate-900 dark:text-white">Launch Channel</p>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                Public broadcast to subscribers
              </p>
            </Link>
          </div>

          <p className="text-xs text-slate-400 dark:text-slate-500">
            Tip: Press <kbd className="px-1.5 py-0.5 rounded bg-slate-200 dark:bg-slate-800 font-mono">Ctrl+K</kbd> anytime to search globally.
          </p>
        </div>
      </div>
    </div>
  );
}
