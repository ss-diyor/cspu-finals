import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useI18n } from '../i18n';
import type {
  PublicQuizPracticeBundle,
  PublicQuizSummary,
  QuestionSelectionMode,
} from '../types/quiz';
import { quizService } from '../services/quizService';
import {
  gradePracticeAnswer,
  selectPracticeQuestions,
  type PracticeItem,
} from '../lib/practiceEngine';
import { deterministicShuffle } from '../lib/shuffle';
import { formatDurationMs, formatSecondsClock, optionLetter } from '../lib/format';
import { TimerBar } from '../components/TimerBar';
import { ToggleSwitch } from '../components/ToggleSwitch';
import { QuestionRangePicker } from '../components/QuestionRangePicker';
import { BrandLoader } from '../components/BrandLoader';
import { QuestionImage } from '../components/QuestionImage';
import { QuestionIndexLabel, QuestionWatermark } from '../components/QuestionWatermark';
import { resolveQuestionMedia } from '../lib/imageUrl';

interface PracticePageProps {
  initialQuizId?: string | null;
  onClearInitialQuiz?: () => void;
  onActiveDockChange?: (active: boolean) => void;
  onTestActiveChange?: (active: boolean) => void;
}

interface PracticeRecord {
  item: PracticeItem;
  selectedIds: string[];
  isCorrect: boolean;
  timedOut: boolean;
  pointsEarned: number;
  responseTimeMs: number;
}

type PracticePhase = 'catalog' | 'setup' | 'active' | 'summary';

export const PracticePage: React.FC<PracticePageProps> = ({
  initialQuizId = null,
  onClearInitialQuiz,
  onActiveDockChange,
  onTestActiveChange,
}) => {
  const { t, errorText } = useI18n();

  const [phase, setPhase] = useState<PracticePhase>(initialQuizId ? 'setup' : 'catalog');
  const [catalog, setCatalog] = useState<PublicQuizSummary[]>([]);
  const [catalogLoading, setCatalogLoading] = useState(true);
  const [catalogQuery, setCatalogQuery] = useState('');
  const [error, setError] = useState<string | null>(null);

  // Selected quiz bundle
  const [bundle, setBundle] = useState<PublicQuizPracticeBundle | null>(null);
  const [bundleLoading, setBundleLoading] = useState(false);

  // Setup configuration
  const [selectedVariants, setSelectedVariants] = useState<string[]>([]); // empty = all variants
  const [rangeStart, setRangeStart] = useState<number>(1);
  const [rangeEnd, setRangeEnd] = useState<number>(30);
  const [questionCount, setQuestionCount] = useState<number>(30);
  const [selectionMode, setSelectionMode] = useState<QuestionSelectionMode>('random_all');
  const [useTimer, setUseTimer] = useState<boolean>(false);
  const [shuffleOptions, setShuffleOptions] = useState<boolean>(true);

  // Active run state
  const [runSeed, setRunSeed] = useState<string>('run-1');
  const [items, setItems] = useState<PracticeItem[]>([]);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [revealed, setRevealed] = useState(false);
  const [paused, setPaused] = useState(false);
  const [records, setRecords] = useState<PracticeRecord[]>([]);
  const [questionStartedAtMs, setQuestionStartedAtMs] = useState<number>(Date.now());
  const [questionEndsAt, setQuestionEndsAt] = useState<string | null>(null);
  const [pausedRemainingMs, setPausedRemainingMs] = useState<number | null>(null);
  const [elapsedSec, setElapsedSec] = useState<number>(0);

  // Summary review filter
  const [reviewFilter, setReviewFilter] = useState<'all' | 'wrong' | 'correct'>('all');
  const [isRetryRun, setIsRetryRun] = useState<boolean>(false);
  const loggedRunSeedRef = useRef<string | null>(null);

  const activeDockVisible =
    (phase === 'active' && items.length > 0) || (phase === 'setup' && Boolean(bundle));
  useEffect(() => {
    onActiveDockChange?.(activeDockVisible);
    return () => onActiveDockChange?.(false);
  }, [activeDockVisible, onActiveDockChange]);

  const testRunning = phase === 'active';
  useEffect(() => {
    onTestActiveChange?.(testRunning);
    return () => onTestActiveChange?.(false);
  }, [testRunning, onTestActiveChange]);

  const loadCatalog = useCallback(async () => {
    setCatalogLoading(true);
    try {
      const list = await quizService.listPublicQuizzes();
      setCatalog(list);
      setError(null);
    } catch (err) {
      setError(errorText(err));
    } finally {
      setCatalogLoading(false);
    }
  }, [errorText]);

  useEffect(() => {
    void loadCatalog();
  }, [loadCatalog]);

  const openQuizSetup = useCallback(
    async (quizId: string) => {
      setBundleLoading(true);
      setError(null);
      setPhase('setup');
      try {
        const loaded = await quizService.getPublicQuizPractice(quizId);
        setBundle(loaded);
        setSelectedVariants([]);
        setRangeStart(1);
        setRangeEnd(Math.max(1, loaded.questions.length));
        setQuestionCount(Math.min(30, Math.max(1, loaded.questions.length)));
        setSelectionMode('random_all');
        setUseTimer(false);
        setShuffleOptions(loaded.quiz.shuffle_options);
      } catch (err) {
        setError(errorText(err));
        setPhase('catalog');
      } finally {
        setBundleLoading(false);
      }
    },
    [errorText]
  );

  const initialHandledRef = useRef<string | null>(null);
  useEffect(() => {
    if (initialQuizId && initialHandledRef.current !== initialQuizId) {
      initialHandledRef.current = initialQuizId;
      void openQuizSetup(initialQuizId);
    }
  }, [initialQuizId, openQuizSetup]);

  const filteredCatalog = useMemo(() => {
    const q = catalogQuery.trim().toLowerCase();
    if (!q) return catalog;
    return catalog.filter(
      (item) =>
        item.title.toLowerCase().includes(q) ||
        item.subject.toLowerCase().includes(q) ||
        item.description.toLowerCase().includes(q)
    );
  }, [catalog, catalogQuery]);

  // Available variants inside loaded bundle
  const variantEntries = useMemo(() => {
    if (!bundle) return [] as Array<[string, number]>;
    const map = new Map<string, number>();
    const ordered = [...bundle.questions].sort((a, b) => a.position - b.position);
    for (const q of ordered) {
      const v = q.variant?.trim();
      if (v) map.set(v, (map.get(v) ?? 0) + 1);
    }
    return Array.from(map.entries());
  }, [bundle]);

  const eligiblePoolCount = useMemo(() => {
    if (!bundle) return 0;
    if (selectedVariants.length === 0) return bundle.questions.length;
    const set = new Set(selectedVariants);
    return bundle.questions.filter((q) => q.variant && set.has(q.variant.trim())).length;
  }, [bundle, selectedVariants]);

  const safeRangeStart = Math.max(1, Math.min(Math.max(1, eligiblePoolCount), rangeStart || 1));
  const safeRangeEnd = Math.max(
    safeRangeStart,
    Math.min(Math.max(1, eligiblePoolCount), rangeEnd || Math.max(1, eligiblePoolCount))
  );
  const rangedPoolCount = eligiblePoolCount > 0 ? safeRangeEnd - safeRangeStart + 1 : 0;

  useEffect(() => {
    if (eligiblePoolCount > 0) {
      setRangeStart((prev) => Math.max(1, Math.min(eligiblePoolCount, prev || 1)));
      setRangeEnd((prev) => {
        if (!prev || prev > eligiblePoolCount) return eligiblePoolCount;
        return prev;
      });
    }
  }, [eligiblePoolCount]);

  useEffect(() => {
    if (rangedPoolCount > 0 && questionCount > rangedPoolCount) {
      setQuestionCount(rangedPoolCount);
    } else if (rangedPoolCount > 0 && questionCount < 1) {
      setQuestionCount(Math.min(30, rangedPoolCount));
    }
  }, [rangedPoolCount, questionCount]);

  // Track total elapsed seconds while active and unpaused
  useEffect(() => {
    if (phase !== 'active' || paused) return;
    const id = window.setInterval(() => {
      setElapsedSec((prev) => prev + 1);
    }, 1000);
    return () => window.clearInterval(id);
  }, [phase, paused]);

  const startQuestionTimer = useCallback(
    (item: PracticeItem, timed: boolean) => {
      const now = Date.now();
      setQuestionStartedAtMs(now);
      setPausedRemainingMs(null);
      if (timed && bundle) {
        const limit = item.question.time_limit_sec ?? bundle.quiz.default_time_limit_sec;
        setQuestionEndsAt(new Date(now + limit * 1000).toISOString());
      } else {
        setQuestionEndsAt(null);
      }
    },
    [bundle]
  );

  const launchRun = useCallback(
    (chosenItems: PracticeItem[], retryWrong = false) => {
      if (chosenItems.length === 0) return;
      setRunSeed(`${Date.now()}-${Math.random().toString(36).slice(2, 7)}`);
      setItems(chosenItems);
      setCurrentIndex(0);
      setSelectedIds([]);
      setRevealed(false);
      setPaused(false);
      setRecords([]);
      setElapsedSec(0);
      setReviewFilter('all');
      setIsRetryRun(retryWrong);
      setPhase('active');
      startQuestionTimer(chosenItems[0], useTimer);
      window.scrollTo(0, 0);
    },
    [startQuestionTimer, useTimer]
  );

  const handleStartPractice = () => {
    if (!bundle) return;
    const picked = selectPracticeQuestions(bundle.questions, {
      selectedVariants: selectedVariants.length > 0 ? selectedVariants : null,
      rangeStart: safeRangeStart,
      rangeEnd: safeRangeEnd,
      questionCount: Math.max(1, Math.min(rangedPoolCount, questionCount || rangedPoolCount)),
      selectionMode,
    });
    launchRun(picked);
  };

  const currentItem = items[currentIndex] ?? null;

  const currentAllowMultiple = useMemo(() => {
    if (!currentItem || !bundle) return false;
    return currentItem.question.allow_multiple_override ?? bundle.quiz.allow_multiple_answers;
  }, [currentItem, bundle]);

  const currentLimitSec = useMemo(() => {
    if (!currentItem || !bundle) return 30;
    return currentItem.question.time_limit_sec ?? bundle.quiz.default_time_limit_sec;
  }, [currentItem, bundle]);

  const displayedOptions = useMemo(() => {
    if (!currentItem) return [];
    if (!shuffleOptions) return currentItem.question.options;
    return deterministicShuffle(
      currentItem.question.options,
      `${runSeed}:${currentItem.question.id}:${currentIndex}`
    );
  }, [currentItem, shuffleOptions, runSeed, currentIndex]);

  const currentRecord = useMemo(() => {
    if (!currentItem) return null;
    return records[currentIndex] ?? null;
  }, [currentItem, records, currentIndex]);

  const handleToggleOption = useCallback(
    (optId: string) => {
      if (!currentItem || revealed || paused) return;
      if (currentAllowMultiple) {
        setSelectedIds((prev) =>
          prev.includes(optId) ? prev.filter((id) => id !== optId) : [...prev, optId]
        );
      } else {
        setSelectedIds([optId]);
      }
    },
    [currentItem, revealed, paused, currentAllowMultiple]
  );

  const finalizeCurrentQuestion = useCallback(
    (timedOut = false) => {
      if (!currentItem || !bundle || revealed) return;
      const chosen = timedOut ? [] : selectedIds;
      if (!timedOut && chosen.length === 0) return;

      const elapsed = Math.max(100, Date.now() - questionStartedAtMs);
      const graded = gradePracticeAnswer(
        currentItem.question,
        bundle.quiz.allow_multiple_answers,
        chosen
      );

      const rec: PracticeRecord = {
        item: currentItem,
        selectedIds: [...chosen],
        isCorrect: !timedOut && graded.isCorrect,
        timedOut,
        pointsEarned: !timedOut ? graded.pointsEarned : 0,
        responseTimeMs: elapsed,
      };

      setRecords((prev) => {
        const next = [...prev];
        next[currentIndex] = rec;
        return next;
      });
      setRevealed(true);
      setQuestionEndsAt(null);
    },
    [currentItem, bundle, revealed, selectedIds, questionStartedAtMs, currentIndex]
  );

  const handleNextQuestion = useCallback(() => {
    if (!revealed) return;
    const nextIdx = currentIndex + 1;
    if (nextIdx >= items.length) {
      setPhase('summary');
      window.scrollTo(0, 0);
      return;
    }
    setCurrentIndex(nextIdx);
    setSelectedIds([]);
    setRevealed(false);
    startQuestionTimer(items[nextIdx], useTimer);
    window.scrollTo(0, 0);
  }, [revealed, currentIndex, items, startQuestionTimer, useTimer]);

  const handleTogglePause = () => {
    if (revealed) return;
    if (!paused) {
      if (useTimer && questionEndsAt) {
        setPausedRemainingMs(Math.max(1000, Date.parse(questionEndsAt) - Date.now()));
        setQuestionEndsAt(null);
      }
      setPaused(true);
    } else {
      if (useTimer && pausedRemainingMs != null) {
        setQuestionEndsAt(new Date(Date.now() + pausedRemainingMs).toISOString());
        setPausedRemainingMs(null);
      }
      setPaused(false);
    }
  };

  // Keyboard shortcuts for desktop comfort: 1-8 selects options, Enter submits / advances
  useEffect(() => {
    if (phase !== 'active' || !currentItem) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName)) return;
      if (paused) return;

      if (e.key === 'Enter') {
        if (!revealed && selectedIds.length > 0) {
          e.preventDefault();
          finalizeCurrentQuestion(false);
        } else if (revealed) {
          e.preventDefault();
          handleNextQuestion();
        }
        return;
      }

      if (!revealed && /^[1-8]$/.test(e.key)) {
        const idx = Number(e.key) - 1;
        if (idx >= 0 && idx < displayedOptions.length) {
          e.preventDefault();
          handleToggleOption(displayedOptions[idx].id);
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    phase,
    currentItem,
    paused,
    revealed,
    selectedIds.length,
    displayedOptions,
    finalizeCurrentQuestion,
    handleNextQuestion,
    handleToggleOption,
  ]);

  const handleBackToCatalog = () => {
    setBundle(null);
    setPhase('catalog');
    onClearInitialQuiz?.();
    window.scrollTo(0, 0);
  };

  // Live metrics
  const answeredCount = records.filter(Boolean).length;
  const correctCount = records.filter((r) => r?.isCorrect).length;
  const wrongCount = answeredCount - correctCount;
  const liveAccuracy = answeredCount > 0 ? Math.round((correctCount / answeredCount) * 100) : 0;

  // Record anonymous completion stats once per completed run
  useEffect(() => {
    if (phase !== 'summary' || !bundle || items.length === 0 || answeredCount === 0) return;
    if (loggedRunSeedRef.current === runSeed) return;
    loggedRunSeedRef.current = runSeed;
    void quizService.recordOpenPracticeRun({
      quiz_id: bundle.quiz.id,
      quiz_title: bundle.quiz.title,
      quiz_subject: bundle.quiz.subject,
      total_questions: items.length,
      answered_count: answeredCount,
      correct_count: correctCount,
      elapsed_sec: elapsedSec,
      timed: useTimer,
      is_retry_wrong: isRetryRun,
      selected_variants: selectedVariants.length > 0 ? selectedVariants : null,
    });
  }, [
    phase,
    bundle,
    items.length,
    answeredCount,
    correctCount,
    elapsedSec,
    useTimer,
    isRetryRun,
    selectedVariants,
    runSeed,
  ]);

  // ============================================================================
  // PHASE 1: OPEN TESTS CATALOG
  // ============================================================================
  if (phase === 'catalog') {
    return (
      <main className="w-full max-w-[1920px] mx-auto px-3.5 sm:px-6 lg:px-8 xl:px-10 pt-4 pb-16 space-y-6">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div className="max-w-2xl">
            <div className="text-xs uppercase tracking-wider font-medium text-[#1F6B48] mb-1">
              {t.practice.openBadge}
            </div>
            <h1 className="font-academic text-2xl sm:text-3xl lg:text-4xl font-semibold text-[#181A1F]">
              {t.practice.heading}
            </h1>
            <p className="text-sm sm:text-base text-[#4E5563] mt-1.5 leading-relaxed">
              {t.practice.lead}
            </p>
          </div>

          {catalog.length > 0 && (
            <div className="w-full sm:w-80">
              <input
                type="search"
                value={catalogQuery}
                onChange={(e) => setCatalogQuery(e.target.value)}
                placeholder={t.practice.searchCatalogPlaceholder}
                className="field-input"
              />
            </div>
          )}
        </div>

        {error && (
          <div role="alert" className="rounded-md bg-[#F8E8E8] text-[#9E2A2B] px-4 py-3 text-sm">
            {error}
          </div>
        )}

        {catalogLoading ? (
          <div className="sheet rounded-lg p-12">
            <BrandLoader size="md" />
          </div>
        ) : filteredCatalog.length === 0 ? (
          <div className="sheet rounded-lg p-10 sm:p-14 text-center space-y-3 max-w-2xl mx-auto">
            <h2 className="font-academic text-xl font-semibold text-[#181A1F]">
              {t.practice.emptyTitle}
            </h2>
            <p className="text-sm text-[#4E5563] leading-relaxed">{t.practice.emptyDesc}</p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
            {filteredCatalog.map((item) => {
              const vNames = Object.keys(item.variant_counts ?? {});
              return (
                <div
                  key={item.id}
                  className="sheet rounded-lg p-6 flex flex-col justify-between gap-5"
                >
                  <div className="space-y-3">
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <span className="px-2.5 py-0.5 rounded bg-[#E5F2EC] text-[#1F6B48] font-medium">
                        {t.practice.openBadge}
                      </span>
                      {item.subject && (
                        <span className="px-2.5 py-0.5 rounded bg-[#E7EEF6] text-[#1D3557] font-medium">
                          {item.subject}
                        </span>
                      )}
                    </div>

                    <div>
                      <h2 className="font-academic text-xl font-semibold text-[#181A1F] leading-snug">
                        {item.title}
                      </h2>
                      {item.description && (
                        <p className="text-sm text-[#4E5563] leading-relaxed mt-1.5 line-clamp-3">
                          {item.description}
                        </p>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <span className="font-mono-tabular px-2.5 py-1 rounded bg-[#EFEDE6] text-[#181A1F] font-medium">
                        {item.question_count} {t.admin.questionsHeading.toLowerCase()}
                      </span>
                      {vNames.length > 0 && (
                        <span className="font-mono-tabular px-2.5 py-1 rounded bg-[#E7EEF6] text-[#1D3557]">
                          {vNames.length} {t.admin.variantsHeading.toLowerCase()}: {vNames.join(', ')}
                        </span>
                      )}
                      <span className="font-mono-tabular px-2.5 py-1 rounded bg-[#EFEDE6] text-[#4E5563]">
                        {item.default_time_limit_sec} {t.app.secondsShort}
                      </span>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => void openQuizSetup(item.id)}
                    className="btn-primary w-full py-2.5 text-sm"
                  >
                    {t.practice.startSetup}
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </main>
    );
  }

  // ============================================================================
  // PHASE 2: PRACTICE SETUP (VARIANTS + QUESTION COUNT + 3 MODES + TIMER)
  // ============================================================================
  if (phase === 'setup') {
    if (bundleLoading || !bundle) {
      return (
        <main className="w-full max-w-[1920px] mx-auto px-3.5 sm:px-6 lg:px-8 xl:px-10 py-16">
          <BrandLoader size="md" />
        </main>
      );
    }

    const effectiveCount = Math.max(
      1,
      Math.min(rangedPoolCount || 1, questionCount || rangedPoolCount || 1)
    );
    const takeEnd = safeRangeStart + effectiveCount - 1;
    const presets = [10, 20, 30, 40, 50].filter((n) => n < rangedPoolCount);
    const defaultSec = bundle.quiz.default_time_limit_sec;
    const countPct =
      rangedPoolCount > 1 ? ((effectiveCount - 1) / (rangedPoolCount - 1)) * 100 : 100;
    const estMinutes = useTimer
      ? Math.max(1, Math.ceil((effectiveCount * defaultSec) / 60))
      : Math.max(1, Math.round(effectiveCount * 0.45));

    const toggleVariant = (v: string) => {
      setSelectedVariants((prev) => {
        const next = prev.includes(v) ? prev.filter((x) => x !== v) : [...prev, v];
        const nextTotal =
          next.length === 0
            ? bundle.questions.length
            : bundle.questions.filter((q) => q.variant && next.includes(q.variant.trim())).length;
        setRangeStart(1);
        setRangeEnd(Math.max(1, nextTotal));
        return next;
      });
    };

    const modeOptions: Array<{
      id: QuestionSelectionMode;
      shortLabel: string;
      desc: string;
    }> = [
      {
        id: 'random_all',
        shortLabel: t.practice.modeSegRandom,
        desc: t.admin.selRandomAllDesc
          .replace('{start}', String(safeRangeStart))
          .replace('{end}', String(safeRangeEnd))
          .replace('{count}', String(effectiveCount)),
      },
      {
        id: 'range_ordered',
        shortLabel: t.practice.modeSegOrdered,
        desc: t.admin.selRangeOrderedDesc
          .replace('{start}', String(safeRangeStart))
          .replace('{takeEnd}', String(takeEnd)),
      },
      {
        id: 'range_shuffled',
        shortLabel: t.practice.modeSegShuffled,
        desc: t.admin.selRangeShuffledDesc
          .replace('{start}', String(safeRangeStart))
          .replace('{takeEnd}', String(takeEnd)),
      },
    ];

    const activeModeMeta =
      modeOptions.find((opt) => opt.id === selectionMode) ?? modeOptions[0];

    const quickTargetCount = Math.min(15, Math.max(1, rangedPoolCount));
    const examTargetCount = Math.min(30, Math.max(1, rangedPoolCount));

    const smartPresets = [
      {
        id: 'quick' as const,
        title: t.practice.presetQuickTitle,
        sub: t.practice.presetQuickSub.replace('{count}', String(quickTargetCount)),
        active:
          effectiveCount === quickTargetCount &&
          !useTimer &&
          selectionMode === 'random_all',
        apply: () => {
          setQuestionCount(quickTargetCount);
          setSelectionMode('random_all');
          setUseTimer(false);
          setShuffleOptions(true);
        },
        icon: (
          <svg
            aria-hidden="true"
            viewBox="0 0 24 24"
            className="w-4 h-4"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2" />
          </svg>
        ),
      },
      {
        id: 'exam' as const,
        title: t.practice.presetExamTitle,
        sub: t.practice.presetExamSub
          .replace('{count}', String(examTargetCount))
          .replace('{sec}', String(defaultSec)),
        active:
          effectiveCount === examTargetCount &&
          useTimer &&
          selectionMode === 'random_all',
        apply: () => {
          setQuestionCount(examTargetCount);
          setSelectionMode('random_all');
          setUseTimer(true);
          setShuffleOptions(true);
        },
        icon: (
          <svg
            aria-hidden="true"
            viewBox="0 0 24 24"
            className="w-4 h-4"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <circle cx="12" cy="12" r="9" />
            <polyline points="12 7 12 12 15 14" />
          </svg>
        ),
      },
      {
        id: 'full' as const,
        title: t.practice.presetFullTitle,
        sub: t.practice.presetFullSub.replace('{count}', String(eligiblePoolCount)),
        active:
          safeRangeStart === 1 &&
          safeRangeEnd === eligiblePoolCount &&
          effectiveCount === eligiblePoolCount &&
          selectionMode === 'range_ordered',
        apply: () => {
          setRangeStart(1);
          setRangeEnd(Math.max(1, eligiblePoolCount));
          setQuestionCount(Math.max(1, eligiblePoolCount));
          setSelectionMode('range_ordered');
          setUseTimer(false);
        },
        icon: (
          <svg
            aria-hidden="true"
            viewBox="0 0 24 24"
            className="w-4 h-4"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path d="M4 19.5v-15A2.5 2.5 0 0 1 6.5 2H20v20H6.5a2.5 2.5 0 0 1 0-5H20" />
          </svg>
        ),
      },
    ];

    const stepQuestionCount = (delta: number) => {
      const next = Math.max(1, Math.min(Math.max(1, rangedPoolCount), effectiveCount + delta));
      setQuestionCount(next);
    };

    const playIcon = (
      <svg aria-hidden="true" viewBox="0 0 24 24" className="w-4 h-4 shrink-0" fill="currentColor">
        <path d="M7.5 5.65c0-1.08 1.18-1.74 2.1-1.18l9.8 5.85c.9.54.9 1.84 0 2.38l-9.8 5.85c-.92.55-2.1-.1-2.1-1.18V5.65Z" />
      </svg>
    );

    return (
      <>
        <main className="w-full max-w-[1440px] mx-auto px-3.5 sm:px-6 lg:px-8 xl:px-10 pt-3 pb-32 lg:pb-16 space-y-5">
          {/* Compact App-Grade Context Header */}
          <div className="space-y-2">
            <button
              type="button"
              onClick={handleBackToCatalog}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-[#4E5563] hover:text-[#181A1F] cursor-pointer transition-colors"
            >
              <svg
                aria-hidden="true"
                viewBox="0 0 24 24"
                className="w-4 h-4 shrink-0"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.2"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <path d="M15 18l-6-6 6-6" />
              </svg>
              <span>{t.practice.backToCatalog}</span>
            </button>

            <div className="flex flex-wrap items-center gap-2">
              <span className="px-2.5 py-0.5 rounded-full bg-[#E5F2EC] text-[#1F6B48] text-[11px] font-semibold">
                {t.practice.openBadge}
              </span>
              {bundle.quiz.subject && (
                <span className="px-2.5 py-0.5 rounded-full bg-[#E7EEF6] text-[#1D3557] text-[11px] font-semibold">
                  {bundle.quiz.subject}
                </span>
              )}
              <span className="px-2.5 py-0.5 rounded-full surface-subtle text-[#4E5563] text-[11px] font-mono-tabular font-semibold">
                {bundle.questions.length} {t.practice.questionsShort}
              </span>
            </div>

            <div className="space-y-1">
              <h1 className="font-academic text-2xl sm:text-3xl font-semibold text-[#181A1F] leading-tight">
                {bundle.quiz.title}
              </h1>
              {bundle.quiz.description && (
                <p className="text-xs sm:text-sm text-[#4E5563] max-w-3xl leading-relaxed">
                  {bundle.quiz.description}
                </p>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
            {/* LEFT COLUMN: 1-Tap Smart Presets + Question Count Hero + Scope & Variants */}
            <div className="lg:col-span-7 space-y-4">
              {/* 1-Tap Smart Presets */}
              <section className="space-y-2">
                <div className="text-[11px] font-semibold uppercase tracking-wider text-[#767D8A] px-0.5">
                  {t.practice.smartPresetsHeading}
                </div>
                <div className="grid grid-cols-3 gap-2 sm:gap-3">
                  {smartPresets.map((preset) => (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={preset.apply}
                      className={`rounded-2xl p-3 sm:p-3.5 text-left cursor-pointer transition-all ${
                        preset.active ? 'bg-[#E7EEF6]' : 'sheet hover:opacity-95'
                      }`}
                      style={
                        preset.active
                          ? { boxShadow: '0 0 0 1.5px var(--accent) inset' }
                          : undefined
                      }
                    >
                      <span
                        className={`w-8 h-8 rounded-xl inline-flex items-center justify-center mb-2 transition-colors ${
                          preset.active
                            ? 'bg-[#1D3557] text-[#FFFFFF]'
                            : 'surface-subtle text-[#4E5563]'
                        }`}
                      >
                        {preset.icon}
                      </span>
                      <div className="text-xs sm:text-sm font-semibold text-[#181A1F] leading-tight truncate">
                        {preset.title}
                      </div>
                      <div className="text-[11px] text-[#767D8A] font-mono-tabular mt-0.5 truncate">
                        {preset.sub}
                      </div>
                    </button>
                  ))}
                </div>
              </section>

              {/* Hero Question Count Stepper + Slider Card */}
              <section className="sheet rounded-2xl p-5 sm:p-6 space-y-4">
                <div className="flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <label
                      htmlFor="practice-q-count"
                      className="block text-[11px] font-semibold uppercase tracking-wider text-[#767D8A]"
                    >
                      {t.admin.questionCountLabel}
                    </label>
                    <p className="text-xs text-[#767D8A] mt-0.5">
                      {t.practice.countFromPoolHint.replace('{max}', String(rangedPoolCount))}
                    </p>
                  </div>

                  {/* Tactile Numeric Stepper */}
                  <div className="inline-flex items-center gap-1 p-1 rounded-xl surface-subtle shrink-0">
                    <button
                      type="button"
                      onClick={() => stepQuestionCount(-5)}
                      disabled={effectiveCount <= 1}
                      aria-label="-5"
                      className="w-8 h-8 rounded-lg sheet-flat text-[#181A1F] inline-flex items-center justify-center cursor-pointer transition-opacity hover:opacity-80 disabled:opacity-40"
                    >
                      <svg
                        aria-hidden="true"
                        viewBox="0 0 24 24"
                        className="w-4 h-4"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="2.4"
                        strokeLinecap="round"
                      >
                        <line x1="5" y1="12" x2="19" y2="12" />
                      </svg>
                    </button>
                    <input
                      id="practice-q-count"
                      type="number"
                      min={1}
                      max={rangedPoolCount}
                      value={questionCount}
                      onChange={(e) => {
                        const val = Number(e.target.value);
                        setQuestionCount(
                          Number.isFinite(val)
                            ? Math.max(0, Math.min(rangedPoolCount, Math.round(val)))
                            : 1
                        );
                      }}
                      className="no-spinner w-12 text-center bg-transparent font-mono-tabular text-lg font-bold text-[#181A1F] focus-visible:!shadow-none"
                    />
                    <button
                      type="button"
                      onClick={() => stepQuestionCount(5)}
                      disabled={effectiveCount >= rangedPoolCount}
                      aria-label="+5"
                      className="w-8 h-8 rounded-lg sheet-flat text-[#181A1F] inline-flex items-center justify-center cursor-pointer transition-opacity hover:opacity-80 disabled:opacity-40"
                    >
                      <svg
                        aria-hidden="true"
                        viewBox="0 0 24 24"
                        className="w-4 h-4"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="2.4"
                        strokeLinecap="round"
                      >
                        <line x1="12" y1="5" x2="12" y2="19" />
                        <line x1="5" y1="12" x2="19" y2="12" />
                      </svg>
                    </button>
                  </div>
                </div>

                {rangedPoolCount > 1 && (
                  <input
                    type="range"
                    min={1}
                    max={rangedPoolCount}
                    value={effectiveCount}
                    aria-label={t.admin.questionCountLabel}
                    onChange={(e) => setQuestionCount(Number(e.target.value))}
                    className="practice-slider"
                    style={{
                      background: `linear-gradient(to right, var(--accent) ${countPct}%, var(--bg-track-off) ${countPct}%)`,
                    }}
                  />
                )}

                <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
                  {presets.map((n) => (
                    <button
                      key={n}
                      type="button"
                      onClick={() => setQuestionCount(n)}
                      className={`shrink-0 px-3.5 py-1.5 rounded-full text-xs font-mono-tabular font-semibold cursor-pointer transition-colors ${
                        effectiveCount === n
                          ? 'bg-[#1D3557] text-[#FFFFFF]'
                          : 'bg-[#EFEDE6] text-[#4E5563] hover:bg-[#E7EEF6]'
                      }`}
                    >
                      {n}
                    </button>
                  ))}
                  <button
                    type="button"
                    onClick={() => setQuestionCount(rangedPoolCount)}
                    className={`shrink-0 px-3.5 py-1.5 rounded-full text-xs font-semibold cursor-pointer transition-colors ${
                      effectiveCount === rangedPoolCount
                        ? 'bg-[#1D3557] text-[#FFFFFF]'
                        : 'bg-[#EFEDE6] text-[#4E5563] hover:bg-[#E7EEF6]'
                    }`}
                  >
                    {t.admin.allQuestionsPreset} ({rangedPoolCount})
                  </button>
                </div>
              </section>

              {/* Scope & Variants Card */}
              {(variantEntries.length > 0 || eligiblePoolCount > 1) && (
                <section className="sheet rounded-2xl p-5 sm:p-6 space-y-5">
                  {variantEntries.length > 0 && (
                    <div className="space-y-2.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[11px] font-semibold uppercase tracking-wider text-[#767D8A]">
                          {t.admin.variantsHeading}
                        </span>
                        <span className="text-xs font-mono-tabular text-[#767D8A]">
                          {eligiblePoolCount} {t.practice.questionsShort}
                        </span>
                      </div>
                      <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedVariants([]);
                            setRangeStart(1);
                            setRangeEnd(Math.max(1, bundle.questions.length));
                          }}
                          className={`shrink-0 px-3.5 py-1.5 rounded-full text-xs font-semibold cursor-pointer transition-colors ${
                            selectedVariants.length === 0
                              ? 'bg-[#1D3557] text-[#FFFFFF]'
                              : 'bg-[#EFEDE6] text-[#4E5563] hover:bg-[#E7EEF6]'
                          }`}
                        >
                          {t.admin.allVariantsMix} ({bundle.questions.length})
                        </button>
                        {variantEntries.map(([vName, cnt]) => {
                          const active = selectedVariants.includes(vName);
                          return (
                            <button
                              key={vName}
                              type="button"
                              onClick={() => toggleVariant(vName)}
                              className={`shrink-0 px-3.5 py-1.5 rounded-full text-xs font-mono-tabular font-semibold cursor-pointer transition-colors ${
                                active
                                  ? 'bg-[#1D3557] text-[#FFFFFF]'
                                  : 'bg-[#EFEDE6] text-[#4E5563] hover:bg-[#E7EEF6]'
                              }`}
                            >
                              {t.admin.variantLabel} {vName} ({cnt})
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {variantEntries.length > 0 && eligiblePoolCount > 1 && (
                    <div className="practice-divider" />
                  )}

                  <QuestionRangePicker
                    poolMax={eligiblePoolCount}
                    rangeStart={safeRangeStart}
                    rangeEnd={safeRangeEnd}
                    onChangeRange={(s, e) => {
                      setRangeStart(s);
                      setRangeEnd(e);
                    }}
                    surfaceClass="bg-[#EFEDE6]"
                  />
                </section>
              )}
            </div>

            {/* RIGHT COLUMN: Grouped Native Settings Sheet + Desktop Launch CTA */}
            <aside className="lg:col-span-5 lg:sticky lg:top-6">
              <div className="sheet rounded-2xl p-5 sm:p-6 space-y-5">
                {/* 3-Way Segmented Control: Question Selection & Ordering */}
                <div className="space-y-2.5">
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-[#767D8A]">
                    {t.admin.selectionModeLabel}
                  </div>
                  <div className="grid grid-cols-3 gap-1 p-1 rounded-xl surface-subtle">
                    {modeOptions.map((opt) => {
                      const active = selectionMode === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => setSelectionMode(opt.id)}
                          className={`py-2 px-2 rounded-lg text-xs font-semibold cursor-pointer transition-all truncate ${
                            active
                              ? 'practice-seg-active'
                              : 'text-[#4E5563] hover:text-[#181A1F]'
                          }`}
                        >
                          {opt.shortLabel}
                        </button>
                      );
                    })}
                  </div>
                  <p className="text-xs text-[#767D8A] leading-relaxed px-0.5">
                    {activeModeMeta.desc}
                  </p>
                </div>

                <div className="practice-divider" />

                {/* 2-Way Segmented Control: Time Mode */}
                <div className="space-y-2.5">
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-[#767D8A]">
                    {t.practice.timerModeLabel}
                  </div>
                  <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl surface-subtle">
                    <button
                      type="button"
                      onClick={() => setUseTimer(false)}
                      className={`py-2.5 px-3 rounded-lg text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer transition-all ${
                        !useTimer
                          ? 'practice-seg-active'
                          : 'text-[#4E5563] hover:text-[#181A1F]'
                      }`}
                    >
                      <svg
                        aria-hidden="true"
                        viewBox="0 0 24 24"
                        className="w-4 h-4 shrink-0"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="2"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      >
                        <path d="M18.178 8c5.096 0 5.096 8 0 8-5.095 0-7.133-8-12.739-8-4.585 0-4.585 8 0 8 5.606 0 7.644-8 12.74-8Z" />
                      </svg>
                      <span className="truncate">{t.practice.timerSegUntimed}</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => setUseTimer(true)}
                      className={`py-2.5 px-3 rounded-lg text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer transition-all ${
                        useTimer
                          ? 'practice-seg-active'
                          : 'text-[#4E5563] hover:text-[#181A1F]'
                      }`}
                    >
                      <svg
                        aria-hidden="true"
                        viewBox="0 0 24 24"
                        className="w-4 h-4 shrink-0"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="2"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      >
                        <circle cx="12" cy="12" r="9" />
                        <polyline points="12 7 12 12 15 14" />
                      </svg>
                      <span className="truncate">
                        {t.practice.timerSegExam.replace('{sec}', String(defaultSec))}
                      </span>
                    </button>
                  </div>
                  <p className="text-xs text-[#767D8A] leading-relaxed px-0.5">
                    {useTimer ? t.practice.timerTimedDesc : t.practice.timerUntimedDesc}
                  </p>
                </div>

                <div className="practice-divider" />

                {/* Shuffle Answer Options Switch */}
                <ToggleSwitch
                  checked={shuffleOptions}
                  onChange={setShuffleOptions}
                  label={t.practice.shuffleOptionsLabel}
                  description={t.practice.shuffleOptionsDesc}
                />

                {/* Desktop Ready Telemetry + Start Button */}
                <div className="hidden lg:block space-y-3 pt-1">
                  <div className="practice-divider" />
                  <div className="surface-inset rounded-xl px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs">
                    <span className="text-[#767D8A]">{t.practice.readySummaryLabel}</span>
                    <span className="font-mono-tabular font-semibold text-[#181A1F]">
                      {effectiveCount} {t.practice.questionsShort}
                      {eligiblePoolCount > 1 ? ` · #${safeRangeStart}–${safeRangeEnd}` : ''}
                      {' · '}~{estMinutes} {t.practice.minutesShort}
                    </span>
                  </div>
                  <button
                    type="button"
                    disabled={eligiblePoolCount === 0}
                    onClick={handleStartPractice}
                    className="btn-primary w-full py-3.5 text-base rounded-xl inline-flex items-center justify-center gap-2"
                  >
                    {playIcon}
                    <span>{t.practice.startNow}</span>
                  </button>
                </div>
              </div>
            </aside>
          </div>
        </main>

        {/* MOBILE STICKY THUMB-ZONE LAUNCH DOCK */}
        <div className="fixed bottom-0 inset-x-0 z-30 lg:hidden practice-launch-dock px-4 pt-2.5 pb-[calc(0.875rem+env(safe-area-inset-bottom))]">
          <div className="max-w-xl mx-auto space-y-2">
            <div className="flex items-center justify-between gap-2 text-[11px] font-mono-tabular text-[#767D8A]">
              <span className="truncate">
                {effectiveCount} {t.practice.questionsShort}
                {eligiblePoolCount > 1 ? ` · #${safeRangeStart}–${safeRangeEnd}` : ''}
                {' · '}
                {activeModeMeta.shortLabel}
              </span>
              <span className="shrink-0 font-semibold text-[#4E5563]">
                {useTimer
                  ? `${defaultSec} ${t.app.secondsShort}`
                  : `~${estMinutes} ${t.practice.minutesShort}`}
              </span>
            </div>
            <button
              type="button"
              disabled={eligiblePoolCount === 0}
              onClick={handleStartPractice}
              className="btn-primary w-full py-3.5 rounded-2xl text-sm font-semibold inline-flex items-center justify-center gap-2"
            >
              {playIcon}
              <span>
                {t.practice.startNow} ({effectiveCount})
              </span>
            </button>
          </div>
        </div>
      </>
    );
  }

  // ============================================================================
  // PHASE 3: ACTIVE PRACTICE QUIZ (DESKTOP 2-COLUMN + FIXED BOTTOM ACTION DOCK)
  // ============================================================================
  if (phase === 'active' && currentItem && bundle) {
    const q = currentItem.question;
    const progressPct = Math.round(((currentIndex + (revealed ? 1 : 0)) / items.length) * 100);
    const hasAltCorrect = !currentAllowMultiple && q.correct_option_ids.length > 1;

    return (
      <>
        <main className="w-full max-w-[1920px] mx-auto px-3.5 sm:px-6 lg:px-8 xl:px-10 pt-2 pb-28 space-y-5">
          {/* Top Context Strip */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2 text-xs sm:text-sm text-[#4E5563]">
              <span className="px-2.5 py-1 rounded bg-[#E5F2EC] text-[#1F6B48] font-medium">
                {t.practice.openBadge}
              </span>
              <span className="font-medium text-[#181A1F]">{bundle.quiz.title}</span>
            </div>
            <div className="flex items-center gap-2">
              {!revealed && (
                <button
                  type="button"
                  onClick={handleTogglePause}
                  className="btn-secondary text-xs py-1.5 px-3"
                >
                  {paused ? t.practice.resumePractice : t.practice.pausePractice}
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  setPhase('summary');
                  window.scrollTo(0, 0);
                }}
                className="btn-ghost text-xs sm:text-sm"
              >
                {t.practice.finishEarly}
              </button>
            </div>
          </div>

          {paused && (
            <div className="rounded-md bg-[#F7EFE1] text-[#9A6316] px-5 py-3.5 text-sm font-medium flex flex-wrap items-center justify-between gap-3">
              <span>{t.practice.pausedBanner}</span>
              <button
                type="button"
                onClick={handleTogglePause}
                className="btn-primary text-xs py-1.5 px-3.5"
              >
                {t.practice.resumePractice}
              </button>
            </div>
          )}

          {/* Mobile Compact HUD (hidden on lg+) */}
          <div className="lg:hidden sheet rounded-lg p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-mono-tabular font-semibold px-2.5 py-1 rounded bg-[#EFEDE6] text-[#181A1F]">
                  {t.room.questionOf} {currentIndex + 1} {t.room.of} {items.length}
                </span>
                {q.variant && (
                  <span className="font-mono-tabular font-medium px-2.5 py-1 rounded bg-[#E7EEF6] text-[#1D3557]">
                    {t.admin.variantLabel} {q.variant}
                    {currentItem.variantNumber ? `-${currentItem.variantNumber}` : ''}
                  </span>
                )}
                <span className="font-mono-tabular px-2 py-1 rounded bg-[#F6F5F0] text-[#767D8A]">
                  {t.admin.bankNumberTag.replace('{num}', String(currentItem.bankNumber))}
                </span>
              </div>
              <span className="font-mono-tabular font-semibold text-[#1F6B48]">
                {correctCount}/{answeredCount}
              </span>
            </div>

            {useTimer && !revealed ? (
              <TimerBar
                endsAt={questionEndsAt}
                totalSeconds={currentLimitSec}
                serverOffsetMs={0}
                isPaused={paused}
                pausedRemainingMs={pausedRemainingMs}
                label={t.room.timeRemaining}
                onExpire={() => finalizeCurrentQuestion(true)}
              />
            ) : (
              <div className="h-1.5 w-full rounded-full bg-[#EFEDE6] overflow-hidden">
                <div
                  className="h-full rounded-full transition-all duration-300"
                  style={{ width: `${progressPct}%`, backgroundColor: 'var(--accent)' }}
                />
              </div>
            )}
          </div>

          {/* 12-Column Responsive Exam Workspace */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            {/* Main Question Sheet */}
            <div className="relative overflow-hidden lg:col-span-8 sheet rounded-xl p-5 sm:p-8 lg:p-9 space-y-6">
              <QuestionWatermark number={currentIndex + 1} size="lg" />
              {/* Desktop Question Metadata Row */}
              <div className="relative z-10 hidden lg:flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-2.5">
                  <QuestionIndexLabel
                    label={t.room.questionOf}
                    number={currentIndex + 1}
                    total={items.length}
                  />
                  {q.variant && (
                    <span className="font-mono-tabular text-xs font-medium px-2.5 py-0.5 rounded bg-[#E7EEF6] text-[#1D3557]">
                      {t.admin.variantLabel} {q.variant}
                      {currentItem.variantNumber ? ` · ${q.variant}-${currentItem.variantNumber}` : ''}
                    </span>
                  )}
                  <span className="font-mono-tabular text-xs px-2.5 py-0.5 rounded bg-[#F6F5F0] text-[#767D8A]">
                    {t.admin.bankNumberTag.replace('{num}', String(currentItem.bankNumber))}
                  </span>
                </div>
                {currentRecord && (
                  <span className="font-mono-tabular text-xs text-[#4E5563]">
                    {t.room.yourResponseTime}: {formatDurationMs(currentRecord.responseTimeMs)}
                  </span>
                )}
              </div>

              {/* Prompt */}
              {(() => {
                const media = resolveQuestionMedia(q.prompt, q.image_url);
                return (
                  <div className="relative z-10 space-y-4">
                    {media.promptText && (
                      <h2 className="font-academic text-xl sm:text-2xl font-semibold text-[#181A1F] leading-snug whitespace-pre-line">
                        {media.promptText}
                      </h2>
                    )}

                    {media.imageUrl && (
                      <QuestionImage url={media.imageUrl} maxHeightClass="max-h-80" zoomable />
                    )}

                    {!revealed && (
                      <p className="text-xs text-[#767D8A]">
                        {currentAllowMultiple ? t.room.selectMultipleHint : t.room.selectOneHint}
                      </p>
                    )}
                  </div>
                );
              })()}

              {/* Options */}
              <div className="space-y-3">
                {displayedOptions.map((opt, idx) => {
                  const isSelected = selectedIds.includes(opt.id);
                  const isCorrectOpt = q.correct_option_ids.includes(opt.id);
                  const wasChosen = currentRecord?.selectedIds.includes(opt.id) ?? false;

                  let tileBg = 'bg-[#F2F0EA] hover:bg-[#E7E4DC]';
                  let accentBarColor = 'transparent';
                  let badgeBg = 'bg-[#E3E0D6] text-[#4E5563]';

                  if (revealed) {
                    if (isCorrectOpt) {
                      tileBg = 'bg-[#E5F2EC]';
                      accentBarColor = 'var(--correct)';
                      badgeBg = 'bg-[#1F6B48] text-[#FFFFFF]';
                    } else if (wasChosen) {
                      tileBg = 'bg-[#F8E8E8]';
                      accentBarColor = 'var(--incorrect)';
                      badgeBg = 'bg-[#9E2A2B] text-[#FFFFFF]';
                    } else {
                      tileBg = 'bg-[#F6F5F0]';
                    }
                  } else if (isSelected) {
                    tileBg = 'bg-[#E7EEF6]';
                    accentBarColor = 'var(--accent)';
                    badgeBg = 'bg-[#1D3557] text-[#FFFFFF]';
                  }

                  const disabled = revealed || paused;

                  return (
                    <button
                      key={opt.id}
                      type="button"
                      disabled={disabled}
                      onClick={() => handleToggleOption(opt.id)}
                      className={`relative w-full text-left rounded-md p-4 pl-5 transition-colors overflow-hidden ${tileBg} ${
                        disabled ? 'cursor-default' : 'cursor-pointer'
                      }`}
                    >
                      <span
                        className="absolute left-0 top-0 bottom-0 w-1 transition-colors"
                        style={{ backgroundColor: accentBarColor }}
                      />
                      <div className="flex items-start gap-3.5 min-w-0">
                        <span
                          className={`w-7 h-7 rounded text-xs font-mono-tabular font-semibold flex items-center justify-center shrink-0 mt-0.5 ${badgeBg}`}
                        >
                          {optionLetter(idx)}
                        </span>
                        <span className="text-sm sm:text-base text-[#181A1F] leading-relaxed">
                          {opt.text}
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>

              {/* Result Feedback Banner */}
              {revealed && currentRecord && (
                <div
                  className={`rounded-md px-4 py-3 text-sm font-medium ${
                    currentRecord.timedOut
                      ? 'bg-[#F7EFE1] text-[#9A6316]'
                      : currentRecord.isCorrect
                        ? 'bg-[#E5F2EC] text-[#1F6B48]'
                        : 'bg-[#F8E8E8] text-[#9E2A2B]'
                  }`}
                >
                  {currentRecord.timedOut
                    ? t.room.timeUpLabel
                    : currentRecord.isCorrect
                      ? t.room.correctLabel
                      : t.room.incorrectLabel}
                  {hasAltCorrect && (
                    <span className="font-normal text-xs ml-2 opacity-90">
                      · {t.admin.altCorrectBadge.replace('{count}', String(q.correct_option_ids.length))}
                    </span>
                  )}
                </div>
              )}

              {/* Educational Explanation */}
              {revealed && (q.explanation || q.explanation_attachment_url) && (
                <div className="relative rounded-md bg-[#F2F0EA] p-5 pl-6 overflow-hidden space-y-3">
                  <span
                    className="absolute left-0 top-0 bottom-0 w-1"
                    style={{ backgroundColor: 'var(--accent)' }}
                  />
                  <div className="text-xs uppercase tracking-wider font-semibold text-[#1D3557]">
                    {t.room.explanationHeading}
                  </div>
                  {q.explanation && (
                    <p className="text-sm text-[#181A1F] leading-relaxed whitespace-pre-line">
                      {q.explanation}
                    </p>
                  )}
                  {q.explanation_attachment_url && (
                    <div>
                      {/\.(png|jpe?g|gif|webp|svg)(\?|$)/i.test(q.explanation_attachment_url) ||
                      q.explanation_attachment_url.startsWith('data:image/') ? (
                        <img
                          src={q.explanation_attachment_url}
                          alt={q.explanation_attachment_name ?? t.room.attachmentLabel}
                          className="max-h-64 rounded object-contain bg-[#FFFFFF] p-2"
                        />
                      ) : (
                        <a
                          href={q.explanation_attachment_url}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-block text-sm font-medium text-[#1D3557] underline"
                        >
                          {q.explanation_attachment_name || t.room.attachmentLabel}
                        </a>
                      )}
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Desktop Sticky Exam Sidebar (lg+) */}
            <aside className="hidden lg:block lg:col-span-4 lg:sticky lg:top-6 space-y-4">
              <div className="sheet rounded-lg p-6 space-y-5">
                {useTimer && !revealed ? (
                  <TimerBar
                    endsAt={questionEndsAt}
                    totalSeconds={currentLimitSec}
                    serverOffsetMs={0}
                    isPaused={paused}
                    pausedRemainingMs={pausedRemainingMs}
                    label={t.room.timeRemaining}
                    onExpire={() => finalizeCurrentQuestion(true)}
                  />
                ) : (
                  <div className="space-y-2">
                    <div className="flex items-baseline justify-between gap-2">
                      <span className="text-xs font-medium uppercase tracking-wider text-[#767D8A]">
                        {t.practice.elapsedTime}
                      </span>
                      <span className="font-mono-tabular text-xl font-semibold text-[#181A1F]">
                        {formatSecondsClock(elapsedSec)}
                      </span>
                    </div>
                    <div className="h-2 w-full rounded-full bg-[#EFEDE6] overflow-hidden">
                      <div
                        className="h-full rounded-full transition-all duration-300"
                        style={{ width: `${progressPct}%`, backgroundColor: 'var(--accent)' }}
                      />
                    </div>
                  </div>
                )}

                <div className="grid grid-cols-3 gap-2.5 text-center">
                  <div className="rounded-md bg-[#E5F2EC] p-2.5">
                    <div className="text-[11px] text-[#1F6B48] font-medium">{t.stats.correct}</div>
                    <div className="font-mono-tabular text-lg font-semibold text-[#1F6B48]">
                      {correctCount}
                    </div>
                  </div>
                  <div className="rounded-md bg-[#F8E8E8] p-2.5">
                    <div className="text-[11px] text-[#9E2A2B] font-medium">{t.stats.incorrect}</div>
                    <div className="font-mono-tabular text-lg font-semibold text-[#9E2A2B]">
                      {wrongCount}
                    </div>
                  </div>
                  <div className="rounded-md bg-[#F6F5F0] p-2.5">
                    <div className="text-[11px] text-[#767D8A] font-medium">{t.stats.accuracy}</div>
                    <div className="font-mono-tabular text-lg font-semibold text-[#181A1F]">
                      {liveAccuracy}%
                    </div>
                  </div>
                </div>

                {/* Question Progress Map */}
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between text-xs text-[#767D8A]">
                    <span className="uppercase tracking-wider font-medium">
                      {t.practice.progressHeading}
                    </span>
                    <span className="font-mono-tabular">
                      {answeredCount} / {items.length}
                    </span>
                  </div>
                  <div className="grid grid-cols-8 gap-1.5 max-h-56 overflow-y-auto pr-1">
                    {items.map((it, idx) => {
                      const rec = records[idx];
                      let cls = 'bg-[#EFEDE6] text-[#4E5563]';
                      if (idx === currentIndex) {
                        cls = 'bg-[#1D3557] text-[#FFFFFF]';
                      } else if (rec?.isCorrect) {
                        cls = 'bg-[#E5F2EC] text-[#1F6B48]';
                      } else if (rec) {
                        cls = 'bg-[#F8E8E8] text-[#9E2A2B]';
                      }
                      return (
                        <span
                          key={`${it.question.id}-${idx}`}
                          className={`h-7 rounded text-[11px] font-mono-tabular font-semibold flex items-center justify-center ${cls}`}
                        >
                          {idx + 1}
                        </span>
                      );
                    })}
                  </div>
                </div>
              </div>
            </aside>
          </div>
        </main>

        {/* FIXED BOTTOM ACTION DOCK — Stable Button Position Across All Questions */}
        <div className="fixed bottom-0 inset-x-0 z-30 quiz-action-dock">
          <div className="w-full max-w-[1920px] mx-auto px-3.5 sm:px-6 lg:px-8 xl:px-10 py-3.5 flex items-center justify-between gap-4">
            <div className="min-w-0 flex items-center gap-3 text-xs sm:text-sm">
              <span className="font-mono-tabular font-semibold text-[#181A1F] shrink-0">
                {currentIndex + 1} / {items.length}
              </span>
              {revealed && currentRecord ? (
                <span
                  className={`px-2.5 py-1 rounded text-xs font-medium truncate ${
                    currentRecord.timedOut
                      ? 'bg-[#F7EFE1] text-[#9A6316]'
                      : currentRecord.isCorrect
                        ? 'bg-[#E5F2EC] text-[#1F6B48]'
                        : 'bg-[#F8E8E8] text-[#9E2A2B]'
                  }`}
                >
                  {currentRecord.timedOut
                    ? t.room.timeUpLabel
                    : currentRecord.isCorrect
                      ? t.room.correctLabel
                      : t.room.incorrectLabel}
                </span>
              ) : (
                <span className="hidden md:inline text-xs text-[#767D8A] truncate">
                  {t.practice.keyboardHint}
                </span>
              )}
            </div>

            <div className="flex items-center gap-2.5 shrink-0">
              {!revealed ? (
                <button
                  type="button"
                  disabled={paused || selectedIds.length === 0}
                  onClick={() => finalizeCurrentQuestion(false)}
                  className="btn-primary py-3 px-6 min-w-[175px] sm:min-w-[215px]"
                >
                  {t.room.submitAnswer}
                </button>
              ) : (
                <button
                  type="button"
                  onClick={handleNextQuestion}
                  className="btn-primary py-3 px-6 min-w-[175px] sm:min-w-[215px]"
                >
                  {currentIndex + 1 >= items.length ? t.room.finishAttempt : t.room.nextQuestion}
                </button>
              )}
            </div>
          </div>
        </div>
      </>
    );
  }

  // ============================================================================
  // PHASE 4: PRACTICE SUMMARY & MISTAKE REVIEW
  // ============================================================================
  const totalRunCount = items.length;
  const totalTimeMs = records.reduce((acc, r) => acc + (r?.responseTimeMs ?? 0), 0);
  const avgTimeMs = answeredCount > 0 ? Math.round(totalTimeMs / answeredCount) : 0;
  const accuracyPct = totalRunCount > 0 ? Math.round((correctCount / totalRunCount) * 100) : 0;

  const wrongItems: PracticeItem[] = items.filter((_, idx) => {
    const rec = records[idx];
    return !rec || !rec.isCorrect;
  });

  const reviewRows = items
    .map((item, idx) => ({ item, idx, record: records[idx] ?? null }))
    .filter(({ record }) => {
      if (reviewFilter === 'wrong') return !record || !record.isCorrect;
      if (reviewFilter === 'correct') return Boolean(record?.isCorrect);
      return true;
    });

  return (
    <main className="w-full max-w-[1920px] mx-auto px-3.5 sm:px-6 lg:px-8 xl:px-10 pt-4 pb-16 space-y-6">
      <div className="sheet rounded-lg p-6 sm:p-9 space-y-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <div className="text-xs uppercase tracking-wider font-medium text-[#1F6B48] mb-1">
              {t.practice.openBadge}
            </div>
            <h1 className="font-academic text-2xl sm:text-3xl font-semibold text-[#181A1F]">
              {t.practice.summaryHeading}
            </h1>
            {bundle && <p className="text-sm text-[#4E5563] mt-1">{bundle.quiz.title}</p>}
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {wrongItems.length > 0 && (
              <button
                type="button"
                onClick={() => launchRun(wrongItems, true)}
                className="btn-primary text-sm"
              >
                {t.practice.retryWrong.replace('{count}', String(wrongItems.length))}
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                setPhase('setup');
                window.scrollTo(0, 0);
              }}
              className="btn-secondary text-sm"
            >
              {t.practice.newPractice}
            </button>
            <button type="button" onClick={handleBackToCatalog} className="btn-ghost text-sm">
              {t.practice.backToCatalog}
            </button>
          </div>
        </div>

        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="rounded-md bg-[#E5F2EC] p-4">
            <div className="text-xs text-[#1F6B48] font-medium">{t.stats.correct}</div>
            <div className="font-mono-tabular text-2xl font-semibold text-[#1F6B48] mt-1">
              {correctCount} / {totalRunCount}
            </div>
          </div>
          <div className="rounded-md bg-[#E7EEF6] p-4">
            <div className="text-xs text-[#1D3557] font-medium">{t.stats.accuracy}</div>
            <div className="font-mono-tabular text-2xl font-semibold text-[#1D3557] mt-1">
              {accuracyPct}%
            </div>
          </div>
          <div className="rounded-md bg-[#F6F5F0] p-4">
            <div className="text-xs text-[#767D8A] font-medium">{t.stats.totalTime}</div>
            <div className="font-mono-tabular text-2xl font-semibold text-[#181A1F] mt-1">
              {formatDurationMs(totalTimeMs)}
            </div>
          </div>
          <div className="rounded-md bg-[#F6F5F0] p-4">
            <div className="text-xs text-[#767D8A] font-medium">{t.stats.avgTime}</div>
            <div className="font-mono-tabular text-2xl font-semibold text-[#181A1F] mt-1">
              {formatDurationMs(avgTimeMs)}
            </div>
          </div>
        </div>
      </div>

      {/* Review Filter Bar */}
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => setReviewFilter('all')}
          className={`px-3.5 py-1.5 rounded-md text-xs sm:text-sm font-medium cursor-pointer transition-colors ${
            reviewFilter === 'all'
              ? 'bg-[#1D3557] text-[#FFFFFF]'
              : 'bg-[#EFEDE6] text-[#181A1F] hover:bg-[#E5E2D9]'
          }`}
        >
          {t.practice.filterAll.replace('{count}', String(totalRunCount))}
        </button>
        <button
          type="button"
          onClick={() => setReviewFilter('wrong')}
          className={`px-3.5 py-1.5 rounded-md text-xs sm:text-sm font-medium cursor-pointer transition-colors ${
            reviewFilter === 'wrong'
              ? 'bg-[#9E2A2B] text-[#FFFFFF]'
              : 'bg-[#F8E8E8] text-[#9E2A2B]'
          }`}
        >
          {t.practice.filterWrong.replace('{count}', String(wrongItems.length))}
        </button>
        <button
          type="button"
          onClick={() => setReviewFilter('correct')}
          className={`px-3.5 py-1.5 rounded-md text-xs sm:text-sm font-medium cursor-pointer transition-colors ${
            reviewFilter === 'correct'
              ? 'bg-[#1F6B48] text-[#FFFFFF]'
              : 'bg-[#E5F2EC] text-[#1F6B48]'
          }`}
        >
          {t.practice.filterCorrect.replace('{count}', String(correctCount))}
        </button>
      </div>

      {/* Per-Question Review Cards */}
      <div className="space-y-4">
        {reviewRows.map(({ item, idx, record }) => {
          const q = item.question;
          const isOk = Boolean(record?.isCorrect);
          const selectedTexts =
            record && record.selectedIds.length > 0
              ? q.options
                  .filter((o) => record.selectedIds.includes(o.id))
                  .map((o) => o.text)
              : [];
          const correctTexts = q.options
            .filter((o) => q.correct_option_ids.includes(o.id))
            .map((o) => o.text);

          return (
            <div
              key={`${q.id}-${idx}`}
              className="relative overflow-hidden sheet rounded-xl p-5 sm:p-6 space-y-3"
            >
              <QuestionWatermark number={idx + 1} size="md" />
              <div className="relative z-10 flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="flex flex-wrap items-center gap-2">
                  <QuestionIndexLabel label={t.room.questionOf} number={idx + 1} size="sm" />
                  {q.variant && (
                    <span className="font-mono-tabular px-2 py-0.5 rounded bg-[#E7EEF6] text-[#1D3557]">
                      {t.admin.variantLabel} {q.variant}
                      {item.variantNumber ? `-${item.variantNumber}` : ''}
                    </span>
                  )}
                  <span className="font-mono-tabular px-2 py-0.5 rounded bg-[#F6F5F0] text-[#767D8A]">
                    {t.admin.bankNumberTag.replace('{num}', String(item.bankNumber))}
                  </span>
                </div>
                <span
                  className={`px-2.5 py-0.5 rounded font-medium ${
                    !record || record.timedOut
                      ? 'bg-[#F7EFE1] text-[#9A6316]'
                      : isOk
                        ? 'bg-[#E5F2EC] text-[#1F6B48]'
                        : 'bg-[#F8E8E8] text-[#9E2A2B]'
                  }`}
                >
                  {!record
                    ? t.practice.noAnswer
                    : record.timedOut
                      ? t.room.timeUpLabel
                      : isOk
                        ? t.room.correctLabel
                        : t.room.incorrectLabel}
                </span>
              </div>

              {(() => {
                const media = resolveQuestionMedia(q.prompt, q.image_url);
                return (
                  <div className="space-y-2.5">
                    {media.promptText && (
                      <div className="font-academic text-base sm:text-lg font-semibold text-[#181A1F] leading-snug whitespace-pre-line">
                        {media.promptText}
                      </div>
                    )}
                    {media.imageUrl && (
                      <QuestionImage url={media.imageUrl} maxHeightClass="max-h-56" zoomable />
                    )}
                  </div>
                );
              })()}

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-sm pt-1">
                <div
                  className={`rounded-md p-3 ${
                    isOk ? 'bg-[#E5F2EC]' : 'bg-[#F8E8E8]'
                  }`}
                >
                  <div className="text-xs uppercase tracking-wider font-medium text-[#4E5563] mb-1">
                    {t.practice.yourAnswer}
                  </div>
                  <div className="text-[#181A1F]">
                    {selectedTexts.length > 0 ? selectedTexts.join(' · ') : t.practice.noAnswer}
                  </div>
                </div>

                <div className="rounded-md bg-[#E5F2EC] p-3">
                  <div className="text-xs uppercase tracking-wider font-medium text-[#1F6B48] mb-1">
                    {t.practice.correctAnswer}
                  </div>
                  <div className="text-[#181A1F] font-medium">{correctTexts.join(' · ')}</div>
                </div>
              </div>

              {q.explanation && (
                <div className="rounded-md bg-[#F2F0EA] p-3.5 text-xs sm:text-sm text-[#4E5563] leading-relaxed whitespace-pre-line">
                  <span className="font-semibold text-[#1D3557] mr-1.5">
                    {t.room.explanationHeading}:
                  </span>
                  {q.explanation}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </main>
  );
};
