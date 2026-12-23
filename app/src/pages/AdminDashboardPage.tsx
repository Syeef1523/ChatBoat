import React, { useEffect, useState } from 'react';
import { Link, NavLink, useNavigate } from 'react-router-dom';
import { ArrowUpCircle, Bot, ClipboardList, Download, Flag, KeyRound, Lock, Phone, Radio, ShieldAlert, Smartphone, UserCog, Users, UserPlus, X } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../contexts/ToastContext';
import { apiFetch } from '../lib/api';
import type { AdminStats } from '../types/chatboat';

export function AdminNav() {
  const links = [
    { to: '/admin', label: 'Overview', end: true, icon: <ShieldAlert className="w-4 h-4" /> },
    { to: '/admin/users', label: 'Users', end: false, icon: <UserCog className="w-4 h-4" /> },
    { to: '/admin/bots', label: 'Bots', end: false, icon: <Bot className="w-4 h-4" /> },
    { to: '/admin/numbers', label: '+888 & OTPs', end: false, icon: <Phone className="w-4 h-4" /> },
    { to: '/admin/groups', label: 'Groups', end: false, icon: <Users className="w-4 h-4" /> },
    { to: '/admin/channels', label: 'Channels', end: false, icon: <Radio className="w-4 h-4" /> },
    { to: '/admin/reports', label: 'Reports', end: false, icon: <Flag className="w-4 h-4" /> },
    { to: '/admin/audit-log', label: 'Audit Log', end: false, icon: <ClipboardList className="w-4 h-4" /> },
  ];

  return (
    <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-slate-200 dark:border-slate-800">
      <div>
        <h1 className="text-2xl font-display font-bold text-slate-900 dark:text-white flex items-center gap-2.5">
          <ShieldAlert className="w-6 h-6 text-amber-500" />
          <span>Owner Admin Console</span>
        </h1>
        <p className="text-xs text-slate-500 mt-0.5">Server-verified platform governance & audit trail</p>
      </div>
      <nav className="flex flex-wrap items-center gap-1 p-1 bg-slate-200/70 dark:bg-slate-900 rounded-xl w-full sm:w-auto">
        {links.map((l) => (
          <NavLink
            key={l.to}
            to={l.to}
            end={l.end}
            className={({ isActive }) =>
              `px-3.5 py-1.5 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap transition-colors ${
                isActive
                  ? 'bg-white dark:bg-slate-800 text-sky-600 dark:text-sky-400 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`
            }
          >
            {l.icon}
            <span>{l.label}</span>
          </NavLink>
        ))}
      </nav>
    </div>
  );
}

export function AdminDashboardPage() {
  const { user } = useAuth();
  const { showToast } = useToast();
  const navigate = useNavigate();

  const [stats, setStats] = useState<AdminStats | null>(null);
  const [apkUrlInput, setApkUrlInput] = useState('');
  const [savingApk, setSavingApk] = useState(false);

  // App Update Notification settings
  const [updateVersionInput, setUpdateVersionInput] = useState('');
  const [updateSizeInput, setUpdateSizeInput] = useState('');
  const [updateDownloadUrlInput, setUpdateDownloadUrlInput] = useState('');
  const [savingUpdateConfig, setSavingUpdateConfig] = useState(false);

  // Owner messaging settings
  const [ownerMessageSetting, setOwnerMessageSetting] = useState<'everyone' | 'verified_only' | 'selected_only'>('everyone');
  const [ownerAllowedUsernames, setOwnerAllowedUsernames] = useState<string[]>([]);
  const [newAllowedUsername, setNewAllowedUsername] = useState('');
  const [savingOwnerMsg, setSavingOwnerMsg] = useState(false);

  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!user?.isOwner) {
      navigate('/app');
      return;
    }
    Promise.all([
      apiFetch<{ stats: AdminStats }>('/api/admin/stats'),
      apiFetch<{ ownerMessageSetting: 'everyone' | 'verified_only' | 'selected_only'; ownerAllowedUsernames: string[] }>('/api/admin/owner-messaging'),
    ])
      .then(([sRes, mRes]) => {
        setStats(sRes.stats);
        setApkUrlInput(sRes.stats.apkDownloadUrl || '');
        setUpdateVersionInput(sRes.stats.appUpdateVersion || '');
        setUpdateSizeInput(sRes.stats.appUpdateSize || '');
        setUpdateDownloadUrlInput(sRes.stats.apkDownloadUrl || '');
        if (mRes.ownerMessageSetting) setOwnerMessageSetting(mRes.ownerMessageSetting);
        if (Array.isArray(mRes.ownerAllowedUsernames)) setOwnerAllowedUsernames(mRes.ownerAllowedUsernames);
      })
      .catch(() => {})
      .finally(() => setLoading(false));
  }, [user?.isOwner, navigate]);

  const saveApkLink = async (nextUrl: string) => {
    setSavingApk(true);
    try {
      const res = await apiFetch<{ apkDownloadUrl: string }>('/api/admin/apk-link', {
        method: 'PATCH',
        body: JSON.stringify({ apkDownloadUrl: nextUrl }),
      });
      const savedUrl = res.apkDownloadUrl || '';
      setApkUrlInput(savedUrl);
      setUpdateDownloadUrlInput(savedUrl);
      setStats((prev) => (prev ? { ...prev, apkDownloadUrl: savedUrl } : prev));
      showToast(savedUrl ? 'APK download link updated.' : 'APK download link cleared.', 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to update APK download link.', 'error');
    } finally {
      setSavingApk(false);
    }
  };

  const saveAppUpdateNotification = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingUpdateConfig(true);
    try {
      const res = await apiFetch<{ appUpdateVersion: string; appUpdateSize: string; apkDownloadUrl?: string }>('/api/admin/app-update', {
        method: 'PATCH',
        body: JSON.stringify({
          version: updateVersionInput.trim(),
          size: updateSizeInput.trim(),
          ...(updateDownloadUrlInput.trim() ? { apkDownloadUrl: updateDownloadUrlInput.trim() } : {}),
        }),
      });
      setUpdateVersionInput(res.appUpdateVersion || '');
      setUpdateSizeInput(res.appUpdateSize || '');
      if (typeof res.apkDownloadUrl === 'string') {
        setApkUrlInput(res.apkDownloadUrl);
        setUpdateDownloadUrlInput(res.apkDownloadUrl);
      }
      setStats((prev) =>
        prev
          ? {
              ...prev,
              appUpdateVersion: res.appUpdateVersion || '',
              appUpdateSize: res.appUpdateSize || '',
              apkDownloadUrl: typeof res.apkDownloadUrl === 'string' ? res.apkDownloadUrl : prev.apkDownloadUrl,
            }
          : prev
      );
      showToast(`Update notification saved (v${res.appUpdateVersion} · ${res.appUpdateSize}).`, 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to save update notification.', 'error');
    } finally {
      setSavingUpdateConfig(false);
    }
  };

  const saveOwnerMessagingSettings = async (settingToSave = ownerMessageSetting, listToSave = ownerAllowedUsernames) => {
    setSavingOwnerMsg(true);
    try {
      const res = await apiFetch<{ ownerMessageSetting: 'everyone' | 'verified_only' | 'selected_only'; ownerAllowedUsernames: string[] }>('/api/admin/owner-messaging', {
        method: 'PATCH',
        body: JSON.stringify({
          ownerMessageSetting: settingToSave,
          ownerAllowedUsernames: listToSave,
        }),
      });
      setOwnerMessageSetting(res.ownerMessageSetting);
      setOwnerAllowedUsernames(res.ownerAllowedUsernames || []);
      showToast('Owner messaging permissions updated.', 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to update settings', 'error');
    } finally {
      setSavingOwnerMsg(false);
    }
  };

  const addAllowedUsername = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = newAllowedUsername.trim().toLowerCase().replace(/^@+/, '');
    if (!clean) return;
    if (ownerAllowedUsernames.includes(clean)) {
      setNewAllowedUsername('');
      return;
    }
    const nextList = [...ownerAllowedUsernames, clean];
    setOwnerAllowedUsernames(nextList);
    setNewAllowedUsername('');
    void saveOwnerMessagingSettings(ownerMessageSetting, nextList);
  };

  const removeAllowedUsername = (uname: string) => {
    const nextList = ownerAllowedUsernames.filter((u) => u !== uname);
    setOwnerAllowedUsernames(nextList);
    void saveOwnerMessagingSettings(ownerMessageSetting, nextList);
  };

  if (!user?.isOwner) return null;

  return (
    <div className="flex-1 overflow-y-auto overflow-x-hidden p-4 sm:p-8">
      <div className="max-w-6xl mx-auto space-y-6">
        <AdminNav />

        {loading || !stats ? (
          <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {[1, 2, 3, 4, 5, 6, 7, 8].map((n) => (
              <div key={n} className="h-24 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 animate-pulse" />
            ))}
          </div>
        ) : (
          <>
            <div className="grid sm:grid-cols-2 lg:grid-cols-5 gap-4">
              {[
                ['Registered Users', stats.totalUsers],
                ['Active Verified Users', stats.activeUsers],
                ['Total Bots', stats.totalBots ?? 0],
                ['Total Groups', stats.totalGroups],
                ['Public Channels', stats.totalChannels],
                ['Total Messages & Posts', stats.totalMessages],
                ['Banned Accounts', stats.bannedUsers],
                ['Banned Groups & Channels', stats.bannedGroupsAndChannels],
                ['Open Reports', stats.openReports],
                ['Issued +888 Numbers', stats.virtualNumbersCount ?? 0],
                ['Active +888 OTPs', stats.activeOtpsCount ?? 0],
              ].map(([label, val]) => (
                <div
                  key={String(label)}
                  className="p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800"
                >
                  <p className="text-xs text-slate-500 dark:text-slate-400">{label}</p>
                  <p className="mt-1.5 text-2xl font-display font-bold tabular-nums text-slate-900 dark:text-white">
                    {val}
                  </p>
                </div>
              ))}
            </div>

            <Link
              to="/admin/numbers"
              className={`rounded-2xl border p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3.5 transition-colors ${
                (stats.activeOtpsCount ?? 0) > 0
                  ? 'bg-sky-50 dark:bg-sky-950/40 border-sky-300 dark:border-sky-800'
                  : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 hover:border-sky-300'
              }`}
            >
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-10 h-10 rounded-xl bg-sky-600 text-white flex items-center justify-center shrink-0">
                  <KeyRound className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-slate-900 dark:text-white">
                    Unknown Country (+888) Numbers & 6-Digit OTP Console
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    {(stats.activeOtpsCount ?? 0) > 0
                      ? `${stats.activeOtpsCount} active 6-digit OTP request(s) waiting in Admin Console.`
                      : 'Generate +888 friend numbers and view incoming 6-digit registration/settings OTPs.'}
                  </p>
                </div>
              </div>
              <span className="w-full sm:w-auto sm:min-w-[190px] px-4 py-2.5 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-sm font-semibold text-center shrink-0 transition-colors">
                Open +888 & OTPs
              </span>
            </Link>
          </>
        )}

        {/* Who Can Message Me (Owner Restrictions) */}
        <section className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 space-y-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-white flex items-center gap-2">
              <Lock className="w-4 h-4 text-sky-600" />
              <span>Who Can Message Me (Owner)</span>
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Control which users are permitted to send private messages to your owner account.
            </p>
          </div>

          <div className="space-y-3">
            {[
              ['everyone', '1. Everyone', 'Any registered user can send you private messages.'],
              ['verified_only', '2. Only verified users', 'Only users with a Normal (Verified) or Boat (Official) badge can message you.'],
              ['selected_only', '3. My Selected users', 'Only specifically whitelisted usernames can message you.'],
            ].map(([id, title, desc]) => (
              <label
                key={id}
                className={`flex items-start gap-3 p-3.5 rounded-xl border cursor-pointer transition-colors ${
                  ownerMessageSetting === id
                    ? 'border-sky-500 bg-sky-50/50 dark:bg-sky-950/30'
                    : 'border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/40'
                }`}
              >
                <input
                  type="radio"
                  name="ownerMessageSetting"
                  checked={ownerMessageSetting === id}
                  onChange={(e) => {
                    if (e.target.checked && ownerMessageSetting !== id) {
                      const val = id as 'everyone' | 'verified_only' | 'selected_only';
                      setOwnerMessageSetting(val);
                      void saveOwnerMessagingSettings(val, ownerAllowedUsernames);
                    }
                  }}
                  className="mt-0.5 text-sky-600 focus:ring-sky-500"
                />
                <div className="space-y-0.5">
                  <p className="text-sm font-semibold text-slate-900 dark:text-white">{title}</p>
                  <p className="text-xs text-slate-500 dark:text-slate-400">{desc}</p>
                </div>
              </label>
            ))}
          </div>

          {ownerMessageSetting === 'selected_only' && (
            <div className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-3">
              <p className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                Allowed Usernames Whitelist
              </p>
              <form onSubmit={addAllowedUsername} className="flex flex-col sm:flex-row gap-2">
                <input
                  type="text"
                  value={newAllowedUsername}
                  onChange={(e) => setNewAllowedUsername(e.target.value)}
                  placeholder="Enter username (e.g. syeef)"
                  className="flex-1 min-w-0 px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm text-slate-900 dark:text-white outline-none focus:border-sky-500"
                />
                <button
                  type="submit"
                  disabled={savingOwnerMsg || !newAllowedUsername.trim()}
                  className="w-full sm:w-auto sm:min-w-[150px] px-4 py-2.5 rounded-xl bg-sky-600 hover:bg-sky-700 disabled:opacity-50 text-white text-sm font-medium inline-flex items-center justify-center gap-1.5 shrink-0"
                >
                  <UserPlus className="w-4 h-4" />
                  <span>Add</span>
                </button>
              </form>

              {ownerAllowedUsernames.length === 0 ? (
                <p className="text-xs text-slate-400 italic">No usernames added yet. Whitelisted users will be able to message you.</p>
              ) : (
                <div className="flex flex-wrap gap-2 pt-1">
                  {ownerAllowedUsernames.map((uname) => (
                    <span
                      key={uname}
                      className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-slate-100 dark:bg-slate-800 text-xs font-medium text-slate-800 dark:text-slate-200"
                    >
                      <span>@{uname}</span>
                      <button
                        type="button"
                        onClick={() => removeAllowedUsername(uname)}
                        className="text-slate-400 hover:text-red-600"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </span>
                  ))}
                </div>
              )}
            </div>
          )}
        </section>

        {/* App APK Download Link Settings */}
        <section className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-semibold text-slate-900 dark:text-white flex items-center gap-2">
                <Smartphone className="w-4 h-4 text-sky-600" />
                <span>App APK Download Link</span>
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Set the direct app download URL used by both the “Download APK” button and the in-app Update button.
              </p>
            </div>
            {stats?.apkDownloadUrl && (
              <a
                href={stats.apkDownloadUrl}
                target="_blank"
                rel="noopener noreferrer"
                download
                className="inline-flex items-center gap-1.5 text-xs font-medium text-sky-600 dark:text-sky-400 hover:underline"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Test Link</span>
              </a>
            )}
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              void saveApkLink(apkUrlInput.trim());
            }}
            className="flex flex-col sm:flex-row gap-2.5"
          >
            <input
              type="url"
              value={apkUrlInput}
              onChange={(e) => setApkUrlInput(e.target.value)}
              placeholder="https://example.com/chatboat.apk"
              className="flex-1 min-w-0 px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm text-slate-900 dark:text-white outline-none focus:border-sky-500"
            />
            <div className="flex items-center gap-2 w-full sm:w-auto shrink-0">
              <button
                type="submit"
                disabled={savingApk}
                className="flex-1 sm:flex-initial sm:min-w-[165px] px-5 py-2.5 rounded-xl bg-sky-600 hover:bg-sky-700 disabled:opacity-60 text-white text-sm font-semibold text-center transition-colors"
              >
                {savingApk ? 'Saving…' : 'Save Link'}
              </button>
              {(stats?.apkDownloadUrl || apkUrlInput) && (
                <button
                  type="button"
                  disabled={savingApk}
                  onClick={() => void saveApkLink('')}
                  className="flex-1 sm:flex-initial sm:min-w-[100px] px-4 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-sm font-medium text-slate-700 dark:text-slate-300 text-center transition-colors"
                >
                  Clear
                </button>
              )}
            </div>
          </form>
        </section>

        {/* Update Notification (App Version & Size) */}
        <section className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 space-y-3.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-semibold text-slate-900 dark:text-white flex items-center gap-2">
                <ArrowUpCircle className="w-4 h-4 text-sky-600" />
                <span>Update Notification</span>
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Set the new app version, size, and download link. Clicking the Update button on lower app versions redirects directly to the app download link.
              </p>
            </div>
            {stats?.appUpdateVersion && (
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-sky-50 dark:bg-sky-950/50 border border-sky-200 dark:border-sky-800 text-xs font-semibold text-sky-700 dark:text-sky-300 tabular-nums">
                <span>Active: v{stats.appUpdateVersion}</span>
                {stats.appUpdateSize && <span>· {stats.appUpdateSize}</span>}
              </span>
            )}
          </div>

          <form onSubmit={saveAppUpdateNotification} className="flex flex-col gap-3">
            <div>
              <label className="block text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1">
                New Version
              </label>
              <input
                type="text"
                required
                value={updateVersionInput}
                onChange={(e) => setUpdateVersionInput(e.target.value)}
                placeholder="e.g. 1.1.4"
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm text-slate-900 dark:text-white outline-none focus:border-sky-500 tabular-nums"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1">
                App Size
              </label>
              <input
                type="text"
                required
                value={updateSizeInput}
                onChange={(e) => setUpdateSizeInput(e.target.value)}
                placeholder="e.g. 18.5MB"
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm text-slate-900 dark:text-white outline-none focus:border-sky-500 tabular-nums"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1">
                App Download Link
              </label>
              <input
                type="url"
                value={updateDownloadUrlInput}
                onChange={(e) => setUpdateDownloadUrlInput(e.target.value)}
                placeholder="https://example.com/chatboat-latest.apk"
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm text-slate-900 dark:text-white outline-none focus:border-sky-500"
              />
            </div>
            <div>
              <button
                type="submit"
                disabled={savingUpdateConfig || !updateVersionInput.trim() || !updateSizeInput.trim()}
                className="w-full sm:w-auto sm:min-w-[165px] px-5 py-2.5 rounded-xl bg-sky-600 hover:bg-sky-700 disabled:opacity-60 text-white text-sm font-semibold text-center transition-colors"
              >
                {savingUpdateConfig ? 'Saving…' : 'Save Update'}
              </button>
            </div>
          </form>
        </section>
      </div>
    </div>
  );
}
