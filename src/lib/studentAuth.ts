import type { StudentProfile } from '../types/quiz';

const STUDENT_TOKEN_KEY = 'cspu_finals_student_passport_token_v1';
const STUDENT_PROFILE_KEY = 'cspu_finals_student_passport_profile_v1';
const STUDENT_AUTH_EVENT = 'cspu:student-auth-change';

export function normalizeStudentCodeInput(raw: string): string {
  return raw
    .trim()
    .replace(/\s+/g, '')
    .toUpperCase()
    .replace(/[^A-Z0-9._-]/g, '')
    .slice(0, 32);
}

export function readStudentSessionToken(): string | null {
  try {
    const val = localStorage.getItem(STUDENT_TOKEN_KEY)?.trim() ?? '';
    return val.length >= 16 ? val : null;
  } catch {
    return null;
  }
}

export function readCachedStudentProfile(): StudentProfile | null {
  try {
    const token = readStudentSessionToken();
    if (!token) return null;
    const raw = localStorage.getItem(STUDENT_PROFILE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as StudentProfile;
    if (!parsed || typeof parsed.id !== 'string' || typeof parsed.student_code !== 'string') {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function writeStudentSession(token: string, profile: StudentProfile): void {
  try {
    localStorage.setItem(STUDENT_TOKEN_KEY, token);
    localStorage.setItem(STUDENT_PROFILE_KEY, JSON.stringify(profile));
  } catch {
    // ignore storage errors
  }
  emitStudentAuthChange(profile);
}

export function updateCachedStudentProfile(profile: StudentProfile): void {
  try {
    if (!readStudentSessionToken()) return;
    localStorage.setItem(STUDENT_PROFILE_KEY, JSON.stringify(profile));
  } catch {
    // ignore
  }
  emitStudentAuthChange(profile);
}

export function clearStudentSession(): void {
  try {
    localStorage.removeItem(STUDENT_TOKEN_KEY);
    localStorage.removeItem(STUDENT_PROFILE_KEY);
  } catch {
    // ignore
  }
  emitStudentAuthChange(null);
}

function emitStudentAuthChange(profile: StudentProfile | null): void {
  try {
    window.dispatchEvent(
      new CustomEvent<StudentProfile | null>(STUDENT_AUTH_EVENT, { detail: profile })
    );
  } catch {
    // ignore
  }
}

export function subscribeStudentAuth(
  cb: (profile: StudentProfile | null) => void
): () => void {
  const onCustom = (e: Event) => {
    const ce = e as CustomEvent<StudentProfile | null>;
    cb(ce.detail ?? null);
  };
  const onStorage = (e: StorageEvent) => {
    if (e.key === STUDENT_TOKEN_KEY || e.key === STUDENT_PROFILE_KEY) {
      cb(readCachedStudentProfile());
    }
  };
  window.addEventListener(STUDENT_AUTH_EVENT, onCustom);
  window.addEventListener('storage', onStorage);
  return () => {
    window.removeEventListener(STUDENT_AUTH_EVENT, onCustom);
    window.removeEventListener('storage', onStorage);
  };
}
