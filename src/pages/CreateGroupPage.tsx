import React, { useState } from 'react';
import { useNavigate, useOutletContext } from 'react-router-dom';
import { ArrowLeft, Camera, Globe, Link2, Loader2, Lock, Users } from 'lucide-react';
import { apiFetch, uploadImageWithProgress } from '../lib/api';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../contexts/ToastContext';
import type { Group } from '../types/chatboat';
import { Avatar } from '../components/Avatar';

export function CreateGroupPage() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const { showToast } = useToast();
  const outletCtx = useOutletContext<{ refreshSidebar?: () => void } | null>();
  const minUsernameLength = user?.isOwner ? 4 : 6;

  const [name, setName] = useState('');
  const [username, setUsername] = useState('');
  const [description, setDescription] = useState('');
  const [photoURL, setPhotoURL] = useState('');
  const [isPrivate, setIsPrivate] = useState(false);
  const [uploadPct, setUploadPct] = useState<number | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const handlePhotoUpload = async (file: File) => {
    setUploadPct(0);
    try {
      const res = await uploadImageWithProgress(file, 'group', (p) => setUploadPct(p));
      setPhotoURL(res.url);
      showToast('Group picture uploaded.', 'success');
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
      const res = await apiFetch<{ group: Group }>('/api/groups', {
        method: 'POST',
        body: JSON.stringify({
          name,
          username: isPrivate ? '' : username,
          description,
          photoURL,
          isPrivate,
        }),
      });
      outletCtx?.refreshSidebar?.();
      showToast(`Group "${res.group.name}" created!`, 'success');
      navigate(`/groups/${res.group.groupId}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not create group');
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
            <Users className="w-6 h-6 text-sky-600" />
            <span>Create a Group</span>
          </h1>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            Start a public community or an invite-only private group.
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

          <div className="flex items-center gap-4">
            <Avatar src={photoURL} name={name || 'Group'} size="lg" />
            <div>
              <label className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-sm font-medium cursor-pointer">
                {uploadPct !== null ? <Loader2 className="w-4 h-4 animate-spin" /> : <Camera className="w-4 h-4" />}
                <span>{uploadPct !== null ? `Uploading ${uploadPct}%` : 'Group Picture'}</span>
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
              <p className="mt-1 text-xs text-slate-500">Optional · Stored securely on ChatBoat</p>
            </div>
          </div>

          <div>
            <label className="block text-sm font-medium mb-1.5">Group Name</label>
            <input
              type="text"
              required
              minLength={2}
              maxLength={80}
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Ocean Sailors Club"
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
            />
          </div>

          <div>
            <label className="block text-sm font-medium mb-2">Privacy Setting</label>
            <div className="grid grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => setIsPrivate(false)}
                className={`p-3.5 rounded-xl border text-left transition-colors ${
                  !isPrivate
                    ? 'border-sky-500 bg-sky-50 dark:bg-sky-950/40'
                    : 'border-slate-200 dark:border-slate-800'
                }`}
              >
                <Globe className="w-4 h-4 text-sky-600 mb-1.5" />
                <p className="text-sm font-semibold">Public Group</p>
                <p className="text-xs text-slate-500 mt-0.5">Discoverable via @username</p>
              </button>

              <button
                type="button"
                onClick={() => setIsPrivate(true)}
                className={`p-3.5 rounded-xl border text-left transition-colors ${
                  isPrivate
                    ? 'border-sky-500 bg-sky-50 dark:bg-sky-950/40'
                    : 'border-slate-200 dark:border-slate-800'
                }`}
              >
                <Lock className="w-4 h-4 text-sky-600 mb-1.5" />
                <p className="text-sm font-semibold">Private Group</p>
                <p className="text-xs text-slate-500 mt-0.5">Invite link only, hidden from search</p>
              </button>
            </div>
          </div>

          {!isPrivate ? (
            <div>
              <label className="block text-sm font-medium mb-1.5">Unique Group Username</label>
              <div className="relative">
                <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 font-mono text-sm">@</span>
                <input
                  type="text"
                  required
                  minLength={minUsernameLength}
                  maxLength={24}
                  value={username}
                  onChange={(e) => setUsername(e.target.value.replace(/[^a-zA-Z0-9_]/g, '').toLowerCase())}
                  placeholder="oceansailors"
                  className="w-full pl-8 pr-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm font-mono"
                />
              </div>
              <p className="mt-1 text-xs text-slate-500">
                {minUsernameLength}–24 characters using only letters, numbers, and underscores (_).
              </p>
            </div>
          ) : (
            <div className="rounded-xl border border-sky-200 dark:border-sky-900/60 bg-sky-50/70 dark:bg-sky-950/30 p-3.5 flex items-start gap-3">
              <Link2 className="w-4 h-4 text-sky-600 shrink-0 mt-0.5" />
              <div className="text-xs text-slate-600 dark:text-slate-300 space-y-1">
                <p className="font-semibold text-slate-900 dark:text-white">Private Invite Link</p>
                <p>
                  Private groups do not use a public @username. A unique inviting link will be generated automatically once created so you can invite people directly.
                </p>
              </div>
            </div>
          )}

          <div>
            <label className="block text-sm font-medium mb-1.5">Description / Bio</label>
            <textarea
              rows={3}
              maxLength={400}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="What is this group about?"
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
            />
          </div>

          <button
            type="submit"
            disabled={submitting || uploadPct !== null}
            className="w-full py-2.5 px-4 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-sm font-semibold disabled:opacity-50"
          >
            {submitting ? 'Creating Group...' : 'Create Group'}
          </button>
        </form>
      </div>
    </div>
  );
}
