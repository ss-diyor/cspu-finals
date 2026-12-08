const CERT_VERIFY_BASE_KEY = 'cspu_finals_cert_verify_base_v1';

export function normalizeCertificateSerial(raw: string): string {
  return raw.trim().toUpperCase().replace(/\s+/g, '-').slice(0, 64);
}

export function readStoredVerifyBaseUrl(): string {
  try {
    const saved = localStorage.getItem(CERT_VERIFY_BASE_KEY)?.trim() ?? '';
    if (saved && /^https?:\/\//i.test(saved)) {
      return saved.replace(/\/+$/, '');
    }
  } catch {
    // ignore
  }
  if (typeof window !== 'undefined' && /^https?:\/\//i.test(window.location.origin)) {
    return window.location.origin.replace(/\/+$/, '');
  }
  return 'https://cspu-finals.vercel.app';
}

export function writeStoredVerifyBaseUrl(raw: string): string {
  const cleaned = raw.trim().replace(/\/+$/, '');
  try {
    if (cleaned && /^https?:\/\//i.test(cleaned)) {
      localStorage.setItem(CERT_VERIFY_BASE_KEY, cleaned);
      return cleaned;
    }
    localStorage.removeItem(CERT_VERIFY_BASE_KEY);
  } catch {
    // ignore
  }
  return readStoredVerifyBaseUrl();
}

export function buildCertificateVerifyUrl(serial: string, baseUrl?: string): string {
  const cleanSerial = normalizeCertificateSerial(serial);
  const origin = (baseUrl?.trim() || readStoredVerifyBaseUrl()).replace(/\/+$/, '');
  if (!cleanSerial) return `${origin}/verify`;
  return `${origin}/verify/${encodeURIComponent(cleanSerial)}`;
}
