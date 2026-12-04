import React, { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  ArrowDown,
  ArrowUp,
  Ban,
  Bell,
  Camera,
  Check,
  Copy,
  FolderKanban,
  Globe,
  Info,
  KeyRound,
  Laptop,
  Loader2,
  Lock,
  LogOut,
  Mail,
  Monitor,
  Moon,
  Palette,
  Phone,
  Plus,
  Settings as SettingsIcon,
  ShieldAlert,
  ShieldCheck,
  Sun,
  Trash2,
  User,
  X,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useTheme } from '../contexts/ThemeContext';
import { useToast } from '../contexts/ToastContext';
import { apiFetch, formatRelativeTime, uploadImageWithProgress } from '../lib/api';
import { PRESET_CATEGORIES } from '../lib/categories';
import {
  COUNTRY_CODES,
  OWNER_PHONE_NORMALIZED,
  parsePhoneInput,
  splitStoredPhone,
  UNKNOWN_COUNTRY_CODE,
} from '../lib/phone';
import type { Channel, Chat, ChatCategory, Group, SessionInfo, ThemePreference, UserPrivate, UserPublic } from '../types/chatboat';
import { Avatar } from '../components/Avatar';
import { EntityName, OfficialVerificationNotice } from '../components/EntityBadges';
import { ChatBoatLogo } from '../components/ChatBoatLogo';
import { ConfirmDialog } from '../components/Modals';
import { OtpSixBoxInput } from '../components/OtpSixBoxInput';

type SectionId =
  | 'profile'
  | 'edit'
  | 'privacy'
  | 'notifications'
  | 'categories'
  | 'appearance'
  | 'language'
  | 'blocked'
  | 'sessions'
  | 'account'
  | 'about';

export function SettingsPage() {
  const { user, setUser, logout } = useAuth();
  const { theme, setTheme } = useTheme();
  const { showToast } = useToast();
  const navigate = useNavigate();

  const [section, setSection] = useState<SectionId>('profile');

  // Edit Profile
  const [displayName, setDisplayName] = useState(user?.displayName || '');
  const [usernameInput, setUsernameInput] = useState(user?.username || '');
  const [bio, setBio] = useState(user?.bio || '');
  const [photoURL, setPhotoURL] = useState(user?.photoURL || '');
  const [uploadPct, setUploadPct] = useState<number | null>(null);
  const [savingProfile, setSavingProfile] = useState(false);

  // Add / Change Phone Number
  const initialPhone = splitStoredPhone(user?.ownPhoneNumber, user?.ownPhoneCountryCode);
  const [phoneCountryCode, setPhoneCountryCode] = useState(initialPhone.countryCode);
  const [phoneLocalInput, setPhoneLocalInput] = useState(initialPhone.localNumber);
  const [phoneOtpSent, setPhoneOtpSent] = useState(false);
  const [phoneOtpCode, setPhoneOtpCode] = useState('');
  const [requestingPhoneOtp, setRequestingPhoneOtp] = useState(false);
  const [savingPhone, setSavingPhone] = useState(false);

  // Security: Change password & Change email
  const [curPass, setCurPass] = useState('');
  const [newPass, setNewPass] = useState('');
  const [newEmail, setNewEmail] = useState('');
  const [emailPass, setEmailPass] = useState('');

  // Blocked users & sessions
  const [blockedUsers, setBlockedUsers] = useState<UserPublic[]>([]);
  const [sessions, setSessions] = useState<SessionInfo[]>([]);

  // Chat Categories builder
  const [savingCategories, setSavingCategories] = useState(false);
  const [customCatName, setCustomCatName] = useState('');
  const [customIncludeChats, setCustomIncludeChats] = useState(true);
  const [customIncludeGroups, setCustomIncludeGroups] = useState(false);
  const [customIncludeChannels, setCustomIncludeChannels] = useState(false);
  const [customIncludeBots, setCustomIncludeBots] = useState(false);
  const [customOnlyUnread, setCustomOnlyUnread] = useState(false);
  const [customIncludedIds, setCustomIncludedIds] = useState<string[]>([]);
  const [availableTargets, setAvailableTargets] = useState<Array<{ id: string; label: string; kind: 'chat' | 'group' | 'channel' }>>([]);
  const [loadingTargets, setLoadingTargets] = useState(false);

  // Delete account
  const [deletePass, setDeletePass] = useState('');
  const [deleteConfirmOpen, setDeleteConfirmOpen] = useState(false);

  useEffect(() => {
    if (user) {
      setDisplayName(user.displayName);
      setUsernameInput(user.username);
      setBio(user.bio);
      setPhotoURL(user.photoURL);
      const parsed = splitStoredPhone(user.ownPhoneNumber, user.ownPhoneCountryCode);
      setPhoneCountryCode(parsed.countryCode);
      setPhoneLocalInput(parsed.localNumber);
      setPhoneOtpSent(false);
      setPhoneOtpCode('');
    }
  }, [user?.uid, user?.displayName, user?.username, user?.bio, user?.photoURL, user?.ownPhoneNumber, user?.ownPhoneCountryCode]);

  useEffect(() => {
    if (section === 'blocked') {
      apiFetch<{ blockedUsers: UserPublic[] }>('/api/users/me/blocks')
        .then((r) => setBlockedUsers(r.blockedUsers))
        .catch(() => {});
    } else if (section === 'sessions') {
      apiFetch<{ sessions: SessionInfo[] }>('/api/auth/sessions')
        .then((r) => setSessions(r.sessions))
        .catch(() => {});
    } else if (section === 'categories') {
      setLoadingTargets(true);
      Promise.all([
        apiFetch<{ chats: Chat[] }>('/api/chats').catch(() => ({ chats: [] })),
        apiFetch<{ groups: Group[] }>('/api/groups').catch(() => ({ groups: [] })),
        apiFetch<{ channels: Channel[] }>('/api/channels').catch(() => ({ channels: [] })),
      ])
        .then(([cRes, gRes, chRes]) => {
          const targets: Array<{ id: string; label: string; kind: 'chat' | 'group' | 'channel' }> = [
            ...cRes.chats.map((c) => ({
              id: c.chatId,
              label: c.otherUser?.displayName || `@${c.otherUser?.username || 'chat'}`,
              kind: 'chat' as const,
            })),
            ...gRes.groups.map((g) => ({
              id: g.groupId,
              label: g.name,
              kind: 'group' as const,
            })),
            ...chRes.channels
              .filter((ch) => ch.isSubscribed)
              .map((ch) => ({
                id: ch.channelId,
                label: ch.name,
                kind: 'channel' as const,
              })),
          ];
          setAvailableTargets(targets);
        })
        .finally(() => setLoadingTargets(false));
    }
  }, [section]);

  if (!user) return null;

  const selectedCountry = COUNTRY_CODES.find((c) => c.code === phoneCountryCode) || COUNTRY_CODES[0];
  const parsedPhonePreview = parsePhoneInput(phoneCountryCode, phoneLocalInput);
  const isOwnerReservedNumber =
    user.isOwner && parsedPhonePreview.ok && parsedPhonePreview.normalized === OWNER_PHONE_NORMALIZED;
  const requiresUnknownOtp = phoneCountryCode === UNKNOWN_COUNTRY_CODE && !isOwnerReservedNumber;

  const copyText = async (val: string, label: string) => {
    try {
      await navigator.clipboard.writeText(val);
      showToast(label, 'success');
    } catch {
      showToast('Could not copy to clipboard.', 'error');
    }
  };

  const requestPhoneOtp = async () => {
    const parsed = parsePhoneInput(phoneCountryCode, phoneLocalInput);
    if (!parsed.ok) {
      showToast(parsed.error, 'error');
      return;
    }
    setRequestingPhoneOtp(true);
    try {
      const res = await apiFetch<{ otpRequired?: boolean; otpSent?: boolean }>('/api/auth/request-phone-otp', {
        method: 'POST',
        body: JSON.stringify({
          countryCode: phoneCountryCode,
          phoneNumber: phoneLocalInput,
          purpose: 'settings',
          displayName: user.displayName,
          email: user.email,
          username: user.username,
        }),
      });
      if (res.otpRequired && res.otpSent) {
        setPhoneOtpSent(true);
        showToast('6-digit OTP sent to Admin Panel!', 'success');
      } else {
        setPhoneOtpSent(false);
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to request OTP', 'error');
    } finally {
      setRequestingPhoneOtp(false);
    }
  };

  const handleSavePhone = async (e: React.FormEvent) => {
    e.preventDefault();
    const parsed = parsePhoneInput(phoneCountryCode, phoneLocalInput);
    if (!parsed.ok) {
      showToast(parsed.error, 'error');
      return;
    }

    if (requiresUnknownOtp && !phoneOtpSent) {
      await requestPhoneOtp();
      return;
    }

    if (requiresUnknownOtp && !/^\d{6}$/.test(phoneOtpCode.trim())) {
      showToast('Please enter the 6-digit OTP sent to the Admin Panel.', 'error');
      return;
    }

    setSavingPhone(true);
    try {
      const res = await apiFetch<{ user: UserPrivate }>('/api/users/me/phone', {
        method: 'POST',
        body: JSON.stringify({
          countryCode: phoneCountryCode,
          phoneNumber: phoneLocalInput,
          otpCode: requiresUnknownOtp ? phoneOtpCode.trim() : undefined,
        }),
      });
      setUser(res.user);
      setPhoneOtpSent(false);
      setPhoneOtpCode('');
      showToast('Phone number updated!', 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to update phone number', 'error');
    } finally {
      setSavingPhone(false);
    }
  };

  const updateMe = async (patch: Record<string, unknown>, successMsg?: string) => {
    const res = await apiFetch<{ user: UserPrivate }>('/api/users/me', {
      method: 'PATCH',
      body: JSON.stringify(patch),
    });
    setUser(res.user);
    if (successMsg) showToast(successMsg, 'success');
  };

  const handleAvatarUpload = async (file: File) => {
    setUploadPct(0);
    try {
      const up = await uploadImageWithProgress(file, 'avatar', (p) => setUploadPct(p));
      setPhotoURL(up.url);
      await updateMe({ photoURL: up.url }, 'Profile photo updated.');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Upload failed', 'error');
    } finally {
      setUploadPct(null);
    }
  };

  const handleThemeSelect = async (next: ThemePreference) => {
    setTheme(next);
    try {
      await updateMe({ themePreference: next }, `Theme set to ${next}.`);
    } catch {
      // ignore
    }
  };

  const toggleBrowserPush = async () => {
    const hasNativeBridge = Boolean(window.ChatBoatAndroid?.showNotification);
    if (!hasNativeBridge && typeof Notification === 'undefined') {
      showToast('Push notifications are not supported on this device.', 'error');
      return;
    }
    if (!user.notificationPrefs.browserPush && !hasNativeBridge && typeof Notification !== 'undefined') {
      const perm = await Notification.requestPermission();
      if (perm !== 'granted') {
        showToast('Notification permission was denied.', 'error');
        return;
      }
    }
    await updateMe(
      {
        notificationPrefs: {
          ...user.notificationPrefs,
          browserPush: !user.notificationPrefs.browserPush,
        },
      },
      'Notification preference updated.'
    );
  };

  const activeCategories = user.chatCategories || [];

  const saveCategories = async (next: ChatCategory[], msg: string) => {
    setSavingCategories(true);
    try {
      await updateMe({ chatCategories: next }, msg);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to update categories', 'error');
    } finally {
      setSavingCategories(false);
    }
  };

  const togglePresetCategory = (presetId: (typeof PRESET_CATEGORIES)[number]['id']) => {
    const preset = PRESET_CATEGORIES.find((p) => p.id === presetId);
    if (!preset) return;
    const exists = activeCategories.some((c) => c.id === preset.id);
    if (exists) {
      void saveCategories(
        activeCategories.filter((c) => c.id !== preset.id),
        `Removed "${preset.name}" category.`
      );
    } else {
      if (activeCategories.length >= 15) {
        showToast('You can add up to 15 categories.', 'error');
        return;
      }
      void saveCategories(
        [...activeCategories, { id: preset.id, name: preset.name, kind: preset.kind }],
        `Added "${preset.name}" category.`
      );
    }
  };

  const moveCategory = (index: number, dir: -1 | 1) => {
    const target = index + dir;
    if (target < 0 || target >= activeCategories.length) return;
    const next = [...activeCategories];
    const [moved] = next.splice(index, 1);
    next.splice(target, 0, moved);
    void saveCategories(next, 'Category order updated.');
  };

  const handleCreateCustomCategory = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = customCatName.trim();
    if (!cleanName) {
      showToast('Please enter a category name.', 'error');
      return;
    }
    if (activeCategories.length >= 15) {
      showToast('You can add up to 15 categories.', 'error');
      return;
    }
    if (
      !customIncludeChats &&
      !customIncludeGroups &&
      !customIncludeChannels &&
      !customIncludeBots &&
      customIncludedIds.length === 0
    ) {
      showToast('Select at least one chat type or specific conversation.', 'error');
      return;
    }
    const newCat: ChatCategory = {
      id: `cat_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
      name: cleanName.slice(0, 24),
      kind: 'custom',
      includeChats: customIncludeChats,
      includeGroups: customIncludeGroups,
      includeChannels: customIncludeChannels,
      includeBots: customIncludeBots,
      onlyUnread: customOnlyUnread,
      includedIds: customIncludedIds,
    };
    void saveCategories([...activeCategories, newCat], `Added "${newCat.name}" category.`).then(() => {
      setCustomCatName('');
      setCustomIncludedIds([]);
    });
  };

  const navItems: Array<{ id: SectionId; label: string; icon: React.ReactNode }> = [
    { id: 'profile', label: 'My Profile', icon: <User className="w-4 h-4" /> },
    { id: 'edit', label: 'Edit Profile', icon: <Camera className="w-4 h-4" /> },
    { id: 'privacy', label: 'Privacy & Security', icon: <Lock className="w-4 h-4" /> },
    { id: 'notifications', label: 'Notifications', icon: <Bell className="w-4 h-4" /> },
    { id: 'categories', label: 'Chat Categories', icon: <FolderKanban className="w-4 h-4" /> },
    { id: 'appearance', label: 'Appearance', icon: <Palette className="w-4 h-4" /> },
    { id: 'language', label: 'Language', icon: <Globe className="w-4 h-4" /> },
    { id: 'blocked', label: 'Blocked Users', icon: <Ban className="w-4 h-4" /> },
    { id: 'sessions', label: 'Active Sessions', icon: <Laptop className="w-4 h-4" /> },
    { id: 'account', label: 'Account Management', icon: <Trash2 className="w-4 h-4" /> },
    { id: 'about', label: 'About ChatBoat', icon: <Info className="w-4 h-4" /> },
  ];

  return (
    <div className="flex-1 overflow-y-auto overflow-x-hidden p-4 sm:p-8">
      <div className="max-w-5xl mx-auto space-y-6">
        <h1 className="text-2xl font-display font-bold text-slate-900 dark:text-white flex items-center gap-2.5">
          <SettingsIcon className="w-6 h-6 text-sky-600" />
          <span>Settings</span>
        </h1>

        <div className="grid md:grid-cols-12 gap-6 items-start">
          {/* Navigation Menu */}
          <aside className="min-w-0 w-full md:col-span-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-2 space-y-0.5">
            {navItems.map((item) => (
              <button
                key={item.id}
                onClick={() => setSection(item.id)}
                className={`w-full px-3.5 py-2.5 rounded-xl text-sm font-medium flex items-center gap-3 transition-colors text-left ${
                  section === item.id
                    ? 'bg-sky-50 dark:bg-sky-950/60 text-sky-700 dark:text-sky-300'
                    : 'text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800/60'
                }`}
              >
                {item.icon}
                <span>{item.label}</span>
              </button>
            ))}

            {/* Owner-only Admin Panel entry */}
            {user.isOwner && (
              <Link
                to="/admin"
                className="w-full px-3.5 py-2.5 rounded-xl text-sm font-semibold flex items-center gap-3 text-amber-700 dark:text-amber-300 bg-amber-50/70 dark:bg-amber-950/30 hover:bg-amber-100 dark:hover:bg-amber-950/50 transition-colors"
              >
                <ShieldAlert className="w-4 h-4" />
                <span>Admin Panel (Owner)</span>
              </Link>
            )}

            <button
              onClick={() => logout().then(() => navigate('/login'))}
              className="w-full px-3.5 py-2.5 rounded-xl text-sm font-medium flex items-center gap-3 text-red-600 hover:bg-red-50 dark:hover:bg-red-950/30 transition-colors text-left"
            >
              <LogOut className="w-4 h-4" />
              <span>Log Out</span>
            </button>
          </aside>

          {/* Active Settings Pane */}
          <div className="min-w-0 w-full md:col-span-8 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 sm:p-6 space-y-6">
            {section === 'profile' && (
              <div className="space-y-5">
                <div className="flex items-center gap-4 min-w-0">
                  <Avatar
                    src={user.photoURL}
                    name={user.displayName}
                    size="xl"
                    isOnline
                    storyCount={user.storyCount}
                    hasUnviewedStories={user.hasUnviewedStories}
                  />
                  <div className="min-w-0 flex-1">
                    <EntityName
                      name={user.displayName}
                      isOfficial={user.isOfficial}
                      isVerified={user.isVerified}
                      badgeSize={18}
                      nameClassName="text-xl font-display font-bold"
                    />
                    <p className="text-sm font-mono text-sky-600 dark:text-sky-400 break-all">@{user.username}</p>
                    <p className="text-xs text-slate-500 mt-0.5 break-all">{user.email}</p>
                  </div>
                </div>
                {user.isOfficial && <OfficialVerificationNotice />}
                <div className="pt-4 border-t border-slate-100 dark:border-slate-800 grid sm:grid-cols-2 gap-4">
                  <div>
                    <p className="text-xs text-slate-400 mb-1">User ID</p>
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-mono font-semibold text-slate-900 dark:text-white">
                        {user.userId}
                      </span>
                      <button
                        type="button"
                        onClick={() => void copyText(user.userId, 'User ID copied!')}
                        className="p-1 rounded-md text-slate-400 hover:text-sky-600"
                        title="Copy User ID"
                      >
                        <Copy className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                  <div>
                    <p className="text-xs text-slate-400 mb-1">Phone Number</p>
                    <div className="flex flex-wrap items-center gap-2">
                      {user.ownPhoneNumber ? (
                        <>
                          <span className="text-sm font-mono font-semibold text-slate-900 dark:text-white">
                            {user.ownPhoneNumber}
                          </span>
                          <button
                            type="button"
                            onClick={() => void copyText(user.ownPhoneNumber || '', 'Phone number copied!')}
                            className="p-1 rounded-md text-slate-400 hover:text-sky-600"
                            title="Copy phone number"
                          >
                            <Copy className="w-3.5 h-3.5" />
                          </button>
                          {user.privacyPrefs.showPhoneNumber === false && (
                            <span className="px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 text-[11px] text-slate-500">
                              Hidden from public
                            </span>
                          )}
                        </>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setSection('edit')}
                          className="text-xs font-medium text-sky-600 dark:text-sky-400 hover:underline"
                        >
                          + Add Phone Number
                        </button>
                      )}
                    </div>
                  </div>
                </div>
                {user.bio && (
                  <div className="pt-4 border-t border-slate-100 dark:border-slate-800">
                    <p className="text-xs text-slate-400 mb-1">Bio</p>
                    <p className="text-sm text-slate-700 dark:text-slate-300 break-words">{user.bio}</p>
                  </div>
                )}
                <div className="pt-4 border-t border-slate-100 dark:border-slate-800 flex flex-col sm:flex-row gap-3">
                  <button
                    onClick={() => setSection('edit')}
                    className="w-full sm:w-auto sm:min-w-[160px] px-4 py-2.5 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-sm font-medium text-center"
                  >
                    Edit Profile
                  </button>
                  <Link
                    to={`/u/${user.username}`}
                    className="w-full sm:w-auto sm:min-w-[170px] px-4 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-sm font-medium text-center"
                  >
                    View Public Profile
                  </Link>
                </div>
              </div>
            )}

            {section === 'edit' && (
              <div className="space-y-8">
                <form
                  onSubmit={async (e) => {
                    e.preventDefault();
                    setSavingProfile(true);
                    try {
                      const payload: Record<string, unknown> = { displayName, bio, photoURL };
                      if (user.isOwner && usernameInput.trim().toLowerCase() !== user.usernameLowercase) {
                        payload.username = usernameInput.trim();
                      }
                      await updateMe(payload, 'Profile updated!');
                      setSection('profile');
                    } catch (err) {
                      showToast(err instanceof Error ? err.message : 'Save failed', 'error');
                    } finally {
                      setSavingProfile(false);
                    }
                  }}
                  className="space-y-4"
                >
                  <h2 className="text-lg font-semibold">Edit Profile</h2>
                  <div className="flex items-center gap-4">
                    <Avatar src={photoURL} name={displayName} size="lg" />
                    <label className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 text-sm font-medium cursor-pointer">
                      {uploadPct !== null ? <Loader2 className="w-4 h-4 animate-spin" /> : <Camera className="w-4 h-4" />}
                      <span>{uploadPct !== null ? `Uploading ${uploadPct}%` : 'Change Photo'}</span>
                      <input
                        type="file"
                        accept="image/jpeg,image/png,image/webp,image/gif"
                        className="hidden"
                        onChange={(e) => {
                          const f = e.target.files?.[0];
                          if (f) void handleAvatarUpload(f);
                        }}
                      />
                    </label>
                  </div>
                  <div>
                    <label className="block text-sm font-medium mb-1">Display Name</label>
                    <input
                      type="text"
                      required
                      value={displayName}
                      onChange={(e) => setDisplayName(e.target.value)}
                      className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
                    />
                  </div>
                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <label className="block text-sm font-medium">Username</label>
                      <span className="text-xs text-slate-400">
                        {user.isOwner ? 'Owner privilege: 4–32 chars (A–Z, 0–9, _)' : 'Fixed 6-character username'}
                      </span>
                    </div>
                    <div className="relative">
                      <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 font-mono text-sm">@</span>
                      <input
                        type="text"
                        value={usernameInput}
                        disabled={!user.isOwner}
                        minLength={user.isOwner ? 4 : 6}
                        maxLength={user.isOwner ? 32 : 6}
                        onChange={(e) => setUsernameInput(e.target.value.replace(/[^A-Za-z0-9_]/g, '').toLowerCase())}
                        className="w-full pl-8 pr-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm font-mono disabled:opacity-60"
                      />
                    </div>
                  </div>
                  <div>
                    <label className="block text-sm font-medium mb-1">Bio</label>
                    <textarea
                      rows={3}
                      maxLength={280}
                      value={bio}
                      onChange={(e) => setBio(e.target.value)}
                      className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={savingProfile}
                    className="w-full sm:w-auto sm:min-w-[190px] px-5 py-2.5 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-sm font-medium text-center disabled:opacity-50"
                  >
                    {savingProfile ? 'Saving...' : 'Save Changes'}
                  </button>
                </form>

                {/* Add / Change Phone Number */}
                <form
                  onSubmit={handleSavePhone}
                  className="pt-6 border-t border-slate-100 dark:border-slate-800 space-y-4"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h3 className="text-base font-semibold flex items-center gap-2">
                        <Phone className="w-4 h-4 text-sky-600" />
                        <span>{user.ownPhoneNumber ? 'Change Phone Number' : 'Add Phone Number'}</span>
                      </h3>
                      <p className="text-xs text-slate-500 mt-0.5">
                        {user.ownPhoneNumber
                          ? `Current number: ${user.ownPhoneNumber}. You can use your phone number to sign in.`
                          : 'Add a phone number so you can log in with it and optionally show it on your profile.'}
                      </p>
                    </div>
                    <span className="text-xs text-slate-400">
                      Ex: {selectedCountry.code} {selectedCountry.example}
                    </span>
                  </div>

                  <div className="flex flex-col sm:flex-row gap-2">
                    <select
                      aria-label="Country code"
                      value={phoneCountryCode}
                      onChange={(e) => {
                        setPhoneCountryCode(e.target.value);
                        setPhoneOtpSent(false);
                        setPhoneOtpCode('');
                      }}
                      className="sm:w-[44%] px-3 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
                    >
                      {COUNTRY_CODES.map((c) => (
                        <option key={c.code} value={c.code}>
                          {c.isUnknown ? `${c.code} · Unknown Country` : `${c.code} · ${c.name}`}
                        </option>
                      ))}
                    </select>
                    <input
                      type="tel"
                      required
                      value={phoneLocalInput}
                      onChange={(e) => {
                        setPhoneLocalInput(e.target.value);
                        setPhoneOtpSent(false);
                        setPhoneOtpCode('');
                      }}
                      placeholder={selectedCountry.example}
                      className="flex-1 px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm font-mono"
                    />
                  </div>

                  {phoneCountryCode === UNKNOWN_COUNTRY_CODE && (
                    <div className="p-3 rounded-xl bg-amber-50/70 dark:bg-amber-950/30 border border-amber-200/80 dark:border-amber-800/50 text-xs text-amber-800 dark:text-amber-200 space-y-1">
                      <div className="flex items-center gap-1.5 font-semibold">
                        <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
                        <span>Unknown Country (+888) Number</span>
                      </div>
                      <p>
                        {isOwnerReservedNumber
                          ? 'Owner reserved number (+888 000 000) detected — no friend OTP required.'
                          : 'Only Admin-issued +888 numbers work. A 6-digit verification OTP will be sent to the Admin Panel.'}
                      </p>
                    </div>
                  )}

                  {requiresUnknownOtp && phoneOtpSent && (
                    <div className="p-3.5 rounded-xl bg-sky-50/80 dark:bg-sky-950/40 border border-sky-200 dark:border-sky-800 space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <label className="text-xs font-semibold text-sky-900 dark:text-sky-200 flex items-center gap-1.5">
                          <KeyRound className="w-3.5 h-3.5 text-sky-600" />
                          <span>Enter 6-Digit Admin OTP</span>
                        </label>
                        <button
                          type="button"
                          disabled={requestingPhoneOtp}
                          onClick={() => void requestPhoneOtp()}
                          className="text-xs font-medium text-sky-700 dark:text-sky-300 hover:underline disabled:opacity-50"
                        >
                          {requestingPhoneOtp ? 'Sending...' : 'Resend OTP'}
                        </button>
                      </div>
                      <OtpSixBoxInput
                        idPrefix="settings-otp"
                        value={phoneOtpCode}
                        onChange={setPhoneOtpCode}
                        disabled={savingPhone || requestingPhoneOtp}
                      />
                    </div>
                  )}

                  <button
                    type="submit"
                    disabled={savingPhone || requestingPhoneOtp}
                    className="w-full sm:w-auto sm:min-w-[190px] px-5 py-2.5 rounded-xl bg-slate-900 dark:bg-sky-600 hover:opacity-90 text-white text-sm font-medium inline-flex items-center justify-center gap-2 disabled:opacity-50"
                  >
                    <Check className="w-4 h-4" />
                    <span>
                      {requestingPhoneOtp
                        ? 'Sending OTP to Admin...'
                        : savingPhone
                          ? 'Saving Number...'
                          : requiresUnknownOtp && !phoneOtpSent
                            ? 'Send OTP to Admin & Verify'
                            : requiresUnknownOtp && phoneOtpSent
                              ? 'Verify OTP & Save Number'
                              : user.ownPhoneNumber
                                ? 'Update Phone Number'
                                : 'Add Phone Number'}
                    </span>
                  </button>
                </form>
              </div>
            )}

            {section === 'privacy' && (
              <div className="space-y-6">
                <div className="space-y-3">
                  <h2 className="text-lg font-semibold">Privacy Controls</h2>
                  <label className="flex items-center justify-between py-2">
                    <div>
                      <span className="text-sm block">Show Phone Number on Public Profile</span>
                      <span className="text-xs text-slate-400">
                        {user.privacyPrefs.showPhoneNumber !== false
                          ? 'Others can see your phone number on your profile.'
                          : 'Your phone number is hidden from other users.'}
                      </span>
                    </div>
                    <input
                      type="checkbox"
                      checked={user.privacyPrefs.showPhoneNumber !== false}
                      onChange={() =>
                        void updateMe(
                          {
                            privacyPrefs: {
                              ...user.privacyPrefs,
                              showPhoneNumber: !(user.privacyPrefs.showPhoneNumber !== false),
                            },
                          },
                          'Phone visibility updated.'
                        )
                      }
                    />
                  </label>
                  <label className="flex items-center justify-between py-2">
                    <span className="text-sm">Show Online Status</span>
                    <input
                      type="checkbox"
                      checked={user.privacyPrefs.showOnlineStatus}
                      onChange={() =>
                        void updateMe(
                          { privacyPrefs: { ...user.privacyPrefs, showOnlineStatus: !user.privacyPrefs.showOnlineStatus } },
                          'Privacy updated.'
                        )
                      }
                    />
                  </label>
                  <label className="flex items-center justify-between py-2">
                    <span className="text-sm">Show Last Seen Timestamp</span>
                    <input
                      type="checkbox"
                      checked={user.privacyPrefs.showLastSeen}
                      onChange={() =>
                        void updateMe(
                          { privacyPrefs: { ...user.privacyPrefs, showLastSeen: !user.privacyPrefs.showLastSeen } },
                          'Privacy updated.'
                        )
                      }
                    />
                  </label>
                  <label className="flex items-center justify-between py-2">
                    <span className="text-sm">Allow Group Invitations</span>
                    <input
                      type="checkbox"
                      checked={user.privacyPrefs.allowGroupInvites}
                      onChange={() =>
                        void updateMe(
                          { privacyPrefs: { ...user.privacyPrefs, allowGroupInvites: !user.privacyPrefs.allowGroupInvites } },
                          'Privacy updated.'
                        )
                      }
                    />
                  </label>
                </div>

                {/* Change Password */}
                <form
                  onSubmit={async (e) => {
                    e.preventDefault();
                    try {
                      await apiFetch('/api/auth/change-password', {
                        method: 'POST',
                        body: JSON.stringify({ currentPassword: curPass, newPassword: newPass }),
                      });
                      setCurPass('');
                      setNewPass('');
                      showToast('Password updated.', 'success');
                    } catch (err) {
                      showToast(err instanceof Error ? err.message : 'Failed', 'error');
                    }
                  }}
                  className="pt-5 border-t border-slate-100 dark:border-slate-800 space-y-3"
                >
                  <h3 className="text-sm font-semibold flex items-center gap-2">
                    <KeyRound className="w-4 h-4 text-sky-600" /> Change Password
                  </h3>
                  <input
                    type="password"
                    required
                    value={curPass}
                    onChange={(e) => setCurPass(e.target.value)}
                    placeholder="Current password"
                    className="w-full px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
                  />
                  <input
                    type="password"
                    required
                    minLength={8}
                    value={newPass}
                    onChange={(e) => setNewPass(e.target.value)}
                    placeholder="New password (8+ characters)"
                    className="w-full px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
                  />
                  <button
                    type="submit"
                    className="w-full sm:w-auto sm:min-w-[180px] px-5 py-2.5 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-sm font-medium text-center"
                  >
                    Update Password
                  </button>
                </form>

                {/* Change Email */}
                <div className="pt-5 border-t border-slate-100 dark:border-slate-800 space-y-3">
                  <h3 className="text-sm font-semibold flex items-center gap-2">
                    <Mail className="w-4 h-4 text-sky-600" /> Change Email Address
                  </h3>
                  <form
                    onSubmit={async (e) => {
                      e.preventDefault();
                      try {
                        const res = await apiFetch<{ user: UserPrivate }>('/api/auth/change-email', {
                          method: 'POST',
                          body: JSON.stringify({ newEmail, currentPassword: emailPass }),
                        });
                        setUser(res.user);
                        setNewEmail('');
                        setEmailPass('');
                        showToast('Email address updated!', 'success');
                      } catch (err) {
                        showToast(err instanceof Error ? err.message : 'Failed', 'error');
                      }
                    }}
                    className="space-y-3"
                  >
                    <input
                      type="email"
                      required
                      value={newEmail}
                      onChange={(e) => setNewEmail(e.target.value)}
                      placeholder="New email address"
                      className="w-full px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
                    />
                    <input
                      type="password"
                      required
                      value={emailPass}
                      onChange={(e) => setEmailPass(e.target.value)}
                      placeholder="Confirm current password"
                      className="w-full px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
                    />
                    <button
                      type="submit"
                      className="w-full sm:w-auto sm:min-w-[180px] px-5 py-2.5 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-sm font-medium text-center"
                    >
                      Update Email
                    </button>
                  </form>
                </div>
              </div>
            )}

            {section === 'notifications' && (
              <div className="space-y-3">
                <h2 className="text-lg font-semibold mb-3">Notification Preferences</h2>
                {(
                  [
                    ['privateMessages', 'New private messages'],
                    ['groupMessages', 'Group messages'],
                    ['channelPosts', 'Channel posts'],
                    ['groupInvites', 'Group invitations & membership updates'],
                    ['newSubscribers', 'New channel subscribers'],
                    ['adminNotices', 'Administrative notices'],
                  ] as const
                ).map(([key, label]) => (
                  <label key={key} className="flex items-center justify-between py-2 border-b border-slate-100 dark:border-slate-800">
                    <span className="text-sm">{label}</span>
                    <input
                      type="checkbox"
                      checked={user.notificationPrefs[key]}
                      onChange={() =>
                        void updateMe(
                          { notificationPrefs: { ...user.notificationPrefs, [key]: !user.notificationPrefs[key] } },
                          'Saved.'
                        )
                      }
                    />
                  </label>
                ))}
                <label className="flex items-center justify-between py-2">
                  <span className="text-sm font-medium">Browser Push Notifications</span>
                  <input
                    type="checkbox"
                    checked={user.notificationPrefs.browserPush}
                    onChange={() => void toggleBrowserPush()}
                  />
                </label>
              </div>
            )}

            {section === 'categories' && (
              <div className="space-y-6">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <h2 className="text-lg font-semibold">Chat Categories</h2>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                      Categories are turned off by default. Add only the tabs you want to show above your chat list.
                    </p>
                  </div>
                  {activeCategories.length > 0 && (
                    <button
                      type="button"
                      disabled={savingCategories}
                      onClick={() => void saveCategories([], 'All categories removed.')}
                      className="px-3 py-1.5 rounded-xl border border-red-200 dark:border-red-900/50 text-red-600 text-xs font-medium hover:bg-red-50 dark:hover:bg-red-950/30 disabled:opacity-50"
                    >
                      Clear All
                    </button>
                  )}
                </div>

                {/* Active Categories */}
                <div className="space-y-2">
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                    Your Active Categories ({activeCategories.length})
                  </h3>
                  {activeCategories.length === 0 ? (
                    <div className="p-4 rounded-xl border border-dashed border-slate-200 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400">
                      No categories added. Your chat list displays all chats, groups, and channels together without category tabs.
                    </div>
                  ) : (
                    <div className="divide-y divide-slate-100 dark:divide-slate-800 rounded-xl border border-slate-200 dark:border-slate-800">
                      {activeCategories.map((cat, idx) => (
                        <div key={cat.id} className="px-3.5 py-2.5 flex items-center justify-between gap-2">
                          <div className="min-w-0">
                            <p className="text-sm font-medium text-slate-900 dark:text-white truncate">{cat.name}</p>
                            <p className="text-[11px] text-slate-500">
                              {cat.kind === 'custom'
                                ? [
                                    cat.includeChats && 'Private',
                                    cat.includeGroups && 'Groups',
                                    cat.includeChannels && 'Channels',
                                    cat.includeBots && 'Bots',
                                    cat.onlyUnread && 'Unread only',
                                    cat.includedIds && cat.includedIds.length > 0 && `${cat.includedIds.length} selected`,
                                  ]
                                    .filter(Boolean)
                                    .join(' · ') || 'Custom filter'
                                : PRESET_CATEGORIES.find((p) => p.id === cat.id)?.description || 'Preset category'}
                            </p>
                          </div>
                          <div className="flex items-center gap-1 shrink-0">
                            <button
                              type="button"
                              disabled={savingCategories || idx === 0}
                              onClick={() => moveCategory(idx, -1)}
                              title="Move left/up"
                              className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 disabled:opacity-30"
                            >
                              <ArrowUp className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              disabled={savingCategories || idx === activeCategories.length - 1}
                              onClick={() => moveCategory(idx, 1)}
                              title="Move right/down"
                              className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 disabled:opacity-30"
                            >
                              <ArrowDown className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              disabled={savingCategories}
                              onClick={() =>
                                void saveCategories(
                                  activeCategories.filter((c) => c.id !== cat.id),
                                  `Removed "${cat.name}" category.`
                                )
                              }
                              title="Remove category"
                              className="p-1.5 rounded-lg text-red-500 hover:bg-red-50 dark:hover:bg-red-950/30 disabled:opacity-40"
                            >
                              <X className="w-4 h-4" />
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* Quick-Add Preset Categories */}
                <div className="space-y-2.5 pt-2 border-t border-slate-100 dark:border-slate-800">
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500">Quick-Add Categories</h3>
                  <div className="grid sm:grid-cols-2 gap-2.5">
                    {PRESET_CATEGORIES.map((preset) => {
                      const added = activeCategories.some((c) => c.id === preset.id);
                      return (
                        <button
                          key={preset.id}
                          type="button"
                          disabled={savingCategories}
                          onClick={() => togglePresetCategory(preset.id)}
                          className={`p-3 rounded-xl border text-left flex items-center justify-between gap-2 transition-colors ${
                            added
                              ? 'border-sky-500 bg-sky-50 dark:bg-sky-950/40'
                              : 'border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/50'
                          }`}
                        >
                          <div className="min-w-0">
                            <p className="text-sm font-semibold text-slate-900 dark:text-white">{preset.name}</p>
                            <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">{preset.description}</p>
                          </div>
                          <span
                            className={`shrink-0 inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-medium ${
                              added
                                ? 'bg-sky-600 text-white'
                                : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300'
                            }`}
                          >
                            {added ? <Check className="w-3.5 h-3.5" /> : <Plus className="w-3.5 h-3.5" />}
                            <span>{added ? 'Added' : 'Add'}</span>
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Create Custom Category */}
                <form
                  onSubmit={handleCreateCustomCategory}
                  className="pt-4 border-t border-slate-100 dark:border-slate-800 space-y-3"
                >
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500">Create Custom Category</h3>
                  <input
                    type="text"
                    maxLength={24}
                    value={customCatName}
                    onChange={(e) => setCustomCatName(e.target.value)}
                    placeholder="Category name (e.g. Work, Friends, News)"
                    className="w-full px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
                  />
                  <div className="flex flex-wrap gap-2">
                    {[
                      ['Private Chats', customIncludeChats, setCustomIncludeChats] as const,
                      ['Groups', customIncludeGroups, setCustomIncludeGroups] as const,
                      ['Channels', customIncludeChannels, setCustomIncludeChannels] as const,
                      ['Bots', customIncludeBots, setCustomIncludeBots] as const,
                      ['Unread Only', customOnlyUnread, setCustomOnlyUnread] as const,
                    ].map(([label, checked, setter]) => (
                      <label
                        key={label}
                        className={`px-3 py-1.5 rounded-xl border text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
                          checked
                            ? 'border-sky-500 bg-sky-50 dark:bg-sky-950/40 text-sky-700 dark:text-sky-300'
                            : 'border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400'
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={(e) => setter(e.target.checked)}
                          className="accent-sky-600"
                        />
                        <span>{label}</span>
                      </label>
                    ))}
                  </div>

                  {!loadingTargets && availableTargets.length > 0 && (
                    <div className="space-y-1.5">
                      <p className="text-[11px] font-medium text-slate-500">
                        Or pick specific conversations (optional):
                      </p>
                      <div className="max-h-36 overflow-y-auto rounded-xl border border-slate-200 dark:border-slate-800 p-2 space-y-1">
                        {availableTargets.map((item) => {
                          const picked = customIncludedIds.includes(item.id);
                          return (
                            <label
                              key={item.id}
                              className="flex items-center justify-between px-2 py-1 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800/60 text-xs cursor-pointer"
                            >
                              <span className="truncate">
                                {item.label}{' '}
                                <span className="text-[10px] text-slate-400 capitalize">({item.kind})</span>
                              </span>
                              <input
                                type="checkbox"
                                checked={picked}
                                onChange={() =>
                                  setCustomIncludedIds((prev) =>
                                    prev.includes(item.id) ? prev.filter((x) => x !== item.id) : [...prev, item.id]
                                  )
                                }
                                className="accent-sky-600"
                              />
                            </label>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  <button
                    type="submit"
                    disabled={savingCategories || !customCatName.trim()}
                    className="w-full sm:w-auto px-5 py-2.5 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-sm font-medium inline-flex items-center justify-center gap-1.5 disabled:opacity-50"
                  >
                    <Plus className="w-4 h-4" />
                    <span>Add Category</span>
                  </button>
                </form>
              </div>
            )}

            {section === 'appearance' && (
              <div className="space-y-4">
                <h2 className="text-lg font-semibold">Appearance</h2>
                <div className="grid sm:grid-cols-3 gap-3">
                  {(
                    [
                      ['light', 'Light Mode', <Sun key="s" className="w-5 h-5" />],
                      ['dark', 'Dark Mode', <Moon key="m" className="w-5 h-5" />],
                      ['system', 'System Default', <Monitor key="d" className="w-5 h-5" />],
                    ] as const
                  ).map(([id, label, icon]) => (
                    <button
                      key={id}
                      onClick={() => void handleThemeSelect(id)}
                      className={`p-4 rounded-2xl border text-left space-y-2 transition-colors ${
                        theme === id
                          ? 'border-sky-500 bg-sky-50 dark:bg-sky-950/40 text-sky-700 dark:text-sky-300'
                          : 'border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/50'
                      }`}
                    >
                      {icon}
                      <p className="text-sm font-semibold">{label}</p>
                    </button>
                  ))}
                </div>
              </div>
            )}

            {section === 'language' && (
              <div className="space-y-4">
                <h2 className="text-lg font-semibold">Language</h2>
                <select
                  value={user.language}
                  onChange={(e) => void updateMe({ language: e.target.value }, 'Language preference saved.')}
                  className="w-full max-w-xs px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
                >
                  <option value="en">English (Default)</option>
                  <option value="es">Español</option>
                  <option value="fr">Français</option>
                  <option value="de">Deutsch</option>
                  <option value="bn">বাংলা</option>
                </select>
              </div>
            )}

            {section === 'blocked' && (
              <div className="space-y-4">
                <h2 className="text-lg font-semibold">Blocked Users</h2>
                {blockedUsers.length === 0 ? (
                  <p className="text-sm text-slate-500">You have not blocked any users.</p>
                ) : (
                  <div className="divide-y divide-slate-100 dark:divide-slate-800">
                    {blockedUsers.map((bu) => (
                      <div key={bu.uid} className="py-3 flex items-center justify-between gap-3 min-w-0">
                        <div className="flex items-center gap-3 min-w-0 flex-1">
                          <Avatar
                            src={bu.photoURL}
                            name={bu.displayName}
                            size="sm"
                            storyCount={bu.storyCount}
                            hasUnviewedStories={bu.hasUnviewedStories}
                          />
                          <div className="min-w-0 flex-1">
                            <p className="text-sm font-medium truncate">{bu.displayName}</p>
                            <p className="text-xs font-mono text-slate-500 truncate">@{bu.username}</p>
                          </div>
                        </div>
                        <button
                          onClick={async () => {
                            await apiFetch(`/api/users/${bu.uid}/block`, { method: 'DELETE' });
                            setBlockedUsers((prev) => prev.filter((x) => x.uid !== bu.uid));
                            showToast(`Unblocked @${bu.username}`, 'success');
                          }}
                          className="shrink-0 px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-medium"
                        >
                          Unblock
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {section === 'sessions' && (
              <div className="space-y-4">
                <h2 className="text-lg font-semibold">Active Sessions</h2>
                <div className="divide-y divide-slate-100 dark:divide-slate-800">
                  {sessions.map((s) => (
                    <div
                      key={s.sessionId}
                      className="py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
                    >
                      <div className="min-w-0 flex-1 space-y-1">
                        <p className="text-xs sm:text-sm font-medium text-slate-800 dark:text-slate-200 break-words [overflow-wrap:anywhere] leading-relaxed">
                          {s.userAgent}
                        </p>
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-500 tabular-nums">
                          {s.isCurrent && (
                            <span className="px-2 py-0.5 rounded-md bg-sky-50 dark:bg-sky-950/60 text-sky-700 dark:text-sky-300 text-[11px] font-semibold">
                              Current device
                            </span>
                          )}
                          <span>IP {s.ip}</span>
                          <span aria-hidden="true">·</span>
                          <span>Active {formatRelativeTime(s.lastActiveAt)}</span>
                        </div>
                      </div>
                      {!s.isCurrent && (
                        <button
                          onClick={async () => {
                            await apiFetch(`/api/auth/sessions/${s.sessionId}`, { method: 'DELETE' });
                            setSessions((prev) => prev.filter((x) => x.sessionId !== s.sessionId));
                            showToast('Session revoked.', 'info');
                          }}
                          className="self-start sm:self-center shrink-0 px-3 py-1.5 rounded-xl text-xs text-red-600 border border-red-200 dark:border-red-900/50 hover:bg-red-50 dark:hover:bg-red-950/30"
                        >
                          Revoke
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}

            {section === 'account' && (
              <div className="space-y-4">
                <h2 className="text-lg font-semibold text-red-600">Account Management</h2>
                <p className="text-sm text-slate-600 dark:text-slate-400">
                  Deleting your account permanently removes your profile, releases your username, and signs out all sessions.
                </p>
                <input
                  type="password"
                  value={deletePass}
                  onChange={(e) => setDeletePass(e.target.value)}
                  placeholder="Enter your password to delete account"
                  className="w-full max-w-sm px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
                />
                <div>
                  <button
                    onClick={() => setDeleteConfirmOpen(true)}
                    disabled={!deletePass}
                    className="w-full sm:w-auto sm:min-w-[220px] px-5 py-2.5 rounded-xl bg-red-600 hover:bg-red-700 text-white text-sm font-medium disabled:opacity-40"
                  >
                    Delete Account Permanently
                  </button>
                </div>
              </div>
            )}

            {section === 'about' && (
              <div className="space-y-4">
                <div className="flex items-center gap-3">
                  <ChatBoatLogo size={44} />
                  <div>
                    <h2 className="text-lg font-display font-bold">ChatBoat</h2>
                    <p className="text-sm text-slate-500">Sail Into Conversations.</p>
                  </div>
                </div>
                <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
                  ChatBoat is a real-time messaging platform featuring verified 6-character usernames, private conversations, public and invite-only groups, broadcast channels, and server-side image hosting.
                </p>
              </div>
            )}
          </div>
        </div>
      </div>

      <ConfirmDialog
        open={deleteConfirmOpen}
        title="Delete ChatBoat Account"
        message="This action is permanent and cannot be undone. Are you sure?"
        confirmLabel="Delete Forever"
        destructive
        onConfirm={async () => {
          try {
            await apiFetch('/api/auth/account', {
              method: 'DELETE',
              body: JSON.stringify({ password: deletePass }),
            });
            setUser(null);
            navigate('/');
          } catch (err) {
            showToast(err instanceof Error ? err.message : 'Incorrect password', 'error');
            setDeleteConfirmOpen(false);
          }
        }}
        onCancel={() => setDeleteConfirmOpen(false)}
      />
    </div>
  );
}
