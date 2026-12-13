import { supabase } from '../lib/supabase';
import {
  buildAdminOAuthRedirectUrl,
  clearDiscordApprovalPassedInSession,
  clearTrustedDeviceToken,
  isDiscordApprovalPassedInSession,
  readTrustedDeviceToken,
  setAdminOAuthDeniedFlash,
  setEphemeralAdminSession,
  writeTrustedDeviceToken,
} from '../lib/adminSecurity';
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
  normalizeDiscordConfig,
} from '../lib/discord';
import { normalizeCertificateSerial } from '../lib/certificateVerify';
import {
  clearStudentSession,
  normalizeStudentCodeInput,
  readStudentSessionToken,
  updateCachedStudentProfile,
  writeStudentSession,
} from '../lib/studentAuth';
import type {
  AdminAuditCategory,
  AdminAuditListResult,
  AdminAuditLogEntry,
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
  StudentCertificateItem,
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

function requireClient() {
  if (!supabase) throw new Error('Supabase client is not configured.');
  return supabase;
}

/**
 * Unwraps structured RPC error payloads ({ ok: false, error: 'CODE' }) returned by
 * rate-limited PostgreSQL functions so failed-attempt buckets commit before throwing.
 */
function unwrapRpcError(data: unknown): void {
  if (data && typeof data === 'object' && 'error' in data) {
    const errCode = (data as { error?: unknown }).error;
    if (typeof errCode === 'string' && errCode.length > 0) {
      throw new Error(errCode);
    }
  }
}

let directAdminSignInInFlight = false;

async function resolveVerifiedAdminUser(
  rawUser: { id: string; email?: string | null },
  throwOnDenied: boolean
): Promise<AdminUser | null> {
  const client = requireClient();

  const { data: isAdmin, error: adminErr } = await client.rpc('is_admin');
  if (adminErr || isAdmin !== true) {
    await client.auth.signOut({ scope: 'local' });
    if (throwOnDenied) {
      throw new Error('ADMIN_ACCESS_DENIED');
    }
    setAdminOAuthDeniedFlash();
    void supabaseService.logAdminSignInAttempt({
      email: rawUser.email ?? null,
      action: 'signin_denied',
      outcome: 'blocked',
      reason: 'ADMIN_ACCESS_DENIED',
      details: { provider: 'oauth' },
    });
    return null;
  }

  let trustedDevice = false;
  const savedDeviceToken = readTrustedDeviceToken();
  if (savedDeviceToken) {
    try {
      const { data: tdData, error: tdErr } = await client.rpc('verify_trusted_device', {
        p_token: savedDeviceToken,
      });
      if (!tdErr && tdData && typeof tdData === 'object') {
        const tdRec = tdData as { trusted?: boolean; id?: string };
        if (tdRec.trusted === true) {
          trustedDevice = true;
          if (tdRec.id) writeTrustedDeviceToken(savedDeviceToken, tdRec.id);
        } else {
          clearTrustedDeviceToken();
        }
      }
    } catch {
      // migration_028 not installed yet; ignore gracefully
    }
  }

  let pinEnabled = false;
  let idleLockMinutes = 10;
  let discordApprovalSetting = false;
  try {
    const { data: gatesData, error: gatesErr } = await client.rpc('get_admin_security_gates');
    if (!gatesErr && gatesData && typeof gatesData === 'object') {
      const g = gatesData as {
        pin_enabled?: boolean;
        idle_lock_minutes?: number;
        discord_approval_required?: boolean;
        discord_admin_ready?: boolean;
      };
      pinEnabled = Boolean(g.pin_enabled);
      idleLockMinutes = typeof g.idle_lock_minutes === 'number' ? g.idle_lock_minutes : 10;
      discordApprovalSetting = Boolean(g.discord_approval_required && g.discord_admin_ready);
    }
  } catch {
    // migration_028 not installed yet
  }

  const discordApprovedInSession = isDiscordApprovalPassedInSession(rawUser.id);

  let aal: 'aal1' | 'aal2' | null = 'aal1';
  let mfaRequired = false;
  let mfaFactorId: string | null = null;

  if (!trustedDevice && !discordApprovedInSession) {
    try {
      const { data: aalData } = await client.auth.mfa.getAuthenticatorAssuranceLevel();
      if (aalData?.currentLevel === 'aal2') {
        aal = 'aal2';
      } else if (aalData?.nextLevel === 'aal2') {
        const { data: factorsData } = await client.auth.mfa.listFactors();
        const verifiedTotp = factorsData?.totp?.find((f) => f.status === 'verified');
        if (verifiedTotp) {
          mfaRequired = true;
          mfaFactorId = verifiedTotp.id;
        }
      }
    } catch {
      // MFA API unavailable or not enabled on project; keep aal1 gracefully
    }
  }

  const discordApprovalRequired =
    !trustedDevice &&
    aal !== 'aal2' &&
    discordApprovalSetting &&
    !discordApprovedInSession;

  return {
    id: rawUser.id,
    email: rawUser.email ?? '',
    mfaRequired,
    mfaFactorId,
    aal,
    trustedDevice,
    discordApprovalRequired,
    pinEnabled,
    idleLockMinutes,
  };
}

export const supabaseService: QuizService = {
  isDemo: false,

  async getAdminUser(): Promise<AdminUser | null> {
    const client = requireClient();
    const { data, error } = await client.auth.getUser();
    if (error || !data.user) return null;
    return resolveVerifiedAdminUser(data.user, false);
  },

  async signInAdmin(
    email: string,
    password: string,
    options?: { ephemeral?: boolean }
  ): Promise<AdminUser> {
    const client = requireClient();
    const cleanEmail = email.trim();
    const ephemeral = Boolean(options?.ephemeral);
    setEphemeralAdminSession(ephemeral);
    directAdminSignInInFlight = true;
    try {
      const { data, error } = await client.auth.signInWithPassword({ email: cleanEmail, password });
      if (error || !data.user) {
        void this.logAdminSignInAttempt({
          email: cleanEmail,
          action: 'signin_failed',
          outcome: 'failed',
          reason: error?.message ? error.message.slice(0, 100) : 'INVALID_ADMIN_CREDENTIALS',
          details: { ephemeral },
        });
        throw new Error('INVALID_ADMIN_CREDENTIALS');
      }
      try {
        const verified = await resolveVerifiedAdminUser(data.user, true);
        if (!verified) {
          void this.logAdminSignInAttempt({
            email: cleanEmail,
            action: 'signin_denied',
            outcome: 'blocked',
            reason: 'ADMIN_ACCESS_DENIED',
            details: { ephemeral },
          });
          throw new Error('ADMIN_ACCESS_DENIED');
        }
        void this.logAdminSignInAttempt({
          email: verified.email || cleanEmail,
          action: verified.mfaRequired ? 'signin_mfa_required' : 'signin_success',
          outcome: verified.mfaRequired ? 'info' : 'success',
          details: { ephemeral, aal: verified.aal ?? 'aal1' },
        });
        return verified;
      } catch (err) {
        if (err instanceof Error && err.message === 'ADMIN_ACCESS_DENIED') {
          void this.logAdminSignInAttempt({
            email: cleanEmail,
            action: 'signin_denied',
            outcome: 'blocked',
            reason: 'ADMIN_ACCESS_DENIED',
            details: { ephemeral },
          });
        }
        throw err;
      }
    } finally {
      directAdminSignInInFlight = false;
    }
  },

  async signInAdminWithGoogle(options?: { ephemeral?: boolean }): Promise<void> {
    const client = requireClient();
    const ephemeral = Boolean(options?.ephemeral);
    setEphemeralAdminSession(ephemeral);
    const { error } = await client.auth.signInWithOAuth({
      provider: 'google',
      options: {
        redirectTo: buildAdminOAuthRedirectUrl(),
        queryParams: {
          prompt: 'select_account',
        },
      },
    });
    if (error) {
      throw new Error(error.message);
    }
  },

  async signInAdminWithGoogleIdToken(
    idToken: string,
    nonce: string,
    options?: { ephemeral?: boolean }
  ): Promise<AdminUser> {
    const client = requireClient();
    const ephemeral = Boolean(options?.ephemeral);
    setEphemeralAdminSession(ephemeral);
    directAdminSignInInFlight = true;
    try {
      const { data, error } = await client.auth.signInWithIdToken({
        provider: 'google',
        token: idToken,
        nonce,
      });
      if (error || !data.user) {
        void this.logAdminSignInAttempt({
          email: null,
          action: 'signin_failed',
          outcome: 'failed',
          reason: error?.message ? error.message.slice(0, 100) : 'GOOGLE_ID_TOKEN_FAILED',
          details: { ephemeral, provider: 'google_id_token' },
        });
        throw new Error(error?.message || 'INVALID_ADMIN_CREDENTIALS');
      }
      const userEmail = data.user.email ?? null;
      try {
        const verified = await resolveVerifiedAdminUser(data.user, true);
        if (!verified) {
          void this.logAdminSignInAttempt({
            email: userEmail,
            action: 'signin_denied',
            outcome: 'blocked',
            reason: 'ADMIN_ACCESS_DENIED',
            details: { ephemeral, provider: 'google_id_token' },
          });
          throw new Error('ADMIN_ACCESS_DENIED');
        }
        void this.logAdminSignInAttempt({
          email: verified.email || userEmail,
          action: verified.mfaRequired ? 'signin_mfa_required' : 'signin_success',
          outcome: verified.mfaRequired ? 'info' : 'success',
          details: { ephemeral, provider: 'google_id_token', aal: verified.aal ?? 'aal1' },
        });
        return verified;
      } catch (err) {
        if (err instanceof Error && err.message === 'ADMIN_ACCESS_DENIED') {
          void this.logAdminSignInAttempt({
            email: userEmail,
            action: 'signin_denied',
            outcome: 'blocked',
            reason: 'ADMIN_ACCESS_DENIED',
            details: { ephemeral, provider: 'google_id_token' },
          });
        }
        throw err;
      }
    } finally {
      directAdminSignInInFlight = false;
    }
  },

  async signOutAdmin(scope: 'local' | 'global' = 'local'): Promise<void> {
    const client = requireClient();
    const { data: userData } = await client.auth.getUser().catch(() => ({ data: { user: null } }));
    await this.logAdminSignInAttempt({
      email: userData.user?.email ?? null,
      action: scope === 'global' ? 'signout_global' : 'signout_local',
      outcome: 'info',
      details: { scope },
    });
    await client.auth.signOut({ scope });
    setEphemeralAdminSession(false);
    clearDiscordApprovalPassedInSession();
  },

  onAuthChange(cb: (user: AdminUser | null) => void): () => void {
    const client = requireClient();
    const { data } = client.auth.onAuthStateChange((_event, session) => {
      if (directAdminSignInInFlight) {
        return;
      }
      if (!session?.user) {
        cb(null);
        return;
      }
      const u = session.user;
      // Defer async RPC outside Supabase auth lock callback to prevent deadlocks
      window.setTimeout(() => {
        if (directAdminSignInInFlight) return;
        void client.auth.getSession().then(({ data: cur }) => {
          if (!cur.session?.user || cur.session.user.id !== u.id) {
            cb(null);
            return;
          }
          void resolveVerifiedAdminUser(u, false).then((verified) => {
            cb(verified);
          });
        });
      }, 0);
    });
    return () => data.subscription.unsubscribe();
  },

  async verifyAdminMfa(factorId: string, code: string): Promise<AdminUser> {
    const client = requireClient();
    const cleaned = code.replace(/\D/g, '').trim();
    if (cleaned.length !== 6) {
      throw new Error('MFA_INVALID_CODE');
    }
    const { error } = await client.auth.mfa.challengeAndVerify({
      factorId,
      code: cleaned,
    });
    if (error) {
      void this.logAdminSignInAttempt({
        action: 'mfa_failed',
        outcome: 'failed',
        reason: 'MFA_INVALID_CODE',
      });
      throw new Error('MFA_INVALID_CODE');
    }
    const { data: userData, error: userErr } = await client.auth.getUser();
    if (userErr || !userData.user) {
      throw new Error('ADMIN_ACCESS_DENIED');
    }
    const verified = await resolveVerifiedAdminUser(userData.user, true);
    if (!verified) {
      throw new Error('ADMIN_ACCESS_DENIED');
    }
    void this.logAdminSignInAttempt({
      email: verified.email,
      action: 'mfa_verified',
      outcome: 'success',
      details: { aal: verified.aal ?? 'aal2' },
    });
    return verified;
  },

  async listAdminMfaFactors(): Promise<AdminMfaFactor[]> {
    const client = requireClient();
    const { data, error } = await client.auth.mfa.listFactors();
    if (error) throw new Error(error.message);
    return (data?.totp ?? []).map((f) => ({
      id: f.id,
      friendly_name: f.friendly_name ?? null,
      status: f.status === 'verified' ? 'verified' : 'unverified',
      created_at: f.created_at,
    }));
  },

  async enrollAdminMfa(friendlyName = 'CSPU Finals Admin'): Promise<AdminMfaEnrollment> {
    const client = requireClient();
    // Clean up any stale unverified TOTP factors first so re-enrolling never collides
    const { data: existing } = await client.auth.mfa.listFactors();
    for (const f of existing?.all ?? []) {
      if (f.factor_type === 'totp' && f.status === 'unverified') {
        await client.auth.mfa.unenroll({ factorId: f.id });
      }
    }
    const { data, error } = await client.auth.mfa.enroll({
      factorType: 'totp',
      friendlyName,
      issuer: 'CSPU Finals',
    });
    if (error || !data) {
      throw new Error(error?.message ?? 'MFA_ENROLL_FAILED');
    }
    void this.logAdminAction({
      category: 'security',
      action: 'mfa_enrolled',
      targetType: 'mfa_factor',
      targetId: data.id,
      targetLabel: friendlyName,
    });
    return {
      factorId: data.id,
      qrCode: data.totp.qr_code,
      secret: data.totp.secret,
      uri: data.totp.uri,
    };
  },

  async unenrollAdminMfa(factorId: string): Promise<void> {
    const client = requireClient();
    const { error } = await client.auth.mfa.unenroll({ factorId });
    if (error) throw new Error(error.message);
    void this.logAdminAction({
      category: 'security',
      action: 'mfa_disabled',
      targetType: 'mfa_factor',
      targetId: factorId,
    });
  },

  async getAdminSecurityStatus(): Promise<AdminSecurityStatus> {
    const client = requireClient();
    const { data, error } = await client.rpc('get_admin_security_status');
    if (!error && data && typeof data === 'object') {
      const obj = data as Partial<AdminSecurityStatus>;
      return {
        is_admin: Boolean(obj.is_admin),
        role: obj.role ?? null,
        aal: obj.aal ?? 'aal1',
        total_admins: typeof obj.total_admins === 'number' ? obj.total_admins : 1,
        strict_migration_ready: true,
      };
    }
    let aal = 'aal1';
    try {
      const { data: aalData } = await client.auth.mfa.getAuthenticatorAssuranceLevel();
      if (aalData?.currentLevel) aal = aalData.currentLevel;
    } catch {
      // ignore
    }
    return {
      is_admin: true,
      role: 'admin',
      aal,
      total_admins: 1,
      strict_migration_ready: false,
    };
  },

  async joinWithOtp(code: string, displayName: string, studentIdentifier?: string): Promise<JoinSessionResult> {
    const client = requireClient();
    const { data, error } = await client.rpc('join_session_with_otp', {
      p_code: code,
      p_display_name: displayName,
      p_student_identifier: studentIdentifier || null,
    });
    if (error) throw new Error(error.message);
    unwrapRpcError(data);
    return data as JoinSessionResult;
  },

  async getStudentSessionState(accessToken: string): Promise<StudentSessionState> {
    const client = requireClient();
    const { data, error } = await client.rpc('get_student_session_state', {
      p_access_token: accessToken,
    });
    if (error) throw new Error(error.message);
    unwrapRpcError(data);
    return data as StudentSessionState;
  },

  async setParticipantReady(accessToken: string, ready: boolean): Promise<void> {
    const client = requireClient();
    const { error } = await client.rpc('set_participant_ready', {
      p_access_token: accessToken,
      p_ready: ready,
    });
    if (error) throw new Error(error.message);
  },

  async submitAnswer(accessToken: string, questionId: string, selectedOptionIds: string[]): Promise<void> {
    const client = requireClient();
    const { data, error } = await client.rpc('submit_answer', {
      p_access_token: accessToken,
      p_question_id: questionId,
      p_selected_option_ids: selectedOptionIds,
    });
    if (error) throw new Error(error.message);
    unwrapRpcError(data);
  },

  async advanceSelfPaced(accessToken: string, action: 'reveal' | 'next'): Promise<{ finished?: boolean }> {
    const client = requireClient();
    const { data, error } = await client.rpc('advance_self_paced_question', {
      p_access_token: accessToken,
      p_action: action,
    });
    if (error) throw new Error(error.message);
    return (data as { finished?: boolean }) ?? {};
  },

  async getSessionStatistics(sessionId: string, accessToken?: string): Promise<SessionStatistics> {
    const client = requireClient();
    const { data, error } = await client.rpc('get_session_statistics', {
      p_session_id: sessionId,
      p_access_token: accessToken ?? null,
    });
    if (error) throw new Error(error.message);
    return data as SessionStatistics;
  },

  subscribeSessionPulse(sessionId: string, onPulse: () => void): () => void {
    const client = requireClient();
    const channel = client
      .channel(`pulse-${sessionId}-${Math.random().toString(36).slice(2, 8)}`)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'session_pulse',
          filter: `session_id=eq.${sessionId}`,
        },
        () => {
          onPulse();
        }
      )
      .subscribe();

    return () => {
      void client.removeChannel(channel);
    };
  },

  async listPublicQuizzes(): Promise<PublicQuizSummary[]> {
    const client = requireClient();
    const { data, error } = await client.rpc('list_public_quizzes');
    if (error) throw new Error(error.message);
    return (Array.isArray(data) ? data : []) as PublicQuizSummary[];
  },

  async getPublicQuizPractice(quizId: string): Promise<PublicQuizPracticeBundle> {
    const client = requireClient();
    const { data, error } = await client.rpc('get_public_quiz_practice', {
      p_quiz_id: quizId,
    });
    if (error) throw new Error(error.message);
    return data as PublicQuizPracticeBundle;
  },

  async listGroups(): Promise<Group[]> {
    const client = requireClient();
    const { data, error } = await client
      .from('groups')
      .select('*')
      .order('created_at', { ascending: false });
    if (error) throw new Error(error.message);
    return (data ?? []) as Group[];
  },

  async createGroup(input): Promise<Group> {
    const client = requireClient();
    const { data, error } = await client
      .from('groups')
      .insert({
        name: input.name.trim(),
        code: input.code.trim().toUpperCase(),
        subject: input.subject.trim(),
        description: input.description.trim(),
      })
      .select()
      .single();
    if (error) throw new Error(error.message);
    const created = data as Group;
    void this.logAdminAction({
      category: 'group',
      action: 'group_created',
      targetType: 'group',
      targetId: created.id,
      targetLabel: `${created.name} (${created.code})`,
    });
    return created;
  },

  async updateGroup(id, input): Promise<Group> {
    const client = requireClient();
    const payload: Partial<Pick<Group, 'name' | 'code' | 'subject' | 'description' | 'is_archived'>> = {};
    if (input.name !== undefined) payload.name = input.name.trim();
    if (input.code !== undefined) payload.code = input.code.trim().toUpperCase();
    if (input.subject !== undefined) payload.subject = input.subject.trim();
    if (input.description !== undefined) payload.description = input.description.trim();
    if (input.is_archived !== undefined) payload.is_archived = Boolean(input.is_archived);

    const { data, error } = await client
      .from('groups')
      .update(payload)
      .eq('id', id)
      .select()
      .single();
    if (error) throw new Error(error.message);
    const updated = data as Group;
    void this.logAdminAction({
      category: 'group',
      action: 'group_updated',
      targetType: 'group',
      targetId: updated.id,
      targetLabel: `${updated.name} (${updated.code})`,
    });
    return updated;
  },

  async deleteGroup(id): Promise<void> {
    const client = requireClient();
    const { error } = await client.from('groups').delete().eq('id', id);
    if (error) throw new Error(error.message);
    void this.logAdminAction({
      category: 'group',
      action: 'group_deleted',
      targetType: 'group',
      targetId: id,
    });
  },

  async listQuizzes(): Promise<Quiz[]> {
    const client = requireClient();
    const { data, error } = await client
      .from('quizzes')
      .select('*, questions(variant)')
      .order('updated_at', { ascending: false });
    if (error) throw new Error(error.message);
    return ((data ?? []) as Array<Quiz & { questions?: Array<{ variant?: string | null }> }>).map((row) => {
      const qList = row.questions ?? [];
      const variantCounts: Record<string, number> = {};
      for (const item of qList) {
        const v = item.variant?.trim();
        if (v) {
          variantCounts[v] = (variantCounts[v] ?? 0) + 1;
        }
      }
      const { questions: _qs, ...rest } = row;
      return {
        ...rest,
        question_count: qList.length,
        variant_counts: variantCounts,
      };
    });
  },

  async getQuizWithQuestions(quizId: string): Promise<{ quiz: Quiz; questions: Question[] }> {
    const client = requireClient();
    const [quizRes, qRes] = await Promise.all([
      client.from('quizzes').select('*').eq('id', quizId).single(),
      client.from('questions').select('*').eq('quiz_id', quizId).order('position', { ascending: true }),
    ]);
    if (quizRes.error) throw new Error(quizRes.error.message);
    if (qRes.error) throw new Error(qRes.error.message);
    return {
      quiz: quizRes.data as Quiz,
      questions: (qRes.data ?? []) as Question[],
    };
  },

  async createQuiz(input): Promise<Quiz> {
    const client = requireClient();
    const { data, error } = await client
      .from('quizzes')
      .insert({
        title: input.title.trim(),
        description: (input.description ?? '').trim(),
        subject: (input.subject ?? '').trim(),
        is_public: input.is_public ?? false,
        show_who_voted: input.show_who_voted ?? true,
        allow_multiple_answers: input.allow_multiple_answers ?? false,
        allow_revoting: input.allow_revoting ?? false,
        shuffle_options: input.shuffle_options ?? true,
        shuffle_questions: input.shuffle_questions ?? false,
        default_time_limit_sec: input.default_time_limit_sec ?? 30,
        reveal_delay_sec: input.reveal_delay_sec ?? 6,
        show_explanation_mode: input.show_explanation_mode ?? 'always',
        auto_advance_when_all_voted: input.auto_advance_when_all_voted ?? true,
      })
      .select()
      .single();
    if (error) throw new Error(error.message);
    const created = data as Quiz;
    void this.logAdminAction({
      category: 'quiz',
      action: 'quiz_created',
      targetType: 'quiz',
      targetId: created.id,
      targetLabel: created.title,
    });
    return created;
  },

  async updateQuiz(quizId, input): Promise<Quiz> {
    const client = requireClient();
    const { question_count: _ignored, variant_counts: _ignoredVc, ...clean } = input;
    const { data, error } = await client
      .from('quizzes')
      .update(clean)
      .eq('id', quizId)
      .select()
      .single();
    if (error) throw new Error(error.message);
    const created = data as Quiz;
    void this.logAdminAction({
      category: 'quiz',
      action: 'quiz_created',
      targetType: 'quiz',
      targetId: created.id,
      targetLabel: created.title,
    });
    return created;
  },

  async deleteQuiz(quizId): Promise<void> {
    const client = requireClient();
    const { error } = await client.from('quizzes').delete().eq('id', quizId);
    if (error) throw new Error(error.message);
    void this.logAdminAction({
      category: 'quiz',
      action: 'quiz_deleted',
      targetType: 'quiz',
      targetId: quizId,
    });
  },

  async archiveQuiz(
    quizId: string,
    options?: {
      note?: string | null;
      createReplacement?: boolean;
      keepPublicOnNew?: boolean;
    }
  ): Promise<{ archivedQuizId: string; replacementQuizId: string | null }> {
    const client = requireClient();
    const { data, error } = await client.rpc('archive_quiz_and_create_replacement', {
      p_quiz_id: quizId,
      p_archive_note: options?.note?.trim() || null,
      p_create_replacement: Boolean(options?.createReplacement),
      p_keep_public_on_new: Boolean(options?.keepPublicOnNew),
    });
    if (error) {
      if (error.code === '42883' || error.code === 'PGRST202') {
        throw new Error('QUIZ_ARCHIVE_MIGRATION_REQUIRED');
      }
      throw new Error(error.message);
    }
    const rec = (data ?? {}) as {
      archived_quiz_id?: string;
      replacement_quiz_id?: string | null;
    };
    return {
      archivedQuizId: rec.archived_quiz_id ?? quizId,
      replacementQuizId: rec.replacement_quiz_id ?? null,
    };
  },

  async restoreQuiz(quizId: string): Promise<void> {
    const client = requireClient();
    const { error } = await client.rpc('restore_archived_quiz', {
      p_quiz_id: quizId,
    });
    if (error) {
      if (error.code === '42883' || error.code === 'PGRST202') {
        throw new Error('QUIZ_ARCHIVE_MIGRATION_REQUIRED');
      }
      throw new Error(error.message);
    }
  },

  async saveQuizQuestions(quizId: string, drafts: QuestionDraft[]): Promise<Question[]> {
    const client = requireClient();
    // Fetch existing question IDs so we preserve IDs referenced by historical answers
    const { data: existingRows, error: fetchErr } = await client
      .from('questions')
      .select('id')
      .eq('quiz_id', quizId);
    if (fetchErr) throw new Error(fetchErr.message);

    const existingIds = new Set((existingRows ?? []).map((r: { id: string }) => r.id));
    const keptIds = new Set(drafts.map((d) => d.id).filter((id): id is string => Boolean(id)));

    const toDelete = [...existingIds].filter((id) => !keptIds.has(id));
    if (toDelete.length > 0) {
      const { error: delErr } = await client.from('questions').delete().in('id', toDelete);
      if (delErr) throw new Error(delErr.message);
    }

    const toUpdate = drafts
      .map((d, idx) => ({ d, idx }))
      .filter(({ d }) => Boolean(d.id && existingIds.has(d.id)));
    const toInsert = drafts
      .map((d, idx) => ({ d, idx }))
      .filter(({ d }) => !d.id || !existingIds.has(d.id));

    for (const { d, idx } of toUpdate) {
      const { error: updErr } = await client
        .from('questions')
        .update({
          position: idx,
          variant: d.variant?.trim() || null,
          prompt: d.prompt.trim(),
          image_url: d.image_url || null,
          options: d.options,
          correct_option_ids: d.correct_option_ids,
          allow_multiple_override: d.allow_multiple_override,
          time_limit_sec: d.time_limit_sec,
          explanation: d.explanation || null,
          explanation_attachment_url: d.explanation_attachment_url || null,
          explanation_attachment_name: d.explanation_attachment_name || null,
          points: d.points || 1,
        })
        .eq('id', d.id!);
      if (updErr) throw new Error(updErr.message);
    }

    if (toInsert.length > 0) {
      const payload = toInsert.map(({ d, idx }) => ({
        quiz_id: quizId,
        position: idx,
        variant: d.variant?.trim() || null,
        prompt: d.prompt.trim(),
        image_url: d.image_url || null,
        options: d.options,
        correct_option_ids: d.correct_option_ids,
        allow_multiple_override: d.allow_multiple_override,
        time_limit_sec: d.time_limit_sec,
        explanation: d.explanation || null,
        explanation_attachment_url: d.explanation_attachment_url || null,
        explanation_attachment_name: d.explanation_attachment_name || null,
        points: d.points || 1,
      }));
      const { error: insErr } = await client.from('questions').insert(payload);
      if (insErr) throw new Error(insErr.message);
    }

    const { data: finalRows, error: finalErr } = await client
      .from('questions')
      .select('*')
      .eq('quiz_id', quizId)
      .order('position', { ascending: true });
    if (finalErr) throw new Error(finalErr.message);
    const saved = (finalRows ?? []) as Question[];
    void this.logAdminAction({
      category: 'quiz',
      action: 'quiz_questions_saved',
      targetType: 'quiz',
      targetId: quizId,
      details: { count: saved.length },
    });
    return saved;
  },

  async uploadQuizAsset(file: File): Promise<{ url: string; name: string }> {
    const client = requireClient();
    const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, '_');
    const path = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}-${safeName}`;
    const { error } = await client.storage.from('quiz-assets').upload(path, file, {
      cacheControl: '3600',
      upsert: false,
    });
    if (error) throw new Error(error.message);
    const { data } = client.storage.from('quiz-assets').getPublicUrl(path);
    return { url: data.publicUrl, name: file.name };
  },

  async listSessions(groupId?: string): Promise<QuizSession[]> {
    const client = requireClient();
    let query = client
      .from('quiz_sessions')
      .select('*, groups(name), quizzes(title), session_participants(count)')
      .order('created_at', { ascending: false });
    if (groupId) {
      query = query.eq('group_id', groupId);
    }
    const { data, error } = await query;
    if (error) throw new Error(error.message);
    return ((data ?? []) as Array<
      QuizSession & {
        groups?: { name: string } | null;
        quizzes?: { title: string } | null;
        session_participants?: Array<{ count: number }>;
      }
    >).map((row) => ({
      ...row,
      group_name: row.groups?.name,
      quiz_title: row.quizzes?.title,
      participant_count: row.session_participants?.[0]?.count ?? 0,
    }));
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
    const client = requireClient();
    const { data, error } = await client.rpc('admin_create_session', {
      p_group_id: input.group_id,
      p_quiz_id: input.quiz_id,
      p_title: input.title,
      p_mode: input.mode,
      p_closes_at: input.closes_at,
      p_allow_student_start: input.allow_student_start,
      p_min_ready_to_start: input.min_ready_to_start,
      p_question_count: input.question_count,
      p_question_selection_mode: input.question_selection_mode,
      p_randomize_per_participant: input.randomize_per_participant,
      p_selected_variants: input.selected_variants && input.selected_variants.length > 0 ? input.selected_variants : null,
      p_assign_variant_per_participant: input.assign_variant_per_participant,
      p_range_start: input.question_range_start ?? null,
      p_range_end: input.question_range_end ?? null,
    });
    if (error) throw new Error(error.message);
    const session = data as QuizSession;
    void this.logAdminAction({
      category: 'session',
      action: 'session_created',
      targetType: 'session',
      targetId: session.id,
      targetLabel: session.title,
      details: { mode: input.mode },
    });
    return session;
  },

  async deleteSession(sessionId: string): Promise<void> {
    const client = requireClient();
    const { error } = await client.from('quiz_sessions').delete().eq('id', sessionId);
    if (error) throw new Error(error.message);
    void this.logAdminAction({
      category: 'session',
      action: 'session_deleted',
      targetType: 'session',
      targetId: sessionId,
    });
  },

  async controlSession(sessionId, action): Promise<QuizSession> {
    const client = requireClient();
    const { data, error } = await client.rpc('admin_control_session', {
      p_session_id: sessionId,
      p_action: action,
    });
    if (error) throw new Error(error.message);
    const session = data as QuizSession;
    if (action !== 'tick') {
      void this.logAdminAction({
        category: 'session',
        action: `session_${action}`,
        targetType: 'session',
        targetId: sessionId,
        targetLabel: session.title,
      });
    }
    return session;
  },

  async getAdminSessionMonitor(sessionId: string): Promise<AdminSessionMonitorData> {
    const client = requireClient();
    // Advance sync state atomically on server first
    const session = await this.controlSession(sessionId, 'tick');

    const [groupRes, quizRes, qRes, partRes, otpRes] = await Promise.all([
      client.from('groups').select('*').eq('id', session.group_id).single(),
      client.from('quizzes').select('*').eq('id', session.quiz_id).single(),
      client.from('questions').select('*').eq('quiz_id', session.quiz_id),
      client
        .from('session_participants')
        .select('id, display_name, student_identifier, assigned_variant, is_ready, self_paced_question_index, self_paced_finished_at, joined_at')
        .eq('session_id', sessionId)
        .order('joined_at', { ascending: true }),
      client
        .from('otp_codes')
        .select('*')
        .eq('group_id', session.group_id)
        .or(`session_id.is.null,session_id.eq.${sessionId}`)
        .eq('is_active', true)
        .order('created_at', { ascending: false }),
    ]);

    if (groupRes.error) throw new Error(groupRes.error.message);
    if (quizRes.error) throw new Error(quizRes.error.message);
    if (qRes.error) throw new Error(qRes.error.message);
    if (partRes.error) throw new Error(partRes.error.message);

    const questionMap = new Map<string, Question>(
      ((qRes.data ?? []) as Question[]).map((q) => [q.id, q])
    );
    const orderedQuestions = session.question_order
      .map((id) => questionMap.get(id))
      .filter((q): q is Question => Boolean(q));

    const currentQ = orderedQuestions[session.current_question_index] ?? null;
    let currentVotes: OptionVoteSummary[] = [];
    const answeredParticipantIds = new Set<string>();

    if (currentQ && session.mode === 'sync') {
      const { data: ansData } = await client
        .from('answers')
        .select('participant_id, selected_option_ids')
        .eq('session_id', sessionId)
        .eq('question_id', currentQ.id);

      const partNameMap = new Map(
        (partRes.data ?? []).map((p: { id: string; display_name: string }) => [p.id, p.display_name])
      );
      const ansRows = (ansData ?? []) as Array<{ participant_id: string; selected_option_ids: string[] }>;
      ansRows.forEach((a) => answeredParticipantIds.add(a.participant_id));

      currentVotes = currentQ.options.map((opt) => {
        const voters: string[] = [];
        for (const a of ansRows) {
          if (a.selected_option_ids.includes(opt.id)) {
            voters.push(partNameMap.get(a.participant_id) ?? 'Student');
          }
        }
        return { option_id: opt.id, count: voters.length, voters };
      });
    }

    return {
      server_now: new Date().toISOString(),
      session,
      group: groupRes.data as Group,
      quiz: quizRes.data as Quiz,
      questions: orderedQuestions,
      participants: (partRes.data ?? []).map((p: {
        id: string;
        display_name: string;
        student_identifier: string | null;
        assigned_variant?: string | null;
        is_ready: boolean;
        self_paced_question_index: number;
        self_paced_finished_at: string | null;
        joined_at: string;
      }) => ({
        ...p,
        answered_current: answeredParticipantIds.has(p.id),
      })),
      otps: (otpRes.data ?? []) as OtpCode[],
      current_question_votes: currentVotes,
      current_answered_count: answeredParticipantIds.size,
    };
  },

  async listOtps(groupId: string, sessionId?: string): Promise<OtpCode[]> {
    const client = requireClient();
    let query = client
      .from('otp_codes')
      .select('*')
      .eq('group_id', groupId)
      .order('created_at', { ascending: false });
    if (sessionId) {
      query = query.or(`session_id.is.null,session_id.eq.${sessionId}`);
    }
    const { data, error } = await query;
    if (error) throw new Error(error.message);
    return (data ?? []) as OtpCode[];
  },

  async generateOtps(input: GenerateOtpInput): Promise<OtpCode[]> {
    const client = requireClient();
    const { data, error } = await client.rpc('admin_generate_otps', {
      p_group_id: input.group_id,
      p_session_id: input.session_id,
      p_otp_type: input.otp_type,
      p_count: input.count,
      p_max_uses: input.max_uses,
      p_expires_at: input.expires_at,
      p_label: input.label,
      p_entries: input.entries && input.entries.length > 0 ? input.entries : null,
    });
    if (error) throw new Error(error.message);
    const otps = (data ?? []) as OtpCode[];
    void this.logAdminAction({
      category: 'otp',
      action: 'otp_generated',
      targetType: 'group',
      targetId: input.group_id,
      targetLabel: input.label ?? `${otps.length} x ${input.otp_type}`,
      details: { count: otps.length, type: input.otp_type },
    });
    return otps;
  },

  async toggleOtpActive(otpId: string, isActive: boolean): Promise<void> {
    const client = requireClient();
    const { error } = await client
      .from('otp_codes')
      .update({ is_active: isActive })
      .eq('id', otpId);
    if (error) throw new Error(error.message);
    void this.logAdminAction({
      category: 'otp',
      action: isActive ? 'otp_activated' : 'otp_deactivated',
      targetType: 'otp',
      targetId: otpId,
    });
  },

  async deleteOtp(otpId: string): Promise<void> {
    const client = requireClient();
    const { error } = await client.from('otp_codes').delete().eq('id', otpId);
    if (error) throw new Error(error.message);
    void this.logAdminAction({
      category: 'otp',
      action: 'otp_deleted',
      targetType: 'otp',
      targetId: otpId,
    });
  },

  // Live Kahoot Arena
  async listLiveGames(): Promise<LiveGameSummary[]> {
    const client = requireClient();
    const { data, error } = await client.rpc('live_list_games');
    if (error) throw new Error(error.message);
    return (Array.isArray(data) ? data : []) as LiveGameSummary[];
  },

  async createLiveGame(
    input: CreateLiveGameInput
  ): Promise<{ id: string; pin: string; title: string; total_questions: number }> {
    const client = requireClient();
    const baseParams = {
      p_quiz_id: input.quiz_id,
      p_title: input.title?.trim() || null,
      p_question_count: input.question_count,
      p_selection_mode: input.selection_mode,
      p_selected_variants:
        input.selected_variants && input.selected_variants.length > 0
          ? input.selected_variants
          : null,
      p_time_per_question: input.time_per_question,
      p_show_question_on_player: input.show_question_on_player,
      p_double_points_every: input.double_points_every,
      p_auto_advance_sec: input.auto_advance_sec ?? 4,
      p_range_start: input.range_start ?? null,
      p_range_end: input.range_end ?? null,
    };

    const { data, error } = await client.rpc('live_create_game', {
      ...baseParams,
      p_allow_custom_avatar: input.allow_custom_avatar ?? true,
      p_allow_late_join: input.allow_late_join ?? true,
    });

    if (error && (error.code === 'PGRST202' || /live_create_game/i.test(error.message))) {
      // Fallback gracefully if migration_017 or migration_013 has not yet been applied
      const retry13 = await client.rpc('live_create_game', {
        ...baseParams,
        p_allow_custom_avatar: input.allow_custom_avatar ?? true,
      });
      if (!retry13.error) {
        return retry13.data as { id: string; pin: string; title: string; total_questions: number };
      }
      if (retry13.error.code === 'PGRST202' || /live_create_game/i.test(retry13.error.message)) {
        const retryBase = await client.rpc('live_create_game', baseParams);
        if (retryBase.error) throw new Error(retryBase.error.message);
        return retryBase.data as { id: string; pin: string; title: string; total_questions: number };
      }
      throw new Error(retry13.error.message);
    }
    if (error) throw new Error(error.message);
    const created = data as { id: string; pin: string; title: string; total_questions: number };
    void this.logAdminAction({
      category: 'live',
      action: 'live_created',
      targetType: 'live_game',
      targetId: created.pin,
      targetLabel: `${created.title} (PIN ${created.pin})`,
    });
    return created;
  },

  async deleteLiveGame(pin: string): Promise<void> {
    const client = requireClient();
    const { error } = await client.from('live_games').delete().eq('pin', pin);
    if (error) throw new Error(error.message);
    void this.logAdminAction({
      category: 'live',
      action: 'live_deleted',
      targetType: 'live_game',
      targetId: pin,
      targetLabel: `PIN ${pin}`,
    });
  },

  async liveHostNext(pin: string): Promise<LiveGameView> {
    const client = requireClient();
    const { data, error } = await client.rpc('live_host_next', { p_pin: pin });
    if (error) throw new Error(error.message);
    return data as LiveGameView;
  },

  async liveTogglePause(pin: string): Promise<LiveGameView> {
    const client = requireClient();
    const { data, error } = await client.rpc('live_toggle_pause', { p_pin: pin });
    if (error) throw new Error(error.message);
    return data as LiveGameView;
  },

  async liveFinishEarly(pin: string): Promise<LiveGameView> {
    const client = requireClient();
    const { data, error } = await client.rpc('live_finish_early', { p_pin: pin });
    if (error) throw new Error(error.message);
    return data as LiveGameView;
  },

  async liveGetAnalytics(pin: string): Promise<LiveGameAnalytics> {
    const client = requireClient();
    const { data, error } = await client.rpc('live_get_analytics', { p_pin: pin });
    if (error) throw new Error(error.message);
    return data as LiveGameAnalytics;
  },

  async liveCheckGameSettings(pin: string): Promise<LiveGameSettingsCheck> {
    const client = requireClient();
    const { data, error } = await client.rpc('live_check_game_settings', { p_pin: pin });
    if (error || !data || typeof data !== 'object') {
      return { exists: true, phase: null, allow_custom_avatar: true, allow_late_join: true };
    }
    const row = data as Partial<LiveGameSettingsCheck>;
    return {
      exists: Boolean(row.exists),
      phase: row.phase ?? null,
      allow_custom_avatar: row.allow_custom_avatar !== false,
      allow_late_join: row.allow_late_join !== false,
    };
  },

  async liveJoinPlayer(
    pin: string,
    nickname: string,
    avatar: number,
    existingToken?: string | null,
    avatarUrl?: string | null
  ): Promise<LiveJoinResult> {
    const client = requireClient();
    const baseParams = {
      p_pin: pin,
      p_nickname: nickname,
      p_avatar: avatar,
      p_existing_token: existingToken ?? null,
    };

    const { data, error } = await client.rpc('live_join_player', {
      ...baseParams,
      p_avatar_url: avatarUrl ?? null,
    });

    if (error && (error.code === 'PGRST202' || /live_join_player/i.test(error.message))) {
      // Fallback gracefully if migration_013 has not yet been applied
      const retry = await client.rpc('live_join_player', baseParams);
      if (retry.error) throw new Error(retry.error.message);
      unwrapRpcError(retry.data);
      return retry.data as LiveJoinResult;
    }
    if (error) throw new Error(error.message);
    unwrapRpcError(data);
    return data as LiveJoinResult;
  },

  async liveClearPlayerAvatar(pin: string, playerId: string): Promise<void> {
    const client = requireClient();
    const { error } = await client.rpc('live_clear_player_avatar', {
      p_pin: pin,
      p_player_id: playerId,
    });
    if (error) throw new Error(error.message);
  },

  async liveLeavePlayer(playerToken: string): Promise<void> {
    const client = requireClient();
    const { error } = await client.rpc('live_leave_player', {
      p_player_token: playerToken,
    });
    if (error && error.code !== 'PGRST202' && !/live_leave_player/i.test(error.message)) {
      throw new Error(error.message);
    }
  },

  async liveRemovePlayer(pin: string, playerId: string): Promise<void> {
    const client = requireClient();
    const { error } = await client.rpc('live_remove_player', {
      p_pin: pin,
      p_player_id: playerId,
    });
    if (error) throw new Error(error.message);
  },

  async liveSubmitAnswer(playerToken: string, optionId: string): Promise<LiveGameView> {
    const client = requireClient();
    const { data, error } = await client.rpc('live_submit_answer', {
      p_player_token: playerToken,
      p_option_id: optionId,
    });
    if (error) throw new Error(error.message);
    unwrapRpcError(data);
    return data as LiveGameView;
  },

  async liveGetView(
    pin: string,
    role: 'host' | 'display' | 'player',
    playerToken?: string | null
  ): Promise<LiveGameView> {
    const client = requireClient();
    const { data, error } = await client.rpc('live_get_view', {
      p_pin: pin,
      p_role: role,
      p_player_token: playerToken ?? null,
    });
    if (error) throw new Error(error.message);
    unwrapRpcError(data);
    return data as LiveGameView;
  },

  subscribeLiveGamePulse(pin: string, onPulse: (event?: string) => void): () => void {
    const client = requireClient();
    const cleanPin = pin.replace(/[^0-9]/g, '');
    const channel = client
      .channel(`live-pulse-${cleanPin}-${Math.random().toString(36).slice(2, 8)}`)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'live_game_pulse',
          filter: `pin=eq.${cleanPin}`,
        },
        (payload) => {
          const nextRow = payload.new as { last_event?: string } | null;
          onPulse(nextRow?.last_event);
        }
      )
      .subscribe();

    return () => {
      void client.removeChannel(channel);
    };
  },

  async submitContactMessage(input: SubmitContactInput): Promise<SubmitContactResult> {
    const client = requireClient();
    const { data, error } = await client.rpc('submit_contact_message', {
      p_topic: input.topic,
      p_sender_name: input.sender_name,
      p_sender_group: input.sender_group?.trim() || null,
      p_reply_contact: input.reply_contact,
      p_message: input.message,
    });
    if (error) {
      if (error.code === 'PGRST202' || /submit_contact_message/i.test(error.message)) {
        throw new Error('CONTACT_NOT_READY');
      }
      throw new Error(error.message);
    }
    unwrapRpcError(data);
    return data as SubmitContactResult;
  },

  async listContactMessages(): Promise<ContactMessage[]> {
    const client = requireClient();
    const { data, error } = await client
      .from('contact_messages')
      .select('*')
      .order('created_at', { ascending: false })
      .limit(200);
    if (error) {
      if (error.code === '42P01' || /contact_messages/i.test(error.message)) {
        return [];
      }
      throw new Error(error.message);
    }
    return (data ?? []) as ContactMessage[];
  },

  async updateContactMessageStatus(id: string, status: ContactMessageStatus): Promise<void> {
    const client = requireClient();
    const { error } = await client.from('contact_messages').update({ status }).eq('id', id);
    if (error) throw new Error(error.message);
    void this.logAdminAction({
      category: 'message',
      action: `message_${status}`,
      targetType: 'contact_message',
      targetId: id,
    });
  },

  async deleteContactMessage(id: string): Promise<void> {
    const client = requireClient();
    const { error } = await client.from('contact_messages').delete().eq('id', id);
    if (error) throw new Error(error.message);
    void this.logAdminAction({
      category: 'message',
      action: 'message_deleted',
      targetType: 'contact_message',
      targetId: id,
    });
  },

  async listAdminAuditLogs(limit = 200): Promise<AdminAuditListResult> {
    const client = requireClient();
    const { data, error } = await client
      .from('admin_audit_logs')
      .select('*')
      .order('created_at', { ascending: false })
      .limit(limit);
    if (error) {
      if (error.code === '42P01' || /admin_audit_logs/i.test(error.message)) {
        return { logs: loadLocalAuditLogs().slice(0, limit), dbReady: false };
      }
      return { logs: loadLocalAuditLogs().slice(0, limit), dbReady: false };
    }
    return { logs: (data ?? []) as AdminAuditLogEntry[], dbReady: true };
  },

  async logAdminSignInAttempt(input: {
    email?: string | null;
    action: string;
    outcome: AdminAuditOutcome;
    reason?: string | null;
    details?: Record<string, unknown>;
  }): Promise<void> {
    const dev = detectDeviceSummary();
    const mergedDetails = {
      browser: dev.browser,
      os: dev.os,
      viewport: dev.viewport,
      timezone: dev.timezone,
      path: dev.path,
      ...(input.details ?? {}),
    };
    appendLocalAuditLog({
      category: 'auth',
      action: input.action,
      outcome: input.outcome,
      actor_email: input.email ?? null,
      target_type: 'admin_portal',
      reason: input.reason ?? null,
      ip_address: null,
      user_agent: dev.userAgentShort,
      details: mergedDetails,
    });
    try {
      const client = requireClient();
      await client.rpc('log_admin_signin_attempt', {
        p_email: input.email ?? null,
        p_action: input.action,
        p_outcome: input.outcome,
        p_reason: input.reason ?? null,
        p_user_agent: dev.userAgentShort,
        p_details: mergedDetails,
      });
    } catch {
      // Non-blocking if migration_020 has not yet been applied
    }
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
    const mergedDetails = {
      browser: dev.browser,
      os: dev.os,
      ...(input.details ?? {}),
    };
    appendLocalAuditLog({
      category: input.category,
      action: input.action,
      outcome: input.outcome ?? 'success',
      actor_email: null,
      target_type: input.targetType ?? null,
      target_id: input.targetId ?? null,
      target_label: input.targetLabel ?? null,
      reason: input.reason ?? null,
      ip_address: null,
      user_agent: dev.userAgentShort,
      details: mergedDetails,
    });
    try {
      const client = requireClient();
      await client.rpc('log_admin_action', {
        p_category: input.category,
        p_action: input.action,
        p_outcome: input.outcome ?? 'success',
        p_target_type: input.targetType ?? null,
        p_target_id: input.targetId ?? null,
        p_target_label: input.targetLabel ?? null,
        p_reason: input.reason ?? null,
        p_user_agent: dev.userAgentShort,
        p_details: mergedDetails,
      });
    } catch {
      // Non-blocking if migration_020 has not yet been applied
    }
  },

  async listCalendarReminders(): Promise<CalendarReminder[]> {
    const client = requireClient();
    const { data, error } = await client
      .from('calendar_reminders')
      .select('*')
      .order('date_key', { ascending: true })
      .order('created_at', { ascending: true });
    if (error) {
      return loadLocalReminders();
    }
    return (data ?? []) as CalendarReminder[];
  },

  async createCalendarReminder(input: CreateCalendarReminderInput): Promise<CalendarReminder> {
    const client = requireClient();
    const row = {
      date_key: input.date_key,
      time_label: input.time_label?.trim() || null,
      title: input.title.trim().slice(0, 120),
      note: input.note?.trim().slice(0, 320) || null,
      color: input.color,
      is_done: false,
    };
    const { data, error } = await client
      .from('calendar_reminders')
      .insert(row)
      .select()
      .single();
    if (error) {
      const localItem: CalendarReminder = {
        ...row,
        id: `local-rem-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        created_at: new Date().toISOString(),
      };
      saveLocalReminders([...loadLocalReminders(), localItem]);
      return localItem;
    }
    const created = data as CalendarReminder;
    void this.logAdminAction({
      category: 'system',
      action: 'reminder_created',
      targetType: 'calendar_reminder',
      targetId: created.id,
      targetLabel: `${created.date_key}: ${created.title}`,
    });
    return created;
  },

  async updateCalendarReminder(
    id: string,
    patch: Partial<Pick<CalendarReminder, 'title' | 'note' | 'time_label' | 'color' | 'is_done' | 'date_key'>>
  ): Promise<CalendarReminder> {
    if (id.startsWith('local-rem-')) {
      const list = loadLocalReminders();
      let updated: CalendarReminder | null = null;
      const next = list.map((r) => {
        if (r.id === id) {
          updated = { ...r, ...patch };
          return updated;
        }
        return r;
      });
      saveLocalReminders(next);
      if (!updated) throw new Error('REMINDER_NOT_FOUND');
      return updated;
    }
    const client = requireClient();
    const { data, error } = await client
      .from('calendar_reminders')
      .update(patch)
      .eq('id', id)
      .select()
      .single();
    if (error) {
      const list = loadLocalReminders();
      let updated: CalendarReminder | null = null;
      const next = list.map((r) => {
        if (r.id === id) {
          updated = { ...r, ...patch };
          return updated;
        }
        return r;
      });
      saveLocalReminders(next);
      if (updated) return updated;
      throw new Error(error.message);
    }
    return data as CalendarReminder;
  },

  async deleteCalendarReminder(id: string): Promise<void> {
    if (id.startsWith('local-rem-')) {
      saveLocalReminders(loadLocalReminders().filter((r) => r.id !== id));
      return;
    }
    const client = requireClient();
    const { error } = await client.from('calendar_reminders').delete().eq('id', id);
    if (error) {
      saveLocalReminders(loadLocalReminders().filter((r) => r.id !== id));
      return;
    }
    void this.logAdminAction({
      category: 'system',
      action: 'reminder_deleted',
      targetType: 'calendar_reminder',
      targetId: id,
    });
  },

  async getSnowfallEnabled(): Promise<{ enabled: boolean; dbReady: boolean }> {
    const client = requireClient();
    const { data, error } = await client
      .from('site_settings')
      .select('value_bool')
      .eq('key', 'snowfall_enabled')
      .maybeSingle();

    if (error || !data) {
      return { enabled: readLocalSnowfall(), dbReady: false };
    }
    const enabled = Boolean((data as { value_bool: boolean }).value_bool);
    writeLocalSnowfall(enabled);
    return { enabled, dbReady: true };
  },

  async setSnowfallEnabled(enabled: boolean): Promise<{ enabled: boolean; dbReady: boolean }> {
    writeLocalSnowfall(enabled);
    emitSnowfallEvent(enabled);
    const client = requireClient();
    const { error } = await client.from('site_settings').upsert(
      {
        key: 'snowfall_enabled',
        value_bool: enabled,
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'key' }
    );

    void this.logAdminAction({
      category: 'system',
      action: enabled ? 'snowfall_enabled' : 'snowfall_disabled',
      targetType: 'site_setting',
      targetId: 'snowfall_enabled',
      targetLabel: enabled ? 'ON' : 'OFF',
    });

    if (error) {
      return { enabled, dbReady: false };
    }
    return { enabled, dbReady: true };
  },

  subscribeSnowfallEnabled(onChange: (enabled: boolean) => void): () => void {
    const onCustom = (e: Event) => {
      const detail = (e as CustomEvent<boolean>).detail;
      if (typeof detail === 'boolean') onChange(detail);
    };
    const onStorage = (e: StorageEvent) => {
      if (e.key === LOCAL_SNOWFALL_KEY && e.newValue !== null) {
        onChange(e.newValue !== '0');
      }
    };
    window.addEventListener(SNOWFALL_EVENT_NAME, onCustom);
    window.addEventListener('storage', onStorage);

    let channel: ReturnType<ReturnType<typeof requireClient>['channel']> | null = null;
    try {
      const client = requireClient();
      channel = client
        .channel('site-settings-snowfall')
        .on(
          'postgres_changes',
          {
            event: '*',
            schema: 'public',
            table: 'site_settings',
            filter: 'key=eq.snowfall_enabled',
          },
          (payload) => {
            const nextRow = payload.new as { value_bool?: boolean } | null;
            if (nextRow && typeof nextRow.value_bool === 'boolean') {
              writeLocalSnowfall(nextRow.value_bool);
              onChange(nextRow.value_bool);
            }
          }
        )
        .subscribe();
    } catch {
      // Realtime optional if migration_022 is not yet applied
    }

    return () => {
      window.removeEventListener(SNOWFALL_EVENT_NAME, onCustom);
      window.removeEventListener('storage', onStorage);
      if (channel) {
        try {
          void requireClient().removeChannel(channel);
        } catch {
          // ignore
        }
      }
    };
  },

  async getSnowCapsEnabled(): Promise<{ enabled: boolean; dbReady: boolean }> {
    const client = requireClient();
    const { data, error } = await client
      .from('site_settings')
      .select('value_bool')
      .eq('key', 'snow_caps_enabled')
      .maybeSingle();

    if (error) {
      return { enabled: readLocalSnowCaps(), dbReady: false };
    }
    if (!data) {
      return { enabled: readLocalSnowCaps(), dbReady: true };
    }
    const enabled = Boolean((data as { value_bool: boolean }).value_bool);
    writeLocalSnowCaps(enabled);
    return { enabled, dbReady: true };
  },

  async setSnowCapsEnabled(enabled: boolean): Promise<{ enabled: boolean; dbReady: boolean }> {
    writeLocalSnowCaps(enabled);
    emitSnowCapsEvent(enabled);
    const client = requireClient();
    const { error } = await client.from('site_settings').upsert(
      {
        key: 'snow_caps_enabled',
        value_bool: enabled,
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'key' }
    );

    void this.logAdminAction({
      category: 'system',
      action: enabled ? 'snow_caps_enabled' : 'snow_caps_disabled',
      targetType: 'site_setting',
      targetId: 'snow_caps_enabled',
      targetLabel: enabled ? 'ON' : 'OFF',
    });

    if (error) {
      return { enabled, dbReady: false };
    }
    return { enabled, dbReady: true };
  },

  subscribeSnowCapsEnabled(onChange: (enabled: boolean) => void): () => void {
    const onCustom = (e: Event) => {
      const detail = (e as CustomEvent<boolean>).detail;
      if (typeof detail === 'boolean') onChange(detail);
    };
    const onStorage = (e: StorageEvent) => {
      if (e.key === LOCAL_SNOW_CAPS_KEY && e.newValue !== null) {
        onChange(e.newValue !== '0');
      }
    };
    window.addEventListener(SNOW_CAPS_EVENT_NAME, onCustom);
    window.addEventListener('storage', onStorage);

    let channel: ReturnType<ReturnType<typeof requireClient>['channel']> | null = null;
    try {
      const client = requireClient();
      channel = client
        .channel('site-settings-snow-caps')
        .on(
          'postgres_changes',
          {
            event: '*',
            schema: 'public',
            table: 'site_settings',
            filter: 'key=eq.snow_caps_enabled',
          },
          (payload) => {
            const nextRow = payload.new as { value_bool?: boolean } | null;
            if (nextRow && typeof nextRow.value_bool === 'boolean') {
              writeLocalSnowCaps(nextRow.value_bool);
              onChange(nextRow.value_bool);
            }
          }
        )
        .subscribe();
    } catch {
      // Realtime optional if migration_022 is not yet applied
    }

    return () => {
      window.removeEventListener(SNOW_CAPS_EVENT_NAME, onCustom);
      window.removeEventListener('storage', onStorage);
      if (channel) {
        try {
          void requireClient().removeChannel(channel);
        } catch {
          // ignore
        }
      }
    };
  },

  // Global Site-Wide Announcement Banner
  async getAnnouncementBanner(): Promise<{ config: AnnouncementBannerConfig; dbReady: boolean }> {
    const client = requireClient();
    const { data, error } = await client
      .from('site_settings')
      .select('value_bool, value_json, updated_at')
      .eq('key', 'announcement_banner')
      .maybeSingle();

    if (error || !data) {
      return { config: readLocalAnnouncement(), dbReady: false };
    }
    const row = data as { value_bool?: boolean; value_json?: unknown; updated_at?: string };
    if (row.value_json && typeof row.value_json === 'object') {
      const cfg = normalizeAnnouncementBanner({
        ...(row.value_json as Record<string, unknown>),
        enabled:
          typeof (row.value_json as Record<string, unknown>).enabled === 'boolean'
            ? (row.value_json as Record<string, unknown>).enabled
            : Boolean(row.value_bool),
        updated_at:
          (row.value_json as Record<string, unknown>).updated_at ?? row.updated_at,
      });
      writeLocalAnnouncement(cfg);
      return { config: cfg, dbReady: true };
    }
    return { config: readLocalAnnouncement(), dbReady: false };
  },

  async setAnnouncementBanner(
    input: Omit<AnnouncementBannerConfig, 'updated_at'>
  ): Promise<{ config: AnnouncementBannerConfig; dbReady: boolean }> {
    const nowIso = new Date().toISOString();
    const nextConfig = normalizeAnnouncementBanner({
      ...input,
      updated_at: nowIso,
    });
    writeLocalAnnouncement(nextConfig);
    emitAnnouncementEvent(nextConfig);

    const client = requireClient();
    const { error } = await client.from('site_settings').upsert(
      {
        key: 'announcement_banner',
        value_bool: nextConfig.enabled,
        value_json: nextConfig,
        updated_at: nowIso,
      },
      { onConflict: 'key' }
    );

    void this.logAdminAction({
      category: 'system',
      action: nextConfig.enabled ? 'announcement_published' : 'announcement_disabled',
      targetType: 'site_setting',
      targetId: 'announcement_banner',
      targetLabel: nextConfig.title || nextConfig.message.slice(0, 60) || 'Banner',
    });

    if (error) {
      return { config: nextConfig, dbReady: false };
    }
    return { config: nextConfig, dbReady: true };
  },

  subscribeAnnouncementBanner(onChange: (config: AnnouncementBannerConfig) => void): () => void {
    const onCustom = (e: Event) => {
      const detail = (e as CustomEvent<AnnouncementBannerConfig>).detail;
      if (detail && typeof detail === 'object') onChange(normalizeAnnouncementBanner(detail));
    };
    const onStorage = (e: StorageEvent) => {
      if (e.key === LOCAL_ANNOUNCEMENT_KEY && e.newValue) {
        try {
          onChange(normalizeAnnouncementBanner(JSON.parse(e.newValue)));
        } catch {
          // ignore
        }
      }
    };
    window.addEventListener(ANNOUNCEMENT_EVENT_NAME, onCustom);
    window.addEventListener('storage', onStorage);

    let channel: ReturnType<ReturnType<typeof requireClient>['channel']> | null = null;
    try {
      const client = requireClient();
      channel = client
        .channel('site-settings-announcement')
        .on(
          'postgres_changes',
          {
            event: '*',
            schema: 'public',
            table: 'site_settings',
            filter: 'key=eq.announcement_banner',
          },
          (payload) => {
            const nextRow = payload.new as { value_json?: unknown; value_bool?: boolean; updated_at?: string } | null;
            if (nextRow && nextRow.value_json && typeof nextRow.value_json === 'object') {
              const cfg = normalizeAnnouncementBanner({
                ...(nextRow.value_json as Record<string, unknown>),
                updated_at:
                  (nextRow.value_json as Record<string, unknown>).updated_at ?? nextRow.updated_at,
              });
              writeLocalAnnouncement(cfg);
              onChange(cfg);
            }
          }
        )
        .subscribe();
    } catch {
      // Realtime optional if migration_023 is not yet applied
    }

    return () => {
      window.removeEventListener(ANNOUNCEMENT_EVENT_NAME, onCustom);
      window.removeEventListener('storage', onStorage);
      if (channel) {
        try {
          void requireClient().removeChannel(channel);
        } catch {
          // ignore
        }
      }
    };
  },

  // Global Site Appearance Studio
  async getSiteAppearance(): Promise<{
    config: SiteAppearanceConfig;
    dbReady: boolean;
    hasStoredRow: boolean;
  }> {
    const client = requireClient();
    const { data, error } = await client
      .from('site_settings')
      .select('value_json, updated_at')
      .eq('key', 'site_appearance')
      .maybeSingle();

    if (error) {
      return { config: readLocalAppearance(), dbReady: false, hasStoredRow: false };
    }
    if (!data) {
      return { config: readLocalAppearance(), dbReady: true, hasStoredRow: false };
    }
    const row = data as { value_json?: unknown; updated_at?: string };
    if (row.value_json && typeof row.value_json === 'object') {
      const cfg = normalizeSiteAppearance({
        ...(row.value_json as Record<string, unknown>),
        updated_at:
          (row.value_json as Record<string, unknown>).updated_at ?? row.updated_at ?? null,
      });
      writeLocalAppearance(cfg);
      return { config: cfg, dbReady: true, hasStoredRow: true };
    }
    return { config: readLocalAppearance(), dbReady: true, hasStoredRow: false };
  },

  async setSiteAppearance(
    input: Omit<SiteAppearanceConfig, 'updated_at'>
  ): Promise<{ config: SiteAppearanceConfig; dbReady: boolean }> {
    const nowIso = new Date().toISOString();
    const nextConfig = normalizeSiteAppearance({
      ...input,
      updated_at: nowIso,
    });
    writeLocalAppearance(nextConfig);
    emitAppearanceEvent(nextConfig);

    const client = requireClient();
    const { error } = await client.from('site_settings').upsert(
      {
        key: 'site_appearance',
        value_bool: true,
        value_json: nextConfig,
        updated_at: nowIso,
      },
      { onConflict: 'key' }
    );

    void this.logAdminAction({
      category: 'system',
      action: 'site_appearance_updated',
      targetType: 'site_setting',
      targetId: 'site_appearance',
      targetLabel: `${nextConfig.seasonal_effect} · ${nextConfig.brand_accent}${
        nextConfig.maintenance_enabled ? ' · maintenance' : ''
      }`,
    });

    if (error) {
      return { config: nextConfig, dbReady: false };
    }
    return { config: nextConfig, dbReady: true };
  },

  subscribeSiteAppearance(onChange: (config: SiteAppearanceConfig) => void): () => void {
    const onCustom = (e: Event) => {
      const detail = (e as CustomEvent<SiteAppearanceConfig>).detail;
      if (detail && typeof detail === 'object') onChange(normalizeSiteAppearance(detail));
    };
    const onStorage = (e: StorageEvent) => {
      if (e.key === LOCAL_APPEARANCE_KEY && e.newValue) {
        try {
          onChange(normalizeSiteAppearance(JSON.parse(e.newValue)));
        } catch {
          // ignore
        }
      }
    };
    window.addEventListener(APPEARANCE_EVENT_NAME, onCustom);
    window.addEventListener('storage', onStorage);

    let channel: ReturnType<ReturnType<typeof requireClient>['channel']> | null = null;
    try {
      const client = requireClient();
      channel = client
        .channel('site-settings-appearance')
        .on(
          'postgres_changes',
          {
            event: '*',
            schema: 'public',
            table: 'site_settings',
            filter: 'key=eq.site_appearance',
          },
          (payload) => {
            const nextRow = payload.new as { value_json?: unknown; updated_at?: string } | null;
            if (nextRow && nextRow.value_json && typeof nextRow.value_json === 'object') {
              const cfg = normalizeSiteAppearance({
                ...(nextRow.value_json as Record<string, unknown>),
                updated_at:
                  (nextRow.value_json as Record<string, unknown>).updated_at ??
                  nextRow.updated_at ??
                  null,
              });
              writeLocalAppearance(cfg);
              onChange(cfg);
            }
          }
        )
        .subscribe();
    } catch {
      // Realtime optional if migration_022/023 not yet applied
    }

    return () => {
      window.removeEventListener(APPEARANCE_EVENT_NAME, onCustom);
      window.removeEventListener('storage', onStorage);
      if (channel) {
        try {
          void requireClient().removeChannel(channel);
        } catch {
          // ignore
        }
      }
    };
  },

  // Open Practice Analytics
  async recordOpenPracticeRun(input: RecordPracticeRunInput): Promise<void> {
    if (input.answered_count <= 0) return;
    const total = Math.max(1, input.total_questions);
    const correct = Math.max(0, Math.min(input.correct_count, total));
    const localEntry: OpenPracticeRun = {
      id: crypto.randomUUID ? crypto.randomUUID() : `pr-${Date.now()}`,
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
      selected_variants: input.selected_variants && input.selected_variants.length > 0 ? input.selected_variants : null,
      created_at: new Date().toISOString(),
    };

    try {
      const client = requireClient();
      const studentToken = readStudentSessionToken();
      let rpcErr: { code?: string; message?: string } | null = null;
      if (studentToken) {
        const resV2 = await client.rpc('record_open_practice_run_v2', {
          p_quiz_id: input.quiz_id,
          p_quiz_title: input.quiz_title,
          p_quiz_subject: input.quiz_subject,
          p_total_questions: total,
          p_answered_count: localEntry.answered_count,
          p_correct_count: correct,
          p_elapsed_sec: localEntry.elapsed_sec,
          p_timed: localEntry.timed,
          p_is_retry_wrong: localEntry.is_retry_wrong,
          p_selected_variants: localEntry.selected_variants,
          p_student_session_token: studentToken,
        });
        rpcErr = resV2.error;
        if (rpcErr && (rpcErr.code === '42883' || rpcErr.code === 'PGRST202')) {
          const fallback = await client.rpc('record_open_practice_run', {
            p_quiz_id: input.quiz_id,
            p_quiz_title: input.quiz_title,
            p_quiz_subject: input.quiz_subject,
            p_total_questions: total,
            p_answered_count: localEntry.answered_count,
            p_correct_count: correct,
            p_elapsed_sec: localEntry.elapsed_sec,
            p_timed: localEntry.timed,
            p_is_retry_wrong: localEntry.is_retry_wrong,
            p_selected_variants: localEntry.selected_variants,
          });
          rpcErr = fallback.error;
        }
      } else {
        const resV1 = await client.rpc('record_open_practice_run', {
          p_quiz_id: input.quiz_id,
          p_quiz_title: input.quiz_title,
          p_quiz_subject: input.quiz_subject,
          p_total_questions: total,
          p_answered_count: localEntry.answered_count,
          p_correct_count: correct,
          p_elapsed_sec: localEntry.elapsed_sec,
          p_timed: localEntry.timed,
          p_is_retry_wrong: localEntry.is_retry_wrong,
          p_selected_variants: localEntry.selected_variants,
        });
        rpcErr = resV1.error;
      }
      if (rpcErr) {
        appendLocalPracticeRun(localEntry);
      }
    } catch {
      appendLocalPracticeRun(localEntry);
    }
  },

  async listOpenPracticeRuns(
    limit = 500
  ): Promise<{ runs: OpenPracticeRun[]; dbReady: boolean }> {
    const client = requireClient();
    const { data, error } = await client
      .from('open_practice_runs')
      .select('*')
      .order('created_at', { ascending: false })
      .limit(limit);

    if (error) {
      return { runs: loadLocalPracticeRuns().slice(0, limit), dbReady: false };
    }
    return { runs: (data ?? []) as OpenPracticeRun[], dbReady: true };
  },

  async clearOpenPracticeRuns(): Promise<void> {
    saveLocalPracticeRuns([]);
    const client = requireClient();
    await client
      .from('open_practice_runs')
      .delete()
      .neq('id', '00000000-0000-0000-0000-000000000000');

    void this.logAdminAction({
      category: 'system',
      action: 'practice_stats_cleared',
      targetType: 'open_practice_runs',
    });
  },

  // Permanent Group Student Roster
  async listGroupRoster(
    groupId: string
  ): Promise<{ students: GroupRosterStudent[]; dbReady: boolean }> {
    const client = requireClient();
    const { data, error } = await client
      .from('group_roster_students')
      .select('*')
      .eq('group_id', groupId)
      .order('full_name', { ascending: true });

    if (error) {
      const local = loadLocalRosterMap()[groupId] ?? [];
      return { students: local, dbReady: false };
    }
    return { students: (data ?? []) as GroupRosterStudent[], dbReady: true };
  },

  async addGroupRosterStudents(
    groupId: string,
    entries: CreateRosterStudentInput[]
  ): Promise<{ students: GroupRosterStudent[]; dbReady: boolean }> {
    const clean = entries
      .map((e) => ({
        full_name: e.full_name.trim(),
        student_identifier: e.student_identifier?.trim() || null,
        note: e.note?.trim() || null,
      }))
      .filter((e) => e.full_name.length > 0);
    if (clean.length === 0) {
      return this.listGroupRoster(groupId);
    }

    const client = requireClient();
    const rows = clean.map((e) => ({
      group_id: groupId,
      full_name: e.full_name,
      student_identifier: e.student_identifier,
      note: e.note,
    }));
    const { error } = await client.from('group_roster_students').insert(rows);

    if (error) {
      const map = loadLocalRosterMap();
      const now = new Date().toISOString();
      const existing = map[groupId] ?? [];
      const added: GroupRosterStudent[] = clean.map((e, i) => ({
        id: crypto.randomUUID ? crypto.randomUUID() : `rst-${Date.now()}-${i}`,
        group_id: groupId,
        full_name: e.full_name,
        student_identifier: e.student_identifier,
        note: e.note,
        created_at: now,
      }));
      map[groupId] = [...existing, ...added].sort((a, b) =>
        a.full_name.localeCompare(b.full_name)
      );
      saveLocalRosterMap(map);
      return { students: map[groupId], dbReady: false };
    }

    void this.logAdminAction({
      category: 'group',
      action: 'roster_added',
      targetType: 'group',
      targetId: groupId,
      targetLabel: `${clean.length} students`,
    });

    return this.listGroupRoster(groupId);
  },

  async updateGroupRosterStudent(
    id: string,
    groupId: string,
    patch: Partial<CreateRosterStudentInput>
  ): Promise<void> {
    const payload: Record<string, string | null> = {};
    if (patch.full_name !== undefined) payload.full_name = patch.full_name.trim();
    if (patch.student_identifier !== undefined) {
      payload.student_identifier = patch.student_identifier?.trim() || null;
    }
    if (patch.note !== undefined) payload.note = patch.note?.trim() || null;

    const client = requireClient();
    const { error } = await client
      .from('group_roster_students')
      .update(payload)
      .eq('id', id);

    if (error) {
      const map = loadLocalRosterMap();
      map[groupId] = (map[groupId] ?? []).map((st) =>
        st.id === id
          ? {
              ...st,
              full_name: payload.full_name ?? st.full_name,
              student_identifier:
                patch.student_identifier !== undefined
                  ? payload.student_identifier
                  : st.student_identifier,
              note: patch.note !== undefined ? payload.note : st.note,
            }
          : st
      );
      saveLocalRosterMap(map);
    }
  },

  async deleteGroupRosterStudent(id: string, groupId: string): Promise<void> {
    const client = requireClient();
    const { error } = await client
      .from('group_roster_students')
      .delete()
      .eq('id', id);

    if (error) {
      const map = loadLocalRosterMap();
      map[groupId] = (map[groupId] ?? []).filter((st) => st.id !== id);
      saveLocalRosterMap(map);
    }
  },

  async clearGroupRoster(groupId: string): Promise<void> {
    const client = requireClient();
    const { error } = await client
      .from('group_roster_students')
      .delete()
      .eq('group_id', groupId);

    const map = loadLocalRosterMap();
    delete map[groupId];
    saveLocalRosterMap(map);

    if (!error) {
      void this.logAdminAction({
        category: 'group',
        action: 'roster_cleared',
        targetType: 'group',
        targetId: groupId,
      });
    }
  },

  // Full JSON Backup & Restore
  async exportFullBackup(): Promise<FullBackupBundle> {
    const [groups, quizzes, sessions, liveGames, reminders, bannerRes] = await Promise.all([
      this.listGroups(),
      this.listQuizzes(),
      this.listSessions(),
      this.listLiveGames(),
      this.listCalendarReminders().catch(() => [] as CalendarReminder[]),
      this.getAnnouncementBanner().catch(() => ({ config: DEFAULT_ANNOUNCEMENT_BANNER, dbReady: false })),
    ]);

    const groupsWithRoster = await Promise.all(
      groups.map(async (g) => {
        const res = await this.listGroupRoster(g.id).catch(() => ({
          students: [] as GroupRosterStudent[],
          dbReady: false,
        }));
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

    const quizzesWithQuestions = await Promise.all(
      quizzes.map(async (q) => {
        const detail = await this.getQuizWithQuestions(q.id);
        return {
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
          questions: detail.questions.map((item) => ({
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
        };
      })
    );

    const totalRoster = groupsWithRoster.reduce((acc, g) => acc + g.roster.length, 0);
    const totalQuestions = quizzesWithQuestions.reduce((acc, q) => acc + q.questions.length, 0);

    const bundle: FullBackupBundle = {
      schema_version: 2,
      platform: 'CSPU Finals',
      exported_at: new Date().toISOString(),
      summary: {
        groups: groupsWithRoster.length,
        roster_students: totalRoster,
        quizzes: quizzesWithQuestions.length,
        questions: totalQuestions,
        reminders: reminders.length,
        sessions: sessions.length,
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
      announcement_banner: bannerRes.config,
      sessions,
      live_games: liveGames,
    };

    void this.logAdminAction({
      category: 'system',
      action: 'full_backup_exported',
      targetType: 'backup',
      targetLabel: `${bundle.summary.groups} groups / ${bundle.summary.quizzes} quizzes / ${bundle.summary.questions} questions`,
    });

    return bundle;
  },

  async restoreFullBackup(
    bundle: FullBackupBundle,
    options?: { skipExisting?: boolean }
  ): Promise<BackupRestoreReport> {
    const skipExisting = options?.skipExisting !== false;
    const [existingGroups, existingQuizzes, existingReminders] = await Promise.all([
      this.listGroups(),
      this.listQuizzes(),
      this.listCalendarReminders().catch(() => [] as CalendarReminder[]),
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

    void this.logAdminAction({
      category: 'system',
      action: 'full_backup_restored',
      targetType: 'backup',
      targetLabel: `+${report.groupsCreated} groups, +${report.quizzesCreated} quizzes, +${report.questionsAdded} questions`,
    });

    return report;
  },

  // Discord Webhook Integrations (Admin-only RLS table + pg_net RPC)
  async getDiscordIntegration(): Promise<{ config: DiscordIntegrationConfig; dbReady: boolean }> {
    const fallback = readLocalDiscordConfig();
    try {
      const client = requireClient();
      const { data, error } = await client
        .from('admin_integrations')
        .select('config, updated_at')
        .eq('key', 'discord')
        .maybeSingle();

      if (error) {
        return { config: fallback, dbReady: false };
      }

      if (!data) {
        return { config: fallback, dbReady: true };
      }

      const raw = (data.config && typeof data.config === 'object' ? data.config : {}) as Record<
        string,
        unknown
      >;
      const normalized = normalizeDiscordConfig({
        ...raw,
        updated_at: typeof data.updated_at === 'string' ? data.updated_at : raw.updated_at ?? null,
      });
      writeLocalDiscordConfig(normalized);
      return { config: normalized, dbReady: true };
    } catch {
      return { config: fallback, dbReady: false };
    }
  },

  async setDiscordIntegration(
    input: Omit<DiscordIntegrationConfig, 'updated_at'>
  ): Promise<{ config: DiscordIntegrationConfig; dbReady: boolean }> {
    const nowIso = new Date().toISOString();
    const normalized = normalizeDiscordConfig({
      ...input,
      updated_at: nowIso,
    });
    writeLocalDiscordConfig(normalized);

    const { updated_at: _unused, ...storedConfig } = normalized;
    void _unused;

    try {
      const client = requireClient();
      const { error } = await client.from('admin_integrations').upsert(
        {
          key: 'discord',
          config: storedConfig,
          updated_at: nowIso,
        },
        { onConflict: 'key' }
      );

      if (error) {
        return { config: normalized, dbReady: false };
      }

      void this.logAdminAction({
        category: 'system',
        action: 'discord_config_updated',
        targetType: 'integration',
        targetLabel: normalized.enabled ? 'Discord: Enabled' : 'Discord: Disabled',
      });

      return { config: normalized, dbReady: true };
    } catch {
      return { config: normalized, dbReady: false };
    }
  },

  async sendDiscordNotification(input: DiscordSendInput): Promise<DiscordSendResult> {
    const client = requireClient();
    const { data, error } = await client.rpc('send_discord_notification', {
      p_channel: input.channel,
      p_title: input.title,
      p_description: input.description,
      p_tone: input.tone ?? 'info',
      p_badge: input.badge ?? null,
      p_link_label: input.link_label ?? null,
      p_link_url: input.link_url ?? null,
      p_footer: input.footer ?? null,
    });

    if (error) {
      const msg = error.message ?? '';
      if (
        error.code === '42883' ||
        error.code === 'PGRST202' ||
        msg.includes('send_discord_notification')
      ) {
        throw new Error('DISCORD_MIGRATION_REQUIRED');
      }
      if (msg.includes('DISCORD_WEBHOOK_MISSING')) {
        throw new Error('DISCORD_WEBHOOK_MISSING');
      }
      if (msg.includes('DISCORD_INVALID_WEBHOOK_URL')) {
        throw new Error('DISCORD_INVALID_WEBHOOK_URL');
      }
      if (msg.includes('PG_NET_NOT_ENABLED')) {
        throw new Error('PG_NET_NOT_ENABLED');
      }
      if (msg.includes('DISCORD_EMPTY_MESSAGE')) {
        throw new Error('DISCORD_EMPTY_MESSAGE');
      }
      throw new Error(msg || 'DISCORD_SEND_FAILED');
    }

    const rec = (data && typeof data === 'object' ? data : {}) as Record<string, unknown>;
    return {
      ok: rec.ok !== false,
      mode: 'supabase',
      request_id: typeof rec.request_id === 'number' ? rec.request_id : null,
    };
  },

  // Official Certificate Registry & Public QR Verification (migration_027)
  async listIssuedCertificates(
    limit = 200
  ): Promise<{ items: IssuedCertificate[]; dbReady: boolean }> {
    const localItems = loadLocalCertificates();
    try {
      const client = requireClient();
      const { data, error } = await client
        .from('issued_certificates')
        .select('*')
        .order('created_at', { ascending: false })
        .limit(limit);

      if (error) {
        return { items: localItems, dbReady: false };
      }
      const rows = (data ?? []) as IssuedCertificate[];
      saveLocalCertificates(rows);
      return { items: rows, dbReady: true };
    } catch {
      return { items: localItems, dbReady: false };
    }
  },

  async registerIssuedCertificates(
    items: IssueCertificateInput[]
  ): Promise<{ items: IssuedCertificate[]; dbReady: boolean }> {
    const nowIso = new Date().toISOString();
    const cleaned = items
      .map((item) => ({
        serial: normalizeCertificateSerial(item.serial),
        template: item.template,
        lang: item.lang,
        place: item.place,
        recipient_name: item.recipient_name.trim().slice(0, 140),
        group_name: item.group_name.trim().slice(0, 80),
        subject: item.subject.trim().slice(0, 180),
        score: item.score.trim().slice(0, 80),
        grade: item.grade.trim().slice(0, 80),
        issue_date: item.issue_date.trim().slice(0, 40),
        sig1_name: item.sig1_name.trim().slice(0, 100),
        sig1_role: item.sig1_role.trim().slice(0, 100),
        sig2_name: item.sig2_name.trim().slice(0, 100),
        sig2_role: item.sig2_role.trim().slice(0, 100),
        source_type: item.source_type,
        source_ref: item.source_ref?.trim().slice(0, 120) || null,
      }))
      .filter((item) => item.serial.length >= 3 && item.recipient_name.length > 0);

    if (cleaned.length === 0) {
      return { items: [], dbReady: true };
    }

    // Deduplicate by serial within the batch
    const dedupMap = new Map<string, (typeof cleaned)[number]>();
    for (const row of cleaned) {
      dedupMap.set(row.serial, row);
    }
    const batch = Array.from(dedupMap.values());

    try {
      const client = requireClient();
      const { data: userData } = await client.auth.getUser().catch(() => ({ data: { user: null } }));
      const issuerEmail = userData.user?.email ?? null;

      const upsertRows = batch.map((row) => ({
        ...row,
        status: 'valid' as const,
        revoked_reason: null,
        revoked_at: null,
        issued_by_email: issuerEmail,
      }));

      const { data, error } = await client
        .from('issued_certificates')
        .upsert(upsertRows, { onConflict: 'serial' })
        .select('*');

      if (error) {
        const localSaved = upsertLocalCertificates(batch, nowIso);
        return { items: localSaved, dbReady: false };
      }

      const savedRows = (data ?? []) as IssuedCertificate[];
      void this.logAdminAction({
        category: 'system',
        action: 'certificates_issued',
        targetType: 'certificate',
        targetLabel:
          savedRows.length === 1
            ? `${savedRows[0].serial} · ${savedRows[0].recipient_name}`
            : `${savedRows.length} certificates`,
      });
      return { items: savedRows, dbReady: true };
    } catch {
      const localSaved = upsertLocalCertificates(batch, nowIso);
      return { items: localSaved, dbReady: false };
    }
  },

  async setCertificateStatus(
    id: string,
    status: CertificateStatus,
    reason?: string | null
  ): Promise<IssuedCertificate> {
    const cleanReason = status === 'revoked' ? reason?.trim().slice(0, 240) || null : null;
    const revokedAt = status === 'revoked' ? new Date().toISOString() : null;

    const client = requireClient();
    const { data, error } = await client
      .from('issued_certificates')
      .update({
        status,
        revoked_reason: cleanReason,
        revoked_at: revokedAt,
      })
      .eq('id', id)
      .select('*')
      .single();

    if (error) {
      const local = loadLocalCertificates();
      const target = local.find((c) => c.id === id);
      if (!target) throw new Error(error.message);
      const updated: IssuedCertificate = {
        ...target,
        status,
        revoked_reason: cleanReason,
        revoked_at: revokedAt,
      };
      saveLocalCertificates(local.map((c) => (c.id === id ? updated : c)));
      return updated;
    }

    const updated = data as IssuedCertificate;
    void this.logAdminAction({
      category: 'security',
      action: status === 'revoked' ? 'certificate_revoked' : 'certificate_reinstated',
      targetType: 'certificate',
      targetId: updated.id,
      targetLabel: `${updated.serial} · ${updated.recipient_name}`,
      reason: cleanReason ?? undefined,
    });
    return updated;
  },

  async deleteIssuedCertificate(id: string): Promise<void> {
    const client = requireClient();
    const { error } = await client.from('issued_certificates').delete().eq('id', id);
    const local = loadLocalCertificates().filter((c) => c.id !== id);
    saveLocalCertificates(local);
    if (error) {
      if (error.code !== '42P01' && error.code !== 'PGRST205') {
        throw new Error(error.message);
      }
      return;
    }
    void this.logAdminAction({
      category: 'system',
      action: 'certificate_deleted',
      targetType: 'certificate',
      targetId: id,
    });
  },

  async verifyCertificate(serial: string): Promise<VerifyCertificateResult> {
    const clean = normalizeCertificateSerial(serial);
    if (!clean) return { found: false, dbReady: true, certificate: null };
    try {
      const client = requireClient();
      const { data, error } = await client.rpc('verify_certificate', { p_serial: clean });
      if (error) {
        if (error.code === '42883' || error.code === 'PGRST202') {
          const localHit = loadLocalCertificates().find((c) => c.serial.toUpperCase() === clean);
          return {
            found: Boolean(localHit),
            dbReady: false,
            certificate: localHit ?? null,
          };
        }
        throw new Error(error.message);
      }
      const rec = (data && typeof data === 'object' ? data : {}) as Record<string, unknown>;
      if (!rec.found || !rec.certificate || typeof rec.certificate !== 'object') {
        return { found: false, dbReady: true, certificate: null };
      }
      return {
        found: true,
        dbReady: true,
        certificate: rec.certificate as VerifyCertificateResult['certificate'],
      };
    } catch (err) {
      if (err instanceof Error && err.message.includes('RATE_LIMIT')) {
        throw err;
      }
      const localHit = loadLocalCertificates().find((c) => c.serial.toUpperCase() === clean);
      return {
        found: Boolean(localHit),
        dbReady: false,
        certificate: localHit ?? null,
      };
    }
  },

  // Fast Admin Security Gates (S1 Trusted Device, S2 Quick PIN, S4 Pre-Login Gate, S5 Discord Approval)
  async getAdminSecurityGates(): Promise<AdminSecurityGatesState> {
    const savedToken = readTrustedDeviceToken();
    try {
      const client = requireClient();
      const { data, error } = await client.rpc('get_admin_security_gates');
      if (error || !data || typeof data !== 'object') {
        return {
          dbReady: false,
          pin_enabled: false,
          idle_lock_minutes: 10,
          gate_enabled: false,
          discord_approval_required: false,
          discord_admin_ready: false,
          trusted_devices: [],
          current_device_trusted: false,
          current_device_id: null,
        };
      }
      const rec = data as {
        pin_enabled?: boolean;
        idle_lock_minutes?: number;
        gate_enabled?: boolean;
        discord_approval_required?: boolean;
        discord_admin_ready?: boolean;
        trusted_devices?: AdminTrustedDevice[];
      };

      let currentTrusted = false;
      let currentDeviceId: string | null = null;
      if (savedToken) {
        const { data: verifyData } = await client.rpc('verify_trusted_device', {
          p_token: savedToken,
        });
        if (verifyData && typeof verifyData === 'object') {
          const v = verifyData as { trusted?: boolean; id?: string };
          if (v.trusted === true) {
            currentTrusted = true;
            currentDeviceId = v.id ?? null;
          }
        }
      }

      return {
        dbReady: true,
        pin_enabled: Boolean(rec.pin_enabled),
        idle_lock_minutes: typeof rec.idle_lock_minutes === 'number' ? rec.idle_lock_minutes : 10,
        gate_enabled: Boolean(rec.gate_enabled),
        discord_approval_required: Boolean(rec.discord_approval_required),
        discord_admin_ready: Boolean(rec.discord_admin_ready),
        trusted_devices: Array.isArray(rec.trusted_devices) ? rec.trusted_devices : [],
        current_device_trusted: currentTrusted,
        current_device_id: currentDeviceId,
      };
    } catch {
      return {
        dbReady: false,
        pin_enabled: false,
        idle_lock_minutes: 10,
        gate_enabled: false,
        discord_approval_required: false,
        discord_admin_ready: false,
        trusted_devices: [],
        current_device_trusted: false,
        current_device_id: null,
      };
    }
  },

  async registerTrustedDevice(
    deviceLabel?: string,
    ttlDays = 30
  ): Promise<TrustedDeviceRegistration> {
    const client = requireClient();
    const label = deviceLabel?.trim() || detectDeviceSummary().userAgentShort;
    const { data, error } = await client.rpc('register_trusted_device', {
      p_device_label: label,
      p_ttl_days: ttlDays,
    });
    if (error) {
      if (error.code === '42883' || error.code === 'PGRST202') {
        throw new Error('SECURITY_GATES_MIGRATION_REQUIRED');
      }
      throw new Error(error.message);
    }
    const res = data as TrustedDeviceRegistration;
    writeTrustedDeviceToken(res.token, res.id);
    return res;
  },

  async revokeTrustedDevice(deviceId: string): Promise<void> {
    const client = requireClient();
    const { error } = await client.rpc('revoke_trusted_device', {
      p_device_id: deviceId,
    });
    if (error) throw new Error(error.message);
    try {
      if (window.localStorage.getItem('cspu_finals_trusted_device_id_v1') === deviceId) {
        clearTrustedDeviceToken();
      }
    } catch {
      // ignore
    }
  },

  async setAdminQuickPin(
    pin: string | null,
    idleLockMinutes = 10
  ): Promise<{ pin_enabled: boolean; idle_lock_minutes: number }> {
    const client = requireClient();
    const { data, error } = await client.rpc('set_admin_quick_pin', {
      p_pin: pin ?? '',
      p_idle_lock_minutes: idleLockMinutes,
    });
    if (error) {
      if (error.code === '42883' || error.code === 'PGRST202') {
        throw new Error('SECURITY_GATES_MIGRATION_REQUIRED');
      }
      throw new Error(error.message);
    }
    const rec = (data ?? {}) as { pin_enabled?: boolean; idle_lock_minutes?: number };
    return {
      pin_enabled: Boolean(rec.pin_enabled),
      idle_lock_minutes: typeof rec.idle_lock_minutes === 'number' ? rec.idle_lock_minutes : 10,
    };
  },

  async verifyAdminQuickPin(pin: string): Promise<boolean> {
    const client = requireClient();
    const { data, error } = await client.rpc('verify_admin_quick_pin', {
      p_pin: pin.trim(),
    });
    if (error) throw new Error(error.message);
    return Boolean((data as { ok?: boolean } | null)?.ok);
  },

  async getAdminGateStatus(): Promise<{ required: boolean; dbReady: boolean }> {
    try {
      const client = requireClient();
      const { data, error } = await client.rpc('get_admin_gate_status');
      if (error) return { required: false, dbReady: false };
      return {
        required: Boolean((data as { required?: boolean } | null)?.required),
        dbReady: true,
      };
    } catch {
      return { required: false, dbReady: false };
    }
  },

  async verifyAdminGateKey(key: string): Promise<boolean> {
    const client = requireClient();
    const { data, error } = await client.rpc('verify_admin_gate_key', {
      p_key: key.trim(),
    });
    if (error) throw new Error(error.message);
    return Boolean((data as { ok?: boolean } | null)?.ok);
  },

  async setAdminGateKey(
    enabled: boolean,
    key?: string | null
  ): Promise<{ gate_enabled: boolean }> {
    const client = requireClient();
    const { data, error } = await client.rpc('set_admin_gate_key', {
      p_enabled: enabled,
      p_key: key ?? null,
    });
    if (error) {
      if (error.code === '42883' || error.code === 'PGRST202') {
        throw new Error('SECURITY_GATES_MIGRATION_REQUIRED');
      }
      throw new Error(error.message);
    }
    return { gate_enabled: Boolean((data as { gate_enabled?: boolean } | null)?.gate_enabled) };
  },

  async setAdminDiscordApproval(enabled: boolean): Promise<{ discord_approval_required: boolean }> {
    const client = requireClient();
    const { data, error } = await client.rpc('set_admin_discord_approval', {
      p_enabled: enabled,
    });
    if (error) {
      if (error.code === '42883' || error.code === 'PGRST202') {
        throw new Error('SECURITY_GATES_MIGRATION_REQUIRED');
      }
      throw new Error(error.message);
    }
    return {
      discord_approval_required: Boolean(
        (data as { discord_approval_required?: boolean } | null)?.discord_approval_required
      ),
    };
  },

  async requestDiscordLoginApproval(deviceLabel?: string): Promise<DiscordLoginApprovalRequest> {
    const client = requireClient();
    const label = deviceLabel?.trim() || detectDeviceSummary().userAgentShort;
    const origin =
      typeof window !== 'undefined' && /^https?:\/\//i.test(window.location.origin)
        ? window.location.origin
        : null;
    const { data, error } = await client.rpc('request_discord_login_approval', {
      p_device_label: label,
      p_portal_base_url: origin,
    });
    if (error) throw new Error(error.message);
    return data as DiscordLoginApprovalRequest;
  },

  async checkDiscordLoginApproval(approvalId: string): Promise<DiscordLoginApprovalCheck> {
    const client = requireClient();
    const { data, error } = await client.rpc('check_discord_login_approval', {
      p_approval_id: approvalId,
    });
    if (error) throw new Error(error.message);
    const rec = (data ?? {}) as DiscordLoginApprovalCheck;
    return {
      status: (rec.status ?? 'expired') as DiscordApprovalStatus,
      expires_at: rec.expires_at ?? null,
      decided_at: rec.decided_at ?? null,
    };
  },

  async decideDiscordLoginApproval(
    token: string,
    action: 'approve' | 'deny'
  ): Promise<DiscordLoginApprovalDecision> {
    const client = requireClient();
    const { data, error } = await client.rpc('decide_discord_login_approval', {
      p_token: token.trim(),
      p_action: action,
    });
    if (error) throw new Error(error.message);
    return (data ?? { ok: false, reason: 'UNKNOWN' }) as DiscordLoginApprovalDecision;
  },

  // ==========================================================================
  // Student Profiles & Unified Results Cabinet (Migration 029)
  // ==========================================================================
  async listPublicGroupsForStudent(): Promise<PublicGroupOption[]> {
    const client = requireClient();
    const { data, error } = await client.rpc('list_public_groups_for_student');
    if (error || !Array.isArray(data)) return [];
    return data as PublicGroupOption[];
  },

  async studentLookupCode(studentCode: string): Promise<StudentCodeLookupResult> {
    const client = requireClient();
    const clean = normalizeStudentCodeInput(studentCode);
    const { data, error } = await client.rpc('student_lookup_code', {
      p_student_code: clean,
    });
    if (error) {
      if (error.code === '42883' || error.code === 'PGRST202') {
        throw new Error('STUDENT_PROFILES_MIGRATION_REQUIRED');
      }
      throw new Error(error.message);
    }
    return data as StudentCodeLookupResult;
  },

  async studentRegisterOrActivate(input: {
    studentCode: string;
    pin: string;
    fullName?: string;
    groupId?: string | null;
  }): Promise<StudentAuthResult> {
    const client = requireClient();
    const clean = normalizeStudentCodeInput(input.studentCode);
    const { data, error } = await client.rpc('student_register_or_activate', {
      p_student_code: clean,
      p_pin: input.pin.trim(),
      p_full_name: input.fullName?.trim() || null,
      p_group_id: input.groupId || null,
      p_device_label: detectDeviceSummary().userAgentShort,
    });
    if (error) {
      if (error.code === '42883' || error.code === 'PGRST202') {
        throw new Error('STUDENT_PROFILES_MIGRATION_REQUIRED');
      }
      throw new Error(error.message);
    }
    const res = data as StudentAuthResult;
    writeStudentSession(res.token, res.profile);
    return res;
  },

  async studentLoginWithPin(studentCode: string, pin: string): Promise<StudentAuthResult> {
    const client = requireClient();
    const clean = normalizeStudentCodeInput(studentCode);
    const { data, error } = await client.rpc('student_login_with_pin', {
      p_student_code: clean,
      p_pin: pin.trim(),
      p_device_label: detectDeviceSummary().userAgentShort,
    });
    if (error) {
      if (error.code === '42883' || error.code === 'PGRST202') {
        throw new Error('STUDENT_PROFILES_MIGRATION_REQUIRED');
      }
      throw new Error(error.message);
    }
    const res = data as StudentAuthResult;
    writeStudentSession(res.token, res.profile);
    return res;
  },

  async studentLogout(): Promise<void> {
    const token = readStudentSessionToken();
    clearStudentSession();
    if (!token) return;
    try {
      const client = requireClient();
      await client.rpc('student_logout', { p_session_token: token });
    } catch {
      // non-blocking
    }
  },

  async studentChangePin(currentPin: string, newPin: string): Promise<void> {
    const token = readStudentSessionToken();
    if (!token) throw new Error('STUDENT_SESSION_EXPIRED');
    const client = requireClient();
    const { error } = await client.rpc('student_change_pin', {
      p_session_token: token,
      p_current_pin: currentPin.trim(),
      p_new_pin: newPin.trim(),
    });
    if (error) throw new Error(error.message);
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
    if (!token) {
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

    const client = requireClient();
    const { data, error } = await client.rpc('get_student_dashboard', {
      p_session_token: token,
    });
    if (error) {
      if (error.code === '42883' || error.code === 'PGRST202') {
        return {
          authenticated: false,
          dbReady: false,
          profile: null,
          summary: emptySummary,
          otp_history: [],
          practice_history: [],
          live_history: [],
          certificates: [],
        };
      }
      throw new Error(error.message);
    }

    const rec = (data ?? {}) as {
      authenticated?: boolean;
      profile?: StudentProfile | null;
      summary?: StudentDashboardData['summary'];
      otp_history?: StudentOtpHistoryItem[];
      practice_history?: StudentPracticeHistoryItem[];
      live_history?: StudentLiveHistoryItem[];
      certificates?: StudentCertificateItem[];
    };

    if (!rec.authenticated || !rec.profile) {
      clearStudentSession();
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

    updateCachedStudentProfile(rec.profile);

    return {
      authenticated: true,
      dbReady: true,
      profile: rec.profile,
      summary: { ...emptySummary, ...(rec.summary ?? {}) },
      otp_history: Array.isArray(rec.otp_history) ? rec.otp_history : [],
      practice_history: Array.isArray(rec.practice_history) ? rec.practice_history : [],
      live_history: Array.isArray(rec.live_history) ? rec.live_history : [],
      certificates: Array.isArray(rec.certificates) ? rec.certificates : [],
    };
  },

  async attachStudentActivity(
    kind: 'otp' | 'live',
    targetId: string,
    accessToken: string
  ): Promise<boolean> {
    const token = readStudentSessionToken();
    if (!token || !targetId || !accessToken) return false;
    try {
      const client = requireClient();
      const { data, error } = await client.rpc('attach_student_activity', {
        p_session_token: token,
        p_kind: kind,
        p_target_id: targetId,
        p_access_token: accessToken,
      });
      return !error && data === true;
    } catch {
      return false;
    }
  },

  async adminListStudentProfiles(): Promise<{
    items: AdminStudentProfileRow[];
    dbReady: boolean;
  }> {
    const client = requireClient();
    const { data, error } = await client.rpc('admin_list_student_profiles');
    if (error) {
      if (error.code === '42883' || error.code === 'PGRST202') {
        return { items: [], dbReady: false };
      }
      throw new Error(error.message);
    }
    return {
      items: Array.isArray(data) ? (data as AdminStudentProfileRow[]) : [],
      dbReady: true,
    };
  },

  async adminSyncRosterToStudentProfiles(
    groupId?: string | null
  ): Promise<{ created_count: number }> {
    const client = requireClient();
    const { data, error } = await client.rpc('admin_sync_roster_to_student_profiles', {
      p_group_id: groupId ?? null,
    });
    if (error) {
      if (error.code === '42883' || error.code === 'PGRST202') {
        throw new Error('STUDENT_PROFILES_MIGRATION_REQUIRED');
      }
      throw new Error(error.message);
    }
    const rec = (data ?? {}) as { created_count?: number };
    return { created_count: Number(rec.created_count ?? 0) };
  },

  async adminCreateStudentProfile(input: {
    studentCode: string;
    fullName: string;
    groupId?: string | null;
    pin?: string | null;
  }): Promise<{ id: string; student_code: string; full_name: string }> {
    const client = requireClient();
    const { data, error } = await client.rpc('admin_create_student_profile', {
      p_student_code: normalizeStudentCodeInput(input.studentCode),
      p_full_name: input.fullName.trim(),
      p_group_id: input.groupId ?? null,
      p_pin: input.pin?.trim() || null,
    });
    if (error) {
      if (error.code === '42883' || error.code === 'PGRST202') {
        throw new Error('STUDENT_PROFILES_MIGRATION_REQUIRED');
      }
      throw new Error(error.message);
    }
    return data as { id: string; student_code: string; full_name: string };
  },

  async adminResetStudentPin(
    studentId: string,
    newPin?: string | null
  ): Promise<{ has_pin: boolean }> {
    const client = requireClient();
    const { data, error } = await client.rpc('admin_reset_student_pin', {
      p_student_id: studentId,
      p_new_pin: newPin?.trim() || null,
    });
    if (error) throw new Error(error.message);
    return { has_pin: Boolean((data as { has_pin?: boolean } | null)?.has_pin) };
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
    const client = requireClient();
    const { error } = await client.rpc('admin_update_student_profile', {
      p_student_id: studentId,
      p_full_name: updates.fullName?.trim() || null,
      p_group_id: updates.groupId ?? null,
      p_clear_group: Boolean(updates.clearGroup),
      p_is_active: typeof updates.isActive === 'boolean' ? updates.isActive : null,
      p_source: updates.source ?? null,
    });
    if (error) throw new Error(error.message);
  },

  async adminDeleteStudentProfile(studentId: string): Promise<void> {
    const client = requireClient();
    const { error } = await client.rpc('admin_delete_student_profile', {
      p_student_id: studentId,
    });
    if (error) throw new Error(error.message);
  },
};

const LOCAL_REMINDERS_KEY = 'cspu_finals_calendar_reminders_v1';
const LOCAL_SNOWFALL_KEY = 'cspu_finals_snowfall_enabled_v1';
const SNOWFALL_EVENT_NAME = 'cspu:snowfall-change';
const LOCAL_SNOW_CAPS_KEY = 'cspu_finals_snow_caps_enabled_v1';
const SNOW_CAPS_EVENT_NAME = 'cspu:snow-caps-change';
const LOCAL_ANNOUNCEMENT_KEY = 'cspu_finals_announcement_v1';
const ANNOUNCEMENT_EVENT_NAME = 'cspu:announcement-change';
const LOCAL_APPEARANCE_KEY = 'cspu_finals_site_appearance_v1';
const APPEARANCE_EVENT_NAME = 'cspu:site-appearance-change';
const LOCAL_PRACTICE_RUNS_KEY = 'cspu_finals_open_practice_runs_v1';
const LOCAL_ROSTER_KEY = 'cspu_finals_group_roster_v1';
const LOCAL_DISCORD_KEY = 'cspu_finals_discord_integration_v1';
const LOCAL_CERTIFICATES_KEY = 'cspu_finals_issued_certificates_v1';

function loadLocalCertificates(): IssuedCertificate[] {
  try {
    const raw = localStorage.getItem(LOCAL_CERTIFICATES_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as IssuedCertificate[]) : [];
  } catch {
    return [];
  }
}

function saveLocalCertificates(items: IssuedCertificate[]): void {
  try {
    localStorage.setItem(LOCAL_CERTIFICATES_KEY, JSON.stringify(items.slice(0, 500)));
  } catch {
    // ignore storage errors
  }
}

function upsertLocalCertificates(
  batch: Array<Omit<IssueCertificateInput, 'source_ref'> & { source_ref: string | null }>,
  nowIso: string
): IssuedCertificate[] {
  const existing = loadLocalCertificates();
  const bySerial = new Map(existing.map((c) => [c.serial.toUpperCase(), c]));
  const updatedRows: IssuedCertificate[] = [];

  for (const row of batch) {
    const prev = bySerial.get(row.serial.toUpperCase());
    const next: IssuedCertificate = {
      id: prev?.id ?? `local-cert-${row.serial}-${Date.now()}`,
      ...row,
      status: 'valid',
      revoked_reason: null,
      revoked_at: null,
      created_at: prev?.created_at ?? nowIso,
    };
    bySerial.set(row.serial.toUpperCase(), next);
    updatedRows.push(next);
  }

  const merged = Array.from(bySerial.values()).sort((a, b) =>
    b.created_at.localeCompare(a.created_at)
  );
  saveLocalCertificates(merged);
  return updatedRows;
}

function readLocalDiscordConfig(): DiscordIntegrationConfig {
  try {
    const raw = localStorage.getItem(LOCAL_DISCORD_KEY);
    if (!raw) return { ...DEFAULT_DISCORD_CONFIG };
    return normalizeDiscordConfig(JSON.parse(raw));
  } catch {
    return { ...DEFAULT_DISCORD_CONFIG };
  }
}

function writeLocalDiscordConfig(config: DiscordIntegrationConfig): void {
  try {
    localStorage.setItem(LOCAL_DISCORD_KEY, JSON.stringify(config));
  } catch {
    // ignore storage errors
  }
}

function readLocalAnnouncement(): AnnouncementBannerConfig {
  try {
    const raw = localStorage.getItem(LOCAL_ANNOUNCEMENT_KEY);
    if (!raw) return { ...DEFAULT_ANNOUNCEMENT_BANNER };
    return normalizeAnnouncementBanner(JSON.parse(raw));
  } catch {
    return { ...DEFAULT_ANNOUNCEMENT_BANNER };
  }
}

function writeLocalAnnouncement(config: AnnouncementBannerConfig): void {
  try {
    localStorage.setItem(LOCAL_ANNOUNCEMENT_KEY, JSON.stringify(config));
  } catch {
    // ignore storage errors
  }
}

function emitAnnouncementEvent(config: AnnouncementBannerConfig): void {
  try {
    window.dispatchEvent(
      new CustomEvent<AnnouncementBannerConfig>(ANNOUNCEMENT_EVENT_NAME, { detail: config })
    );
  } catch {
    // ignore
  }
}

function readLocalAppearance(): SiteAppearanceConfig {
  try {
    const raw = localStorage.getItem(LOCAL_APPEARANCE_KEY);
    if (!raw) return { ...DEFAULT_SITE_APPEARANCE };
    return normalizeSiteAppearance(JSON.parse(raw));
  } catch {
    return { ...DEFAULT_SITE_APPEARANCE };
  }
}

function writeLocalAppearance(config: SiteAppearanceConfig): void {
  try {
    localStorage.setItem(LOCAL_APPEARANCE_KEY, JSON.stringify(config));
  } catch {
    // ignore storage errors
  }
}

function emitAppearanceEvent(config: SiteAppearanceConfig): void {
  try {
    window.dispatchEvent(
      new CustomEvent<SiteAppearanceConfig>(APPEARANCE_EVENT_NAME, { detail: config })
    );
  } catch {
    // ignore
  }
}

function loadLocalPracticeRuns(): OpenPracticeRun[] {
  try {
    const raw = localStorage.getItem(LOCAL_PRACTICE_RUNS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as OpenPracticeRun[]) : [];
  } catch {
    return [];
  }
}

function saveLocalPracticeRuns(items: OpenPracticeRun[]): void {
  try {
    localStorage.setItem(LOCAL_PRACTICE_RUNS_KEY, JSON.stringify(items.slice(0, 500)));
  } catch {
    // ignore
  }
}

function appendLocalPracticeRun(entry: OpenPracticeRun): void {
  const existing = loadLocalPracticeRuns();
  saveLocalPracticeRuns([entry, ...existing]);
}

function loadLocalRosterMap(): Record<string, GroupRosterStudent[]> {
  try {
    const raw = localStorage.getItem(LOCAL_ROSTER_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, GroupRosterStudent[]>) : {};
  } catch {
    return {};
  }
}

function saveLocalRosterMap(map: Record<string, GroupRosterStudent[]>): void {
  try {
    localStorage.setItem(LOCAL_ROSTER_KEY, JSON.stringify(map));
  } catch {
    // ignore
  }
}

function readLocalSnowfall(): boolean {
  try {
    const raw = localStorage.getItem(LOCAL_SNOWFALL_KEY);
    if (raw === '0') return false;
    return true;
  } catch {
    return true;
  }
}

function writeLocalSnowfall(enabled: boolean): void {
  try {
    localStorage.setItem(LOCAL_SNOWFALL_KEY, enabled ? '1' : '0');
  } catch {
    // ignore storage quota errors
  }
}

function emitSnowfallEvent(enabled: boolean): void {
  try {
    window.dispatchEvent(new CustomEvent<boolean>(SNOWFALL_EVENT_NAME, { detail: enabled }));
  } catch {
    // ignore
  }
}

function readLocalSnowCaps(): boolean {
  try {
    const raw = localStorage.getItem(LOCAL_SNOW_CAPS_KEY);
    if (raw === '0') return false;
    return true;
  } catch {
    return true;
  }
}

function writeLocalSnowCaps(enabled: boolean): void {
  try {
    localStorage.setItem(LOCAL_SNOW_CAPS_KEY, enabled ? '1' : '0');
  } catch {
    // ignore storage quota errors
  }
}

function emitSnowCapsEvent(enabled: boolean): void {
  try {
    window.dispatchEvent(new CustomEvent<boolean>(SNOW_CAPS_EVENT_NAME, { detail: enabled }));
  } catch {
    // ignore
  }
}

function loadLocalReminders(): CalendarReminder[] {
  try {
    const raw = localStorage.getItem(LOCAL_REMINDERS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as CalendarReminder[]) : [];
  } catch {
    return [];
  }
}

function saveLocalReminders(items: CalendarReminder[]): void {
  try {
    localStorage.setItem(LOCAL_REMINDERS_KEY, JSON.stringify(items));
  } catch {
    // ignore storage quota errors
  }
}
