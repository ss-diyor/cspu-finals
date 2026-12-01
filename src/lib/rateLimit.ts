const STORAGE_PREFIX = 'cspu_finals_rl_v1_';
const STALE_RESET_MS = 10 * 60 * 1000;

export type ClientRateLimitScope = 'otp_join' | 'live_pin' | 'contact_send';

interface GuardState {
  fails: number;
  lockedUntil: number;
  updatedAt: number;
}

function readGuard(scope: ClientRateLimitScope): GuardState {
  try {
    const raw = window.localStorage.getItem(`${STORAGE_PREFIX}${scope}`);
    if (!raw) return { fails: 0, lockedUntil: 0, updatedAt: 0 };
    const parsed = JSON.parse(raw) as Partial<GuardState>;
    const updatedAt = typeof parsed.updatedAt === 'number' ? parsed.updatedAt : 0;
    const lockedUntil = typeof parsed.lockedUntil === 'number' ? parsed.lockedUntil : 0;
    const now = Date.now();
    // Auto-reset failure streak after 10 minutes of inactivity once any lock has elapsed
    if (updatedAt > 0 && now - updatedAt > STALE_RESET_MS && lockedUntil <= now) {
      return { fails: 0, lockedUntil: 0, updatedAt: 0 };
    }
    return {
      fails: typeof parsed.fails === 'number' ? parsed.fails : 0,
      lockedUntil,
      updatedAt,
    };
  } catch {
    return { fails: 0, lockedUntil: 0, updatedAt: 0 };
  }
}

function writeGuard(scope: ClientRateLimitScope, state: GuardState): void {
  try {
    window.localStorage.setItem(`${STORAGE_PREFIX}${scope}`, JSON.stringify(state));
  } catch {
    // ignore storage quota or private-mode errors
  }
}

/**
 * Extracts retry-after seconds from server exceptions formatted as "RATE_LIMITED:45".
 */
export function parseRateLimitSeconds(err: unknown): number | null {
  const msg = err instanceof Error ? err.message : typeof err === 'string' ? err : '';
  const match = msg.match(/RATE_LIMITED:(\d+)/);
  if (!match) return null;
  const sec = Number(match[1]);
  return Number.isFinite(sec) && sec > 0 ? Math.min(sec, 3600) : null;
}

export function getRateLimitCooldownSec(scope: ClientRateLimitScope): number {
  const { lockedUntil } = readGuard(scope);
  const rem = Math.ceil((lockedUntil - Date.now()) / 1000);
  return rem > 0 ? rem : 0;
}

/**
 * Progressive per-browser cooldown for repeated invalid OTP / PIN guesses.
 * Keeps individual browsers from consuming a shared classroom Wi-Fi IP's allowance.
 */
export function recordRateLimitFailure(scope: ClientRateLimitScope): {
  fails: number;
  cooldownSec: number;
} {
  const prev = readGuard(scope);
  const now = Date.now();
  const fails = prev.fails + 1;
  let cooldownSec = 0;
  if (fails === 5) cooldownSec = 10;
  else if (fails === 6) cooldownSec = 20;
  else if (fails >= 7) cooldownSec = 45;

  const lockedUntil = cooldownSec > 0 ? Math.max(prev.lockedUntil, now + cooldownSec * 1000) : prev.lockedUntil;
  writeGuard(scope, { fails, lockedUntil, updatedAt: now });
  return { fails, cooldownSec };
}

/**
 * Syncs the local cooldown timer when the server returns RATE_LIMITED:<sec>.
 */
export function setRateLimitCooldown(scope: ClientRateLimitScope, seconds: number): void {
  if (!Number.isFinite(seconds) || seconds <= 0) return;
  const prev = readGuard(scope);
  const now = Date.now();
  const lockedUntil = Math.max(prev.lockedUntil, now + Math.round(seconds) * 1000);
  writeGuard(scope, { fails: prev.fails, lockedUntil, updatedAt: now });
}

export function resetRateLimitGuard(scope: ClientRateLimitScope): void {
  try {
    window.localStorage.removeItem(`${STORAGE_PREFIX}${scope}`);
  } catch {
    // ignore
  }
}
