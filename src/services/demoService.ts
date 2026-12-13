import type {
  AdminAuditCategory,
  AdminAuditListResult,
  AdminAuditOutcome,
  AdminMfaEnrollment,
  AdminMfaFactor,
  AdminSecurityGatesState,
  AdminSecurityStatus,
  AdminSessionMonitorData,
  AdminStudentProfileRow,
  AdminTrustedDevice,
  AdminUser,
  AnnouncementBannerConfig,
  BackupRestoreReport,
  CalendarReminder,
  CertificateStatus,
  ContactMessage,
  ContactMessageStatus,
  CreateCalendarReminderInput,
  CreateLiveGameInput,
  CreateRosterStudentInput,
  DiscordApprovalStatus,
  DiscordIntegrationConfig,
  DiscordLoginApprovalCheck,
  DiscordLoginApprovalDecision,
  DiscordLoginApprovalRequest,
  DiscordSendInput,
  DiscordSendResult,
  FullBackupBundle,
  GenerateOtpInput,
  Group,
  GroupRosterStudent,
  IssueCertificateInput,
  IssuedCertificate,
  JoinSessionResult,
  LiveGameAnalytics,
  LiveGamePhase,
  LiveGameSettingsCheck,
  LiveGameSummary,
  LiveGameView,
  LiveJoinResult,
  OpenPracticeRun,
  OptionVoteSummary,
  OtpCode,
  PublicGroupOption,
  PublicQuizPracticeBundle,
  PublicQuizSummary,
  Question,
  QuestionDraft,
  QuestionSelectionMode,
  Quiz,
  QuizSession,
  RecordPracticeRunInput,
  SessionMode,
  SessionStatistics,
  SiteAppearanceConfig,
  StudentAuthResult,
  StudentCodeLookupResult,
  StudentDashboardData,
  StudentLiveHistoryItem,
  StudentOtpHistoryItem,
  StudentPracticeHistoryItem,
  StudentProfile,
  StudentProfileSource,
  StudentSessionState,
  SubmitContactInput,
  SubmitContactResult,
  TrustedDeviceRegistration,
  VerifyCertificateResult,
} from '../types/quiz';
import type { QuizService } from './quizService';
import { selectQuestionIds } from '../lib/questionSelection';
import { computeLivePoints, isLiveDoublePointsQuestion } from '../lib/liveScoring';
import {
  appendLocalAuditLog,
  detectDeviceSummary,
  loadLocalAuditLogs,
} from '../lib/adminAudit';
import {
  DEFAULT_ANNOUNCEMENT_BANNER,
  normalizeAnnouncementBanner,
} from '../lib/backupAndRoster';
import {
  DEFAULT_SITE_APPEARANCE,
  normalizeSiteAppearance,
} from '../lib/siteAppearance';
import {
  DEFAULT_DISCORD_CONFIG,
  isValidDiscordWebhookUrl,
  normalizeDiscordConfig,
} from '../lib/discord';
import { normalizeCertificateSerial } from '../lib/certificateVerify';
import {
  clearDiscordApprovalPassedInSession,
  clearTrustedDeviceToken,
  isDiscordApprovalPassedInSession,
  readTrustedDeviceToken,
  writeTrustedDeviceToken,
} from '../lib/adminSecurity';
import {
  clearStudentSession,
  normalizeStudentCodeInput,
  readStudentSessionToken,
  updateCachedStudentProfile,
  writeStudentSession,
} from '../lib/studentAuth';

const STORE_KEY = 'cspu_finals_demo_store_v1';
const AUTH_KEY = 'cspu_finals_demo_admin';

interface DemoParticipant {
  id: string;
  session_id: string;
  group_id: string;
  otp_code_id: string | null;
  display_name: string;
  student_identifier: string | null;
  access_token: string;
  is_ready: boolean;
  assigned_variant?: string | null;
  question_order?: string[] | null;
  self_paced_question_index: number;
  self_paced_question_started_at: string | null;
  self_paced_revealed_at: string | null;
  self_paced_finished_at: string | null;
  joined_at: string;
}

interface DemoAnswer {
  id: string;
  session_id: string;
  question_id: string;
  participant_id: string;
  selected_option_ids: string[];
  is_correct: boolean;
  points_earned: number;
  response_time_ms: number;
  revision_count: number;
  answered_at: string;
}

interface DemoLiveGame {
  id: string;
  pin: string;
  quiz_id: string;
  title: string;
  phase: LiveGamePhase;
  question_order: string[];
  question_index: number;
  question_started_at: string | null;
  question_ends_at: string | null;
  question_time_sec: number;
  double_points_every: number;
  show_question_on_player: boolean;
  allow_custom_avatar?: boolean;
  allow_late_join?: boolean;
  is_paused?: boolean;
  paused_remaining_ms?: number | null;
  auto_advance_sec?: number;
  reveal_ends_at?: string | null;
  created_at: string;
}

interface DemoLivePlayer {
  id: string;
  game_id: string;
  nickname: string;
  avatar: number;
  avatar_url?: string | null;
  player_token: string;
  score: number;
  streak: number;
  last_ok: boolean | null;
  last_pts: number;
  last_picked: string | null;
  joined_at: string;
}

interface DemoLiveAnswer {
  id: string;
  game_id: string;
  question_id: string;
  question_index: number;
  player_id: string;
  option_id: string;
  response_time_ms: number;
  is_correct: boolean | null;
  points_earned: number;
}

interface DemoStore {
  groups: Group[];
  quizzes: Quiz[];
  questions: Question[];
  sessions: QuizSession[];
  otps: OtpCode[];
  participants: DemoParticipant[];
  answers: DemoAnswer[];
  liveGames?: DemoLiveGame[];
  livePlayers?: DemoLivePlayer[];
  liveAnswers?: DemoLiveAnswer[];
  contactMessages?: ContactMessage[];
  practiceRuns?: OpenPracticeRun[];
  groupRoster?: GroupRosterStudent[];
  announcementBanner?: AnnouncementBannerConfig;
}

function uid(): string {
  return crypto.randomUUID ? crypto.randomUUID() : `id-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
}

function normalizeCode(raw: string): string {
  return raw.toUpperCase().replace(/[^A-Z0-9]/g, '');
}

function randomOtp(): string {
  const chars = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
  let out = '';
  for (let i = 0; i < 8; i++) {
    out += chars[Math.floor(Math.random() * chars.length)];
  }
  return `${out.slice(0, 4)}-${out.slice(4)}`;
}

function seedDemoStore(): DemoStore {
  const now = new Date().toISOString();
  const groupId = 'grp-demo-ped301';
  const group2Id = 'grp-demo-eco204';
  const quizId = 'quiz-demo-finals';
  const syncSessionId = 'sess-demo-sync';
  const selfSessionId = 'sess-demo-self';

  const q1 = 'q-demo-1';
  const q2 = 'q-demo-2';
  const q3 = 'q-demo-3';
  const q4 = 'q-demo-4';

  const questions: Question[] = [
    {
      id: q1,
      quiz_id: quizId,
      position: 0,
      prompt: 'Which assessment principle requires that final examination items directly reflect stated course learning outcomes?',
      image_url: null,
      options: [
        { id: 'a', text: 'Constructive alignment' },
        { id: 'b', text: 'Norm-referenced curvature' },
        { id: 'c', text: 'Retroactive interference' },
        { id: 'd', text: 'Random stratification' },
      ],
      correct_option_ids: ['a'],
      allow_multiple_override: null,
      time_limit_sec: 25,
      explanation: 'Constructive alignment (Biggs) connects learning outcomes, teaching methods, and assessment tasks into one coherent framework.',
      explanation_attachment_url: null,
      explanation_attachment_name: null,
      points: 1,
      created_at: now,
    },
    {
      id: q2,
      quiz_id: quizId,
      position: 1,
      prompt: 'Select all higher-order cognitive categories in Bloom’s Revised Taxonomy.',
      image_url: null,
      options: [
        { id: 'a', text: 'Analyzing' },
        { id: 'b', text: 'Evaluating' },
        { id: 'c', text: 'Creating' },
        { id: 'd', text: 'Rote memorization' },
      ],
      correct_option_ids: ['a', 'b', 'c'],
      allow_multiple_override: true,
      time_limit_sec: 35,
      explanation: 'Analyzing, Evaluating, and Creating constitute the three upper tiers of the cognitive process dimension.',
      explanation_attachment_url: null,
      explanation_attachment_name: null,
      points: 2,
      created_at: now,
    },
    {
      id: q3,
      quiz_id: quizId,
      position: 2,
      prompt: 'Which measure of central tendency remains most stable when a score distribution contains extreme outliers?',
      image_url: null,
      options: [
        { id: 'a', text: 'Arithmetic mean' },
        { id: 'b', text: 'Median' },
        { id: 'c', text: 'Range' },
        { id: 'd', text: 'Variance' },
      ],
      correct_option_ids: ['b'],
      allow_multiple_override: null,
      time_limit_sec: 20,
      explanation: 'The median depends solely on the middle rank position, making it resistant to extreme values.',
      explanation_attachment_url: null,
      explanation_attachment_name: null,
      points: 1,
      created_at: now,
    },
    {
      id: q4,
      quiz_id: quizId,
      position: 3,
      prompt: 'In academic research methodology, Cronbach’s alpha is primarily computed to estimate which property of a test instrument?',
      image_url: null,
      options: [
        { id: 'a', text: 'Internal consistency reliability' },
        { id: 'b', text: 'External ecological validity' },
        { id: 'c', text: 'Sample size sufficiency' },
        { id: 'd', text: 'Causal directionality' },
      ],
      correct_option_ids: ['a'],
      allow_multiple_override: null,
      time_limit_sec: 25,
      explanation: 'Cronbach’s alpha quantifies how closely related a set of items are as a coherent measurement scale.',
      explanation_attachment_url: null,
      explanation_attachment_name: null,
      points: 1,
      created_at: now,
    },
  ];

  const demoPeers: DemoParticipant[] = [
    {
      id: 'peer-1',
      session_id: syncSessionId,
      group_id: groupId,
      otp_code_id: 'otp-demo-sync',
      display_name: 'Karimova Dilnoza',
      student_identifier: 'PED-2026-014',
      access_token: 'peer-token-1',
      is_ready: true,
      self_paced_question_index: 0,
      self_paced_question_started_at: null,
      self_paced_revealed_at: null,
      self_paced_finished_at: null,
      joined_at: now,
    },
    {
      id: 'peer-2',
      session_id: selfSessionId,
      group_id: groupId,
      otp_code_id: 'otp-demo-self',
      display_name: 'Rahimov Sardor',
      student_identifier: 'PED-2026-022',
      access_token: 'peer-token-2',
      is_ready: true,
      self_paced_question_index: 4,
      self_paced_question_started_at: now,
      self_paced_revealed_at: null,
      self_paced_finished_at: now,
      joined_at: now,
    },
    {
      id: 'peer-3',
      session_id: selfSessionId,
      group_id: groupId,
      otp_code_id: 'otp-demo-self',
      display_name: 'Tursunova Malika',
      student_identifier: 'PED-2026-031',
      access_token: 'peer-token-3',
      is_ready: true,
      self_paced_question_index: 4,
      self_paced_question_started_at: now,
      self_paced_revealed_at: null,
      self_paced_finished_at: now,
      joined_at: now,
    },
  ];

  const demoAnswers: DemoAnswer[] = [
    { id: 'ans-p2-1', session_id: selfSessionId, question_id: q1, participant_id: 'peer-2', selected_option_ids: ['a'], is_correct: true, points_earned: 1, response_time_ms: 6400, revision_count: 1, answered_at: now },
    { id: 'ans-p2-2', session_id: selfSessionId, question_id: q2, participant_id: 'peer-2', selected_option_ids: ['a', 'b', 'c'], is_correct: true, points_earned: 2, response_time_ms: 14200, revision_count: 1, answered_at: now },
    { id: 'ans-p2-3', session_id: selfSessionId, question_id: q3, participant_id: 'peer-2', selected_option_ids: ['b'], is_correct: true, points_earned: 1, response_time_ms: 5100, revision_count: 1, answered_at: now },
    { id: 'ans-p2-4', session_id: selfSessionId, question_id: q4, participant_id: 'peer-2', selected_option_ids: ['b'], is_correct: false, points_earned: 0, response_time_ms: 11800, revision_count: 1, answered_at: now },

    { id: 'ans-p3-1', session_id: selfSessionId, question_id: q1, participant_id: 'peer-3', selected_option_ids: ['a'], is_correct: true, points_earned: 1, response_time_ms: 5900, revision_count: 1, answered_at: now },
    { id: 'ans-p3-2', session_id: selfSessionId, question_id: q2, participant_id: 'peer-3', selected_option_ids: ['a', 'b'], is_correct: false, points_earned: 0, response_time_ms: 16800, revision_count: 1, answered_at: now },
    { id: 'ans-p3-3', session_id: selfSessionId, question_id: q3, participant_id: 'peer-3', selected_option_ids: ['b'], is_correct: true, points_earned: 1, response_time_ms: 4800, revision_count: 1, answered_at: now },
    { id: 'ans-p3-4', session_id: selfSessionId, question_id: q4, participant_id: 'peer-3', selected_option_ids: ['a'], is_correct: true, points_earned: 1, response_time_ms: 9200, revision_count: 1, answered_at: now },
  ];

  return {
    groups: [
      {
        id: groupId,
        name: 'Pedagogy 301 — Final Seminar',
        code: 'PED-301',
        subject: 'Educational Assessment & Methodology',
        description: 'Independent final exam preparation group for Cohort 301.',
        is_archived: false,
        created_at: now,
        updated_at: now,
      },
      {
        id: group2Id,
        name: 'Applied Linguistics 204',
        code: 'LIN-204',
        subject: 'Research Methods in Linguistics',
        description: 'Independent cohort for spring final assessment rehearsal.',
        is_archived: false,
        created_at: now,
        updated_at: now,
      },
    ],
    quizzes: [
      {
        id: quizId,
        title: 'Final Examination Mock — Assessment & Research',
        description: 'Four foundational items covering assessment alignment, taxonomy, statistics, and reliability.',
        subject: 'Educational Methodology',
        is_public: true,
        show_who_voted: true,
        allow_multiple_answers: false,
        allow_revoting: false,
        shuffle_options: true,
        shuffle_questions: false,
        default_time_limit_sec: 30,
        reveal_delay_sec: 6,
        show_explanation_mode: 'always',
        auto_advance_when_all_voted: true,
        created_at: now,
        updated_at: now,
      },
    ],
    questions,
    sessions: [
      {
        id: syncSessionId,
        group_id: groupId,
        quiz_id: quizId,
        title: 'Live Group Rehearsal — Session A',
        mode: 'sync',
        status: 'lobby',
        question_order: [q1, q2, q3, q4],
        current_question_index: 0,
        question_started_at: null,
        question_ends_at: null,
        reveal_ends_at: null,
        paused_remaining_ms: null,
        paused_from_status: null,
        closes_at: null,
        allow_student_start: true,
        min_ready_to_start: 2,
        started_at: null,
        finished_at: null,
        created_at: now,
      },
      {
        id: selfSessionId,
        group_id: groupId,
        quiz_id: quizId,
        title: 'Self-Paced Practice — Session B',
        mode: 'self_paced',
        status: 'active',
        question_order: [q1, q2, q3, q4],
        current_question_index: 0,
        question_started_at: null,
        question_ends_at: null,
        reveal_ends_at: null,
        paused_remaining_ms: null,
        paused_from_status: null,
        closes_at: null,
        allow_student_start: false,
        min_ready_to_start: 2,
        started_at: now,
        finished_at: null,
        created_at: now,
      },
    ],
    otps: [
      {
        id: 'otp-demo-sync',
        group_id: groupId,
        session_id: syncSessionId,
        code: 'SYNC-2026',
        otp_type: 'shared',
        label: 'Live Synchronized Room',
        assigned_student_name: null,
        assigned_student_id: null,
        max_uses: 50,
        used_count: 1,
        expires_at: null,
        is_active: true,
        created_at: now,
      },
      {
        id: 'otp-demo-self',
        group_id: groupId,
        session_id: selfSessionId,
        code: 'SELF-2026',
        otp_type: 'shared',
        label: 'Self-Paced Room',
        assigned_student_name: null,
        assigned_student_id: null,
        max_uses: 100,
        used_count: 2,
        expires_at: null,
        is_active: true,
        created_at: now,
      },
    ],
    participants: demoPeers,
    answers: demoAnswers,
  };
}

function loadStore(): DemoStore {
  try {
    const raw = localStorage.getItem(STORE_KEY);
    if (raw) return JSON.parse(raw) as DemoStore;
  } catch {
    // ignore corrupted local storage
  }
  const initial = seedDemoStore();
  saveStore(initial);
  return initial;
}

const pulseListeners = new Map<string, Set<() => void>>();

function notifyPulse(sessionId: string): void {
  const set = pulseListeners.get(sessionId);
  if (set) {
    set.forEach((fn) => fn());
  }
}

function saveStore(store: DemoStore): void {
  localStorage.setItem(STORE_KEY, JSON.stringify(store));
}

function advanceDemoSync(store: DemoStore, session: QuizSession): void {
  const nowMs = Date.now();
  const nowIso = new Date(nowMs).toISOString();

  if (session.status !== 'finished' && session.closes_at && nowMs >= Date.parse(session.closes_at)) {
    session.status = 'finished';
    session.finished_at = nowIso;
    session.question_ends_at = null;
    session.reveal_ends_at = null;
    return;
  }

  if (session.mode !== 'sync' || ['lobby', 'paused', 'finished'].includes(session.status)) return;
  const quiz = store.quizzes.find((q) => q.id === session.quiz_id);
  if (!quiz) return;

  if (session.status === 'active' && session.question_ends_at && nowMs >= Date.parse(session.question_ends_at)) {
    session.status = 'revealing';
    session.reveal_ends_at = new Date(nowMs + quiz.reveal_delay_sec * 1000).toISOString();
  }

  if (session.status === 'revealing' && session.reveal_ends_at && nowMs >= Date.parse(session.reveal_ends_at)) {
    const nextIdx = session.current_question_index + 1;
    if (nextIdx >= session.question_order.length) {
      session.status = 'finished';
      session.finished_at = nowIso;
      session.question_ends_at = null;
      session.reveal_ends_at = null;
    } else {
      const nextQ = store.questions.find((q) => q.id === session.question_order[nextIdx]);
      const limit = nextQ?.time_limit_sec ?? quiz.default_time_limit_sec;
      session.status = 'active';
      session.current_question_index = nextIdx;
      session.question_started_at = nowIso;
      session.question_ends_at = new Date(nowMs + limit * 1000).toISOString();
      session.reveal_ends_at = null;
    }
  }
}

const authListeners = new Set<(user: AdminUser | null) => void>();

export const demoService: QuizService = {
  isDemo: true,

  async getAdminUser(): Promise<AdminUser | null> {
    const raw = sessionStorage.getItem(AUTH_KEY) ?? localStorage.getItem(AUTH_KEY);
    if (!raw) return null;
    const base = JSON.parse(raw) as AdminUser;
    const st = loadDemoGates();
    const token = readTrustedDeviceToken();
    const trustedDevice = st.devices.some(
      (d) => d.token === token && Date.parse(d.expires_at) > Date.now()
    );
    const discordApprovalRequired =
      !trustedDevice &&
      st.discord_approval_required &&
      !isDiscordApprovalPassedInSession(base.id);
    return {
      ...base,
      trustedDevice,
      discordApprovalRequired,
      pinEnabled: Boolean(st.pin),
      idleLockMinutes: st.idle_lock_minutes,
    };
  },

  async signInAdmin(email: string, _password: string, options?: { ephemeral?: boolean }): Promise<AdminUser> {
    const st = loadDemoGates();
    const token = readTrustedDeviceToken();
    const trustedDevice = st.devices.some(
      (d) => d.token === token && Date.parse(d.expires_at) > Date.now()
    );
    const id = 'demo-admin';
    const discordApprovalRequired =
      !trustedDevice &&
      st.discord_approval_required &&
      !isDiscordApprovalPassedInSession(id);
    const user: AdminUser = {
      id,
      email: email.trim() || 'admin@cspu.uz',
      aal: 'aal1',
      trustedDevice,
      discordApprovalRequired,
      pinEnabled: Boolean(st.pin),
      idleLockMinutes: st.idle_lock_minutes,
    };
    if (options?.ephemeral) {
      sessionStorage.setItem(AUTH_KEY, JSON.stringify(user));
      localStorage.removeItem(AUTH_KEY);
    } else {
      localStorage.setItem(AUTH_KEY, JSON.stringify(user));
      sessionStorage.removeItem(AUTH_KEY);
    }
    authListeners.forEach((cb) => cb(user));
    void this.logAdminSignInAttempt({
      email: user.email,
      action: 'signin_success',
      outcome: 'success',
      details: { ephemeral: Boolean(options?.ephemeral), demo: true },
    });
    return user;
  },

  async signInAdminWithGoogle(): Promise<void> {
    throw new Error('OAUTH_DEMO_UNSUPPORTED');
  },

  async signInAdminWithGoogleIdToken(): Promise<AdminUser> {
    throw new Error('OAUTH_DEMO_UNSUPPORTED');
  },

  async signOutAdmin(scope: 'local' | 'global' = 'local'): Promise<void> {
    const current = await this.getAdminUser();
    void this.logAdminSignInAttempt({
      email: current?.email ?? 'admin@cspu.uz',
      action: scope === 'global' ? 'signout_global' : 'signout_local',
      outcome: 'info',
      details: { scope, demo: true },
    });
    clearDiscordApprovalPassedInSession();
    localStorage.removeItem(AUTH_KEY);
    sessionStorage.removeItem(AUTH_KEY);
    authListeners.forEach((cb) => cb(null));
  },

  onAuthChange(cb): () => void {
    authListeners.add(cb);
    return () => authListeners.delete(cb);
  },

  async verifyAdminMfa(_factorId: string, code: string): Promise<AdminUser> {
    if (code.replace(/\D/g, '').length !== 6) {
      throw new Error('MFA_INVALID_CODE');
    }
    const existing = await this.getAdminUser();
    const user: AdminUser = {
      id: existing?.id ?? 'demo-admin',
      email: existing?.email ?? 'admin@cspu.uz',
      mfaRequired: false,
      aal: 'aal2',
    };
    authListeners.forEach((cb) => cb(user));
    return user;
  },

  async listAdminMfaFactors(): Promise<AdminMfaFactor[]> {
    return [];
  },

  async enrollAdminMfa(): Promise<AdminMfaEnrollment> {
    throw new Error('MFA_DEMO_UNSUPPORTED');
  },

  async unenrollAdminMfa(): Promise<void> {
    // no-op in demo
  },

  async getAdminSecurityStatus(): Promise<AdminSecurityStatus> {
    return {
      is_admin: true,
      role: 'super_admin',
      aal: 'aal1',
      total_admins: 1,
      strict_migration_ready: true,
    };
  },

  async joinWithOtp(code, displayName, studentIdentifier): Promise<JoinSessionResult> {
    const store = loadStore();
    const norm = normalizeCode(code);
    const otp = store.otps.find((o) => normalizeCode(o.code) === norm);
    if (!otp) throw new Error('INVALID_OTP');
    if (!otp.is_active) throw new Error('OTP_INACTIVE');
    if (otp.expires_at && Date.now() >= Date.parse(otp.expires_at)) throw new Error('OTP_EXPIRED');
    if (otp.max_uses !== null && otp.used_count >= otp.max_uses) throw new Error('OTP_EXHAUSTED');

    const session = otp.session_id
      ? store.sessions.find((s) => s.id === otp.session_id)
      : store.sessions.find((s) => s.group_id === otp.group_id && s.status !== 'finished');

    if (!session) throw new Error('NO_ACTIVE_SESSION');
    if (session.status === 'finished') throw new Error('SESSION_CLOSED');

    const finalName = (displayName.trim() || otp.assigned_student_name || '').trim();
    if (finalName.length < 2) throw new Error('DISPLAY_NAME_REQUIRED');
    const finalId = (studentIdentifier?.trim() || otp.assigned_student_id || '').trim() || null;

    otp.used_count += 1;
    if (otp.otp_type === 'single_use' || (otp.max_uses !== null && otp.used_count >= otp.max_uses)) {
      otp.is_active = false;
    }

    const now = new Date().toISOString();
    if (session.mode === 'self_paced' && session.status === 'lobby') {
      session.status = 'active';
      session.started_at = session.started_at ?? now;
    }

    const token = uid() + '-' + Math.random().toString(36).slice(2);
    let assignedVariant: string | null = null;
    let participantOrder: string[] | null = null;
    const allQuizQuestions = store.questions
      .filter((q) => q.quiz_id === session.quiz_id)
      .sort((a, b) => a.position - b.position);

    const eligibleQuestions =
      session.selected_variants && session.selected_variants.length > 0
        ? allQuizQuestions.filter((q) => q.variant && session.selected_variants!.includes(q.variant))
        : allQuizQuestions;

    if (session.mode === 'self_paced' && session.assign_variant_per_participant) {
      const variants = Array.from(
        new Set(eligibleQuestions.map((q) => q.variant?.trim()).filter((v): v is string => Boolean(v)))
      );
      if (variants.length > 0) {
        const counts = variants.map((v) => ({
          v,
          cnt: store.participants.filter((sp) => sp.session_id === session.id && sp.assigned_variant === v).length,
          rand: Math.random(),
        }));
        counts.sort((a, b) => a.cnt - b.cnt || a.rand - b.rand);
        assignedVariant = counts[0].v;
        const varIds = eligibleQuestions.filter((q) => q.variant === assignedVariant).map((q) => q.id);
        participantOrder = selectQuestionIds(
          varIds,
          session.question_count ?? session.question_order.length,
          session.question_selection_mode ?? 'range_ordered',
          Math.random,
          session.question_range_start,
          session.question_range_end
        );
      }
    } else if (session.mode === 'self_paced' && session.randomize_per_participant) {
      participantOrder = selectQuestionIds(
        eligibleQuestions.map((q) => q.id),
        session.question_count ?? session.question_order.length,
        session.question_selection_mode ?? 'random_all',
        Math.random,
        session.question_range_start,
        session.question_range_end
      );
    }

    const participant: DemoParticipant = {
      id: uid(),
      session_id: session.id,
      group_id: session.group_id,
      otp_code_id: otp.id,
      display_name: finalName,
      student_identifier: finalId,
      access_token: token,
      is_ready: false,
      assigned_variant: assignedVariant,
      question_order: participantOrder,
      self_paced_question_index: 0,
      self_paced_question_started_at: session.mode === 'self_paced' ? now : null,
      self_paced_revealed_at: null,
      self_paced_finished_at: null,
      joined_at: now,
    };
    store.participants.push(participant);
    saveStore(store);
    notifyPulse(session.id);

    const group = store.groups.find((g) => g.id === session.group_id)!;
    return {
      participant_id: participant.id,
      access_token: token,
      session_id: session.id,
      group_id: group.id,
      group_name: group.name,
      session_title: session.title,
      mode: session.mode,
      display_name: participant.display_name,
      student_identifier: participant.student_identifier,
    };
  },

  async getStudentSessionState(accessToken): Promise<StudentSessionState> {
    const store = loadStore();
    const p = store.participants.find((x) => x.access_token === accessToken);
    if (!p) throw new Error('INVALID_TOKEN');

    const session = store.sessions.find((s) => s.id === p.session_id)!;
    advanceDemoSync(store, session);

    const group = store.groups.find((g) => g.id === session.group_id)!;
    const quiz = store.quizzes.find((q) => q.id === session.quiz_id)!;
    const activeOrder =
      session.mode === 'self_paced' && p.question_order && p.question_order.length > 0
        ? p.question_order
        : session.question_order;
    const totalQ = activeOrder.length;
    const nowMs = Date.now();
    const nowIso = new Date(nowMs).toISOString();

    const participants = store.participants.filter((x) => x.session_id === session.id);

    let qIdx = 0;
    let qId: string | null = null;
    let qStartedAt: string | null = null;
    let qEndsAt: string | null = null;
    let selfPacedDone = false;

    if (session.mode === 'sync') {
      if (['active', 'revealing', 'paused'].includes(session.status) && totalQ > 0) {
        qIdx = session.current_question_index;
        qId = activeOrder[qIdx] ?? null;
        qStartedAt = session.question_started_at;
        qEndsAt = session.question_ends_at;
      }
    } else {
      if (session.status === 'finished' || p.self_paced_finished_at || p.self_paced_question_index >= totalQ) {
        selfPacedDone = true;
      } else {
        qIdx = p.self_paced_question_index;
        qId = activeOrder[qIdx] ?? null;
        if (!p.self_paced_question_started_at) p.self_paced_question_started_at = nowIso;
        const qObj = store.questions.find((q) => q.id === qId);
        const limit = qObj?.time_limit_sec ?? quiz.default_time_limit_sec;
        qStartedAt = p.self_paced_question_started_at;
        qEndsAt = new Date(Date.parse(qStartedAt) + limit * 1000).toISOString();
        if (!p.self_paced_revealed_at && nowMs >= Date.parse(qEndsAt)) {
          p.self_paced_revealed_at = nowIso;
        }
      }
    }

    saveStore(store);

    let currentQuestion: StudentSessionState['current_question'] = null;
    if (qId) {
      const q = store.questions.find((x) => x.id === qId)!;
      const qLimit = q.time_limit_sec ?? quiz.default_time_limit_sec;
      const allowMulti = q.allow_multiple_override ?? quiz.allow_multiple_answers;
      const qAnswers = store.answers.filter((a) => a.session_id === session.id && a.question_id === q.id);
      const myAns = qAnswers.find((a) => a.participant_id === p.id) ?? null;

      let isRevealed = false;
      if (session.mode === 'sync') {
        isRevealed = session.status === 'revealing' || (session.status === 'active' && Boolean(myAns) && !quiz.allow_revoting);
      } else {
        isRevealed = Boolean(p.self_paced_revealed_at) || (Boolean(myAns) && !quiz.allow_revoting);
      }

      let showExp = false;
      if (isRevealed && (q.explanation || q.explanation_attachment_url)) {
        if (quiz.show_explanation_mode === 'always') showExp = true;
        else if (quiz.show_explanation_mode === 'on_wrong') showExp = !myAns || !myAns.is_correct;
        else if (quiz.show_explanation_mode === 'after_close') {
          showExp = (session.mode === 'sync' && session.status === 'revealing') || Boolean(p.self_paced_revealed_at);
        }
      }

      const voteSummary: OptionVoteSummary[] | null = isRevealed
        ? q.options.map((opt) => {
            const matches = qAnswers.filter((a) => a.selected_option_ids.includes(opt.id));
            return {
              option_id: opt.id,
              count: matches.length,
              voters: quiz.show_who_voted
                ? matches.map((a) => participants.find((sp) => sp.id === a.participant_id)?.display_name ?? 'Student')
                : [],
            };
          })
        : null;

      currentQuestion = {
        id: q.id,
        index: qIdx,
        bank_number: q.position + 1,
        variant: q.variant ?? null,
        total: totalQ,
        prompt: q.prompt,
        image_url: q.image_url,
        options: q.options,
        allow_multiple: allowMulti,
        time_limit_sec: qLimit,
        points: q.points,
        started_at: qStartedAt,
        ends_at: qEndsAt,
        is_revealed: isRevealed,
        answered_count: qAnswers.length,
        my_answer: myAns
          ? {
              selected_option_ids: myAns.selected_option_ids,
              is_correct: isRevealed ? myAns.is_correct : null,
              points_earned: isRevealed ? myAns.points_earned : null,
              response_time_ms: myAns.response_time_ms,
              revision_count: myAns.revision_count,
            }
          : null,
        correct_option_ids: isRevealed ? q.correct_option_ids : null,
        explanation: showExp ? q.explanation : null,
        explanation_attachment_url: showExp ? q.explanation_attachment_url : null,
        explanation_attachment_name: showExp ? q.explanation_attachment_name : null,
        vote_summary: voteSummary,
      };
    }

    return {
      server_now: nowIso,
      session: {
        id: session.id,
        title: session.title,
        group_id: group.id,
        group_name: group.name,
        group_code: group.code,
        quiz_title: quiz.title,
        quiz_subject: quiz.subject,
        mode: session.mode,
        status: session.status,
        total_questions: totalQ,
        current_question_index: session.current_question_index,
        reveal_ends_at: session.reveal_ends_at,
        paused_remaining_ms: session.paused_remaining_ms,
        closes_at: session.closes_at,
        allow_student_start: session.allow_student_start,
        min_ready_to_start: session.min_ready_to_start,
        settings: {
          show_who_voted: quiz.show_who_voted,
          allow_multiple_answers: quiz.allow_multiple_answers,
          allow_revoting: quiz.allow_revoting,
          shuffle_options: quiz.shuffle_options,
          default_time_limit_sec: quiz.default_time_limit_sec,
          reveal_delay_sec: quiz.reveal_delay_sec,
          show_explanation_mode: quiz.show_explanation_mode,
        },
      },
      participant: {
        id: p.id,
        display_name: p.display_name,
        student_identifier: p.student_identifier,
        assigned_variant: p.assigned_variant ?? null,
        is_ready: p.is_ready,
        self_paced_done: selfPacedDone,
        self_paced_revealed: Boolean(p.self_paced_revealed_at),
      },
      participants: participants.map((sp) => ({
        id: sp.id,
        display_name: sp.display_name,
        student_identifier: sp.student_identifier,
        is_ready: sp.is_ready,
        is_me: sp.id === p.id,
        finished: Boolean(sp.self_paced_finished_at),
      })),
      participant_count: participants.length,
      current_question: currentQuestion,
    };
  },

  async setParticipantReady(accessToken, ready): Promise<void> {
    const store = loadStore();
    const p = store.participants.find((x) => x.access_token === accessToken);
    if (!p) throw new Error('INVALID_TOKEN');
    p.is_ready = ready;

    const session = store.sessions.find((s) => s.id === p.session_id)!;
    if (session.mode === 'sync' && session.status === 'lobby' && session.allow_student_start) {
      const readyCount = store.participants.filter((x) => x.session_id === session.id && x.is_ready).length;
      if (readyCount >= session.min_ready_to_start && session.question_order.length > 0) {
        const quiz = store.quizzes.find((q) => q.id === session.quiz_id)!;
        const q = store.questions.find((x) => x.id === session.question_order[0])!;
        const limit = q.time_limit_sec ?? quiz.default_time_limit_sec;
        const now = new Date();
        session.status = 'active';
        session.current_question_index = 0;
        session.started_at = now.toISOString();
        session.question_started_at = now.toISOString();
        session.question_ends_at = new Date(now.getTime() + limit * 1000).toISOString();
      }
    }
    saveStore(store);
    notifyPulse(session.id);
  },

  async submitAnswer(accessToken, questionId, selectedOptionIds): Promise<void> {
    const store = loadStore();
    const p = store.participants.find((x) => x.access_token === accessToken);
    if (!p) throw new Error('INVALID_TOKEN');
    const session = store.sessions.find((s) => s.id === p.session_id)!;
    advanceDemoSync(store, session);
    const quiz = store.quizzes.find((q) => q.id === session.quiz_id)!;
    const q = store.questions.find((x) => x.id === questionId);
    if (!q) throw new Error('QUESTION_NOT_FOUND');

    const cleanSelected = Array.from(new Set(selectedOptionIds)).sort();
    if (cleanSelected.length === 0) throw new Error('NO_OPTION_SELECTED');
    const allowMulti = q.allow_multiple_override ?? quiz.allow_multiple_answers;
    if (!allowMulti && cleanSelected.length > 1) throw new Error('MULTIPLE_NOT_ALLOWED');

    const existing = store.answers.find(
      (a) => a.session_id === session.id && a.question_id === q.id && a.participant_id === p.id
    );
    if (existing && !quiz.allow_revoting) throw new Error('REVOTING_NOT_ALLOWED');

    const cleanCorrect = Array.from(new Set(q.correct_option_ids)).sort();
    const isCorrect = allowMulti
      ? cleanSelected.length === cleanCorrect.length &&
        cleanSelected.every((v, i) => v === cleanCorrect[i])
      : cleanSelected.length === 1 && cleanCorrect.includes(cleanSelected[0]);

    const limit = q.time_limit_sec ?? quiz.default_time_limit_sec;
    const startedMs =
      session.mode === 'sync'
        ? Date.parse(session.question_started_at ?? new Date().toISOString())
        : Date.parse(p.self_paced_question_started_at ?? new Date().toISOString());
    const elapsedMs = Math.max(0, Math.min(limit * 1000, Date.now() - startedMs));
    const nowIso = new Date().toISOString();

    if (existing) {
      existing.selected_option_ids = cleanSelected;
      existing.is_correct = isCorrect;
      existing.points_earned = isCorrect ? q.points : 0;
      existing.response_time_ms = elapsedMs;
      existing.revision_count += 1;
      existing.answered_at = nowIso;
    } else {
      store.answers.push({
        id: uid(),
        session_id: session.id,
        question_id: q.id,
        participant_id: p.id,
        selected_option_ids: cleanSelected,
        is_correct: isCorrect,
        points_earned: isCorrect ? q.points : 0,
        response_time_ms: elapsedMs,
        revision_count: 1,
        answered_at: nowIso,
      });
    }

    if (session.mode === 'self_paced' && !quiz.allow_revoting) {
      p.self_paced_revealed_at = nowIso;
    }

    if (session.mode === 'sync' && quiz.auto_advance_when_all_voted && !quiz.allow_revoting) {
      const totalP = store.participants.filter((x) => x.session_id === session.id).length;
      const ansCnt = store.answers.filter((a) => a.session_id === session.id && a.question_id === q.id).length;
      if (totalP > 0 && ansCnt >= totalP) {
        session.status = 'revealing';
        session.reveal_ends_at = new Date(Date.now() + quiz.reveal_delay_sec * 1000).toISOString();
      }
    }

    saveStore(store);
    notifyPulse(session.id);
  },

  async advanceSelfPaced(accessToken, action): Promise<{ finished?: boolean }> {
    const store = loadStore();
    const p = store.participants.find((x) => x.access_token === accessToken);
    if (!p) throw new Error('INVALID_TOKEN');
    const session = store.sessions.find((s) => s.id === p.session_id)!;
    const nowIso = new Date().toISOString();

    if (action === 'reveal') {
      p.self_paced_revealed_at = p.self_paced_revealed_at ?? nowIso;
      saveStore(store);
      return { finished: false };
    }

    const pOrder =
      p.question_order && p.question_order.length > 0 ? p.question_order : session.question_order;
    const nextIdx = p.self_paced_question_index + 1;
    if (nextIdx >= pOrder.length) {
      p.self_paced_question_index = pOrder.length;
      p.self_paced_revealed_at = null;
      p.self_paced_finished_at = nowIso;
      saveStore(store);
      notifyPulse(session.id);
      return { finished: true };
    }

    p.self_paced_question_index = nextIdx;
    p.self_paced_question_started_at = nowIso;
    p.self_paced_revealed_at = null;
    saveStore(store);
    return { finished: false };
  },

  async getSessionStatistics(sessionId, accessToken): Promise<SessionStatistics> {
    const store = loadStore();
    const session = store.sessions.find((s) => s.id === sessionId);
    if (!session) throw new Error('SESSION_NOT_FOUND');
    const group = store.groups.find((g) => g.id === session.group_id)!;
    const quiz = store.quizzes.find((q) => q.id === session.quiz_id)!;
    const isAdmin = Boolean(localStorage.getItem(AUTH_KEY)) && !accessToken;
    const me = accessToken ? store.participants.find((p) => p.access_token === accessToken) : null;
    const showVoters = isAdmin || quiz.show_who_voted;

    const participants = store.participants.filter((p) => p.session_id === sessionId);
    const totalQ = session.question_count ?? session.question_order.length;

    const rawBoard = participants.map((sp) => {
      const spTotalQ = sp.question_order?.length ?? totalQ;
      const pAns = store.answers.filter((a) => a.session_id === sessionId && a.participant_id === sp.id);
      const correctCount = pAns.filter((a) => a.is_correct).length;
      const totalPoints = pAns.reduce((sum, a) => sum + a.points_earned, 0);
      const totalTimeMs = pAns.reduce((sum, a) => sum + a.response_time_ms, 0);
      const avgTimeMs = pAns.length > 0 ? Math.round(totalTimeMs / pAns.length) : 0;
      return {
        participant_id: sp.id,
        display_name: sp.display_name,
        student_identifier: sp.student_identifier,
        assigned_variant: sp.assigned_variant ?? null,
        answered_count: pAns.length,
        correct_count: correctCount,
        incorrect_count: Math.max(0, pAns.length - correctCount),
        unanswered_count: Math.max(0, spTotalQ - pAns.length),
        total_questions: spTotalQ,
        accuracy_pct: spTotalQ > 0 ? Math.round((correctCount / spTotalQ) * 1000) / 10 : 0,
        total_points: totalPoints,
        total_time_ms: totalTimeMs,
        avg_time_ms: avgTimeMs,
        is_me: Boolean(me && me.id === sp.id),
        joined_at: sp.joined_at,
      };
    });

    rawBoard.sort(
      (a, b) =>
        b.correct_count - a.correct_count ||
        b.total_points - a.total_points ||
        a.total_time_ms - b.total_time_ms ||
        a.joined_at.localeCompare(b.joined_at)
    );

    const leaderboard = rawBoard.map((row, idx) => ({ ...row, rank: idx + 1 }));

    const perStudentSets = Boolean(
      session.randomize_per_participant || session.assign_variant_per_participant
    );
    const statQuestionIds = perStudentSets
      ? Array.from(
          new Set([
            ...participants.flatMap((sp) => sp.question_order ?? session.question_order),
            ...store.answers.filter((a) => a.session_id === sessionId).map((a) => a.question_id),
          ])
        ).sort((idA, idB) => {
          const qA = store.questions.find((q) => q.id === idA)?.position ?? 0;
          const qB = store.questions.find((q) => q.id === idB)?.position ?? 0;
          return qA - qB;
        })
      : session.question_order;

    const questions = statQuestionIds
      .map((qId, idx) => {
        const q = store.questions.find((x) => x.id === qId);
        if (!q) return null;
        const assignedCount = perStudentSets
          ? participants.filter((sp) => (sp.question_order ?? session.question_order).includes(q.id)).length
          : participants.length;
        const qAns = store.answers.filter((a) => a.session_id === sessionId && a.question_id === q.id);
        const correctCnt = qAns.filter((a) => a.is_correct).length;
        const avgTime = qAns.length > 0 ? Math.round(qAns.reduce((s, a) => s + a.response_time_ms, 0) / qAns.length) : 0;
        return {
          question_id: q.id,
          index: idx,
          bank_number: q.position + 1,
          variant: q.variant ?? null,
          prompt: q.prompt,
          correct_option_ids: q.correct_option_ids,
          explanation: q.explanation,
          assigned_count: assignedCount,
          answered_count: qAns.length,
          correct_count: correctCnt,
          unanswered_count: Math.max(0, assignedCount - qAns.length),
          accuracy_pct: assignedCount > 0 ? Math.round((correctCnt / assignedCount) * 1000) / 10 : 0,
          avg_time_ms: avgTime,
          options: q.options.map((opt) => {
            const matches = qAns.filter((a) => a.selected_option_ids.includes(opt.id));
            return {
              id: opt.id,
              text: opt.text,
              is_correct: q.correct_option_ids.includes(opt.id),
              vote_count: matches.length,
              voters: showVoters
                ? matches.map((a) => participants.find((sp) => sp.id === a.participant_id)?.display_name ?? 'Student')
                : [],
            };
          }),
        };
      })
      .filter((x): x is NonNullable<typeof x> => Boolean(x));

    const allSessionAnswers = store.answers.filter((a) => a.session_id === sessionId);
    const avgCorrect =
      leaderboard.length > 0
        ? Math.round((leaderboard.reduce((s, r) => s + r.correct_count, 0) / leaderboard.length) * 100) / 100
        : 0;

    return {
      session_id: session.id,
      session_title: session.title,
      group_name: group.name,
      group_code: group.code,
      quiz_title: quiz.title,
      mode: session.mode,
      status: session.status,
      started_at: session.started_at,
      finished_at: session.finished_at,
      show_who_voted: showVoters,
      summary: {
        participant_count: participants.length,
        completed_count:
          session.mode === 'self_paced'
            ? participants.filter((p) => Boolean(p.self_paced_finished_at)).length
            : participants.length,
        total_questions: totalQ,
        avg_correct: avgCorrect,
        avg_accuracy_pct: totalQ > 0 ? Math.round((avgCorrect / totalQ) * 1000) / 10 : 0,
        avg_response_time_ms:
          allSessionAnswers.length > 0
            ? Math.round(allSessionAnswers.reduce((s, a) => s + a.response_time_ms, 0) / allSessionAnswers.length)
            : 0,
        highest_correct: leaderboard.length > 0 ? Math.max(...leaderboard.map((r) => r.correct_count)) : 0,
      },
      leaderboard,
      questions,
    };
  },

  subscribeSessionPulse(sessionId, onPulse): () => void {
    let set = pulseListeners.get(sessionId);
    if (!set) {
      set = new Set();
      pulseListeners.set(sessionId, set);
    }
    set.add(onPulse);
    const onStorage = (e: StorageEvent) => {
      if (e.key === STORE_KEY) onPulse();
    };
    window.addEventListener('storage', onStorage);
    return () => {
      set?.delete(onPulse);
      window.removeEventListener('storage', onStorage);
    };
  },

  async listGroups(): Promise<Group[]> {
    return [...loadStore().groups].sort((a, b) => b.created_at.localeCompare(a.created_at));
  },

  async createGroup(input): Promise<Group> {
    const store = loadStore();
    const now = new Date().toISOString();
    const grp: Group = {
      id: uid(),
      name: input.name.trim(),
      code: input.code.trim().toUpperCase(),
      subject: input.subject.trim(),
      description: input.description.trim(),
      is_archived: false,
      created_at: now,
      updated_at: now,
    };
    store.groups.unshift(grp);
    saveStore(store);
    return grp;
  },

  async updateGroup(id, input): Promise<Group> {
    const store = loadStore();
    const grp = store.groups.find((g) => g.id === id);
    if (!grp) throw new Error('GROUP_NOT_FOUND');
    const nextCode = input.code !== undefined ? input.code.trim().toUpperCase() : grp.code;
    if (store.groups.some((g) => g.id !== id && g.code.toUpperCase() === nextCode)) {
      throw new Error('duplicate key value violates unique constraint "groups_code_key"');
    }
    const patch: Partial<Group> = { updated_at: new Date().toISOString() };
    if (input.name !== undefined) patch.name = input.name.trim();
    if (input.code !== undefined) patch.code = nextCode;
    if (input.subject !== undefined) patch.subject = input.subject.trim();
    if (input.description !== undefined) patch.description = input.description.trim();
    if (input.is_archived !== undefined) patch.is_archived = Boolean(input.is_archived);
    Object.assign(grp, patch);
    saveStore(store);
    return { ...grp };
  },

  async deleteGroup(id): Promise<void> {
    const store = loadStore();
    store.groups = store.groups.filter((g) => g.id !== id);
    const removedSessions = new Set(store.sessions.filter((s) => s.group_id === id).map((s) => s.id));
    store.sessions = store.sessions.filter((s) => s.group_id !== id);
    store.otps = store.otps.filter((o) => o.group_id !== id);
    store.participants = store.participants.filter((p) => !removedSessions.has(p.session_id));
    store.answers = store.answers.filter((a) => !removedSessions.has(a.session_id));
    saveStore(store);
  },

  async listQuizzes(): Promise<Quiz[]> {
    const store = loadStore();
    return store.quizzes.map((q) => {
      const qs = store.questions.filter((item) => item.quiz_id === q.id);
      const variantCounts: Record<string, number> = {};
      for (const item of qs) {
        const v = item.variant?.trim();
        if (v) variantCounts[v] = (variantCounts[v] ?? 0) + 1;
      }
      return {
        ...q,
        question_count: qs.length,
        variant_counts: variantCounts,
      };
    });
  },

  async getQuizWithQuestions(quizId): Promise<{ quiz: Quiz; questions: Question[] }> {
    const store = loadStore();
    const quiz = store.quizzes.find((q) => q.id === quizId);
    if (!quiz) throw new Error('QUIZ_NOT_FOUND');
    const questions = store.questions
      .filter((x) => x.quiz_id === quizId)
      .sort((a, b) => a.position - b.position);
    return { quiz, questions };
  },

  async createQuiz(input): Promise<Quiz> {
    const store = loadStore();
    const now = new Date().toISOString();
    const quiz: Quiz = {
      id: uid(),
      title: input.title.trim(),
      description: (input.description ?? '').trim(),
      subject: (input.subject ?? '').trim(),
      is_public: input.is_public ?? false,
      is_archived: false,
      archived_at: null,
      archive_note: null,
      show_who_voted: input.show_who_voted ?? true,
      allow_multiple_answers: input.allow_multiple_answers ?? false,
      allow_revoting: input.allow_revoting ?? false,
      shuffle_options: input.shuffle_options ?? true,
      shuffle_questions: input.shuffle_questions ?? false,
      default_time_limit_sec: input.default_time_limit_sec ?? 30,
      reveal_delay_sec: input.reveal_delay_sec ?? 6,
      show_explanation_mode: input.show_explanation_mode ?? 'always',
      auto_advance_when_all_voted: input.auto_advance_when_all_voted ?? true,
      created_at: now,
      updated_at: now,
    };
    store.quizzes.unshift(quiz);
    saveStore(store);
    return quiz;
  },

  async updateQuiz(quizId, input): Promise<Quiz> {
    const store = loadStore();
    const quiz = store.quizzes.find((q) => q.id === quizId);
    if (!quiz) throw new Error('QUIZ_NOT_FOUND');
    const { question_count: _ignored, ...clean } = input;
    Object.assign(quiz, clean, { updated_at: new Date().toISOString() });
    saveStore(store);
    return quiz;
  },

  async deleteQuiz(quizId): Promise<void> {
    const store = loadStore();
    store.quizzes = store.quizzes.filter((q) => q.id !== quizId);
    store.questions = store.questions.filter((x) => x.quiz_id !== quizId);
    saveStore(store);
  },

  async archiveQuiz(
    quizId: string,
    options?: {
      note?: string | null;
      createReplacement?: boolean;
      keepPublicOnNew?: boolean;
    }
  ): Promise<{ archivedQuizId: string; replacementQuizId: string | null }> {
    const store = loadStore();
    const quiz = store.quizzes.find((q) => q.id === quizId);
    if (!quiz) throw new Error('QUIZ_NOT_FOUND');
    const now = new Date().toISOString();
    quiz.is_archived = true;
    quiz.is_public = false;
    quiz.archived_at = now;
    if (options?.note?.trim()) {
      quiz.archive_note = options.note.trim().slice(0, 240);
    }
    quiz.updated_at = now;

    let replacementQuizId: string | null = null;
    if (options?.createReplacement) {
      const fresh: Quiz = {
        ...quiz,
        id: uid(),
        is_archived: false,
        archived_at: null,
        archive_note: null,
        is_public: Boolean(options.keepPublicOnNew),
        created_at: now,
        updated_at: now,
      };
      store.quizzes.unshift(fresh);
      replacementQuizId = fresh.id;
    }

    saveStore(store);
    return { archivedQuizId: quiz.id, replacementQuizId };
  },

  async restoreQuiz(quizId: string): Promise<void> {
    const store = loadStore();
    const quiz = store.quizzes.find((q) => q.id === quizId);
    if (!quiz) throw new Error('QUIZ_NOT_FOUND');
    quiz.is_archived = false;
    quiz.archived_at = null;
    quiz.updated_at = new Date().toISOString();
    saveStore(store);
  },

  async saveQuizQuestions(quizId, drafts: QuestionDraft[]): Promise<Question[]> {
    const store = loadStore();
    const remaining = store.questions.filter((q) => q.quiz_id !== quizId);
    const saved: Question[] = drafts.map((d, idx) => ({
      id: d.id ?? uid(),
      quiz_id: quizId,
      position: idx,
      variant: d.variant?.trim() || null,
      prompt: d.prompt.trim(),
      image_url: d.image_url,
      options: d.options,
      correct_option_ids: d.correct_option_ids,
      allow_multiple_override: d.allow_multiple_override,
      time_limit_sec: d.time_limit_sec,
      explanation: d.explanation,
      explanation_attachment_url: d.explanation_attachment_url,
      explanation_attachment_name: d.explanation_attachment_name,
      points: d.points || 1,
    }));
    store.questions = [...remaining, ...saved];
    saveStore(store);
    return saved;
  },

  async uploadQuizAsset(file: File): Promise<{ url: string; name: string }> {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve({ url: String(reader.result), name: file.name });
      reader.onerror = () => reject(new Error('Failed to read file'));
      reader.readAsDataURL(file);
    });
  },

  async listSessions(groupId?: string): Promise<QuizSession[]> {
    const store = loadStore();
    return store.sessions
      .filter((s) => (!groupId ? true : s.group_id === groupId))
      .map((s) => ({
        ...s,
        group_name: store.groups.find((g) => g.id === s.group_id)?.name,
        quiz_title: store.quizzes.find((q) => q.id === s.quiz_id)?.title,
        participant_count: store.participants.filter((p) => p.session_id === s.id).length,
      }))
      .sort((a, b) => b.created_at.localeCompare(a.created_at));
  },

  async createSession(input: {
    group_id: string;
    quiz_id: string;
    title: string;
    mode: SessionMode;
    closes_at: string | null;
    allow_student_start: boolean;
    min_ready_to_start: number;
    question_count: number | null;
    question_selection_mode: QuestionSelectionMode;
    randomize_per_participant: boolean;
    selected_variants: string[] | null;
    assign_variant_per_participant: boolean;
    question_range_start?: number | null;
    question_range_end?: number | null;
  }): Promise<QuizSession> {
    const store = loadStore();
    const quiz = store.quizzes.find((q) => q.id === input.quiz_id);
    if (!quiz) throw new Error('QUIZ_NOT_FOUND');

    const cleanVariants =
      input.selected_variants && input.selected_variants.length > 0
        ? Array.from(new Set(input.selected_variants.map((v) => v.trim()).filter(Boolean)))
        : null;

    const allQuestions = store.questions
      .filter((q) => q.quiz_id === quiz.id)
      .sort((a, b) => a.position - b.position);

    const eligibleQuestions = cleanVariants
      ? allQuestions.filter((q) => q.variant && cleanVariants.includes(q.variant))
      : allQuestions;

    const distinctVariants = Array.from(
      new Set(eligibleQuestions.map((q) => q.variant?.trim()).filter((v): v is string => Boolean(v)))
    );

    const selMode = input.question_selection_mode ?? 'range_ordered';
    const assignTicket =
      input.mode === 'self_paced' && input.assign_variant_per_participant && distinctVariants.length >= 2;
    const perPart =
      input.mode === 'self_paced' && input.randomize_per_participant && selMode !== 'range_ordered';

    const baselineIds = assignTicket
      ? eligibleQuestions.filter((q) => q.variant === distinctVariants[0]).map((q) => q.id)
      : eligibleQuestions.map((q) => q.id);

    if (baselineIds.length === 0) throw new Error('QUIZ_HAS_NO_QUESTIONS');
    const qs = selectQuestionIds(
      baselineIds,
      input.question_count,
      selMode,
      Math.random,
      input.question_range_start,
      input.question_range_end
    );

    const now = new Date().toISOString();
    const session: QuizSession = {
      id: uid(),
      group_id: input.group_id,
      quiz_id: input.quiz_id,
      title: input.title.trim(),
      mode: input.mode,
      status: input.mode === 'self_paced' ? 'active' : 'lobby',
      question_order: qs,
      question_count: qs.length,
      question_selection_mode: selMode,
      randomize_per_participant: perPart,
      selected_variants: cleanVariants,
      assign_variant_per_participant: assignTicket,
      question_range_start: input.question_range_start ?? null,
      question_range_end: input.question_range_end ?? null,
      current_question_index: 0,
      question_started_at: null,
      question_ends_at: null,
      reveal_ends_at: null,
      paused_remaining_ms: null,
      paused_from_status: null,
      closes_at: input.closes_at,
      allow_student_start: input.allow_student_start,
      min_ready_to_start: input.min_ready_to_start,
      started_at: input.mode === 'self_paced' ? now : null,
      finished_at: null,
      created_at: now,
    };
    store.sessions.unshift(session);
    saveStore(store);
    return session;
  },

  async deleteSession(sessionId): Promise<void> {
    const store = loadStore();
    store.sessions = store.sessions.filter((s) => s.id !== sessionId);
    store.participants = store.participants.filter((p) => p.session_id !== sessionId);
    store.answers = store.answers.filter((a) => a.session_id !== sessionId);
    saveStore(store);
  },

  async controlSession(sessionId, action): Promise<QuizSession> {
    const store = loadStore();
    const session = store.sessions.find((s) => s.id === sessionId);
    if (!session) throw new Error('SESSION_NOT_FOUND');

    if (action === 'tick') {
      advanceDemoSync(store, session);
      saveStore(store);
      return session;
    }

    const quiz = store.quizzes.find((q) => q.id === session.quiz_id)!;
    const nowMs = Date.now();
    const nowIso = new Date(nowMs).toISOString();

    if (action === 'start') {
      const q = store.questions.find((x) => x.id === session.question_order[0]);
      const limit = q?.time_limit_sec ?? quiz.default_time_limit_sec;
      session.status = 'active';
      session.current_question_index = 0;
      session.started_at = session.started_at ?? nowIso;
      session.finished_at = null;
      session.question_started_at = session.mode === 'sync' ? nowIso : null;
      session.question_ends_at = session.mode === 'sync' ? new Date(nowMs + limit * 1000).toISOString() : null;
      session.reveal_ends_at = null;
    } else if (action === 'reveal') {
      session.status = 'revealing';
      session.reveal_ends_at = new Date(nowMs + quiz.reveal_delay_sec * 1000).toISOString();
    } else if (action === 'next') {
      const nextIdx = session.current_question_index + 1;
      if (nextIdx >= session.question_order.length) {
        session.status = 'finished';
        session.finished_at = nowIso;
        session.question_ends_at = null;
        session.reveal_ends_at = null;
      } else {
        const q = store.questions.find((x) => x.id === session.question_order[nextIdx]);
        const limit = q?.time_limit_sec ?? quiz.default_time_limit_sec;
        session.status = 'active';
        session.current_question_index = nextIdx;
        session.question_started_at = nowIso;
        session.question_ends_at = new Date(nowMs + limit * 1000).toISOString();
        session.reveal_ends_at = null;
      }
    } else if (action === 'pause') {
      if (session.status === 'active' && session.question_ends_at) {
        session.paused_remaining_ms = Math.max(1000, Date.parse(session.question_ends_at) - nowMs);
        session.paused_from_status = 'active';
        session.status = 'paused';
        session.question_ends_at = null;
      } else if (session.status === 'revealing' && session.reveal_ends_at) {
        session.paused_remaining_ms = Math.max(1000, Date.parse(session.reveal_ends_at) - nowMs);
        session.paused_from_status = 'revealing';
        session.status = 'paused';
        session.reveal_ends_at = null;
      }
    } else if (action === 'resume' && session.status === 'paused') {
      const rem = session.paused_remaining_ms ?? 10000;
      if (session.paused_from_status === 'revealing') {
        session.status = 'revealing';
        session.reveal_ends_at = new Date(nowMs + rem).toISOString();
      } else {
        session.status = 'active';
        session.question_ends_at = new Date(nowMs + rem).toISOString();
      }
      session.paused_remaining_ms = null;
      session.paused_from_status = null;
    } else if (action === 'finish') {
      session.status = 'finished';
      session.finished_at = nowIso;
      session.question_ends_at = null;
      session.reveal_ends_at = null;
    } else if (action === 'restart') {
      store.answers = store.answers.filter((a) => a.session_id !== sessionId);
      const allQuizQs = store.questions
        .filter((q) => q.quiz_id === session.quiz_id)
        .sort((a, b) => a.position - b.position);
      const eligibleQs =
        session.selected_variants && session.selected_variants.length > 0
          ? allQuizQs.filter((q) => q.variant && session.selected_variants!.includes(q.variant))
          : allQuizQs;
      const distinctVars = Array.from(
        new Set(eligibleQs.map((q) => q.variant?.trim()).filter((v): v is string => Boolean(v)))
      );
      const selMode = session.question_selection_mode ?? 'range_ordered';
      const cnt = session.question_count ?? session.question_order.length;
      const baselineIds =
        session.mode === 'self_paced' && session.assign_variant_per_participant && distinctVars.length > 0
          ? eligibleQs.filter((q) => q.variant === distinctVars[0]).map((q) => q.id)
          : eligibleQs.map((q) => q.id);
      session.question_order = selectQuestionIds(
        baselineIds,
        cnt,
        selMode,
        Math.random,
        session.question_range_start,
        session.question_range_end
      );

      const sessionParticipants = store.participants.filter((p) => p.session_id === sessionId);
      sessionParticipants.forEach((p, idx) => {
        p.is_ready = false;
        if (session.mode === 'self_paced' && session.assign_variant_per_participant && distinctVars.length > 0) {
          const picked = distinctVars[idx % distinctVars.length];
          p.assigned_variant = picked;
          const varIds = eligibleQs.filter((q) => q.variant === picked).map((q) => q.id);
          p.question_order = selectQuestionIds(
            varIds,
            cnt,
            selMode,
            Math.random,
            session.question_range_start,
            session.question_range_end
          );
        } else {
          p.assigned_variant = null;
          p.question_order =
            session.mode === 'self_paced' && session.randomize_per_participant
              ? selectQuestionIds(
                  eligibleQs.map((q) => q.id),
                  cnt,
                  selMode,
                  Math.random,
                  session.question_range_start,
                  session.question_range_end
                )
              : null;
        }
        p.self_paced_question_index = 0;
        p.self_paced_question_started_at = session.mode === 'self_paced' ? nowIso : null;
        p.self_paced_revealed_at = null;
        p.self_paced_finished_at = null;
      });
      session.status = session.mode === 'self_paced' ? 'active' : 'lobby';
      session.current_question_index = 0;
      session.started_at = session.mode === 'self_paced' ? nowIso : null;
      session.finished_at = null;
      session.question_started_at = null;
      session.question_ends_at = null;
      session.reveal_ends_at = null;
    }

    saveStore(store);
    notifyPulse(sessionId);
    return session;
  },

  async getAdminSessionMonitor(sessionId): Promise<AdminSessionMonitorData> {
    const store = loadStore();
    const session = store.sessions.find((s) => s.id === sessionId);
    if (!session) throw new Error('SESSION_NOT_FOUND');
    advanceDemoSync(store, session);
    saveStore(store);

    const group = store.groups.find((g) => g.id === session.group_id)!;
    const quiz = store.quizzes.find((q) => q.id === session.quiz_id)!;
    const questions = session.question_order
      .map((id) => store.questions.find((q) => q.id === id))
      .filter((q): q is Question => Boolean(q));
    const participants = store.participants.filter((p) => p.session_id === sessionId);
    const currentQ = questions[session.current_question_index];
    const currentAnswers = currentQ
      ? store.answers.filter((a) => a.session_id === sessionId && a.question_id === currentQ.id)
      : [];
    const answeredIds = new Set(currentAnswers.map((a) => a.participant_id));

    const currentVotes: OptionVoteSummary[] = currentQ
      ? currentQ.options.map((opt) => {
          const matches = currentAnswers.filter((a) => a.selected_option_ids.includes(opt.id));
          return {
            option_id: opt.id,
            count: matches.length,
            voters: matches.map((a) => participants.find((p) => p.id === a.participant_id)?.display_name ?? 'Student'),
          };
        })
      : [];

    return {
      server_now: new Date().toISOString(),
      session,
      group,
      quiz,
      questions,
      participants: participants.map((p) => ({
        id: p.id,
        display_name: p.display_name,
        student_identifier: p.student_identifier,
        is_ready: p.is_ready,
        assigned_variant: p.assigned_variant ?? null,
        self_paced_question_index: p.self_paced_question_index,
        self_paced_finished_at: p.self_paced_finished_at,
        joined_at: p.joined_at,
        answered_current: answeredIds.has(p.id),
      })),
      otps: store.otps.filter(
        (o) => o.group_id === session.group_id && o.is_active && (!o.session_id || o.session_id === sessionId)
      ),
      current_question_votes: currentVotes,
      current_answered_count: answeredIds.size,
    };
  },

  async listOtps(groupId, sessionId): Promise<OtpCode[]> {
    const store = loadStore();
    return store.otps
      .filter((o) => o.group_id === groupId && (!sessionId || !o.session_id || o.session_id === sessionId))
      .sort((a, b) => b.created_at.localeCompare(a.created_at));
  },

  async generateOtps(input: GenerateOtpInput): Promise<OtpCode[]> {
    const store = loadStore();
    const now = new Date().toISOString();
    const created: OtpCode[] = [];
    const count =
      input.otp_type === 'single_use' && input.entries && input.entries.length > 0
        ? input.entries.length
        : Math.max(1, Math.min(200, input.count));

    for (let i = 0; i < count; i++) {
      const entry = input.otp_type === 'single_use' && input.entries ? input.entries[i] : undefined;
      let code = randomOtp();
      while (store.otps.some((o) => o.code === code)) {
        code = randomOtp();
      }
      const otp: OtpCode = {
        id: uid(),
        group_id: input.group_id,
        session_id: input.session_id,
        code,
        otp_type: input.otp_type,
        label: input.label || null,
        assigned_student_name: entry?.name?.trim() || null,
        assigned_student_id: entry?.student_id?.trim() || null,
        max_uses: input.otp_type === 'single_use' ? 1 : input.max_uses,
        used_count: 0,
        expires_at: input.expires_at,
        is_active: true,
        created_at: now,
      };
      store.otps.unshift(otp);
      created.push(otp);
    }
    saveStore(store);
    return created;
  },

  async toggleOtpActive(otpId, isActive): Promise<void> {
    const store = loadStore();
    const otp = store.otps.find((o) => o.id === otpId);
    if (otp) {
      otp.is_active = isActive;
      saveStore(store);
    }
  },

  async deleteOtp(otpId): Promise<void> {
    const store = loadStore();
    store.otps = store.otps.filter((o) => o.id !== otpId);
    saveStore(store);
  },

  async listPublicQuizzes(): Promise<PublicQuizSummary[]> {
    const store = loadStore();
    return store.quizzes
      .filter((qz) => Boolean(qz.is_public) && !qz.is_archived)
      .map((qz) => {
        const qs = store.questions
          .filter((q) => q.quiz_id === qz.id)
          .sort((a, b) => a.position - b.position);
        const variantCounts: Record<string, number> = {};
        for (const item of qs) {
          const v = item.variant?.trim();
          if (v) variantCounts[v] = (variantCounts[v] ?? 0) + 1;
        }
        return {
          id: qz.id,
          title: qz.title,
          description: qz.description,
          subject: qz.subject,
          is_public: true,
          allow_multiple_answers: qz.allow_multiple_answers,
          shuffle_options: qz.shuffle_options,
          default_time_limit_sec: qz.default_time_limit_sec,
          show_explanation_mode: qz.show_explanation_mode,
          question_count: qs.length,
          variant_counts: variantCounts,
          updated_at: qz.updated_at,
        };
      })
      .filter((item) => item.question_count > 0)
      .sort((a, b) => b.updated_at.localeCompare(a.updated_at));
  },

  async getPublicQuizPractice(quizId: string): Promise<PublicQuizPracticeBundle> {
    const store = loadStore();
    const quiz = store.quizzes.find(
      (q) => q.id === quizId && Boolean(q.is_public) && !q.is_archived
    );
    if (!quiz) throw new Error('QUIZ_NOT_PUBLIC');
    const questions = store.questions
      .filter((q) => q.quiz_id === quizId)
      .sort((a, b) => a.position - b.position);
    return { quiz, questions };
  },

  // Live Kahoot Arena (Local Preview Mode with BroadcastChannel cross-tab sync)
  async listLiveGames(): Promise<LiveGameSummary[]> {
    const store = loadStore();
    const games = store.liveGames ?? [];
    const players = store.livePlayers ?? [];
    return games
      .map((g) => ({
        id: g.id,
        pin: g.pin,
        quiz_id: g.quiz_id,
        title: g.title,
        phase: g.phase,
        question_index: g.question_index,
        total_questions: g.question_order.length,
        player_count: players.filter((p) => p.game_id === g.id).length,
        show_question_on_player: g.show_question_on_player,
        question_time_sec: g.question_time_sec,
        double_points_every: g.double_points_every,
        auto_advance_sec: g.auto_advance_sec ?? 4,
        created_at: g.created_at,
      }))
      .sort((a, b) => b.created_at.localeCompare(a.created_at));
  },

  async createLiveGame(
    input: CreateLiveGameInput
  ): Promise<{ id: string; pin: string; title: string; total_questions: number }> {
    const store = loadStore();
    store.liveGames = store.liveGames ?? [];
    store.livePlayers = store.livePlayers ?? [];
    store.liveAnswers = store.liveAnswers ?? [];

    const quiz = store.quizzes.find((q) => q.id === input.quiz_id);
    if (!quiz) throw new Error('QUIZ_NOT_FOUND');

    const cleanVariants =
      input.selected_variants && input.selected_variants.length > 0
        ? Array.from(new Set(input.selected_variants.map((v) => v.trim()).filter(Boolean)))
        : null;

    const allQuestions = store.questions
      .filter((q) => q.quiz_id === quiz.id)
      .sort((a, b) => a.position - b.position);
    const eligible = cleanVariants
      ? allQuestions.filter((q) => q.variant && cleanVariants.includes(q.variant.trim()))
      : allQuestions;
    const order = selectQuestionIds(
      eligible.map((q) => q.id),
      input.question_count,
      input.selection_mode,
      Math.random,
      input.range_start,
      input.range_end
    );
    if (order.length === 0) throw new Error('QUIZ_HAS_NO_QUESTIONS');

    let pin = String(100000 + Math.floor(Math.random() * 900000));
    while (store.liveGames.some((g) => g.pin === pin)) {
      pin = String(100000 + Math.floor(Math.random() * 900000));
    }

    const game: DemoLiveGame = {
      id: uid(),
      pin,
      quiz_id: quiz.id,
      title: input.title?.trim() || quiz.title,
      phase: 'lobby',
      question_order: order,
      question_index: -1,
      question_started_at: null,
      question_ends_at: null,
      question_time_sec: Math.min(180, Math.max(5, input.time_per_question || 20)),
      double_points_every: Math.max(0, input.double_points_every || 0),
      show_question_on_player: Boolean(input.show_question_on_player),
      allow_custom_avatar: input.allow_custom_avatar !== false,
      allow_late_join: input.allow_late_join !== false,
      is_paused: false,
      paused_remaining_ms: null,
      auto_advance_sec: Math.min(30, Math.max(0, input.auto_advance_sec ?? 4)),
      reveal_ends_at: null,
      created_at: new Date().toISOString(),
    };

    store.liveGames.unshift(game);
    saveStore(store);
    broadcastDemoLivePulse(pin);
    return { id: game.id, pin: game.pin, title: game.title, total_questions: order.length };
  },

  async deleteLiveGame(pin: string): Promise<void> {
    const store = loadStore();
    const cleanPin = pin.replace(/[^0-9]/g, '');
    const target = (store.liveGames ?? []).find((g) => g.pin === cleanPin);
    store.liveGames = (store.liveGames ?? []).filter((g) => g.pin !== cleanPin);
    if (target) {
      store.livePlayers = (store.livePlayers ?? []).filter((p) => p.game_id !== target.id);
      store.liveAnswers = (store.liveAnswers ?? []).filter((a) => a.game_id !== target.id);
    }
    saveStore(store);
    broadcastDemoLivePulse(cleanPin);
  },

  async liveHostNext(pin: string): Promise<LiveGameView> {
    const store = loadStore();
    const cleanPin = pin.replace(/[^0-9]/g, '');
    const game = (store.liveGames ?? []).find((g) => g.pin === cleanPin);
    if (!game) throw new Error('LIVE_GAME_NOT_FOUND');

    const nowMs = Date.now();
    const nowIso = new Date(nowMs).toISOString();

    if (game.phase === 'lobby' || game.phase === 'reveal') {
      const nextIdx = game.question_index + 1;
      if (nextIdx < game.question_order.length) {
        const q = store.questions.find((x) => x.id === game.question_order[nextIdx]);
        const qTime =
          q?.time_limit_sec && q.time_limit_sec >= 5 && q.time_limit_sec <= 180
            ? q.time_limit_sec
            : game.question_time_sec;
        game.phase = 'question';
        game.question_index = nextIdx;
        game.question_started_at = nowIso;
        game.question_ends_at = new Date(nowMs + qTime * 1000).toISOString();
        game.reveal_ends_at = null;
        game.is_paused = false;
        game.paused_remaining_ms = null;
      } else {
        game.phase = 'final';
        game.question_ends_at = null;
        game.reveal_ends_at = null;
        game.is_paused = false;
        game.paused_remaining_ms = null;
      }
    } else if (game.phase === 'question') {
      revealDemoLiveGame(store, game);
    }

    saveStore(store);
    broadcastDemoLivePulse(cleanPin, game.phase);
    return buildDemoLiveView(store, game, 'host', null);
  },

  async liveTogglePause(pin: string): Promise<LiveGameView> {
    const store = loadStore();
    const cleanPin = pin.replace(/[^0-9]/g, '');
    const game = (store.liveGames ?? []).find((g) => g.pin === cleanPin);
    if (!game) throw new Error('LIVE_GAME_NOT_FOUND');
    if (game.phase !== 'question' && game.phase !== 'reveal') {
      return buildDemoLiveView(store, game, 'host', null);
    }

    const nowMs = Date.now();
    const hasNext = game.question_index + 1 < game.question_order.length;
    if (!game.is_paused) {
      if (game.phase === 'question') {
        const endMs = game.question_ends_at ? Date.parse(game.question_ends_at) : nowMs;
        game.paused_remaining_ms = Math.max(1000, endMs - nowMs);
        game.question_ends_at = null;
      } else {
        const endMs = game.reveal_ends_at ? Date.parse(game.reveal_ends_at) : 0;
        game.paused_remaining_ms = endMs > nowMs ? Math.max(1000, endMs - nowMs) : 0;
        game.reveal_ends_at = null;
      }
      game.is_paused = true;
      saveStore(store);
      broadcastDemoLivePulse(cleanPin, 'paused');
    } else {
      const remMs = Math.max(0, game.paused_remaining_ms ?? 0);
      if (game.phase === 'question') {
        const q = store.questions.find((x) => x.id === game.question_order[game.question_index]);
        const qTime =
          q?.time_limit_sec && q.time_limit_sec >= 5 && q.time_limit_sec <= 180
            ? q.time_limit_sec
            : game.question_time_sec;
        const clamped = Math.max(1000, Math.min(qTime * 1000, remMs));
        game.question_started_at = new Date(nowMs - Math.max(0, qTime * 1000 - clamped)).toISOString();
        game.question_ends_at = new Date(nowMs + clamped).toISOString();
      } else {
        game.reveal_ends_at =
          hasNext && remMs > 0 ? new Date(nowMs + Math.max(1000, remMs)).toISOString() : null;
      }
      game.is_paused = false;
      game.paused_remaining_ms = null;
      saveStore(store);
      broadcastDemoLivePulse(cleanPin, 'resumed');
    }
    return buildDemoLiveView(store, game, 'host', null);
  },

  async liveFinishEarly(pin: string): Promise<LiveGameView> {
    const store = loadStore();
    const cleanPin = pin.replace(/[^0-9]/g, '');
    const game = (store.liveGames ?? []).find((g) => g.pin === cleanPin);
    if (!game) throw new Error('LIVE_GAME_NOT_FOUND');

    if (game.phase === 'question') {
      revealDemoLiveGame(store, game);
    }
    if (game.phase !== 'final') {
      game.phase = 'final';
      game.question_ends_at = null;
      game.reveal_ends_at = null;
      game.is_paused = false;
      game.paused_remaining_ms = null;
      saveStore(store);
      broadcastDemoLivePulse(cleanPin, 'final');
    }
    return buildDemoLiveView(store, game, 'host', null);
  },

  async liveGetAnalytics(pin: string): Promise<LiveGameAnalytics> {
    const store = loadStore();
    const cleanPin = pin.replace(/[^0-9]/g, '');
    const game = (store.liveGames ?? []).find((g) => g.pin === cleanPin);
    if (!game) throw new Error('LIVE_GAME_NOT_FOUND');

    const players = (store.livePlayers ?? []).filter((p) => p.game_id === game.id);
    const answers = (store.liveAnswers ?? []).filter((a) => a.game_id === game.id);
    const maxAnsIdx = answers.reduce((m, a) => Math.max(m, a.question_index + 1), 0);
    const played = Math.max(
      game.question_index >= 0 ? Math.min(game.question_order.length, game.question_index + 1) : 0,
      maxAnsIdx
    );

    const leaderboard = [...players]
      .sort((a, b) => b.score - a.score || a.joined_at.localeCompare(b.joined_at))
      .map((p, idx) => {
        const pAns = answers.filter((a) => a.player_id === p.id);
        const correct = pAns.filter((a) => a.is_correct === true).length;
        const incorrect = pAns.filter((a) => a.is_correct === false).length;
        const avgMs = pAns.length
          ? Math.round(pAns.reduce((s, a) => s + a.response_time_ms, 0) / pAns.length)
          : 0;
        return {
          rank: idx + 1,
          id: p.id,
          nickname: p.nickname,
          score: p.score,
          streak: p.streak,
          correct_count: correct,
          incorrect_count: incorrect,
          unanswered_count: Math.max(0, played - (correct + incorrect)),
          accuracy_pct: played > 0 ? Math.round((correct / played) * 1000) / 10 : 0,
          avg_time_ms: avgMs,
        };
      });

    const allQuizQs = store.questions
      .filter((x) => x.quiz_id === game.quiz_id)
      .sort((a, b) => a.position - b.position);

    const questions = game.question_order.slice(0, played).map((qid, qIdx) => {
      const q = store.questions.find((x) => x.id === qid);
      const qAns = answers.filter((a) => a.question_index === qIdx);
      const correct = qAns.filter((a) => a.is_correct === true).length;
      const incorrect = qAns.filter((a) => a.is_correct === false).length;
      const avgMs = qAns.length
        ? Math.round(qAns.reduce((s, a) => s + a.response_time_ms, 0) / qAns.length)
        : 0;
      const bankNum = q ? allQuizQs.findIndex((x) => x.id === q.id) + 1 : null;
      return {
        index: qIdx,
        bank_number: bankNum && bankNum > 0 ? bankNum : null,
        variant: q?.variant ?? null,
        prompt: q?.prompt ?? '',
        answered_count: qAns.length,
        correct_count: correct,
        incorrect_count: incorrect,
        unanswered_count: Math.max(0, players.length - qAns.length),
        accuracy_pct: qAns.length > 0 ? Math.round((correct / qAns.length) * 1000) / 10 : 0,
        avg_time_ms: avgMs,
        options: (q?.options ?? []).map((opt) => ({
          id: opt.id,
          text: opt.text,
          is_correct: Boolean(q?.correct_option_ids.includes(opt.id)),
          vote_count: qAns.filter((a) => a.option_id === opt.id).length,
        })),
      };
    });

    return {
      pin: game.pin,
      title: game.title,
      total_questions: game.question_order.length,
      questions_played: played,
      player_count: players.length,
      leaderboard,
      questions,
    };
  },

  async liveCheckGameSettings(pin: string): Promise<LiveGameSettingsCheck> {
    const store = loadStore();
    const cleanPin = pin.replace(/[^0-9]/g, '');
    const game = (store.liveGames ?? []).find((g) => g.pin === cleanPin);
    if (!game) {
      return { exists: false, phase: null, allow_custom_avatar: true, allow_late_join: true };
    }
    return {
      exists: true,
      phase: game.phase,
      allow_custom_avatar: game.allow_custom_avatar !== false,
      allow_late_join: game.allow_late_join !== false,
    };
  },

  async liveJoinPlayer(
    pin: string,
    nickname: string,
    avatar: number,
    existingToken?: string | null,
    avatarUrl?: string | null
  ): Promise<LiveJoinResult> {
    const store = loadStore();
    store.livePlayers = store.livePlayers ?? [];
    const cleanPin = pin.replace(/[^0-9]/g, '');
    const game = (store.liveGames ?? []).find((g) => g.pin === cleanPin);
    if (!game) throw new Error('LIVE_GAME_NOT_FOUND');

    if (existingToken) {
      const existing = store.livePlayers.find(
        (p) => p.game_id === game.id && p.player_token === existingToken
      );
      if (existing) {
        return {
          player_id: existing.id,
          player_token: existing.player_token,
          pin: game.pin,
          nickname: existing.nickname,
          avatar: existing.avatar,
          avatar_url: existing.avatar_url ?? null,
        };
      }
    }

    if (game.phase === 'final' || (game.phase !== 'lobby' && game.allow_late_join === false)) {
      throw new Error('LIVE_GAME_ALREADY_STARTED');
    }
    const cleanNick = nickname.trim().slice(0, 20);
    if (!cleanNick) throw new Error('NICKNAME_REQUIRED');
    if (
      store.livePlayers.some(
        (p) => p.game_id === game.id && p.nickname.toLowerCase() === cleanNick.toLowerCase()
      )
    ) {
      throw new Error('NICKNAME_TAKEN');
    }

    const allowPhoto = game.allow_custom_avatar !== false;
    const cleanAvatarUrl =
      allowPhoto &&
      typeof avatarUrl === 'string' &&
      avatarUrl.length <= 24000 &&
      /^data:image\/(webp|jpeg|png);base64,[A-Za-z0-9+/=]+$/.test(avatarUrl)
        ? avatarUrl
        : null;

    const player: DemoLivePlayer = {
      id: uid(),
      game_id: game.id,
      nickname: cleanNick,
      avatar: Math.min(19, Math.max(0, Math.floor(avatar || 0))),
      avatar_url: cleanAvatarUrl,
      player_token: uid() + '-' + Math.random().toString(36).slice(2, 10),
      score: 0,
      streak: 0,
      last_ok: null,
      last_pts: 0,
      last_picked: null,
      joined_at: new Date().toISOString(),
    };
    store.livePlayers.push(player);
    saveStore(store);
    broadcastDemoLivePulse(cleanPin, 'player_joined');

    return {
      player_id: player.id,
      player_token: player.player_token,
      pin: game.pin,
      nickname: player.nickname,
      avatar: player.avatar,
      avatar_url: player.avatar_url ?? null,
    };
  },

  async liveClearPlayerAvatar(pin: string, playerId: string): Promise<void> {
    const store = loadStore();
    const cleanPin = pin.replace(/[^0-9]/g, '');
    const game = (store.liveGames ?? []).find((g) => g.pin === cleanPin);
    if (!game) throw new Error('LIVE_GAME_NOT_FOUND');
    const target = (store.livePlayers ?? []).find(
      (p) => p.game_id === game.id && p.id === playerId
    );
    if (target) {
      target.avatar_url = null;
      saveStore(store);
      broadcastDemoLivePulse(cleanPin, 'avatar_cleared');
    }
  },

  async liveLeavePlayer(playerToken: string): Promise<void> {
    const store = loadStore();
    const target = (store.livePlayers ?? []).find((p) => p.player_token === playerToken);
    if (!target) return;
    const game = (store.liveGames ?? []).find((g) => g.id === target.game_id);
    if (!game || game.phase !== 'lobby') return;
    store.livePlayers = (store.livePlayers ?? []).filter((p) => p.id !== target.id);
    saveStore(store);
    broadcastDemoLivePulse(game.pin, 'player_left');
  },

  async liveRemovePlayer(pin: string, playerId: string): Promise<void> {
    const store = loadStore();
    const cleanPin = pin.replace(/[^0-9]/g, '');
    const game = (store.liveGames ?? []).find((g) => g.pin === cleanPin);
    if (!game || game.phase !== 'lobby') return;
    store.livePlayers = (store.livePlayers ?? []).filter(
      (p) => !(p.game_id === game.id && p.id === playerId)
    );
    saveStore(store);
    broadcastDemoLivePulse(cleanPin, 'player_removed');
  },

  async liveSubmitAnswer(playerToken: string, optionId: string): Promise<LiveGameView> {
    const store = loadStore();
    store.liveAnswers = store.liveAnswers ?? [];
    const player = (store.livePlayers ?? []).find((p) => p.player_token === playerToken);
    if (!player) throw new Error('INVALID_PLAYER_TOKEN');
    const game = (store.liveGames ?? []).find((g) => g.id === player.game_id);
    if (!game) throw new Error('LIVE_GAME_NOT_FOUND');

    if (game.phase === 'question' && !game.is_paused) {
      const nowMs = Date.now();
      let revealed = false;
      if (game.question_ends_at && nowMs > Date.parse(game.question_ends_at) + 1000) {
        revealDemoLiveGame(store, game);
        revealed = true;
      } else {
        const already = store.liveAnswers.some(
          (a) =>
            a.game_id === game.id &&
            a.question_index === game.question_index &&
            a.player_id === player.id
        );
        if (!already) {
          const qid = game.question_order[game.question_index];
          const startedMs = game.question_started_at ? Date.parse(game.question_started_at) : nowMs;
          store.liveAnswers.push({
            id: uid(),
            game_id: game.id,
            question_id: qid,
            question_index: game.question_index,
            player_id: player.id,
            option_id: optionId,
            response_time_ms: Math.max(0, nowMs - startedMs),
            is_correct: null,
            points_earned: 0,
          });
          const totalPlayers = (store.livePlayers ?? []).filter((p) => p.game_id === game.id).length;
          const answered = store.liveAnswers.filter(
            (a) => a.game_id === game.id && a.question_index === game.question_index
          ).length;
          if (totalPlayers > 0 && answered >= totalPlayers) {
            revealDemoLiveGame(store, game);
            revealed = true;
          }
        }
      }
      saveStore(store);
      broadcastDemoLivePulse(game.pin, revealed ? 'reveal' : 'answer');
    }

    return buildDemoLiveView(store, game, 'player', playerToken);
  },

  async liveGetView(
    pin: string,
    role: 'host' | 'display' | 'player',
    playerToken?: string | null
  ): Promise<LiveGameView> {
    const store = loadStore();
    const cleanPin = pin.replace(/[^0-9]/g, '');
    const game = (store.liveGames ?? []).find((g) => g.pin === cleanPin);
    if (!game) throw new Error('LIVE_GAME_NOT_FOUND');

    if (
      !game.is_paused &&
      game.phase === 'question' &&
      game.question_ends_at &&
      Date.now() >= Date.parse(game.question_ends_at)
    ) {
      revealDemoLiveGame(store, game);
      saveStore(store);
      broadcastDemoLivePulse(cleanPin, 'reveal');
    }

    if (
      !game.is_paused &&
      game.phase === 'reveal' &&
      game.reveal_ends_at &&
      Date.now() >= Date.parse(game.reveal_ends_at)
    ) {
      advanceDemoLiveFromReveal(store, game);
      saveStore(store);
      broadcastDemoLivePulse(cleanPin, game.phase);
    }

    return buildDemoLiveView(store, game, role, playerToken ?? null);
  },

  subscribeLiveGamePulse(pin: string, onPulse: (event?: string) => void): () => void {
    const cleanPin = pin.replace(/[^0-9]/g, '');
    let set = demoLiveListeners.get(cleanPin);
    if (!set) {
      set = new Set();
      demoLiveListeners.set(cleanPin, set);
    }
    set.add(onPulse);

    const onStorage = (e: StorageEvent) => {
      if (e.key === STORE_KEY) onPulse();
    };
    window.addEventListener('storage', onStorage);

    let bc: BroadcastChannel | null = null;
    if (typeof BroadcastChannel !== 'undefined') {
      bc = new BroadcastChannel('cspu_live_arena');
      bc.onmessage = (ev) => {
        const msg = ev.data as { pin?: string; event?: string } | string;
        if (typeof msg === 'string') {
          if (msg === cleanPin) onPulse();
        } else if (msg?.pin === cleanPin) {
          onPulse(msg.event);
        }
      };
    }

    return () => {
      set?.delete(onPulse);
      window.removeEventListener('storage', onStorage);
      bc?.close();
    };
  },

  async submitContactMessage(input: SubmitContactInput): Promise<SubmitContactResult> {
    const senderName = input.sender_name.trim().slice(0, 60);
    const replyContact = input.reply_contact.trim().slice(0, 96);
    const message = input.message.trim().slice(0, 600);
    if (senderName.length < 2 || replyContact.length < 3 || message.length < 8) {
      throw new Error('CONTACT_INVALID_INPUT');
    }
    const store = loadStore();
    store.contactMessages = store.contactMessages ?? [];
    const now = new Date();
    const slipCode = `CSPU-${now.getFullYear()}-${String(1000 + Math.floor(Math.random() * 9000))}`;
    const item: ContactMessage = {
      id: uid(),
      slip_code: slipCode,
      topic: input.topic,
      sender_name: senderName,
      sender_group: input.sender_group?.trim().slice(0, 60) || null,
      reply_contact: replyContact,
      message,
      status: 'new',
      created_at: now.toISOString(),
    };
    store.contactMessages.unshift(item);
    saveStore(store);
    return {
      id: item.id,
      slip_code: item.slip_code,
      topic: item.topic,
      created_at: item.created_at,
    };
  },

  async listContactMessages(): Promise<ContactMessage[]> {
    const store = loadStore();
    return [...(store.contactMessages ?? [])].sort((a, b) => b.created_at.localeCompare(a.created_at));
  },

  async updateContactMessageStatus(id: string, status: ContactMessageStatus): Promise<void> {
    const store = loadStore();
    store.contactMessages = (store.contactMessages ?? []).map((m) =>
      m.id === id ? { ...m, status } : m
    );
    saveStore(store);
  },

  async deleteContactMessage(id: string): Promise<void> {
    const store = loadStore();
    store.contactMessages = (store.contactMessages ?? []).filter((m) => m.id !== id);
    saveStore(store);
  },

  async listAdminAuditLogs(limit = 200): Promise<AdminAuditListResult> {
    const existing = loadLocalAuditLogs();
    if (existing.length > 0) {
      return { logs: existing.slice(0, limit), dbReady: true };
    }
    const now = Date.now();
    const seeded = [
      {
        id: 'demo-audit-1',
        category: 'auth' as const,
        action: 'signin_success',
        outcome: 'success' as const,
        actor_email: 'admin@cspu.uz',
        target_type: 'admin_portal',
        ip_address: '192.168.1.24',
        user_agent: 'Chrome / Windows (1440x900)',
        details: { aal: 'aal2', ephemeral: false },
        created_at: new Date(now - 1000 * 60 * 12).toISOString(),
      },
      {
        id: 'demo-audit-2',
        category: 'auth' as const,
        action: 'signin_failed',
        outcome: 'failed' as const,
        actor_email: 'guest@example.com',
        target_type: 'admin_portal',
        reason: 'INVALID_ADMIN_CREDENTIALS',
        ip_address: '185.139.137.41',
        user_agent: 'Safari / iOS (390x844)',
        details: { attempt: 1 },
        created_at: new Date(now - 1000 * 60 * 48).toISOString(),
      },
      {
        id: 'demo-audit-3',
        category: 'session' as const,
        action: 'session_created',
        outcome: 'success' as const,
        actor_email: 'admin@cspu.uz',
        target_type: 'session',
        target_label: 'Pedagogika · 204-guruh',
        ip_address: '192.168.1.24',
        user_agent: 'Chrome / Windows (1440x900)',
        details: { mode: 'sync' },
        created_at: new Date(now - 1000 * 60 * 95).toISOString(),
      },
    ];
    return { logs: seeded, dbReady: true };
  },

  async logAdminSignInAttempt(input: {
    email?: string | null;
    action: string;
    outcome: AdminAuditOutcome;
    reason?: string | null;
    details?: Record<string, unknown>;
  }): Promise<void> {
    const dev = detectDeviceSummary();
    appendLocalAuditLog({
      category: 'auth',
      action: input.action,
      outcome: input.outcome,
      actor_email: input.email ?? null,
      target_type: 'admin_portal',
      reason: input.reason ?? null,
      ip_address: '127.0.0.1',
      user_agent: dev.userAgentShort,
      details: { browser: dev.browser, os: dev.os, ...(input.details ?? {}) },
    });
  },

  async logAdminAction(input: {
    category: AdminAuditCategory;
    action: string;
    outcome?: AdminAuditOutcome;
    targetType?: string | null;
    targetId?: string | null;
    targetLabel?: string | null;
    reason?: string | null;
    details?: Record<string, unknown>;
  }): Promise<void> {
    const dev = detectDeviceSummary();
    appendLocalAuditLog({
      category: input.category,
      action: input.action,
      outcome: input.outcome ?? 'success',
      actor_email: 'admin@cspu.uz',
      target_type: input.targetType ?? null,
      target_id: input.targetId ?? null,
      target_label: input.targetLabel ?? null,
      reason: input.reason ?? null,
      ip_address: '127.0.0.1',
      user_agent: dev.userAgentShort,
      details: { browser: dev.browser, os: dev.os, ...(input.details ?? {}) },
    });
  },

  async listCalendarReminders(): Promise<CalendarReminder[]> {
    try {
      const raw = localStorage.getItem('cspu_finals_calendar_reminders_v1');
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) return parsed as CalendarReminder[];
      }
    } catch {
      // ignore
    }
    const today = new Date().toISOString().slice(0, 10);
    return [
      {
        id: 'demo-rem-1',
        date_key: today,
        time_label: '10:00',
        title: '204-guruh yakuniy nazorat OTP kodlarini tayyorlash',
        note: 'Barcha variantlar auditdan oʻtganini qayta tekshirish.',
        color: 'yellow',
        is_done: false,
        created_at: new Date().toISOString(),
      },
    ];
  },

  async createCalendarReminder(input: CreateCalendarReminderInput): Promise<CalendarReminder> {
    const existing = await this.listCalendarReminders();
    const item: CalendarReminder = {
      id: `demo-rem-${Date.now()}`,
      date_key: input.date_key,
      time_label: input.time_label?.trim() || null,
      title: input.title.trim().slice(0, 120),
      note: input.note?.trim().slice(0, 320) || null,
      color: input.color,
      is_done: false,
      created_at: new Date().toISOString(),
    };
    try {
      localStorage.setItem('cspu_finals_calendar_reminders_v1', JSON.stringify([...existing, item]));
    } catch {
      // ignore
    }
    return item;
  },

  async updateCalendarReminder(
    id: string,
    patch: Partial<Pick<CalendarReminder, 'title' | 'note' | 'time_label' | 'color' | 'is_done' | 'date_key'>>
  ): Promise<CalendarReminder> {
    const existing = await this.listCalendarReminders();
    let updated: CalendarReminder | null = null;
    const next = existing.map((r) => {
      if (r.id === id) {
        updated = { ...r, ...patch };
        return updated;
      }
      return r;
    });
    try {
      localStorage.setItem('cspu_finals_calendar_reminders_v1', JSON.stringify(next));
    } catch {
      // ignore
    }
    if (!updated) throw new Error('REMINDER_NOT_FOUND');
    return updated;
  },

  async deleteCalendarReminder(id: string): Promise<void> {
    const existing = await this.listCalendarReminders();
    try {
      localStorage.setItem(
        'cspu_finals_calendar_reminders_v1',
        JSON.stringify(existing.filter((r) => r.id !== id))
      );
    } catch {
      // ignore
    }
  },

  async getSnowfallEnabled(): Promise<{ enabled: boolean; dbReady: boolean }> {
    try {
      const raw = localStorage.getItem('cspu_finals_snowfall_enabled_v1');
      return { enabled: raw !== '0', dbReady: true };
    } catch {
      return { enabled: true, dbReady: true };
    }
  },

  async setSnowfallEnabled(enabled: boolean): Promise<{ enabled: boolean; dbReady: boolean }> {
    try {
      localStorage.setItem('cspu_finals_snowfall_enabled_v1', enabled ? '1' : '0');
      window.dispatchEvent(new CustomEvent<boolean>('cspu:snowfall-change', { detail: enabled }));
    } catch {
      // ignore
    }
    return { enabled, dbReady: true };
  },

  subscribeSnowfallEnabled(onChange: (enabled: boolean) => void): () => void {
    const onCustom = (e: Event) => {
      const detail = (e as CustomEvent<boolean>).detail;
      if (typeof detail === 'boolean') onChange(detail);
    };
    const onStorage = (e: StorageEvent) => {
      if (e.key === 'cspu_finals_snowfall_enabled_v1' && e.newValue !== null) {
        onChange(e.newValue !== '0');
      }
    };
    window.addEventListener('cspu:snowfall-change', onCustom);
    window.addEventListener('storage', onStorage);
    return () => {
      window.removeEventListener('cspu:snowfall-change', onCustom);
      window.removeEventListener('storage', onStorage);
    };
  },

  async getSnowCapsEnabled(): Promise<{ enabled: boolean; dbReady: boolean }> {
    try {
      const raw = localStorage.getItem('cspu_finals_snow_caps_enabled_v1');
      return { enabled: raw !== '0', dbReady: true };
    } catch {
      return { enabled: true, dbReady: true };
    }
  },

  async setSnowCapsEnabled(enabled: boolean): Promise<{ enabled: boolean; dbReady: boolean }> {
    try {
      localStorage.setItem('cspu_finals_snow_caps_enabled_v1', enabled ? '1' : '0');
      window.dispatchEvent(new CustomEvent<boolean>('cspu:snow-caps-change', { detail: enabled }));
    } catch {
      // ignore
    }
    return { enabled, dbReady: true };
  },

  subscribeSnowCapsEnabled(onChange: (enabled: boolean) => void): () => void {
    const onCustom = (e: Event) => {
      const detail = (e as CustomEvent<boolean>).detail;
      if (typeof detail === 'boolean') onChange(detail);
    };
    const onStorage = (e: StorageEvent) => {
      if (e.key === 'cspu_finals_snow_caps_enabled_v1' && e.newValue !== null) {
        onChange(e.newValue !== '0');
      }
    };
    window.addEventListener('cspu:snow-caps-change', onCustom);
    window.addEventListener('storage', onStorage);
    return () => {
      window.removeEventListener('cspu:snow-caps-change', onCustom);
      window.removeEventListener('storage', onStorage);
    };
  },

  async getAnnouncementBanner(): Promise<{ config: AnnouncementBannerConfig; dbReady: boolean }> {
    const store = loadStore();
    return {
      config: normalizeAnnouncementBanner(store.announcementBanner ?? DEFAULT_ANNOUNCEMENT_BANNER),
      dbReady: true,
    };
  },

  async setAnnouncementBanner(
    input: Omit<AnnouncementBannerConfig, 'updated_at'>
  ): Promise<{ config: AnnouncementBannerConfig; dbReady: boolean }> {
    const store = loadStore();
    const nextConfig = normalizeAnnouncementBanner({
      ...input,
      updated_at: new Date().toISOString(),
    });
    store.announcementBanner = nextConfig;
    saveStore(store);
    try {
      window.dispatchEvent(
        new CustomEvent<AnnouncementBannerConfig>('cspu:announcement-change', { detail: nextConfig })
      );
    } catch {
      // ignore
    }
    return { config: nextConfig, dbReady: true };
  },

  subscribeAnnouncementBanner(onChange: (config: AnnouncementBannerConfig) => void): () => void {
    const onCustom = (e: Event) => {
      const detail = (e as CustomEvent<AnnouncementBannerConfig>).detail;
      if (detail && typeof detail === 'object') onChange(normalizeAnnouncementBanner(detail));
    };
    window.addEventListener('cspu:announcement-change', onCustom);
    return () => {
      window.removeEventListener('cspu:announcement-change', onCustom);
    };
  },

  async getSiteAppearance(): Promise<{
    config: SiteAppearanceConfig;
    dbReady: boolean;
    hasStoredRow: boolean;
  }> {
    try {
      const raw = localStorage.getItem('cspu_finals_site_appearance_v1');
      if (raw) {
        return {
          config: normalizeSiteAppearance(JSON.parse(raw)),
          dbReady: true,
          hasStoredRow: true,
        };
      }
    } catch {
      // ignore
    }
    return { config: { ...DEFAULT_SITE_APPEARANCE }, dbReady: true, hasStoredRow: false };
  },

  async setSiteAppearance(
    input: Omit<SiteAppearanceConfig, 'updated_at'>
  ): Promise<{ config: SiteAppearanceConfig; dbReady: boolean }> {
    const nextConfig = normalizeSiteAppearance({
      ...input,
      updated_at: new Date().toISOString(),
    });
    try {
      localStorage.setItem('cspu_finals_site_appearance_v1', JSON.stringify(nextConfig));
      window.dispatchEvent(
        new CustomEvent<SiteAppearanceConfig>('cspu:site-appearance-change', { detail: nextConfig })
      );
    } catch {
      // ignore
    }
    return { config: nextConfig, dbReady: true };
  },

  subscribeSiteAppearance(onChange: (config: SiteAppearanceConfig) => void): () => void {
    const onCustom = (e: Event) => {
      const detail = (e as CustomEvent<SiteAppearanceConfig>).detail;
      if (detail && typeof detail === 'object') onChange(normalizeSiteAppearance(detail));
    };
    const onStorage = (e: StorageEvent) => {
      if (e.key === 'cspu_finals_site_appearance_v1' && e.newValue) {
        try {
          onChange(normalizeSiteAppearance(JSON.parse(e.newValue)));
        } catch {
          // ignore
        }
      }
    };
    window.addEventListener('cspu:site-appearance-change', onCustom);
    window.addEventListener('storage', onStorage);
    return () => {
      window.removeEventListener('cspu:site-appearance-change', onCustom);
      window.removeEventListener('storage', onStorage);
    };
  },

  async recordOpenPracticeRun(input: RecordPracticeRunInput): Promise<void> {
    if (input.answered_count <= 0) return;
    const store = loadStore();
    const total = Math.max(1, input.total_questions);
    const correct = Math.max(0, Math.min(input.correct_count, total));
    const entry: OpenPracticeRun = {
      id: uid(),
      quiz_id: input.quiz_id,
      quiz_title: input.quiz_title,
      quiz_subject: input.quiz_subject,
      total_questions: total,
      answered_count: Math.max(0, Math.min(input.answered_count, total)),
      correct_count: correct,
      accuracy_pct: Math.round((correct / total) * 100),
      elapsed_sec: Math.max(0, Math.round(input.elapsed_sec)),
      timed: Boolean(input.timed),
      is_retry_wrong: Boolean(input.is_retry_wrong),
      selected_variants:
        input.selected_variants && input.selected_variants.length > 0
          ? input.selected_variants
          : null,
      created_at: new Date().toISOString(),
    };
    store.practiceRuns = [entry, ...(store.practiceRuns ?? [])].slice(0, 500);
    saveStore(store);

    const token = readStudentSessionToken();
    if (token) {
      const ds = loadDemoStudents();
      const sid = ds.sessions[token];
      const prof = sid ? ds.profiles.find((p) => p.id === sid && p.is_active) : null;
      if (prof) {
        prof.linked_practice_ids.unshift(entry.id);
        saveDemoStudents(ds);
      }
    }
  },

  async listOpenPracticeRuns(
    limit = 500
  ): Promise<{ runs: OpenPracticeRun[]; dbReady: boolean }> {
    const store = loadStore();
    if (!store.practiceRuns) {
      const now = Date.now();
      const dayMs = 24 * 60 * 60 * 1000;
      const sampleQuiz = store.quizzes[0];
      store.practiceRuns = sampleQuiz
        ? [
            {
              id: 'pr-demo-1',
              quiz_id: sampleQuiz.id,
              quiz_title: sampleQuiz.title,
              quiz_subject: sampleQuiz.subject,
              total_questions: 4,
              answered_count: 4,
              correct_count: 4,
              accuracy_pct: 100,
              elapsed_sec: 92,
              timed: true,
              is_retry_wrong: false,
              selected_variants: null,
              created_at: new Date(now - 2 * 3600 * 1000).toISOString(),
            },
            {
              id: 'pr-demo-2',
              quiz_id: sampleQuiz.id,
              quiz_title: sampleQuiz.title,
              quiz_subject: sampleQuiz.subject,
              total_questions: 4,
              answered_count: 4,
              correct_count: 3,
              accuracy_pct: 75,
              elapsed_sec: 124,
              timed: false,
              is_retry_wrong: false,
              selected_variants: null,
              created_at: new Date(now - 1 * dayMs).toISOString(),
            },
            {
              id: 'pr-demo-3',
              quiz_id: sampleQuiz.id,
              quiz_title: sampleQuiz.title,
              quiz_subject: sampleQuiz.subject,
              total_questions: 4,
              answered_count: 4,
              correct_count: 2,
              accuracy_pct: 50,
              elapsed_sec: 155,
              timed: true,
              is_retry_wrong: false,
              selected_variants: null,
              created_at: new Date(now - 2 * dayMs).toISOString(),
            },
          ]
        : [];
      saveStore(store);
    }
    return { runs: (store.practiceRuns ?? []).slice(0, limit), dbReady: true };
  },

  async clearOpenPracticeRuns(): Promise<void> {
    const store = loadStore();
    store.practiceRuns = [];
    saveStore(store);
  },

  async listGroupRoster(
    groupId: string
  ): Promise<{ students: GroupRosterStudent[]; dbReady: boolean }> {
    const store = loadStore();
    if (!store.groupRoster) {
      const now = new Date().toISOString();
      store.groupRoster = [
        { id: 'rst-1', group_id: 'grp-demo-ped301', full_name: 'Abdullayeva Madina', student_identifier: '2026-0101', note: null, created_at: now },
        { id: 'rst-2', group_id: 'grp-demo-ped301', full_name: 'Alimov Bekzod', student_identifier: '2026-0102', note: null, created_at: now },
        { id: 'rst-3', group_id: 'grp-demo-ped301', full_name: 'Karimova Sevara', student_identifier: '2026-0103', note: null, created_at: now },
        { id: 'rst-4', group_id: 'grp-demo-ped301', full_name: 'Raximov Sardor', student_identifier: '2026-0104', note: null, created_at: now },
        { id: 'rst-5', group_id: 'grp-demo-ped301', full_name: 'Toshmatova Dilnoza', student_identifier: '2026-0105', note: null, created_at: now },
      ];
      saveStore(store);
    }
    const list = (store.groupRoster ?? [])
      .filter((st) => st.group_id === groupId)
      .sort((a, b) => a.full_name.localeCompare(b.full_name));
    return { students: list, dbReady: true };
  },

  async addGroupRosterStudents(
    groupId: string,
    entries: CreateRosterStudentInput[]
  ): Promise<{ students: GroupRosterStudent[]; dbReady: boolean }> {
    const store = loadStore();
    store.groupRoster = store.groupRoster ?? [];
    const now = new Date().toISOString();
    for (const e of entries) {
      const nm = e.full_name.trim();
      if (!nm) continue;
      store.groupRoster.push({
        id: uid(),
        group_id: groupId,
        full_name: nm,
        student_identifier: e.student_identifier?.trim() || null,
        note: e.note?.trim() || null,
        created_at: now,
      });
    }
    saveStore(store);
    return this.listGroupRoster(groupId);
  },

  async updateGroupRosterStudent(
    id: string,
    _groupId: string,
    patch: Partial<CreateRosterStudentInput>
  ): Promise<void> {
    const store = loadStore();
    store.groupRoster = (store.groupRoster ?? []).map((st) =>
      st.id === id
        ? {
            ...st,
            full_name: patch.full_name !== undefined ? patch.full_name.trim() : st.full_name,
            student_identifier:
              patch.student_identifier !== undefined
                ? patch.student_identifier?.trim() || null
                : st.student_identifier,
            note: patch.note !== undefined ? patch.note?.trim() || null : st.note,
          }
        : st
    );
    saveStore(store);
  },

  async deleteGroupRosterStudent(id: string): Promise<void> {
    const store = loadStore();
    store.groupRoster = (store.groupRoster ?? []).filter((st) => st.id !== id);
    saveStore(store);
  },

  async clearGroupRoster(groupId: string): Promise<void> {
    const store = loadStore();
    store.groupRoster = (store.groupRoster ?? []).filter((st) => st.group_id !== groupId);
    saveStore(store);
  },

  async exportFullBackup(): Promise<FullBackupBundle> {
    const store = loadStore();
    const reminders = await this.listCalendarReminders();
    const groupsWithRoster = await Promise.all(
      store.groups.map(async (g) => {
        const res = await this.listGroupRoster(g.id);
        return {
          id: g.id,
          name: g.name,
          code: g.code,
          subject: g.subject,
          description: g.description,
          is_archived: g.is_archived,
          roster: res.students.map((st) => ({
            full_name: st.full_name,
            student_identifier: st.student_identifier,
            note: st.note,
          })),
        };
      })
    );
    const quizzesWithQuestions = store.quizzes.map((q) => ({
      id: q.id,
      title: q.title,
      description: q.description,
      subject: q.subject,
      is_public: Boolean(q.is_public),
      show_who_voted: q.show_who_voted,
      allow_multiple_answers: q.allow_multiple_answers,
      allow_revoting: q.allow_revoting,
      shuffle_options: q.shuffle_options,
      shuffle_questions: q.shuffle_questions,
      default_time_limit_sec: q.default_time_limit_sec,
      reveal_delay_sec: q.reveal_delay_sec,
      show_explanation_mode: q.show_explanation_mode,
      auto_advance_when_all_voted: q.auto_advance_when_all_voted,
      questions: store.questions
        .filter((item) => item.quiz_id === q.id)
        .sort((a, b) => a.position - b.position)
        .map((item) => ({
          variant: item.variant ?? null,
          prompt: item.prompt,
          image_url: item.image_url,
          options: item.options,
          correct_option_ids: item.correct_option_ids,
          allow_multiple_override: item.allow_multiple_override,
          time_limit_sec: item.time_limit_sec,
          explanation: item.explanation,
          explanation_attachment_url: item.explanation_attachment_url,
          explanation_attachment_name: item.explanation_attachment_name,
          points: item.points,
        })),
    }));
    const liveGames = await this.listLiveGames();

    return {
      schema_version: 2,
      platform: 'CSPU Finals',
      exported_at: new Date().toISOString(),
      summary: {
        groups: groupsWithRoster.length,
        roster_students: groupsWithRoster.reduce((acc, g) => acc + g.roster.length, 0),
        quizzes: quizzesWithQuestions.length,
        questions: quizzesWithQuestions.reduce((acc, q) => acc + q.questions.length, 0),
        reminders: reminders.length,
        sessions: store.sessions.length,
        live_games: liveGames.length,
      },
      groups: groupsWithRoster,
      quizzes: quizzesWithQuestions,
      calendar_reminders: reminders.map((r) => ({
        date_key: r.date_key,
        time_label: r.time_label,
        title: r.title,
        note: r.note,
        color: r.color,
      })),
      announcement_banner: store.announcementBanner ?? DEFAULT_ANNOUNCEMENT_BANNER,
      sessions: store.sessions,
      live_games: liveGames,
    };
  },

  async restoreFullBackup(
    bundle: FullBackupBundle,
    options?: { skipExisting?: boolean }
  ): Promise<BackupRestoreReport> {
    const skipExisting = options?.skipExisting !== false;
    const [existingGroups, existingQuizzes, existingReminders] = await Promise.all([
      this.listGroups(),
      this.listQuizzes(),
      this.listCalendarReminders(),
    ]);

    const existingGroupCodes = new Set(existingGroups.map((g) => g.code.trim().toLowerCase()));
    const existingQuizTitles = new Set(existingQuizzes.map((q) => q.title.trim().toLowerCase()));
    const existingReminderKeys = new Set(
      existingReminders.map((r) => `${r.date_key}::${r.title.trim().toLowerCase()}`)
    );

    const report: BackupRestoreReport = {
      groupsCreated: 0,
      groupsSkipped: 0,
      rosterAdded: 0,
      quizzesCreated: 0,
      quizzesSkipped: 0,
      questionsAdded: 0,
      remindersAdded: 0,
    };

    for (const g of bundle.groups) {
      const normCode = g.code.trim().toLowerCase();
      if (skipExisting && existingGroupCodes.has(normCode)) {
        report.groupsSkipped += 1;
        continue;
      }
      const uniqueCode = existingGroupCodes.has(normCode)
        ? `${g.code.trim()}-${Math.random().toString(36).slice(2, 5).toUpperCase()}`
        : g.code.trim();
      const created = await this.createGroup({
        name: g.name,
        code: uniqueCode,
        subject: g.subject,
        description: g.description,
      });
      existingGroupCodes.add(uniqueCode.toLowerCase());
      report.groupsCreated += 1;

      if (g.roster && g.roster.length > 0) {
        await this.addGroupRosterStudents(created.id, g.roster);
        report.rosterAdded += g.roster.length;
      }
    }

    for (const q of bundle.quizzes) {
      const normTitle = q.title.trim().toLowerCase();
      if (skipExisting && existingQuizTitles.has(normTitle)) {
        report.quizzesSkipped += 1;
        continue;
      }
      const createdQuiz = await this.createQuiz({
        title: existingQuizTitles.has(normTitle) ? `${q.title} (Backup)` : q.title,
        description: q.description,
        subject: q.subject,
        is_public: Boolean(q.is_public),
        show_who_voted: q.show_who_voted,
        allow_multiple_answers: q.allow_multiple_answers,
        allow_revoting: q.allow_revoting,
        shuffle_options: q.shuffle_options,
        shuffle_questions: q.shuffle_questions,
        default_time_limit_sec: q.default_time_limit_sec,
        reveal_delay_sec: q.reveal_delay_sec,
        show_explanation_mode: q.show_explanation_mode,
        auto_advance_when_all_voted: q.auto_advance_when_all_voted,
      });
      existingQuizTitles.add(createdQuiz.title.trim().toLowerCase());
      report.quizzesCreated += 1;

      if (q.questions && q.questions.length > 0) {
        await this.saveQuizQuestions(createdQuiz.id, q.questions);
        report.questionsAdded += q.questions.length;
      }
    }

    for (const r of bundle.calendar_reminders ?? []) {
      const key = `${r.date_key}::${r.title.trim().toLowerCase()}`;
      if (existingReminderKeys.has(key)) continue;
      await this.createCalendarReminder(r);
      existingReminderKeys.add(key);
      report.remindersAdded += 1;
    }

    return report;
  },

  async getDiscordIntegration(): Promise<{ config: DiscordIntegrationConfig; dbReady: boolean }> {
    try {
      const raw = localStorage.getItem('cspu_finals_demo_discord_v1');
      if (raw) {
        return { config: normalizeDiscordConfig(JSON.parse(raw)), dbReady: true };
      }
    } catch {
      // ignore
    }
    return { config: { ...DEFAULT_DISCORD_CONFIG }, dbReady: true };
  },

  async setDiscordIntegration(
    input: Omit<DiscordIntegrationConfig, 'updated_at'>
  ): Promise<{ config: DiscordIntegrationConfig; dbReady: boolean }> {
    const normalized = normalizeDiscordConfig({
      ...input,
      updated_at: new Date().toISOString(),
    });
    try {
      localStorage.setItem('cspu_finals_demo_discord_v1', JSON.stringify(normalized));
    } catch {
      // ignore
    }
    return { config: normalized, dbReady: true };
  },

  async sendDiscordNotification(input: DiscordSendInput): Promise<DiscordSendResult> {
    const { config } = await this.getDiscordIntegration();
    const url =
      input.channel === 'admin' ? config.admin_webhook_url : config.announcements_webhook_url;
    if (!url.trim()) {
      throw new Error('DISCORD_WEBHOOK_MISSING');
    }
    if (!isValidDiscordWebhookUrl(url)) {
      throw new Error('DISCORD_INVALID_WEBHOOK_URL');
    }
    if (!input.title.trim() && !input.description.trim()) {
      throw new Error('DISCORD_EMPTY_MESSAGE');
    }
    return { ok: true, mode: 'demo', request_id: Date.now() };
  },

  async listIssuedCertificates(
    limit = 200
  ): Promise<{ items: IssuedCertificate[]; dbReady: boolean }> {
    const list = loadDemoCertificates().slice(0, limit);
    return { items: list, dbReady: true };
  },

  async registerIssuedCertificates(
    items: IssueCertificateInput[]
  ): Promise<{ items: IssuedCertificate[]; dbReady: boolean }> {
    const nowIso = new Date().toISOString();
    const existing = loadDemoCertificates();
    const bySerial = new Map(existing.map((c) => [c.serial.toUpperCase(), c]));
    const saved: IssuedCertificate[] = [];

    for (const item of items) {
      const serial = normalizeCertificateSerial(item.serial);
      if (serial.length < 3 || !item.recipient_name.trim()) continue;
      const prev = bySerial.get(serial);
      const next: IssuedCertificate = {
        id: prev?.id ?? uid(),
        serial,
        template: item.template,
        lang: item.lang,
        place: item.place,
        recipient_name: item.recipient_name.trim(),
        group_name: item.group_name.trim(),
        subject: item.subject.trim(),
        score: item.score.trim(),
        grade: item.grade.trim(),
        issue_date: item.issue_date.trim(),
        sig1_name: item.sig1_name.trim(),
        sig1_role: item.sig1_role.trim(),
        sig2_name: item.sig2_name.trim(),
        sig2_role: item.sig2_role.trim(),
        source_type: item.source_type,
        source_ref: item.source_ref?.trim() || null,
        status: 'valid',
        revoked_reason: null,
        revoked_at: null,
        created_at: prev?.created_at ?? nowIso,
      };
      bySerial.set(serial, next);
      saved.push(next);
    }

    const merged = Array.from(bySerial.values()).sort((a, b) =>
      b.created_at.localeCompare(a.created_at)
    );
    saveDemoCertificates(merged);
    return { items: saved, dbReady: true };
  },

  async setCertificateStatus(
    id: string,
    status: CertificateStatus,
    reason?: string | null
  ): Promise<IssuedCertificate> {
    const list = loadDemoCertificates();
    const target = list.find((c) => c.id === id);
    if (!target) throw new Error('CERTIFICATE_NOT_FOUND');
    const updated: IssuedCertificate = {
      ...target,
      status,
      revoked_reason: status === 'revoked' ? reason?.trim() || null : null,
      revoked_at: status === 'revoked' ? new Date().toISOString() : null,
    };
    saveDemoCertificates(list.map((c) => (c.id === id ? updated : c)));
    return updated;
  },

  async deleteIssuedCertificate(id: string): Promise<void> {
    saveDemoCertificates(loadDemoCertificates().filter((c) => c.id !== id));
  },

  async verifyCertificate(serial: string): Promise<VerifyCertificateResult> {
    const clean = normalizeCertificateSerial(serial);
    if (!clean) return { found: false, dbReady: true, certificate: null };
    const hit = loadDemoCertificates().find((c) => c.serial.toUpperCase() === clean) ?? null;
    return { found: Boolean(hit), dbReady: true, certificate: hit };
  },

  async getAdminSecurityGates(): Promise<AdminSecurityGatesState> {
    const st = loadDemoGates();
    const token = readTrustedDeviceToken();
    const matched = st.devices.find((d) => d.token === token && Date.parse(d.expires_at) > Date.now());
    const discordRes = await this.getDiscordIntegration();
    const discordReady =
      discordRes.config.enabled && isValidDiscordWebhookUrl(discordRes.config.admin_webhook_url);
    return {
      dbReady: true,
      pin_enabled: Boolean(st.pin),
      idle_lock_minutes: st.idle_lock_minutes,
      gate_enabled: Boolean(st.gate_enabled && st.gate_key),
      discord_approval_required: Boolean(st.discord_approval_required),
      discord_admin_ready: discordReady,
      trusted_devices: st.devices
        .filter((d) => Date.parse(d.expires_at) > Date.now())
        .map(({ token: _t, ...rest }) => rest),
      current_device_trusted: Boolean(matched),
      current_device_id: matched?.id ?? null,
    };
  },

  async registerTrustedDevice(
    deviceLabel?: string,
    ttlDays = 30
  ): Promise<TrustedDeviceRegistration> {
    const st = loadDemoGates();
    const nowIso = new Date().toISOString();
    const expiresAt = new Date(Date.now() + ttlDays * 86400 * 1000).toISOString();
    const id = uid();
    const token = `demo-td-${uid()}-${Math.random().toString(36).slice(2)}`;
    const label = deviceLabel?.trim() || detectDeviceSummary().userAgentShort;
    st.devices = [
      {
        id,
        token,
        device_label: label,
        ip_address: '127.0.0.1',
        created_at: nowIso,
        last_used_at: nowIso,
        expires_at: expiresAt,
      },
      ...st.devices,
    ];
    saveDemoGates(st);
    writeTrustedDeviceToken(token, id);
    return { id, token, device_label: label, expires_at: expiresAt };
  },

  async revokeTrustedDevice(deviceId: string): Promise<void> {
    const st = loadDemoGates();
    const removed = st.devices.find((d) => d.id === deviceId);
    st.devices = st.devices.filter((d) => d.id !== deviceId);
    saveDemoGates(st);
    if (removed && removed.token === readTrustedDeviceToken()) {
      clearTrustedDeviceToken();
    }
  },

  async setAdminQuickPin(
    pin: string | null,
    idleLockMinutes = 10
  ): Promise<{ pin_enabled: boolean; idle_lock_minutes: number }> {
    const st = loadDemoGates();
    const clean = (pin ?? '').trim();
    if (clean && !/^[0-9]{4,6}$/.test(clean)) {
      throw new Error('INVALID_QUICK_PIN');
    }
    st.pin = clean || null;
    st.idle_lock_minutes = idleLockMinutes;
    saveDemoGates(st);
    return { pin_enabled: Boolean(st.pin), idle_lock_minutes: st.idle_lock_minutes };
  },

  async verifyAdminQuickPin(pin: string): Promise<boolean> {
    const st = loadDemoGates();
    if (!st.pin) return true;
    return st.pin === pin.trim();
  },

  async getAdminGateStatus(): Promise<{ required: boolean; dbReady: boolean }> {
    const st = loadDemoGates();
    return { required: Boolean(st.gate_enabled && st.gate_key), dbReady: true };
  },

  async verifyAdminGateKey(key: string): Promise<boolean> {
    const st = loadDemoGates();
    if (!st.gate_enabled || !st.gate_key) return true;
    return st.gate_key === key.trim();
  },

  async setAdminGateKey(
    enabled: boolean,
    key?: string | null
  ): Promise<{ gate_enabled: boolean }> {
    const st = loadDemoGates();
    const clean = (key ?? '').trim();
    if (!enabled) {
      st.gate_enabled = false;
      st.gate_key = null;
      saveDemoGates(st);
      return { gate_enabled: false };
    }
    if (clean) {
      if (clean.length < 4) throw new Error('INVALID_GATE_KEY');
      st.gate_key = clean;
    } else if (!st.gate_key) {
      throw new Error('INVALID_GATE_KEY');
    }
    st.gate_enabled = true;
    saveDemoGates(st);
    return { gate_enabled: true };
  },

  async setAdminDiscordApproval(enabled: boolean): Promise<{ discord_approval_required: boolean }> {
    const st = loadDemoGates();
    st.discord_approval_required = enabled;
    saveDemoGates(st);
    return { discord_approval_required: enabled };
  },

  async requestDiscordLoginApproval(deviceLabel?: string): Promise<DiscordLoginApprovalRequest> {
    const st = loadDemoGates();
    const id = uid();
    const approveToken = `demo-ap-${uid()}`;
    const denyToken = `demo-dn-${uid()}`;
    const expiresAt = new Date(Date.now() + 5 * 60 * 1000).toISOString();
    st.approvals = [
      {
        id,
        approve_token: approveToken,
        deny_token: denyToken,
        status: 'pending' as DiscordApprovalStatus,
        device_label: deviceLabel?.trim() || detectDeviceSummary().userAgentShort,
        expires_at: expiresAt,
      },
      ...st.approvals.slice(0, 15),
    ];
    saveDemoGates(st);
    return {
      approval_id: id,
      expires_at: expiresAt,
      status: 'pending',
      demo_approve_token: approveToken,
      demo_deny_token: denyToken,
    };
  },

  async checkDiscordLoginApproval(approvalId: string): Promise<DiscordLoginApprovalCheck> {
    const st = loadDemoGates();
    const item = st.approvals.find((a) => a.id === approvalId);
    if (!item) return { status: 'expired' };
    if (item.status === 'pending' && Date.parse(item.expires_at) <= Date.now()) {
      item.status = 'expired';
      saveDemoGates(st);
    }
    return { status: item.status, expires_at: item.expires_at };
  },

  async decideDiscordLoginApproval(
    token: string,
    action: 'approve' | 'deny'
  ): Promise<DiscordLoginApprovalDecision> {
    const st = loadDemoGates();
    const item = st.approvals.find((a) =>
      action === 'approve' ? a.approve_token === token : a.deny_token === token
    );
    if (!item) return { ok: false, reason: 'NOT_FOUND' };
    item.status = action === 'approve' ? 'approved' : 'denied';
    saveDemoGates(st);
    return {
      ok: true,
      status: item.status,
      email: 'admin@cspu.uz',
      device_label: item.device_label,
    };
  },

  // ==========================================================================
  // Demo Student Profiles & Unified Results Cabinet
  // ==========================================================================
  async listPublicGroupsForStudent(): Promise<PublicGroupOption[]> {
    const store = loadStore();
    return store.groups
      .filter((g) => !g.is_archived)
      .map((g) => ({ id: g.id, name: g.name, code: g.code, subject: g.subject }));
  },

  async studentLookupCode(studentCode: string): Promise<StudentCodeLookupResult> {
    const clean = normalizeStudentCodeInput(studentCode);
    if (clean.length < 3) throw new Error('INVALID_STUDENT_CODE');
    const ds = loadDemoStudents();
    const prof = ds.profiles.find((p) => p.student_code === clean);
    if (prof) {
      if (!prof.is_active) return { status: 'suspended', student_code: prof.student_code };
      if (!prof.pin) {
        return {
          status: 'needs_pin',
          student_code: prof.student_code,
          full_name: prof.full_name,
          group_id: prof.group_id,
          group_name: prof.group_name,
          source: prof.source,
        };
      }
      return {
        status: 'login_ready',
        student_code: prof.student_code,
        full_name: prof.full_name,
        group_name: prof.group_name,
        source: prof.source,
      };
    }
    const store = loadStore();
    const rosterMatch = (store.groupRoster ?? []).find(
      (r) => normalizeStudentCodeInput(r.student_identifier ?? '') === clean
    );
    if (rosterMatch) {
      const grp = store.groups.find((g) => g.id === rosterMatch.group_id);
      return {
        status: 'roster_ready',
        student_code: clean,
        full_name: rosterMatch.full_name,
        group_id: rosterMatch.group_id,
        group_name: grp?.name ?? '',
        source: 'roster',
      };
    }
    return { status: 'available', student_code: clean };
  },

  async studentRegisterOrActivate(input: {
    studentCode: string;
    pin: string;
    fullName?: string;
    groupId?: string | null;
  }): Promise<StudentAuthResult> {
    const clean = normalizeStudentCodeInput(input.studentCode);
    const pin = input.pin.trim();
    if (clean.length < 3) throw new Error('INVALID_STUDENT_CODE');
    if (!/^[0-9]{4,6}$/.test(pin)) throw new Error('INVALID_STUDENT_PIN');

    const ds = loadDemoStudents();
    const store = loadStore();
    const nowIso = new Date().toISOString();
    let prof = ds.profiles.find((p) => p.student_code === clean);

    if (prof) {
      if (!prof.is_active) throw new Error('STUDENT_SUSPENDED');
      if (prof.pin) throw new Error('STUDENT_CODE_TAKEN');
      prof.pin = pin;
      if (input.fullName && input.fullName.trim().length >= 2) {
        prof.full_name = input.fullName.trim();
      }
      prof.last_login_at = nowIso;
    } else {
      const rosterMatch = (store.groupRoster ?? []).find(
        (r) => normalizeStudentCodeInput(r.student_identifier ?? '') === clean
      );
      if (rosterMatch) {
        const grp = store.groups.find((g) => g.id === rosterMatch.group_id);
        prof = {
          id: uid(),
          student_code: clean,
          full_name: input.fullName?.trim() || rosterMatch.full_name,
          group_id: rosterMatch.group_id,
          group_name: grp?.name ?? '',
          source: 'roster',
          pin,
          is_active: true,
          created_at: nowIso,
          last_login_at: nowIso,
          linked_otp_ids: [],
          linked_live_ids: [],
          linked_practice_ids: [],
        };
      } else {
        const name = input.fullName?.trim() ?? '';
        if (name.length < 2) throw new Error('INVALID_STUDENT_NAME');
        const grp = input.groupId ? store.groups.find((g) => g.id === input.groupId) : null;
        prof = {
          id: uid(),
          student_code: clean,
          full_name: name,
          group_id: grp?.id ?? null,
          group_name: grp?.name ?? '',
          source: 'self',
          pin,
          is_active: true,
          created_at: nowIso,
          last_login_at: nowIso,
          linked_otp_ids: [],
          linked_live_ids: [],
          linked_practice_ids: [],
        };
      }
      ds.profiles.unshift(prof);
    }

    const token = `demo-st-${uid()}-${Math.random().toString(36).slice(2, 12)}`;
    ds.sessions[token] = prof.id;
    saveDemoStudents(ds);
    const publicProfile = toPublicDemoStudent(prof);
    writeStudentSession(token, publicProfile);
    return { token, profile: publicProfile };
  },

  async studentLoginWithPin(studentCode: string, pin: string): Promise<StudentAuthResult> {
    const clean = normalizeStudentCodeInput(studentCode);
    const ds = loadDemoStudents();
    const prof = ds.profiles.find((p) => p.student_code === clean);
    if (!prof) throw new Error('STUDENT_NOT_FOUND');
    if (!prof.is_active) throw new Error('STUDENT_SUSPENDED');
    if (!prof.pin) throw new Error('STUDENT_PIN_NOT_SET');
    if (prof.pin !== pin.trim()) throw new Error('STUDENT_INVALID_PIN');
    prof.last_login_at = new Date().toISOString();
    const token = `demo-st-${uid()}-${Math.random().toString(36).slice(2, 12)}`;
    ds.sessions[token] = prof.id;
    saveDemoStudents(ds);
    const publicProfile = toPublicDemoStudent(prof);
    writeStudentSession(token, publicProfile);
    return { token, profile: publicProfile };
  },

  async studentLogout(): Promise<void> {
    const token = readStudentSessionToken();
    clearStudentSession();
    if (!token) return;
    const ds = loadDemoStudents();
    delete ds.sessions[token];
    saveDemoStudents(ds);
  },

  async studentChangePin(currentPin: string, newPin: string): Promise<void> {
    const token = readStudentSessionToken();
    const ds = loadDemoStudents();
    const sid = token ? ds.sessions[token] : null;
    const prof = sid ? ds.profiles.find((p) => p.id === sid) : null;
    if (!prof) throw new Error('STUDENT_SESSION_EXPIRED');
    if (!/^[0-9]{4,6}$/.test(newPin.trim())) throw new Error('INVALID_STUDENT_PIN');
    if (prof.pin && prof.pin !== currentPin.trim()) throw new Error('STUDENT_INVALID_PIN');
    prof.pin = newPin.trim();
    saveDemoStudents(ds);
  },

  async getStudentDashboard(): Promise<StudentDashboardData> {
    const emptySummary = {
      otp_count: 0,
      otp_avg_accuracy: 0,
      practice_count: 0,
      practice_questions: 0,
      practice_avg_accuracy: 0,
      live_count: 0,
      live_podiums: 0,
      live_best_score: 0,
      certificates_count: 0,
    };
    const token = readStudentSessionToken();
    const ds = loadDemoStudents();
    const sid = token ? ds.sessions[token] : null;
    const prof = sid ? ds.profiles.find((p) => p.id === sid && p.is_active) : null;
    if (!prof) {
      if (token) clearStudentSession();
      return {
        authenticated: false,
        dbReady: true,
        profile: null,
        summary: emptySummary,
        otp_history: [],
        practice_history: [],
        live_history: [],
        certificates: [],
      };
    }

    const store = loadStore();
    const publicProfile = toPublicDemoStudent(prof);
    updateCachedStudentProfile(publicProfile);

    const otpHistory: StudentOtpHistoryItem[] = store.participants
      .filter(
        (p) =>
          prof.linked_otp_ids.includes(p.id) ||
          normalizeStudentCodeInput(p.student_identifier ?? '') === prof.student_code
      )
      .map((p) => {
        const sess = store.sessions.find((s) => s.id === p.session_id);
        const quiz = sess ? store.quizzes.find((q) => q.id === sess.quiz_id) : null;
        const grp = store.groups.find((g) => g.id === p.group_id);
        const ans = store.answers.filter(
          (a) => a.participant_id === p.id && a.session_id === p.session_id
        );
        const correct = ans.filter((a) => a.is_correct).length;
        const total = Math.max(
          p.question_order?.length ?? 0,
          sess?.question_order.length ?? 0,
          ans.length
        );
        return {
          participant_id: p.id,
          session_id: p.session_id,
          session_title: sess?.title ?? 'OTP Session',
          quiz_title: quiz?.title ?? sess?.title ?? 'Quiz',
          quiz_subject: quiz?.subject ?? '',
          group_name: grp?.name ?? '',
          mode: sess?.mode ?? 'self_paced',
          status: sess?.status ?? 'finished',
          total_questions: total,
          answered_count: ans.length,
          correct_count: correct,
          accuracy_pct: total > 0 ? Math.round((correct / total) * 100) : 0,
          total_points: ans.reduce((acc, a) => acc + a.points_earned, 0),
          joined_at: p.joined_at,
        };
      })
      .sort((a, b) => Date.parse(b.joined_at) - Date.parse(a.joined_at));

    const practiceHistory: StudentPracticeHistoryItem[] = (store.practiceRuns ?? [])
      .filter((r) => prof.linked_practice_ids.includes(r.id))
      .map((r) => ({
        id: r.id,
        quiz_id: r.quiz_id,
        quiz_title: r.quiz_title,
        quiz_subject: r.quiz_subject,
        total_questions: r.total_questions,
        answered_count: r.answered_count,
        correct_count: r.correct_count,
        accuracy_pct: r.accuracy_pct,
        elapsed_sec: r.elapsed_sec,
        timed: r.timed,
        is_retry_wrong: r.is_retry_wrong,
        created_at: r.created_at,
      }));

    const liveHistory: StudentLiveHistoryItem[] = (store.livePlayers ?? [])
      .filter((lp) => prof.linked_live_ids.includes(lp.id))
      .map((lp) => {
        const game = (store.liveGames ?? []).find((g) => g.id === lp.game_id);
        const quiz = game ? store.quizzes.find((q) => q.id === game.quiz_id) : null;
        const gamePlayers = (store.livePlayers ?? [])
          .filter((x) => x.game_id === lp.game_id)
          .sort((a, b) => b.score - a.score || Date.parse(a.joined_at) - Date.parse(b.joined_at));
        const rank = Math.max(1, gamePlayers.findIndex((x) => x.id === lp.id) + 1);
        const ans = (store.liveAnswers ?? []).filter(
          (a) => a.player_id === lp.id && a.game_id === lp.game_id
        );
        const correct = ans.filter((a) => a.is_correct).length;
        return {
          player_id: lp.id,
          game_id: lp.game_id,
          game_title: game?.title ?? 'Live Arena',
          quiz_subject: quiz?.subject ?? '',
          nickname: lp.nickname,
          score: lp.score,
          rank,
          total_players: gamePlayers.length,
          answered_count: ans.length,
          correct_count: correct,
          accuracy_pct: ans.length > 0 ? Math.round((correct / ans.length) * 100) : 0,
          phase: game?.phase ?? 'final',
          joined_at: lp.joined_at,
        };
      })
      .sort((a, b) => Date.parse(b.joined_at) - Date.parse(a.joined_at));

    const certs = loadDemoCertificates()
      .filter(
        (c) =>
          c.status === 'valid' &&
          c.recipient_name.trim().toLowerCase() === prof.full_name.trim().toLowerCase()
      )
      .map((c) => ({
        serial: c.serial,
        template: c.template,
        place: c.place,
        subject: c.subject,
        score: c.score,
        grade: c.grade,
        issue_date: c.issue_date,
        group_name: c.group_name,
        created_at: c.created_at,
      }));

    return {
      authenticated: true,
      dbReady: true,
      profile: publicProfile,
      summary: {
        otp_count: otpHistory.length,
        otp_avg_accuracy:
          otpHistory.length > 0
            ? Math.round(otpHistory.reduce((a, x) => a + x.accuracy_pct, 0) / otpHistory.length)
            : 0,
        practice_count: practiceHistory.length,
        practice_questions: practiceHistory.reduce((a, x) => a + x.answered_count, 0),
        practice_avg_accuracy:
          practiceHistory.length > 0
            ? Math.round(
                practiceHistory.reduce((a, x) => a + x.accuracy_pct, 0) / practiceHistory.length
              )
            : 0,
        live_count: liveHistory.length,
        live_podiums: liveHistory.filter((l) => l.rank <= 3 && l.score > 0).length,
        live_best_score: liveHistory.reduce((m, l) => Math.max(m, l.score), 0),
        certificates_count: certs.length,
      },
      otp_history: otpHistory,
      practice_history: practiceHistory,
      live_history: liveHistory,
      certificates: certs,
    };
  },

  async attachStudentActivity(
    kind: 'otp' | 'live',
    targetId: string,
    _accessToken: string
  ): Promise<boolean> {
    const token = readStudentSessionToken();
    if (!token || !targetId) return false;
    const ds = loadDemoStudents();
    const sid = ds.sessions[token];
    const prof = sid ? ds.profiles.find((p) => p.id === sid && p.is_active) : null;
    if (!prof) return false;
    if (kind === 'otp' && !prof.linked_otp_ids.includes(targetId)) {
      prof.linked_otp_ids.push(targetId);
    } else if (kind === 'live' && !prof.linked_live_ids.includes(targetId)) {
      prof.linked_live_ids.push(targetId);
    }
    saveDemoStudents(ds);
    return true;
  },

  async adminListStudentProfiles(): Promise<{
    items: AdminStudentProfileRow[];
    dbReady: boolean;
  }> {
    const ds = loadDemoStudents();
    const store = loadStore();
    return {
      dbReady: true,
      items: ds.profiles.map((p) => {
        const grp = p.group_id ? store.groups.find((g) => g.id === p.group_id) : null;
        return {
          id: p.id,
          student_code: p.student_code,
          full_name: p.full_name,
          group_id: p.group_id,
          group_name: grp?.name ?? p.group_name,
          group_code: grp?.code ?? '',
          source: p.source,
          has_pin: Boolean(p.pin),
          is_active: p.is_active,
          last_login_at: p.last_login_at,
          created_at: p.created_at,
          otp_count: p.linked_otp_ids.length,
          practice_count: p.linked_practice_ids.length,
          live_count: p.linked_live_ids.length,
        };
      }),
    };
  },

  async adminSyncRosterToStudentProfiles(
    groupId?: string | null
  ): Promise<{ created_count: number }> {
    const ds = loadDemoStudents();
    const store = loadStore();
    let created = 0;
    const nowIso = new Date().toISOString();
    for (const r of store.groupRoster ?? []) {
      if (groupId && r.group_id !== groupId) continue;
      const grp = store.groups.find((g) => g.id === r.group_id);
      let code = normalizeStudentCodeInput(r.student_identifier ?? '');
      if (code.length < 3) {
        let seq = 1;
        const prefix = (grp?.code ?? 'ST').replace(/[^A-Za-z0-9]/g, '').toUpperCase() || 'ST';
        do {
          code = `${prefix}-${String(seq).padStart(2, '0')}`;
          seq += 1;
        } while (ds.profiles.some((p) => p.student_code === code));
        r.student_identifier = code;
      }
      if (!ds.profiles.some((p) => p.student_code === code)) {
        ds.profiles.unshift({
          id: uid(),
          student_code: code,
          full_name: r.full_name,
          group_id: r.group_id,
          group_name: grp?.name ?? '',
          source: 'roster',
          pin: null,
          is_active: true,
          created_at: nowIso,
          last_login_at: null,
          linked_otp_ids: [],
          linked_live_ids: [],
          linked_practice_ids: [],
        });
        created += 1;
      }
    }
    saveStore(store);
    saveDemoStudents(ds);
    return { created_count: created };
  },

  async adminCreateStudentProfile(input: {
    studentCode: string;
    fullName: string;
    groupId?: string | null;
    pin?: string | null;
  }): Promise<{ id: string; student_code: string; full_name: string }> {
    const clean = normalizeStudentCodeInput(input.studentCode);
    const name = input.fullName.trim();
    const pin = input.pin?.trim() || null;
    if (clean.length < 3) throw new Error('INVALID_STUDENT_CODE');
    if (name.length < 2) throw new Error('INVALID_STUDENT_NAME');
    if (pin && !/^[0-9]{4,6}$/.test(pin)) throw new Error('INVALID_STUDENT_PIN');
    const ds = loadDemoStudents();
    if (ds.profiles.some((p) => p.student_code === clean)) throw new Error('STUDENT_CODE_TAKEN');
    const store = loadStore();
    const grp = input.groupId ? store.groups.find((g) => g.id === input.groupId) : null;
    const prof: DemoStudentProfile = {
      id: uid(),
      student_code: clean,
      full_name: name,
      group_id: grp?.id ?? null,
      group_name: grp?.name ?? '',
      source: 'roster',
      pin,
      is_active: true,
      created_at: new Date().toISOString(),
      last_login_at: null,
      linked_otp_ids: [],
      linked_live_ids: [],
      linked_practice_ids: [],
    };
    ds.profiles.unshift(prof);
    saveDemoStudents(ds);
    return { id: prof.id, student_code: prof.student_code, full_name: prof.full_name };
  },

  async adminResetStudentPin(
    studentId: string,
    newPin?: string | null
  ): Promise<{ has_pin: boolean }> {
    const ds = loadDemoStudents();
    const prof = ds.profiles.find((p) => p.id === studentId);
    if (!prof) return { has_pin: false };
    const clean = newPin?.trim() || null;
    if (clean && !/^[0-9]{4,6}$/.test(clean)) throw new Error('INVALID_STUDENT_PIN');
    prof.pin = clean;
    for (const tok of Object.keys(ds.sessions)) {
      if (ds.sessions[tok] === studentId) delete ds.sessions[tok];
    }
    saveDemoStudents(ds);
    return { has_pin: Boolean(prof.pin) };
  },

  async adminUpdateStudentProfile(
    studentId: string,
    updates: {
      fullName?: string;
      groupId?: string | null;
      clearGroup?: boolean;
      isActive?: boolean;
      source?: StudentProfileSource;
    }
  ): Promise<void> {
    const ds = loadDemoStudents();
    const prof = ds.profiles.find((p) => p.id === studentId);
    if (!prof) return;
    const store = loadStore();
    if (updates.fullName && updates.fullName.trim().length >= 2) {
      prof.full_name = updates.fullName.trim();
    }
    if (updates.clearGroup) {
      prof.group_id = null;
      prof.group_name = '';
    } else if (updates.groupId) {
      const grp = store.groups.find((g) => g.id === updates.groupId);
      if (grp) {
        prof.group_id = grp.id;
        prof.group_name = grp.name;
      }
    }
    if (typeof updates.isActive === 'boolean') {
      prof.is_active = updates.isActive;
      if (!updates.isActive) {
        for (const tok of Object.keys(ds.sessions)) {
          if (ds.sessions[tok] === studentId) delete ds.sessions[tok];
        }
      }
    }
    if (updates.source) prof.source = updates.source;
    saveDemoStudents(ds);
  },

  async adminDeleteStudentProfile(studentId: string): Promise<void> {
    const ds = loadDemoStudents();
    ds.profiles = ds.profiles.filter((p) => p.id !== studentId);
    for (const tok of Object.keys(ds.sessions)) {
      if (ds.sessions[tok] === studentId) delete ds.sessions[tok];
    }
    saveDemoStudents(ds);
  },
};

const DEMO_STUDENTS_KEY = 'cspu_finals_demo_students_v1';

interface DemoStudentProfile {
  id: string;
  student_code: string;
  full_name: string;
  group_id: string | null;
  group_name: string;
  source: StudentProfileSource;
  pin: string | null;
  is_active: boolean;
  created_at: string;
  last_login_at: string | null;
  linked_otp_ids: string[];
  linked_live_ids: string[];
  linked_practice_ids: string[];
}

interface DemoStudentsStore {
  profiles: DemoStudentProfile[];
  sessions: Record<string, string>;
}

function loadDemoStudents(): DemoStudentsStore {
  try {
    const raw = localStorage.getItem(DEMO_STUDENTS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as DemoStudentsStore;
      if (Array.isArray(parsed.profiles)) {
        return { profiles: parsed.profiles, sessions: parsed.sessions ?? {} };
      }
    }
  } catch {
    // ignore
  }
  return { profiles: [], sessions: {} };
}

function saveDemoStudents(ds: DemoStudentsStore): void {
  try {
    localStorage.setItem(DEMO_STUDENTS_KEY, JSON.stringify(ds));
  } catch {
    // ignore
  }
}

function toPublicDemoStudent(p: DemoStudentProfile): StudentProfile {
  return {
    id: p.id,
    student_code: p.student_code,
    full_name: p.full_name,
    group_id: p.group_id,
    group_name: p.group_name,
    source: p.source,
    created_at: p.created_at,
    last_login_at: p.last_login_at,
  };
}

interface DemoGatesStore {
  pin: string | null;
  idle_lock_minutes: number;
  gate_enabled: boolean;
  gate_key: string | null;
  discord_approval_required: boolean;
  devices: Array<AdminTrustedDevice & { token: string }>;
  approvals: Array<{
    id: string;
    approve_token: string;
    deny_token: string;
    status: DiscordApprovalStatus;
    device_label: string;
    expires_at: string;
  }>;
}

const DEMO_GATES_KEY = 'cspu_finals_demo_security_gates_v1';

function loadDemoGates(): DemoGatesStore {
  try {
    const raw = localStorage.getItem(DEMO_GATES_KEY);
    if (raw) {
      const p = JSON.parse(raw) as Partial<DemoGatesStore>;
      return {
        pin: typeof p.pin === 'string' ? p.pin : null,
        idle_lock_minutes: typeof p.idle_lock_minutes === 'number' ? p.idle_lock_minutes : 10,
        gate_enabled: Boolean(p.gate_enabled),
        gate_key: typeof p.gate_key === 'string' ? p.gate_key : null,
        discord_approval_required: Boolean(p.discord_approval_required),
        devices: Array.isArray(p.devices) ? p.devices : [],
        approvals: Array.isArray(p.approvals) ? p.approvals : [],
      };
    }
  } catch {
    // ignore
  }
  return {
    pin: null,
    idle_lock_minutes: 10,
    gate_enabled: false,
    gate_key: null,
    discord_approval_required: false,
    devices: [],
    approvals: [],
  };
}

function saveDemoGates(st: DemoGatesStore): void {
  try {
    localStorage.setItem(DEMO_GATES_KEY, JSON.stringify(st));
  } catch {
    // ignore
  }
}

const DEMO_CERTS_KEY = 'cspu_finals_demo_certificates_v1';

function loadDemoCertificates(): IssuedCertificate[] {
  try {
    const raw = localStorage.getItem(DEMO_CERTS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as IssuedCertificate[]) : [];
  } catch {
    return [];
  }
}

function saveDemoCertificates(items: IssuedCertificate[]): void {
  try {
    localStorage.setItem(DEMO_CERTS_KEY, JSON.stringify(items.slice(0, 500)));
  } catch {
    // ignore
  }
}

const demoLiveListeners = new Map<string, Set<(event?: string) => void>>();

function broadcastDemoLivePulse(pin: string, event?: string): void {
  const cleanPin = pin.replace(/[^0-9]/g, '');
  demoLiveListeners.get(cleanPin)?.forEach((fn) => fn(event));
  if (typeof BroadcastChannel !== 'undefined') {
    try {
      const bc = new BroadcastChannel('cspu_live_arena');
      bc.postMessage({ pin: cleanPin, event });
      bc.close();
    } catch {
      // ignore broadcast errors
    }
  }
}

function revealDemoLiveGame(store: DemoStore, game: DemoLiveGame): void {
  if (game.phase !== 'question') return;
  const qid = game.question_order[game.question_index];
  const q = store.questions.find((x) => x.id === qid);
  if (!q) return;

  const qTime =
    q.time_limit_sec && q.time_limit_sec >= 5 && q.time_limit_sec <= 180
      ? q.time_limit_sec
      : game.question_time_sec;
  const isDouble = isLiveDoublePointsQuestion(
    game.question_index,
    game.question_order.length,
    game.double_points_every
  );

  const players = (store.livePlayers ?? []).filter((p) => p.game_id === game.id);
  const answers = store.liveAnswers ?? [];

  for (const p of players) {
    const ans = answers.find(
      (a) =>
        a.game_id === game.id &&
        a.question_index === game.question_index &&
        a.player_id === p.id
    );
    if (ans) {
      const isOk = q.correct_option_ids.includes(ans.option_id);
      const { points, nextStreak } = computeLivePoints({
        isCorrect: isOk,
        responseTimeMs: ans.response_time_ms,
        timeLimitSec: qTime,
        previousStreak: p.streak,
        isDoublePoints: isDouble,
      });
      ans.is_correct = isOk;
      ans.points_earned = points;
      p.score += points;
      p.streak = nextStreak;
      p.last_ok = isOk;
      p.last_pts = points;
      p.last_picked = ans.option_id;
    } else {
      p.streak = 0;
      p.last_ok = false;
      p.last_pts = 0;
      p.last_picked = null;
    }
  }

  game.phase = 'reveal';
  game.question_ends_at = null;
  game.is_paused = false;
  game.paused_remaining_ms = null;
  const hasNextQuestion = game.question_index + 1 < game.question_order.length;
  const autoSec = game.auto_advance_sec ?? 4;
  game.reveal_ends_at =
    hasNextQuestion && autoSec > 0 ? new Date(Date.now() + autoSec * 1000).toISOString() : null;
}

function advanceDemoLiveFromReveal(store: DemoStore, game: DemoLiveGame): void {
  if (game.phase !== 'reveal') return;
  const nowMs = Date.now();
  const nowIso = new Date(nowMs).toISOString();
  const nextIdx = game.question_index + 1;
  if (nextIdx < game.question_order.length) {
    const q = store.questions.find((x) => x.id === game.question_order[nextIdx]);
    const qTime =
      q?.time_limit_sec && q.time_limit_sec >= 5 && q.time_limit_sec <= 180
        ? q.time_limit_sec
        : game.question_time_sec;
    game.phase = 'question';
    game.question_index = nextIdx;
    game.question_started_at = nowIso;
    game.question_ends_at = new Date(nowMs + qTime * 1000).toISOString();
    game.reveal_ends_at = null;
    game.is_paused = false;
    game.paused_remaining_ms = null;
  } else {
    // Last question: wait for admin to open final results manually
    game.reveal_ends_at = null;
    game.is_paused = false;
    game.paused_remaining_ms = null;
  }
}

function buildDemoLiveView(
  store: DemoStore,
  game: DemoLiveGame,
  role: 'host' | 'display' | 'player',
  playerToken: string | null
): LiveGameView {
  const players = (store.livePlayers ?? []).filter((p) => p.game_id === game.id);
  const ranked = [...players]
    .sort((a, b) => b.score - a.score || a.joined_at.localeCompare(b.joined_at))
    .map((p, idx) => ({
      id: p.id,
      nickname: p.nickname,
      avatar: p.avatar,
      avatar_url: p.avatar_url ?? null,
      score: p.score,
      streak: p.streak,
      rank: idx + 1,
    }));

  const qid =
    game.question_index >= 0 && game.question_index < game.question_order.length
      ? game.question_order[game.question_index]
      : null;
  const q = qid ? store.questions.find((x) => x.id === qid) : null;
  const allQuizQs = store.questions
    .filter((x) => x.quiz_id === game.quiz_id)
    .sort((a, b) => a.position - b.position);

  let questionPayload: LiveGameView['question'] = null;
  if (q && (game.phase === 'question' || game.phase === 'reveal')) {
    const qAnswers = (store.liveAnswers ?? []).filter(
      (a) => a.game_id === game.id && a.question_index === game.question_index
    );
    const qTime =
      q.time_limit_sec && q.time_limit_sec >= 5 && q.time_limit_sec <= 180
        ? q.time_limit_sec
        : game.question_time_sec;
    const isDouble = isLiveDoublePointsQuestion(
      game.question_index,
      game.question_order.length,
      game.double_points_every
    );
    const bankNum = allQuizQs.findIndex((x) => x.id === q.id) + 1;
    const revealText = role !== 'player' || game.show_question_on_player || game.phase === 'reveal';

    questionPayload = {
      id: q.id,
      index: game.question_index,
      bank_number: bankNum > 0 ? bankNum : null,
      variant: q.variant ?? null,
      text: revealText ? q.prompt : null,
      image_url: revealText ? q.image_url : null,
      options: revealText ? q.options : q.options.map((o) => ({ id: o.id, text: '' })),
      option_count: q.options.length,
      answered_count: qAnswers.length,
      time_sec: qTime,
      started_at: game.question_started_at,
      ends_at: game.question_ends_at,
      is_double_points: isDouble,
      correct_option_ids: game.phase === 'reveal' ? q.correct_option_ids : null,
      explanation: game.phase === 'reveal' ? q.explanation : null,
      dist:
        game.phase === 'reveal'
          ? q.options.map((o) => ({
              option_id: o.id,
              count: qAnswers.filter((a) => a.option_id === o.id).length,
            }))
          : null,
    };
  }

  let me: LiveGameView['me'] = null;
  if (role === 'player' && playerToken) {
    const p = players.find((x) => x.player_token === playerToken);
    if (p) {
      const r = ranked.find((x) => x.id === p.id);
      const pickedNow =
        game.phase === 'question'
          ? (store.liveAnswers ?? []).find(
              (a) =>
                a.game_id === game.id &&
                a.question_index === game.question_index &&
                a.player_id === p.id
            )?.option_id ?? null
          : p.last_picked;
      me = {
        id: p.id,
        nickname: p.nickname,
        avatar: p.avatar,
        avatar_url: p.avatar_url ?? null,
        score: p.score,
        streak: p.streak,
        rank: r?.rank ?? 1,
        picked_option_id: pickedNow,
        last_ok: p.last_ok,
        last_pts: p.last_pts,
      };
    }
  }

  return {
    server_now: new Date().toISOString(),
    id: game.id,
    pin: game.pin,
    title: game.title,
    phase: game.phase,
    question_index: game.question_index,
    total_questions: game.question_order.length,
    player_count: players.length,
    show_question_on_player: game.show_question_on_player,
    allow_custom_avatar: game.allow_custom_avatar !== false,
    allow_late_join: game.allow_late_join !== false,
    is_paused: Boolean(game.is_paused),
    paused_remaining_ms: game.paused_remaining_ms ?? null,
    double_points_every: game.double_points_every,
    question_time_sec: game.question_time_sec,
    auto_advance_sec: game.auto_advance_sec ?? 4,
    reveal_ends_at: game.reveal_ends_at ?? null,
    players:
      role !== 'player' && game.phase === 'lobby'
        ? players.map((p) => ({
            id: p.id,
            nickname: p.nickname,
            avatar: p.avatar,
            avatar_url: p.avatar_url ?? null,
            score: p.score,
          }))
        : [],
    question: questionPayload,
    top: game.phase === 'final' ? ranked : game.phase === 'reveal' ? ranked.slice(0, 5) : [],
    me,
  };
}
