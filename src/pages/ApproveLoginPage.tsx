import React, { useEffect, useState } from 'react';
import { useI18n } from '../i18n';
import type { DiscordLoginApprovalDecision } from '../types/quiz';
import { quizService } from '../services/quizService';
import { BrandLoader } from '../components/BrandLoader';

interface ApproveLoginPageProps {
  onBackHome: () => void;
}

export const ApproveLoginPage: React.FC<ApproveLoginPageProps> = ({ onBackHome }) => {
  const { t, errorText } = useI18n();
  const [loading, setLoading] = useState(true);
  const [decision, setDecision] = useState<DiscordLoginApprovalDecision | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const token = params.get('t')?.trim() ?? '';
    const actionRaw = (params.get('a')?.trim() ?? '').toLowerCase();
    const action = actionRaw === 'deny' ? 'deny' : actionRaw === 'approve' ? 'approve' : null;

    if (!token || !action) {
      setDecision({ ok: false, reason: 'INVALID_TOKEN' });
      setLoading(false);
      return;
    }

    let active = true;
    void quizService
      .decideDiscordLoginApproval(token, action)
      .then((res) => {
        if (active) setDecision(res);
      })
      .catch((err) => {
        if (active) setError(errorText(err));
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [errorText]);

  const approved = decision?.ok && decision.status === 'approved';
  const denied = decision?.ok && decision.status === 'denied';

  return (
    <main className="w-full max-w-lg mx-auto px-4 py-12 sm:py-16">
      <div className="sheet rounded-2xl p-6 sm:p-8 space-y-5 text-center">
        {loading ? (
          <div className="py-8">
            <BrandLoader size="sm" />
          </div>
        ) : error ? (
          <div className="space-y-3">
            <div className="rounded-xl bg-[#F8E8E8] text-[#9E2A2B] px-4 py-3 text-sm">{error}</div>
          </div>
        ) : approved ? (
          <div className="space-y-3">
            <span className="w-14 h-14 mx-auto rounded-2xl bg-[#E5F2EC] text-[#1F6B48] inline-flex items-center justify-center">
              <svg
                aria-hidden="true"
                viewBox="0 0 24 24"
                className="w-7 h-7"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.3"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <path d="M12 2 4 5v6c0 5 3.5 9.4 8 11 4.5-1.6 8-6 8-11V5l-8-3Z" />
                <path d="m9 12 2 2 4-4" />
              </svg>
            </span>
            <h1 className="font-academic text-2xl font-semibold text-[#181A1F]">
              {t.securityGates.discordApprovedTitle}
            </h1>
            <p className="text-sm text-[#4E5563] leading-relaxed">
              {t.securityGates.discordApprovedDesc}
            </p>
            {(decision.email || decision.device_label) && (
              <div className="surface-subtle rounded-xl p-3.5 text-xs text-[#4E5563] space-y-1">
                {decision.email && <div className="font-mono-tabular font-semibold text-[#181A1F]">{decision.email}</div>}
                {decision.device_label && <div>{decision.device_label}</div>}
              </div>
            )}
          </div>
        ) : denied ? (
          <div className="space-y-3">
            <span className="w-14 h-14 mx-auto rounded-2xl bg-[#F8E8E8] text-[#9E2A2B] inline-flex items-center justify-center">
              <svg
                aria-hidden="true"
                viewBox="0 0 24 24"
                className="w-7 h-7"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.2"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <circle cx="12" cy="12" r="9" />
                <path d="m15 9-6 6" />
                <path d="m9 9 6 6" />
              </svg>
            </span>
            <h1 className="font-academic text-2xl font-semibold text-[#181A1F]">
              {t.securityGates.discordDeniedTitle}
            </h1>
            <p className="text-sm text-[#4E5563] leading-relaxed">
              {t.securityGates.discordDeniedDesc}
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            <span className="w-14 h-14 mx-auto rounded-2xl bg-[#F7EFE1] text-[#9A6316] inline-flex items-center justify-center">
              <svg
                aria-hidden="true"
                viewBox="0 0 24 24"
                className="w-7 h-7"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.1"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <circle cx="12" cy="12" r="9" />
                <path d="M12 8v4" />
                <path d="M12 16h.01" />
              </svg>
            </span>
            <h1 className="font-academic text-2xl font-semibold text-[#181A1F]">
              {t.securityGates.discordExpiredTitle}
            </h1>
            <p className="text-sm text-[#4E5563] leading-relaxed">
              {t.securityGates.discordExpiredDesc}
            </p>
          </div>
        )}

        <div className="pt-2">
          <button type="button" onClick={onBackHome} className="btn-secondary text-sm">
            {t.app.back} · CSPU Finals
          </button>
        </div>
      </div>
    </main>
  );
};
