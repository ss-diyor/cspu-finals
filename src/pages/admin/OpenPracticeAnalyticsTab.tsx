import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useI18n } from '../../i18n';
import type { OpenPracticeRun } from '../../types/quiz';
import { quizService } from '../../services/quizService';
import { exportPracticeRunsCsv } from '../../lib/backupAndRoster';
import { formatDateTime } from '../../lib/format';
import { BrandLoader } from '../../components/BrandLoader';
import { LiquidSegmentedControl } from '../../components/LiquidSegmentedControl';

type PeriodFilter = '7d' | '30d' | 'all';

function formatSecCompact(sec: number): string {
  const s = Math.max(0, Math.round(sec));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  if (m === 0) return `${rem}s`;
  return `${m}m ${String(rem).padStart(2, '0')}s`;
}

function toDayKey(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export const OpenPracticeAnalyticsTab: React.FC = () => {
  const { t, locale, errorText } = useI18n();
  const [runs, setRuns] = useState<OpenPracticeRun[]>([]);
  const [dbReady, setDbReady] = useState(true);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [clearing, setClearing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [period, setPeriod] = useState<PeriodFilter>('30d');
  const [quizFilter, setQuizFilter] = useState<string>('all');

  const load = useCallback(
    async (isRefresh = false) => {
      if (isRefresh) setRefreshing(true);
      else setLoading(true);
      try {
        const res = await quizService.listOpenPracticeRuns(500);
        setRuns(res.runs);
        setDbReady(res.dbReady);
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

  const quizOptions = useMemo(() => {
    const map = new Map<string, string>();
    for (const r of runs) {
      const key = r.quiz_id ?? r.quiz_title;
      if (!map.has(key)) map.set(key, r.quiz_title);
    }
    return Array.from(map.entries()).sort((a, b) => a[1].localeCompare(b[1]));
  }, [runs]);

  const filteredRuns = useMemo(() => {
    const nowMs = Date.now();
    const cutoff =
      period === '7d'
        ? nowMs - 7 * 24 * 60 * 60 * 1000
        : period === '30d'
          ? nowMs - 30 * 24 * 60 * 60 * 1000
          : 0;
    return runs.filter((r) => {
      if (cutoff > 0 && Date.parse(r.created_at) < cutoff) return false;
      if (quizFilter !== 'all' && (r.quiz_id ?? r.quiz_title) !== quizFilter) return false;
      return true;
    });
  }, [runs, period, quizFilter]);

  const summary = useMemo(() => {
    const totalAttempts = filteredRuns.length;
    const totalQuestions = filteredRuns.reduce((acc, r) => acc + r.answered_count, 0);
    const totalCorrect = filteredRuns.reduce((acc, r) => acc + r.correct_count, 0);
    const avgAccuracy =
      totalAttempts > 0
        ? Math.round(filteredRuns.reduce((acc, r) => acc + r.accuracy_pct, 0) / totalAttempts)
        : 0;
    const avgElapsed =
      totalAttempts > 0
        ? Math.round(filteredRuns.reduce((acc, r) => acc + r.elapsed_sec, 0) / totalAttempts)
        : 0;
    const timedCount = filteredRuns.filter((r) => r.timed).length;
    const retryCount = filteredRuns.filter((r) => r.is_retry_wrong).length;
    const uniqueQuizzes = new Set(filteredRuns.map((r) => r.quiz_id ?? r.quiz_title)).size;

    return {
      totalAttempts,
      totalQuestions,
      totalCorrect,
      avgAccuracy,
      avgElapsed,
      timedCount,
      retryCount,
      uniqueQuizzes,
    };
  }, [filteredRuns]);

  // 14-day daily activity chart data
  const dailySeries = useMemo(() => {
    const days: Array<{ key: string; label: string; attempts: number; questions: number }> = [];
    const byKey = new Map<string, { attempts: number; questions: number }>();

    for (let i = 13; i >= 0; i--) {
      const d = new Date(Date.now() - i * 24 * 60 * 60 * 1000);
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
      const label = `${String(d.getDate()).padStart(2, '0')}.${String(d.getMonth() + 1).padStart(2, '0')}`;
      const bucket = { attempts: 0, questions: 0 };
      byKey.set(key, bucket);
      days.push({ key, label, attempts: 0, questions: 0 });
    }

    for (const r of filteredRuns) {
      const k = toDayKey(r.created_at);
      const bucket = byKey.get(k);
      if (bucket) {
        bucket.attempts += 1;
        bucket.questions += r.answered_count;
      }
    }

    return days.map((d) => {
      const b = byKey.get(d.key)!;
      return { ...d, attempts: b.attempts, questions: b.questions };
    });
  }, [filteredRuns]);

  const maxDailyAttempts = Math.max(1, ...dailySeries.map((d) => d.attempts));

  // Per-quiz breakdown
  const subjectRows = useMemo(() => {
    const map = new Map<
      string,
      {
        key: string;
        title: string;
        subject: string;
        attempts: number;
        questions: number;
        accuracySum: number;
        elapsedSum: number;
        timedCount: number;
        retryCount: number;
        lastAt: string;
      }
    >();

    for (const r of filteredRuns) {
      const key = r.quiz_id ?? r.quiz_title;
      const existing = map.get(key);
      if (existing) {
        existing.attempts += 1;
        existing.questions += r.answered_count;
        existing.accuracySum += r.accuracy_pct;
        existing.elapsedSum += r.elapsed_sec;
        if (r.timed) existing.timedCount += 1;
        if (r.is_retry_wrong) existing.retryCount += 1;
        if (r.created_at > existing.lastAt) existing.lastAt = r.created_at;
      } else {
        map.set(key, {
          key,
          title: r.quiz_title,
          subject: r.quiz_subject,
          attempts: 1,
          questions: r.answered_count,
          accuracySum: r.accuracy_pct,
          elapsedSum: r.elapsed_sec,
          timedCount: r.timed ? 1 : 0,
          retryCount: r.is_retry_wrong ? 1 : 0,
          lastAt: r.created_at,
        });
      }
    }

    return Array.from(map.values())
      .map((item) => ({
        ...item,
        avgAccuracy: Math.round(item.accuracySum / item.attempts),
        avgElapsed: Math.round(item.elapsedSum / item.attempts),
      }))
      .sort((a, b) => b.attempts - a.attempts || b.questions - a.questions);
  }, [filteredRuns]);

  const handleClear = async () => {
    if (!window.confirm(t.practiceStats.clearConfirm)) return;
    setClearing(true);
    try {
      await quizService.clearOpenPracticeRuns();
      await load(true);
    } catch (err) {
      setError(errorText(err));
    } finally {
      setClearing(false);
    }
  };

  if (loading) {
    return (
      <div className="sheet rounded-2xl p-12">
        <BrandLoader size="md" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header & Controls */}
      <section className="sheet rounded-2xl p-5 sm:p-7 space-y-5">
        <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-4">
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="font-academic text-2xl sm:text-3xl font-semibold text-[#181A1F]">
                {t.practiceStats.title}
              </h1>
              {dbReady && !quizService.isDemo && (
                <span className="text-[11px] font-semibold px-2.5 py-0.5 rounded-full bg-[#E5F2EC] text-[#1F6B48]">
                  {t.practiceStats.dbSyncedBadge}
                </span>
              )}
            </div>
            <p className="text-xs sm:text-sm text-[#4E5563] max-w-3xl leading-relaxed">
              {t.practiceStats.lead}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={refreshing}
              onClick={() => void load(true)}
              className="btn-secondary min-h-[40px] text-xs sm:text-sm px-3.5"
            >
              {refreshing ? t.app.loading : t.adminPro.refreshBtn}
            </button>
            <button
              type="button"
              disabled={filteredRuns.length === 0}
              onClick={() => exportPracticeRunsCsv(filteredRuns)}
              className="btn-secondary min-h-[40px] text-xs sm:text-sm px-3.5"
            >
              {t.practiceStats.exportCsvBtn}
            </button>
            {runs.length > 0 && (
              <button
                type="button"
                disabled={clearing}
                onClick={() => void handleClear()}
                className="btn-danger min-h-[40px] text-xs sm:text-sm px-3.5"
              >
                {t.practiceStats.clearBtn}
              </button>
            )}
          </div>
        </div>

        {!dbReady && !quizService.isDemo && (
          <div className="rounded-lg bg-[#F7EFE1] text-[#9A6316] px-4 py-3 text-xs leading-relaxed">
            {t.practiceStats.localOnlyBanner}
          </div>
        )}

        {error && (
          <div role="alert" className="rounded-lg bg-[#F8E8E8] text-[#9E2A2B] px-4 py-3 text-sm">
            {error}
          </div>
        )}

        {/* Filter Row */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          <LiquidSegmentedControl
            value={period}
            onChange={setPeriod}
            options={[
              { value: '7d', label: t.practiceStats.period7d },
              { value: '30d', label: t.practiceStats.period30d },
              { value: 'all', label: t.practiceStats.periodAll },
            ]}
            className="inline-flex gap-1"
            itemClassName="px-3.5 py-1.5 text-xs sm:text-sm font-semibold"
          />

          {quizOptions.length > 0 && (
            <select
              value={quizFilter}
              onChange={(e) => setQuizFilter(e.target.value)}
              aria-label={t.practiceStats.filterBySubject}
              className="field-input text-xs sm:text-sm w-full sm:w-72 cursor-pointer"
            >
              <option value="all">{t.practiceStats.allSubjects}</option>
              {quizOptions.map(([key, title]) => (
                <option key={key} value={key}>
                  {title}
                </option>
              ))}
            </select>
          )}
        </div>

        {/* KPI Cards */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
          <div className="surface-inset rounded-xl p-4">
            <div className="text-xs font-medium text-[#767D8A]">{t.practiceStats.kpiAttempts}</div>
            <div className="font-mono-tabular text-2xl sm:text-3xl font-semibold text-[#181A1F] mt-1">
              {summary.totalAttempts}
            </div>
            <div className="text-xs text-[#4E5563] mt-1">
              {t.practiceStats.kpiSubjectsCount.replace('{count}', String(summary.uniqueQuizzes))}
            </div>
          </div>

          <div className="surface-inset rounded-xl p-4">
            <div className="text-xs font-medium text-[#767D8A]">{t.practiceStats.kpiQuestions}</div>
            <div className="font-mono-tabular text-2xl sm:text-3xl font-semibold text-[#1D3557] mt-1">
              {summary.totalQuestions}
            </div>
            <div className="text-xs text-[#4E5563] mt-1">
              {t.practiceStats.kpiCorrectSolved.replace('{count}', String(summary.totalCorrect))}
            </div>
          </div>

          <div className="surface-inset rounded-xl p-4">
            <div className="text-xs font-medium text-[#767D8A]">{t.practiceStats.kpiAvgAccuracy}</div>
            <div className="font-mono-tabular text-2xl sm:text-3xl font-semibold text-[#1F6B48] mt-1">
              {summary.avgAccuracy}%
            </div>
            <div className="text-xs text-[#4E5563] mt-1">
              {t.practiceStats.kpiRetryRuns.replace('{count}', String(summary.retryCount))}
            </div>
          </div>

          <div className="surface-inset rounded-xl p-4">
            <div className="text-xs font-medium text-[#767D8A]">{t.practiceStats.kpiAvgDuration}</div>
            <div className="font-mono-tabular text-2xl sm:text-3xl font-semibold text-[#181A1F] mt-1">
              {formatSecCompact(summary.avgElapsed)}
            </div>
            <div className="text-xs text-[#4E5563] mt-1">
              {t.practiceStats.kpiTimedRuns.replace('{count}', String(summary.timedCount))}
            </div>
          </div>
        </div>
      </section>

      {filteredRuns.length === 0 ? (
        <section className="sheet rounded-2xl p-10 text-center space-y-2">
          <h2 className="font-academic text-xl font-semibold text-[#181A1F]">
            {t.practiceStats.emptyTitle}
          </h2>
          <p className="text-sm text-[#4E5563] max-w-xl mx-auto leading-relaxed">
            {t.practiceStats.emptyDesc}
          </p>
        </section>
      ) : (
        <>
          {/* 14-Day Activity Bar Chart */}
          <section className="sheet rounded-2xl p-5 sm:p-7 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="font-academic text-xl font-semibold text-[#181A1F]">
                  {t.practiceStats.dailyChartTitle}
                </h2>
                <p className="text-xs text-[#4E5563] mt-0.5">{t.practiceStats.dailyChartLead}</p>
              </div>
              <span className="font-mono-tabular text-xs px-2.5 py-1 rounded bg-[#E7EEF6] text-[#1D3557] font-semibold">
                {t.practiceStats.dailyPeakLabel.replace('{count}', String(maxDailyAttempts))}
              </span>
            </div>

            <div className="grid grid-cols-7 sm:grid-cols-14 gap-2 items-end pt-3 min-h-[168px]">
              {dailySeries.map((day) => {
                const heightPct = day.attempts > 0 ? Math.max(10, Math.round((day.attempts / maxDailyAttempts) * 100)) : 4;
                return (
                  <div
                    key={day.key}
                    title={`${day.label}: ${day.attempts} / ${day.questions}`}
                    className="flex flex-col items-center gap-1.5"
                  >
                    <span className="font-mono-tabular text-[11px] font-semibold text-[#4E5563]">
                      {day.attempts > 0 ? day.attempts : ''}
                    </span>
                    <div className="w-full h-28 rounded-md bg-[#F2F0EA] flex items-end overflow-hidden p-0.5">
                      <div
                        className={`w-full rounded transition-all ${
                          day.attempts > 0 ? 'bg-[#1D3557]' : 'bg-[#E3E0D6]'
                        }`}
                        style={{ height: `${heightPct}%` }}
                      />
                    </div>
                    <span className="font-mono-tabular text-[10px] text-[#767D8A]">{day.label}</span>
                  </div>
                );
              })}
            </div>
          </section>

          {/* Per-Subject Breakdown Table */}
          <section className="sheet rounded-2xl p-5 sm:p-7 space-y-4 overflow-x-auto">
            <div>
              <h2 className="font-academic text-xl font-semibold text-[#181A1F]">
                {t.practiceStats.subjectTableTitle}
              </h2>
              <p className="text-xs text-[#4E5563] mt-0.5">{t.practiceStats.subjectTableLead}</p>
            </div>

            <table className="w-full text-left border-collapse min-w-[680px]">
              <thead>
                <tr className="text-xs uppercase tracking-wider text-[#767D8A]">
                  <th className="py-2.5 px-3 font-medium">{t.practiceStats.colQuiz}</th>
                  <th className="py-2.5 px-3 font-medium text-right">{t.practiceStats.colAttempts}</th>
                  <th className="py-2.5 px-3 font-medium text-right">{t.practiceStats.colQuestions}</th>
                  <th className="py-2.5 px-3 font-medium text-right">{t.practiceStats.colAccuracy}</th>
                  <th className="py-2.5 px-3 font-medium text-right">{t.practiceStats.colAvgTime}</th>
                  <th className="py-2.5 px-3 font-medium text-right">{t.practiceStats.colLastRun}</th>
                </tr>
              </thead>
              <tbody className="text-sm">
                {subjectRows.map((row, idx) => (
                  <tr
                    key={row.key}
                    className={idx % 2 === 0 ? 'bg-[#F8F7F3]' : 'bg-[#FFFFFF]'}
                  >
                    <td className="py-3 px-3 rounded-l-md">
                      <div className="font-semibold text-[#181A1F]">{row.title}</div>
                      {row.subject && (
                        <div className="text-xs text-[#767D8A] mt-0.5">{row.subject}</div>
                      )}
                    </td>
                    <td className="py-3 px-3 text-right font-mono-tabular font-semibold text-[#181A1F]">
                      {row.attempts}
                    </td>
                    <td className="py-3 px-3 text-right font-mono-tabular text-[#4E5563]">
                      {row.questions}
                    </td>
                    <td className="py-3 px-3 text-right">
                      <div className="inline-flex items-center gap-2 justify-end">
                        <span className="hidden sm:inline-block w-16 h-1.5 rounded-full bg-[#E5E2D9] overflow-hidden">
                          <span
                            className="block h-full rounded-full"
                            style={{
                              width: `${Math.min(100, row.avgAccuracy)}%`,
                              backgroundColor:
                                row.avgAccuracy >= 75
                                  ? '#1F6B48'
                                  : row.avgAccuracy >= 55
                                    ? '#1D3557'
                                    : '#9E2A2B',
                            }}
                          />
                        </span>
                        <span className="font-mono-tabular font-semibold text-[#181A1F] w-10 text-right">
                          {row.avgAccuracy}%
                        </span>
                      </div>
                    </td>
                    <td className="py-3 px-3 text-right font-mono-tabular text-[#4E5563]">
                      {formatSecCompact(row.avgElapsed)}
                    </td>
                    <td className="py-3 px-3 text-right text-xs text-[#767D8A] font-mono-tabular rounded-r-md">
                      {formatDateTime(row.lastAt, locale)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>

          {/* Recent Practice Runs */}
          <section className="sheet rounded-2xl p-5 sm:p-7 space-y-4">
            <h2 className="font-academic text-xl font-semibold text-[#181A1F]">
              {t.practiceStats.recentRunsTitle}
            </h2>
            <div className="space-y-2">
              {filteredRuns.slice(0, 20).map((run) => (
                <div
                  key={run.id}
                  className="surface-inset rounded-lg px-4 py-3 flex flex-wrap items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-semibold text-sm text-[#181A1F] truncate">
                        {run.quiz_title}
                      </span>
                      {run.timed && (
                        <span className="text-[11px] font-medium px-2 py-0.5 rounded bg-[#E7EEF6] text-[#1D3557]">
                          {t.practiceStats.badgeTimed}
                        </span>
                      )}
                      {run.is_retry_wrong && (
                        <span className="text-[11px] font-medium px-2 py-0.5 rounded bg-[#F7EFE1] text-[#9A6316]">
                          {t.practiceStats.badgeRetry}
                        </span>
                      )}
                    </div>
                    <div className="text-xs text-[#767D8A] mt-0.5 font-mono-tabular">
                      {formatDateTime(run.created_at, locale)}
                      {run.selected_variants && run.selected_variants.length > 0
                        ? ` · ${run.selected_variants.join(', ')}`
                        : ''}
                    </div>
                  </div>

                  <div className="flex items-center gap-3 font-mono-tabular text-xs sm:text-sm shrink-0">
                    <span className="text-[#4E5563]">
                      {run.correct_count}/{run.total_questions}
                    </span>
                    <span
                      className={`px-2.5 py-1 rounded font-semibold ${
                        run.accuracy_pct >= 75
                          ? 'bg-[#E5F2EC] text-[#1F6B48]'
                          : run.accuracy_pct >= 55
                            ? 'bg-[#E7EEF6] text-[#1D3557]'
                            : 'bg-[#F8E8E8] text-[#9E2A2B]'
                      }`}
                    >
                      {run.accuracy_pct}%
                    </span>
                    <span className="text-[#767D8A] w-14 text-right">
                      {formatSecCompact(run.elapsed_sec)}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          </section>
        </>
      )}
    </div>
  );
};
