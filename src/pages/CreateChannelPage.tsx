import React, { useState } from 'react';
import { useNavigate, useOutletContext } from 'react-router-dom';
import { ArrowLeft, Camera, Globe, Loader2, Radio } from 'lucide-react';
import { apiFetch, uploadImageWithProgress } from '../lib/api';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../contexts/ToastContext';
import type { Channel } from '../types/chatboat';
import { Avatar } from '../components/Avatar';

export function CreateChannelPage() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const { showToast } = useToast();
  const outletCtx = useOutletContext<{ refreshSidebar?: () => void } | null>();
  const minUsernameLength = user?.isOwner ? 4 : 6;

  const [name, setName] = useState('');
  const [username, setUsername] = useState('');
  const [description, setDescription] = useState('');
  const [photoURL, setPhotoURL] = useState('');
  const [uploadPct, setUploadPct] = useState<number | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const handlePhotoUpload = async (file: File) => {
    setUploadPct(0);
    try {
      const res = await uploadImageWithProgress(file, 'channel', (p) => setUploadPct(p));
      setPhotoURL(res.url);
      showToast('Channel picture uploaded.', 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Upload failed', 'error');
    } finally {
      setUploadPct(null);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      const res = await apiFetch<{ channel: Channel }>('/api/channels', {
        method: 'POST',
        body: JSON.stringify({ name, username, description, photoURL }),
      });
      outletCtx?.refreshSidebar?.();
      showToast(`Channel "${res.channel.name}" launched!`, 'success');
      navigate(`/channels/${res.channel.channelId}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not create channel');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="flex-1 overflow-y-auto p-4 sm:p-8">
      <div className="max-w-xl mx-auto space-y-6">
        <button
          onClick={() => navigate(-1)}
          className="inline-flex items-center gap-2 text-sm text-slate-500 hover:text-slate-900 dark:hover:text-white"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Back</span>
        </button>

        <div>
          <h1 className="text-2xl font-display font-bold text-slate-900 dark:text-white flex items-center gap-2.5">
            <Radio className="w-6 h-6 text-sky-600" />
            <span>Create Public Channel</span>
          </h1>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            Broadcast posts to unlimited subscribers. All ChatBoat channels are publicly discoverable.
          </p>
        </div>

        <form
          onSubmit={handleSubmit}
          className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 space-y-5 shadow-2xs"
        >
          {error && (
            <div className="p-3 rounded-xl bg-red-50 dark:bg-red-950/40 text-sm text-red-700 dark:text-red-300">
              {error}
            </div>
          )}

          <div className="p-3.5 rounded-xl bg-sky-50 dark:bg-sky-950/40 border border-sky-200 dark:border-sky-900/50 flex items-center gap-2.5 text-xs text-sky-900 dark:text-sky-200">
            <Globe className="w-4 h-4 text-sky-600 shrink-0" />
            <span>Public Broadcast — Anyone on ChatBoat can discover and subscribe to this channel.</span>
          </div>

          <div className="flex items-center gap-4">
            <Avatar src={photoURL} name={name || 'Channel'} size="lg" />
            <div>
              <label className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-sm font-medium cursor-pointer">
                {uploadPct !== null ? <Loader2 className="w-4 h-4 animate-spin" /> : <Camera className="w-4 h-4" />}
                <span>{uploadPct !== null ? `Uploading ${uploadPct}%` : 'Channel Picture'}</span>
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp,image/gif"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    e.target.value = '';
                    if (f) void handlePhotoUpload(f);
                  }}
                />
              </label>
            </div>
          </div>

          <div>
            <label className="block text-sm font-medium mb-1.5">Channel Name</label>
            <input
              type="text"
              required
              minLength={2}
              maxLength={80}
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. ChatBoat News"
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
            />
          </div>

          <div>
            <label className="block text-sm font-medium mb-1.5">Unique Channel Username</label>
            <div className="relative">
              <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 font-mono text-sm">@</span>
              <input
                type="text"
                required
                minLength={minUsernameLength}
                maxLength={24}
                value={username}
                onChange={(e) => setUsername(e.target.value.replace(/[^a-zA-Z0-9_]/g, '').toLowerCase())}
                placeholder="chatboat_news"
                className="w-full pl-8 pr-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm font-mono"
              />
            </div>
            <p className="mt-1 text-xs text-slate-500">
              {minUsernameLength}–24 characters using only letters, numbers, and underscores (_).
            </p>
          </div>

          <div>
            <label className="block text-sm font-medium mb-1.5">Channel Description</label>
            <textarea
              rows={3}
              maxLength={400}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Share what subscribers can expect..."
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
            />
          </div>

          <button
            type="submit"
            disabled={submitting || uploadPct !== null}
            className="w-full py-2.5 px-4 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-sm font-semibold disabled:opacity-50"
          >
            {submitting ? 'Creating Channel...' : 'Create Public Channel'}
          </button>
        </form>
      </div>
    </div>
  );
}
