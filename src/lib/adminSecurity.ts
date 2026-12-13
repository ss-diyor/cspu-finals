const EPHEMERAL_MODE_KEY = 'cspu_finals_admin_ephemeral';
const LOCKOUT_STORAGE_KEY = 'cspu_finals_admin_login_guard_v1';

/**
 * Normalizes a secret admin path from VITE_ADMIN_PATH (e.g. "ustoz-panel-94k7" becomes "/ustoz-panel-94k7").
 * Falls back to "/admin" when VITE_ADMIN_PATH is not configured yet so the owner is never locked out.
 */
function normalizeAdminPath(raw: string | undefined): string {
  const trimmed = (raw ?? '').trim().replace(/^\/+|\/+$/g, '');
  if (!trimmed) return '/admin';
  return `/${trimmed}`;
}

const configuredRawPath = (import.meta.env.VITE_ADMIN_PATH as string | undefined) ?? '';

export const ADMIN_PORTAL_PATH = normalizeAdminPath(configuredRawPath);
export const HAS_CUSTOM_ADMIN_PATH = ADMIN_PORTAL_PATH.toLowerCase() !== '/admin';

const parsedIdleMin = Number(import.meta.env.VITE_ADMIN_IDLE_MINUTES ?? 30);
export const ADMIN_IDLE_MINUTES =
  Number.isFinite(parsedIdleMin) && parsedIdleMin >= 5 && parsedIdleMin <= 480
    ? Math.round(parsedIdleMin)
    : 30;
export const ADMIN_IDLE_TIMEOUT_MS = ADMIN_IDLE_MINUTES * 60 * 1000;

export function isAdminRoutePath(pathname: string): boolean {
  const clean = (pathname.replace(/\/+$/, '') || '/').toLowerCase();
  const target = ADMIN_PORTAL_PATH.replace(/\/+$/, '').toLowerCase();
  return clean === target || clean.startsWith(`${target}/`);
}

export function isDecoyAdminPath(pathname: string): boolean {
  if (!HAS_CUSTOM_ADMIN_PATH) return false;
  const clean = (pathname.replace(/\/+$/, '') || '/').toLowerCase();
  return clean === '/admin' || clean.startsWith('/admin/');
}

/**
 * Classroom / shared computer session mode:
 * When enabled, Supabase Auth tokens are persisted ONLY in sessionStorage and vanish when the tab closes.
 */
export function isEphemeralAdminSession(): boolean {
  try {
    return window.sessionStorage.getItem(EPHEMERAL_MODE_KEY) === '1';
  } catch {
    return false;
  }
}

export function setEphemeralAdminSession(enabled: boolean): void {
  try {
    if (enabled) {
      window.sessionStorage.setItem(EPHEMERAL_MODE_KEY, '1');
      // Remove any persisted Supabase auth keys from localStorage when switching to classroom mode
      for (let i = window.localStorage.length - 1; i >= 0; i--) {
        const key = window.localStorage.key(i);
        if (key && key.startsWith('sb-') && key.endsWith('-auth-token')) {
          window.localStorage.removeItem(key);
        }
      }
    } else {
      window.sessionStorage.removeItem(EPHEMERAL_MODE_KEY);
    }
  } catch {
    // ignore storage errors
  }
}

/**
 * Dynamic storage adapter passed to Supabase Auth so teachers on classroom computers
 * can choose ephemeral (sessionStorage) mode without re-creating the client.
 */
export const adminAuthStorage = {
  getItem(key: string): string | null {
    try {
      if (isEphemeralAdminSession()) {
        return window.sessionStorage.getItem(key);
      }
      return window.sessionStorage.getItem(key) ?? window.localStorage.getItem(key);
    } catch {
      return null;
    }
  },
  setItem(key: string, value: string): void {
    try {
      if (isEphemeralAdminSession()) {
        window.sessionStorage.setItem(key, value);
        window.localStorage.removeItem(key);
      } else {
        window.localStorage.setItem(key, value);
        window.sessionStorage.removeItem(key);
      }
    } catch {
      // ignore storage errors
    }
  },
  removeItem(key: string): void {
    try {
      window.sessionStorage.removeItem(key);
      window.localStorage.removeItem(key);
    } catch {
      // ignore storage errors
    }
  },
};

/**
 * Progressive client-side brute-force cooldown guard for Admin Login.
 */
interface LoginGuardState {
  fails: number;
  lockedUntil: number;
}

function readLoginGuard(): LoginGuardState {
  try {
    const raw = window.localStorage.getItem(LOCKOUT_STORAGE_KEY);
    if (!raw) return { fails: 0, lockedUntil: 0 };
    const parsed = JSON.parse(raw) as Partial<LoginGuardState>;
    return {
      fails: typeof parsed.fails === 'number' ? parsed.fails : 0,
      lockedUntil: typeof parsed.lockedUntil === 'number' ? parsed.lockedUntil : 0,
    };
  } catch {
    return { fails: 0, lockedUntil: 0 };
  }
}

function writeLoginGuard(state: LoginGuardState): void {
  try {
    window.localStorage.setItem(LOCKOUT_STORAGE_KEY, JSON.stringify(state));
  } catch {
    // ignore
  }
}

export function getLoginCooldownRemainingSec(): number {
  const { lockedUntil } = readLoginGuard();
  const rem = Math.ceil((lockedUntil - Date.now()) / 1000);
  return rem > 0 ? rem : 0;
}

export function recordFailedAdminLogin(): { fails: number; cooldownSec: number } {
  const prev = readLoginGuard();
  const fails = prev.fails + 1;
  let cooldownSec = 0;
  if (fails === 4) cooldownSec = 15;
  else if (fails === 5) cooldownSec = 30;
  else if (fails >= 6) cooldownSec = 60;
  const lockedUntil = cooldownSec > 0 ? Date.now() + cooldownSec * 1000 : 0;
  writeLoginGuard({ fails, lockedUntil });
  return { fails, cooldownSec };
}

export function resetAdminLoginGuard(): void {
  try {
    window.localStorage.removeItem(LOCKOUT_STORAGE_KEY);
  } catch {
    // ignore
  }
}

/**
 * Adds or removes <meta name="robots" content="noindex, nofollow"> while on the admin route.
 */
export function setAdminNoIndexMeta(active: boolean): void {
  if (typeof document === 'undefined') return;
  const id = 'cspu-admin-noindex-meta';
  const existing = document.getElementById(id);
  if (active) {
    if (!existing) {
      const meta = document.createElement('meta');
      meta.id = id;
      meta.name = 'robots';
      meta.content = 'noindex, nofollow, noarchive';
      document.head.appendChild(meta);
    }
  } else if (existing) {
    existing.remove();
  }
}

// ============================================================================
// Fast Security Gates Client Helpers (S1 Trusted Device, S4 Gate, S5 Session)
// ============================================================================
const TRUSTED_DEVICE_TOKEN_KEY = 'cspu_finals_trusted_device_token_v1';
const TRUSTED_DEVICE_ID_KEY = 'cspu_finals_trusted_device_id_v1';
const GATE_PASSED_SESSION_KEY = 'cspu_finals_access_gate_passed_v1';
const DISCORD_APPROVED_SESSION_KEY = 'cspu_finals_discord_approved_uid_v1';

export function readTrustedDeviceToken(): string {
  try {
    return window.localStorage.getItem(TRUSTED_DEVICE_TOKEN_KEY) ?? '';
  } catch {
    return '';
  }
}

export function readTrustedDeviceId(): string | null {
  try {
    return window.localStorage.getItem(TRUSTED_DEVICE_ID_KEY) || null;
  } catch {
    return null;
  }
}

export function writeTrustedDeviceToken(token: string, deviceId?: string | null): void {
  try {
    window.localStorage.setItem(TRUSTED_DEVICE_TOKEN_KEY, token);
    if (deviceId) {
      window.localStorage.setItem(TRUSTED_DEVICE_ID_KEY, deviceId);
    }
  } catch {
    // ignore
  }
}

export function clearTrustedDeviceToken(): void {
  try {
    window.localStorage.removeItem(TRUSTED_DEVICE_TOKEN_KEY);
    window.localStorage.removeItem(TRUSTED_DEVICE_ID_KEY);
  } catch {
    // ignore
  }
}

export function hasPassedAccessGateInSession(): boolean {
  try {
    return window.sessionStorage.getItem(GATE_PASSED_SESSION_KEY) === '1';
  } catch {
    return false;
  }
}

export function markAccessGatePassedInSession(): void {
  try {
    window.sessionStorage.setItem(GATE_PASSED_SESSION_KEY, '1');
  } catch {
    // ignore
  }
}

/**
 * Reads an optional `?key=...` bookmark parameter from the current URL and
 * immediately strips it from the address bar so the key is never left visible.
 */
export function consumeBookmarkGateKeyFromUrl(): string | null {
  if (typeof window === 'undefined') return null;
  try {
    const url = new URL(window.location.href);
    const key = url.searchParams.get('key')?.trim() ?? '';
    if (!key) return null;
    url.searchParams.delete('key');
    const cleanUrl = `${url.pathname}${url.search}${url.hash}`;
    window.history.replaceState({}, '', cleanUrl);
    return key;
  } catch {
    return null;
  }
}

export function isDiscordApprovalPassedInSession(userId: string): boolean {
  try {
    return window.sessionStorage.getItem(DISCORD_APPROVED_SESSION_KEY) === userId;
  } catch {
    return false;
  }
}

export function markDiscordApprovalPassedInSession(userId: string): void {
  try {
    window.sessionStorage.setItem(DISCORD_APPROVED_SESSION_KEY, userId);
  } catch {
    // ignore
  }
}

export function clearDiscordApprovalPassedInSession(): void {
  try {
    window.sessionStorage.removeItem(DISCORD_APPROVED_SESSION_KEY);
  } catch {
    // ignore
  }
}

export function buildAdminGateBookmarkUrl(rawKey: string): string {
  const origin =
    typeof window !== 'undefined' && /^https?:\/\//i.test(window.location.origin)
      ? window.location.origin.replace(/\/+$/, '')
      : 'https://cspu-finals.vercel.app';
  const cleanKey = rawKey.trim();
  if (!cleanKey) return `${origin}${ADMIN_PORTAL_PATH}`;
  return `${origin}${ADMIN_PORTAL_PATH}?key=${encodeURIComponent(cleanKey)}`;
}

const OAUTH_DENIED_FLASH_KEY = 'cspu_finals_admin_oauth_denied_v1';

/**
 * Public Google OAuth Web Client ID for Google Identity Services (`signInWithIdToken`).
 * When set, Google sign-in opens directly under the site's own domain (e.g. cspu.diyorsultanov.uz)
 * instead of showing the Supabase callback domain.
 */
export const GOOGLE_OAUTH_CLIENT_ID = (
  (import.meta.env.VITE_GOOGLE_CLIENT_ID as string | undefined) ?? ''
).trim();

export function buildAdminOAuthRedirectUrl(): string {
  const origin =
    typeof window !== 'undefined' && /^https?:\/\//i.test(window.location.origin)
      ? window.location.origin.replace(/\/+$/, '')
      : 'https://cspu-finals.vercel.app';
  return `${origin}${ADMIN_PORTAL_PATH}`;
}

export function setAdminOAuthDeniedFlash(): void {
  try {
    window.sessionStorage.setItem(OAUTH_DENIED_FLASH_KEY, '1');
  } catch {
    // ignore
  }
}

export function consumeAdminOAuthDeniedFlash(): boolean {
  try {
    const val = window.sessionStorage.getItem(OAUTH_DENIED_FLASH_KEY);
    if (val === '1') {
      window.sessionStorage.removeItem(OAUTH_DENIED_FLASH_KEY);
      return true;
    }
  } catch {
    // ignore
  }
  return false;
}
