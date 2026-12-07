import React from 'react';
import { useI18n } from '../i18n';
import type { QuestionSelectionMode, QuizSession } from '../types/quiz';
import { formatDateTime } from '../lib/format';

interface SessionRowCardProps {
  session: QuizSession;
  showGroup?: boolean;
  onOpenMonitor: (sessionId: string) => void;
  onDelete?: (session: QuizSession) => void;
}

export const SessionRowCard: React.FC<SessionRowCardProps> = ({
  session: s,
  showGroup = true,
  onOpenMonitor,
  onDelete,
}) => {
  const { t, locale } = useI18n();

  const isLive = s.status === 'active' || s.status === 'revealing';
  const isPending = s.status === 'lobby' || s.status === 'paused';

  const selectionShortLabel = (mode?: QuestionSelectionMode) => {
    if (mode === 'random_all') return t.admin.selShortRandomAll;
    if (mode === 'range_shuffled') return t.admin.selShortRangeShuffled;
    return t.admin.selShortRangeOrdered;
  };

  const questionTotal = s.question_count ?? s.question_order.length;
  const participantTotal = s.participant_count ?? 0;

  return (
    <article className="sheet rounded-xl relative overflow-hidden p-4 sm:p-5 pl-5 sm:pl-6 transition-all duration-150 hover:-translate-y-[1px]">
      {/* Subtle vertical status accent rail on left edge */}
      <span
        aria-hidden="true"
        className="absolute left-0 top-3.5 bottom-3.5 w-[3.5px] rounded-r-full"
        style={{
          backgroundColor: isLive
            ? 'var(--correct)'
            : isPending
              ? 'var(--warning)'
              : 'var(--bg-track-off)',
        }}
      />

      {/* Strict horizontal layout: left content wraps internally, right CTA stays pinned right */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3.5 sm:gap-5">
        <div className="flex-1 min-w-0 space-y-2">
          {/* Tier 1: Core identity badges (Status + Group + Mode + optional Deadline) */}
          <div className="flex flex-wrap items-center gap-1.5 text-[11.5px]">
            <span
              className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-md font-semibold ${
                isLive
                  ? 'bg-[#E5F2EC] text-[#1F6B48]'
                  : isPending
                    ? 'bg-[#F7EFE1] text-[#9A6316]'
                    : 'bg-[#EFEDE6] text-[#4E5563]'
              }`}
            >
              <span
                aria-hidden="true"
                className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                  isLive ? 'bg-[#1F6B48] animate-pulse' : ''
                }`}
                style={
                  !isLive
                    ? {
                        backgroundColor: isPending
                          ? 'var(--warning)'
                          : 'var(--ink-muted)',
                      }
                    : undefined
                }
              />
              <span>{t.status[s.status]}</span>
            </span>

            {showGroup && s.group_name && (
              <span className="font-mono-tabular px-2.5 py-0.5 rounded-md bg-[#E7EEF6] text-[#1D3557] font-semibold">
                {s.group_name}
              </span>
            )}

            <span className="px-2.5 py-0.5 rounded-md bg-[#F2F0EA] text-[#4E5563] font-medium">
              {t.modes[s.mode]}
            </span>

            {s.closes_at && s.status !== 'finished' && (
              <span className="inline-flex items-center gap-1 font-mono-tabular px-2 py-0.5 rounded-md bg-[#F7EFE1] text-[#9A6316] font-medium">
                <svg
                  aria-hidden="true"
                  viewBox="0 0 24 24"
                  className="w-3 h-3 shrink-0"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <circle cx="12" cy="12" r="9" />
                  <path d="M12 7v5l3 2" />
                </svg>
                <span>{formatDateTime(s.closes_at, locale)}</span>
              </span>
            )}
          </div>

          {/* Tier 2: Focal Title + Quiz Subject */}
          <div className="space-y-0.5">
            <h3 className="font-academic text-base sm:text-[18.5px] font-semibold text-[#181A1F] leading-snug break-words">
              {s.title}
            </h3>
            {s.quiz_title && (
              <div className="inline-flex items-center gap-1.5 text-xs text-[#4E5563] max-w-full">
                <svg
                  aria-hidden="true"
                  viewBox="0 0 24 24"
                  className="w-3.5 h-3.5 shrink-0 text-[#767D8A]"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.9"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <path d="M4 19.5v-15A2.5 2.5 0 0 1 6.5 2H20v20H6.5a2.5 2.5 0 0 1 0-5H20" />
                </svg>
                <span className="truncate">{s.quiz_title}</span>
              </div>
            )}
          </div>

          {/* Tier 3: Structured Scannable Specs & Timestamp Strip */}
          <div className="flex flex-wrap items-center gap-x-3.5 gap-y-1.5 pt-0.5 text-xs text-[#4E5563]">
            {/* Participants */}
            <span className="inline-flex items-center gap-1.5">
              <svg
                aria-hidden="true"
                viewBox="0 0 24 24"
                className="w-3.5 h-3.5 shrink-0 text-[#767D8A]"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.9"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" />
                <circle cx="9" cy="7" r="3.5" />
                <path d="M22 21v-2a4 4 0 0 0-3-3.87" />
                <path d="M16 3.13a3.5 3.5 0 0 1 0 6.75" />
              </svg>
              <span className="text-[#767D8A]">{t.stats.participants}:</span>
              <span className="font-mono-tabular font-semibold text-[#181A1F]">
                {participantTotal}
              </span>
            </span>

            {/* Question Count & Selection Mode */}
            <span className="inline-flex items-center gap-1.5">
              <svg
                aria-hidden="true"
                viewBox="0 0 24 24"
                className="w-3.5 h-3.5 shrink-0 text-[#767D8A]"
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
              <span className="font-mono-tabular font-semibold text-[#181A1F]">
                {questionTotal}
              </span>
              <span className="text-[#767D8A]">{t.adminPro.questionsUnit}</span>
              <span className="text-[#767D8A]">·</span>
              <span>{selectionShortLabel(s.question_selection_mode)}</span>
            </span>

            {/* Date & Time */}
            <span className="inline-flex items-center gap-1.5 font-mono-tabular text-[#767D8A]">
              <svg
                aria-hidden="true"
                viewBox="0 0 24 24"
                className="w-3.5 h-3.5 shrink-0"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.9"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <rect x="3" y="5" width="18" height="16" rx="2.5" />
                <path d="M8 3v4" />
                <path d="M16 3v4" />
                <path d="M3 10h18" />
              </svg>
              <span>{formatDateTime(s.created_at, locale)}</span>
            </span>

            {/* Optional Compact Config Pills */}
            {(s.question_range_start || s.question_range_end) && (
              <span className="font-mono-tabular text-[11px] px-2 py-0.5 rounded bg-[#E7EEF6] text-[#1D3557] font-medium">
                {t.admin.rangeBadge
                  .replace('{start}', String(s.question_range_start ?? 1))
                  .replace('{end}', String(s.question_range_end ?? '?'))}
              </span>
            )}
            {s.selected_variants && s.selected_variants.length > 0 && (
              <span className="font-mono-tabular text-[11px] px-2 py-0.5 rounded bg-[#E7EEF6] text-[#1D3557] font-medium">
                {t.admin.variantLabel}: {s.selected_variants.join(', ')}
              </span>
            )}
            {s.assign_variant_per_participant && (
              <span className="text-[11px] px-2 py-0.5 rounded bg-[#E7EEF6] text-[#1D3557] font-medium">
                {t.admin.ticketModeBadge}
              </span>
            )}
            {s.randomize_per_participant && !s.assign_variant_per_participant && (
              <span className="text-[11px] px-2 py-0.5 rounded bg-[#E7EEF6] text-[#1D3557] font-medium">
                {t.admin.perStudentBadge}
              </span>
            )}
          </div>
        </div>

        {/* Strict Right-Pinned Action Column — never drops to the left edge */}
        <div className="shrink-0 flex items-center justify-end gap-2 self-end sm:self-center">
          {onDelete && (
            <button
              type="button"
              onClick={() => onDelete(s)}
              className="btn-ghost text-xs py-2 px-2.5 text-[#9E2A2B] hover:bg-[#F8E8E8] whitespace-nowrap shrink-0"
            >
              {t.app.delete}
            </button>
          )}
          <button
            type="button"
            onClick={() => onOpenMonitor(s.id)}
            className="btn-primary text-xs sm:text-sm py-2.5 px-4 whitespace-nowrap shrink-0"
          >
            {t.admin.openMonitor}
          </button>
        </div>
      </div>
    </article>
  );
};
