import React, { useCallback, useEffect, useState } from 'react';
import { useI18n } from '../../i18n';
import type { QuizSession } from '../../types/quiz';
import { quizService } from '../../services/quizService';
import { formatDateTime } from '../../lib/format';
import { BrandLoader } from '../../components/BrandLoader';

interface SessionsTabProps {
  onOpenMonitor: (sessionId: string) => void;
}

export const SessionsTab: React.FC<SessionsTabProps> = ({ onOpenMonitor }) => {
  const { t, locale, errorText } = useI18n();
  const [sessions, setSessions] = useState<QuizSession[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      setSessions(await quizService.listSessions());
      setError(null);
    } catch (err) {
      setError(errorText(err));
    } finally {
      setLoading(false);
    }
  }, [errorText]);

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-academic text-2xl sm:text-3xl font-semibold text-[#181A1F]">
          {t.admin.navSessions}
        </h1>
      </div>

      {error && (
        <div role="alert" className="rounded-md bg-[#F8E8E8] text-[#9E2A2B] px-4 py-3 text-sm">
          {error}
        </div>
      )}

      {loading ? (
        <div className="sheet rounded-lg p-12">
          <BrandLoader size="sm" />
        </div>
      ) : sessions.length === 0 ? (
        <div className="sheet rounded-lg p-12 text-center text-sm text-[#4E5563]">
          {t.app.noData}
        </div>
      ) : (
        <div className="space-y-3">
          {sessions.map((s) => (
            <div
              key={s.id}
              className="sheet rounded-lg p-5 flex flex-wrap items-center justify-between gap-4"
            >
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  {s.group_name && (
                    <span className="px-2.5 py-0.5 rounded bg-[#E7EEF6] text-[#1D3557] font-medium">
                      {s.group_name}
                    </span>
                  )}
                  <span className="px-2 py-0.5 rounded bg-[#EFEDE6] text-[#181A1F]">
                    {t.modes[s.mode]}
                  </span>
                  <span
                    className={`px-2 py-0.5 rounded font-medium ${
                      s.status === 'active' || s.status === 'revealing'
                        ? 'bg-[#E5F2EC] text-[#1F6B48]'
                        : 'bg-[#EFEDE6] text-[#4E5563]'
                    }`}
                  >
                    {t.status[s.status]}
                  </span>
                  <span className="font-mono-tabular px-2 py-0.5 rounded bg-[#F6F5F0] text-[#4E5563]">
                    {s.question_count ?? s.question_order.length} ·{' '}
                    {s.question_selection_mode === 'random_all'
                      ? t.admin.selShortRandomAll
                      : s.question_selection_mode === 'range_shuffled'
                        ? t.admin.selShortRangeShuffled
                        : t.admin.selShortRangeOrdered}
                  </span>
                  {s.selected_variants && s.selected_variants.length > 0 && (
                    <span className="font-mono-tabular px-2 py-0.5 rounded bg-[#E7EEF6] text-[#1D3557]">
                      {t.admin.variantLabel}: {s.selected_variants.join(', ')}
                    </span>
                  )}
                  {s.assign_variant_per_participant && (
                    <span className="px-2 py-0.5 rounded bg-[#E7EEF6] text-[#1D3557] font-medium">
                      {t.admin.ticketModeBadge}
                    </span>
                  )}
                  {s.randomize_per_participant && !s.assign_variant_per_participant && (
                    <span className="px-2 py-0.5 rounded bg-[#E7EEF6] text-[#1D3557] font-medium">
                      {t.admin.perStudentBadge}
                    </span>
                  )}
                  <span className="font-mono-tabular text-[#767D8A]">
                    {t.stats.participants}: {s.participant_count ?? 0}
                  </span>
                  <span className="text-[#767D8A]">·</span>
                  <span className="text-[#767D8A]">{formatDateTime(s.created_at, locale)}</span>
                </div>
                <div className="font-academic text-lg font-semibold text-[#181A1F]">{s.title}</div>
                {s.quiz_title && <div className="text-xs text-[#4E5563]">{s.quiz_title}</div>}
              </div>

              <button
                type="button"
                onClick={() => onOpenMonitor(s.id)}
                className="btn-primary text-sm py-2 px-4"
              >
                {t.admin.openMonitor}
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
