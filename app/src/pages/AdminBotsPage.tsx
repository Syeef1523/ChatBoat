import React, { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useOutletContext } from 'react-router-dom';
import {
  Bot,
  Camera,
  ExternalLink,
  Globe,
  Loader2,
  Pencil,
  Search,
  ShieldBan,
  ShieldCheck,
  Terminal,
  Trash2,
  X,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../contexts/ToastContext';
import { apiFetch, formatRelativeTime, uploadImageWithProgress } from '../lib/api';
import type { AdminBotItem } from '../types/chatboat';
import { AdminNav } from './AdminDashboardPage';
import { Avatar } from '../components/Avatar';
import { EntityName, OfficialBadge, VerifiedBadge } from '../components/EntityBadges';

export function AdminBotsPage() {
  const { user } = useAuth();
  const { showToast } = useToast();
  const navigate = useNavigate();
  const outletCtx = useOutletContext<{ refreshSidebar?: () => void } | null>();

  const [query, setQuery] = useState('');
  const [bots, setBots] = useState<AdminBotItem[]>([]);
  const [loading, setLoading] = useState(true);

  // Edit modal state
  const [editingBot, setEditingBot] = useState<AdminBotItem | null>(null);
  const [botDisplayName, setBotDisplayName] = useState('');
  const [botBio, setBotBio] = useState('');
  const [botDescription, setBotDescription] = useState('');
  const [botPhotoURL, setBotPhotoURL] = useState('');
  const [botPhotoPct, setBotPhotoPct] = useState<number | null>(null);
  const [savingBot, setSavingBot] = useState(false);

  // Delete confirm state
  const [deletingBot, setDeletingBot] = useState<AdminBotItem | null>(null);
  const [deletingBusy, setDeletingBusy] = useState(false);

  const loadBots = useCallback(async (q: string) => {
    setLoading(true);
    try {
      const res = await apiFetch<{ bots: AdminBotItem[] }>(`/api/admin/bots?q=${encodeURIComponent(q)}`);
      setBots(res.bots || []);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to load bots', 'error');
    } finally {
      setLoading(false);
    }
  }, [showToast]);

  useEffect(() => {
    if (!user?.isOwner) {
      navigate('/app');
      return;
    }
    const t = setTimeout(() => void loadBots(query), 180);
    return () => clearTimeout(t);
  }, [query, user?.isOwner, navigate, loadBots]);

  const mutateBot = async (
    botUid: string,
    patch: {
      isBanned?: boolean;
      isVerified?: boolean;
      isOfficial?: boolean;
      displayName?: string;
      bio?: string;
      botDescription?: string;
      photoURL?: string;
    }
  ) => {
    try {
      await apiFetch(`/api/admin/users/${botUid}`, {
        method: 'PATCH',
        body: JSON.stringify(patch),
      });
      await loadBots(query);
      outletCtx?.refreshSidebar?.();
      showToast('Bot updated.', 'success');
      return true;
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Update failed', 'error');
      return false;
    }
  };

  const openEditor = (bot: AdminBotItem) => {
    setEditingBot(bot);
    setBotDisplayName(bot.displayName);
    setBotBio(bot.bio || '');
    setBotDescription(bot.botDescription || '');
    setBotPhotoURL(bot.photoURL || '');
  };

  const handlePhotoUpload = async (file: File) => {
    setBotPhotoPct(0);
    try {
      const up = await uploadImageWithProgress(file, 'avatar', (pct) => setBotPhotoPct(pct));
      setBotPhotoURL(up.url);
      showToast('Bot picture uploaded. Click Save Changes to apply.', 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Photo upload failed', 'error');
    } finally {
      setBotPhotoPct(null);
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingBot) return;
    setSavingBot(true);
    try {
      const ok = await mutateBot(editingBot.uid, {
        displayName: botDisplayName.trim(),
        bio: botBio,
        botDescription: editingBot.isNonRepliable ? undefined : botDescription,
        photoURL: botPhotoURL,
      });
      if (ok) setEditingBot(null);
    } finally {
      setSavingBot(false);
    }
  };

  const handleDelete = async () => {
    if (!deletingBot) return;
    setDeletingBusy(true);
    try {
      await apiFetch(`/api/admin/bots/${deletingBot.uid}`, { method: 'DELETE' });
      showToast(`Deleted @${deletingBot.username}.`, 'success');
      setDeletingBot(null);
      await loadBots(query);
      outletCtx?.refreshSidebar?.();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to delete bot', 'error');
    } finally {
      setDeletingBusy(false);
    }
  };

  if (!user?.isOwner) return null;

  const systemCount = bots.filter((b) => b.isSystemBot).length;
  const userBotsCount = bots.filter((b) => !b.isSystemBot).length;
  const webhookCount = bots.filter((b) => b.webhookActive).length;

  return (
    <div className="flex-1 overflow-y-auto overflow-x-hidden p-4 sm:p-8">
      <div className="max-w-6xl mx-auto space-y-6">
        <AdminNav />

        <div className="grid sm:grid-cols-3 gap-3.5">
          {[
            ['Total Bots', bots.length],
            ['System / User Bots', `${systemCount} / ${userBotsCount}`],
            ['Webhooks Active', webhookCount],
          ].map(([label, val]) => (
            <div
              key={String(label)}
              className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800"
            >
              <p className="text-xs text-slate-500 dark:text-slate-400">{label}</p>
              <p className="mt-1 text-xl font-display font-bold tabular-nums text-slate-900 dark:text-white">
                {val}
              </p>
            </div>
          ))}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="relative max-w-md w-full">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search bots by name, @username, ID, or owner..."
              className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-sm outline-none focus:border-sky-500"
            />
          </div>
          <Link
            to="/docs/bots"
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-medium text-sky-600 dark:text-sky-400"
          >
            <ExternalLink className="w-3.5 h-3.5" />
            <span>Bot API Docs</span>
          </Link>
        </div>

        {loading ? (
          <div className="space-y-3">
            {[1, 2, 3].map((i) => (
              <div
                key={i}
                className="h-24 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 animate-pulse"
              />
            ))}
          </div>
        ) : bots.length === 0 ? (
          <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-10 text-center">
            <Bot className="w-9 h-9 text-slate-400 mx-auto mb-2.5" />
            <p className="text-sm font-medium text-slate-700 dark:text-slate-300">No bots found</p>
            <p className="text-xs text-slate-500 mt-1">
              {query ? 'Try a different search query.' : 'Create a bot using @botmother to see it here.'}
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            {bots.map((bot) => (
              <div
                key={bot.uid}
                className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4"
              >
                <div className="flex items-start gap-3.5 min-w-0">
                  <Avatar src={bot.photoURL} name={bot.displayName} size="lg" />
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <Link
                        to={`/u/${bot.username}`}
                        className="text-sm font-semibold text-slate-900 dark:text-white hover:underline"
                      >
                        <EntityName
                          name={bot.displayName}
                          isVerified={bot.isVerified}
                          isOfficial={bot.isOfficial}
                          badgeSize={15}
                        />
                      </Link>
                      <span className="text-xs font-mono text-sky-600 dark:text-sky-400">@{bot.username}</span>
                      <span className="px-2 py-0.5 rounded-md text-[10px] font-semibold uppercase tracking-wide bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
                        {bot.isSystemBot ? 'System' : 'User Bot'}
                      </span>
                      {bot.isBanned && (
                        <span className="px-2 py-0.5 rounded-md text-[10px] font-semibold uppercase tracking-wide bg-red-100 dark:bg-red-950/60 text-red-700 dark:text-red-300">
                          Banned
                        </span>
                      )}
                    </div>

                    {bot.bio && (
                      <p className="text-xs text-slate-600 dark:text-slate-400 line-clamp-2">{bot.bio}</p>
                    )}

                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-slate-500 dark:text-slate-400">
                      <span className="font-mono">ID: {bot.botId || bot.userId}</span>
                      <span>
                        Owner:{' '}
                        {bot.isSystemBot || !bot.ownerUsername ? (
                          <strong className="font-medium text-slate-700 dark:text-slate-300">
                            {bot.ownerDisplayName}
                          </strong>
                        ) : (
                          <Link
                            to={`/u/${bot.ownerUsername}`}
                            className="font-medium text-sky-600 dark:text-sky-400 hover:underline"
                          >
                            @{bot.ownerUsername}
                          </Link>
                        )}
                      </span>
                      {!bot.isNonRepliable && (
                        <>
                          <span className="inline-flex items-center gap-1">
                            <Terminal className="w-3 h-3" />
                            <span>{bot.commandsCount} cmds</span>
                          </span>
                          <span className="inline-flex items-center gap-1">
                            <Globe className="w-3 h-3" />
                            <span>{bot.webhookActive ? 'Webhook' : 'Polling'}</span>
                          </span>
                        </>
                      )}
                      <span>Created {formatRelativeTime(bot.createdAt)}</span>
                    </div>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => openEditor(bot)}
                    className="px-3 py-1.5 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-xs font-medium inline-flex items-center gap-1.5"
                  >
                    <Pencil className="w-3.5 h-3.5" />
                    <span>Edit</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => void mutateBot(bot.uid, { isVerified: !bot.isVerified })}
                    className={`px-3 py-1.5 rounded-xl border text-xs font-medium inline-flex items-center gap-1.5 transition-colors ${
                      bot.isVerified
                        ? 'border-sky-300 dark:border-sky-800 bg-sky-50 dark:bg-sky-950/40 text-sky-700 dark:text-sky-300'
                        : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                    }`}
                  >
                    <VerifiedBadge size={13} />
                    <span>{bot.isVerified ? 'Unverify' : 'Verify'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => void mutateBot(bot.uid, { isOfficial: !bot.isOfficial })}
                    className={`px-3 py-1.5 rounded-xl border text-xs font-medium inline-flex items-center gap-1.5 transition-colors ${
                      bot.isOfficial
                        ? 'border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300'
                        : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                    }`}
                  >
                    <OfficialBadge size={13} />
                    <span>{bot.isOfficial ? 'Remove Official' : 'Official'}</span>
                  </button>

                  {!bot.isSystemBot && (
                    <>
                      <button
                        type="button"
                        onClick={() => void mutateBot(bot.uid, { isBanned: !bot.isBanned })}
                        className={`px-3 py-1.5 rounded-xl border text-xs font-medium inline-flex items-center gap-1.5 ${
                          bot.isBanned
                            ? 'border-emerald-300 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-50 dark:hover:bg-emerald-950/30'
                            : 'border-amber-200 dark:border-amber-800/70 text-amber-700 dark:text-amber-300 hover:bg-amber-50 dark:hover:bg-amber-950/30'
                        }`}
                      >
                        {bot.isBanned ? (
                          <>
                            <ShieldCheck className="w-3.5 h-3.5" />
                            <span>Unban</span>
                          </>
                        ) : (
                          <>
                            <ShieldBan className="w-3.5 h-3.5" />
                            <span>Ban</span>
                          </>
                        )}
                      </button>

                      <button
                        type="button"
                        onClick={() => setDeletingBot(bot)}
                        className="px-3 py-1.5 rounded-xl border border-red-200 dark:border-red-900/70 text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 text-xs font-medium inline-flex items-center gap-1.5"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>Delete</span>
                      </button>
                    </>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Edit Bot Modal */}
      {editingBot && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-xs">
          <div className="w-full max-w-md rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl p-6 space-y-4 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-semibold text-slate-900 dark:text-white">
                Edit @{editingBot.username}
              </h3>
              <button
                type="button"
                onClick={() => setEditingBot(null)}
                className="text-slate-400 hover:text-slate-600"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSave} className="space-y-3.5">
              <div>
                <label className="block text-xs font-medium text-slate-500 mb-1.5">Bot Picture</label>
                <div className="flex items-center gap-3">
                  <Avatar src={botPhotoURL} name={botDisplayName || editingBot.displayName} size="lg" />
                  <div className="flex flex-wrap items-center gap-2">
                    <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-xs font-medium cursor-pointer">
                      {botPhotoPct !== null ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Camera className="w-3.5 h-3.5" />
                      )}
                      <span>
                        {botPhotoPct !== null
                          ? `Uploading ${botPhotoPct}%`
                          : botPhotoURL
                            ? 'Change Picture'
                            : 'Upload Picture'}
                      </span>
                      <input
                        type="file"
                        accept="image/jpeg,image/png,image/webp,image/gif"
                        className="hidden"
                        disabled={botPhotoPct !== null}
                        onChange={(e) => {
                          const f = e.target.files?.[0];
                          e.target.value = '';
                          if (f) void handlePhotoUpload(f);
                        }}
                      />
                    </label>
                    {botPhotoURL && (
                      <button
                        type="button"
                        onClick={() => setBotPhotoURL('')}
                        className="px-2.5 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs text-red-600 hover:bg-red-50 dark:hover:bg-red-950/30"
                      >
                        Remove
                      </button>
                    )}
                  </div>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-500 mb-1">Bot Name</label>
                <input
                  type="text"
                  required
                  minLength={2}
                  maxLength={60}
                  value={botDisplayName}
                  onChange={(e) => setBotDisplayName(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-500 mb-1">Bot Bio / About</label>
                <textarea
                  rows={3}
                  maxLength={240}
                  value={botBio}
                  onChange={(e) => setBotBio(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
                />
              </div>

              {!editingBot.isNonRepliable && (
                <div>
                  <label className="block text-xs font-medium text-slate-500 mb-1">
                    Welcome Description (&ldquo;What can this bot do?&rdquo;)
                  </label>
                  <textarea
                    rows={3}
                    maxLength={512}
                    value={botDescription}
                    onChange={(e) => setBotDescription(e.target.value)}
                    placeholder="Shown before starting a chat with this bot"
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
                  />
                </div>
              )}

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setEditingBot(null)}
                  className="px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-sm"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingBot || botPhotoPct !== null}
                  className="px-4 py-2 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-sm font-medium disabled:opacity-50"
                >
                  {savingBot ? 'Saving...' : 'Save Changes'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Delete Bot Confirmation Modal */}
      {deletingBot && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-xs">
          <div className="w-full max-w-sm rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl p-6 space-y-4">
            <h3 className="text-base font-semibold text-slate-900 dark:text-white">
              Delete @{deletingBot.username}?
            </h3>
            <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
              This will permanently remove <strong>{deletingBot.displayName}</strong> and revoke its API token. This action cannot be undone.
            </p>
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                disabled={deletingBusy}
                onClick={() => setDeletingBot(null)}
                className="px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-sm"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={deletingBusy}
                onClick={() => void handleDelete()}
                className="px-4 py-2 rounded-xl bg-red-600 hover:bg-red-700 text-white text-sm font-medium disabled:opacity-50"
              >
                {deletingBusy ? 'Deleting...' : 'Delete Permanently'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
