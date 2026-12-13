export type Locale = 'uz' | 'en' | 'ru';

export type SessionMode = 'sync' | 'self_paced';
export type SessionStatus = 'lobby' | 'active' | 'revealing' | 'paused' | 'finished';
export type ExplanationMode = 'always' | 'on_wrong' | 'after_close';
export type OtpType = 'shared' | 'single_use';
export type QuestionSelectionMode = 'random_all' | 'range_ordered' | 'range_shuffled';

export interface QuestionOption {
  id: string;
  text: string;
}

export interface Group {
  id: string;
  name: string;
  code: string;
  subject: string;
  description: string;
  is_archived: boolean;
  created_at: string;
  updated_at: string;
}

export interface Quiz {
  id: string;
  title: string;
  description: string;
  subject: string;
  is_public?: boolean;
  is_archived?: boolean;
  archived_at?: string | null;
  archive_note?: string | null;
  show_who_voted: boolean;
  allow_multiple_answers: boolean;
  allow_revoting: boolean;
  shuffle_options: boolean;
  shuffle_questions: boolean;
  default_time_limit_sec: number;
  reveal_delay_sec: number;
  show_explanation_mode: ExplanationMode;
  auto_advance_when_all_voted: boolean;
  created_at: string;
  updated_at: string;
  question_count?: number;
  variant_counts?: Record<string, number>;
}

export interface PublicQuizSummary {
  id: string;
  title: string;
  description: string;
  subject: string;
  is_public: boolean;
  allow_multiple_answers: boolean;
  shuffle_options: boolean;
  default_time_limit_sec: number;
  show_explanation_mode: ExplanationMode;
  question_count: number;
  variant_counts: Record<string, number>;
  updated_at: string;
}

export interface PublicQuizPracticeBundle {
  quiz: Quiz;
  questions: Question[];
}

// ============================================================================
// Live Kahoot Arena (Buzzin-style 6-digit PIN Live Games)
// ============================================================================

export type LiveGamePhase = 'lobby' | 'question' | 'reveal' | 'final';

export interface LiveGameSummary {
  id: string;
  pin: string;
  quiz_id: string;
  title: string;
  phase: LiveGamePhase;
  question_index: number;
  total_questions: number;
  player_count: number;
  show_question_on_player: boolean;
  allow_custom_avatar?: boolean;
  allow_late_join?: boolean;
  question_time_sec: number;
  double_points_every: number;
  auto_advance_sec?: number;
  created_at: string;
}

export interface LiveGameSettingsCheck {
  exists: boolean;
  phase: LiveGamePhase | null;
  allow_custom_avatar: boolean;
  allow_late_join?: boolean;
}

export interface LivePlayerChip {
  id: string;
  nickname: string;
  avatar: number;
  avatar_url?: string | null;
  score: number;
}

export interface LiveLeaderboardEntry {
  id: string;
  nickname: string;
  avatar: number;
  avatar_url?: string | null;
  score: number;
  streak: number;
  rank: number;
}

export interface LiveOptionDist {
  option_id: string;
  count: number;
}

export interface LiveQuestionPayload {
  id: string;
  index: number;
  bank_number?: number | null;
  variant?: string | null;
  text: string | null;
  image_url: string | null;
  options: QuestionOption[];
  option_count: number;
  answered_count: number;
  time_sec: number;
  started_at: string | null;
  ends_at: string | null;
  is_double_points: boolean;
  correct_option_ids: string[] | null;
  explanation: string | null;
  dist: LiveOptionDist[] | null;
}

export interface LiveMeState {
  id: string;
  nickname: string;
  avatar: number;
  avatar_url?: string | null;
  score: number;
  streak: number;
  rank: number;
  picked_option_id: string | null;
  last_ok: boolean | null;
  last_pts: number;
}

export interface LiveGameView {
  server_now: string;
  id: string;
  pin: string;
  title: string;
  phase: LiveGamePhase;
  question_index: number;
  total_questions: number;
  player_count: number;
  show_question_on_player: boolean;
  allow_custom_avatar?: boolean;
  allow_late_join?: boolean;
  is_paused?: boolean;
  paused_remaining_ms?: number | null;
  double_points_every: number;
  question_time_sec: number;
  auto_advance_sec?: number;
  reveal_ends_at?: string | null;
  players: LivePlayerChip[];
  question: LiveQuestionPayload | null;
  top: LiveLeaderboardEntry[];
  me: LiveMeState | null;
}

export interface LiveAnalyticsPlayerRow {
  rank: number;
  id: string;
  nickname: string;
  score: number;
  streak: number;
  correct_count: number;
  incorrect_count: number;
  unanswered_count: number;
  accuracy_pct: number;
  avg_time_ms: number;
}

export interface LiveAnalyticsQuestionOption {
  id: string;
  text: string;
  is_correct: boolean;
  vote_count: number;
}

export interface LiveAnalyticsQuestionRow {
  index: number;
  bank_number: number | null;
  variant: string | null;
  prompt: string;
  answered_count: number;
  correct_count: number;
  incorrect_count: number;
  unanswered_count: number;
  accuracy_pct: number;
  avg_time_ms: number;
  options: LiveAnalyticsQuestionOption[];
}

export interface LiveGameAnalytics {
  pin: string;
  title: string;
  total_questions: number;
  questions_played: number;
  player_count: number;
  leaderboard: LiveAnalyticsPlayerRow[];
  questions: LiveAnalyticsQuestionRow[];
}

export interface LiveJoinResult {
  player_id: string;
  player_token: string;
  pin: string;
  nickname: string;
  avatar: number;
  avatar_url?: string | null;
}

export interface CreateLiveGameInput {
  quiz_id: string;
  title?: string;
  question_count: number | null;
  selection_mode: QuestionSelectionMode;
  selected_variants: string[] | null;
  time_per_question: number;
  show_question_on_player: boolean;
  allow_custom_avatar?: boolean;
  allow_late_join?: boolean;
  double_points_every: number;
  auto_advance_sec?: number;
  range_start?: number | null;
  range_end?: number | null;
}

export interface Question {
  id: string;
  quiz_id: string;
  position: number;
  variant?: string | null;
  prompt: string;
  image_url: string | null;
  options: QuestionOption[];
  correct_option_ids: string[];
  allow_multiple_override: boolean | null;
  time_limit_sec: number | null;
  explanation: string | null;
  explanation_attachment_url: string | null;
  explanation_attachment_name: string | null;
  points: number;
  created_at?: string;
}

export interface QuestionDraft {
  id?: string;
  variant?: string | null;
  prompt: string;
  image_url: string | null;
  options: QuestionOption[];
  correct_option_ids: string[];
  allow_multiple_override: boolean | null;
  time_limit_sec: number | null;
  explanation: string | null;
  explanation_attachment_url: string | null;
  explanation_attachment_name: string | null;
  points: number;
}

export interface QuizSession {
  id: string;
  group_id: string;
  quiz_id: string;
  title: string;
  mode: SessionMode;
  status: SessionStatus;
  question_order: string[];
  question_count?: number | null;
  question_selection_mode?: QuestionSelectionMode;
  randomize_per_participant?: boolean;
  selected_variants?: string[] | null;
  assign_variant_per_participant?: boolean;
  question_range_start?: number | null;
  question_range_end?: number | null;
  current_question_index: number;
  question_started_at: string | null;
  question_ends_at: string | null;
  reveal_ends_at: string | null;
  paused_remaining_ms: number | null;
  paused_from_status: 'active' | 'revealing' | null;
  closes_at: string | null;
  allow_student_start: boolean;
  min_ready_to_start: number;
  started_at: string | null;
  finished_at: string | null;
  created_at: string;
  // Optional enriched fields on client
  group_name?: string;
  quiz_title?: string;
  participant_count?: number;
}

export interface OtpCode {
  id: string;
  group_id: string;
  session_id: string | null;
  code: string;
  otp_type: OtpType;
  label: string | null;
  assigned_student_name: string | null;
  assigned_student_id: string | null;
  max_uses: number | null;
  used_count: number;
  expires_at: string | null;
  is_active: boolean;
  created_at: string;
}

export interface JoinSessionResult {
  participant_id: string;
  access_token: string;
  session_id: string;
  group_id: string;
  group_name: string;
  session_title: string;
  mode: SessionMode;
  display_name: string;
  student_identifier: string | null;
  assigned_variant?: string | null;
}

export interface OptionVoteSummary {
  option_id: string;
  count: number;
  voters: string[];
}

export interface StudentQuestionPayload {
  id: string;
  index: number;
  bank_number?: number;
  variant?: string | null;
  total: number;
  prompt: string;
  image_url: string | null;
  options: QuestionOption[];
  allow_multiple: boolean;
  time_limit_sec: number;
  points: number;
  started_at: string | null;
  ends_at: string | null;
  is_revealed: boolean;
  answered_count: number;
  my_answer: {
    selected_option_ids: string[];
    is_correct: boolean | null;
    points_earned: number | null;
    response_time_ms: number;
    revision_count: number;
  } | null;
  correct_option_ids: string[] | null;
  explanation: string | null;
  explanation_attachment_url: string | null;
  explanation_attachment_name: string | null;
  vote_summary: OptionVoteSummary[] | null;
}

export interface StudentParticipantItem {
  id: string;
  display_name: string;
  student_identifier: string | null;
  assigned_variant?: string | null;
  is_ready: boolean;
  is_me: boolean;
  finished: boolean;
}

export interface StudentSessionState {
  server_now: string;
  session: {
    id: string;
    title: string;
    group_id: string;
    group_name: string;
    group_code: string;
    quiz_title: string;
    quiz_subject: string;
    mode: SessionMode;
    status: SessionStatus;
    total_questions: number;
    question_selection_mode?: QuestionSelectionMode;
    randomize_per_participant?: boolean;
    selected_variants?: string[] | null;
    assign_variant_per_participant?: boolean;
    current_question_index: number;
    reveal_ends_at: string | null;
    paused_remaining_ms: number | null;
    closes_at: string | null;
    allow_student_start: boolean;
    min_ready_to_start: number;
    settings: {
      show_who_voted: boolean;
      allow_multiple_answers: boolean;
      allow_revoting: boolean;
      shuffle_options: boolean;
      default_time_limit_sec: number;
      reveal_delay_sec: number;
      show_explanation_mode: ExplanationMode;
    };
  };
  participant: {
    id: string;
    display_name: string;
    student_identifier: string | null;
    assigned_variant?: string | null;
    is_ready: boolean;
    self_paced_done: boolean;
    self_paced_revealed: boolean;
  };
  participants: StudentParticipantItem[];
  participant_count: number;
  current_question: StudentQuestionPayload | null;
}

export interface LeaderboardRow {
  rank: number;
  participant_id: string;
  display_name: string;
  student_identifier: string | null;
  assigned_variant?: string | null;
  answered_count: number;
  correct_count: number;
  incorrect_count: number;
  unanswered_count: number;
  total_questions: number;
  accuracy_pct: number;
  total_points: number;
  total_time_ms: number;
  avg_time_ms: number;
  is_me: boolean;
}

export interface QuestionStatOption {
  id: string;
  text: string;
  is_correct: boolean;
  vote_count: number;
  voters: string[];
}

export interface QuestionStatRow {
  question_id: string;
  index: number;
  bank_number?: number;
  variant?: string | null;
  prompt: string;
  correct_option_ids: string[];
  explanation: string | null;
  assigned_count?: number;
  answered_count: number;
  correct_count: number;
  unanswered_count: number;
  accuracy_pct: number;
  avg_time_ms: number;
  options: QuestionStatOption[];
}

export interface SessionStatistics {
  session_id: string;
  session_title: string;
  group_name: string;
  group_code: string;
  quiz_title: string;
  mode: SessionMode;
  status: SessionStatus;
  question_selection_mode?: QuestionSelectionMode;
  randomize_per_participant?: boolean;
  selected_variants?: string[] | null;
  assign_variant_per_participant?: boolean;
  started_at: string | null;
  finished_at: string | null;
  show_who_voted: boolean;
  summary: {
    participant_count: number;
    completed_count: number;
    total_questions: number;
    avg_correct: number;
    avg_accuracy_pct: number;
    avg_response_time_ms: number;
    highest_correct: number;
  };
  leaderboard: LeaderboardRow[];
  questions: QuestionStatRow[];
}

export interface AdminSessionMonitorData {
  server_now: string;
  session: QuizSession;
  group: Group;
  quiz: Quiz;
  questions: Question[];
  participants: Array<{
    id: string;
    display_name: string;
    student_identifier: string | null;
    assigned_variant?: string | null;
    is_ready: boolean;
    self_paced_question_index: number;
    self_paced_finished_at: string | null;
    joined_at: string;
    answered_current: boolean;
  }>;
  otps: OtpCode[];
  current_question_votes: OptionVoteSummary[];
  current_answered_count: number;
}

export interface AdminUser {
  id: string;
  email: string;
  mfaRequired?: boolean;
  mfaFactorId?: string | null;
  aal?: 'aal1' | 'aal2' | null;
  trustedDevice?: boolean;
  discordApprovalRequired?: boolean;
  pinEnabled?: boolean;
  idleLockMinutes?: number;
}

export interface AdminMfaFactor {
  id: string;
  friendly_name: string | null;
  status: 'verified' | 'unverified';
  created_at: string;
}

export interface AdminMfaEnrollment {
  factorId: string;
  qrCode: string;
  secret: string;
  uri: string;
}

export interface AdminSecurityStatus {
  is_admin: boolean;
  role: string | null;
  aal: string | null;
  total_admins: number;
  strict_migration_ready?: boolean;
}

export interface GenerateOtpInput {
  group_id: string;
  session_id: string | null;
  otp_type: OtpType;
  count: number;
  max_uses: number | null;
  expires_at: string | null;
  label: string | null;
  entries?: Array<{ name: string; student_id?: string }>;
}

export type ContactTopic = 'exam' | 'tech' | 'collab' | 'other';
export type ContactMessageStatus = 'new' | 'read' | 'resolved';

export interface ContactMessage {
  id: string;
  slip_code: string;
  topic: ContactTopic;
  sender_name: string;
  sender_group: string | null;
  reply_contact: string;
  message: string;
  status: ContactMessageStatus;
  created_at: string;
}

export interface SubmitContactInput {
  topic: ContactTopic;
  sender_name: string;
  sender_group?: string | null;
  reply_contact: string;
  message: string;
}

export interface SubmitContactResult {
  id: string;
  slip_code: string;
  topic: ContactTopic;
  created_at: string;
}

export type AdminAuditCategory =
  | 'auth'
  | 'group'
  | 'quiz'
  | 'session'
  | 'otp'
  | 'live'
  | 'message'
  | 'security'
  | 'system';

export type AdminAuditOutcome = 'success' | 'failed' | 'blocked' | 'info';

export interface AdminAuditLogEntry {
  id: string;
  category: AdminAuditCategory;
  action: string;
  outcome: AdminAuditOutcome;
  actor_email: string | null;
  actor_user_id?: string | null;
  target_type?: string | null;
  target_id?: string | null;
  target_label?: string | null;
  reason?: string | null;
  ip_address?: string | null;
  user_agent?: string | null;
  details?: Record<string, unknown>;
  created_at: string;
}

export interface AdminAuditListResult {
  logs: AdminAuditLogEntry[];
  dbReady: boolean;
}

export type ReminderColor = 'yellow' | 'mint' | 'sky' | 'rose';

export interface CalendarReminder {
  id: string;
  date_key: string;
  time_label: string | null;
  title: string;
  note: string | null;
  color: ReminderColor;
  is_done: boolean;
  created_at: string;
}

export interface CreateCalendarReminderInput {
  date_key: string;
  time_label?: string | null;
  title: string;
  note?: string | null;
  color: ReminderColor;
}

export type AnnouncementTone = 'info' | 'success' | 'warning' | 'urgent';

export interface AnnouncementBannerConfig {
  enabled: boolean;
  title: string;
  message: string;
  tone: AnnouncementTone;
  link_label: string;
  link_url: string;
  dismissible: boolean;
  expires_at: string | null;
  updated_at: string;
}

export interface OpenPracticeRun {
  id: string;
  quiz_id: string | null;
  quiz_title: string;
  quiz_subject: string;
  total_questions: number;
  answered_count: number;
  correct_count: number;
  accuracy_pct: number;
  elapsed_sec: number;
  timed: boolean;
  is_retry_wrong: boolean;
  selected_variants: string[] | null;
  created_at: string;
}

export interface RecordPracticeRunInput {
  quiz_id: string | null;
  quiz_title: string;
  quiz_subject: string;
  total_questions: number;
  answered_count: number;
  correct_count: number;
  elapsed_sec: number;
  timed: boolean;
  is_retry_wrong: boolean;
  selected_variants?: string[] | null;
}

export interface GroupRosterStudent {
  id: string;
  group_id: string;
  full_name: string;
  student_identifier: string | null;
  note: string | null;
  created_at: string;
}

export interface CreateRosterStudentInput {
  full_name: string;
  student_identifier?: string | null;
  note?: string | null;
}

export interface FullBackupBundle {
  schema_version: 2;
  platform: 'CSPU Finals';
  exported_at: string;
  summary: {
    groups: number;
    roster_students: number;
    quizzes: number;
    questions: number;
    reminders: number;
    sessions: number;
    live_games: number;
  };
  groups: Array<
    Pick<Group, 'id' | 'name' | 'code' | 'subject' | 'description' | 'is_archived'> & {
      roster: CreateRosterStudentInput[];
    }
  >;
  quizzes: Array<
    Pick<
      Quiz,
      | 'id'
      | 'title'
      | 'description'
      | 'subject'
      | 'is_public'
      | 'show_who_voted'
      | 'allow_multiple_answers'
      | 'allow_revoting'
      | 'shuffle_options'
      | 'shuffle_questions'
      | 'default_time_limit_sec'
      | 'reveal_delay_sec'
      | 'show_explanation_mode'
      | 'auto_advance_when_all_voted'
    > & {
      questions: QuestionDraft[];
    }
  >;
  calendar_reminders: CreateCalendarReminderInput[];
  announcement_banner?: AnnouncementBannerConfig | null;
  sessions?: QuizSession[];
  live_games?: LiveGameSummary[];
}

export interface BackupRestoreReport {
  groupsCreated: number;
  groupsSkipped: number;
  rosterAdded: number;
  quizzesCreated: number;
  quizzesSkipped: number;
  questionsAdded: number;
  remindersAdded: number;
}

export type SeasonalEffectMode = 'none' | 'snow' | 'spring' | 'autumn' | 'celebration';
export type SeasonalDensity = 'calm' | 'balanced' | 'festive';
export type ButtonCapStyle = 'auto' | 'snow' | 'spring' | 'autumn' | 'celebration';
export type BrandAccentPreset = 'navy' | 'emerald' | 'burgundy' | 'slate';

export interface CampusQuickLink {
  label: string;
  url: string;
}

export interface SiteAppearanceConfig {
  seasonal_effect: SeasonalEffectMode;
  seasonal_density: SeasonalDensity;
  button_cap_style: ButtonCapStyle;
  brand_accent: BrandAccentPreset;
  countdown_enabled: boolean;
  countdown_label: string;
  countdown_target_at: string | null;
  home_badge_override: string;
  home_hero_title_override: string;
  home_hero_lead_override: string;
  home_poster_url: string;
  department_subtitle: string;
  footer_note_override: string;
  hide_open_tests: boolean;
  hide_live_arena: boolean;
  footer_links: CampusQuickLink[];
  notice_modal_enabled: boolean;
  notice_modal_tone: AnnouncementTone;
  notice_modal_title: string;
  notice_modal_body: string;
  notice_modal_ack_label: string;
  notice_modal_link_label: string;
  notice_modal_link_url: string;
  notice_modal_expires_at: string | null;
  notice_modal_version: string;
  maintenance_enabled: boolean;
  maintenance_title: string;
  maintenance_message: string;
  maintenance_eta: string;
  updated_at: string | null;
}

export type DiscordChannelKey = 'admin' | 'announcements';

export interface DiscordIntegrationConfig {
  enabled: boolean;
  admin_webhook_url: string;
  announcements_webhook_url: string;
  notify_contact: boolean;
  notify_security_auth: boolean;
  notify_security_critical: boolean;
  sync_banner_default: boolean;
  sync_notice_modal_default: boolean;
  portal_base_url: string;
  updated_at: string | null;
}

export interface DiscordSendInput {
  channel: DiscordChannelKey;
  title: string;
  description: string;
  tone?: AnnouncementTone;
  badge?: string;
  link_label?: string;
  link_url?: string;
  footer?: string;
}

export interface DiscordSendResult {
  ok: boolean;
  mode: 'supabase' | 'demo';
  request_id?: number | null;
}

export type CertificateTemplateKind = 'academic' | 'arena' | 'swiss';
export type CertificateSourceType = 'session' | 'live' | 'manual';
export type CertificateStatus = 'valid' | 'revoked';

export interface IssuedCertificate {
  id: string;
  serial: string;
  template: CertificateTemplateKind;
  lang: Locale;
  place: 1 | 2 | 3;
  recipient_name: string;
  group_name: string;
  subject: string;
  score: string;
  grade: string;
  issue_date: string;
  sig1_name: string;
  sig1_role: string;
  sig2_name: string;
  sig2_role: string;
  source_type: CertificateSourceType;
  source_ref: string | null;
  status: CertificateStatus;
  revoked_reason: string | null;
  revoked_at: string | null;
  issued_by_email?: string | null;
  created_at: string;
}

export interface IssueCertificateInput {
  serial: string;
  template: CertificateTemplateKind;
  lang: Locale;
  place: 1 | 2 | 3;
  recipient_name: string;
  group_name: string;
  subject: string;
  score: string;
  grade: string;
  issue_date: string;
  sig1_name: string;
  sig1_role: string;
  sig2_name: string;
  sig2_role: string;
  source_type: CertificateSourceType;
  source_ref?: string | null;
}

export interface VerifyCertificateResult {
  found: boolean;
  dbReady: boolean;
  certificate: Omit<IssuedCertificate, 'id' | 'source_ref' | 'issued_by_email'> | null;
}

export interface AdminTrustedDevice {
  id: string;
  device_label: string;
  ip_address: string | null;
  created_at: string;
  last_used_at: string;
  expires_at: string;
}

export interface AdminSecurityGatesState {
  dbReady: boolean;
  pin_enabled: boolean;
  idle_lock_minutes: number;
  gate_enabled: boolean;
  discord_approval_required: boolean;
  discord_admin_ready: boolean;
  trusted_devices: AdminTrustedDevice[];
  current_device_trusted: boolean;
  current_device_id: string | null;
}

export interface TrustedDeviceRegistration {
  id: string;
  token: string;
  device_label: string;
  expires_at: string;
}

export type DiscordApprovalStatus = 'pending' | 'approved' | 'denied' | 'expired';

export interface DiscordLoginApprovalRequest {
  approval_id: string;
  expires_at: string;
  status: DiscordApprovalStatus;
  demo_approve_token?: string;
  demo_deny_token?: string;
}

export interface DiscordLoginApprovalCheck {
  status: DiscordApprovalStatus;
  expires_at?: string | null;
  decided_at?: string | null;
}

export interface DiscordLoginApprovalDecision {
  ok: boolean;
  status?: DiscordApprovalStatus;
  reason?: string;
  already_decided?: boolean;
  email?: string;
  device_label?: string;
}

// ============================================================================
// Student Profiles & Unified Results Cabinet (Migration 029)
// ============================================================================

export type StudentProfileSource = 'roster' | 'self';

export interface PublicGroupOption {
  id: string;
  name: string;
  code: string;
  subject: string;
}

export interface StudentProfile {
  id: string;
  student_code: string;
  full_name: string;
  group_id: string | null;
  group_name: string;
  source: StudentProfileSource;
  created_at: string;
  last_login_at: string | null;
}

export type StudentLookupStatus =
  | 'login_ready'
  | 'needs_pin'
  | 'roster_ready'
  | 'available'
  | 'suspended';

export interface StudentCodeLookupResult {
  status: StudentLookupStatus;
  student_code: string;
  full_name?: string;
  group_id?: string | null;
  group_name?: string;
  source?: StudentProfileSource;
}

export interface StudentAuthResult {
  token: string;
  profile: StudentProfile;
}

export interface StudentOtpHistoryItem {
  participant_id: string;
  session_id: string;
  session_title: string;
  quiz_title: string;
  quiz_subject: string;
  group_name: string;
  mode: SessionMode;
  status: SessionStatus;
  total_questions: number;
  answered_count: number;
  correct_count: number;
  accuracy_pct: number;
  total_points: number;
  joined_at: string;
}

export interface StudentPracticeHistoryItem {
  id: string;
  quiz_id: string | null;
  quiz_title: string;
  quiz_subject: string;
  total_questions: number;
  answered_count: number;
  correct_count: number;
  accuracy_pct: number;
  elapsed_sec: number;
  timed: boolean;
  is_retry_wrong: boolean;
  created_at: string;
}

export interface StudentLiveHistoryItem {
  player_id: string;
  game_id: string;
  game_title: string;
  quiz_subject: string;
  nickname: string;
  score: number;
  rank: number;
  total_players: number;
  answered_count: number;
  correct_count: number;
  accuracy_pct: number;
  phase: LiveGamePhase;
  joined_at: string;
}

export interface StudentCertificateItem {
  serial: string;
  template: CertificateTemplateKind;
  place: 1 | 2 | 3;
  subject: string;
  score: string;
  grade: string;
  issue_date: string;
  group_name: string;
  created_at: string;
}

export interface StudentDashboardSummary {
  otp_count: number;
  otp_avg_accuracy: number;
  practice_count: number;
  practice_questions: number;
  practice_avg_accuracy: number;
  live_count: number;
  live_podiums: number;
  live_best_score: number;
  certificates_count: number;
}

export interface StudentDashboardData {
  authenticated: boolean;
  dbReady: boolean;
  profile: StudentProfile | null;
  summary: StudentDashboardSummary;
  otp_history: StudentOtpHistoryItem[];
  practice_history: StudentPracticeHistoryItem[];
  live_history: StudentLiveHistoryItem[];
  certificates: StudentCertificateItem[];
}

export interface AdminStudentProfileRow {
  id: string;
  student_code: string;
  full_name: string;
  group_id: string | null;
  group_name: string;
  group_code: string;
  source: StudentProfileSource;
  has_pin: boolean;
  is_active: boolean;
  last_login_at: string | null;
  created_at: string;
  otp_count: number;
  practice_count: number;
  live_count: number;
}
