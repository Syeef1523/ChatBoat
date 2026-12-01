import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Camera, Loader2 } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../contexts/ToastContext';
import { apiFetch, uploadImageWithProgress } from '../lib/api';
import type { UserPrivate } from '../types/chatboat';
import { Avatar } from '../components/Avatar';
import { ChatBoatLogo } from '../components/ChatBoatLogo';

export function ProfileSetupPage() {
  const { user, setUser, refreshUser } = useAuth();
  const { showToast } = useToast();
  const navigate = useNavigate();

  const [displayName, setDisplayName] = useState(user?.displayName || '');
  const [bio, setBio] = useState(user?.bio || '');
  const [photoURL, setPhotoURL] = useState(user?.photoURL || '');
  const [uploadPct, setUploadPct] = useState<number | null>(null);
  const [uploadError, setUploadError] = useState('');
  const [lastFile, setLastFile] = useState<File | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (user) {
      setDisplayName(user.displayName);
      setBio(user.bio);
      setPhotoURL(user.photoURL);
    }
  }, [user]);

  if (!user) return null;

  const handleFileUpload = async (file: File) => {
    setLastFile(file);
    setUploadError('');
    setUploadPct(0);
    try {
      const uploaded = await uploadImageWithProgress(file, 'avatar', (pct) => setUploadPct(pct));
      setPhotoURL(uploaded.url);
      showToast('Profile photo uploaded.', 'success');
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : 'Upload failed');
    } finally {
      setUploadPct(null);
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await apiFetch<{ user: UserPrivate }>('/api/users/me', {
        method: 'PATCH',
        body: JSON.stringify({
          displayName,
          bio,
          photoURL,
          profileSetupComplete: true,
        }),
      });
      setUser(res.user);
      await refreshUser();
      showToast('Profile setup complete!', 'success');
      navigate('/app');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to save profile', 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 py-10 px-4 flex flex-col justify-center">
      <div className="max-w-lg w-full mx-auto space-y-6">
        <div className="text-center">
          <div className="inline-flex items-center gap-2.5">
            <ChatBoatLogo size={36} />
            <span className="text-xl font-display font-bold text-slate-900 dark:text-white">
              Set Up Your ChatBoat Profile
            </span>
          </div>
          <p className="mt-1.5 text-sm text-slate-500 dark:text-slate-400">
            Username <span className="font-mono text-sky-600 dark:text-sky-400">@{user.username}</span> reserved
          </p>
        </div>

        {/* Profile Details & Avatar */}
        <form
          onSubmit={handleSave}
          className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 shadow-sm space-y-5"
        >
          <h2 className="text-sm font-semibold text-slate-900 dark:text-white">Profile Appearance</h2>

          <div className="flex items-center gap-5">
            <Avatar src={photoURL} name={displayName || user.username} size="xl" />
            <div className="space-y-2">
              <label className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-sm font-medium text-slate-800 dark:text-slate-200 cursor-pointer transition-colors">
                {uploadPct !== null ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Camera className="w-4 h-4" />
                )}
                <span>{uploadPct !== null ? `Uploading ${uploadPct}%` : 'Upload Profile Photo'}</span>
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp,image/gif"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) void handleFileUpload(f);
                  }}
                />
              </label>
              <p className="text-xs text-slate-500">JPEG, PNG, WebP or GIF up to 5 MB</p>
              {uploadError && (
                <div className="text-xs text-red-600 flex items-center gap-2">
                  <span>{uploadError}</span>
                  {lastFile && (
                    <button
                      type="button"
                      onClick={() => void handleFileUpload(lastFile)}
                      className="underline font-medium"
                    >
                      Retry
                    </button>
                  )}
                </div>
              )}
            </div>
          </div>

          <div>
            <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5">
              Display Name
            </label>
            <input
              type="text"
              required
              minLength={2}
              maxLength={64}
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5">
              Bio (Optional)
            </label>
            <textarea
              rows={3}
              maxLength={280}
              value={bio}
              onChange={(e) => setBio(e.target.value)}
              placeholder="Tell people a little about yourself..."
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
            />
          </div>

          <div className="flex items-center justify-end gap-3 pt-2">
            <button
              type="submit"
              disabled={saving || uploadPct !== null}
              className="w-full py-2.5 px-4 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-sm font-semibold disabled:opacity-50"
            >
              {saving ? 'Saving Profile...' : 'Continue to ChatBoat'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
