import React, { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { apiFetch } from '../lib/api';

export interface ResolvedMentionTarget {
  type: 'user' | 'channel' | 'group';
  username: string;
  path: string;
}

const MENTION_CACHE_TTL_MS = 60_000;
const mentionCache = new Map<string, { target: ResolvedMentionTarget | null; cachedAt: number }>();
const pendingUsernames = new Set<string>();
const waitingCallbacks = new Set<() => void>();
let flushTimer: ReturnType<typeof setTimeout> | null = null;

function getCachedMention(lower: string): ResolvedMentionTarget | null | undefined {
  const entry = mentionCache.get(lower);
  if (!entry) return undefined;
  if (Date.now() - entry.cachedAt > MENTION_CACHE_TTL_MS) {
    mentionCache.delete(lower);
    return undefined;
  }
  return entry.target;
}

function scheduleMentionResolution(usernames: string[], onResolved: () => void) {
  let added = false;
  for (const raw of usernames) {
    const lower = raw.toLowerCase();
    if (getCachedMention(lower) === undefined) {
      pendingUsernames.add(lower);
      added = true;
    }
  }
  if (!added) return;

  waitingCallbacks.add(onResolved);

  if (!flushTimer) {
    flushTimer = setTimeout(() => {
      flushTimer = null;
      const batch = Array.from(pendingUsernames);
      pendingUsernames.clear();
      const callbacks = Array.from(waitingCallbacks);
      waitingCallbacks.clear();

      if (batch.length === 0) return;

      apiFetch<{ validMentions: Record<string, ResolvedMentionTarget> }>('/api/users/resolve-mentions', {
        method: 'POST',
        body: JSON.stringify({ usernames: batch }),
      })
        .then((res) => {
          const now = Date.now();
          const map = res.validMentions || {};
          for (const lower of batch) {
            const target = map[lower];
            mentionCache.set(lower, {
              target: target && typeof target.path === 'string' ? target : null,
              cachedAt: now,
            });
          }
          callbacks.forEach((cb) => cb());
        })
        .catch(() => {
          const now = Date.now();
          for (const lower of batch) {
            if (!mentionCache.has(lower)) {
              mentionCache.set(lower, { target: null, cachedAt: now - MENTION_CACHE_TTL_MS + 5_000 });
            }
          }
        });
    }, 20);
  }
}

interface TextSegment {
  type: 'text' | 'mention';
  value: string;
  username?: string;
}

const MENTION_REGEX = /(^|[^A-Za-z0-9_])@([A-Za-z0-9_]{1,32})/g;

function parseMentionSegments(text: string): { segments: TextSegment[]; candidates: string[] } {
  const segments: TextSegment[] = [];
  const candidates: string[] = [];
  const seenCandidates = new Set<string>();

  let lastIndex = 0;
  MENTION_REGEX.lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = MENTION_REGEX.exec(text)) !== null) {
    const prefix = match[1] || '';
    const username = match[2];
    const mentionStart = match.index + prefix.length;

    if (mentionStart > lastIndex) {
      segments.push({ type: 'text', value: text.slice(lastIndex, mentionStart) });
    }

    segments.push({ type: 'mention', value: `@${username}`, username });

    const lower = username.toLowerCase();
    if (!seenCandidates.has(lower)) {
      seenCandidates.add(lower);
      candidates.push(lower);
    }

    lastIndex = mentionStart + 1 + username.length;
  }

  if (lastIndex < text.length) {
    segments.push({ type: 'text', value: text.slice(lastIndex) });
  }

  return { segments, candidates };
}

interface MentionTextProps {
  text: string;
  linkClassName?: string;
}

export function MentionText({
  text,
  linkClassName = 'font-semibold text-sky-600 dark:text-sky-400 hover:underline',
}: MentionTextProps) {
  const [, setVersion] = useState(0);
  const { segments, candidates } = useMemo(() => parseMentionSegments(text), [text]);

  useEffect(() => {
    if (candidates.length === 0) return;
    const uncached = candidates.filter((c) => getCachedMention(c) === undefined);
    if (uncached.length === 0) return;

    let active = true;
    scheduleMentionResolution(uncached, () => {
      if (active) setVersion((v) => v + 1);
    });

    return () => {
      active = false;
    };
  }, [candidates]);

  if (candidates.length === 0) {
    return <>{text}</>;
  }

  return (
    <>
      {segments.map((seg, idx) => {
        if (seg.type !== 'mention' || !seg.username) {
          return <React.Fragment key={idx}>{seg.value}</React.Fragment>;
        }
        const target = getCachedMention(seg.username.toLowerCase());
        if (!target) {
          return <React.Fragment key={idx}>{seg.value}</React.Fragment>;
        }
        return (
          <Link
            key={idx}
            to={target.path}
            onClick={(e) => e.stopPropagation()}
            className={linkClassName}
          >
            {seg.value}
          </Link>
        );
      })}
    </>
  );
}
