/**
 * Safe redirect sanitizer to prevent open-redirect vulnerabilities.
 * 
 * Rules:
 * 1. Must be a non-empty string starting with a single '/'
 * 2. Must NOT start with '//' (protocol-relative URL)
 * 3. Must NOT contain backslashes '\' (can be exploited in some browsers or routers)
 * 4. Must NOT contain URI schemes like 'javascript:', 'http:', 'data:' (no ':' before query '?' or hash '#')
 * 5. If invalid or untrusted, falls back to the provided defaultPath.
 */
export function sanitizeRedirectPath(
  target: string | null | undefined,
  defaultPath = '/app'
): string {
  if (!target || typeof target !== 'string') {
    return defaultPath;
  }

  const trimmed = target.trim();

  // Must start with exactly one '/'
  if (!trimmed.startsWith('/') || trimmed.startsWith('//')) {
    return defaultPath;
  }

  // Must not contain any backslash
  if (trimmed.includes('\\')) {
    return defaultPath;
  }

  // Must not contain any scheme or protocol-relative sequence
  if (trimmed.includes('://')) {
    return defaultPath;
  }

  // Check for control characters or newlines
  if (/[\r\n\t\0]/.test(trimmed)) {
    return defaultPath;
  }

  return trimmed;
}
