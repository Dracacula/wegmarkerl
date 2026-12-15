/**
 * Returns the URL only if it is a valid http:// or https:// URL; otherwise null.
 * Prevents javascript:, data:, vbscript:, etc. injection in <a href>.
 */
export function safeExternalUrl(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      return parsed.toString();
    }
    return null;
  } catch {
    return null;
  }
}

// eslint-disable-next-line no-control-regex
const CONTROL_OR_BACKSLASH_RE = /[\x00-\x1f\x7f\\]/;

/**
 * Ensures post-login returnUrl is strictly a local relative path (no open redirect).
 * Rejects ASCII control characters, backslashes, and protocol-relative paths.
 */
export function safeReturnUrl(raw: string | null | undefined): string {
  if (!raw) return '/';
  if (CONTROL_OR_BACKSLASH_RE.test(raw)) return '/';
  const trimmed = raw.trim();
  if (!trimmed) return '/';
  const stripped = trimmed.replace(/\s+/g, '');
  if (/^\/(?![/\\])/.test(trimmed) && /^\/(?![/\\])/.test(stripped)) {
    return trimmed;
  }
  return '/';
}
