import React, { useEffect, useState } from 'react';
import { useI18n } from '../i18n';
import type { SiteAppearanceConfig } from '../types/quiz';
import { getCountdownRemaining } from '../lib/siteAppearance';
import { formatDateTime } from '../lib/format';

interface ExamCountdownBarProps {
  config: SiteAppearanceConfig;
  suppressed?: boolean;
  preview?: boolean;
}

export const ExamCountdownBar: React.FC<ExamCountdownBarProps> = ({
  config,
  suppressed = false,
  preview = false,
}) => {
  const { t, locale } = useI18n();
  const [nowMs, setNowMs] = useState<number>(() => Date.now());

  const activeFlag = preview ? Boolean(config.countdown_target_at) : config.countdown_enabled;

  useEffect(() => {
    if (!activeFlag || suppressed) return;
    const tid = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(tid);
  }, [activeFlag, suppressed]);

  if (suppressed || !activeFlag) return null;

  const remaining = getCountdownRemaining(config.countdown_target_at, nowMs);
  if (!remaining) return null;

  const pad = (n: number) => String(n).padStart(2, '0');
  const label = config.countdown_label.trim() || t.appearance.countdownDefaultLabel;

  return (
    <div
      role="status"
      aria-live="off"
      className={`${preview ? 'rounded-xl' : 'no-print mb-4 sm:mb-5'} bg-[#E7EEF6] text-[#181A1F]`}
    >
      <div
        className={`${
          preview
            ? 'px-4 py-3'
            : 'w-full max-w-[1920px] mx-auto px-3.5 sm:px-6 lg:px-8 xl:px-10 py-2.5'
        } flex flex-wrap items-center justify-between gap-2.5`}
      >
        <div className="flex flex-wrap items-center gap-2 min-w-0 text-xs sm:text-sm">
          <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-md bg-[#1D3557] text-[#FFFFFF] text-[11px] font-semibold shrink-0">
            <svg
              aria-hidden="true"
              viewBox="0 0 24 24"
              className="w-3.5 h-3.5 shrink-0"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <circle cx="12" cy="12" r="9" />
              <path d="M12 7v5l3 2" />
            </svg>
            <span>{t.appearance.countdownBadge}</span>
          </span>
          <span className="font-semibold text-[#181A1F] truncate">{label}</span>
          {config.countdown_target_at && (
            <span className="hidden md:inline font-mono-tabular text-xs text-[#4E5563]">
              · {formatDateTime(config.countdown_target_at, locale)}
            </span>
          )}
        </div>

        <div className="flex items-center gap-1.5 shrink-0 font-mono-tabular text-xs">
          <span className="px-2 py-1 rounded-md bg-[#FFFFFF]/90 text-[#1D3557] font-bold">
            {remaining.days}
            <span className="font-normal text-[#4E5563] ml-0.5">{t.appearance.unitDays}</span>
          </span>
          <span className="px-2 py-1 rounded-md bg-[#FFFFFF]/90 text-[#1D3557] font-bold">
            {pad(remaining.hours)}
            <span className="font-normal text-[#4E5563] ml-0.5">{t.appearance.unitHours}</span>
          </span>
          <span className="px-2 py-1 rounded-md bg-[#FFFFFF]/90 text-[#1D3557] font-bold">
            {pad(remaining.minutes)}
            <span className="font-normal text-[#4E5563] ml-0.5">{t.appearance.unitMins}</span>
          </span>
          <span className="px-2 py-1 rounded-md bg-[#FFFFFF]/90 text-[#1D3557] font-bold">
            {pad(remaining.seconds)}
            <span className="font-normal text-[#4E5563] ml-0.5">{t.appearance.unitSecs}</span>
          </span>
        </div>
      </div>
    </div>
  );
};
