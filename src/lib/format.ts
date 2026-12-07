export function formatSecondsClock(totalSeconds: number): string {
  const clamped = Math.max(0, Math.ceil(totalSeconds));
  const mins = Math.floor(clamped / 60);
  const secs = clamped % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function formatDurationMs(ms: number): string {
  if (!Number.isFinite(ms) || ms <= 0) return '0.0 s';
  const seconds = ms / 1000;
  if (seconds < 60) {
    return `${seconds.toFixed(1)} s`;
  }
  const mins = Math.floor(seconds / 60);
  const rem = (seconds % 60).toFixed(1);
  return `${mins}m ${rem}s`;
}

const UZ_MONTHS_SHORT = [
  'yan',
  'fev',
  'mar',
  'apr',
  'may',
  'iyn',
  'iyl',
  'avg',
  'sen',
  'okt',
  'noy',
  'dek',
];

export function formatDateTime(iso: string | null | undefined, locale: string): string {
  if (!iso) return '—';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '—';
  if (locale === 'uz') {
    const day = String(date.getDate()).padStart(2, '0');
    const month = UZ_MONTHS_SHORT[date.getMonth()] ?? '';
    const year = date.getFullYear();
    const hour = String(date.getHours()).padStart(2, '0');
    const min = String(date.getMinutes()).padStart(2, '0');
    return `${day} ${month} ${year}, ${hour}:${min}`;
  }
  const map: Record<string, string> = {
    en: 'en-GB',
    ru: 'ru-RU',
  };
  return new Intl.DateTimeFormat(map[locale] ?? 'en-GB', {
    year: 'numeric',
    month: 'short',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  }).format(date);
}

export function optionLetter(index: number): string {
  return String.fromCharCode(65 + index);
}

export function normalizeOtpInput(raw: string): string {
  return raw.toUpperCase().replace(/[^A-Z0-9-]/g, '');
}
