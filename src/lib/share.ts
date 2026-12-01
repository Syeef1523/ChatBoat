export interface ShareSheetRequest {
  title: string;
  text?: string;
  url: string;
  autoCopied: boolean;
}

type ShareSheetListener = (req: ShareSheetRequest | null) => void;
const shareSheetListeners = new Set<ShareSheetListener>();

export function subscribeShareSheet(listener: ShareSheetListener): () => void {
  shareSheetListeners.add(listener);
  return () => {
    shareSheetListeners.delete(listener);
  };
}

function notifyShareSheet(req: ShareSheetRequest | null): boolean {
  if (shareSheetListeners.size === 0) return false;
  for (const listener of shareSheetListeners) {
    listener(req);
  }
  return true;
}

function copyViaSpanAndClipboardEvent(text: string): boolean {
  if (typeof document === 'undefined' || typeof window === 'undefined') return false;
  let intercepted = false;
  const onCopy = (e: ClipboardEvent) => {
    if (e.clipboardData) {
      e.preventDefault();
      e.clipboardData.setData('text/plain', text);
      intercepted = true;
    }
  };

  document.addEventListener('copy', onCopy, true);
  const span = document.createElement('span');
  span.textContent = text;
  span.style.position = 'fixed';
  span.style.top = '0';
  span.style.left = '0';
  span.style.fontSize = '16px';
  span.style.opacity = '0.01';
  span.style.pointerEvents = 'none';
  span.style.whiteSpace = 'pre';
  span.style.userSelect = 'text';
  (span.style as CSSStyleDeclaration & { webkitUserSelect?: string }).webkitUserSelect = 'text';
  document.body.appendChild(span);

  try {
    const sel = window.getSelection();
    if (!sel) return false;
    const prevRanges: Range[] = [];
    for (let i = 0; i < sel.rangeCount; i += 1) {
      prevRanges.push(sel.getRangeAt(i));
    }
    const range = document.createRange();
    range.selectNodeContents(span);
    sel.removeAllRanges();
    sel.addRange(range);
    const execOk = document.execCommand('copy');
    sel.removeAllRanges();
    for (const r of prevRanges) {
      sel.addRange(r);
    }
    return intercepted && execOk;
  } catch {
    return false;
  } finally {
    document.removeEventListener('copy', onCopy, true);
    span.remove();
  }
}

function copyViaTextareaWithEvent(text: string): boolean {
  if (typeof document === 'undefined') return false;
  let intercepted = false;
  const onCopy = (e: ClipboardEvent) => {
    if (e.clipboardData) {
      e.preventDefault();
      e.clipboardData.setData('text/plain', text);
      intercepted = true;
    }
  };

  document.addEventListener('copy', onCopy, true);
  let textarea: HTMLTextAreaElement | null = null;
  try {
    textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.setAttribute('aria-hidden', 'true');
    textarea.style.position = 'fixed';
    textarea.style.top = '0';
    textarea.style.left = '0';
    textarea.style.width = '2px';
    textarea.style.height = '2px';
    textarea.style.padding = '0';
    textarea.style.border = 'none';
    textarea.style.outline = 'none';
    textarea.style.boxShadow = 'none';
    textarea.style.background = 'transparent';
    textarea.style.color = 'transparent';
    textarea.style.caretColor = 'transparent';
    textarea.style.fontSize = '16px';
    textarea.style.zIndex = '999999';
    document.body.appendChild(textarea);

    const selection = document.getSelection();
    const prevRange = selection && selection.rangeCount > 0 ? selection.getRangeAt(0) : null;

    textarea.focus({ preventScroll: true });
    textarea.select();
    textarea.setSelectionRange(0, text.length);

    const execOk = document.execCommand('copy');

    if (selection && prevRange) {
      selection.removeAllRanges();
      selection.addRange(prevRange);
    }
    return (intercepted && execOk) || execOk;
  } catch {
    return false;
  } finally {
    document.removeEventListener('copy', onCopy, true);
    if (textarea && textarea.parentNode) {
      textarea.parentNode.removeChild(textarea);
    }
  }
}

export function buildShareUrl(routePath: string): string {
  const cleanPath = routePath.startsWith('/') ? routePath : `/${routePath}`;
  if (typeof window === 'undefined') return cleanPath;
  if (window.location.protocol === 'file:' || window.location.hash.startsWith('#/')) {
    const base = window.location.href.split('#')[0];
    return `${base}#${cleanPath}`;
  }
  return `${window.location.origin}${cleanPath}`;
}

export async function copyTextToClipboard(
  text: string,
  _visibleInput?: HTMLInputElement | HTMLTextAreaElement | null
): Promise<boolean> {
  if (!text) return false;

  // Run gesture-bound Range + ClipboardEvent copy synchronously BEFORE any await
  const spanCopied = copyViaSpanAndClipboardEvent(text);
  if (spanCopied) {
    if (typeof window !== 'undefined' && window.isSecureContext && navigator.clipboard?.writeText) {
      navigator.clipboard.writeText(text).catch(() => {});
    }
    return true;
  }

  const textareaCopied = copyViaTextareaWithEvent(text);
  if (textareaCopied) {
    if (typeof window !== 'undefined' && window.isSecureContext && navigator.clipboard?.writeText) {
      navigator.clipboard.writeText(text).catch(() => {});
    }
    return true;
  }

  if (typeof window !== 'undefined' && window.isSecureContext && navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      return false;
    }
  }

  return false;
}

export async function shareOrCopy(options: {
  title: string;
  text?: string;
  url: string;
}): Promise<'shared' | 'copied' | 'modal' | 'cancelled' | 'failed'> {
  const { title, text, url } = options;
  const inIframe = (() => {
    try {
      return typeof window !== 'undefined' && window.self !== window.top;
    } catch {
      return true;
    }
  })();

  if (
    typeof window !== 'undefined' &&
    window.isSecureContext &&
    !inIframe &&
    typeof navigator !== 'undefined' &&
    typeof navigator.share === 'function'
  ) {
    try {
      await navigator.share({ title, text, url });
      return 'shared';
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') {
        return 'cancelled';
      }
    }
  }

  const autoCopied = await copyTextToClipboard(url);
  if (notifyShareSheet({ title, text, url, autoCopied })) {
    return 'modal';
  }
  return autoCopied ? 'copied' : 'failed';
}
