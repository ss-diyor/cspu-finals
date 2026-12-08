import React, { useMemo, useState } from 'react';
import { useI18n } from '../i18n';
import type { GroupRosterStudent, SessionStatistics } from '../types/quiz';
import { formatDateTime, formatDurationMs, optionLetter } from '../lib/format';
import { exportLeaderboardCsv, exportQuestionStatsCsv } from '../lib/csvExport';
import { matchAbsentRosterStudents } from '../lib/backupAndRoster';
import { LiquidSegmentedControl } from './LiquidSegmentedControl';
import { ExamStatementPrintView } from './ExamStatementPrintView';
import { QuestionIndexLabel, QuestionWatermark } from './QuestionWatermark';

interface StatisticsViewProps {
  stats: SessionStatistics;
  onRefresh?: () => void;
  refreshing?: boolean;
  showExport?: boolean;
  groupRoster?: GroupRosterStudent[];
  defaultSubject?: string;
}

export const StatisticsView: React.FC<StatisticsViewProps> = ({
  stats,
  onRefresh,
  refreshing = false,
  showExport = true,
  groupRoster = [],
  defaultSubject = '',
}) => {
  const { t, locale } = useI18n();
  const [tab, setTab] = useState<'leaderboard' | 'questions'>('leaderboard');
  const [statementOpen, setStatementOpen] = useState(false);

  const absentStudents = useMemo(
    () => matchAbsentRosterStudents(groupRoster, stats.leaderboard),
    [groupRoster, stats.leaderboard]
  );

  const hardestQuestions = useMemo(() => {
    return [...stats.questions]
      .filter((q) => q.answered_count > 0 || stats.summary.participant_count > 0)
      .sort((a, b) => a.accuracy_pct - b.accuracy_pct)
      .slice(0, 3);
  }, [stats.questions, stats.summary.participant_count]);

  if (statementOpen && showExport) {
    return (
      <ExamStatementPrintView
        stats={stats}
        groupRoster={groupRoster}
        defaultSubject={defaultSubject}
        onClose={() => setStatementOpen(false)}
      />
    );
  }

  return (
    <div className="space-y-6">
      {/* Header Sheet */}
      <div className="sheet rounded-lg p-6 sm:p-8">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <div className="flex flex-wrap items-center gap-2 text-xs font-medium text-[#4E5563] mb-2">
              <span className="px-2.5 py-1 rounded bg-[#E7EEF6] text-[#1D3557] font-mono-tabular">
                {stats.group_code}
              </span>
              <span>{stats.group_name}</span>
              <span className="text-[#767D8A]">·</span>
              <span>{t.modes[stats.mode]}</span>
              <span className="text-[#767D8A]">·</span>
              <span>{t.status[stats.status]}</span>
            </div>
            <h2 className="font-academic text-2xl sm:text-3xl font-semibold text-[#181A1F]">
              {stats.session_title}
            </h2>
            <p className="text-sm text-[#4E5563] mt-1">
              {stats.quiz_title}
              {stats.finished_at && (
                <span className="text-[#767D8A]"> · {formatDateTime(stats.finished_at, locale)}</span>
              )}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {onRefresh && (
              <button
                type="button"
                onClick={onRefresh}
                disabled={refreshing}
                className="btn-secondary text-sm"
              >
                {refreshing ? t.app.loading : t.stats.refreshStats}
              </button>
            )}
            {showExport && (
              <>
                <button
                  type="button"
                  onClick={() => setStatementOpen(true)}
                  className="btn-primary text-sm"
                >
                  {t.examSheet.openBtn}
                </button>
                <button
                  type="button"
                  onClick={() => exportLeaderboardCsv(stats)}
                  className="btn-secondary text-sm"
                >
                  {t.stats.exportLeaderboard}
                </button>
                <button
                  type="button"
                  onClick={() => exportQuestionStatsCsv(stats)}
                  className="btn-secondary text-sm"
                >
                  {t.stats.exportQuestions}
                </button>
              </>
            )}
          </div>
        </div>

        {/* Summary KPI Strip */}
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3 mt-6">
          <div className="surface-inset rounded-md p-4">
            <div className="text-xs text-[#767D8A] font-medium">{t.stats.participants}</div>
            <div className="font-mono-tabular text-2xl font-semibold text-[#181A1F] mt-1">
              {stats.summary.participant_count}
            </div>
            {stats.mode === 'self_paced' && (
              <div className="text-xs text-[#4E5563] mt-0.5">
                {t.stats.completed}: {stats.summary.completed_count}
              </div>
            )}
          </div>

          <div className="surface-inset rounded-md p-4">
            <div className="text-xs text-[#767D8A] font-medium">{t.stats.avgScore}</div>
            <div className="font-mono-tabular text-2xl font-semibold text-[#181A1F] mt-1">
              {stats.summary.avg_correct}
              <span className="text-sm font-normal text-[#767D8A]"> / {stats.summary.total_questions}</span>
            </div>
          </div>

          <div className="surface-inset rounded-md p-4">
            <div className="text-xs text-[#767D8A] font-medium">{t.stats.avgAccuracy}</div>
            <div className="font-mono-tabular text-2xl font-semibold text-[#1D3557] mt-1">
              {stats.summary.avg_accuracy_pct}%
            </div>
          </div>

          <div className="surface-inset rounded-md p-4">
            <div className="text-xs text-[#767D8A] font-medium">{t.stats.highestScore}</div>
            <div className="font-mono-tabular text-2xl font-semibold text-[#1F6B48] mt-1">
              {stats.summary.highest_correct}
              <span className="text-sm font-normal text-[#767D8A]"> / {stats.summary.total_questions}</span>
            </div>
          </div>

          <div className="surface-inset rounded-md p-4 col-span-2 sm:col-span-1">
            <div className="text-xs text-[#767D8A] font-medium">{t.stats.avgSpeed}</div>
            <div className="font-mono-tabular text-2xl font-semibold text-[#181A1F] mt-1">
              {formatDurationMs(stats.summary.avg_response_time_ms)}
            </div>
          </div>
        </div>
      </div>

      {/* Tab Navigation */}
      <div className="flex items-center gap-2">
        <LiquidSegmentedControl
          value={tab}
          onChange={setTab}
          options={[
            { value: 'leaderboard', label: `${t.stats.tabLeaderboard} (${stats.leaderboard.length})` },
            { value: 'questions', label: `${t.stats.tabQuestions} (${stats.questions.length})` },
          ]}
          className="inline-flex gap-1"
          itemClassName="px-4 py-2 text-sm font-semibold"
        />
      </div>

      {/* Tab 1: Leaderboard */}
      {tab === 'leaderboard' && (
        <div className="sheet rounded-lg p-4 sm:p-6 overflow-x-auto">
          {stats.leaderboard.length === 0 ? (
            <p className="text-sm text-[#767D8A] py-8 text-center">{t.app.noData}</p>
          ) : (
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="text-xs uppercase tracking-wider text-[#767D8A]">
                  <th className="py-3 px-3 font-medium">{t.stats.rank}</th>
                  <th className="py-3 px-3 font-medium">{t.stats.student}</th>
                  <th className="py-3 px-3 font-medium text-right">{t.stats.correct}</th>
                  <th className="py-3 px-3 font-medium text-right">{t.stats.incorrect}</th>
                  <th className="py-3 px-3 font-medium text-right">{t.stats.unanswered}</th>
                  <th className="py-3 px-3 font-medium text-right">{t.stats.accuracy}</th>
                  <th className="py-3 px-3 font-medium text-right">{t.stats.totalTime}</th>
                  <th className="py-3 px-3 font-medium text-right">{t.stats.avgTime}</th>
                </tr>
              </thead>
              <tbody className="text-sm">
                {stats.leaderboard.map((row, idx) => (
                  <tr
                    key={row.participant_id}
                    className={`rounded-md ${
                      row.is_me
                        ? 'bg-[#E7EEF6]'
                        : idx % 2 === 0
                          ? 'bg-[#F8F7F3]'
                          : 'bg-[#FFFFFF]'
                    }`}
                  >
                    <td className="py-3.5 px-3 font-mono-tabular font-semibold text-[#181A1F] rounded-l-md">
                      {row.rank}
                    </td>
                    <td className="py-3.5 px-3">
                      <div className="flex items-center gap-2">
                        <span className="font-medium text-[#181A1F]">{row.display_name}</span>
                        {row.assigned_variant && (
                          <span className="text-xs font-mono-tabular px-2 py-0.5 rounded bg-[#EFEDE6] text-[#4E5563]">
                            {t.admin.variantLabel} {row.assigned_variant}
                          </span>
                        )}
                        {row.is_me && (
                          <span className="text-xs font-medium px-2 py-0.5 rounded bg-[#1D3557] text-[#FFFFFF]">
                            {t.stats.youBadge}
                          </span>
                        )}
                      </div>
                      {row.student_identifier && (
                        <div className="text-xs text-[#767D8A] font-mono-tabular mt-0.5">
                          {row.student_identifier}
                        </div>
                      )}
                    </td>
                    <td className="py-3.5 px-3 text-right font-mono-tabular font-semibold text-[#1F6B48]">
                      {row.correct_count} / {row.total_questions}
                    </td>
                    <td className="py-3.5 px-3 text-right font-mono-tabular text-[#9E2A2B]">
                      {row.incorrect_count}
                    </td>
                    <td className="py-3.5 px-3 text-right font-mono-tabular text-[#767D8A]">
                      {row.unanswered_count}
                    </td>
                    <td className="py-3.5 px-3 text-right">
                      <div className="inline-flex items-center gap-2.5 justify-end">
                        <span className="hidden sm:inline-block w-16 h-1.5 rounded-full bg-[#E5E2D9] overflow-hidden">
                          <span
                            className="block h-full rounded-full bg-[#1D3557]"
                            style={{ width: `${Math.min(100, row.accuracy_pct)}%` }}
                          />
                        </span>
                        <span className="font-mono-tabular font-medium text-[#181A1F] w-12 text-right">
                          {row.accuracy_pct}%
                        </span>
                      </div>
                    </td>
                    <td className="py-3.5 px-3 text-right font-mono-tabular text-[#181A1F]">
                      {formatDurationMs(row.total_time_ms)}
                    </td>
                    <td className="py-3.5 px-3 text-right font-mono-tabular text-[#4E5563] rounded-r-md">
                      {formatDurationMs(row.avg_time_ms)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}

          {/* Absent Students Comparison from Permanent Group Roster */}
          {groupRoster.length > 0 && (
            <div className="mt-6 pt-5 border-t border-[#EFEDE6] space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="font-academic text-lg font-semibold text-[#181A1F]">
                    {t.roster.absentHeading}
                  </h3>
                  <p className="text-xs text-[#4E5563]">
                    {t.roster.attendanceSummary
                      .replace('{attended}', String(groupRoster.length - absentStudents.length))
                      .replace('{total}', String(groupRoster.length))}
                  </p>
                </div>
                <span
                  className={`font-mono-tabular text-xs font-semibold px-2.5 py-1 rounded-full ${
                    absentStudents.length === 0
                      ? 'bg-[#E5F2EC] text-[#1F6B48]'
                      : 'bg-[#F8E8E8] text-[#9E2A2B]'
                  }`}
                >
                  {absentStudents.length === 0
                    ? t.roster.allAttendedBadge
                    : t.roster.absentCountBadge.replace('{count}', String(absentStudents.length))}
                </span>
              </div>

              {absentStudents.length > 0 && (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                  {absentStudents.map((st) => (
                    <div
                      key={st.id}
                      className="rounded-md bg-[#F8E8E8]/60 px-3.5 py-2.5 flex items-center justify-between gap-2 text-sm"
                    >
                      <span className="font-medium text-[#181A1F] truncate">{st.full_name}</span>
                      {st.student_identifier && (
                        <span className="font-mono-tabular text-xs text-[#767D8A] shrink-0">
                          {st.student_identifier}
                        </span>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* Tab 2: Question Analysis */}
      {tab === 'questions' && (
        <div className="space-y-5">
          {hardestQuestions.length > 0 && stats.summary.participant_count > 0 && (
            <div className="sheet rounded-lg p-6">
              <h3 className="font-academic text-lg font-semibold text-[#181A1F] mb-3">
                {t.stats.hardestQuestions}
              </h3>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                {hardestQuestions.map((q) => (
                  <div
                    key={q.question_id}
                    className="relative overflow-hidden surface-inset rounded-lg p-4"
                  >
                    <QuestionWatermark number={q.index + 1} size="sm" />
                    <div className="relative z-10 flex items-center justify-between text-xs mb-1.5">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <QuestionIndexLabel
                          label={t.room.questionOf}
                          number={q.index + 1}
                          size="sm"
                        />
                        {q.bank_number != null && (
                          <span className="font-mono-tabular text-[11px] text-[#767D8A]">
                            ({t.admin.bankNumberTag.replace('{num}', String(q.bank_number))})
                          </span>
                        )}
                      </div>
                      <span className="font-mono-tabular font-semibold text-[#9E2A2B]">
                        {q.accuracy_pct}%
                      </span>
                    </div>
                    <p className="relative z-10 text-sm text-[#181A1F] line-clamp-2">{q.prompt}</p>
                  </div>
                ))}
              </div>
            </div>
          )}

          {stats.questions.map((q) => {
            const totalVotes = Math.max(1, q.answered_count);
            const denominator = q.assigned_count ?? stats.summary.participant_count;
            return (
              <div
                key={q.question_id}
                className="relative overflow-hidden sheet rounded-xl p-6"
              >
                <QuestionWatermark number={q.index + 1} size="md" />
                <div className="relative z-10 flex flex-wrap items-start justify-between gap-4 mb-4">
                  <div className="max-w-3xl">
                    <div className="flex flex-wrap items-center gap-2 mb-1.5">
                      <QuestionIndexLabel label={t.room.questionOf} number={q.index + 1} />
                      {q.variant && (
                        <span className="font-mono-tabular text-xs px-2 py-0.5 rounded bg-[#E7EEF6] text-[#1D3557] font-medium">
                          {t.admin.variantLabel} {q.variant}
                        </span>
                      )}
                      {q.bank_number != null && (
                        <span className="font-mono-tabular text-xs px-2 py-0.5 rounded bg-[#EFEDE6] text-[#4E5563]">
                          {t.admin.bankNumberTag.replace('{num}', String(q.bank_number))}
                        </span>
                      )}
                    </div>
                    <h4 className="text-base sm:text-lg font-medium text-[#181A1F] leading-relaxed">
                      {q.prompt}
                    </h4>
                  </div>

                  <div className="flex items-center gap-3 text-xs font-mono-tabular">
                    <span className="px-2.5 py-1 rounded bg-[#E5F2EC] text-[#1F6B48] font-medium">
                      {q.accuracy_pct}% ({q.correct_count}/{denominator})
                    </span>
                    <span className="px-2.5 py-1 rounded bg-[#EFEDE6] text-[#4E5563]">
                      {formatDurationMs(q.avg_time_ms)}
                    </span>
                  </div>
                </div>

                <div className="space-y-2.5">
                  {q.options.map((opt, oIdx) => {
                    const pct = q.answered_count > 0 ? Math.round((opt.vote_count / totalVotes) * 100) : 0;
                    return (
                      <div
                        key={opt.id}
                        className={`rounded-md p-3.5 ${
                          opt.is_correct ? 'bg-[#E5F2EC]' : 'bg-[#F6F5F0]'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-3">
                          <div className="flex items-center gap-3 min-w-0">
                            <span
                              className={`w-6 h-6 rounded text-xs font-mono-tabular font-semibold flex items-center justify-center shrink-0 ${
                                opt.is_correct
                                  ? 'bg-[#1F6B48] text-[#FFFFFF]'
                                  : 'bg-[#E5E2D9] text-[#4E5563]'
                              }`}
                            >
                              {optionLetter(oIdx)}
                            </span>
                            <span className="text-sm text-[#181A1F] font-medium">{opt.text}</span>
                            {opt.is_correct && (
                              <span className="text-xs font-medium text-[#1F6B48] shrink-0">
                                ({t.stats.correctOptionBadge})
                              </span>
                            )}
                          </div>
                          <span className="font-mono-tabular text-xs font-semibold text-[#4E5563] shrink-0">
                            {opt.vote_count} ({pct}%)
                          </span>
                        </div>

                        <div className="h-1.5 w-full rounded-full bg-[#FFFFFF]/80 mt-2.5 overflow-hidden">
                          <div
                            className="h-full rounded-full"
                            style={{
                              width: `${pct}%`,
                              backgroundColor: opt.is_correct ? '#1F6B48' : '#767D8A',
                            }}
                          />
                        </div>

                        {stats.show_who_voted && opt.voters.length > 0 && (
                          <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
                            <span className="text-xs text-[#767D8A] mr-1">{t.room.votedBy}:</span>
                            {opt.voters.map((voter, vIdx) => (
                              <span
                                key={`${opt.id}-${vIdx}`}
                                className="text-xs px-2 py-0.5 rounded bg-[#FFFFFF] text-[#4E5563]"
                              >
                                {voter}
                              </span>
                            ))}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>

                {q.explanation && (
                  <div className="mt-4 bg-[#F2F0EA] rounded-md p-4 pl-5 relative overflow-hidden">
                    <span className="absolute left-0 top-0 bottom-0 w-1 bg-[#1D3557]" />
                    <div className="text-xs uppercase tracking-wider font-medium text-[#1D3557] mb-1">
                      {t.room.explanationHeading}
                    </div>
                    <p className="text-sm text-[#181A1F] leading-relaxed">{q.explanation}</p>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
