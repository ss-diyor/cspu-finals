import type { AdminAuditLogEntry } from '../types/quiz';

const LOCAL_AUDIT_KEY = 'cspu_finals_admin_audit_local_v1';
const MAX_LOCAL_ENTRIES = 250;

export function detectDeviceSummary(): {
  userAgentShort: string;
  browser: string;
  os: string;
  viewport: string;
  timezone: string;
  path: string;
} {
  if (typeof navigator === 'undefined') {
    return {
      userAgentShort: 'Unknown',
      browser: 'Unknown',
      os: 'Unknown',
      viewport: '0x0',
      timezone: 'UTC',
      path: '/',
    };
  }
  const ua = navigator.userAgent || '';
  const browser = /Edg\//i.test(ua)
    ? 'Edge'
    : /OPR\/|Opera/i.test(ua)
      ? 'Opera'
      : /Chrome\//i.test(ua)
        ? 'Chrome'
        : /Firefox\//i.test(ua)
          ? 'Firefox'
          : /Safari\//i.test(ua)
            ? 'Safari'
            : 'Browser';

  const os = /iPhone|iPad|iPod/i.test(ua)
    ? 'iOS'
    : /Android/i.test(ua)
      ? 'Android'
      : /Windows/i.test(ua)
        ? 'Windows'
        : /Mac OS X|Macintosh/i.test(ua)
          ? 'macOS'
          : /Linux/i.test(ua)
            ? 'Linux'
            : 'OS';

  const viewport =
    typeof window !== 'undefined' ? `${window.innerWidth}x${window.innerHeight}` : '0x0';
  let timezone = 'UTC';
  try {
    timezone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  } catch {
    // ignore
  }
  const path = typeof window !== 'undefined' ? window.location.pathname : '/';

  return {
    userAgentShort: `${browser} / ${os} (${viewport})`,
    browser,
    os,
    viewport,
    timezone,
    path,
  };
}

export function loadLocalAuditLogs(): AdminAuditLogEntry[] {
  try {
    const raw = localStorage.getItem(LOCAL_AUDIT_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed as AdminAuditLogEntry[];
  } catch {
    return [];
  }
}

export function appendLocalAuditLog(entry: Omit<AdminAuditLogEntry, 'id' | 'created_at'>): AdminAuditLogEntry {
  const full: AdminAuditLogEntry = {
    ...entry,
    id: `local-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    created_at: new Date().toISOString(),
  };
  try {
    const prev = loadLocalAuditLogs();
    const next = [full, ...prev].slice(0, MAX_LOCAL_ENTRIES);
    localStorage.setItem(LOCAL_AUDIT_KEY, JSON.stringify(next));
  } catch {
    // ignore storage quota errors
  }
  return full;
}

function csvEsc(val: string): string {
  const s = String(val ?? '');
  if (/[",\r\n]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
  return s;
}

export function exportAuditLogsCsv(logs: AdminAuditLogEntry[]): void {
  const header = [
    'Timestamp',
    'Category',
    'Action',
    'Outcome',
    'Email',
    'Target',
    'Reason',
    'IP',
    'Device',
  ];
  const rows = logs.map((row) =>
    [
      row.created_at,
      row.category,
      row.action,
      row.outcome,
      row.actor_email ?? '',
      row.target_label ?? row.target_type ?? '',
      row.reason ?? '',
      row.ip_address ?? '',
      row.user_agent ?? '',
    ]
      .map(csvEsc)
      .join(',')
  );
  const blob = new Blob(['\uFEFF' + [header.join(','), ...rows].join('\r\n')], {
    type: 'text/csv;charset=utf-8',
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `cspu-finals-audit-${new Date().toISOString().slice(0, 10)}.csv`;
  a.click();
  URL.revokeObjectURL(url);
}
