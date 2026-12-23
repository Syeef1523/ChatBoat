import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ArrowUp, Camera, Check, Link2, MoreVertical, Paperclip, X } from 'lucide-react';
import {
  copyTextToClipboard,
  FormatNode,
  parseRichText,
  sanitizeLinkUrl,
} from './MentionText';

export function IosReplyEditBanner({
  title,
  preview,
  onCancel,
}: {
  title: string;
  preview: string;
  onCancel: () => void;
}) {
  return (
    <div
      data-composer-banner="true"
      className="shrink-0 px-3.5 py-2 bg-[#F7F7F8]/95 dark:bg-slate-900/95 backdrop-blur-xl border-t border-black/[0.08] dark:border-white/[0.08] flex items-center justify-between gap-2.5 text-xs"
    >
      <div className="flex items-center gap-2.5 min-w-0 flex-1">
        <span className="w-[2.5px] self-stretch min-h-[28px] rounded-full bg-[#007AFF] dark:bg-[#0A84FF] shrink-0" />
        <div className="min-w-0">
          <p className="font-semibold text-[#007AFF] dark:text-[#0A84FF] truncate">{title}</p>
          <p className="text-slate-500 dark:text-slate-400 truncate">{preview}</p>
        </div>
      </div>
      <button
        type="button"
        aria-label="Cancel reply or edit"
        onClick={onCancel}
        className="w-8 h-8 rounded-full flex items-center justify-center text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 hover:bg-black/[0.05] dark:hover:bg-white/[0.07] shrink-0 transition-colors"
      >
        <X className="w-4 h-4" />
      </button>
    </div>
  );
}

function normalizeUserUrl(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(trimmed)) {
    return sanitizeLinkUrl(trimmed);
  }
  return sanitizeLinkUrl(`https://${trimmed}`);
}

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function formatNodesToEditorHtml(nodes: FormatNode[]): string {
  let out = '';
  for (let i = 0; i < nodes.length; i++) {
    const node = nodes[i];
    switch (node.type) {
      case 'text':
      case 'mention':
        out += escapeHtml(node.value).replace(/\n/g, '<br>');
        break;
      case 'bold':
        out += `<strong>${formatNodesToEditorHtml(node.children)}</strong>`;
        break;
      case 'italic':
        out += `<em>${formatNodesToEditorHtml(node.children)}</em>`;
        break;
      case 'underline':
        out += `<u>${formatNodesToEditorHtml(node.children)}</u>`;
        break;
      case 'strike':
        out += `<s>${formatNodesToEditorHtml(node.children)}</s>`;
        break;
      case 'mono':
        out += `<code>${escapeHtml(node.value)}</code>`;
        break;
      case 'codeblock':
        out += `<code data-codeblock="true">${escapeHtml(node.value).replace(/\n/g, '<br>')}</code>`;
        break;
      case 'spoiler':
        out += `<span data-spoiler="true" class="cb-spoiler-grain-preview">${formatNodesToEditorHtml(node.children)}</span>`;
        break;
      case 'link': {
        const escapedUrl = escapeHtml(node.href);
        out += `<a href="${escapedUrl}" data-link-url="${escapedUrl}" style="color: #007AFF; text-decoration: underline;">${formatNodesToEditorHtml(node.children)}</a>`;
        break;
      }
      case 'quote':
        out += `<blockquote>${formatNodesToEditorHtml(node.children)}</blockquote>`;
        break;
    }
  }
  return out;
}

/**
 * Converts ChatBoat markdown into safe WYSIWYG editor HTML with NO visible symbols,
 * using the exact same delimiter-stack AST parser as MentionText.
 */
function markdownToEditorHtml(markdown: string): string {
  if (!markdown) return '';
  const { nodes } = parseRichText(markdown, { resolveMentions: false });
  return formatNodesToEditorHtml(nodes);
}

function serializeChildNodes(parent: Node): string {
  let out = '';
  const children = Array.from(parent.childNodes);

  for (let i = 0; i < children.length; i++) {
    const node = children[i];
    if (node.nodeType === Node.TEXT_NODE) {
      out += (node.textContent || '').replace(/\u200B/g, '');
      continue;
    }
    if (node.nodeType !== Node.ELEMENT_NODE) continue;

    const el = node as HTMLElement;
    const tag = el.tagName.toUpperCase();

    if (tag === 'BR') {
      out += '\n';
      continue;
    }

    if (tag === 'BLOCKQUOTE') {
      const inner = serializeChildNodes(el).replace(/\n+$/, '');
      if (!inner) continue;
      if (out.length > 0 && !out.endsWith('\n')) out += '\n';
      const quoted = inner
        .split('\n')
        .map((line) => (line.startsWith('> ') ? line : `> ${line}`))
        .join('\n');
      out += quoted;
      const hasNextSibling = i < children.length - 1;
      if (hasNextSibling) {
        const nextNode = children[i + 1];
        const nextIsBreak =
          nextNode.nodeType === Node.ELEMENT_NODE &&
          (nextNode as HTMLElement).tagName.toUpperCase() === 'BR';
        if (!nextIsBreak) out += '\n';
      }
      continue;
    }

    if (tag === 'DIV' || tag === 'P') {
      const inner = serializeChildNodes(el);
      if (out.length > 0 && !out.endsWith('\n')) out += '\n';
      out += inner;
      continue;
    }

    const inner = serializeChildNodes(el);
    if (!inner) continue;

    if (el.tagName.toUpperCase() === 'CODE') {
      // Mono never keeps nested rich-text wrappers
      const plain = serializePlainNodes(el);
      if (!plain) continue;
      if (el.getAttribute('data-codeblock') === 'true' || plain.includes('\n')) {
        out += `\`\`\`\n${plain.replace(/^\n|\n$/g, '')}\n\`\`\``;
      } else {
        out += `\`${plain}\``;
      }
    } else if (el.getAttribute('data-spoiler') === 'true' || el.classList.contains('cb-spoiler-grain-preview')) {
      out += `||${inner}||`;
    } else if (tag === 'STRONG' || tag === 'B') {
      out += `**${inner}**`;
    } else if (tag === 'EM' || tag === 'I') {
      out += `*${inner}*`;
    } else if (tag === 'U') {
      out += `__${inner}__`;
    } else if (tag === 'S' || tag === 'STRIKE' || tag === 'DEL') {
      out += `~~${inner}~~`;
    } else if (tag === 'A') {
      const rawUrl = el.getAttribute('data-link-url') || el.getAttribute('href') || '';
      const safeUrl = sanitizeLinkUrl(rawUrl);
      out += safeUrl ? `[${inner}](${safeUrl})` : inner;
    } else {
      out += inner;
    }
  }

  return out;
}

function serializeEditorToMarkdown(root: HTMLElement): string {
  const plainCheck = (root.textContent || '').replace(/\u200B/g, '');
  if (!plainCheck) return '';
  return serializeChildNodes(root);
}

function serializePlainNodes(parent: Node): string {
  let out = '';
  const children = Array.from(parent.childNodes);
  for (let i = 0; i < children.length; i++) {
    const node = children[i];
    if (node.nodeType === Node.TEXT_NODE) {
      out += (node.textContent || '').replace(/\u200B/g, '');
    } else if (node.nodeType === Node.ELEMENT_NODE) {
      const el = node as HTMLElement;
      const tag = el.tagName.toUpperCase();
      if (tag === 'BR') {
        out += '\n';
      } else if (tag === 'DIV' || tag === 'P' || tag === 'BLOCKQUOTE') {
        if (out.length > 0 && !out.endsWith('\n')) out += '\n';
        out += serializePlainNodes(el);
        if (i < children.length - 1 && !out.endsWith('\n')) out += '\n';
      } else {
        out += serializePlainNodes(el);
      }
    }
  }
  return out;
}

function fragmentToPlainText(fragment: DocumentFragment): string {
  const temp = document.createElement('div');
  temp.appendChild(fragment);
  return serializePlainNodes(temp);
}

function buildPlainFragment(text: string): DocumentFragment {
  const frag = document.createDocumentFragment();
  const lines = text.split('\n');
  lines.forEach((line, idx) => {
    if (idx > 0) frag.appendChild(document.createElement('br'));
    if (line) frag.appendChild(document.createTextNode(line));
  });
  return frag;
}

const isMonoEl = (el: HTMLElement) => el.tagName.toUpperCase() === 'CODE';
const isBoldEl = (el: HTMLElement) => ['STRONG', 'B'].includes(el.tagName.toUpperCase());
const isItalicEl = (el: HTMLElement) => ['EM', 'I'].includes(el.tagName.toUpperCase());
const isUnderlineEl = (el: HTMLElement) => el.tagName.toUpperCase() === 'U';
const isStrikeEl = (el: HTMLElement) => ['S', 'STRIKE', 'DEL'].includes(el.tagName.toUpperCase());
const isSpoilerEl = (el: HTMLElement) =>
  el.getAttribute('data-spoiler') === 'true' || el.classList.contains('cb-spoiler-grain-preview');
const isQuoteEl = (el: HTMLElement) => el.tagName.toUpperCase() === 'BLOCKQUOTE';
const isLinkEl = (el: HTMLElement) => el.tagName.toUpperCase() === 'A';

const isNonMonoFormatEl = (el: HTMLElement) =>
  isBoldEl(el) ||
  isItalicEl(el) ||
  isUnderlineEl(el) ||
  isStrikeEl(el) ||
  isSpoilerEl(el) ||
  isQuoteEl(el) ||
  isLinkEl(el);

const isAnyFormatEl = (el: HTMLElement) => isMonoEl(el) || isNonMonoFormatEl(el);

function findClosestAncestor(
  node: Node | null,
  root: HTMLElement,
  predicate: (el: HTMLElement) => boolean
): HTMLElement | null {
  let curr: Node | null = node;
  while (curr && curr !== root) {
    if (curr.nodeType === Node.ELEMENT_NODE && predicate(curr as HTMLElement)) {
      return curr as HTMLElement;
    }
    curr = curr.parentNode;
  }
  return null;
}

function findOutermostAncestor(
  node: Node | null,
  root: HTMLElement,
  predicate: (el: HTMLElement) => boolean
): HTMLElement | null {
  let curr: Node | null = node;
  let outer: HTMLElement | null = null;
  while (curr && curr !== root) {
    if (curr.nodeType === Node.ELEMENT_NODE && predicate(curr as HTMLElement)) {
      outer = curr as HTMLElement;
    }
    curr = curr.parentNode;
  }
  return outer;
}

function narrowRangeToNodeContents(node: Node): Range {
  const range = document.createRange();
  const walker = document.createTreeWalker(node, NodeFilter.SHOW_TEXT);
  const firstText = walker.nextNode() as Text | null;
  if (firstText) {
    let lastText = firstText;
    let next = walker.nextNode() as Text | null;
    while (next) {
      lastText = next;
      next = walker.nextNode() as Text | null;
    }
    range.setStart(firstText, 0);
    range.setEnd(lastText, lastText.length);
  } else {
    range.selectNodeContents(node);
  }
  return range;
}

function unwrapElement(el: HTMLElement): Range | null {
  const parent = el.parentNode;
  if (!parent) return null;
  const first = el.firstChild;
  const last = el.lastChild;
  while (el.firstChild) {
    parent.insertBefore(el.firstChild, el);
  }
  parent.removeChild(el);
  if (!first || !last) return null;
  const range = document.createRange();
  range.setStartBefore(first);
  range.setEndAfter(last);
  // Narrow to text leaf endpoints when inside a single element
  if (first === last && first.nodeType === Node.ELEMENT_NODE) {
    return narrowRangeToNodeContents(first);
  }
  return range;
}

function removeMatchingDescendants(container: ParentNode, predicate: (el: HTMLElement) => boolean) {
  const targets: HTMLElement[] = [];
  const walker = document.createTreeWalker(container, NodeFilter.SHOW_ELEMENT);
  let node = walker.nextNode();
  while (node) {
    const el = node as HTMLElement;
    if (predicate(el)) targets.push(el);
    node = walker.nextNode();
  }
  for (let i = targets.length - 1; i >= 0; i--) {
    unwrapElement(targets[i]);
  }
}

function fragmentHasMeaningfulContent(frag: DocumentFragment): boolean {
  if ((frag.textContent || '').replace(/\u200B/g, '').length > 0) return true;
  return Boolean(frag.querySelector('br'));
}

/**
 * Splits a specific ancestor `targetAncestor` around `range`, preserving `targetAncestor`
 * on the unselected before/after parts and stripping `predicate` only from the selected middle
 * (while keeping any non-matching inner/wrapper elements). Returns a fresh Range over the middle.
 */
function splitAncestorAroundRange(
  range: Range,
  targetAncestor: HTMLElement,
  root: HTMLElement,
  predicate: (el: HTMLElement) => boolean
): Range {
  const beforeRange = document.createRange();
  beforeRange.setStartBefore(targetAncestor);
  beforeRange.setEnd(range.startContainer, range.startOffset);

  const afterRange = document.createRange();
  afterRange.setStart(range.endContainer, range.endOffset);
  afterRange.setEndAfter(targetAncestor);

  const beforeFrag = beforeRange.cloneContents();
  const afterFrag = afterRange.cloneContents();
  const hasBefore = fragmentHasMeaningfulContent(beforeFrag);
  const hasAfter = fragmentHasMeaningfulContent(afterFrag);

  if (!hasBefore && !hasAfter) {
    // Selection covers the entire targetAncestor: simply unwrap it
    const unwrapped = unwrapElement(targetAncestor);
    return unwrapped || range;
  }

  // Collect inner wrappers between range.commonAncestorContainer and targetAncestor that should stay
  const keepWrappers: HTMLElement[] = [];
  let walk: Node | null = range.commonAncestorContainer;
  while (walk && walk !== targetAncestor && walk !== root) {
    if (walk.nodeType === Node.ELEMENT_NODE && !predicate(walk as HTMLElement)) {
      keepWrappers.push(walk as HTMLElement);
    }
    walk = walk.parentNode;
  }

  const middleRaw = range.cloneContents();
  removeMatchingDescendants(middleRaw, predicate);

  let middleNode: Node;
  if (keepWrappers.length > 0) {
    let outermost: HTMLElement | null = null;
    let innermost: HTMLElement | null = null;
    for (let i = keepWrappers.length - 1; i >= 0; i--) {
      const clone = keepWrappers[i].cloneNode(false) as HTMLElement;
      if (!outermost) outermost = clone;
      if (innermost) innermost.appendChild(clone);
      innermost = clone;
    }
    if (innermost && outermost) {
      innermost.appendChild(middleRaw);
      middleNode = outermost;
    } else {
      const span = document.createElement('span');
      span.appendChild(middleRaw);
      middleNode = span;
    }
  } else {
    const tempWrap = document.createDocumentFragment();
    tempWrap.appendChild(middleRaw);
    const replaceFrag = document.createDocumentFragment();
    if (hasBefore) replaceFrag.appendChild(beforeFrag);
    const firstMid = tempWrap.firstChild;
    const lastMid = tempWrap.lastChild;
    replaceFrag.appendChild(tempWrap);
    if (hasAfter) replaceFrag.appendChild(afterFrag);
    targetAncestor.parentNode?.replaceChild(replaceFrag, targetAncestor);

    const nextRange = document.createRange();
    if (firstMid && lastMid) {
      nextRange.setStartBefore(firstMid);
      nextRange.setEndAfter(lastMid);
    }
    return nextRange;
  }

  const replaceFrag = document.createDocumentFragment();
  if (hasBefore) replaceFrag.appendChild(beforeFrag);
  replaceFrag.appendChild(middleNode);
  if (hasAfter) replaceFrag.appendChild(afterFrag);
  targetAncestor.parentNode?.replaceChild(replaceFrag, targetAncestor);

  return narrowRangeToNodeContents(middleNode);
}

/**
 * Ensures the selected range is NOT inside any ancestor matching `predicate`,
 * splitting any matching ancestors around the selection and unwrapping matching descendants.
 */
function stripFormattingFromRange(
  initialRange: Range,
  root: HTMLElement,
  predicate: (el: HTMLElement) => boolean
): Range {
  let range = initialRange;
  // Unwrap all matching ancestors along the chain from inner to outer
  for (let guard = 0; guard < 12; guard++) {
    const ancestor = findClosestAncestor(range.commonAncestorContainer, root, predicate);
    if (!ancestor) break;
    range = splitAncestorAroundRange(range, ancestor, root, predicate);
  }
  return range;
}

interface ActiveFormats {
  spoiler: boolean;
  bold: boolean;
  italic: boolean;
  mono: boolean;
  strikethrough: boolean;
  underline: boolean;
  quote: boolean;
}

const EMPTY_ACTIVE_FORMATS: ActiveFormats = {
  spoiler: false,
  bold: false,
  italic: false,
  mono: false,
  strikethrough: false,
  underline: false,
  quote: false,
};

function getActiveFormatsAtRange(range: Range | null, root: HTMLElement | null): ActiveFormats {
  if (!range || !root || !root.contains(range.commonAncestorContainer)) {
    return EMPTY_ACTIVE_FORMATS;
  }
  return {
    spoiler: Boolean(findClosestAncestor(range.commonAncestorContainer, root, isSpoilerEl)),
    bold: Boolean(findClosestAncestor(range.commonAncestorContainer, root, isBoldEl)),
    italic: Boolean(findClosestAncestor(range.commonAncestorContainer, root, isItalicEl)),
    mono: Boolean(findClosestAncestor(range.commonAncestorContainer, root, isMonoEl)),
    strikethrough: Boolean(findClosestAncestor(range.commonAncestorContainer, root, isStrikeEl)),
    underline: Boolean(findClosestAncestor(range.commonAncestorContainer, root, isUnderlineEl)),
    quote: Boolean(findClosestAncestor(range.commonAncestorContainer, root, isQuoteEl)),
  };
}

export function IosMessageComposer({
  inputRef,
  value,
  onChange,
  onSubmit,
  onAttachFiles,
  onOpenCamera,
  placeholder,
  disabled,
  canSend,
  isEditing = false,
  attachTitle = 'Attach Photos (up to 10)',
  noTopBorder = false,
  leftSlot,
}: {
  inputRef: React.RefObject<HTMLTextAreaElement | null>;
  value: string;
  onChange: (value: string) => void;
  onSubmit: (e: React.FormEvent) => void;
  onAttachFiles: (files: FileList | File[]) => void;
  onOpenCamera?: () => void;
  placeholder: string;
  disabled: boolean;
  canSend: boolean;
  isEditing?: boolean;
  attachTitle?: string;
  noTopBorder?: boolean;
  leftSlot?: React.ReactNode;
}) {
  const [isFocused, setIsFocused] = useState(false);
  const [hasSelection, setHasSelection] = useState(false);
  const [activeFormats, setActiveFormats] = useState<ActiveFormats>(EMPTY_ACTIVE_FORMATS);
  const [formatMenuOpen, setFormatMenuOpen] = useState(false);
  const [linkModalOpen, setLinkModalOpen] = useState(false);
  const [linkUrl, setLinkUrl] = useState('');
  const [linkError, setLinkError] = useState<string | null>(null);
  const [feedbackMsg, setFeedbackMsg] = useState<string | null>(null);

  const formRef = useRef<HTMLFormElement | null>(null);
  const editorRef = useRef<HTMLDivElement | null>(null);
  const trayRef = useRef<HTMLDivElement | null>(null);
  const menuContainerRef = useRef<HTMLDivElement | null>(null);
  const linkUrlInputRef = useRef<HTMLInputElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const blurTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const feedbackTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const suppressTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const suppressingSelectionChangeRef = useRef(false);
  const savedRangeRef = useRef<Range | null>(null);
  const savedLinkRangeRef = useRef<Range | null>(null);
  const lastSyncedMarkdownRef = useRef<string | null>(null);
  const lastEnterHandledAtRef = useRef<number>(0);

  const hasCamera = Boolean(onOpenCamera && !isEditing);
  const isExpanded = isFocused || value.length > 0 || formatMenuOpen || linkModalOpen;
  const showFormattingBar =
    ((isFocused || value.length > 0) && hasSelection) || formatMenuOpen || linkModalOpen;

  const setCombinedEditorRef = (el: HTMLDivElement | null) => {
    editorRef.current = el;
    (inputRef as React.MutableRefObject<HTMLTextAreaElement | null>).current =
      el as unknown as HTMLTextAreaElement | null;
  };

  const beginProgrammaticSelectionUpdate = () => {
    suppressingSelectionChangeRef.current = true;
    if (suppressTimerRef.current) clearTimeout(suppressTimerRef.current);
    suppressTimerRef.current = setTimeout(() => {
      suppressingSelectionChangeRef.current = false;
    }, 120);
  };

  const showFeedback = (msg: string, ms = 1600) => {
    setFeedbackMsg(msg);
    if (feedbackTimerRef.current) clearTimeout(feedbackTimerRef.current);
    feedbackTimerRef.current = setTimeout(() => {
      setFeedbackMsg(null);
    }, ms);
  };

  const emitMarkdownFromDom = () => {
    const el = editorRef.current;
    if (!el) return;
    const md = serializeEditorToMarkdown(el);
    if (!md && el.innerHTML !== '' && !el.querySelector('blockquote')) {
      el.innerHTML = '';
    }
    lastSyncedMarkdownRef.current = md;
    onChange(md);
  };

  const getLiveRangeInEditor = (): Range | null => {
    const el = editorRef.current;
    if (!el) return null;
    const sel = window.getSelection();
    if (sel && sel.rangeCount > 0) {
      const range = sel.getRangeAt(0);
      if (el.contains(range.commonAncestorContainer)) {
        return range;
      }
    }
    return null;
  };

  const getSelectionRangeInEditor = (): Range | null => {
    const el = editorRef.current;
    if (!el) return null;
    const sel = window.getSelection();
    if (sel && sel.rangeCount > 0) {
      const range = sel.getRangeAt(0);
      if (el.contains(range.commonAncestorContainer)) {
        if (!range.collapsed) {
          savedRangeRef.current = range.cloneRange();
          return range;
        }
        if ((formatMenuOpen || linkModalOpen) && savedRangeRef.current && el.contains(savedRangeRef.current.commonAncestorContainer)) {
          return savedRangeRef.current.cloneRange();
        }
        savedRangeRef.current = null;
        return range;
      }
    }
    if (savedRangeRef.current && el.contains(savedRangeRef.current.commonAncestorContainer)) {
      return savedRangeRef.current.cloneRange();
    }
    return null;
  };

  const selectRange = (range: Range | null) => {
    const el = editorRef.current;
    if (!el) return;
    beginProgrammaticSelectionUpdate();

    if (document.activeElement !== el) {
      el.focus({ preventScroll: true });
    }
    const sel = window.getSelection();
    if (!sel || !range) return;

    const applyRange = () => {
      try {
        sel.removeAllRanges();
        sel.addRange(range);
      } catch {
        // Ignore stale range errors
      }
    };

    applyRange();
    savedRangeRef.current = range.cloneRange();
    const nonEmpty = !range.collapsed;
    setHasSelection(nonEmpty);
    setActiveFormats(nonEmpty ? getActiveFormatsAtRange(range, el) : EMPTY_ACTIVE_FORMATS);

    // Re-verify selection on next animation frame in case mobile browser tried to collapse it
    if (nonEmpty) {
      requestAnimationFrame(() => {
        const s = window.getSelection();
        const saved = savedRangeRef.current;
        if (!s || !saved || !el.contains(saved.commonAncestorContainer)) return;
        if (s.rangeCount === 0 || s.getRangeAt(0).collapsed) {
          try {
            s.removeAllRanges();
            s.addRange(saved);
          } catch {
            // Ignore
          }
        }
      });
    }
  };

  const syncSelection = () => {
    if (suppressingSelectionChangeRef.current) return;
    const el = editorRef.current;
    if (!el || linkModalOpen) return;
    const sel = window.getSelection();
    if (!sel || sel.rangeCount === 0) {
      if (!formatMenuOpen) {
        setHasSelection(false);
        setActiveFormats(EMPTY_ACTIVE_FORMATS);
      }
      return;
    }
    const range = sel.getRangeAt(0);
    if (!el.contains(range.commonAncestorContainer)) {
      if (!formatMenuOpen) {
        setHasSelection(false);
        setActiveFormats(EMPTY_ACTIVE_FORMATS);
      }
      return;
    }
    const isSelected = !range.collapsed && range.toString().length > 0;
    if (isSelected) {
      savedRangeRef.current = range.cloneRange();
      setActiveFormats(getActiveFormatsAtRange(range, el));
    } else if (!formatMenuOpen && !linkModalOpen) {
      savedRangeRef.current = null;
      setActiveFormats(EMPTY_ACTIVE_FORMATS);
    }
    setHasSelection(isSelected);
    if (!isSelected && formatMenuOpen) {
      setFormatMenuOpen(false);
    }
  };

  // Sync external value changes (initial render, send reset to "", edit message load)
  useEffect(() => {
    const el = editorRef.current;
    if (!el) return;
    if (lastSyncedMarkdownRef.current === value) return;
    lastSyncedMarkdownRef.current = value;
    el.innerHTML = markdownToEditorHtml(value);
    if (!value) {
      savedRangeRef.current = null;
      setHasSelection(false);
      setActiveFormats(EMPTY_ACTIVE_FORMATS);
      setFormatMenuOpen(false);
    }
  }, [value]);

  useEffect(() => {
    return () => {
      if (blurTimerRef.current) clearTimeout(blurTimerRef.current);
      if (feedbackTimerRef.current) clearTimeout(feedbackTimerRef.current);
      if (suppressTimerRef.current) clearTimeout(suppressTimerRef.current);
    };
  }, []);

  // Track text selection reliably on mobile long-press (Android/iOS) and desktop
  useEffect(() => {
    const handleSelectionChange = () => {
      if (suppressingSelectionChangeRef.current) return;
      const el = editorRef.current;
      if (!el || linkModalOpen) return;
      const sel = window.getSelection();
      if (!sel || sel.rangeCount === 0) {
        if (!formatMenuOpen) {
          setHasSelection(false);
          setActiveFormats(EMPTY_ACTIVE_FORMATS);
        }
        return;
      }
      const range = sel.getRangeAt(0);
      if (!el.contains(range.commonAncestorContainer)) {
        if (!formatMenuOpen) {
          setHasSelection(false);
          setActiveFormats(EMPTY_ACTIVE_FORMATS);
        }
        return;
      }
      const isSelected = !range.collapsed && range.toString().length > 0;
      if (isSelected) {
        savedRangeRef.current = range.cloneRange();
        setActiveFormats(getActiveFormatsAtRange(range, el));
      } else if (!formatMenuOpen && !linkModalOpen) {
        savedRangeRef.current = null;
        setActiveFormats(EMPTY_ACTIVE_FORMATS);
      }
      setHasSelection(isSelected);
      if (!isSelected && formatMenuOpen) {
        setFormatMenuOpen(false);
      }
    };
    document.addEventListener('selectionchange', handleSelectionChange);
    return () => document.removeEventListener('selectionchange', handleSelectionChange);
  }, [formatMenuOpen, linkModalOpen]);

  // Keep floating balls & formatting bar cleanly above reply/edit/staged-photo banners
  useEffect(() => {
    const form = formRef.current;
    const tray = trayRef.current;
    if (!form || !tray) return;

    const updateTrayOffset = () => {
      let offset = 0;
      let sibling = form.previousElementSibling as HTMLElement | null;
      while (sibling && sibling.hasAttribute('data-composer-banner')) {
        offset += sibling.getBoundingClientRect().height;
        sibling = sibling.previousElementSibling as HTMLElement | null;
      }
      tray.style.bottom = offset > 0 ? `calc(100% + ${Math.round(offset)}px)` : '';
    };

    updateTrayOffset();

    const parent = form.parentElement;
    const resizeObserver =
      typeof ResizeObserver !== 'undefined' ? new ResizeObserver(updateTrayOffset) : null;
    const observeBanners = () => {
      if (!resizeObserver) return;
      resizeObserver.disconnect();
      let sibling = form.previousElementSibling as HTMLElement | null;
      while (sibling && sibling.hasAttribute('data-composer-banner')) {
        resizeObserver.observe(sibling);
        sibling = sibling.previousElementSibling as HTMLElement | null;
      }
    };
    observeBanners();

    const mutationObserver =
      parent && typeof MutationObserver !== 'undefined'
        ? new MutationObserver(() => {
            observeBanners();
            updateTrayOffset();
          })
        : null;
    if (parent && mutationObserver) {
      mutationObserver.observe(parent, { childList: true });
    }

    return () => {
      resizeObserver?.disconnect();
      mutationObserver?.disconnect();
    };
  }, [isExpanded]);

  // Dismiss overflow menu on outside pointerdown or Escape
  useEffect(() => {
    if (!formatMenuOpen) return;
    const handlePointerDown = (e: MouseEvent | TouchEvent) => {
      const target = e.target as Node | null;
      if (menuContainerRef.current && target && !menuContainerRef.current.contains(target)) {
        setFormatMenuOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setFormatMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('touchstart', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('touchstart', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [formatMenuOpen]);

  // Autofocus URL input when Create link dialog opens
  useEffect(() => {
    if (!linkModalOpen) return;
    const timer = setTimeout(() => {
      linkUrlInputRef.current?.focus();
    }, 30);
    return () => clearTimeout(timer);
  }, [linkModalOpen]);

  const handleFocusCapture = () => {
    if (blurTimerRef.current) {
      clearTimeout(blurTimerRef.current);
      blurTimerRef.current = null;
    }
    setIsFocused(true);
  };

  const handleBlurCapture = (e: React.FocusEvent<HTMLFormElement>) => {
    if (linkModalOpen) return;
    if (e.currentTarget.contains(e.relatedTarget as Node | null)) return;
    if (blurTimerRef.current) clearTimeout(blurTimerRef.current);
    blurTimerRef.current = setTimeout(() => {
      setIsFocused(false);
      setHasSelection(false);
      setActiveFormats(EMPTY_ACTIVE_FORMATS);
      setFormatMenuOpen(false);
    }, 180);
  };

  const openFilePicker = () => {
    const input = fileInputRef.current;
    if (!input) return;
    input.value = '';
    input.click();
  };

  /**
   * Applies or toggles a non-mono inline style (Bold, Italic, Underline, Strikethrough, Spoiler).
   * - Stacks cleanly with other non-mono formats (e.g. Bold + Italic + Underline + Spoiler).
   * - Automatically removes Mono if the selected text was Mono (mutually exclusive).
   */
  const applyInlineFormat = (
    tagName: 'strong' | 'em' | 'u' | 's' | 'span',
    matcher: (el: HTMLElement) => boolean,
    setup?: (el: HTMLElement, text: string) => void
  ) => {
    setFormatMenuOpen(false);
    const root = editorRef.current;
    let range = getSelectionRangeInEditor();
    if (!root || !range || range.collapsed) return;

    beginProgrammaticSelectionUpdate();

    // Mono exclusivity: if selection was Mono, remove Mono before applying this style
    range = stripFormattingFromRange(range, root, isMonoEl);

    const existingAncestor = findClosestAncestor(range.commonAncestorContainer, root, matcher);
    if (existingAncestor) {
      const nextRange = splitAncestorAroundRange(range, existingAncestor, root, matcher);
      emitMarkdownFromDom();
      selectRange(nextRange);
      return;
    }

    const fragment = range.extractContents();
    removeMatchingDescendants(fragment, isMonoEl);
    removeMatchingDescendants(fragment, matcher);
    const plain = fragmentToPlainText(fragment.cloneNode(true) as DocumentFragment);
    if (!plain) return;

    const wrapper = document.createElement(tagName);
    wrapper.appendChild(fragment);
    if (setup) setup(wrapper, plain);

    range.insertNode(wrapper);
    const nextRange = narrowRangeToNodeContents(wrapper);
    emitMarkdownFromDom();
    selectRange(nextRange);
  };

  const handleQuote = () => {
    setFormatMenuOpen(false);
    const root = editorRef.current;
    let range = getSelectionRangeInEditor();
    if (!root || !range || range.collapsed) return;

    beginProgrammaticSelectionUpdate();

    // Mono exclusivity: remove Mono if selected text was Mono
    range = stripFormattingFromRange(range, root, isMonoEl);

    const existingQuote = findClosestAncestor(range.commonAncestorContainer, root, isQuoteEl);
    if (existingQuote) {
      const nextRange = splitAncestorAroundRange(range, existingQuote, root, isQuoteEl);
      emitMarkdownFromDom();
      selectRange(nextRange);
      return;
    }

    const fragment = range.extractContents();
    removeMatchingDescendants(fragment, isMonoEl);
    removeMatchingDescendants(fragment, isQuoteEl);
    const plain = fragmentToPlainText(fragment.cloneNode(true) as DocumentFragment);
    if (!plain) return;

    const blockquote = document.createElement('blockquote');
    blockquote.appendChild(fragment);

    range.insertNode(blockquote);
    const nextRange = narrowRangeToNodeContents(blockquote);
    emitMarkdownFromDom();
    selectRange(nextRange);
  };

  const handleCut = async () => {
    const range = getSelectionRangeInEditor();
    if (!range || range.collapsed) return;
    beginProgrammaticSelectionUpdate();
    const selectedText = fragmentToPlainText(range.cloneContents());
    const copied = await copyTextToClipboard(selectedText);
    range.deleteContents();
    range.collapse(true);
    savedRangeRef.current = null;
    setHasSelection(false);
    setActiveFormats(EMPTY_ACTIVE_FORMATS);
    emitMarkdownFromDom();
    if (editorRef.current && document.activeElement !== editorRef.current) {
      editorRef.current.focus({ preventScroll: true });
    }
    const sel = window.getSelection();
    if (sel) {
      sel.removeAllRanges();
      sel.addRange(range);
    }
    if (copied) showFeedback('Cut');
  };

  const handleCopy = async () => {
    const range = getSelectionRangeInEditor();
    if (!range || range.collapsed) return;
    const selectedText = fragmentToPlainText(range.cloneContents());
    if (!selectedText) return;
    const copied = await copyTextToClipboard(selectedText);
    showFeedback(copied ? 'Copied' : 'Copy unavailable');
  };

  const handlePaste = async () => {
    const range = getSelectionRangeInEditor();
    if (!range) return;
    try {
      if (!navigator.clipboard || typeof navigator.clipboard.readText !== 'function') {
        showFeedback('Use Ctrl+V or long-press to paste', 2200);
        return;
      }
      const pasted = await navigator.clipboard.readText();
      if (!pasted) {
        showFeedback('Clipboard is empty');
        return;
      }
      beginProgrammaticSelectionUpdate();
      range.deleteContents();
      const plainFrag = buildPlainFragment(pasted);
      const lastInserted = plainFrag.lastChild;
      range.insertNode(plainFrag);
      if (lastInserted) {
        const after = document.createRange();
        after.setStartAfter(lastInserted);
        after.collapse(true);
        selectRange(after);
      }
      setHasSelection(false);
      emitMarkdownFromDom();
    } catch {
      showFeedback('Use Ctrl+V or long-press to paste', 2200);
    }
  };

  const handleSelectAll = () => {
    setFormatMenuOpen(false);
    const el = editorRef.current;
    if (!el || !el.textContent) return;
    const range = narrowRangeToNodeContents(el);
    selectRange(range);
  };

  const handleSpoiler = () => {
    applyInlineFormat('span', isSpoilerEl, (el) => {
      el.setAttribute('data-spoiler', 'true');
      el.className = 'cb-spoiler-grain-preview';
    });
  };

  const handleBold = () => {
    applyInlineFormat('strong', isBoldEl);
  };

  const handleItalic = () => {
    applyInlineFormat('em', isItalicEl);
  };

  /**
   * Mono is strictly standalone:
   * - If already Mono, clicking Mono toggles it off.
   * - Otherwise, strips ALL other formatting (bold, italic, underline, strike, spoiler, quote, link)
   *   from the selection and turns it into pure Mono.
   */
  const handleMono = () => {
    setFormatMenuOpen(false);
    const root = editorRef.current;
    let range = getSelectionRangeInEditor();
    if (!root || !range || range.collapsed) return;

    beginProgrammaticSelectionUpdate();

    const existingMono = findClosestAncestor(range.commonAncestorContainer, root, isMonoEl);
    if (existingMono) {
      const nextRange = splitAncestorAroundRange(range, existingMono, root, isMonoEl);
      emitMarkdownFromDom();
      selectRange(nextRange);
      return;
    }

    // Remove any non-mono formatting enclosing or inside the selection
    range = stripFormattingFromRange(range, root, isNonMonoFormatEl);
    const fragment = range.extractContents();
    const plain = fragmentToPlainText(fragment);
    if (!plain) return;

    const code = document.createElement('code');
    if (plain.includes('\n')) {
      code.setAttribute('data-codeblock', 'true');
    }
    code.appendChild(buildPlainFragment(plain));
    range.insertNode(code);

    const nextRange = narrowRangeToNodeContents(code);
    emitMarkdownFromDom();
    selectRange(nextRange);
  };

  const handleStrikethrough = () => {
    applyInlineFormat('s', isStrikeEl);
  };

  const handleUnderline = () => {
    applyInlineFormat('u', isUnderlineEl);
  };

  const handleRegular = () => {
    setFormatMenuOpen(false);
    const root = editorRef.current;
    let range = getSelectionRangeInEditor();
    if (!root || !range || range.collapsed) return;

    beginProgrammaticSelectionUpdate();

    const outerFmt = findOutermostAncestor(range.commonAncestorContainer, root, isAnyFormatEl);
    if (outerFmt) {
      range = stripFormattingFromRange(range, root, isAnyFormatEl);
      const fragment = range.extractContents();
      const plainText = fragmentToPlainText(fragment);
      const plainFrag = buildPlainFragment(plainText);
      const first = plainFrag.firstChild;
      const last = plainFrag.lastChild;
      range.insertNode(plainFrag);
      emitMarkdownFromDom();
      if (first && last) {
        const nextRange = document.createRange();
        nextRange.setStartBefore(first);
        nextRange.setEndAfter(last);
        selectRange(nextRange);
      }
      return;
    }

    const plainText = fragmentToPlainText(range.cloneContents());
    range.deleteContents();
    const frag = buildPlainFragment(plainText);
    const first = frag.firstChild;
    const last = frag.lastChild;
    range.insertNode(frag);
    emitMarkdownFromDom();
    if (first && last) {
      const nextRange = document.createRange();
      nextRange.setStartBefore(first);
      nextRange.setEndAfter(last);
      selectRange(nextRange);
    }
  };

  const handleOpenLinkModal = () => {
    const range = getSelectionRangeInEditor();
    if (!range || range.collapsed) return;
    savedLinkRangeRef.current = range.cloneRange();
    setLinkUrl('');
    setLinkError(null);
    setFormatMenuOpen(false);
    setLinkModalOpen(true);
  };

  const handleCloseLinkModal = () => {
    setLinkModalOpen(false);
    setLinkError(null);
    const saved = savedLinkRangeRef.current;
    requestAnimationFrame(() => {
      if (saved && editorRef.current?.contains(saved.commonAncestorContainer)) {
        selectRange(saved);
      } else {
        editorRef.current?.focus();
      }
    });
  };

  const handleApplyLink = (e?: React.FormEvent) => {
    if (e) {
      e.preventDefault();
      e.stopPropagation();
    }
    const safeUrl = normalizeUserUrl(linkUrl);
    if (!safeUrl) {
      setLinkError('Enter a valid URL');
      return;
    }
    const root = editorRef.current;
    let saved = savedLinkRangeRef.current;
    setLinkModalOpen(false);
    setLinkError(null);

    if (!root || !saved || !root.contains(saved.commonAncestorContainer)) return;

    beginProgrammaticSelectionUpdate();

    // Mono exclusivity: if selection was Mono, remove Mono before turning into a link
    saved = stripFormattingFromRange(saved, root, isMonoEl);

    const existingLink = findClosestAncestor(saved.commonAncestorContainer, root, isLinkEl);
    if (existingLink) {
      existingLink.setAttribute('href', safeUrl);
      existingLink.setAttribute('data-link-url', safeUrl);
      const nextRange = narrowRangeToNodeContents(existingLink);
      emitMarkdownFromDom();
      requestAnimationFrame(() => selectRange(nextRange));
      return;
    }

    const fragment = saved.extractContents();
    removeMatchingDescendants(fragment, isMonoEl);
    removeMatchingDescendants(fragment, isLinkEl);
    const anchor = document.createElement('a');
    anchor.setAttribute('href', safeUrl);
    anchor.setAttribute('data-link-url', safeUrl);
    anchor.appendChild(fragment);
    saved.insertNode(anchor);

    const after = document.createRange();
    after.setStartAfter(anchor);
    after.collapse(true);
    emitMarkdownFromDom();
    requestAnimationFrame(() => {
      setHasSelection(false);
      setActiveFormats(EMPTY_ACTIVE_FORMATS);
      selectRange(after);
    });
  };

  const handleEditorPaste = (e: React.ClipboardEvent<HTMLDivElement>) => {
    e.preventDefault();
    const text = e.clipboardData.getData('text/plain');
    if (!text) return;
    const range = getLiveRangeInEditor() || getSelectionRangeInEditor();
    if (!range) return;
    beginProgrammaticSelectionUpdate();
    savedRangeRef.current = null;
    range.deleteContents();
    const plainFrag = buildPlainFragment(text);
    const lastInserted = plainFrag.lastChild;
    range.insertNode(plainFrag);
    if (lastInserted) {
      const after = document.createRange();
      after.setStartAfter(lastInserted);
      after.collapse(true);
      selectRange(after);
    }
    setHasSelection(false);
    emitMarkdownFromDom();
  };

  const insertNewLineAtCaret = () => {
    const el = editorRef.current;
    const range = getLiveRangeInEditor();
    if (!el || !range) return;

    beginProgrammaticSelectionUpdate();
    savedRangeRef.current = null;
    setHasSelection(false);
    setActiveFormats(EMPTY_ACTIVE_FORMATS);

    if (!range.collapsed) {
      range.deleteContents();
    }

    const br = document.createElement('br');
    range.insertNode(br);

    // Remove zero-length text nodes created by splitting at the end of a Text node
    let nextSib = br.nextSibling;
    while (nextSib && nextSib.nodeType === Node.TEXT_NODE && (nextSib.textContent || '') === '') {
      const emptyNode = nextSib;
      nextSib = nextSib.nextSibling;
      emptyNode.parentNode?.removeChild(emptyNode);
    }

    const hasMeaningfulAfter = (() => {
      let cur = br.nextSibling;
      while (cur) {
        if (cur.nodeType === Node.ELEMENT_NODE) return true;
        if (cur.nodeType === Node.TEXT_NODE && (cur.textContent || '').replace(/\u200B/g, '').length > 0) {
          return true;
        }
        cur = cur.nextSibling;
      }
      return false;
    })();

    const after = document.createRange();
    if (!hasMeaningfulAfter) {
      let zwsp = br.nextSibling;
      if (!zwsp || zwsp.nodeType !== Node.TEXT_NODE || zwsp.textContent !== '\u200B') {
        zwsp = document.createTextNode('\u200B');
        br.parentNode?.insertBefore(zwsp, br.nextSibling);
      }
      after.setStart(zwsp, 1);
      after.collapse(true);
    } else {
      after.setStartAfter(br);
      after.collapse(true);
    }

    const sel = window.getSelection();
    if (sel) {
      sel.removeAllRanges();
      sel.addRange(after);
    }
    emitMarkdownFromDom();
  };

  const handleEditorKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (e.key === 'Enter' && !e.ctrlKey && !e.metaKey && !e.altKey) {
      e.preventDefault();
      lastEnterHandledAtRef.current = Date.now();
      insertNewLineAtCaret();
      return;
    }

    if (e.key === 'Backspace') {
      const el = editorRef.current;
      const range = getLiveRangeInEditor();
      if (el && range && range.collapsed) {
        const quoteAncestor = findClosestAncestor(range.commonAncestorContainer, el, isQuoteEl);
        if (quoteAncestor && serializePlainNodes(quoteAncestor).replace(/\n/g, '') === '') {
          e.preventDefault();
          const parent = quoteAncestor.parentNode;
          if (parent) {
            const caret = document.createRange();
            caret.setStartBefore(quoteAncestor);
            caret.collapse(true);
            parent.removeChild(quoteAncestor);
            const sel = window.getSelection();
            if (sel) {
              sel.removeAllRanges();
              sel.addRange(caret);
            }
            emitMarkdownFromDom();
          }
        }
      }
    }
  };

  const handleEditorBeforeInput = (e: React.FormEvent<HTMLDivElement>) => {
    const inputType = (e.nativeEvent as InputEvent | undefined)?.inputType;
    if (inputType === 'insertParagraph' || inputType === 'insertLineBreak') {
      e.preventDefault();
      if (Date.now() - lastEnterHandledAtRef.current < 40) return;
      lastEnterHandledAtRef.current = Date.now();
      insertNewLineAtCaret();
    }
  };

  const formatMenuItems: Array<{
    key: string;
    label: string;
    labelClassName?: string;
    active?: boolean;
    onClick: () => void;
  }> = [
    {
      key: 'spoiler',
      label: 'Spoiler',
      active: activeFormats.spoiler,
      onClick: handleSpoiler,
    },
    { key: 'select-all', label: 'Select all', onClick: handleSelectAll },
    {
      key: 'bold',
      label: 'Bold',
      labelClassName: 'font-bold',
      active: activeFormats.bold,
      onClick: handleBold,
    },
    {
      key: 'italic',
      label: 'Italic',
      labelClassName: 'italic',
      active: activeFormats.italic,
      onClick: handleItalic,
    },
    {
      key: 'mono',
      label: 'Mono',
      labelClassName: 'font-mono text-[13.5px]',
      active: activeFormats.mono,
      onClick: handleMono,
    },
    {
      key: 'strikethrough',
      label: 'Strikethrough',
      labelClassName: 'line-through',
      active: activeFormats.strikethrough,
      onClick: handleStrikethrough,
    },
    {
      key: 'underline',
      label: 'Underline',
      labelClassName: 'underline underline-offset-2',
      active: activeFormats.underline,
      onClick: handleUnderline,
    },
    { key: 'create-link', label: 'Create link', onClick: handleOpenLinkModal },
    { key: 'regular', label: 'Regular', onClick: handleRegular },
  ];

  const barButtonClass =
    'px-1.5 sm:px-2.5 h-[30px] sm:h-[32px] rounded-full text-[11.5px] sm:text-[12.5px] font-medium text-slate-700 dark:text-slate-200 hover:bg-black/[0.06] dark:hover:bg-white/[0.1] active:scale-95 transition-all whitespace-nowrap';

  return (
    <form
      ref={formRef}
      onSubmit={onSubmit}
      onFocusCapture={handleFocusCapture}
      onBlurCapture={handleBlurCapture}
      className={`relative z-20 shrink-0 px-2.5 sm:px-3.5 py-2 bg-[#F7F7F8]/95 dark:bg-slate-900/95 backdrop-blur-xl ${
        noTopBorder ? '' : 'border-t border-black/[0.08] dark:border-white/[0.08]'
      } flex items-end gap-1.5 sm:gap-2`}
    >
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        multiple
        tabIndex={-1}
        aria-hidden="true"
        className="sr-only"
        onChange={(e) => {
          const picked = e.target.files ? Array.from(e.target.files) : [];
          e.target.value = '';
          if (picked.length > 0) onAttachFiles(picked);
        }}
      />

      {/* Floating row above composer: 2 circular balls (left) + Telegram text editing bar (right) */}
      <div
        ref={trayRef}
        aria-hidden={!isExpanded}
        className={`absolute left-2.5 right-2.5 sm:left-3.5 sm:right-3.5 bottom-full mb-2.5 flex items-center justify-between gap-2 z-30 origin-bottom transition-all duration-200 ease-out ${
          isExpanded
            ? 'opacity-100 translate-y-0 scale-100 pointer-events-auto'
            : 'opacity-0 translate-y-3 scale-95 pointer-events-none'
        }`}
      >
        <div className="flex items-center gap-1.5 sm:gap-2.5 shrink-0">
          <button
            type="button"
            tabIndex={isExpanded ? 0 : -1}
            onMouseDown={(e) => e.preventDefault()}
            onClick={openFilePicker}
            title={attachTitle}
            aria-label={attachTitle}
            className="w-[38px] h-[38px] sm:w-[42px] sm:h-[42px] rounded-full flex items-center justify-center bg-white/95 dark:bg-slate-800/95 backdrop-blur-xl border border-black/[0.08] dark:border-white/[0.12] shadow-[0_6px_18px_rgba(15,23,42,0.14)] dark:shadow-[0_6px_20px_rgba(0,0,0,0.45)] text-slate-600 dark:text-slate-200 hover:text-[#007AFF] dark:hover:text-[#0A84FF] active:scale-95 transition-all duration-200"
          >
            <Paperclip className="w-[18px] h-[18px] sm:w-[19px] sm:h-[19px] -rotate-45" />
          </button>

          {hasCamera && (
            <button
              type="button"
              tabIndex={isExpanded ? 0 : -1}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => onOpenCamera?.()}
              title="Take Photo with Camera"
              aria-label="Take Photo with Camera"
              className="w-[38px] h-[38px] sm:w-[42px] sm:h-[42px] rounded-full flex items-center justify-center bg-white/95 dark:bg-slate-800/95 backdrop-blur-xl border border-black/[0.08] dark:border-white/[0.12] shadow-[0_6px_18px_rgba(15,23,42,0.14)] dark:shadow-[0_6px_20px_rgba(0,0,0,0.45)] text-slate-600 dark:text-slate-200 hover:text-[#007AFF] dark:hover:text-[#0A84FF] active:scale-95 transition-all duration-200"
            >
              <Camera className="w-[18px] h-[18px] sm:w-[19px] sm:h-[19px]" />
            </button>
          )}
        </div>

        {/* Telegram-style text editing bar: appears only when text is selected */}
        <div ref={menuContainerRef} className="relative flex items-center min-w-0">
          {feedbackMsg && (
            <div
              role="status"
              className="absolute bottom-full right-0 mb-2 px-2.5 py-1 rounded-full bg-slate-900/90 dark:bg-slate-100/95 text-white dark:text-slate-900 text-[11px] font-medium whitespace-nowrap shadow-md pointer-events-none z-50"
            >
              {feedbackMsg}
            </div>
          )}

          {formatMenuOpen && showFormattingBar && (
            <div
              role="menu"
              aria-label="Text formatting options"
              className="absolute bottom-full right-0 mb-2 min-w-[180px] max-h-[132px] overflow-y-auto overscroll-contain py-1.5 pr-1 rounded-[16px] bg-white dark:bg-slate-800 border border-black/[0.08] dark:border-white/[0.12] shadow-[0_12px_32px_rgba(15,23,42,0.2)] dark:shadow-[0_12px_34px_rgba(0,0,0,0.55)] z-40"
            >
              {formatMenuItems.map((item) => (
                <button
                  key={item.key}
                  type="button"
                  role="menuitem"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={item.onClick}
                  className={`w-full h-[40px] shrink-0 text-left px-4 text-[14px] transition-colors flex items-center justify-between gap-3 ${
                    item.active
                      ? 'text-[#007AFF] dark:text-[#0A84FF] bg-[#007AFF]/[0.07] dark:bg-[#0A84FF]/[0.12]'
                      : 'text-slate-800 dark:text-slate-100 hover:bg-black/[0.05] dark:hover:bg-white/[0.08] active:bg-black/[0.08] dark:active:bg-white/[0.12]'
                  }`}
                >
                  <span className={item.labelClassName}>{item.label}</span>
                  {item.active && <Check className="w-3.5 h-3.5 shrink-0 stroke-[2.5]" />}
                </button>
              ))}
            </div>
          )}

          <div
            aria-hidden={!showFormattingBar}
            className={`flex items-center gap-0.5 px-1 sm:px-1.5 h-[38px] sm:h-[42px] rounded-full bg-white/95 dark:bg-slate-800/95 backdrop-blur-xl border border-black/[0.08] dark:border-white/[0.12] shadow-[0_6px_18px_rgba(15,23,42,0.14)] dark:shadow-[0_6px_20px_rgba(0,0,0,0.45)] overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden origin-right transition-all duration-150 ease-out ${
              showFormattingBar
                ? 'opacity-100 translate-y-0 scale-100 pointer-events-auto'
                : 'opacity-0 translate-y-2 scale-95 pointer-events-none'
            }`}
          >
            <button
              type="button"
              tabIndex={showFormattingBar ? 0 : -1}
              onMouseDown={(e) => e.preventDefault()}
              onClick={handleCut}
              className={barButtonClass}
            >
              Cut
            </button>
            <button
              type="button"
              tabIndex={showFormattingBar ? 0 : -1}
              onMouseDown={(e) => e.preventDefault()}
              onClick={handleCopy}
              className={barButtonClass}
            >
              Copy
            </button>
            <button
              type="button"
              tabIndex={showFormattingBar ? 0 : -1}
              onMouseDown={(e) => e.preventDefault()}
              onClick={handlePaste}
              className={barButtonClass}
            >
              Paste
            </button>
            <button
              type="button"
              tabIndex={showFormattingBar ? 0 : -1}
              onMouseDown={(e) => e.preventDefault()}
              onClick={handleQuote}
              className={`${barButtonClass} ${
                activeFormats.quote ? '!text-[#007AFF] dark:!text-[#0A84FF]' : ''
              }`}
            >
              Quote
            </button>
            <span className="w-px h-4 bg-black/[0.1] dark:bg-white/[0.14] mx-0.5 shrink-0" />
            <button
              type="button"
              tabIndex={showFormattingBar ? 0 : -1}
              aria-label="More formatting options"
              aria-haspopup="menu"
              aria-expanded={formatMenuOpen}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => {
                const el = editorRef.current;
                const active = getSelectionRangeInEditor();
                if (el && active) {
                  setActiveFormats(getActiveFormatsAtRange(active, el));
                }
                setFormatMenuOpen((prev) => !prev);
              }}
              className={`w-[28px] h-[28px] sm:w-[32px] sm:h-[32px] rounded-full flex items-center justify-center shrink-0 transition-colors ${
                formatMenuOpen
                  ? 'bg-[#007AFF]/12 text-[#007AFF] dark:bg-[#0A84FF]/20 dark:text-[#0A84FF]'
                  : 'text-slate-600 dark:text-slate-200 hover:bg-black/[0.06] dark:hover:bg-white/[0.1]'
              }`}
            >
              <MoreVertical className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>

      {/* Full-screen centered Create Link modal (portaled to document.body) */}
      {linkModalOpen &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            className="fixed inset-0 z-[9999] flex items-center justify-center bg-black/45 backdrop-blur-[2px] p-4"
            onClick={handleCloseLinkModal}
          >
            <div
              role="dialog"
              aria-modal="true"
              aria-label="Create link"
              className="w-full max-w-[300px] rounded-2xl bg-white dark:bg-slate-800 border border-black/[0.08] dark:border-white/[0.12] shadow-2xl p-4 space-y-3"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center gap-2 text-slate-900 dark:text-slate-100">
                <Link2 className="w-4 h-4 text-[#007AFF] dark:text-[#0A84FF]" />
                <h3 className="text-sm font-semibold">Create link</h3>
              </div>

              <div>
                <input
                  ref={linkUrlInputRef}
                  type="url"
                  value={linkUrl}
                  onChange={(e) => {
                    setLinkUrl(e.target.value);
                    if (linkError) setLinkError(null);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      handleApplyLink();
                    } else if (e.key === 'Escape') {
                      e.preventDefault();
                      handleCloseLinkModal();
                    }
                  }}
                  placeholder="https://example.com"
                  aria-label="Link URL"
                  className="w-full rounded-xl bg-slate-100 dark:bg-slate-900 border border-black/[0.08] dark:border-white/[0.1] px-3 py-2.5 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:border-[#007AFF] dark:focus:border-[#0A84FF]"
                />
                {linkError && <p className="mt-1.5 text-[11px] text-rose-500">{linkError}</p>}
              </div>

              <div className="flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={handleCloseLinkModal}
                  className="px-3 py-1.5 rounded-full text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-black/[0.05] dark:hover:bg-white/[0.08] transition-colors"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={() => handleApplyLink()}
                  className="px-4 py-1.5 rounded-full text-xs font-semibold bg-[#007AFF] hover:bg-[#0069DB] dark:bg-[#0A84FF] dark:hover:bg-[#1E8EFF] text-white transition-colors"
                >
                  Apply
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}

      {/* Inline action icons (collapse when message box expands) */}
      <div
        aria-hidden={isExpanded}
        className={`flex items-center gap-1.5 sm:gap-2 shrink-0 overflow-hidden transition-all duration-200 ease-out origin-left ${
          isExpanded
            ? 'w-0 opacity-0 scale-75 -mr-1.5 sm:-mr-2 pointer-events-none'
            : hasCamera
              ? 'w-[82px] sm:w-[88px] opacity-100 scale-100'
              : 'w-[38px] sm:w-[40px] opacity-100 scale-100'
        }`}
      >
        <button
          type="button"
          tabIndex={isExpanded ? -1 : 0}
          onClick={openFilePicker}
          title={attachTitle}
          aria-label={attachTitle}
          className="w-[38px] h-[38px] sm:w-[40px] sm:h-[40px] rounded-full flex items-center justify-center text-slate-500 dark:text-slate-400 hover:text-[#007AFF] dark:hover:text-[#0A84FF] hover:bg-black/[0.05] dark:hover:bg-white/[0.08] cursor-pointer shrink-0 transition-colors"
        >
          <Paperclip className="w-[20px] h-[20px] -rotate-45" />
        </button>

        {hasCamera && (
          <button
            type="button"
            tabIndex={isExpanded ? -1 : 0}
            onClick={() => onOpenCamera?.()}
            title="Take Photo with Camera"
            aria-label="Take Photo with Camera"
            className="w-[38px] h-[38px] sm:w-[40px] sm:h-[40px] rounded-full flex items-center justify-center text-slate-500 dark:text-slate-400 hover:text-[#007AFF] dark:hover:text-[#0A84FF] hover:bg-black/[0.05] dark:hover:bg-white/[0.08] shrink-0 transition-colors"
          >
            <Camera className="w-[20px] h-[20px]" />
          </button>
        )}
      </div>

      <div className={`flex-1 min-w-0 min-h-[40px] rounded-[20px] bg-white dark:bg-slate-800/95 border border-black/[0.1] dark:border-white/[0.1] shadow-[0_1px_2px_rgba(0,0,0,0.03)] focus-within:border-[#007AFF]/55 dark:focus-within:border-[#0A84FF]/60 flex items-center gap-1.5 transition-all duration-200 ${leftSlot ? 'pl-2 pr-3.5 py-[6px]' : 'px-3.5 py-[8px]'}`}>
        {leftSlot && <div className="shrink-0 flex items-center gap-1 pl-0.5">{leftSlot}</div>}
        <div
          ref={setCombinedEditorRef}
          contentEditable
          suppressContentEditableWarning
          role="textbox"
          aria-multiline="true"
          aria-label={placeholder}
          data-placeholder={placeholder}
          onInput={() => {
            emitMarkdownFromDom();
            syncSelection();
          }}
          onBeforeInput={handleEditorBeforeInput}
          onPaste={handleEditorPaste}
          onKeyDown={handleEditorKeyDown}
          onKeyUp={syncSelection}
          onMouseUp={syncSelection}
          onTouchEnd={syncSelection}
          onFocus={syncSelection}
          onClick={(e) => {
            const target = e.target as HTMLElement | null;
            if (target?.closest('a')) {
              e.preventDefault();
            }
          }}
          className="cb-rich-editor w-full min-h-[22px] max-h-32 overflow-y-auto bg-transparent text-[15px] sm:text-sm text-slate-900 dark:text-slate-100 focus:outline-none whitespace-pre-wrap break-words leading-[22px]"
        />
      </div>

      <button
        type="submit"
        disabled={!canSend || disabled}
        aria-label={isEditing ? 'Save message' : 'Send message'}
        className={`w-[40px] h-[40px] rounded-full shrink-0 flex items-center justify-center transition-all ${
          canSend && !disabled
            ? 'bg-[#007AFF] hover:bg-[#0069DB] dark:bg-[#0A84FF] dark:hover:bg-[#1E8EFF] text-white shadow-sm shadow-[#007AFF]/25 active:scale-95'
            : 'bg-slate-200/80 dark:bg-slate-800 text-slate-400 dark:text-slate-500 cursor-not-allowed'
        }`}
      >
        {isEditing ? (
          <Check className="w-[19px] h-[19px] stroke-[2.5]" />
        ) : (
          <ArrowUp className="w-[19px] h-[19px] stroke-[2.5]" />
        )}
      </button>
    </form>
  );
}
