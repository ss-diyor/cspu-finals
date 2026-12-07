import type {
  AnnouncementBannerConfig,
  AnnouncementTone,
  CreateCalendarReminderInput,
  CreateRosterStudentInput,
  ExplanationMode,
  FullBackupBundle,
  Group,
  GroupRosterStudent,
  LeaderboardRow,
  OpenPracticeRun,
  QuestionDraft,
} from '../types/quiz';

export const DEFAULT_ANNOUNCEMENT_BANNER: AnnouncementBannerConfig = {
  enabled: false,
  title: '',
  message: '',
  tone: 'info',
  link_label: '',
  link_url: '',
  dismissible: true,
  expires_at: null,
  updated_at: '1970-01-01T00:00:00.000Z',
};

const VALID_TONES: AnnouncementTone[] = ['info', 'success', 'warning', 'urgent'];

export function normalizeAnnouncementBanner(raw: unknown): AnnouncementBannerConfig {
  if (!raw || typeof raw !== 'object') {
    return { ...DEFAULT_ANNOUNCEMENT_BANNER };
  }
  const obj = raw as Record<string, unknown>;
  const toneRaw = typeof obj.tone === 'string' ? obj.tone : 'info';
  const tone: AnnouncementTone = (VALID_TONES as string[]).includes(toneRaw)
    ? (toneRaw as AnnouncementTone)
    : 'info';

  return {
    enabled: Boolean(obj.enabled),
    title: typeof obj.title === 'string' ? obj.title.slice(0, 140) : '',
    message: typeof obj.message === 'string' ? obj.message.slice(0, 400) : '',
    tone,
    link_label: typeof obj.link_label === 'string' ? obj.link_label.slice(0, 60) : '',
    link_url: typeof obj.link_url === 'string' ? obj.link_url.slice(0, 300) : '',
    dismissible: obj.dismissible !== false,
    expires_at:
      typeof obj.expires_at === 'string' && obj.expires_at.trim() ? obj.expires_at.trim() : null,
    updated_at:
      typeof obj.updated_at === 'string' && obj.updated_at.trim()
        ? obj.updated_at.trim()
        : new Date().toISOString(),
  };
}

export function isAnnouncementActive(config: AnnouncementBannerConfig | null): boolean {
  if (!config || !config.enabled) return false;
  if (!config.title.trim() && !config.message.trim()) return false;
  if (config.expires_at) {
    const expMs = Date.parse(config.expires_at);
    if (Number.isFinite(expMs) && expMs <= Date.now()) {
      return false;
    }
  }
  return true;
}

export function parseRosterLines(raw: string): CreateRosterStudentInput[] {
  const seen = new Set<string>();
  const results: CreateRosterStudentInput[] = [];

  for (const line of raw.split(/\r?\n/)) {
    const cleaned = line.trim();
    if (!cleaned) continue;

    // Support comma, semicolon, pipe, or tab separation: "Full Name, StudentID"
    const parts = cleaned.split(/[,;|\t]+/).map((p) => p.trim());
    const fullName = (parts[0] ?? '').replace(/^\d+[.)]\s*/, '').trim();
    if (!fullName) continue;

    const studentId = parts[1]?.trim() || null;
    const note = parts[2]?.trim() || null;
    const dedupKey = `${fullName.toLowerCase()}::${(studentId ?? '').toLowerCase()}`;
    if (seen.has(dedupKey)) continue;
    seen.add(dedupKey);

    results.push({
      full_name: fullName.slice(0, 120),
      student_identifier: studentId ? studentId.slice(0, 60) : null,
      note: note ? note.slice(0, 160) : null,
    });
  }

  return results;
}

function normalizeIdentity(val: string | null | undefined): string {
  return (val ?? '')
    .toLowerCase()
    .replace(/['ʻʼ’`]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export function matchAbsentRosterStudents(
  roster: GroupRosterStudent[],
  leaderboard: LeaderboardRow[]
): GroupRosterStudent[] {
  if (roster.length === 0) return [];
  const presentNames = new Set<string>();
  const presentIds = new Set<string>();

  for (const row of leaderboard) {
    const nm = normalizeIdentity(row.display_name);
    if (nm) presentNames.add(nm);
    const sid = normalizeIdentity(row.student_identifier);
    if (sid) presentIds.add(sid);
  }

  return roster.filter((st) => {
    const sid = normalizeIdentity(st.student_identifier);
    if (sid && presentIds.has(sid)) return false;
    const nm = normalizeIdentity(st.full_name);
    if (nm && presentNames.has(nm)) return false;
    return true;
  });
}

export function computeFivePointGrade(accuracyPct: number): 5 | 4 | 3 | 2 {
  if (accuracyPct >= 86) return 5;
  if (accuracyPct >= 71) return 4;
  if (accuracyPct >= 56) return 3;
  return 2;
}

export function validateBackupBundle(
  raw: unknown
): { ok: true; bundle: FullBackupBundle } | { ok: false; error: string } {
  if (!raw || typeof raw !== 'object') {
    return { ok: false, error: 'INVALID_JSON' };
  }
  const obj = raw as Record<string, unknown>;
  if (obj.platform !== 'CSPU Finals') {
    return { ok: false, error: 'INVALID_PLATFORM' };
  }

  const rawGroups = Array.isArray(obj.groups) ? obj.groups : [];
  const rawQuizzes = Array.isArray(obj.quizzes) ? obj.quizzes : [];
  const rawReminders = Array.isArray(obj.calendar_reminders) ? obj.calendar_reminders : [];

  const groups: FullBackupBundle['groups'] = rawGroups
    .filter((g): g is Record<string, unknown> => Boolean(g && typeof g === 'object'))
    .map((g) => {
      const rosterArr = Array.isArray(g.roster) ? g.roster : [];
      const roster: CreateRosterStudentInput[] = rosterArr
        .filter((r): r is Record<string, unknown> => Boolean(r && typeof r === 'object'))
        .map((r) => ({
          full_name: String(r.full_name ?? '').trim(),
          student_identifier:
            typeof r.student_identifier === 'string' && r.student_identifier.trim()
              ? r.student_identifier.trim()
              : null,
          note: typeof r.note === 'string' && r.note.trim() ? r.note.trim() : null,
        }))
        .filter((r) => r.full_name.length > 0);

      return {
        id: String(g.id ?? ''),
        name: String(g.name ?? '').trim(),
        code: String(g.code ?? '').trim(),
        subject: String(g.subject ?? '').trim(),
        description: String(g.description ?? '').trim(),
        is_archived: Boolean(g.is_archived),
        roster,
      };
    })
    .filter((g) => g.name.length > 0 && g.code.length > 0);

  const quizzes: FullBackupBundle['quizzes'] = rawQuizzes
    .filter((q): q is Record<string, unknown> => Boolean(q && typeof q === 'object'))
    .map((q) => {
      const qArr = Array.isArray(q.questions) ? q.questions : [];
      const questions: QuestionDraft[] = qArr
        .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
        .map((item) => {
          const optsRaw = Array.isArray(item.options) ? item.options : [];
          const options = optsRaw
            .filter((o): o is Record<string, unknown> => Boolean(o && typeof o === 'object'))
            .map((o, idx) => ({
              id: String(o.id ?? String.fromCharCode(97 + idx)),
              text: String(o.text ?? ''),
            }));
          const correctIds = Array.isArray(item.correct_option_ids)
            ? item.correct_option_ids.map((id) => String(id))
            : options[0]
              ? [options[0].id]
              : ['a'];

          return {
            variant: typeof item.variant === 'string' && item.variant.trim() ? item.variant.trim() : null,
            prompt: String(item.prompt ?? ''),
            image_url: typeof item.image_url === 'string' ? item.image_url : null,
            options,
            correct_option_ids: correctIds,
            allow_multiple_override:
              typeof item.allow_multiple_override === 'boolean' ? item.allow_multiple_override : null,
            time_limit_sec:
              typeof item.time_limit_sec === 'number' && Number.isFinite(item.time_limit_sec)
                ? item.time_limit_sec
                : null,
            explanation: typeof item.explanation === 'string' ? item.explanation : null,
            explanation_attachment_url:
              typeof item.explanation_attachment_url === 'string'
                ? item.explanation_attachment_url
                : null,
            explanation_attachment_name:
              typeof item.explanation_attachment_name === 'string'
                ? item.explanation_attachment_name
                : null,
            points:
              typeof item.points === 'number' && Number.isFinite(item.points) && item.points > 0
                ? item.points
                : 1,
          };
        })
        .filter((item) => item.prompt.trim().length > 0 && item.options.length >= 2);

      const expMode: ExplanationMode =
        q.show_explanation_mode === 'on_wrong' || q.show_explanation_mode === 'after_close'
          ? q.show_explanation_mode
          : 'always';

      return {
        id: String(q.id ?? ''),
        title: String(q.title ?? '').trim(),
        description: String(q.description ?? '').trim(),
        subject: String(q.subject ?? '').trim(),
        is_public: Boolean(q.is_public),
        show_who_voted: q.show_who_voted !== false,
        allow_multiple_answers: Boolean(q.allow_multiple_answers),
        allow_revoting: Boolean(q.allow_revoting),
        shuffle_options: q.shuffle_options !== false,
        shuffle_questions: Boolean(q.shuffle_questions),
        default_time_limit_sec:
          typeof q.default_time_limit_sec === 'number' && q.default_time_limit_sec >= 5
            ? q.default_time_limit_sec
            : 30,
        reveal_delay_sec:
          typeof q.reveal_delay_sec === 'number' && q.reveal_delay_sec >= 1
            ? q.reveal_delay_sec
            : 5,
        show_explanation_mode: expMode,
        auto_advance_when_all_voted: q.auto_advance_when_all_voted !== false,
        questions,
      };
    })
    .filter((q) => q.title.length > 0);

  const calendarReminders: CreateCalendarReminderInput[] = rawReminders
    .filter((r): r is Record<string, unknown> => Boolean(r && typeof r === 'object'))
    .map((r) => {
      const colorRaw = String(r.color ?? 'yellow');
      const color =
        colorRaw === 'mint' || colorRaw === 'sky' || colorRaw === 'rose' ? colorRaw : 'yellow';
      return {
        date_key: String(r.date_key ?? '').slice(0, 10),
        time_label: typeof r.time_label === 'string' && r.time_label.trim() ? r.time_label.trim() : null,
        title: String(r.title ?? '').trim(),
        note: typeof r.note === 'string' && r.note.trim() ? r.note.trim() : null,
        color,
      } as CreateCalendarReminderInput;
    })
    .filter((r) => /^\d{4}-\d{2}-\d{2}$/.test(r.date_key) && r.title.length > 0);

  const totalRoster = groups.reduce((acc, g) => acc + g.roster.length, 0);
  const totalQuestions = quizzes.reduce((acc, q) => acc + q.questions.length, 0);

  const bundle: FullBackupBundle = {
    schema_version: 2,
    platform: 'CSPU Finals',
    exported_at: typeof obj.exported_at === 'string' ? obj.exported_at : new Date().toISOString(),
    summary: {
      groups: groups.length,
      roster_students: totalRoster,
      quizzes: quizzes.length,
      questions: totalQuestions,
      reminders: calendarReminders.length,
      sessions: Array.isArray(obj.sessions) ? obj.sessions.length : 0,
      live_games: Array.isArray(obj.live_games) ? obj.live_games.length : 0,
    },
    groups,
    quizzes,
    calendar_reminders: calendarReminders,
    announcement_banner: obj.announcement_banner
      ? normalizeAnnouncementBanner(obj.announcement_banner)
      : null,
  };

  return { ok: true, bundle };
}

function escapeCsvCell(val: unknown): string {
  const s = String(val ?? '');
  if (/[",\n\r]/.test(s)) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

function downloadCsvFile(filename: string, headers: string[], rows: unknown[][]): void {
  const lines = [headers.map(escapeCsvCell).join(','), ...rows.map((r) => r.map(escapeCsvCell).join(','))];
  const blob = new Blob(['\uFEFF' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export function exportPracticeRunsCsv(runs: OpenPracticeRun[]): void {
  downloadCsvFile(
    `cspu-finals-open-practice-stats-${new Date().toISOString().slice(0, 10)}.csv`,
    [
      'Date',
      'Quiz Title',
      'Subject',
      'Correct',
      'Answered',
      'Total Questions',
      'Accuracy %',
      'Duration (sec)',
      'Timed',
      'Retry Wrong',
      'Variants',
    ],
    runs.map((r) => [
      r.created_at,
      r.quiz_title,
      r.quiz_subject,
      r.correct_count,
      r.answered_count,
      r.total_questions,
      r.accuracy_pct,
      r.elapsed_sec,
      r.timed ? 'Yes' : 'No',
      r.is_retry_wrong ? 'Yes' : 'No',
      r.selected_variants?.join(' / ') ?? '',
    ])
  );
}

export function exportGroupRosterCsv(group: Group, students: GroupRosterStudent[]): void {
  const slug = group.code.toLowerCase().replace(/[^a-z0-9]+/g, '-');
  downloadCsvFile(
    `roster-${slug}-${new Date().toISOString().slice(0, 10)}.csv`,
    ['#', 'Full Name', 'Student ID', 'Note', 'Added At'],
    students.map((st, idx) => [
      idx + 1,
      st.full_name,
      st.student_identifier ?? '',
      st.note ?? '',
      st.created_at,
    ])
  );
}
