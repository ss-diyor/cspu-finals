import type { LiveGameAnalytics, OtpCode, SessionStatistics } from '../types/quiz';
import { formatDurationMs } from './format';

function escapeCsvCell(value: string | number | null | undefined): string {
  const str = String(value ?? '');
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function downloadCsvFile(filename: string, rows: Array<Array<string | number | null | undefined>>): void {
  const csvBody = rows.map((row) => row.map(escapeCsvCell).join(',')).join('\r\n');
  // UTF-8 BOM ensures Excel properly displays Cyrillic and Uzbek Latin characters
  const blob = new Blob(['\uFEFF' + csvBody], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export function exportLeaderboardCsv(stats: SessionStatistics): void {
  const header = [
    'Rank',
    'Student Name',
    'Student ID',
    'Assigned Variant',
    'Correct',
    'Incorrect',
    'Unanswered',
    'Total Questions',
    'Accuracy (%)',
    'Points',
    'Total Response Time',
    'Average Response Time',
  ];
  const rows = stats.leaderboard.map((row) => [
    row.rank,
    row.display_name,
    row.student_identifier ?? '',
    row.assigned_variant ?? '',
    row.correct_count,
    row.incorrect_count,
    row.unanswered_count,
    row.total_questions,
    row.accuracy_pct,
    row.total_points,
    formatDurationMs(row.total_time_ms),
    formatDurationMs(row.avg_time_ms),
  ]);
  const safeName = `${stats.group_code}-${stats.session_title}`
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)/g, '');
  downloadCsvFile(`${safeName || 'session'}-leaderboard.csv`, [header, ...rows]);
}

export function exportQuestionStatsCsv(stats: SessionStatistics): void {
  const header = [
    'Question #',
    'Bank #',
    'Variant',
    'Prompt',
    'Answered',
    'Correct',
    'Unanswered',
    'Accuracy (%)',
    'Avg Response Time',
    'Option Breakdown',
  ];
  const rows = stats.questions.map((q) => [
    q.index + 1,
    q.bank_number ?? q.index + 1,
    q.variant ?? '',
    q.prompt,
    q.answered_count,
    q.correct_count,
    q.unanswered_count,
    q.accuracy_pct,
    formatDurationMs(q.avg_time_ms),
    q.options
      .map(
        (opt, i) =>
          `${String.fromCharCode(65 + i)}${opt.is_correct ? '*' : ''}: ${opt.text} (${opt.vote_count})`
      )
      .join(' | '),
  ]);
  const safeName = `${stats.group_code}-${stats.session_title}`
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)/g, '');
  downloadCsvFile(`${safeName || 'session'}-questions.csv`, [header, ...rows]);
}

export function exportOtpsCsv(groupCode: string, otps: OtpCode[]): void {
  const header = [
    'OTP Code',
    'Type',
    'Label',
    'Assigned Student Name',
    'Assigned Student ID',
    'Used / Max',
    'Status',
    'Expires At',
  ];
  const rows = otps.map((o) => [
    o.code,
    o.otp_type,
    o.label ?? '',
    o.assigned_student_name ?? '',
    o.assigned_student_id ?? '',
    o.max_uses ? `${o.used_count}/${o.max_uses}` : `${o.used_count}/unlimited`,
    o.is_active ? 'Active' : 'Used or Inactive',
    o.expires_at ?? '',
  ]);
  downloadCsvFile(`${groupCode.toLowerCase()}-otp-codes.csv`, [header, ...rows]);
}

export function exportLiveLeaderboardCsv(analytics: LiveGameAnalytics): void {
  const header = [
    'Rank',
    'Nickname',
    'Points',
    'Correct',
    'Incorrect',
    'Unanswered',
    'Questions Played',
    'Accuracy (%)',
    'Avg Response Time',
  ];
  const rows = analytics.leaderboard.map((row) => [
    row.rank,
    row.nickname,
    row.score,
    row.correct_count,
    row.incorrect_count,
    row.unanswered_count,
    analytics.questions_played,
    row.accuracy_pct,
    formatDurationMs(row.avg_time_ms),
  ]);
  const safeName = `${analytics.title}-pin-${analytics.pin}`
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)/g, '');
  downloadCsvFile(`${safeName || 'live-arena'}-leaderboard.csv`, [header, ...rows]);
}

export function exportLiveQuestionsCsv(analytics: LiveGameAnalytics): void {
  const header = [
    'Question #',
    'Bank #',
    'Variant',
    'Prompt',
    'Answered',
    'Correct',
    'Incorrect',
    'Unanswered',
    'Accuracy (%)',
    'Avg Response Time',
    'Option Breakdown',
  ];
  const rows = analytics.questions.map((q) => [
    q.index + 1,
    q.bank_number ?? q.index + 1,
    q.variant ?? '',
    q.prompt,
    q.answered_count,
    q.correct_count,
    q.incorrect_count,
    q.unanswered_count,
    q.accuracy_pct,
    formatDurationMs(q.avg_time_ms),
    q.options
      .map(
        (opt, i) =>
          `${String.fromCharCode(65 + i)}${opt.is_correct ? '*' : ''}: ${opt.text} (${opt.vote_count})`
      )
      .join(' | '),
  ]);
  const safeName = `${analytics.title}-pin-${analytics.pin}`
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)/g, '');
  downloadCsvFile(`${safeName || 'live-arena'}-questions.csv`, [header, ...rows]);
}

export function downloadTextFile(filename: string, content: string, mime = 'text/plain;charset=utf-8'): void {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
