import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Link } from 'react-router-dom';
import { Check } from 'lucide-react';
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

export async function copyTextToClipboard(text: string): Promise<boolean> {
  if (!text) return false;
  try {
    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fall through to execCommand fallback
  }
  try {
    const temp = document.createElement('textarea');
    temp.value = text;
    temp.setAttribute('readonly', 'true');
    temp.className = 'fixed -left-[9999px] top-0 opacity-0 pointer-events-none';
    document.body.appendChild(temp);
    temp.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(temp);
    return ok;
  } catch {
    return false;
  }
}

export function sanitizeAutoLinkUrl(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  let candidate = trimmed;
  if (/^www\./i.test(candidate)) {
    candidate = `https://${candidate}`;
  } else if (!/^[a-zA-Z][a-zA-Z0-9+.-]*:\/\//i.test(candidate)) {
    candidate = `https://${candidate}`;
  }
  try {
    const parsed = new URL(candidate);
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      const hostname = parsed.hostname;
      const parts = hostname.split('.');
      if (parts.length >= 2) {
        const tld = parts[parts.length - 1];
        if (/^\d+$/.test(tld)) {
          return null;
        }
        if (tld.length < 2 && !/[a-zA-Z]/.test(tld)) {
          return null;
        }
      } else {
        return null;
      }
      return parsed.href;
    }
    return null;
  } catch {
    return null;
  }
}

export const sanitizeLinkUrl = sanitizeAutoLinkUrl;

/**
 * Strips ChatBoat/Telegram rich-text formatting markers from a string
 * while keeping the readable inner text.
 */
export function stripTextFormatting(input: string): string {
  if (!input) return input;
  let out = input;
  out = out
    .split('\n')
    .map((line) => line.replace(/^>\s?/, ''))
    .join('\n');
  out = out.replace(/```([\s\S]*?)```/g, (_m, inner: string) => inner.replace(/^\n|\n$/g, ''));
  out = out.replace(/`([^`\n]+)`/g, '$1');
  out = out.replace(/\[([^\]\n]+)\]\((https?:\/\/[^\s)]+)\)/g, '$1');
  for (let i = 0; i < 6; i++) {
    const prev = out;
    out = out
      .replace(/\|\|([\s\S]+?)\|\|/g, '$1')
      .replace(/\*\*([\s\S]+?)\*\*/g, '$1')
      .replace(/__([\s\S]+?)__/g, '$1')
      .replace(/~~([\s\S]+?)~~/g, '$1')
      .replace(/\*([^\s*](?:[\s\S]*?[^\s*])?)\*/g, '$1');
    if (out === prev) break;
  }
  return out;
}

export type FormatNode =
  | { type: 'text'; value: string }
  | { type: 'mention'; value: string; username: string }
  | { type: 'command'; value: string }
  | { type: 'bold'; children: FormatNode[] }
  | { type: 'italic'; children: FormatNode[] }
  | { type: 'underline'; children: FormatNode[] }
  | { type: 'strike'; children: FormatNode[] }
  | { type: 'mono'; value: string }
  | { type: 'codeblock'; value: string }
  | { type: 'spoiler'; children: FormatNode[]; rawPreview: string }
  | { type: 'link'; href: string; children: FormatNode[] }
  | { type: 'quote'; children: FormatNode[] };

const MENTION_REGEX = /(^|[^A-Za-z0-9_])@([A-Za-z0-9_]{1,32})/g;
const COMMAND_REGEX =
  /(^|[\s(\[{"'])(\/[A-Za-z0-9_]{1,64}(?:@[A-Za-z0-9_]{3,32})?)(?=$|[\s),.!?:;\]}"'])/g;
const URL_QUICK_CHECK_REGEX = /(https?:\/\/|www\.|\b[a-zA-Z0-9][-a-zA-Z0-9]*\.[a-zA-Z]{2,}\b)/i;

function hasAnyFormattingToken(text: string): boolean {
  return (
    text.includes('**') ||
    text.includes('__') ||
    text.includes('~~') ||
    text.includes('||') ||
    text.includes('`') ||
    text.includes('*') ||
    text.includes('](') ||
    text.startsWith('>') ||
    text.includes('\n>') ||
    URL_QUICK_CHECK_REGEX.test(text)
  );
}

function parseMentionsAndCommands(
  text: string,
  candidates: string[],
  seenCandidates: Set<string>,
  resolveMentions: boolean,
  resolveCommands: boolean
): FormatNode[] {
  if (!resolveMentions && !resolveCommands) {
    return [{ type: 'text', value: text }];
  }

  const nodes: FormatNode[] = [];
  let pos = 0;

  while (pos < text.length) {
    let nextMention: { start: number; username: string } | null = null;
    if (resolveMentions) {
      MENTION_REGEX.lastIndex = pos;
      const m = MENTION_REGEX.exec(text);
      if (m) {
        const prefix = m[1] || '';
        nextMention = { start: m.index + prefix.length, username: m[2] };
      }
    }

    let nextCommand: { start: number; command: string } | null = null;
    if (resolveCommands) {
      COMMAND_REGEX.lastIndex = pos;
      const c = COMMAND_REGEX.exec(text);
      if (c) {
        const prefix = c[1] || '';
        nextCommand = { start: c.index + prefix.length, command: c[2] };
      }
    }

    if (!nextMention && !nextCommand) break;

    const useCommand =
      nextCommand !== null &&
      (nextMention === null || nextCommand.start <= nextMention.start);

    if (useCommand && nextCommand) {
      if (nextCommand.start > pos) {
        nodes.push({ type: 'text', value: text.slice(pos, nextCommand.start) });
      }
      nodes.push({ type: 'command', value: nextCommand.command });
      pos = nextCommand.start + nextCommand.command.length;
    } else if (nextMention) {
      if (nextMention.start > pos) {
        nodes.push({ type: 'text', value: text.slice(pos, nextMention.start) });
      }
      nodes.push({ type: 'mention', value: `@${nextMention.username}`, username: nextMention.username });

      const lower = nextMention.username.toLowerCase();
      if (!seenCandidates.has(lower)) {
        seenCandidates.add(lower);
        candidates.push(lower);
      }

      pos = nextMention.start + 1 + nextMention.username.length;
    }
  }

  if (pos < text.length) {
    nodes.push({ type: 'text', value: text.slice(pos) });
  }

  return nodes;
}

type DelimChar = '*' | '_' | '~' | '|';

type InlineItem =
  | { kind: 'node'; node: FormatNode }
  | { kind: 'text'; value: string }
  | {
      kind: 'delim';
      char: DelimChar;
      count: number;
      origCount: number;
      canOpen: boolean;
      canClose: boolean;
    };

function isWhitespaceChar(ch: string | undefined): boolean {
  return ch === undefined || /\s/.test(ch);
}

function extractPlainTextFromNodes(nodes: FormatNode[]): string {
  let out = '';
  for (const n of nodes) {
    if (
      n.type === 'text' ||
      n.type === 'mention' ||
      n.type === 'command' ||
      n.type === 'mono' ||
      n.type === 'codeblock'
    ) {
      out += n.value;
    } else if ('children' in n) {
      out += extractPlainTextFromNodes(n.children);
    }
  }
  return out;
}

function resolveInlineItemsToNodes(
  items: InlineItem[],
  candidates: string[],
  seenCandidates: Set<string>,
  resolveMentions: boolean,
  resolveCommands: boolean
): FormatNode[] {
  const mergedTextFirst: Array<{ kind: 'node'; node: FormatNode } | { kind: 'text'; value: string }> =
    [];

  for (const item of items) {
    if (item.kind === 'node') {
      mergedTextFirst.push(item);
    } else {
      const str =
        item.kind === 'delim' ? (item.count > 0 ? item.char.repeat(item.count) : '') : item.value;
      if (!str) continue;
      const last = mergedTextFirst[mergedTextFirst.length - 1];
      if (last && last.kind === 'text') {
        last.value += str;
      } else {
        mergedTextFirst.push({ kind: 'text', value: str });
      }
    }
  }

  const finalNodes: FormatNode[] = [];
  for (const entry of mergedTextFirst) {
    if (entry.kind === 'node') {
      finalNodes.push(entry.node);
    } else if (resolveMentions || resolveCommands) {
      finalNodes.push(
        ...parseMentionsAndCommands(
          entry.value,
          candidates,
          seenCandidates,
          resolveMentions,
          resolveCommands
        )
      );
    } else {
      finalNodes.push({ type: 'text', value: entry.value });
    }
  }
  return finalNodes;
}

/**
 * CommonMark-style delimiter-stack inline parser that cleanly handles
 * arbitrary combinations of **bold**, *italic*, __underline__, ~~strike~~,
 * ||spoiler||, `mono`, ```codeblock```, and [label](url) including ***bold+italic***.
 */
function parseInline(
  text: string,
  candidates: string[],
  seenCandidates: Set<string>,
  resolveMentions = true,
  resolveCommands = false,
  depth = 0
): FormatNode[] {
  if (!text) return [];
  if (depth > 8) {
    return resolveMentions || resolveCommands
      ? parseMentionsAndCommands(text, candidates, seenCandidates, resolveMentions, resolveCommands)
      : [{ type: 'text', value: text }];
  }

  const items: InlineItem[] = [];
  let textBuf = '';
  const flushTextBuf = () => {
    if (textBuf) {
      items.push({ kind: 'text', value: textBuf });
      textBuf = '';
    }
  };

  let i = 0;
  while (i < text.length) {
    // 1. Triple backtick codeblock ```...```
    if (text.startsWith('```', i)) {
      const closeIdx = text.indexOf('```', i + 3);
      if (closeIdx !== -1) {
        flushTextBuf();
        const inner = text.slice(i + 3, closeIdx).replace(/^\n|\n$/g, '');
        items.push({ kind: 'node', node: { type: 'codeblock', value: inner } });
        i = closeIdx + 3;
        continue;
      }
    }

    // 2. Inline mono `...`
    if (text[i] === '`') {
      const closeIdx = text.indexOf('`', i + 1);
      const nlIdx = text.indexOf('\n', i + 1);
      if (closeIdx !== -1 && (nlIdx === -1 || closeIdx < nlIdx) && closeIdx > i + 1) {
        flushTextBuf();
        items.push({ kind: 'node', node: { type: 'mono', value: text.slice(i + 1, closeIdx) } });
        i = closeIdx + 1;
        continue;
      }
    }

    // 2.5. Raw URL or domain auto-link
    const urlMatch = /^(https?:\/\/[^\s<]+|www\.[^\s<]+|[a-zA-Z0-9][-a-zA-Z0-9]*(\.[a-zA-Z0-9][-a-zA-Z0-9]*)+(\/[^\s<]*)?)/i.exec(text.slice(i));
    if (urlMatch) {
      const rawCandidate = urlMatch[1];
      let cleanCandidate = rawCandidate;
      while (/[.,;:!?]$/.test(cleanCandidate) && !/\/[^\s]*$/.test(cleanCandidate)) {
        cleanCandidate = cleanCandidate.slice(0, -1);
      }
      const safeUrl = sanitizeAutoLinkUrl(cleanCandidate);
      if (safeUrl) {
        flushTextBuf();
        items.push({
          kind: 'node',
          node: {
            type: 'link',
            href: safeUrl,
            children: [{ type: 'text', value: cleanCandidate }],
          },
        });
        i += cleanCandidate.length;
        continue;
      }
    }

    // 3. Markdown link [label](https://...)
    if (text[i] === '[') {
      const linkMatch = /^\[([^\]\n]+)\]\((https?:\/\/[^\s)]+)\)/.exec(text.slice(i));
      if (linkMatch) {
        const safeUrl = sanitizeLinkUrl(linkMatch[2]);
        if (safeUrl) {
          flushTextBuf();
          items.push({
            kind: 'node',
            node: {
              type: 'link',
              href: safeUrl,
              children: parseInline(
                linkMatch[1],
                candidates,
                seenCandidates,
                resolveMentions,
                resolveCommands,
                depth + 1
              ),
            },
          });
          i += linkMatch[0].length;
          continue;
        }
      }
    }

    // 4. Delimiter runs: *, __, ~~, ||
    const ch = text[i];
    if (ch === '*' || ch === '_' || ch === '~' || ch === '|') {
      let runEnd = i + 1;
      while (runEnd < text.length && text[runEnd] === ch) {
        runEnd++;
      }
      const count = runEnd - i;

      // Require >= 2 characters for _, ~, | so single underscores/pipes/tildes in words never break
      if (ch !== '*' && count < 2) {
        textBuf += text.slice(i, runEnd);
        i = runEnd;
        continue;
      }

      const prevCh = i > 0 ? text[i - 1] : undefined;
      const nextCh = runEnd < text.length ? text[runEnd] : undefined;

      // For single `*`, require non-whitespace adjacent content so `2 * 3 * 4` isn't italicized
      const canOpen = count === 1 ? !isWhitespaceChar(nextCh) : true;
      const canClose = count === 1 ? !isWhitespaceChar(prevCh) : true;

      flushTextBuf();
      items.push({
        kind: 'delim',
        char: ch,
        count,
        origCount: count,
        canOpen,
        canClose,
      });
      i = runEnd;
      continue;
    }

    textBuf += text[i];
    i++;
  }
  flushTextBuf();

  // Match delimiters left-to-right using CommonMark-style opener stack search
  let closerIdx = 0;
  while (closerIdx < items.length) {
    const closer = items[closerIdx];
    if (closer.kind !== 'delim' || !closer.canClose || closer.count <= 0) {
      closerIdx++;
      continue;
    }

    const minNeeded = closer.char === '*' ? 1 : 2;
    if (closer.count < minNeeded) {
      closerIdx++;
      continue;
    }

    // Find nearest compatible opener backwards
    let openerIdx = -1;
    for (let j = closerIdx - 1; j >= 0; j--) {
      const cand = items[j];
      if (cand.kind !== 'delim' || cand.char !== closer.char || !cand.canOpen || cand.count <= 0) {
        continue;
      }
      if (closer.char !== '*' && cand.count < 2) continue;
      // Avoid empty wrappers (need at least one non-empty item between opener and closer)
      if (j + 1 >= closerIdx) continue;
      openerIdx = j;
      break;
    }

    if (openerIdx === -1) {
      closerIdx++;
      continue;
    }

    const opener = items[openerIdx];
    if (opener.kind !== 'delim') {
      closerIdx++;
      continue;
    }

    let used = 2;
    if (closer.char === '*') {
      used = opener.count >= 2 && closer.count >= 2 ? 2 : 1;
    }

    const innerSlice = items.slice(openerIdx + 1, closerIdx);
    const children = resolveInlineItemsToNodes(
      innerSlice,
      candidates,
      seenCandidates,
      resolveMentions,
      resolveCommands
    );

    let wrappedNode: FormatNode;
    if (closer.char === '*') {
      wrappedNode =
        used === 2 ? { type: 'bold', children } : { type: 'italic', children };
    } else if (closer.char === '_') {
      wrappedNode = { type: 'underline', children };
    } else if (closer.char === '~') {
      wrappedNode = { type: 'strike', children };
    } else {
      wrappedNode = {
        type: 'spoiler',
        children,
        rawPreview: extractPlainTextFromNodes(children),
      };
    }

    opener.count -= used;
    closer.count -= used;

    // Replace innerSlice with single wrapped node
    items.splice(openerIdx + 1, closerIdx - openerIdx - 1, { kind: 'node', node: wrappedNode });
    closerIdx = openerIdx + 2;

    if (closer.count <= 0) {
      items.splice(closerIdx, 1);
    }
    if (opener.count <= 0) {
      items.splice(openerIdx, 1);
      closerIdx--;
    }
  }

  return resolveInlineItemsToNodes(
    items,
    candidates,
    seenCandidates,
    resolveMentions,
    resolveCommands
  );
}

export function parseRichText(
  text: string,
  options?: { resolveMentions?: boolean; resolveCommands?: boolean }
): {
  nodes: FormatNode[];
  candidates: string[];
  hasFormatting: boolean;
} {
  const resolveMentions = options?.resolveMentions ?? true;
  const resolveCommands = options?.resolveCommands ?? false;
  const candidates: string[] = [];
  const seenCandidates = new Set<string>();
  const hasFormatting = hasAnyFormattingToken(text);

  if (!hasFormatting) {
    const plainNodes =
      resolveMentions || resolveCommands
        ? parseMentionsAndCommands(text, candidates, seenCandidates, resolveMentions, resolveCommands)
        : ([{ type: 'text', value: text }] as FormatNode[]);
    const hasCommands = resolveCommands && plainNodes.some((n) => n.type === 'command');
    return {
      nodes: plainNodes,
      candidates,
      hasFormatting: hasCommands,
    };
  }

  // Group consecutive `> ` lines into blockquote blocks
  // while preserving triple-backtick code blocks spanning multiple lines.
  const lines = text.split('\n');
  const nodes: FormatNode[] = [];
  let plainBuffer: string[] = [];
  let quoteBuffer: string[] = [];
  let inCodeBlock = false;

  const flushPlain = () => {
    if (plainBuffer.length === 0) return;
    nodes.push(
      ...parseInline(
        plainBuffer.join('\n'),
        candidates,
        seenCandidates,
        resolveMentions,
        resolveCommands,
        0
      )
    );
    plainBuffer = [];
  };

  const flushQuote = () => {
    if (quoteBuffer.length === 0) return;
    nodes.push({
      type: 'quote',
      children: parseInline(
        quoteBuffer.join('\n'),
        candidates,
        seenCandidates,
        resolveMentions,
        resolveCommands,
        0
      ),
    });
    quoteBuffer = [];
  };

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const fenceCount = (line.match(/```/g) || []).length;
    const isQuoteLine = !inCodeBlock && /^>/.test(line);

    if (isQuoteLine) {
      if (plainBuffer.length > 0) {
        flushPlain();
      }
      quoteBuffer.push(line.replace(/^>\s?/, ''));
    } else {
      if (quoteBuffer.length > 0) {
        flushQuote();
      }
      plainBuffer.push(line);
    }

    if (fenceCount % 2 === 1) {
      inCodeBlock = !inCodeBlock;
    }
  }

  flushQuote();
  flushPlain();

  return { nodes, candidates, hasFormatting };
}

function SpoilerSpan({
  children,
  rawPreview,
}: {
  children: React.ReactNode;
  rawPreview: string;
}) {
  const [revealed, setRevealed] = useState(false);

  if (revealed) {
    return (
      <span
        title="Spoiler revealed"
        onClick={(e) => {
          const target = e.target as HTMLElement | null;
          if (target?.closest('a, button')) return;
          e.stopPropagation();
          setRevealed(false);
        }}
        className="rounded-[4px] px-0.5 bg-current/[0.08] cursor-pointer transition-colors"
      >
        {children}
      </span>
    );
  }

  return (
    <button
      type="button"
      onClick={(e) => {
        e.stopPropagation();
        setRevealed(true);
      }}
      title="Tap to reveal spoiler"
      aria-label="Spoiler, tap to reveal"
      className="cb-spoiler-grain hover:brightness-105 active:scale-[0.98] transition-transform"
    >
      <span aria-hidden="true" className="opacity-0 select-none pointer-events-none whitespace-pre-wrap">
        {rawPreview || '••••'}
      </span>
    </button>
  );
}

function MonoCopySpan({
  value,
  block = false,
}: {
  value: string;
  block?: boolean;
}) {
  const [copied, setCopied] = useState(false);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, []);

  const handleCopy = async (e: React.MouseEvent) => {
    e.stopPropagation();
    const ok = await copyTextToClipboard(value);
    if (!ok) return;
    setCopied(true);
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = setTimeout(() => setCopied(false), 1500);
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      void handleCopy(e as unknown as React.MouseEvent);
    }
  };

  return (
    <>
      {block ? (
        <button
          type="button"
          onClick={handleCopy}
          title="Tap to copy text"
          aria-label="Monospace text, tap to copy"
          className={`block w-full max-w-full text-left font-mono text-[0.9em] p-0 my-0.5 bg-transparent border-0 whitespace-pre-wrap break-all [overflow-wrap:anywhere] cursor-pointer transition-opacity ${
            copied ? 'opacity-65' : 'hover:opacity-80 active:opacity-60'
          }`}
        >
          {value}
        </button>
      ) : (
        <span
          role="button"
          tabIndex={0}
          onClick={handleCopy}
          onKeyDown={handleKeyDown}
          title="Tap to copy text"
          aria-label="Monospace text, tap to copy"
          className={`inline font-mono text-[0.92em] whitespace-pre-wrap break-all [overflow-wrap:anywhere] cursor-pointer align-baseline transition-opacity ${
            copied ? 'opacity-65' : 'hover:opacity-80 active:opacity-60'
          }`}
        >
          {value}
        </span>
      )}

      {copied &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            role="status"
            className="fixed bottom-20 left-1/2 -translate-x-1/2 z-[9999] pointer-events-none px-3.5 py-1.5 rounded-full bg-slate-900/92 dark:bg-slate-100/95 text-white dark:text-slate-900 text-xs font-medium shadow-lg flex items-center gap-1.5 backdrop-blur-md"
          >
            <Check className="w-3.5 h-3.5 text-emerald-400 dark:text-emerald-600 stroke-[2.5]" />
            <span>Copied to clipboard</span>
          </div>,
          document.body
        )}
    </>
  );
}

interface MentionTextProps {
  text: string;
  linkClassName?: string;
  isOutgoing?: boolean;
  onCommandClick?: (command: string) => void;
}

export function MentionText({
  text,
  linkClassName,
  isOutgoing = false,
  onCommandClick,
}: MentionTextProps) {
  const [, setVersion] = useState(0);
  const { nodes, candidates, hasFormatting } = useMemo(
    () => parseRichText(text, { resolveCommands: Boolean(onCommandClick) }),
    [text, onCommandClick]
  );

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

  if (!hasFormatting && candidates.length === 0) {
    return <>{text}</>;
  }

  const renderNodes = (list: FormatNode[], keyPrefix: string): React.ReactNode =>
    list.map((node, idx) => {
      const key = `${keyPrefix}-${idx}`;
      switch (node.type) {
        case 'text':
          return <React.Fragment key={key}>{node.value}</React.Fragment>;
        case 'command': {
          if (!onCommandClick) {
            return <React.Fragment key={key}>{node.value}</React.Fragment>;
          }
          const commandClass = isOutgoing
            ? 'inline font-semibold text-white underline decoration-white/85 underline-offset-2 hover:opacity-85 active:opacity-70 align-baseline cursor-pointer break-all [overflow-wrap:anywhere]'
            : 'inline font-medium text-[#007AFF] dark:text-[#0A84FF] hover:underline active:opacity-75 align-baseline cursor-pointer break-all [overflow-wrap:anywhere]';
          return (
            <span
              key={key}
              role="button"
              tabIndex={0}
              onClick={(e) => {
                e.stopPropagation();
                onCommandClick(node.value);
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  e.stopPropagation();
                  onCommandClick(node.value);
                }
              }}
              title={`Send ${node.value}`}
              className={commandClass}
            >
              {node.value}
            </span>
          );
        }
        case 'mention': {
          const target = getCachedMention(node.username.toLowerCase());
          if (!target) {
            return <React.Fragment key={key}>{node.value}</React.Fragment>;
          }
          const mentionClass = isOutgoing
            ? 'text-white font-semibold underline underline-offset-2 hover:opacity-95'
            : linkClassName || 'font-semibold text-sky-600 dark:text-sky-400 hover:underline';
          return (
            <Link
              key={key}
              to={target.path}
              onClick={(e) => e.stopPropagation()}
              className={mentionClass}
            >
              {node.value}
            </Link>
          );
        }
        case 'bold':
          return (
            <strong key={key} className="font-bold">
              {renderNodes(node.children, key)}
            </strong>
          );
        case 'italic':
          return (
            <em key={key} className="italic">
              {renderNodes(node.children, key)}
            </em>
          );
        case 'underline':
          return (
            <u key={key} className="underline underline-offset-2">
              {renderNodes(node.children, key)}
            </u>
          );
        case 'strike':
          return (
            <s key={key} className="line-through opacity-85">
              {renderNodes(node.children, key)}
            </s>
          );
        case 'mono':
          return <MonoCopySpan key={key} value={node.value} />;
        case 'codeblock':
          return <MonoCopySpan key={key} value={node.value} block />;
        case 'spoiler':
          return (
            <SpoilerSpan key={key} rawPreview={node.rawPreview}>
              {renderNodes(node.children, key)}
            </SpoilerSpan>
          );
        case 'link': {
          const resolvedLinkClass = isOutgoing
            ? 'text-white font-semibold underline underline-offset-2 hover:opacity-95 break-all'
            : linkClassName || 'text-[#007AFF] dark:text-[#0A84FF] underline underline-offset-2 font-medium hover:opacity-80 break-all';
          return (
            <a
              key={key}
              href={node.href}
              target="_blank"
              rel="noopener noreferrer"
              onClick={(e) => e.stopPropagation()}
              className={resolvedLinkClass}
            >
              {renderNodes(node.children, key)}
            </a>
          );
        }
        case 'quote':
          return (
            <blockquote
              key={key}
              className="relative rounded-[8px] bg-current/[0.11] pl-3 pr-6 py-1.5 my-1 text-[0.93em] leading-[1.38] whitespace-pre-wrap break-words overflow-hidden"
            >
              <span
                aria-hidden="true"
                className="absolute left-0 top-0 bottom-0 w-[3.5px] bg-current/75 rounded-l-[8px]"
              />
              <svg
                aria-hidden="true"
                viewBox="0 0 13 11"
                fill="currentColor"
                className="pointer-events-none select-none absolute top-1.5 right-1.5 w-[11px] h-[9.5px] opacity-60"
              >
                <path d="M1.2 0h3.1C5 0 5.5.5 5.5 1.2v3.6C5.5 7.4 4.1 9.3 1.7 10.4a.75.75 0 0 1-.63-1.36c1.45-.68 2.25-1.73 2.4-3.04H1.2C.5 6 0 5.5 0 4.8V1.2C0 .5.5 0 1.2 0zm7.5 0h3.1c.7 0 1.2.5 1.2 1.2v3.6c0 2.6-1.4 4.5-3.8 5.6a.75.75 0 0 1-.63-1.36c1.45-.68 2.25-1.73 2.4-3.04H8.7c-.7 0-1.2-.5-1.2-1.2V1.2C7.5.5 8 0 8.7 0z" />
              </svg>
              {renderNodes(node.children, key)}
            </blockquote>
          );
        default:
          return null;
      }
    });

  return <>{renderNodes(nodes, 'n')}</>;
}
