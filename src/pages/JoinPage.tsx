import React, { useState } from 'react';
import { useI18n } from '../i18n';
import type { JoinSessionResult } from '../types/quiz';
import { normalizeOtpInput } from '../lib/format';
import { quizService } from '../services/quizService';

interface JoinPageProps {
  savedSession: JoinSessionResult | null;
  onResumeSaved: () => void;
  onClearSaved: () => void;
  onJoined: (result: JoinSessionResult) => void;
}

export const JoinPage: React.FC<JoinPageProps> = ({
  savedSession,
  onResumeSaved,
  onClearSaved,
  onJoined,
}) => {
  const { t, errorText } = useI18n();
  const [otpCode, setOtpCode] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [studentId, setStudentId] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const joined = await quizService.joinWithOtp(otpCode, displayName, studentId);
      onJoined(joined);
    } catch (err) {
      setError(errorText(err));
    } finally {
      setLoading(false);
    }
  };

  return (
    <main className="max-w-lg mx-auto px-4 sm:px-6 pt-6 pb-16 space-y-5">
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

      <div className="sheet rounded-lg p-6 sm:p-9">
        <h1 className="font-academic text-2xl sm:text-3xl font-semibold text-[#181A1F]">
          {t.join.heading}
        </h1>
        <p className="text-sm text-[#4E5563] leading-relaxed mt-2">{t.join.lead}</p>

        <form onSubmit={handleSubmit} className="mt-7 space-y-5">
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

          <button type="submit" disabled={loading} className="btn-primary w-full py-3">
            {loading ? t.join.joining : t.join.submit}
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
    </main>
  );
};
