import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useI18n } from '../../i18n';
import type { Quiz, QuizSession, SessionStatistics } from '../../types/quiz';
import { quizService } from '../../services/quizService';
import { formatDurationMs, optionLetter } from '../../lib/format';
import { BrandLoader } from '../../components/BrandLoader';
import { LiquidSegmentedControl } from '../../components/LiquidSegmentedControl';
import { QuestionIndexLabel, QuestionWatermark } from '../../components/QuestionWatermark';

interface ItemAnalyticsTabProps {
  initialQuizId?: string;
  onEditQuiz: (quizId: string) => void;
}

type ItemTierFilter = 'all' | 'suspect' | 'hard' | 'balanced' | 'easy';
type ItemSortMode = 'hardest' | 'easiest' | 'most_answered' | 'bank_order';

interface AggregatedOption {
  id: string;
  text: string;
  is_correct: boolean;
  vote_count: number;
}

interface AggregatedQuestionItem {
  question_id: string;
  bank_number: number | null;
  variant: string | null;
  prompt: string;
  sessions_count: number;
  answered_count: number;
  correct_count: number;
  unanswered_count: number;
  accuracy_pct: number;
  avg_time_ms: number;
  options: AggregatedOption[];
  top_distractor: {
    text: string;
    vote_count: number;
    pct: number;
  } | null;
  suspect_key: boolean;
  tier: 'suspect' | 'hard' | 'balanced' | 'easy';
}

function downloadItemAnalyticsCsv(quizTitle: string, items: AggregatedQuestionItem[]): void {
  const esc = (v: string | number) => `"${String(v).replace(/"/g, '""')}"`;
  const header = [
    'Bank #',
    'Variant',
    'Prompt',
    'Sessions',
    'Responses',
    'Correct',
    'Accuracy %',
    'Avg Time (ms)',
    'Suspect Key',
    'Top Distractor',
    'Distractor Votes',
  ];
  const rows = items.map((it) => [
    it.bank_number ?? '',
    it.variant ?? '',
    it.prompt,
    it.sessions_count,
    it.answered_count,
    it.correct_count,
    it.accuracy_pct,
    it.avg_time_ms,
    it.suspect_key ? 'YES' : 'NO',
    it.top_distractor?.text ?? '',
    it.top_distractor?.vote_count ?? 0,
  ]);
  const csv = '\uFEFF' + [header, ...rows].map((r) => r.map(esc).join(',')).join('\r\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `item-analytics-${quizTitle.toLowerCase().replace(/[^a-z0-9]+/gi, '-').slice(0, 32) || 'quiz'}.csv`;
  a.click();
  URL.revokeObjectURL(url);
}

export const ItemAnalyticsTab: React.FC<ItemAnalyticsTabProps> = ({
  initialQuizId,
  onEditQuiz,
}) => {
  const { t, errorText } = useI18n();

  const [quizzes, setQuizzes] = useState<Quiz[]>([]);
  const [sessions, setSessions] = useState<QuizSession[]>([]);
  const [selectedQuizId, setSelectedQuizId] = useState<string>(initialQuizId ?? '');

  const [loadingBase, setLoadingBase] = useState(true);
  const [loadingStats, setLoadingStats] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sessionStatsList, setSessionStatsList] = useState<SessionStatistics[]>([]);

  const [tierFilter, setTierFilter] = useState<ItemTierFilter>('all');
  const [sortMode, setSortMode] = useState<ItemSortMode>('hardest');
  const [searchQuery, setSearchQuery] = useState('');
  const [expandedIds, setExpandedIds] = useState<Set<string>>(() => new Set());

  const loadBase = useCallback(async () => {
    setLoadingBase(true);
    setError(null);
    try {
      const [qList, sList] = await Promise.all([
        quizService.listQuizzes(),
        quizService.listSessions(),
      ]);
      setQuizzes(qList);
      setSessions(sList);

      // Auto-select the quiz with the highest total participants across sessions
      const scoreByQuiz = new Map<string, number>();
      for (const s of sList) {
        scoreByQuiz.set(
          s.quiz_id,
          (scoreByQuiz.get(s.quiz_id) ?? 0) + (s.participant_count ?? 0) + 1
        );
      }
      const sortedQuizzes = [...qList].sort(
        (a, b) => (scoreByQuiz.get(b.id) ?? 0) - (scoreByQuiz.get(a.id) ?? 0)
      );
      if (sortedQuizzes.length > 0 && !selectedQuizId) {
        setSelectedQuizId(sortedQuizzes[0].id);
      }
    } catch (err) {
      setError(errorText(err));
    } finally {
      setLoadingBase(false);
    }
  }, [errorText, selectedQuizId]);

  useEffect(() => {
    void loadBase();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const sessionsForSelectedQuiz = useMemo(
    () =>
      sessions
        .filter((s) => s.quiz_id === selectedQuizId && (s.participant_count ?? 0) > 0)
        .slice(0, 25),
    [sessions, selectedQuizId]
  );

  // Load statistics across all matching sessions for the chosen quiz
  useEffect(() => {
    if (!selectedQuizId) {
      setSessionStatsList([]);
      return;
    }
    if (sessionsForSelectedQuiz.length === 0) {
      setSessionStatsList([]);
      setLoadingStats(false);
      return;
    }
    let active = true;
    setLoadingStats(true);
    setError(null);
    void Promise.allSettled(
      sessionsForSelectedQuiz.map((s) => quizService.getSessionStatistics(s.id))
    )
      .then((results) => {
        if (!active) return;
        const ok: SessionStatistics[] = [];
        for (const r of results) {
          if (r.status === 'fulfilled') ok.push(r.value);
        }
        setSessionStatsList(ok);
      })
      .catch((err) => {
        if (active) setError(errorText(err));
      })
      .finally(() => {
        if (active) setLoadingStats(false);
      });
    return () => {
      active = false;
    };
  }, [selectedQuizId, sessionsForSelectedQuiz, errorText]);

  // Aggregate per-question psychometric statistics across all sessions
  const aggregatedItems = useMemo<AggregatedQuestionItem[]>(() => {
    const map = new Map<
      string,
      {
        question_id: string;
        bank_number: number | null;
        variant: string | null;
        prompt: string;
        sessions_count: number;
        answered_count: number;
        correct_count: number;
        unanswered_count: number;
        weighted_time_ms: number;
        optionOrder: string[];
        optionMap: Map<string, AggregatedOption>;
      }
    >();

    for (const stat of sessionStatsList) {
      for (const q of stat.questions) {
        let entry = map.get(q.question_id);
        if (!entry) {
          entry = {
            question_id: q.question_id,
            bank_number: q.bank_number ?? null,
            variant: q.variant ?? null,
            prompt: q.prompt,
            sessions_count: 0,
            answered_count: 0,
            correct_count: 0,
            unanswered_count: 0,
            weighted_time_ms: 0,
            optionOrder: [],
            optionMap: new Map(),
          };
          map.set(q.question_id, entry);
        }
        entry.sessions_count += 1;
        entry.answered_count += q.answered_count;
        entry.correct_count += q.correct_count;
        entry.unanswered_count += q.unanswered_count;
        entry.weighted_time_ms += q.avg_time_ms * q.answered_count;

        for (const opt of q.options) {
          const existingOpt = entry.optionMap.get(opt.id);
          if (existingOpt) {
            existingOpt.vote_count += opt.vote_count;
          } else {
            entry.optionOrder.push(opt.id);
            entry.optionMap.set(opt.id, {
              id: opt.id,
              text: opt.text,
              is_correct: opt.is_correct,
              vote_count: opt.vote_count,
            });
          }
        }
      }
    }

    const out: AggregatedQuestionItem[] = [];
    for (const entry of map.values()) {
      if (entry.answered_count <= 0) continue;
      const accuracy_pct = Math.round((entry.correct_count / entry.answered_count) * 100);
      const avg_time_ms = Math.round(entry.weighted_time_ms / entry.answered_count);
      const options = entry.optionOrder
        .map((id) => entry.optionMap.get(id)!)
        .filter(Boolean);

      const wrongOptions = options
        .filter((o) => !o.is_correct && o.vote_count > 0)
        .sort((a, b) => b.vote_count - a.vote_count);
      const topWrong = wrongOptions[0] ?? null;
      const top_distractor = topWrong
        ? {
            text: topWrong.text,
            vote_count: topWrong.vote_count,
            pct: Math.round((topWrong.vote_count / entry.answered_count) * 100),
          }
        : null;

      // Suspect key heuristic: >= 3 responses, accuracy < 35%, and a single wrong option beat the marked key
      const suspect_key =
        entry.answered_count >= 3 &&
        accuracy_pct < 35 &&
        Boolean(topWrong && topWrong.vote_count > entry.correct_count);

      const tier: AggregatedQuestionItem['tier'] = suspect_key
        ? 'suspect'
        : accuracy_pct < 45
          ? 'hard'
          : accuracy_pct >= 85
            ? 'easy'
            : 'balanced';

      out.push({
        question_id: entry.question_id,
        bank_number: entry.bank_number,
        variant: entry.variant,
        prompt: entry.prompt,
        sessions_count: entry.sessions_count,
        answered_count: entry.answered_count,
        correct_count: entry.correct_count,
        unanswered_count: entry.unanswered_count,
        accuracy_pct,
        avg_time_ms,
        options,
        top_distractor,
        suspect_key,
        tier,
      });
    }

    return out;
  }, [sessionStatsList]);

  const counts = useMemo(() => {
    let suspect = 0;
    let hard = 0;
    let balanced = 0;
    let easy = 0;
    let totalResponses = 0;
    let totalCorrect = 0;

    for (const it of aggregatedItems) {
      if (it.suspect_key) suspect += 1;
      if (it.accuracy_pct < 45) hard += 1;
      if (it.tier === 'balanced') balanced += 1;
      if (it.tier === 'easy') easy += 1;
      totalResponses += it.answered_count;
      totalCorrect += it.correct_count;
    }

    return {
      suspect,
      hard,
      balanced,
      easy,
      totalResponses,
      avgAccuracy: totalResponses > 0 ? Math.round((totalCorrect / totalResponses) * 100) : 0,
    };
  }, [aggregatedItems]);

  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = aggregatedItems.filter((it) => {
      if (tierFilter === 'suspect' && !it.suspect_key) return false;
      if (tierFilter === 'hard' && it.accuracy_pct >= 45) return false;
      if (tierFilter === 'balanced' && it.tier !== 'balanced') return false;
      if (tierFilter === 'easy' && it.tier !== 'easy') return false;
      if (!q) return true;
      const hay = [
        it.prompt,
        it.variant ?? '',
        it.bank_number ? `#${it.bank_number}` : '',
        it.top_distractor?.text ?? '',
      ]
        .join(' ')
        .toLowerCase();
      return hay.includes(q);
    });

    const sorted = [...list];
    if (sortMode === 'hardest') {
      sorted.sort((a, b) => a.accuracy_pct - b.accuracy_pct || b.answered_count - a.answered_count);
    } else if (sortMode === 'easiest') {
      sorted.sort((a, b) => b.accuracy_pct - a.accuracy_pct || b.answered_count - a.answered_count);
    } else if (sortMode === 'most_answered') {
      sorted.sort((a, b) => b.answered_count - a.answered_count || a.accuracy_pct - b.accuracy_pct);
    } else {
      sorted.sort((a, b) => (a.bank_number ?? 99999) - (b.bank_number ?? 99999));
    }
    return sorted;
  }, [aggregatedItems, tierFilter, searchQuery, sortMode]);

  const toggleExpanded = (id: string) => {
    setExpandedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const selectedQuiz = quizzes.find((q) => q.id === selectedQuizId) ?? null;

  return (
    <div className="space-y-6">
      {/* Header Row */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div>
          <h1 className="font-academic text-2xl sm:text-3xl font-semibold text-[#181A1F]">
            {t.itemLab.pageTitle}
          </h1>
          <p className="text-sm text-[#4E5563] mt-1 max-w-3xl leading-relaxed">
            {t.itemLab.pageLead}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {selectedQuiz && (
            <button
              type="button"
              onClick={() => onEditQuiz(selectedQuiz.id)}
              className="btn-secondary text-xs sm:text-sm py-2 px-3.5"
            >
              {t.itemLab.openQuizEditorBtn}
            </button>
          )}
          <button
            type="button"
            disabled={filteredItems.length === 0}
            onClick={() =>
              downloadItemAnalyticsCsv(selectedQuiz?.title ?? 'quiz', filteredItems)
            }
            className="btn-primary text-xs sm:text-sm py-2 px-4"
          >
            {t.practiceStats.exportCsvBtn}
          </button>
        </div>
      </div>

      {error && (
        <div role="alert" className="rounded-xl bg-[#F8E8E8] text-[#9E2A2B] px-4 py-3 text-sm">
          {error}
        </div>
      )}

      {loadingBase ? (
        <div className="sheet rounded-xl p-12">
          <BrandLoader size="sm" />
        </div>
      ) : quizzes.length === 0 ? (
        <div className="sheet rounded-xl p-12 text-center text-sm text-[#4E5563]">
          {t.app.noData}
        </div>
      ) : (
        <div className="space-y-5">
          {/* Quiz Bank Selector Strip */}
          <div className="sheet rounded-xl p-4 sm:p-5 flex flex-col md:flex-row md:items-center justify-between gap-3">
            <div className="flex-1 min-w-0">
              <label className="block text-[11px] font-bold uppercase tracking-wider text-[#767D8A] mb-1.5">
                {t.itemLab.selectQuizLabel}
              </label>
              <div className="relative max-w-xl">
                <select
                  value={selectedQuizId}
                  onChange={(e) => setSelectedQuizId(e.target.value)}
                  className="field-input text-sm py-2.5 pr-9 cursor-pointer"
                >
                  {quizzes.map((q) => {
                    const sessCount = sessions.filter(
                      (s) => s.quiz_id === q.id && (s.participant_count ?? 0) > 0
                    ).length;
                    return (
                      <option key={q.id} value={q.id}>
                        {q.title} ({sessCount} {t.itemLab.sessionsUnit})
                      </option>
                    );
                  })}
                </select>
                <svg
                  aria-hidden="true"
                  viewBox="0 0 24 24"
                  className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 w-4 h-4 text-[#767D8A]"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <path d="m6 9 6 6 6-6" />
                </svg>
              </div>
            </div>

            <div className="text-xs text-[#767D8A] shrink-0">
              {t.itemLab.analyzedSessionsBadge
                .replace('{sessions}', String(sessionStatsList.length))
                .replace('{responses}', String(counts.totalResponses))}
            </div>
          </div>

          {loadingStats ? (
            <div className="sheet rounded-xl p-12">
              <BrandLoader size="sm" />
            </div>
          ) : aggregatedItems.length === 0 ? (
            <div className="sheet rounded-xl p-10 text-center space-y-2">
              <div className="font-academic text-lg font-semibold text-[#181A1F]">
                {t.itemLab.emptyTitle}
              </div>
              <p className="text-sm text-[#767D8A] max-w-lg mx-auto">{t.itemLab.emptyDesc}</p>
            </div>
          ) : (
            <>
              {/* 4 Psychometric KPI Cards */}
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                <div className="sheet rounded-xl p-4 sm:p-5">
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-[#767D8A]">
                    {t.itemLab.kpiAnalyzed}
                  </div>
                  <div className="font-mono-tabular text-2xl sm:text-3xl font-bold text-[#181A1F] mt-1">
                    {aggregatedItems.length}
                  </div>
                  <div className="text-xs text-[#4E5563] mt-0.5">
                    {counts.totalResponses} {t.itemLab.responsesUnit}
                  </div>
                </div>

                <div className="sheet rounded-xl p-4 sm:p-5">
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-[#767D8A]">
                    {t.itemLab.kpiAvgDifficulty}
                  </div>
                  <div className="font-mono-tabular text-2xl sm:text-3xl font-bold text-[#1D3557] mt-1">
                    {counts.avgAccuracy}%
                  </div>
                  <div className="text-xs text-[#4E5563] mt-0.5">
                    {counts.balanced} {t.itemLab.tierBalanced.toLowerCase()}
                  </div>
                </div>

                <div className="sheet rounded-xl p-4 sm:p-5">
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-[#767D8A]">
                    {t.itemLab.kpiSuspect}
                  </div>
                  <div
                    className={`font-mono-tabular text-2xl sm:text-3xl font-bold mt-1 ${
                      counts.suspect > 0 ? 'text-[#9E2A2B]' : 'text-[#1F6B48]'
                    }`}
                  >
                    {counts.suspect}
                  </div>
                  <div className="text-xs text-[#4E5563] mt-0.5">{t.itemLab.kpiSuspectSub}</div>
                </div>

                <div className="sheet rounded-xl p-4 sm:p-5">
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-[#767D8A]">
                    {t.itemLab.kpiHard}
                  </div>
                  <div className="font-mono-tabular text-2xl sm:text-3xl font-bold text-[#9A6316] mt-1">
                    {counts.hard}
                  </div>
                  <div className="text-xs text-[#4E5563] mt-0.5">{t.itemLab.kpiHardSub}</div>
                </div>
              </div>

              {/* Filter, Sort & Search Toolbar */}
              <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3">
                <LiquidSegmentedControl<ItemTierFilter>
                  value={tierFilter}
                  onChange={setTierFilter}
                  options={[
                    { value: 'all', label: `${t.app.all} (${aggregatedItems.length})` },
                    { value: 'suspect', label: `${t.itemLab.filterSuspect} (${counts.suspect})` },
                    { value: 'hard', label: `${t.itemLab.tierHard} (${counts.hard})` },
                    { value: 'balanced', label: `${t.itemLab.tierBalanced} (${counts.balanced})` },
                    { value: 'easy', label: `${t.itemLab.tierEasy} (${counts.easy})` },
                  ]}
                  className="inline-flex flex-wrap gap-1 self-start"
                  itemClassName="px-2.5 sm:px-3 py-1.5 text-xs font-semibold"
                />

                <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
                  <div className="relative sm:w-44">
                    <select
                      aria-label={t.itemLab.sortLabel}
                      value={sortMode}
                      onChange={(e) => setSortMode(e.target.value as ItemSortMode)}
                      className="field-input text-xs sm:text-sm py-2 pr-8 w-full cursor-pointer"
                    >
                      <option value="hardest">{t.itemLab.sortHardest}</option>
                      <option value="easiest">{t.itemLab.sortEasiest}</option>
                      <option value="most_answered">{t.itemLab.sortMostAnswered}</option>
                      <option value="bank_order">{t.itemLab.sortBankOrder}</option>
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

                  <div className="w-full sm:w-64">
                    <input
                      type="search"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder={t.itemLab.searchPlaceholder}
                      className="field-input text-xs sm:text-sm py-2"
                    />
                  </div>
                </div>
              </div>

              {/* Question Diagnostic Cards */}
              {filteredItems.length === 0 ? (
                <div className="sheet rounded-xl p-8 text-center text-sm text-[#767D8A]">
                  {t.itemLab.emptyFilter}
                </div>
              ) : (
                <div className="space-y-3">
                  {filteredItems.map((item, idx) => {
                    const isExpanded = expandedIds.has(item.question_id);
                    const displayNum = item.bank_number ?? idx + 1;
                    const badgeStyle = item.suspect_key
                      ? 'bg-[#F8E8E8] text-[#9E2A2B]'
                      : item.tier === 'hard'
                        ? 'bg-[#F7EFE1] text-[#9A6316]'
                        : item.tier === 'easy'
                          ? 'bg-[#E5F2EC] text-[#1F6B48]'
                          : 'bg-[#E7EEF6] text-[#1D3557]';

                    const badgeText = item.suspect_key
                      ? t.itemLab.suspectKeyBadge
                      : item.tier === 'hard'
                        ? t.itemLab.tierHard
                        : item.tier === 'easy'
                          ? t.itemLab.tierEasy
                          : t.itemLab.tierBalanced;

                    const barColor = item.suspect_key
                      ? '#9E2A2B'
                      : item.accuracy_pct < 45
                        ? '#9A6316'
                        : item.accuracy_pct >= 85
                          ? '#1F6B48'
                          : '#1D3557';

                    return (
                      <article
                        key={item.question_id}
                        className="relative overflow-hidden sheet rounded-xl p-4 sm:p-5 space-y-3"
                      >
                        <QuestionWatermark number={displayNum} size="md" />
                        <div className="relative z-10 flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                          <div className="flex-1 min-w-0 space-y-2">
                            <div className="flex flex-wrap items-center gap-2 text-[11.5px]">
                              <QuestionIndexLabel
                                label={t.room.questionOf}
                                number={displayNum}
                                size="sm"
                              />
                              {item.variant && (
                                <span className="font-mono-tabular px-2 py-0.5 rounded-md bg-[#E7EEF6] text-[#1D3557] font-semibold">
                                  {t.admin.variantLabel}: {item.variant}
                                </span>
                              )}
                              <span className={`px-2.5 py-0.5 rounded-md font-semibold ${badgeStyle}`}>
                                {badgeText}
                              </span>
                              <span className="font-mono-tabular text-[#767D8A]">
                                {item.sessions_count} {t.itemLab.sessionsUnit} ·{' '}
                                {item.answered_count} {t.itemLab.responsesUnit} ·{' '}
                                {formatDurationMs(item.avg_time_ms)}
                              </span>
                            </div>

                            <h3 className="text-sm sm:text-[15px] font-medium text-[#181A1F] leading-relaxed break-words">
                              {item.prompt}
                            </h3>

                            {/* Accuracy Progress Strip */}
                            <div className="flex items-center gap-3 max-w-md">
                              <div className="flex-1 h-2 rounded-full bg-[#EFEDE6] overflow-hidden">
                                <div
                                  className="h-full rounded-full transition-all duration-300"
                                  style={{
                                    width: `${item.accuracy_pct}%`,
                                    backgroundColor: barColor,
                                  }}
                                />
                              </div>
                              <span className="font-mono-tabular text-xs font-bold text-[#181A1F] w-11 text-right shrink-0">
                                {item.accuracy_pct}%
                              </span>
                            </div>

                            {/* Top Distractor Callout */}
                            {item.top_distractor && (
                              <div
                                className={`inline-flex flex-wrap items-center gap-1.5 text-xs px-3 py-1.5 rounded-lg ${
                                  item.suspect_key
                                    ? 'bg-[#F8E8E8] text-[#9E2A2B]'
                                    : 'bg-[#F6F5F0] text-[#4E5563]'
                                }`}
                              >
                                <span className="font-semibold">
                                  {t.itemLab.topDistractorLabel}:
                                </span>
                                <span className="break-words">{item.top_distractor.text}</span>
                                <span className="font-mono-tabular font-semibold">
                                  ({item.top_distractor.pct}% · {item.top_distractor.vote_count})
                                </span>
                              </div>
                            )}
                          </div>

                          {/* Right Actions */}
                          <div className="shrink-0 flex items-center justify-end gap-2 self-end sm:self-start">
                            <button
                              type="button"
                              aria-expanded={isExpanded}
                              onClick={() => toggleExpanded(item.question_id)}
                              className="btn-secondary text-xs py-1.5 px-3 whitespace-nowrap"
                            >
                              <span>{t.itemLab.optionsBreakdownBtn}</span>
                              <svg
                                aria-hidden="true"
                                viewBox="0 0 24 24"
                                className={`w-3.5 h-3.5 transition-transform duration-150 ${
                                  isExpanded ? 'rotate-180' : ''
                                }`}
                                fill="none"
                                stroke="currentColor"
                                strokeWidth="2.2"
                                strokeLinecap="round"
                                strokeLinejoin="round"
                              >
                                <path d="m6 9 6 6 6-6" />
                              </svg>
                            </button>

                            {selectedQuiz && (
                              <button
                                type="button"
                                onClick={() => onEditQuiz(selectedQuiz.id)}
                                className="btn-ghost text-xs py-1.5 px-2.5 text-[#1D3557] whitespace-nowrap"
                              >
                                {t.app.edit}
                              </button>
                            )}
                          </div>
                        </div>

                        {/* Expandable Option-by-Option Distribution */}
                        {isExpanded && (
                          <div className="surface-subtle rounded-xl p-3.5 space-y-2">
                            {item.options.map((opt, idx) => {
                              const optPct =
                                item.answered_count > 0
                                  ? Math.round((opt.vote_count / item.answered_count) * 100)
                                  : 0;
                              return (
                                <div key={opt.id} className="space-y-1">
                                  <div className="flex items-center justify-between gap-3 text-xs">
                                    <div className="flex items-center gap-2 min-w-0">
                                      <span
                                        className={`font-mono-tabular font-bold px-1.5 py-0.5 rounded shrink-0 ${
                                          opt.is_correct
                                            ? 'bg-[#E5F2EC] text-[#1F6B48]'
                                            : 'bg-[#FFFFFF] text-[#4E5563]'
                                        }`}
                                      >
                                        {optionLetter(idx)}
                                      </span>
                                      <span
                                        className={`break-words ${
                                          opt.is_correct
                                            ? 'font-semibold text-[#1F6B48]'
                                            : 'text-[#181A1F]'
                                        }`}
                                      >
                                        {opt.text}
                                      </span>
                                      {opt.is_correct && (
                                        <span className="text-[10.5px] font-semibold px-1.5 py-0.5 rounded bg-[#E5F2EC] text-[#1F6B48] shrink-0">
                                          {t.stats.correctOptionBadge}
                                        </span>
                                      )}
                                    </div>
                                    <span className="font-mono-tabular font-semibold text-[#4E5563] shrink-0">
                                      {opt.vote_count} ({optPct}%)
                                    </span>
                                  </div>
                                  <div className="h-1.5 rounded-full bg-[#FFFFFF] overflow-hidden">
                                    <div
                                      className="h-full rounded-full"
                                      style={{
                                        width: `${optPct}%`,
                                        backgroundColor: opt.is_correct ? '#1F6B48' : '#8A92A0',
                                      }}
                                    />
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        )}
                      </article>
                    );
                  })}
                </div>
              )}
            </>
          )}
        </div>
      )}
    </div>
  );
};
