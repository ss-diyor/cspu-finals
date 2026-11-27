import type {
  AdminSessionMonitorData,
  AdminUser,
  GenerateOtpInput,
  Group,
  JoinSessionResult,
  OtpCode,
  PublicQuizPracticeBundle,
  PublicQuizSummary,
  Question,
  QuestionDraft,
  QuestionSelectionMode,
  Quiz,
  QuizSession,
  SessionMode,
  SessionStatistics,
  StudentSessionState,
} from '../types/quiz';
import { isSupabaseConfigured } from '../lib/supabase';
import { supabaseService } from './supabaseService';
import { demoService } from './demoService';

export interface QuizService {
  readonly isDemo: boolean;

  // Admin Auth
  getAdminUser(): Promise<AdminUser | null>;
  signInAdmin(email: string, password: string): Promise<AdminUser>;
  signOutAdmin(): Promise<void>;
  onAuthChange(cb: (user: AdminUser | null) => void): () => void;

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
}

export const quizService: QuizService = isSupabaseConfigured ? supabaseService : demoService;
