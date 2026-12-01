import React, { useEffect, useState } from 'react';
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

interface JoinPageProps {
  savedSession: JoinSessionResult | null;
  onResumeSaved: () => void;
  onClearSaved: () => void;
  onJoined: (result: JoinSessionResult) => void;
  onOpenPracticeQuiz: (quizId: string) => void;
  onOpenAllPractice: () => void;
}

export const JoinPage: React.FC<JoinPageProps> = ({
  savedSession,
  onResumeSaved,
  onClearSaved,
  onJoined,
  onOpenPracticeQuiz,
  onOpenAllPractice,
}) => {
  const { t, errorText } = useI18n();
  const [otpCode, setOtpCode] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [studentId, setStudentId] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [cooldownSec, setCooldownSec] = useState(() => getRateLimitCooldownSec('otp_join'));

  const [publicQuizzes, setPublicQuizzes] = useState<PublicQuizSummary[]>([]);
  const [publicLoading, setPublicLoading] = useState(true);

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
        // Non-blocking on home page if migration_004 is not yet run
      })
      .finally(() => {
        if (active) setPublicLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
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

  return (
    <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-4 sm:pt-6 pb-16">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-8 items-start">
        {/* Left Column: OTP Group Exam Access */}
        <div className="lg:col-span-5 space-y-5">
          {savedSession && (
            <div className="sheet rounded-lg p-6">
              <div className="text-xs uppercase tracking-wider font-medium text-[#1D3557] mb-1">
                {t.join.resumeHeading}
              </div>
              <div className="font-academic text-lg font-semibold text-[#181A1F]">
                {savedSession.session_title}
              </div>
              <div className="text-sm text-[#4E5563] mt-0.5">
                {savedSession.group_name} · {savedSession.display_name}
              </div>
              <p className="text-xs text-[#767D8A] mt-2">{t.join.resumeNote}</p>
              <div className="flex flex-wrap items-center gap-3 mt-4">
                <button type="button" onClick={onResumeSaved} className="btn-primary text-sm">
                  {t.join.resumeButton}
                </button>
                <button type="button" onClick={onClearSaved} className="btn-secondary text-sm">
                  {t.join.leaveSaved}
                </button>
              </div>
            </div>
          )}

          <div className="sheet rounded-lg p-6 sm:p-8">
            <h1 className="font-academic text-2xl sm:text-3xl font-semibold text-[#181A1F]">
              {t.join.heading}
            </h1>
            <p className="text-sm text-[#4E5563] leading-relaxed mt-2">{t.join.lead}</p>

            <form onSubmit={handleSubmit} className="mt-6 space-y-5">
              <div>
                <label
                  htmlFor="otp-code"
                  className="block text-xs font-medium uppercase tracking-wider text-[#4E5563] mb-2"
                >
                  {t.join.otpLabel}
                </label>
                <input
                  id="otp-code"
                  type="text"
                  autoComplete="one-time-code"
                  required
                  value={otpCode}
                  onChange={(e) => setOtpCode(normalizeOtpInput(e.target.value))}
                  placeholder={t.join.otpPlaceholder}
                  className="field-input font-mono-tabular text-lg tracking-widest uppercase py-3"
                />
              </div>

              <div>
                <label
                  htmlFor="display-name"
                  className="block text-xs font-medium uppercase tracking-wider text-[#4E5563] mb-2"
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
                  className="field-input"
                />
              </div>

              <div>
                <label
                  htmlFor="student-id"
                  className="block text-xs font-medium uppercase tracking-wider text-[#4E5563] mb-2"
                >
                  {t.join.studentIdLabel}{' '}
                  <span className="normal-case font-normal text-[#767D8A]">({t.app.optional})</span>
                </label>
                <input
                  id="student-id"
                  type="text"
                  value={studentId}
                  onChange={(e) => setStudentId(e.target.value)}
                  placeholder={t.join.studentIdPlaceholder}
                  className="field-input"
                />
              </div>

              {error && (
                <div role="alert" className="rounded-md bg-[#F8E8E8] text-[#9E2A2B] px-4 py-3 text-sm">
                  {error}
                </div>
              )}

              <button
                type="submit"
                disabled={loading || cooldownSec > 0}
                className="btn-primary w-full py-3"
              >
                {loading
                  ? t.join.joining
                  : cooldownSec > 0
                    ? `${t.join.submit} (${cooldownSec} ${t.app.secondsShort})`
                    : t.join.submit}
              </button>
            </form>
          </div>

          {quizService.isDemo && (
            <div className="surface-subtle rounded-lg p-5 space-y-2.5">
              <div className="text-xs font-medium uppercase tracking-wider text-[#4E5563]">
                {t.join.demoHintTitle}
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
                <span className="text-[#4E5563]">{t.join.demoHintSync}</span>
                <button
                  type="button"
                  onClick={() => {
                    setOtpCode('SYNC-2026');
                    if (!displayName) setDisplayName('Alimov Bekzod');
                  }}
                  className="font-mono-tabular font-semibold px-3 py-1 rounded bg-[#FFFFFF] text-[#1D3557] cursor-pointer hover:bg-[#E7EEF6]"
                >
                  SYNC-2026
                </button>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
                <span className="text-[#4E5563]">{t.join.demoHintSelf}</span>
                <button
                  type="button"
                  onClick={() => {
                    setOtpCode('SELF-2026');
                    if (!displayName) setDisplayName('Alimov Bekzod');
                  }}
                  className="font-mono-tabular font-semibold px-3 py-1 rounded bg-[#FFFFFF] text-[#1D3557] cursor-pointer hover:bg-[#E7EEF6]"
                >
                  SELF-2026
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Right Column: Open Subject Practice Catalog (No OTP Required) */}
        <section className="lg:col-span-7 space-y-4">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <div className="text-xs uppercase tracking-wider font-medium text-[#1F6B48] mb-1">
                {t.practice.openBadge}
              </div>
              <h2 className="font-academic text-2xl sm:text-3xl font-semibold text-[#181A1F]">
                {t.practice.heading}
              </h2>
              <p className="text-sm text-[#4E5563] mt-1 leading-relaxed">{t.practice.lead}</p>
            </div>
            {publicQuizzes.length > 0 && (
              <button
                type="button"
                onClick={onOpenAllPractice}
                className="btn-secondary text-xs sm:text-sm py-2 px-3.5"
              >
                {t.app.all} ({publicQuizzes.length})
              </button>
            )}
          </div>

          {publicLoading ? (
            <div className="sheet rounded-lg p-10">
              <BrandLoader size="sm" />
            </div>
          ) : publicQuizzes.length === 0 ? (
            <div className="sheet rounded-lg p-8 space-y-2">
              <div className="font-academic text-lg font-semibold text-[#181A1F]">
                {t.practice.emptyTitle}
              </div>
              <p className="text-sm text-[#4E5563] leading-relaxed">{t.practice.emptyDesc}</p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {publicQuizzes.map((item) => {
                const vNames = Object.keys(item.variant_counts ?? {});
                return (
                  <div
                    key={item.id}
                    className="sheet rounded-lg p-5 sm:p-6 flex flex-col justify-between gap-4"
                  >
                    <div className="space-y-2.5">
                      <div className="flex flex-wrap items-center gap-1.5 text-xs">
                        {item.subject && (
                          <span className="px-2.5 py-0.5 rounded bg-[#E7EEF6] text-[#1D3557] font-medium">
                            {item.subject}
                          </span>
                        )}
                        <span className="font-mono-tabular px-2 py-0.5 rounded bg-[#EFEDE6] text-[#181A1F]">
                          {item.question_count} {t.admin.questionsHeading.toLowerCase()}
                        </span>
                      </div>

                      <h3 className="font-academic text-lg sm:text-xl font-semibold text-[#181A1F] leading-snug">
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
                              className="font-mono-tabular text-[11px] px-2 py-0.5 rounded bg-[#F6F5F0] text-[#4E5563]"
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
                      className="btn-primary w-full py-2.5 text-sm"
                    >
                      {t.practice.startSetup}
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>
    </main>
  );
};
