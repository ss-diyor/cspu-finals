import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useI18n } from '../../i18n';
import type { QuizSession } from '../../types/quiz';
import { quizService } from '../../services/quizService';
import { BrandLoader } from '../../components/BrandLoader';
import { LiquidSegmentedControl } from '../../components/LiquidSegmentedControl';
import { SessionRowCard } from '../../components/SessionRowCard';

interface SessionsTabProps {
  onOpenMonitor: (sessionId: string) => void;
}

type SessionListFilter = 'all' | 'active' | 'finished';

export const SessionsTab: React.FC<SessionsTabProps> = ({ onOpenMonitor }) => {
  const { t, errorText } = useI18n();
  const [sessions, setSessions] = useState<QuizSession[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [statusFilter, setStatusFilter] = useState<SessionListFilter>('all');
  const [groupFilter, setGroupFilter] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState('');

  const load = useCallback(
    async (silent = false) => {
      if (silent) setRefreshing(true);
      else setLoading(true);
      try {
        setSessions(await quizService.listSessions());
        setError(null);
      } catch (err) {
        setError(errorText(err));
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [errorText]
  );

  useEffect(() => {
    void load(false);
  }, [load]);

  const activeCount = useMemo(
    () => sessions.filter((s) => s.status !== 'finished').length,
    [sessions]
  );
  const finishedCount = sessions.length - activeCount;

  const totalParticipants = useMemo(
    () => sessions.reduce((sum, s) => sum + (s.participant_count ?? 0), 0),
    [sessions]
  );

  const groupNames = useMemo(() => {
    const unique = new Set<string>();
    for (const s of sessions) {
      if (s.group_name) unique.add(s.group_name);
    }
    return Array.from(unique).sort((a, b) => a.localeCompare(b));
  }, [sessions]);

  const filteredSessions = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return sessions.filter((s) => {
      if (statusFilter === 'active' && s.status === 'finished') return false;
      if (statusFilter === 'finished' && s.status !== 'finished') return false;
      if (groupFilter !== 'all' && s.group_name !== groupFilter) return false;
      if (!q) return true;
      const haystack = [
        s.title,
        s.quiz_title ?? '',
        s.group_name ?? '',
        ...(s.selected_variants ?? []),
      ]
        .join(' ')
        .toLowerCase();
      return haystack.includes(q);
    });
  }, [sessions, statusFilter, groupFilter, searchQuery]);

  return (
    <div className="space-y-5 sm:space-y-6">
      {/* Header Row */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-academic text-2xl sm:text-3xl font-semibold text-[#181A1F]">
            {t.admin.navSessions}
          </h1>
          <p className="text-sm text-[#4E5563] mt-1 max-w-2xl">{t.admin.sessionsLead}</p>
        </div>

        <button
          type="button"
          disabled={loading || refreshing}
          onClick={() => void load(true)}
          className="btn-secondary text-xs sm:text-sm py-2 px-3.5 shrink-0"
        >
          <svg
            aria-hidden="true"
            viewBox="0 0 24 24"
            className={`w-4 h-4 shrink-0 ${refreshing ? 'animate-spin' : ''}`}
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path d="M21 12a9 9 0 1 1-2.64-6.36L21 8" />
            <path d="M21 3v5h-5" />
          </svg>
          <span>{t.adminPro.refreshBtn}</span>
        </button>
      </div>

      {error && (
        <div role="alert" className="rounded-md bg-[#F8E8E8] text-[#9E2A2B] px-4 py-3 text-sm">
          {error}
        </div>
      )}

      {loading ? (
        <div className="sheet rounded-xl p-12">
          <BrandLoader size="sm" />
        </div>
      ) : sessions.length === 0 ? (
        <div className="sheet rounded-xl p-12 text-center text-sm text-[#4E5563]">
          {t.app.noData}
        </div>
      ) : (
        <div className="space-y-4">
          {/* Compact 3-Metric Summary Strip */}
          <div className="grid grid-cols-3 gap-2.5 sm:gap-3.5">
            <div className="sheet rounded-xl px-4 py-3 sm:px-5 sm:py-3.5">
              <div className="text-[11px] font-medium text-[#767D8A] truncate">
                {t.admin.sessionsStatTotal}
              </div>
              <div className="font-mono-tabular text-xl sm:text-2xl font-bold text-[#181A1F] mt-0.5">
                {sessions.length}
              </div>
            </div>
            <div className="sheet rounded-xl px-4 py-3 sm:px-5 sm:py-3.5">
              <div className="text-[11px] font-medium text-[#767D8A] truncate">
                {t.admin.sessionsStatActive}
              </div>
              <div
                className={`font-mono-tabular text-xl sm:text-2xl font-bold mt-0.5 ${
                  activeCount > 0 ? 'text-[#1F6B48]' : 'text-[#181A1F]'
                }`}
              >
                {activeCount}
              </div>
            </div>
            <div className="sheet rounded-xl px-4 py-3 sm:px-5 sm:py-3.5">
              <div className="text-[11px] font-medium text-[#767D8A] truncate">
                {t.admin.sessionsStatParticipants}
              </div>
              <div className="font-mono-tabular text-xl sm:text-2xl font-bold text-[#1D3557] mt-0.5">
                {totalParticipants}
              </div>
            </div>
          </div>

          {/* Filter & Search Toolbar */}
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <LiquidSegmentedControl
              value={statusFilter}
              onChange={setStatusFilter}
              options={[
                { value: 'all', label: `${t.app.all} (${sessions.length})` },
                {
                  value: 'active',
                  label: `${t.admin.sessionsFilterActive} (${activeCount})`,
                },
                {
                  value: 'finished',
                  label: `${t.admin.sessionsFilterFinished} (${finishedCount})`,
                },
              ]}
              className="inline-flex gap-1 self-start"
              itemClassName="px-3 py-1.5 text-xs font-semibold"
            />

            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 w-full lg:w-auto">
              {groupNames.length >= 2 && (
                <div className="relative sm:w-44">
                  <select
                    aria-label={t.admin.sessionsAllGroups}
                    value={groupFilter}
                    onChange={(e) => setGroupFilter(e.target.value)}
                    className="field-input text-xs sm:text-sm py-2 pr-8 w-full cursor-pointer"
                  >
                    <option value="all">{t.admin.sessionsAllGroups}</option>
                    {groupNames.map((gName) => (
                      <option key={gName} value={gName}>
                        {gName}
                      </option>
                    ))}
                  </select>
                  <svg
                    aria-hidden="true"
                    viewBox="0 0 24 24"
                    className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-[#767D8A]"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2.2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  >
                    <path d="m6 9 6 6 6-6" />
                  </svg>
                </div>
              )}

              <div className="w-full sm:w-64 lg:w-72">
                <input
                  type="search"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder={t.admin.sessionsSearchPlaceholder}
                  className="field-input text-xs sm:text-sm py-2"
                />
              </div>
            </div>
          </div>

          {/* Session Cards List */}
          {filteredSessions.length === 0 ? (
            <div className="sheet rounded-xl p-8 text-center text-sm text-[#767D8A]">
              {t.admin.sessionsEmptyFilter}
            </div>
          ) : (
            <div className="space-y-3">
              {filteredSessions.map((s) => (
                <SessionRowCard
                  key={s.id}
                  session={s}
                  showGroup
                  onOpenMonitor={onOpenMonitor}
                />
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
