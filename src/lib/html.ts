import DOMPurify from 'dompurify';

const HTML_ESCAPES: Record<string, string> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
  '`': '&#96;',
};

/** Escapes text for safe interpolation into HTML text or quoted attribute values. */
export function escapeHtml(value: unknown): string {
  return String(value ?? '').replace(/[&<>"'`]/g, ch => HTML_ESCAPES[ch]);
}

/**
 * Wraps a pure function with a small bounded cache. The chart re-renders every card on each
 * update, so repeated sanitising / SVG building for unchanged members is pure waste.
 * The cache is simply emptied when full, so `max` must exceed the largest chart: every render walks all
 * members in order, and a smaller cache would never hit.
 */
export function memoizeBounded<K, V>(fn: (key: K) => V, max = 10_000): (key: K) => V {
  const cache = new Map<K, V>();
  return key => {
    if (cache.has(key)) return cache.get(key) as V;
    const value = fn(key);
    if (cache.size >= max) cache.clear();
    cache.set(key, value);
    return value;
  };
}

const HTML_TAG = /<\/?[a-z][\s\S]*?>/i;

/**
 * Renders user-provided "details" content. HTML is supported but sanitised
 * (scripts, event handlers, iframes, forms and javascript: URLs are stripped).
 * Plain text keeps its line breaks.
 */
export const renderDetails = memoizeBounded(function renderDetails(details: string): string {
  if (!HTML_TAG.test(details)) {
    return `<div style="white-space: pre-line;">${escapeHtml(details)}</div>`;
  }
  return DOMPurify.sanitize(details, {
    FORBID_TAGS: ['style', 'form', 'input', 'button', 'textarea', 'select', 'iframe', 'object', 'embed', 'link', 'meta'],
    FORBID_ATTR: ['id', 'name'],
    // The chart wires its edit/delete actions through data-* attributes; details must not be able to forge them.
    ALLOW_DATA_ATTR: false,
  });
});

const SAFE_DATA_IMAGE = /^data:image\/(png|jpe?g|gif|webp|avif|svg\+xml)[;,]/i;

/** Returns the URL if it is an http(s) or inline image URL, otherwise null. */
export function safeImageUrl(url: string | undefined | null): string | null {
  const value = (url ?? '').trim();
  if (!value) return null;
  if (SAFE_DATA_IMAGE.test(value)) return value;
  try {
    const parsed = new URL(value);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:' ? parsed.href : null;
  } catch {
    return null;
  }
}

const AVATAR_COLORS = ['#2563eb', '#7c3aed', '#db2777', '#059669', '#d97706', '#0891b2', '#4f46e5', '#dc2626'];

export function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  const first = parts[0][0] ?? '';
  const last = parts.length > 1 ? parts[parts.length - 1][0] ?? '' : '';
  return (first + last).toUpperCase();
}

/** Self-contained SVG avatar with the member's initials (no network dependency). */
export const initialsAvatar = memoizeBounded(function initialsAvatar(name: string): string {
  let hash = 0;
  for (let i = 0; i < name.length; i++) hash = (hash * 31 + name.charCodeAt(i)) | 0;
  const color = AVATAR_COLORS[Math.abs(hash) % AVATAR_COLORS.length];
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="96" height="96" viewBox="0 0 96 96"><rect width="96" height="96" fill="${color}"/><text x="50%" y="50%" dy=".35em" text-anchor="middle" font-family="Poppins,Arial,sans-serif" font-size="38" font-weight="600" fill="#fff">${escapeHtml(getInitials(name))}</text></svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
});

/** The image to display for a member: their URL if safe, otherwise an initials avatar. */
export function avatarFor(member: { name: string; imageUrl?: string }): string {
  return safeImageUrl(member.imageUrl) ?? initialsAvatar(member.name);
}
