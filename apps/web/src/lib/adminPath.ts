function normalizeAdminPath(value: string | undefined): string {
  const raw = value?.trim();
  if (!raw) return '/admin';

  const withLeadingSlash = raw.startsWith('/') ? raw : `/${raw}`;
  const normalized = withLeadingSlash.replace(/\/+$/, '');

  if (!/^\/[A-Za-z0-9][A-Za-z0-9/_-]*$/.test(normalized)) {
    console.warn(`Invalid VITE_ADMIN_PATH "${value}", falling back to /admin`);
    return '/admin';
  }

  return normalized || '/admin';
}

export const ADMIN_PATH = normalizeAdminPath(import.meta.env.VITE_ADMIN_PATH);

export function adminPath(suffix = ''): string {
  if (!suffix) return ADMIN_PATH;
  return `${ADMIN_PATH}/${suffix.replace(/^\/+/, '')}`;
}

/**
 * Admin API routes are mounted under the same configurable prefix as the
 * admin UI, beneath /api/v1. Existing call sites use the literal /admin
 * prefix, so translate it here in one place.
 */
export function withAdminApiPath(path: string): string {
  if (path === '/admin') return ADMIN_PATH;
  if (path.startsWith('/admin/')) return `${ADMIN_PATH}${path.slice('/admin'.length)}`;
  return path;
}
