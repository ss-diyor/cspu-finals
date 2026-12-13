import React, { useEffect, useRef, useState } from 'react';
import { useI18n } from '../i18n';
import type { CampusQuickLink, JoinSessionResult, PublicQuizSummary } from '../types/quiz';
import { normalizeOtpInput } from '../lib/format';
import {
  getRateLimitCooldownSec,
  parseRateLimitSeconds,
  recordRateLimitFailure,
  resetRateLimitGuard,
  setRateLimitCooldown,
} from '../lib/rateLimit';
import { quizService } from '../services/quizService';
import { readCachedStudentProfile } from '../lib/studentAuth';
import { BrandLogo } from '../components/BrandLogo';
import { CspuAsciiLogo } from '../components/CspuAsciiLogo';
import { DeviceDiagnosticsModal } from '../components/DeviceDiagnosticsModal';
import { SnowCapWrap } from '../components/SnowCap';
import { normalizeImageUrl } from '../lib/imageUrl';

interface JoinPageProps {
  savedSession: JoinSessionResult | null;
  onResumeSaved: () => void;
  onClearSaved: () => void;
  onJoined: (result: JoinSessionResult) => void;
  onOpenPracticeQuiz: (quizId: string) => void;
  onOpenAllPractice: () => void;
  onOpenLiveArena: (pin?: string) => void;
  onOpenContact: () => void;
  onOpenPrivacy: () => void;
  onOpenTerms: () => void;
  homeBadgeOverride?: string;
  homeHeroTitleOverride?: string;
  homeHeroLeadOverride?: string;
  homePosterUrl?: string;
  footerNoteOverride?: string;
  hideOpenTests?: boolean;
  hideLiveArena?: boolean;
  footerLinks?: CampusQuickLink[];
  pendingOtpOpen?: boolean;
  onConsumePendingOtpOpen?: () => void;
  otpCloseRequest?: number;
  onOtpModalChange?: (open: boolean) => void;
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
  onOpenPrivacy,
  onOpenTerms,
  homeBadgeOverride,
  homeHeroTitleOverride,
  homeHeroLeadOverride,
  homePosterUrl,
  footerNoteOverride,
  hideOpenTests = false,
  hideLiveArena = false,
  footerLinks = [],
  pendingOtpOpen = false,
  onConsumePendingOtpOpen,
  otpCloseRequest = 0,
  onOtpModalChange,
}) => {
  const { t, errorText } = useI18n();

  // OTP Join Modal State
  const [otpModalOpen, setOtpModalOpen] = useState(false);
  const [otpCode, setOtpCode] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [studentId, setStudentId] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [cooldownSec, setCooldownSec] = useState(() => getRateLimitCooldownSec('otp_join'));
  const otpInputRef = useRef<HTMLInputElement | null>(null);

  // Real Open Practice Quizzes
  const [publicQuizzes, setPublicQuizzes] = useState<PublicQuizSummary[]>([]);
  const [diagOpen, setDiagOpen] = useState(false);
  const [posterFailed, setPosterFailed] = useState(false);
  const normalizedPosterUrl = homePosterUrl ? normalizeImageUrl(homePosterUrl) : null;

  useEffect(() => {
    setPosterFailed(false);
  }, [normalizedPosterUrl]);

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
        // Non-blocking if public quizzes are unavailable
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!otpModalOpen) return;
    const tid = window.setTimeout(() => otpInputRef.current?.focus(), 60);
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOtpModalOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.clearTimeout(tid);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [otpModalOpen]);

  const openOtpModal = () => {
    setError(null);
    const prof = readCachedStudentProfile();
    if (prof) {
      if (!displayName.trim()) setDisplayName(prof.full_name);
      if (!studentId.trim()) setStudentId(prof.student_code);
    }
    setOtpModalOpen(true);
  };

  useEffect(() => {
    onOtpModalChange?.(otpModalOpen);
  }, [otpModalOpen, onOtpModalChange]);

  useEffect(() => {
    if (!pendingOtpOpen) return;
    setError(null);
    const prof = readCachedStudentProfile();
    if (prof) {
      setDisplayName((prev) => (prev.trim() ? prev : prof.full_name));
      setStudentId((prev) => (prev.trim() ? prev : prof.student_code));
    }
    setOtpModalOpen(true);
    onConsumePendingOtpOpen?.();
  }, [pendingOtpOpen, onConsumePendingOtpOpen]);

  useEffect(() => {
    if (otpCloseRequest > 0) {
      setOtpModalOpen(false);
    }
  }, [otpCloseRequest]);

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
      void quizService.attachStudentActivity('otp', joined.participant_id, joined.access_token);
      resetRateLimitGuard('otp_join');
      setCooldownSec(0);
      setOtpModalOpen(false);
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

  return (
    <main className="w-full max-w-[1920px] mx-auto px-3.5 sm:px-6 lg:px-8 xl:px-10 pt-3 sm:pt-6 pb-14 sm:pb-20 space-y-6 sm:space-y-8 overflow-x-clip">
      {/* ACTIVE SAVED SESSION BANNER (1-TAP RECOVERY) */}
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

      {/* MINIMAL EDITORIAL HERO */}
      <section className="sheet rounded-2xl sm:rounded-3xl p-6 sm:p-10 lg:p-12 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <span className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-[#E7EEF6] text-[#1D3557] font-mono-tabular text-[10.5px] sm:text-[11px] font-semibold uppercase tracking-wider">
            <span className="w-2 h-2 rounded-full bg-[#17A673] contact-status-dot shrink-0" />
            <span className="truncate">{homeBadgeOverride?.trim() || t.home.eyebrow}</span>
          </span>

          <button
            type="button"
            onClick={() => setDiagOpen(true)}
            className="lg-chip inline-flex items-center gap-2 px-3.5 py-1.5 text-xs font-semibold cursor-pointer"
          >
            <span className="w-2 h-2 rounded-full bg-[#17A673] shrink-0" />
            <span>{t.diag.openBtn}</span>
          </button>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 xl:gap-10 items-center">
          <div className="lg:col-span-7 space-y-6">
            <div className="space-y-4">
              <h1 className="font-academic text-3xl sm:text-5xl lg:text-[54px] font-bold text-[#181A1F] leading-[1.08]">
                {homeHeroTitleOverride?.trim() ? (
                  homeHeroTitleOverride.trim()
                ) : (
                  <>
                    {t.home.heroTitleBefore}
                    <em className="italic font-semibold text-[#1D3557]">{t.home.heroTitleEm}</em>
                    {t.home.heroTitleAfter}
                  </>
                )}
              </h1>

              <p className="text-sm sm:text-base lg:text-lg text-[#4E5563] leading-relaxed max-w-2xl">
                {homeHeroLeadOverride?.trim() || t.home.heroLead}
              </p>
            </div>

            <div className="flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center gap-3.5 sm:gap-2.5 pt-1">
              <SnowCapWrap variant="button" className="relative flex sm:inline-flex">
                <button
                  type="button"
                  onClick={openOtpModal}
                  className="btn-primary w-full sm:w-auto min-h-[48px] px-6 text-sm font-semibold"
                >
                  {t.home.ctaOtp}
                </button>
              </SnowCapWrap>
              {!hideOpenTests && (
                <SnowCapWrap variant="button" className="relative flex sm:inline-flex">
                  <button
                    type="button"
                    onClick={onOpenAllPractice}
                    className="btn-secondary w-full sm:w-auto min-h-[48px] px-6 text-sm font-semibold"
                  >
                    {t.home.ctaPractice}
                  </button>
                </SnowCapWrap>
              )}
              {!hideLiveArena && (
                <SnowCapWrap variant="button" className="relative flex sm:inline-flex">
                  <button
                    type="button"
                    onClick={() => onOpenLiveArena()}
                    className="btn-secondary w-full sm:w-auto min-h-[48px] px-6 text-sm font-semibold"
                  >
                    {t.home.ctaArena}
                  </button>
                </SnowCapWrap>
              )}
            </div>
          </div>

          {/* Desktop ASCII Emblem OR Admin-Configured Department Poster */}
          {normalizedPosterUrl && !posterFailed ? (
            <div className="lg:col-span-5 flex items-center justify-center">
              <div className="w-full max-w-[440px] rounded-2xl overflow-hidden bg-[#EFEDE6] shadow-sm">
                <img
                  src={normalizedPosterUrl}
                  alt={homeHeroTitleOverride?.trim() || t.app.title}
                  onError={() => setPosterFailed(true)}
                  className="w-full h-auto max-h-[320px] object-cover block"
                />
              </div>
            </div>
          ) : (
            <div className="hidden lg:flex lg:col-span-5 items-center justify-center">
              <CspuAsciiLogo ariaLabel={t.app.title} />
            </div>
          )}
        </div>
      </section>

      {/* CORE MODULES (adapts cleanly to Exam Focus Mode) */}
      <section
        className={`grid grid-cols-1 gap-4 sm:gap-5 ${
          !hideOpenTests && !hideLiveArena
            ? 'md:grid-cols-3'
            : !hideOpenTests || !hideLiveArena
              ? 'md:grid-cols-2'
              : 'md:grid-cols-1'
        }`}
      >
        <article className="sheet rounded-2xl p-5 sm:p-6 flex flex-col justify-between gap-5">
          <div className="space-y-3">
            <div className="w-10 h-10 rounded-xl bg-[#E7EEF6] text-[#1D3557] flex items-center justify-center">
              <svg
                aria-hidden="true"
                viewBox="0 0 24 24"
                className="w-5 h-5"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.9"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <rect x="3" y="5" width="18" height="14" rx="2.5" />
                <path d="M7 12h4" />
                <path d="M15 12h2" />
              </svg>
            </div>
            <h2 className="font-academic text-xl font-bold text-[#181A1F]">
              {t.home.stageTabExam}
            </h2>
            <p className="text-sm text-[#4E5563] leading-relaxed">{t.join.lead}</p>
          </div>
          <SnowCapWrap variant="button" className="relative block w-full">
            <button
              type="button"
              onClick={openOtpModal}
              className="btn-secondary w-full min-h-[44px] text-sm font-semibold"
            >
              {t.home.ctaBtnOtp}
            </button>
          </SnowCapWrap>
        </article>

        {!hideOpenTests && (
          <article className="sheet rounded-2xl p-5 sm:p-6 flex flex-col justify-between gap-5">
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="w-10 h-10 rounded-xl bg-[#E5F2EC] text-[#1F6B48] flex items-center justify-center">
                  <svg
                    aria-hidden="true"
                    viewBox="0 0 24 24"
                    className="w-5 h-5"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.9"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  >
                    <path d="M12 3 3 7.5 12 12l9-4.5L12 3Z" />
                    <path d="m3 12 9 4.5 9-4.5" />
                    <path d="m3 16.5 9 4.5 9-4.5" />
                  </svg>
                </div>
                {publicQuizzes.length > 0 && (
                  <span className="font-mono-tabular text-[11px] font-bold px-2.5 py-1 rounded-full bg-[#E5F2EC] text-[#1F6B48]">
                    {publicQuizzes.length}
                  </span>
                )}
              </div>
              <h2 className="font-academic text-xl font-bold text-[#181A1F]">
                {t.home.stageTabPractice}
              </h2>
              <p className="text-sm text-[#4E5563] leading-relaxed">{t.practice.lead}</p>
            </div>
            <SnowCapWrap variant="button" className="relative block w-full">
              <button
                type="button"
                onClick={onOpenAllPractice}
                className="btn-secondary w-full min-h-[44px] text-sm font-semibold"
              >
                {t.app.openPractice}
              </button>
            </SnowCapWrap>
          </article>
        )}

        {!hideLiveArena && (
          <article className="sheet rounded-2xl p-5 sm:p-6 flex flex-col justify-between gap-5">
            <div className="space-y-3">
              <div className="w-10 h-10 rounded-xl bg-[#E7EEF6] text-[#1D3557] flex items-center justify-center">
                <svg
                  aria-hidden="true"
                  viewBox="0 0 24 24"
                  className="w-5 h-5"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.9"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <path d="M13 2 4.5 13h6.5L10 22l9.5-11h-6.5L13 2Z" />
                </svg>
              </div>
              <h2 className="font-academic text-xl font-bold text-[#181A1F]">
                {t.app.liveArena}
              </h2>
              <p className="text-sm text-[#4E5563] leading-relaxed">{t.live.joinLead}</p>
            </div>
            <SnowCapWrap variant="button" className="relative block w-full">
              <button
                type="button"
                onClick={() => onOpenLiveArena()}
                className="btn-secondary w-full min-h-[44px] text-sm font-semibold"
              >
                {t.home.ctaBtnArena}
              </button>
            </SnowCapWrap>
          </article>
        )}
      </section>

      {/* REAL OPEN PRACTICE QUIZZES (ONLY WHEN AVAILABLE AND NOT HIDDEN) */}
      {!hideOpenTests && publicQuizzes.length > 0 && (
        <section className="sheet rounded-2xl p-5 sm:p-7 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="font-academic text-xl sm:text-2xl font-bold text-[#181A1F]">
              {t.home.stageTabPractice}
            </h2>
            <button
              type="button"
              onClick={onOpenAllPractice}
              className="btn-ghost text-xs sm:text-sm"
            >
              {t.home.openDockAllBtn} ({publicQuizzes.length})
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
            {publicQuizzes.slice(0, 3).map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => onOpenPracticeQuiz(item.id)}
                className="text-left rounded-xl bg-[#F2F0EA] hover:bg-[#E5E2D9] p-4 flex flex-col justify-between gap-3 cursor-pointer transition-colors"
              >
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2 text-[11px]">
                    <span className="px-2 py-0.5 rounded-md bg-[#E7EEF6] text-[#1D3557] font-semibold truncate">
                      {item.subject || t.practice.openBadge}
                    </span>
                    <span className="font-mono-tabular font-semibold text-[#767D8A] shrink-0">
                      {item.question_count} {t.admin.questionsHeading.toLowerCase()}
                    </span>
                  </div>
                  <div className="font-academic text-base font-semibold text-[#181A1F] leading-snug line-clamp-2">
                    {item.title}
                  </div>
                </div>
                <span className="text-xs font-semibold text-[#1D3557]">
                  {t.practice.startSetup}
                </span>
              </button>
            ))}
          </div>
        </section>
      )}

      {/* MINIMAL ACADEMIC FOOTER */}
      <footer className="pt-1">
        <div className="rounded-2xl bg-[#EFEDE6] px-5 sm:px-7 py-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4 text-xs sm:text-sm text-[#4E5563]">
          <div className="flex items-center gap-3">
            <BrandLogo mode="static" className="w-8 h-8 shrink-0" />
            <div>
              <div className="font-academic font-bold text-sm text-[#181A1F]">{t.app.title}</div>
              <div className="text-xs text-[#767D8A]">{footerNoteOverride?.trim() || t.home.footerInst}</div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-x-5 gap-y-2 font-semibold text-xs sm:text-sm">
            <button
              type="button"
              onClick={openOtpModal}
              className="bg-transparent p-0 text-[#4E5563] hover:text-[#1D3557] cursor-pointer"
            >
              {t.app.studentPortal}
            </button>
            {!hideOpenTests && (
              <button
                type="button"
                onClick={onOpenAllPractice}
                className="bg-transparent p-0 text-[#4E5563] hover:text-[#1D3557] cursor-pointer"
              >
                {t.app.openPractice}
              </button>
            )}
            {!hideLiveArena && (
              <button
                type="button"
                onClick={() => onOpenLiveArena()}
                className="bg-transparent p-0 text-[#4E5563] hover:text-[#1D3557] cursor-pointer"
              >
                {t.app.liveArena}
              </button>
            )}
            <button
              type="button"
              onClick={onOpenContact}
              className="bg-transparent p-0 text-[#4E5563] hover:text-[#1D3557] cursor-pointer"
            >
              {t.home.footerContact}
            </button>
            <a
              href="/privacy"
              onClick={(e) => {
                e.preventDefault();
                onOpenPrivacy();
              }}
              className="text-[#4E5563] hover:text-[#1D3557] transition-colors"
            >
              {t.home.footerPrivacy}
            </a>
            <a
              href="/terms"
              onClick={(e) => {
                e.preventDefault();
                onOpenTerms();
              }}
              className="text-[#4E5563] hover:text-[#1D3557] transition-colors"
            >
              {t.home.footerTerms}
            </a>

            {footerLinks.length > 0 && (
              <div className="flex flex-wrap items-center gap-2">
                {footerLinks.map((link, idx) => {
                  const isExternal = !link.url.startsWith('/');
                  return (
                    <a
                      key={`${link.url}-${idx}`}
                      href={link.url}
                      target={isExternal ? '_blank' : undefined}
                      rel={isExternal ? 'noopener noreferrer' : undefined}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[#FFFFFF]/80 text-[#1D3557] hover:bg-[#FFFFFF] text-xs font-semibold transition-colors"
                    >
                      <span>{link.label}</span>
                      {isExternal && (
                        <svg
                          aria-hidden="true"
                          viewBox="0 0 24 24"
                          className="w-3 h-3 shrink-0 opacity-75"
                          fill="none"
                          stroke="currentColor"
                          strokeWidth="2.1"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                        >
                          <path d="M15 3h6v6" />
                          <path d="M10 14 21 3" />
                          <path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6" />
                        </svg>
                      )}
                    </a>
                  );
                })}
              </div>
            )}
          </div>

          <div className="font-mono-tabular text-[11.5px] text-[#767D8A]">
            Diyorbek Sultanov · diyorbeksultanov.ss@gmail.com
          </div>
        </div>
      </footer>

      {/* FOCUSED OTP EXAM JOIN MODAL */}
      {otpModalOpen && (
        <div
          className="fixed inset-0 z-50 bg-[#181A1F]/45 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto"
          onClick={() => setOtpModalOpen(false)}
          role="dialog"
          aria-modal="true"
          aria-label={t.join.heading}
        >
          <div
            className="sheet-elevated rounded-2xl w-full max-w-md p-5 sm:p-7 space-y-5 my-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div className="space-y-1">
                <h2 className="font-academic text-xl sm:text-2xl font-bold text-[#181A1F]">
                  {t.join.heading}
                </h2>
                <p className="text-xs sm:text-sm text-[#4E5563] leading-relaxed">{t.join.lead}</p>
              </div>
              <button
                type="button"
                onClick={() => setOtpModalOpen(false)}
                className="btn-ghost text-xs py-1.5 px-2.5 shrink-0"
                aria-label={t.app.close}
              >
                {t.app.close}
              </button>
            </div>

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
          </div>
        </div>
      )}

      <DeviceDiagnosticsModal open={diagOpen} onClose={() => setDiagOpen(false)} />
    </main>
  );
};
