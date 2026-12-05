import React, { useEffect, useRef, useState } from 'react';
import { useI18n } from '../i18n';
import type { JoinSessionResult, PublicQuizSummary } from '../types/quiz';
import { normalizeOtpInput } from '../lib/format';
import {
  getRateLimitCooldownSec,
  parseRateLimitSeconds,
  recordRateLimitFailure,
  resetRateLimitGuard,
  setRateLimitCooldown,
} from '../lib/rateLimit';
import { quizService } from '../services/quizService';
import { BrandLoader } from '../components/BrandLoader';
import { BrandLogo } from '../components/BrandLogo';
import { DeviceDiagnosticsModal } from '../components/DeviceDiagnosticsModal';
import { LiveAvatar, LiveOptionShape } from '../components/live/LiveAvatars';

interface JoinPageProps {
  savedSession: JoinSessionResult | null;
  onResumeSaved: () => void;
  onClearSaved: () => void;
  onJoined: (result: JoinSessionResult) => void;
  onOpenPracticeQuiz: (quizId: string) => void;
  onOpenAllPractice: () => void;
  onOpenLiveArena: (pin?: string) => void;
  onOpenContact: () => void;
}

type DockTab = 'otp' | 'pin' | 'open';
type StageTab = 'exam' | 'arena' | 'practice';
type WorkflowRole = 'student' | 'teacher';

const SAVED_LIVE_AVATAR_KEY = 'cspu_finals_live_avatar';
const PICKER_AVATARS = [6, 0, 2, 8, 14];

const ARENA_DEMO_PLAYERS = [
  { name: 'Sabrina', avatar: 6, avBg: '#34157A', bodyBg: '#4B21AD' },
  { name: 'Xushnud', avatar: 2, avBg: '#14399E', bodyBg: '#2252D6' },
  { name: 'Shodiyona', avatar: 0, avBg: '#0C6A48', bodyBg: '#149063' },
  { name: 'Vazira', avatar: 8, avBg: '#8E1559', bodyBg: '#BE2179' },
  { name: 'Batirali', avatar: 14, avBg: '#085E69', bodyBg: '#0D8291' },
];

const ARENA_DEMO_TILES = [
  { id: 'A', label: 'HTML5 Canvas', bgClass: 'buzz-c0', ok: false, shapeIdx: 0 },
  { id: 'B', label: 'Supabase Realtime', bgClass: 'buzz-c1', ok: true, shapeIdx: 1 },
  { id: 'C', label: 'Static JSON', bgClass: 'buzz-c2', ok: false, shapeIdx: 2 },
  { id: 'D', label: 'Local Cookie', bgClass: 'buzz-c3', ok: false, shapeIdx: 3 },
];

function readSavedLiveAvatar(): number {
  try {
    const raw = localStorage.getItem(SAVED_LIVE_AVATAR_KEY);
    if (raw !== null) {
      const n = Number(raw);
      if (Number.isInteger(n) && n >= 0 && n < 20) return n;
    }
  } catch {
    // ignore
  }
  return 6;
}

export const JoinPage: React.FC<JoinPageProps> = ({
  savedSession,
  onResumeSaved,
  onClearSaved,
  onJoined,
  onOpenPracticeQuiz,
  onOpenAllPractice,
  onOpenLiveArena,
  onOpenContact,
}) => {
  const { t, errorText } = useI18n();

  // Real OTP Join State
  const [otpCode, setOtpCode] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [studentId, setStudentId] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [cooldownSec, setCooldownSec] = useState(() => getRateLimitCooldownSec('otp_join'));

  // Quick Dock State
  const [dockTab, setDockTab] = useState<DockTab>('otp');
  const [livePin, setLivePin] = useState('');
  const [selectedAvatar, setSelectedAvatar] = useState<number>(readSavedLiveAvatar);
  const dockRef = useRef<HTMLDivElement | null>(null);
  const otpInputRef = useRef<HTMLInputElement | null>(null);
  const showcaseRef = useRef<HTMLElement | null>(null);

  // Real Open Practice Quizzes
  const [publicQuizzes, setPublicQuizzes] = useState<PublicQuizSummary[]>([]);
  const [publicLoading, setPublicLoading] = useState(true);

  // Interactive Showcase State
  const [stageTab, setStageTab] = useState<StageTab>('exam');
  const [mockChoice, setMockChoice] = useState<number | null>(null);
  const [mockTimer, setMockTimer] = useState(24);
  const [arenaTapResult, setArenaTapResult] = useState<'idle' | 'ok' | 'no'>('idle');
  const [workflowRole, setWorkflowRole] = useState<WorkflowRole>('student');
  const [diagOpen, setDiagOpen] = useState(false);

  useEffect(() => {
    if (cooldownSec <= 0) return;
    const tid = window.setInterval(() => {
      setCooldownSec(getRateLimitCooldownSec('otp_join'));
    }, 500);
    return () => window.clearInterval(tid);
  }, [cooldownSec]);

  useEffect(() => {
    let active = true;
    void quizService
      .listPublicQuizzes()
      .then((list) => {
        if (active) setPublicQuizzes(list);
      })
      .catch(() => {
        // Non-blocking on home page if public quizzes table is unavailable
      })
      .finally(() => {
        if (active) setPublicLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    const tid = window.setInterval(() => {
      setMockTimer((prev) => (prev > 1 ? prev - 1 : 30));
    }, 1000);
    return () => window.clearInterval(tid);
  }, []);

  const handleSelectAvatar = (av: number) => {
    setSelectedAvatar(av);
    try {
      localStorage.setItem(SAVED_LIVE_AVATAR_KEY, String(av));
    } catch {
      // ignore storage quota errors
    }
  };

  const handleOtpSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const rem = getRateLimitCooldownSec('otp_join');
    if (rem > 0) {
      setCooldownSec(rem);
      setError(t.errors.RATE_LIMITED_SEC.replace('{sec}', String(rem)));
      return;
    }
    setError(null);
    setLoading(true);
    try {
      const joined = await quizService.joinWithOtp(otpCode, displayName, studentId);
      resetRateLimitGuard('otp_join');
      setCooldownSec(0);
      onJoined(joined);
    } catch (err) {
      const serverRl = parseRateLimitSeconds(err);
      if (serverRl) {
        setRateLimitCooldown('otp_join', serverRl);
        setCooldownSec(serverRl);
      } else {
        const msg = err instanceof Error ? err.message : '';
        if (
          msg.includes('INVALID_OTP') ||
          msg.includes('OTP_INACTIVE') ||
          msg.includes('OTP_EXPIRED') ||
          msg.includes('OTP_EXHAUSTED')
        ) {
          const { cooldownSec: nextCd } = recordRateLimitFailure('otp_join');
          if (nextCd > 0) setCooldownSec(nextCd);
        }
      }
      setError(errorText(err));
    } finally {
      setLoading(false);
    }
  };

  const handleLivePinSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanPin = livePin.replace(/[^0-9]/g, '').slice(0, 6);
    onOpenLiveArena(cleanPin.length > 0 ? cleanPin : undefined);
  };

  const focusOtpDock = () => {
    setDockTab('otp');
    dockRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    window.setTimeout(() => otpInputRef.current?.focus(), 260);
  };

  const jumpToStage = (target: StageTab) => {
    setStageTab(target);
    showcaseRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const mockOptions = [
    { letter: 'A', label: t.home.mockOptA, correct: false },
    { letter: 'B', label: t.home.mockOptB, correct: true },
    { letter: 'C', label: t.home.mockOptC, correct: false },
    { letter: 'D', label: t.home.mockOptD, correct: false },
  ];

  const workflowSteps =
    workflowRole === 'student'
      ? [
          { num: '01', title: t.home.st1Title, desc: t.home.st1Desc },
          { num: '02', title: t.home.st2Title, desc: t.home.st2Desc },
          { num: '03', title: t.home.st3Title, desc: t.home.st3Desc },
        ]
      : [
          { num: '01', title: t.home.tr1Title, desc: t.home.tr1Desc },
          { num: '02', title: t.home.tr2Title, desc: t.home.tr2Desc },
          { num: '03', title: t.home.tr3Title, desc: t.home.tr3Desc },
        ];

  const metrics = [
    { val: t.home.metric1Val, label: t.home.metric1Label, green: false },
    { val: t.home.metric2Val, label: t.home.metric2Label, green: false },
    { val: t.home.metric3Val, label: t.home.metric3Label, green: true },
    { val: t.home.metric4Val, label: t.home.metric4Label, green: false },
  ];

  return (
    <main className="max-w-7xl mx-auto px-3.5 sm:px-6 lg:px-8 pt-2 sm:pt-5 pb-14 sm:pb-20 space-y-8 sm:space-y-12 overflow-x-clip">
      {/* =====================================================================
          ACTIVE SAVED SESSION BANNER (1-TAP RECOVERY ON MOBILE & DESKTOP)
          ===================================================================== */}
      {savedSession && (
        <section className="sheet rounded-2xl p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div className="space-y-1 min-w-0">
            <div className="font-mono-tabular text-[11px] uppercase tracking-widest font-semibold text-[#1D3557]">
              {t.join.resumeHeading}
            </div>
            <div className="font-academic text-xl font-semibold text-[#181A1F] leading-snug">
              {savedSession.session_title}
            </div>
            <div className="text-sm text-[#4E5563]">
              {savedSession.group_name} · {savedSession.display_name}
            </div>
            <p className="text-xs text-[#767D8A]">{t.join.resumeNote}</p>
          </div>
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={onResumeSaved}
              className="btn-primary min-h-[46px] sm:min-h-0 text-sm px-5"
            >
              {t.join.resumeButton}
            </button>
            <button
              type="button"
              onClick={onClearSaved}
              className="btn-secondary min-h-[46px] sm:min-h-0 text-sm px-4"
            >
              {t.join.leaveSaved}
            </button>
          </div>
        </section>
      )}

      {/* =====================================================================
          SECTION 1: MOBILE-FIRST HERO + LIVE QUICK ACCESS DOCK
          ===================================================================== */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-5 sm:gap-7 items-stretch">
        {/* Left Editorial Masthead */}
        <article className="lg:col-span-7 sheet rounded-2xl sm:rounded-3xl p-5 sm:p-8 lg:p-10 flex flex-col justify-between gap-6">
          <div className="space-y-4">
            <span className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-[#E7EEF6] text-[#1D3557] font-mono-tabular text-[10.5px] sm:text-[11px] font-semibold uppercase tracking-wider">
              <span className="w-2 h-2 rounded-full bg-[#17A673] contact-status-dot shrink-0" />
              <span className="truncate">{t.home.eyebrow}</span>
            </span>

            <h1 className="font-academic text-3xl sm:text-5xl font-bold text-[#181A1F] leading-[1.1]">
              {t.home.heroTitleBefore}
              <em className="italic font-semibold text-[#1D3557]">{t.home.heroTitleEm}</em>
              {t.home.heroTitleAfter}
            </h1>

            <p className="text-sm sm:text-base text-[#4E5563] leading-relaxed max-w-xl">
              {t.home.heroLead}
            </p>

            {/* Primary CTA row: compact 2-col row on phones so Quick Access Dock fits above the fold */}
            <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2 sm:gap-2.5 pt-1">
              <button
                type="button"
                onClick={focusOtpDock}
                className="btn-primary min-h-[46px] sm:min-h-[44px] w-full sm:w-auto text-xs sm:text-sm px-3.5 sm:px-5"
              >
                {t.home.ctaOtp}
              </button>
              <button
                type="button"
                onClick={() => onOpenLiveArena()}
                className="btn-secondary min-h-[46px] sm:min-h-[44px] w-full sm:w-auto text-xs sm:text-sm px-3.5 sm:px-5"
              >
                {t.home.ctaArena}
              </button>
              <button
                type="button"
                onClick={() => jumpToStage('practice')}
                className="btn-ghost col-span-2 sm:col-span-1 min-h-[40px] sm:min-h-[44px] w-full sm:w-auto text-xs sm:text-sm"
              >
                {t.home.ctaPractice}
              </button>
            </div>
          </div>

          {/* Telemetry strip: visible inside hero on desktop (below dock on mobile) */}
          <div className="hidden lg:grid grid-cols-4 gap-2.5 pt-2">
            {metrics.map((m) => (
              <div key={m.label} className="rounded-xl bg-[#F2F0EA] p-3.5 space-y-1">
                <div
                  className={`font-mono-tabular text-xl font-bold leading-none ${
                    m.green ? 'text-[#1F6B48]' : 'text-[#1D3557]'
                  }`}
                >
                  {m.val}
                </div>
                <div className="text-[11.5px] text-[#4E5563] leading-snug">{m.label}</div>
              </div>
            ))}
          </div>
        </article>

        {/* Right Interactive Quick Access Dock (100% Real App Flows) */}
        <aside
          ref={dockRef}
          className="lg:col-span-5 sheet-elevated rounded-2xl sm:rounded-3xl p-5 sm:p-7 flex flex-col justify-between gap-5"
        >
          <div className="space-y-4">
            <div className="flex items-center justify-between gap-2">
              <span className="font-mono-tabular text-[11px] font-bold uppercase tracking-widest text-[#767D8A]">
                {t.home.dockEyebrow}
              </span>
              <button
                type="button"
                onClick={() => setDiagOpen(true)}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#E5F2EC] hover:bg-[#D5E2F0] text-[#1F6B48] font-mono-tabular text-[11px] font-semibold cursor-pointer transition-colors"
              >
                <span className="w-1.5 h-1.5 rounded-full bg-[#17A673] shrink-0" />
                <span>{t.diag.openBtn}</span>
              </button>
            </div>

            {/* 3-Tab Segmented Control (44px touch targets for mobile thumbs) */}
            <div
              role="tablist"
              className="grid grid-cols-3 gap-1 bg-[#EFEDE6] p-1 rounded-xl"
            >
              {(
                [
                  { id: 'otp', label: t.home.dockTabOtp },
                  { id: 'pin', label: t.home.dockTabPin },
                  { id: 'open', label: t.home.dockTabOpen },
                ] as Array<{ id: DockTab; label: string }>
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={dockTab === tab.id}
                  onClick={() => setDockTab(tab.id)}
                  className={`min-h-[42px] px-2 py-2 rounded-lg text-xs sm:text-[13px] font-semibold cursor-pointer transition-colors ${
                    dockTab === tab.id
                      ? 'bg-[#FFFFFF] text-[#181A1F]'
                      : 'bg-transparent text-[#4E5563] hover:text-[#181A1F]'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            {/* TAB 1: REAL OTP EXAM JOIN FORM */}
            {dockTab === 'otp' && (
              <form onSubmit={handleOtpSubmit} className="space-y-3.5">
                <div>
                  <label
                    htmlFor="otp-code"
                    className="block text-[11px] font-semibold uppercase tracking-wider text-[#4E5563] mb-1.5"
                  >
                    {t.join.otpLabel}
                  </label>
                  <input
                    ref={otpInputRef}
                    id="otp-code"
                    type="text"
                    autoComplete="one-time-code"
                    autoCapitalize="characters"
                    autoCorrect="off"
                    spellCheck={false}
                    required
                    value={otpCode}
                    onChange={(e) => setOtpCode(normalizeOtpInput(e.target.value))}
                    placeholder={t.join.otpPlaceholder}
                    className="field-input font-mono-tabular text-lg font-semibold tracking-widest uppercase min-h-[48px]"
                  />
                </div>

                {quizService.isDemo && (
                  <div className="flex flex-wrap items-center gap-1.5 text-xs text-[#767D8A]">
                    <span>{t.join.demoHintTitle}:</span>
                    <button
                      type="button"
                      onClick={() => {
                        setOtpCode('SYNC-2026');
                        if (!displayName) setDisplayName('Alimov Bekzod');
                      }}
                      className="font-mono-tabular font-semibold px-2.5 py-1 rounded-md bg-[#E7EEF6] text-[#1D3557] cursor-pointer"
                    >
                      SYNC-2026
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setOtpCode('SELF-2026');
                        if (!displayName) setDisplayName('Alimov Bekzod');
                      }}
                      className="font-mono-tabular font-semibold px-2.5 py-1 rounded-md bg-[#E7EEF6] text-[#1D3557] cursor-pointer"
                    >
                      SELF-2026
                    </button>
                  </div>
                )}

                <div>
                  <label
                    htmlFor="display-name"
                    className="block text-[11px] font-semibold uppercase tracking-wider text-[#4E5563] mb-1.5"
                  >
                    {t.join.nameLabel}
                  </label>
                  <input
                    id="display-name"
                    type="text"
                    required
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    placeholder={t.join.namePlaceholder}
                    className="field-input min-h-[46px]"
                  />
                </div>

                <div>
                  <label
                    htmlFor="student-id"
                    className="block text-[11px] font-semibold uppercase tracking-wider text-[#4E5563] mb-1.5"
                  >
                    {t.join.studentIdLabel}{' '}
                    <span className="normal-case font-normal text-[#767D8A]">
                      ({t.app.optional})
                    </span>
                  </label>
                  <input
                    id="student-id"
                    type="text"
                    value={studentId}
                    onChange={(e) => setStudentId(e.target.value)}
                    placeholder={t.join.studentIdPlaceholder}
                    className="field-input min-h-[46px]"
                  />
                </div>

                {error && (
                  <div
                    role="alert"
                    className="rounded-xl bg-[#F8E8E8] text-[#9E2A2B] px-3.5 py-3 text-xs sm:text-sm font-medium"
                  >
                    {error}
                  </div>
                )}

                <button
                  type="submit"
                  disabled={loading || cooldownSec > 0}
                  className="btn-primary w-full min-h-[48px] text-sm font-semibold"
                >
                  {loading
                    ? t.join.joining
                    : cooldownSec > 0
                      ? `${t.join.submit} (${cooldownSec} ${t.app.secondsShort})`
                      : t.join.submit}
                </button>
              </form>
            )}

            {/* TAB 2: REAL LIVE ARENA PIN + 2.5D AVATAR PRE-PICKER */}
            {dockTab === 'pin' && (
              <form onSubmit={handleLivePinSubmit} className="space-y-4">
                <div>
                  <label
                    htmlFor="quick-live-pin"
                    className="block text-[11px] font-semibold uppercase tracking-wider text-[#4E5563] mb-1.5"
                  >
                    {t.home.livePinLabel}
                  </label>
                  <input
                    id="quick-live-pin"
                    type="text"
                    inputMode="numeric"
                    pattern="[0-9]*"
                    maxLength={6}
                    value={livePin}
                    onChange={(e) => setLivePin(e.target.value.replace(/[^0-9]/g, '').slice(0, 6))}
                    placeholder={t.home.livePinPlaceholder}
                    className="field-input font-mono-tabular text-2xl font-bold text-center tracking-[0.28em] min-h-[54px]"
                  />
                </div>

                <div>
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-[#4E5563] mb-2">
                    {t.home.liveAvatarPickLabel}
                  </div>
                  <div className="flex items-center justify-between gap-1.5 rounded-xl bg-[#F2F0EA] px-2.5 py-2.5">
                    {PICKER_AVATARS.map((av) => (
                      <button
                        key={av}
                        type="button"
                        onClick={() => handleSelectAvatar(av)}
                        aria-label={`Avatar ${av}`}
                        className={`p-1 rounded-full cursor-pointer transition-transform ${
                          selectedAvatar === av
                            ? 'bg-[#1D3557] scale-105'
                            : 'bg-transparent hover:scale-105'
                        }`}
                      >
                        <LiveAvatar avatar={av} className="w-10 h-10" />
                      </button>
                    ))}
                  </div>
                </div>

                <div className="space-y-2 pt-1">
                  <button
                    type="submit"
                    className="btn-primary w-full min-h-[48px] text-sm font-semibold"
                  >
                    {t.home.liveJoinCta}
                  </button>
                  <button
                    type="button"
                    onClick={() => onOpenLiveArena()}
                    className="btn-ghost w-full min-h-[42px] text-xs"
                  >
                    {t.home.liveOpenDirect}
                  </button>
                </div>
              </form>
            )}

            {/* TAB 3: REAL OPEN PRACTICE SUBJECTS */}
            {dockTab === 'open' && (
              <div className="space-y-2.5">
                {publicLoading ? (
                  <div className="py-8">
                    <BrandLoader size="sm" />
                  </div>
                ) : publicQuizzes.length === 0 ? (
                  <div className="rounded-xl bg-[#F2F0EA] p-4 space-y-1">
                    <div className="font-academic text-base font-semibold text-[#181A1F]">
                      {t.practice.emptyTitle}
                    </div>
                    <p className="text-xs text-[#4E5563] leading-relaxed">{t.practice.emptyDesc}</p>
                  </div>
                ) : (
                  publicQuizzes.slice(0, 3).map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => onOpenPracticeQuiz(item.id)}
                      className="w-full text-left rounded-xl bg-[#F2F0EA] hover:bg-[#E5E2D9] px-4 py-3.5 min-h-[60px] flex items-center justify-between gap-3 cursor-pointer transition-colors"
                    >
                      <div className="min-w-0">
                        <div className="text-sm font-semibold text-[#181A1F] truncate">
                          {item.title}
                        </div>
                        <div className="font-mono-tabular text-[11.5px] text-[#767D8A] mt-0.5">
                          {item.question_count} {t.admin.questionsHeading.toLowerCase()}
                          {item.subject ? ` · ${item.subject}` : ''}
                        </div>
                      </div>
                      <span className="px-2.5 py-1 rounded-md bg-[#E7EEF6] text-[#1D3557] text-[11px] font-semibold shrink-0">
                        {t.app.open}
                      </span>
                    </button>
                  ))
                )}

                <p className="text-xs text-[#767D8A] px-1 pt-0.5">{t.home.openDockNote}</p>

                <button
                  type="button"
                  onClick={onOpenAllPractice}
                  className="btn-secondary w-full min-h-[46px] text-sm font-semibold"
                >
                  {t.home.openDockAllBtn}
                  {publicQuizzes.length > 0 ? ` (${publicQuizzes.length})` : ''}
                </button>
              </div>
            )}
          </div>
        </aside>
      </section>

      {/* Mobile & Tablet 2x2 Telemetry Strip (placed below Quick Dock so mobile forms are above the fold) */}
      <section className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 lg:hidden">
        {metrics.map((m) => (
          <div key={m.label} className="sheet rounded-2xl p-4 space-y-1">
            <div
              className={`font-mono-tabular text-xl font-bold leading-none ${
                m.green ? 'text-[#1F6B48]' : 'text-[#1D3557]'
              }`}
            >
              {m.val}
            </div>
            <div className="text-xs text-[#4E5563] leading-snug">{m.label}</div>
          </div>
        ))}
      </section>

      {/* =====================================================================
          SECTION 2: INTERACTIVE 3-MODE SHOWCASE STAGE
          ===================================================================== */}
      <section ref={showcaseRef} className="space-y-4 sm:space-y-5">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-3">
          <div className="space-y-2">
            <span className="inline-block px-3 py-1 rounded-full bg-[#E7EEF6] text-[#1D3557] font-mono-tabular text-[11px] font-bold uppercase tracking-wider">
              {t.home.stageEyebrow}
            </span>
            <h2 className="font-academic text-2xl sm:text-4xl font-bold text-[#181A1F] leading-tight">
              {t.home.stageTitle}
            </h2>
          </div>
          <p className="text-sm text-[#4E5563] max-w-lg leading-relaxed">{t.home.stageDesc}</p>
        </div>

        <div className="sheet rounded-2xl sm:rounded-3xl p-4 sm:p-7 lg:p-8 space-y-5 sm:space-y-6">
          {/* Swipeable pill tabs on narrow mobile screens */}
          <div
            role="tablist"
            className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-0.5"
          >
            {(
              [
                { id: 'exam', num: '01', label: t.home.stageTabExam },
                { id: 'arena', num: '02', label: t.home.stageTabArena },
                { id: 'practice', num: '03', label: t.home.stageTabPractice },
              ] as Array<{ id: StageTab; num: string; label: string }>
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={stageTab === tab.id}
                onClick={() => setStageTab(tab.id)}
                className={`shrink-0 min-h-[44px] inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs sm:text-sm font-semibold cursor-pointer transition-colors ${
                  stageTab === tab.id
                    ? 'bg-[#1D3557] text-[#FFFFFF]'
                    : 'bg-[#EFEDE6] text-[#4E5563] hover:text-[#181A1F]'
                }`}
              >
                <span className="font-mono-tabular text-[11px] opacity-80">{tab.num}</span>
                <span>{tab.label}</span>
              </button>
            ))}
          </div>

          {/* STAGE 01: INTERACTIVE SAMPLE EXAM */}
          {stageTab === 'exam' && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 sm:gap-5 items-start">
              <div className="lg:col-span-8 rounded-2xl bg-[#F2F0EA] p-4 sm:p-6 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="px-2.5 py-1 rounded-md bg-[#E7EEF6] text-[#1D3557] font-mono-tabular text-[11px] font-semibold">
                    {t.home.mockExamTag}
                  </span>
                  <span className="px-3 py-1 rounded-lg bg-[#1D3557] text-[#FFFFFF] font-mono-tabular text-xs font-semibold">
                    00:{String(mockTimer).padStart(2, '0')}
                  </span>
                </div>

                <h3 className="font-academic text-lg sm:text-xl font-semibold text-[#181A1F] leading-snug">
                  {t.home.mockQuestion}
                </h3>

                <div className="space-y-2.5">
                  {mockOptions.map((opt, idx) => {
                    const isPicked = mockChoice === idx;
                    const revealCorrect = mockChoice !== null && opt.correct;
                    const revealWrong = isPicked && !opt.correct;
                    const rowTone = revealCorrect
                      ? 'bg-[#E5F2EC] text-[#1F6B48] font-semibold'
                      : revealWrong
                        ? 'bg-[#F8E8E8] text-[#9E2A2B] font-semibold'
                        : 'bg-[#FFFFFF] text-[#181A1F] hover:bg-[#E5E2D9]';
                    const badgeTone = revealCorrect
                      ? 'bg-[#1F6B48] text-[#FFFFFF]'
                      : revealWrong
                        ? 'bg-[#9E2A2B] text-[#FFFFFF]'
                        : 'bg-[#EFEDE6] text-[#181A1F]';

                    return (
                      <button
                        key={opt.letter}
                        type="button"
                        onClick={() => setMockChoice(idx)}
                        className={`w-full text-left rounded-xl px-3.5 sm:px-4 py-3 min-h-[48px] flex items-center gap-3 text-xs sm:text-sm cursor-pointer transition-colors ${rowTone}`}
                      >
                        <span
                          className={`w-7 h-7 rounded-lg font-mono-tabular text-xs font-bold flex items-center justify-center shrink-0 ${badgeTone}`}
                        >
                          {opt.letter}
                        </span>
                        <span className="leading-snug">{opt.label}</span>
                      </button>
                    );
                  })}
                </div>

                {mockChoice !== null && (
                  <div className="rounded-xl bg-[#FFFFFF] px-4 py-3 text-xs sm:text-sm text-[#4E5563] leading-relaxed">
                    {mockOptions[mockChoice].correct
                      ? t.home.mockExplainOk
                      : t.home.mockExplainWrong}
                  </div>
                )}
              </div>

              <div className="lg:col-span-4 rounded-2xl bg-[#F2F0EA] p-4 sm:p-5 space-y-4">
                <div>
                  <div className="font-mono-tabular text-[11px] font-bold uppercase tracking-widest text-[#767D8A]">
                    {t.home.mapHeading}
                  </div>
                  <p className="text-xs text-[#4E5563] mt-1">{t.home.mapSub}</p>
                </div>

                <div className="grid grid-cols-5 gap-1.5 font-mono-tabular">
                  {Array.from({ length: 20 }, (_, i) => {
                    const num = i + 1;
                    const tone =
                      num < 4
                        ? 'bg-[#E5F2EC] text-[#1F6B48]'
                        : num === 4
                          ? 'bg-[#1D3557] text-[#FFFFFF]'
                          : 'bg-[#FFFFFF] text-[#4E5563]';
                    return (
                      <span
                        key={num}
                        className={`aspect-square rounded-lg text-xs font-semibold flex items-center justify-center ${tone}`}
                      >
                        {num}
                      </span>
                    );
                  })}
                </div>

                <div className="rounded-xl bg-[#FFFFFF] p-3.5 space-y-1">
                  <div className="font-mono-tabular text-[10.5px] font-bold uppercase tracking-wider text-[#767D8A]">
                    {t.home.sessionMetaTitle}
                  </div>
                  <div className="text-sm font-semibold text-[#181A1F]">{t.home.sessionMetaSub}</div>
                  <div className="text-xs text-[#767D8A]">{t.home.sessionMetaInfo}</div>
                </div>
              </div>
            </div>
          )}

          {/* STAGE 02: LIVE ARENA PROJECTOR & TACTILE 3D BUZZ TILES */}
          {stageTab === 'arena' && (
            <div className="home-stage-navy rounded-2xl p-5 sm:p-7 lg:p-8 grid grid-cols-1 lg:grid-cols-12 gap-6 items-center">
              <div className="lg:col-span-7 space-y-4">
                <span className="inline-block px-3 py-1 rounded-md bg-white/15 text-white font-mono-tabular text-[11px] font-semibold">
                  {t.home.arenaPill}
                </span>
                <h3 className="font-academic text-2xl sm:text-3xl font-bold text-white leading-tight">
                  {t.home.arenaTitle}
                </h3>
                <p className="text-xs sm:text-sm text-white/80 leading-relaxed">
                  {t.home.arenaDesc}
                </p>

                {/* Real Sculpted 2.5D Blinking Characters */}
                <div className="flex flex-wrap gap-2 pt-1">
                  {ARENA_DEMO_PLAYERS.map((player) => (
                    <div
                      key={player.name}
                      className="inline-flex items-center rounded-xl overflow-hidden"
                    >
                      <span
                        className="px-2 py-1.5 flex items-center justify-center"
                        style={{ backgroundColor: player.avBg }}
                      >
                        <LiveAvatar avatar={player.avatar} className="w-7 h-7" />
                      </span>
                      <span
                        className="px-3 py-1.5 text-xs font-bold text-white"
                        style={{ backgroundColor: player.bodyBg }}
                      >
                        {player.name}
                      </span>
                    </div>
                  ))}
                </div>

                <div className="pt-1">
                  <button
                    type="button"
                    onClick={() => onOpenLiveArena()}
                    className="px-5 py-2.5 min-h-[44px] rounded-xl bg-white text-[#181A1F] text-sm font-semibold cursor-pointer hover:opacity-90 transition-opacity"
                  >
                    {t.home.ctaArena}
                  </button>
                </div>
              </div>

              <div className="lg:col-span-5 space-y-3">
                <div className="font-mono-tabular text-[11px] font-semibold uppercase tracking-widest text-white/70">
                  {t.home.arenaTapHint}
                </div>

                <div className="grid grid-cols-2 gap-2.5">
                  {ARENA_DEMO_TILES.map((tile) => (
                    <button
                      key={tile.id}
                      type="button"
                      onClick={() => setArenaTapResult(tile.ok ? 'ok' : 'no')}
                      className={`buzz-tile ${tile.bgClass} rounded-xl px-3.5 py-4 min-h-[64px] flex items-center gap-2.5 text-left text-xs sm:text-sm font-bold cursor-pointer`}
                    >
                      <LiveOptionShape index={tile.shapeIdx} className="w-5 h-5 shrink-0" />
                      <span className="leading-tight">{tile.label}</span>
                    </button>
                  ))}
                </div>

                <div className="rounded-xl bg-white/10 px-3.5 py-2.5 font-mono-tabular text-xs text-white/90 flex items-center justify-between gap-2">
                  <span>
                    {arenaTapResult === 'ok'
                      ? t.home.arenaToastOk
                      : arenaTapResult === 'no'
                        ? t.home.arenaToastNo
                        : t.home.arenaToastIdle}
                  </span>
                  <span
                    className="font-bold shrink-0"
                    style={{
                      color: arenaTapResult === 'no' ? '#F5B21B' : '#72E0B4',
                    }}
                  >
                    {arenaTapResult === 'ok' ? '+942' : arenaTapResult === 'no' ? 'NEXT' : 'LIVE'}
                  </span>
                </div>
              </div>
            </div>
          )}

          {/* STAGE 03: REAL OPEN SUBJECT PRACTICE CATALOG */}
          {stageTab === 'practice' && (
            <div className="space-y-4">
              {publicLoading ? (
                <div className="py-10">
                  <BrandLoader size="sm" />
                </div>
              ) : publicQuizzes.length === 0 ? (
                <div className="rounded-2xl bg-[#F2F0EA] p-6 sm:p-8 space-y-2">
                  <div className="font-academic text-lg font-semibold text-[#181A1F]">
                    {t.practice.emptyTitle}
                  </div>
                  <p className="text-sm text-[#4E5563] leading-relaxed">{t.practice.emptyDesc}</p>
                </div>
              ) : (
                <>
                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                    {publicQuizzes.slice(0, 6).map((item) => {
                      const vNames = Object.keys(item.variant_counts ?? {});
                      return (
                        <article
                          key={item.id}
                          className="rounded-2xl bg-[#F2F0EA] p-5 flex flex-col justify-between gap-4"
                        >
                          <div className="space-y-2.5">
                            <div className="flex flex-wrap items-center justify-between gap-1.5 text-xs">
                              {item.subject ? (
                                <span className="px-2.5 py-0.5 rounded-md bg-[#E7EEF6] text-[#1D3557] font-semibold">
                                  {item.subject}
                                </span>
                              ) : (
                                <span className="px-2.5 py-0.5 rounded-md bg-[#E5F2EC] text-[#1F6B48] font-semibold">
                                  {t.practice.openBadge}
                                </span>
                              )}
                              <span className="font-mono-tabular px-2 py-0.5 rounded-md bg-[#FFFFFF] text-[#181A1F]">
                                {item.question_count} {t.admin.questionsHeading.toLowerCase()}
                              </span>
                            </div>

                            <h3 className="font-academic text-lg font-semibold text-[#181A1F] leading-snug">
                              {item.title}
                            </h3>

                            {item.description && (
                              <p className="text-xs sm:text-sm text-[#4E5563] leading-relaxed line-clamp-2">
                                {item.description}
                              </p>
                            )}

                            {vNames.length > 0 && (
                              <div className="flex flex-wrap gap-1.5 pt-0.5">
                                {vNames.map((v) => (
                                  <span
                                    key={v}
                                    className="font-mono-tabular text-[11px] px-2 py-0.5 rounded bg-[#FFFFFF] text-[#4E5563]"
                                  >
                                    {t.admin.variantLabel} {v} ({item.variant_counts[v]})
                                  </span>
                                ))}
                              </div>
                            )}
                          </div>

                          <button
                            type="button"
                            onClick={() => onOpenPracticeQuiz(item.id)}
                            className="btn-primary w-full min-h-[44px] text-sm"
                          >
                            {t.practice.startSetup}
                          </button>
                        </article>
                      );
                    })}
                  </div>

                  {publicQuizzes.length > 6 && (
                    <div className="flex justify-end">
                      <button
                        type="button"
                        onClick={onOpenAllPractice}
                        className="btn-secondary min-h-[44px] text-sm px-5"
                      >
                        {t.home.openDockAllBtn} ({publicQuizzes.length})
                      </button>
                    </div>
                  )}
                </>
              )}
            </div>
          )}
        </div>
      </section>

      {/* =====================================================================
          SECTION 3: BENTO ARCHITECTURE GRID
          ===================================================================== */}
      <section className="space-y-4 sm:space-y-5">
        <div className="space-y-2">
          <span className="inline-block px-3 py-1 rounded-full bg-[#E7EEF6] text-[#1D3557] font-mono-tabular text-[11px] font-bold uppercase tracking-wider">
            {t.home.bentoEyebrow}
          </span>
          <h2 className="font-academic text-2xl sm:text-4xl font-bold text-[#181A1F] leading-tight">
            {t.home.bentoTitle}
          </h2>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 sm:gap-5">
          {/* Wide 7-col Exam Modes Card */}
          <article className="lg:col-span-7 sheet rounded-2xl sm:rounded-3xl p-5 sm:p-7 flex flex-col justify-between gap-5">
            <div className="space-y-3">
              <div className="w-11 h-11 rounded-xl bg-[#E7EEF6] text-[#1D3557] flex items-center justify-center">
                <svg viewBox="0 0 24 24" className="w-5 h-5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
                  <circle cx="12" cy="12" r="9" />
                  <path d="M12 7v5l3 2" />
                </svg>
              </div>
              <h3 className="font-academic text-xl sm:text-2xl font-bold text-[#181A1F] leading-snug">
                {t.home.b1Title}
              </h3>
              <p className="text-sm text-[#4E5563] leading-relaxed">{t.home.b1Body}</p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="rounded-xl bg-[#F2F0EA] p-4 space-y-1.5">
                <div className="font-mono-tabular text-[11px] font-bold uppercase tracking-wider text-[#1D3557]">
                  {t.home.b1Mode1Tag}
                </div>
                <p className="text-xs sm:text-sm text-[#4E5563] leading-relaxed">
                  {t.home.b1Mode1Desc}
                </p>
              </div>
              <div className="rounded-xl bg-[#F2F0EA] p-4 space-y-1.5">
                <div className="font-mono-tabular text-[11px] font-bold uppercase tracking-wider text-[#1F6B48]">
                  {t.home.b1Mode2Tag}
                </div>
                <p className="text-xs sm:text-sm text-[#4E5563] leading-relaxed">
                  {t.home.b1Mode2Desc}
                </p>
              </div>
            </div>
          </article>

          {/* Deep Navy 5-col Academic Security Card */}
          <article className="lg:col-span-5 home-navy-card rounded-2xl sm:rounded-3xl p-5 sm:p-7 flex flex-col justify-between gap-5">
            <div className="space-y-3">
              <div className="w-11 h-11 rounded-xl bg-white/15 text-white flex items-center justify-center">
                <svg viewBox="0 0 24 24" className="w-5 h-5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
                  <path d="M12 3l8 4v5c0 5-3.4 8.7-8 10-4.6-1.3-8-5-8-10V7l8-4Z" />
                  <path d="M9 12l2 2 4-4" />
                </svg>
              </div>
              <h3 className="font-academic text-xl sm:text-2xl font-bold text-white leading-snug">
                {t.home.b2Title}
              </h3>
              <p className="text-sm text-white/80 leading-relaxed">{t.home.b2Body}</p>
            </div>

            <ul className="space-y-2">
              {[t.home.sh1, t.home.sh2, t.home.sh3].map((item) => (
                <li
                  key={item}
                  className="rounded-xl bg-white/10 px-3.5 py-2.5 text-xs sm:text-sm font-medium text-white flex items-center justify-between gap-2"
                >
                  <span>{item}</span>
                  <span className="font-mono-tabular text-[10.5px] font-bold text-[#72E0B4] shrink-0">
                    {t.home.shActive}
                  </span>
                </li>
              ))}
            </ul>
          </article>

          {/* 3 Equal 4-col Feature Cards */}
          <article className="lg:col-span-4 sheet rounded-2xl sm:rounded-3xl p-5 sm:p-7 flex flex-col justify-between gap-5">
            <div className="space-y-2.5">
              <div className="w-11 h-11 rounded-xl bg-[#E7EEF6] text-[#1D3557] flex items-center justify-center">
                <svg viewBox="0 0 24 24" className="w-5 h-5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
                  <rect x="4" y="12" width="4" height="8" rx="1" />
                  <rect x="10" y="7" width="4" height="13" rx="1" />
                  <rect x="16" y="4" width="4" height="16" rx="1" />
                </svg>
              </div>
              <h3 className="font-academic text-xl font-bold text-[#181A1F] leading-snug">
                {t.home.b3Title}
              </h3>
              <p className="text-sm text-[#4E5563] leading-relaxed">{t.home.b3Body}</p>
            </div>

            <div className="flex items-end gap-2 h-16 pt-2" aria-hidden="true">
              {[
                { h: '44%', cls: 'bg-[#C9D6E8]', lbl: 'S1' },
                { h: '76%', cls: 'bg-[#1D3557]', lbl: 'S2' },
                { h: '94%', cls: 'bg-[#1F6B48]', lbl: 'S3' },
                { h: '58%', cls: 'bg-[#C9D6E8]', lbl: 'S4' },
                { h: '84%', cls: 'bg-[#1D3557]', lbl: 'S5' },
              ].map((bar) => (
                <div key={bar.lbl} className="flex-1 h-full flex flex-col items-center justify-end gap-1">
                  <div className={`w-full rounded-md ${bar.cls}`} style={{ height: bar.h }} />
                  <span className="font-mono-tabular text-[10px] text-[#767D8A]">{bar.lbl}</span>
                </div>
              ))}
            </div>
          </article>

          <article className="lg:col-span-4 rounded-2xl sm:rounded-3xl bg-[#E7EEF6] p-5 sm:p-7 flex flex-col justify-between gap-5">
            <div className="space-y-2.5">
              <div className="w-11 h-11 rounded-xl bg-[#FFFFFF] text-[#1D3557] flex items-center justify-center">
                <svg viewBox="0 0 24 24" className="w-5 h-5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
                  <rect x="3" y="4" width="18" height="12" rx="2" />
                  <path d="M8 20h8M12 16v4" />
                </svg>
              </div>
              <h3 className="font-academic text-xl font-bold text-[#181A1F] leading-snug">
                {t.home.b4Title}
              </h3>
              <p className="text-sm text-[#4E5563] leading-relaxed">{t.home.b4Body}</p>
            </div>
            <div className="flex flex-wrap gap-2 font-mono-tabular text-[11px] font-semibold">
              <span className="px-2.5 py-1 rounded-md bg-[#FFFFFF] text-[#1D3557]">16:9 Projector</span>
              <span className="px-2.5 py-1 rounded-md bg-[#FFFFFF] text-[#1D3557]">Mobile First</span>
              <span className="px-2.5 py-1 rounded-md bg-[#FFFFFF] text-[#1D3557]">Dark Mode</span>
            </div>
          </article>

          <article className="lg:col-span-4 sheet rounded-2xl sm:rounded-3xl p-5 sm:p-7 flex flex-col justify-between gap-5">
            <div className="space-y-2.5">
              <div className="w-11 h-11 rounded-xl bg-[#E7EEF6] text-[#1D3557] flex items-center justify-center">
                <svg viewBox="0 0 24 24" className="w-5 h-5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
                  <circle cx="12" cy="12" r="9" />
                  <path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18" />
                </svg>
              </div>
              <h3 className="font-academic text-xl font-bold text-[#181A1F] leading-snug">
                {t.home.b5Title}
              </h3>
              <p className="text-sm text-[#4E5563] leading-relaxed">{t.home.b5Body}</p>
            </div>
            <div className="flex flex-wrap gap-2 font-mono-tabular text-[11px] font-semibold">
              <span className="px-2.5 py-1 rounded-md bg-[#E7EEF6] text-[#1D3557]">Oʻzbekcha</span>
              <span className="px-2.5 py-1 rounded-md bg-[#E7EEF6] text-[#1D3557]">English</span>
              <span className="px-2.5 py-1 rounded-md bg-[#E7EEF6] text-[#1D3557]">Русский</span>
            </div>
          </article>
        </div>
      </section>

      {/* =====================================================================
          SECTION 4: ROLE WORKFLOW (STUDENT / TEACHER)
          ===================================================================== */}
      <section className="sheet rounded-2xl sm:rounded-3xl p-5 sm:p-8 lg:p-9 space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1.5">
            <span className="inline-block px-3 py-1 rounded-full bg-[#E7EEF6] text-[#1D3557] font-mono-tabular text-[11px] font-bold uppercase tracking-wider">
              {t.home.wfEyebrow}
            </span>
            <h2 className="font-academic text-2xl sm:text-3xl font-bold text-[#181A1F] leading-tight">
              {t.home.wfTitle}
            </h2>
          </div>

          <div
            role="tablist"
            className="grid grid-cols-2 sm:inline-flex bg-[#EFEDE6] p-1 rounded-xl gap-1 w-full sm:w-auto"
          >
            <button
              type="button"
              role="tab"
              aria-selected={workflowRole === 'student'}
              onClick={() => setWorkflowRole('student')}
              className={`min-h-[42px] px-4 py-2 rounded-lg text-xs sm:text-sm font-semibold cursor-pointer transition-colors ${
                workflowRole === 'student'
                  ? 'bg-[#FFFFFF] text-[#181A1F]'
                  : 'bg-transparent text-[#4E5563] hover:text-[#181A1F]'
              }`}
            >
              {t.home.roleStudent}
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={workflowRole === 'teacher'}
              onClick={() => setWorkflowRole('teacher')}
              className={`min-h-[42px] px-4 py-2 rounded-lg text-xs sm:text-sm font-semibold cursor-pointer transition-colors ${
                workflowRole === 'teacher'
                  ? 'bg-[#FFFFFF] text-[#181A1F]'
                  : 'bg-transparent text-[#4E5563] hover:text-[#181A1F]'
              }`}
            >
              {t.home.roleTeacher}
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {workflowSteps.map((step) => (
            <div key={step.num} className="rounded-2xl bg-[#F2F0EA] p-5 sm:p-6 space-y-3">
              <span className="w-9 h-9 rounded-xl bg-[#1D3557] text-[#FFFFFF] font-mono-tabular text-xs font-bold flex items-center justify-center">
                {step.num}
              </span>
              <h3 className="font-academic text-lg sm:text-xl font-bold text-[#181A1F] leading-snug">
                {step.title}
              </h3>
              <p className="text-xs sm:text-sm text-[#4E5563] leading-relaxed">{step.desc}</p>
            </div>
          ))}
        </div>
      </section>

      {/* =====================================================================
          SECTION 5: FINAL CTA BANNER
          ===================================================================== */}
      <section className="home-navy-card rounded-2xl sm:rounded-3xl p-6 sm:p-9 flex flex-col lg:flex-row lg:items-center justify-between gap-6">
        <div className="space-y-2 max-w-2xl">
          <div className="font-mono-tabular text-[11px] font-bold uppercase tracking-widest text-[#C9D6E8]">
            {t.home.ctaEyebrow}
          </div>
          <h2 className="font-academic text-2xl sm:text-4xl font-bold text-white leading-tight">
            {t.home.ctaHeading}
          </h2>
          <p className="text-sm text-white/80 leading-relaxed">{t.home.ctaSub}</p>
        </div>

        <div className="grid grid-cols-1 sm:flex items-center gap-3 shrink-0">
          <button
            type="button"
            onClick={focusOtpDock}
            className="min-h-[48px] px-6 py-3 rounded-xl bg-white text-[#181A1F] text-sm font-bold cursor-pointer hover:opacity-90 transition-opacity"
          >
            {t.home.ctaBtnOtp}
          </button>
          <button
            type="button"
            onClick={() => onOpenLiveArena()}
            className="min-h-[48px] px-5 py-3 rounded-xl bg-white/15 text-white text-sm font-semibold cursor-pointer hover:bg-white/25 transition-colors"
          >
            {t.home.ctaBtnArena}
          </button>
        </div>
      </section>

      {/* =====================================================================
          ACADEMIC INSTITUTIONAL FOOTER
          ===================================================================== */}
      <footer className="pt-1">
        <div className="rounded-2xl bg-[#EFEDE6] px-5 sm:px-7 py-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4 text-xs sm:text-sm text-[#4E5563]">
          <div className="flex items-center gap-3">
            <BrandLogo mode="static" className="w-8 h-8 shrink-0" />
            <div>
              <div className="font-academic font-bold text-sm text-[#181A1F]">{t.app.title}</div>
              <div className="text-xs text-[#767D8A]">{t.home.footerInst}</div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-x-5 gap-y-2 font-semibold text-xs sm:text-sm">
            <button
              type="button"
              onClick={focusOtpDock}
              className="bg-transparent p-0 text-[#4E5563] hover:text-[#1D3557] cursor-pointer"
            >
              {t.app.studentPortal}
            </button>
            <button
              type="button"
              onClick={onOpenAllPractice}
              className="bg-transparent p-0 text-[#4E5563] hover:text-[#1D3557] cursor-pointer"
            >
              {t.app.openPractice}
            </button>
            <button
              type="button"
              onClick={() => onOpenLiveArena()}
              className="bg-transparent p-0 text-[#4E5563] hover:text-[#1D3557] cursor-pointer"
            >
              {t.app.liveArena}
            </button>
            <button
              type="button"
              onClick={onOpenContact}
              className="bg-transparent p-0 text-[#4E5563] hover:text-[#1D3557] cursor-pointer"
            >
              {t.home.footerContact}
            </button>
          </div>

          <div className="font-mono-tabular text-[11.5px] text-[#767D8A]">
            Diyorbek Sultanov · diyorbeksultanov.ss@gmail.com
          </div>
        </div>
      </footer>
      <DeviceDiagnosticsModal open={diagOpen} onClose={() => setDiagOpen(false)} />
    </main>
  );
};
