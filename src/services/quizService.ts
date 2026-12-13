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
  LiveGameSettingsCheck,
  LiveGameSummary,
  LiveGameView,
  LiveJoinResult,
  OpenPracticeRun,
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
  StudentProfileSource,
  StudentSessionState,
  SubmitContactInput,
  SubmitContactResult,
  TrustedDeviceRegistration,
  VerifyCertificateResult,
} from '../types/quiz';
import { isSupabaseConfigured } from '../lib/supabase';
import { supabaseService } from './supabaseService';
import { demoService } from './demoService';

export interface QuizService {
  readonly isDemo: boolean;

  // Admin Auth & Security (Strict Whitelist + TOTP 2FA)
  getAdminUser(): Promise<AdminUser | null>;
  signInAdmin(email: string, password: string, options?: { ephemeral?: boolean }): Promise<AdminUser>;
  signInAdminWithGoogle(options?: { ephemeral?: boolean }): Promise<void>;
  signInAdminWithGoogleIdToken(
    idToken: string,
    nonce: string,
    options?: { ephemeral?: boolean }
  ): Promise<AdminUser>;
  signOutAdmin(scope?: 'local' | 'global'): Promise<void>;
  onAuthChange(cb: (user: AdminUser | null) => void): () => void;
  verifyAdminMfa(factorId: string, code: string): Promise<AdminUser>;
  listAdminMfaFactors(): Promise<AdminMfaFactor[]>;
  enrollAdminMfa(friendlyName?: string): Promise<AdminMfaEnrollment>;
  unenrollAdminMfa(factorId: string): Promise<void>;
  getAdminSecurityStatus(): Promise<AdminSecurityStatus>;

  // Student Flow
  joinWithOtp(code: string, displayName: string, studentIdentifier?: string): Promise<JoinSessionResult>;
  getStudentSessionState(accessToken: string): Promise<StudentSessionState>;
  setParticipantReady(accessToken: string, ready: boolean): Promise<void>;
  submitAnswer(accessToken: string, questionId: string, selectedOptionIds: string[]): Promise<void>;
  advanceSelfPaced(accessToken: string, action: 'reveal' | 'next'): Promise<{ finished?: boolean }>;
  getSessionStatistics(sessionId: string, accessToken?: string): Promise<SessionStatistics>;
  subscribeSessionPulse(sessionId: string, onPulse: () => void): () => void;

  // Open Practice (Public Quizzes without OTP)
  listPublicQuizzes(): Promise<PublicQuizSummary[]>;
  getPublicQuizPractice(quizId: string): Promise<PublicQuizPracticeBundle>;

  // Live Kahoot Arena (Buzzin 6-digit PIN Live Games)
  listLiveGames(): Promise<LiveGameSummary[]>;
  createLiveGame(input: CreateLiveGameInput): Promise<{ id: string; pin: string; title: string; total_questions: number }>;
  deleteLiveGame(pin: string): Promise<void>;
  liveHostNext(pin: string): Promise<LiveGameView>;
  liveTogglePause(pin: string): Promise<LiveGameView>;
  liveFinishEarly(pin: string): Promise<LiveGameView>;
  liveGetAnalytics(pin: string): Promise<LiveGameAnalytics>;
  liveCheckGameSettings(pin: string): Promise<LiveGameSettingsCheck>;
  liveJoinPlayer(
    pin: string,
    nickname: string,
    avatar: number,
    existingToken?: string | null,
    avatarUrl?: string | null
  ): Promise<LiveJoinResult>;
  liveClearPlayerAvatar(pin: string, playerId: string): Promise<void>;
  liveLeavePlayer(playerToken: string): Promise<void>;
  liveRemovePlayer(pin: string, playerId: string): Promise<void>;
  liveSubmitAnswer(playerToken: string, optionId: string): Promise<LiveGameView>;
  liveGetView(pin: string, role: 'host' | 'display' | 'player', playerToken?: string | null): Promise<LiveGameView>;
  subscribeLiveGamePulse(pin: string, onPulse: (event?: string) => void): () => void;

  // Admin Groups
  listGroups(): Promise<Group[]>;
  createGroup(input: { name: string; code: string; subject: string; description: string }): Promise<Group>;
  updateGroup(id: string, input: Partial<Pick<Group, 'name' | 'code' | 'subject' | 'description' | 'is_archived'>>): Promise<Group>;
  deleteGroup(id: string): Promise<void>;

  // Admin Quizzes & Questions
  listQuizzes(): Promise<Quiz[]>;
  getQuizWithQuestions(quizId: string): Promise<{ quiz: Quiz; questions: Question[] }>;
  createQuiz(input: Partial<Quiz> & { title: string }): Promise<Quiz>;
  updateQuiz(quizId: string, input: Partial<Quiz>): Promise<Quiz>;
  deleteQuiz(quizId: string): Promise<void>;
  archiveQuiz(
    quizId: string,
    options?: {
      note?: string | null;
      createReplacement?: boolean;
      keepPublicOnNew?: boolean;
    }
  ): Promise<{ archivedQuizId: string; replacementQuizId: string | null }>;
  restoreQuiz(quizId: string): Promise<void>;
  saveQuizQuestions(quizId: string, questions: QuestionDraft[]): Promise<Question[]>;
  uploadQuizAsset(file: File): Promise<{ url: string; name: string }>;

  // Admin Sessions & OTPs
  listSessions(groupId?: string): Promise<QuizSession[]>;
  createSession(input: {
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
  }): Promise<QuizSession>;
  deleteSession(sessionId: string): Promise<void>;
  controlSession(
    sessionId: string,
    action: 'tick' | 'start' | 'reveal' | 'next' | 'pause' | 'resume' | 'finish' | 'restart'
  ): Promise<QuizSession>;
  getAdminSessionMonitor(sessionId: string): Promise<AdminSessionMonitorData>;
  listOtps(groupId: string, sessionId?: string): Promise<OtpCode[]>;
  generateOtps(input: GenerateOtpInput): Promise<OtpCode[]>;
  toggleOtpActive(otpId: string, isActive: boolean): Promise<void>;
  deleteOtp(otpId: string): Promise<void>;

  // Dispatch Desk (/contact) & Admin Inbox
  submitContactMessage(input: SubmitContactInput): Promise<SubmitContactResult>;
  listContactMessages(): Promise<ContactMessage[]>;
  updateContactMessageStatus(id: string, status: ContactMessageStatus): Promise<void>;
  deleteContactMessage(id: string): Promise<void>;

  // Admin Audit Log & Sign-In Attempts
  listAdminAuditLogs(limit?: number): Promise<AdminAuditListResult>;
  logAdminSignInAttempt(input: {
    email?: string | null;
    action: string;
    outcome: AdminAuditOutcome;
    reason?: string | null;
    details?: Record<string, unknown>;
  }): Promise<void>;
  logAdminAction(input: {
    category: AdminAuditCategory;
    action: string;
    outcome?: AdminAuditOutcome;
    targetType?: string | null;
    targetId?: string | null;
    targetLabel?: string | null;
    reason?: string | null;
    details?: Record<string, unknown>;
  }): Promise<void>;

  // Admin Calendar Pinned Sticky-Note Reminders
  listCalendarReminders(): Promise<CalendarReminder[]>;
  createCalendarReminder(input: CreateCalendarReminderInput): Promise<CalendarReminder>;
  updateCalendarReminder(
    id: string,
    patch: Partial<Pick<CalendarReminder, 'title' | 'note' | 'time_label' | 'color' | 'is_done' | 'date_key'>>
  ): Promise<CalendarReminder>;
  deleteCalendarReminder(id: string): Promise<void>;

  // Global Site Visual Settings (Admin-controlled Snowfall & Button Snow Caps)
  getSnowfallEnabled(): Promise<{ enabled: boolean; dbReady: boolean }>;
  setSnowfallEnabled(enabled: boolean): Promise<{ enabled: boolean; dbReady: boolean }>;
  subscribeSnowfallEnabled(onChange: (enabled: boolean) => void): () => void;

  getSnowCapsEnabled(): Promise<{ enabled: boolean; dbReady: boolean }>;
  setSnowCapsEnabled(enabled: boolean): Promise<{ enabled: boolean; dbReady: boolean }>;
  subscribeSnowCapsEnabled(onChange: (enabled: boolean) => void): () => void;

  // Global Site-Wide Announcement Banner
  getAnnouncementBanner(): Promise<{ config: AnnouncementBannerConfig; dbReady: boolean }>;
  setAnnouncementBanner(
    config: Omit<AnnouncementBannerConfig, 'updated_at'>
  ): Promise<{ config: AnnouncementBannerConfig; dbReady: boolean }>;
  subscribeAnnouncementBanner(onChange: (config: AnnouncementBannerConfig) => void): () => void;

  // Global Site Appearance Studio (Seasonal Effects, Brand Accent, Countdown, Branding, Maintenance)
  getSiteAppearance(): Promise<{ config: SiteAppearanceConfig; dbReady: boolean; hasStoredRow: boolean }>;
  setSiteAppearance(
    config: Omit<SiteAppearanceConfig, 'updated_at'>
  ): Promise<{ config: SiteAppearanceConfig; dbReady: boolean }>;
  subscribeSiteAppearance(onChange: (config: SiteAppearanceConfig) => void): () => void;

  // Open Practice Analytics
  recordOpenPracticeRun(input: RecordPracticeRunInput): Promise<void>;
  listOpenPracticeRuns(limit?: number): Promise<{ runs: OpenPracticeRun[]; dbReady: boolean }>;
  clearOpenPracticeRuns(): Promise<void>;

  // Permanent Group Student Roster
  listGroupRoster(groupId: string): Promise<{ students: GroupRosterStudent[]; dbReady: boolean }>;
  addGroupRosterStudents(
    groupId: string,
    entries: CreateRosterStudentInput[]
  ): Promise<{ students: GroupRosterStudent[]; dbReady: boolean }>;
  updateGroupRosterStudent(
    id: string,
    groupId: string,
    patch: Partial<CreateRosterStudentInput>
  ): Promise<void>;
  deleteGroupRosterStudent(id: string, groupId: string): Promise<void>;
  clearGroupRoster(groupId: string): Promise<void>;

  // Full JSON Backup & Restore
  exportFullBackup(): Promise<FullBackupBundle>;
  restoreFullBackup(
    bundle: FullBackupBundle,
    options?: { skipExisting?: boolean }
  ): Promise<BackupRestoreReport>;

  // Discord Webhook Integrations (D1 Contact, D2 Security & Audit, D4 Studio Announcements)
  getDiscordIntegration(): Promise<{ config: DiscordIntegrationConfig; dbReady: boolean }>;
  setDiscordIntegration(
    config: Omit<DiscordIntegrationConfig, 'updated_at'>
  ): Promise<{ config: DiscordIntegrationConfig; dbReady: boolean }>;
  sendDiscordNotification(input: DiscordSendInput): Promise<DiscordSendResult>;

  // Official Certificate Registry & Public QR Verification
  listIssuedCertificates(limit?: number): Promise<{ items: IssuedCertificate[]; dbReady: boolean }>;
  registerIssuedCertificates(
    items: IssueCertificateInput[]
  ): Promise<{ items: IssuedCertificate[]; dbReady: boolean }>;
  setCertificateStatus(
    id: string,
    status: CertificateStatus,
    reason?: string | null
  ): Promise<IssuedCertificate>;
  deleteIssuedCertificate(id: string): Promise<void>;
  verifyCertificate(serial: string): Promise<VerifyCertificateResult>;

  // Fast Admin Security Gates (S1 Trusted Device, S2 Quick PIN, S4 Pre-Login Gate, S5 Discord Approval)
  getAdminSecurityGates(): Promise<AdminSecurityGatesState>;
  registerTrustedDevice(
    deviceLabel?: string,
    ttlDays?: number
  ): Promise<TrustedDeviceRegistration>;
  revokeTrustedDevice(deviceId: string): Promise<void>;
  setAdminQuickPin(
    pin: string | null,
    idleLockMinutes?: number
  ): Promise<{ pin_enabled: boolean; idle_lock_minutes: number }>;
  verifyAdminQuickPin(pin: string): Promise<boolean>;
  getAdminGateStatus(): Promise<{ required: boolean; dbReady: boolean }>;
  verifyAdminGateKey(key: string): Promise<boolean>;
  setAdminGateKey(enabled: boolean, key?: string | null): Promise<{ gate_enabled: boolean }>;
  setAdminDiscordApproval(enabled: boolean): Promise<{ discord_approval_required: boolean }>;
  requestDiscordLoginApproval(deviceLabel?: string): Promise<DiscordLoginApprovalRequest>;
  checkDiscordLoginApproval(approvalId: string): Promise<DiscordLoginApprovalCheck>;
  decideDiscordLoginApproval(
    token: string,
    action: 'approve' | 'deny'
  ): Promise<DiscordLoginApprovalDecision>;

  // Student Profiles & Unified Results Cabinet (Migration 029)
  listPublicGroupsForStudent(): Promise<PublicGroupOption[]>;
  studentLookupCode(studentCode: string): Promise<StudentCodeLookupResult>;
  studentRegisterOrActivate(input: {
    studentCode: string;
    pin: string;
    fullName?: string;
    groupId?: string | null;
  }): Promise<StudentAuthResult>;
  studentLoginWithPin(studentCode: string, pin: string): Promise<StudentAuthResult>;
  studentLogout(): Promise<void>;
  studentChangePin(currentPin: string, newPin: string): Promise<void>;
  getStudentDashboard(): Promise<StudentDashboardData>;
  attachStudentActivity(
    kind: 'otp' | 'live',
    targetId: string,
    accessToken: string
  ): Promise<boolean>;

  // Admin Student Profile Directory & Controls
  adminListStudentProfiles(): Promise<{ items: AdminStudentProfileRow[]; dbReady: boolean }>;
  adminSyncRosterToStudentProfiles(groupId?: string | null): Promise<{ created_count: number }>;
  adminCreateStudentProfile(input: {
    studentCode: string;
    fullName: string;
    groupId?: string | null;
    pin?: string | null;
  }): Promise<{ id: string; student_code: string; full_name: string }>;
  adminResetStudentPin(studentId: string, newPin?: string | null): Promise<{ has_pin: boolean }>;
  adminUpdateStudentProfile(
    studentId: string,
    updates: {
      fullName?: string;
      groupId?: string | null;
      clearGroup?: boolean;
      isActive?: boolean;
      source?: StudentProfileSource;
    }
  ): Promise<void>;
  adminDeleteStudentProfile(studentId: string): Promise<void>;
}

export const quizService: QuizService = isSupabaseConfigured ? supabaseService : demoService;
