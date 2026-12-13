import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useI18n } from '../../i18n';
import type {
  LiveGameAnalytics,
  LiveGameSummary,
  LiveGameView,
  QuestionSelectionMode,
  Quiz,
} from '../../types/quiz';
import { quizService } from '../../services/quizService';
import { Modal } from '../../components/Modal';
import { QuestionRangePicker } from '../../components/QuestionRangePicker';
import { BrandLoader } from '../../components/BrandLoader';
import { ToggleSwitch } from '../../components/ToggleSwitch';
import { LiquidSegmentedControl } from '../../components/LiquidSegmentedControl';
import { QuestionIndexLabel, QuestionWatermark } from '../../components/QuestionWatermark';
import {
  LiveBoard,
  LiveCelebrateControls,
  readLiveSoundEnabled,
  writeLiveSoundEnabled,
} from '../../components/live/LiveBoard';
import { LiveReactionOverlay } from '../../components/live/LiveReactions';
import { playCongratulateFanfare, unlockAudio } from '../../lib/avatarSounds';
import { exportLiveLeaderboardCsv, exportLiveQuestionsCsv } from '../../lib/csvExport';
import { formatDateTime, formatDurationMs } from '../../lib/format';
import { useLiveReactionFeed } from '../../lib/liveReactions';
import { useLiveArenaMusic } from '../../lib/lobbyMusic';

export const LiveArenaTab: React.FC = () => {
  const { t, locale, errorText } = useI18n();

  const [games, setGames] = useState<LiveGameSummary[]>([]);
  const [quizzes, setQuizzes] = useState<Quiz[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [listFilter, setListFilter] = useState<'all' | 'active' | 'finished'>('all');
  const [listQuery, setListQuery] = useState('');
  const [expandedGameIds, setExpandedGameIds] = useState<Set<string>>(() => new Set());
  const [copiedCardPin, setCopiedCardPin] = useState<string | null>(null);

  // Active Host Console state
  const [activePin, setActivePin] = useState<string | null>(null);
  const [hostView, setHostView] = useState<LiveGameView | null>(null);
  const [serverOffsetMs, setServerOffsetMs] = useState(0);
  const [busy, setBusy] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const [confettiBurst, setConfettiBurst] = useState(1);
  const [congratulatedCount, setCongratulatedCount] = useState(0);
  const [finishEarlyOpen, setFinishEarlyOpen] = useState(false);
  const [analytics, setAnalytics] = useState<LiveGameAnalytics | null>(null);
  const [analyticsLoading, setAnalyticsLoading] = useState(false);
  const [showAllAnalyticsQs, setShowAllAnalyticsQs] = useState(false);
  const [soundEnabled, setSoundEnabled] = useState<boolean>(readLiveSoundEnabled);

  const hostArenaMusic = useLiveArenaMusic({
    phase: activePin ? hostView?.phase : null,
    enabled: soundEnabled,
    pin: activePin ?? '',
    role: 'host',
    questionIndex: hostView?.question?.index ?? hostView?.question_index ?? -1,
    questionEndsAt: hostView?.question?.ends_at ?? null,
    questionTimeSec: hostView?.question?.time_sec ?? hostView?.question_time_sec ?? 20,
    serverOffsetMs,
    isPaused: Boolean(hostView?.is_paused),
  });

  const liveReactions = useLiveReactionFeed(activePin);

  // Create Game Modal state
  const [createOpen, setCreateOpen] = useState(false);
  const [quizId, setQuizId] = useState('');
  const [gameTitle, setGameTitle] = useState('');
  const [selectedVariants, setSelectedVariants] = useState<string[]>([]);
  const [rangeStart, setRangeStart] = useState<number>(1);
  const [rangeEnd, setRangeEnd] = useState<number>(200);
  const [questionCount, setQuestionCount] = useState<number>(20);
  const [selectionMode, setSelectionMode] = useState<QuestionSelectionMode>('random_all');
  const [timePerQ, setTimePerQ] = useState<number>(20);
  const [autoAdvanceSec, setAutoAdvanceSec] = useState<number>(4);
  const [doubleEvery, setDoubleEvery] = useState<number>(5);
  const [showOnPlayer, setShowOnPlayer] = useState<boolean>(false);
  const [allowCustomAvatar, setAllowCustomAvatar] = useState<boolean>(true);
  const [allowLateJoin, setAllowLateJoin] = useState<boolean>(true);
  const [creating, setCreating] = useState(false);

  const loadList = useCallback(async () => {
    setLoading(true);
    try {
      const [gList, qList] = await Promise.all([
        quizService.listLiveGames(),
        quizService.listQuizzes(),
      ]);
      const activeQuizList = qList.filter((q) => !q.is_archived);
      setGames(gList);
      setQuizzes(activeQuizList);
      if (!quizId && activeQuizList.length > 0) {
        const firstWithQs =
          activeQuizList.find((q) => (q.question_count ?? 0) > 0) ?? activeQuizList[0];
        setQuizId(firstWithQs.id);
        setGameTitle(firstWithQs.title);
        setQuestionCount(Math.min(20, Math.max(1, firstWithQs.question_count ?? 20)));
      }
      setError(null);
    } catch (err) {
      setError(errorText(err));
    } finally {
      setLoading(false);
    }
  }, [errorText, quizId]);

  useEffect(() => {
    void loadList();
  }, [loadList]);

  const hostInFlightRef = useRef(false);
  const hostQueuedRef = useRef(false);
  const hostBurstTimerRef = useRef<number | null>(null);
  const hostLastBurstRef = useRef(0);

  const fetchHostView = useCallback(async () => {
    if (!activePin) return;
    if (hostInFlightRef.current) {
      hostQueuedRef.current = true;
      return;
    }
    hostInFlightRef.current = true;
    try {
      const next = await quizService.liveGetView(activePin, 'host');
      setServerOffsetMs(Date.parse(next.server_now) - Date.now());
      setHostView(next);
      setError(null);
    } catch (err) {
      setError(errorText(err));
    } finally {
      hostInFlightRef.current = false;
      if (hostQueuedRef.current) {
        hostQueuedRef.current = false;
        void fetchHostView();
      }
    }
  }, [activePin, errorText]);

  useEffect(() => {
    if (!activePin) return;
    void fetchHostView();
    const unsub = quizService.subscribeLiveGamePulse(activePin, (event) => {
      if (event === 'answer' || event === 'player_joined') {
        const elapsed = Date.now() - hostLastBurstRef.current;
        if (elapsed >= 400) {
          hostLastBurstRef.current = Date.now();
          void fetchHostView();
        } else if (hostBurstTimerRef.current === null) {
          hostBurstTimerRef.current = window.setTimeout(() => {
            hostBurstTimerRef.current = null;
            hostLastBurstRef.current = Date.now();
            void fetchHostView();
          }, 400 - elapsed);
        }
        return;
      }

      if (hostBurstTimerRef.current !== null) {
        window.clearTimeout(hostBurstTimerRef.current);
        hostBurstTimerRef.current = null;
      }
      void fetchHostView();
    });
    const poll = window.setInterval(() => {
      if (typeof document !== 'undefined' && document.hidden) return;
      void fetchHostView();
    }, 7000);
    return () => {
      unsub();
      window.clearInterval(poll);
      if (hostBurstTimerRef.current !== null) {
        window.clearTimeout(hostBurstTimerRef.current);
        hostBurstTimerRef.current = null;
      }
    };
  }, [activePin, fetchHostView]);

  const selectedQuiz = useMemo(
    () => quizzes.find((q) => q.id === quizId) ?? null,
    [quizzes, quizId]
  );

  const variantEntries = useMemo(() => {
    if (!selectedQuiz?.variant_counts) return [] as Array<[string, number]>;
    return Object.entries(selectedQuiz.variant_counts);
  }, [selectedQuiz]);

  const poolMax = useMemo(() => {
    if (!selectedQuiz) return 0;
    if (selectedVariants.length === 0) return selectedQuiz.question_count ?? 0;
    return selectedVariants.reduce(
      (sum, v) => sum + (selectedQuiz.variant_counts?.[v] ?? 0),
      0
    );
  }, [selectedQuiz, selectedVariants]);

  const safeRangeStart = Math.max(1, Math.min(Math.max(1, poolMax), Math.round(rangeStart || 1)));
  const safeRangeEnd = Math.max(
    safeRangeStart,
    Math.min(Math.max(1, poolMax), Math.round(rangeEnd || Math.max(1, poolMax)))
  );
  const rangedPoolMax = poolMax > 0 ? safeRangeEnd - safeRangeStart + 1 : 0;
  const isCustomRange = poolMax > 0 && (safeRangeStart > 1 || safeRangeEnd < poolMax);

  useEffect(() => {
    if (poolMax > 0) {
      setRangeStart((prev) => Math.max(1, Math.min(poolMax, prev || 1)));
      setRangeEnd((prev) => (!prev || prev > poolMax ? poolMax : prev));
    }
  }, [poolMax]);

  useEffect(() => {
    if (rangedPoolMax > 0 && questionCount > rangedPoolMax) {
      setQuestionCount(rangedPoolMax);
    }
  }, [rangedPoolMax, questionCount]);

  const handleSelectQuiz = (id: string) => {
    setQuizId(id);
    const found = quizzes.find((q) => q.id === id);
    if (found) {
      const total = Math.max(1, found.question_count ?? 20);
      setGameTitle(found.title);
      setSelectedVariants([]);
      setRangeStart(1);
      setRangeEnd(total);
      setQuestionCount(Math.min(20, total));
      setTimePerQ(Math.min(180, Math.max(5, found.default_time_limit_sec || 20)));
    }
  };

  const handleCreateGame = async (e: React.FormEvent) => {
    e.preventDefault();
    unlockAudio();
    if (!quizId) return;
    setCreating(true);
    setError(null);
    try {
      const created = await quizService.createLiveGame({
        quiz_id: quizId,
        title: gameTitle.trim() || selectedQuiz?.title,
        question_count:
          rangedPoolMax > 0
            ? Math.max(1, Math.min(rangedPoolMax, questionCount || rangedPoolMax))
            : null,
        selection_mode: selectionMode,
        selected_variants: selectedVariants.length > 0 ? selectedVariants : null,
        time_per_question: timePerQ,
        show_question_on_player: showOnPlayer,
        allow_custom_avatar: allowCustomAvatar,
        allow_late_join: allowLateJoin,
        double_points_every: doubleEvery,
        auto_advance_sec: autoAdvanceSec,
        range_start: isCustomRange ? safeRangeStart : null,
        range_end: isCustomRange ? safeRangeEnd : null,
      });
      setCreateOpen(false);
      setActivePin(created.pin);
      void loadList();
    } catch (err) {
      setError(errorText(err));
    } finally {
      setCreating(false);
    }
  };

  const handleHostNext = async () => {
    if (!activePin || busy) return;
    unlockAudio();
    setBusy(true);
    setError(null);
    try {
      const next = await quizService.liveHostNext(activePin);
      setServerOffsetMs(Date.parse(next.server_now) - Date.now());
      setHostView(next);
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  };

  const handleTogglePause = async () => {
    if (!activePin || busy) return;
    unlockAudio();
    setBusy(true);
    setError(null);
    try {
      const next = await quizService.liveTogglePause(activePin);
      setServerOffsetMs(Date.parse(next.server_now) - Date.now());
      setHostView(next);
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  };

  const handleFinishEarly = async () => {
    if (!activePin || busy) return;
    unlockAudio();
    setBusy(true);
    setError(null);
    try {
      const next = await quizService.liveFinishEarly(activePin);
      setServerOffsetMs(Date.parse(next.server_now) - Date.now());
      setHostView(next);
      setFinishEarlyOpen(false);
      void loadList();
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  };

  // Load full Live Arena analytics automatically when reaching the Final Podium
  const finalPinKey = activePin && hostView?.phase === 'final' ? activePin : null;
  useEffect(() => {
    if (!finalPinKey) {
      setAnalytics(null);
      setShowAllAnalyticsQs(false);
      return;
    }
    let cancelled = false;
    setAnalyticsLoading(true);
    void quizService
      .liveGetAnalytics(finalPinKey)
      .then((res) => {
        if (!cancelled) setAnalytics(res);
      })
      .catch(() => {
        if (!cancelled) setAnalytics(null);
      })
      .finally(() => {
        if (!cancelled) setAnalyticsLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [finalPinKey]);

  // Keyboard & presentation clicker shortcuts (Space / Enter / PageDown / ArrowRight = next, P = pause)
  const shortcutStateRef = useRef({
    activePin,
    hostView,
    busy,
    createOpen,
    finishEarlyOpen,
    handleHostNext,
    handleTogglePause,
  });
  shortcutStateRef.current = {
    activePin,
    hostView,
    busy,
    createOpen,
    finishEarlyOpen,
    handleHostNext,
    handleTogglePause,
  };

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const s = shortcutStateRef.current;
      if (!s.activePin || !s.hostView || s.busy || s.createOpen || s.finishEarlyOpen) return;
      if (e.ctrlKey || e.metaKey || e.altKey) return;

      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.tagName === 'BUTTON' ||
          target.tagName === 'A' ||
          target.isContentEditable)
      ) {
        return;
      }

      const v = s.hostView;
      const isLast = v.question_index + 1 >= v.total_questions;
      const canPauseNow =
        v.phase === 'question' ||
        (v.phase === 'reveal' && !isLast && (v.auto_advance_sec ?? 4) > 0);

      if (e.code === 'KeyP' && canPauseNow) {
        e.preventDefault();
        void s.handleTogglePause();
        return;
      }

      if (
        (e.code === 'Space' ||
          e.code === 'Enter' ||
          e.code === 'PageDown' ||
          e.code === 'ArrowRight') &&
        v.phase !== 'final' &&
        !(v.phase === 'lobby' && v.player_count === 0)
      ) {
        e.preventDefault();
        void s.handleHostNext();
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const handleClearPlayerAvatar = async (playerId: string) => {
    if (!activePin) return;
    try {
      await quizService.liveClearPlayerAvatar(activePin, playerId);
      await fetchHostView();
    } catch (err) {
      setError(errorText(err));
    }
  };

  const handleRemovePlayer = async (playerId: string) => {
    if (!activePin) return;
    try {
      await quizService.liveRemovePlayer(activePin, playerId);
      await fetchHostView();
    } catch (err) {
      setError(errorText(err));
    }
  };

  const handleDeleteGame = async (pin: string) => {
    if (!window.confirm(`${t.app.confirmDelete}\nPIN ${pin}`)) return;
    try {
      await quizService.deleteLiveGame(pin);
      if (activePin === pin) {
        setActivePin(null);
        setHostView(null);
      }
      await loadList();
    } catch (err) {
      setError(errorText(err));
    }
  };

  const handleCopyJoinLink = (pin: string) => {
    const url = `${window.location.origin}/live?pin=${pin}`;
    void navigator.clipboard?.writeText(url);
    setCopiedLink(true);
    window.setTimeout(() => setCopiedLink(false), 1800);
  };

  const handleCopyCardJoinLink = (pin: string) => {
    const url = `${window.location.origin}/live?pin=${pin}`;
    void navigator.clipboard?.writeText(url);
    setCopiedCardPin(pin);
    window.setTimeout(() => setCopiedCardPin((curr) => (curr === pin ? null : curr)), 1800);
  };

  const toggleExpandedCard = (id: string) => {
    setExpandedGameIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const activeGamesCount = useMemo(
    () => games.filter((g) => g.phase !== 'final').length,
    [games]
  );
  const finishedGamesCount = games.length - activeGamesCount;

  const filteredGames = useMemo(() => {
    const q = listQuery.trim().toLowerCase();
    return games.filter((g) => {
      if (listFilter === 'active' && g.phase === 'final') return false;
      if (listFilter === 'finished' && g.phase !== 'final') return false;
      if (!q) return true;
      return g.title.toLowerCase().includes(q) || g.pin.toLowerCase().includes(q);
    });
  }, [games, listFilter, listQuery]);

  const phaseLabel = (phase: LiveGameSummary['phase']): string => {
    if (phase === 'lobby') return t.live.phaseLobby;
    if (phase === 'question') return t.live.phaseQuestion;
    if (phase === 'reveal') return t.live.phaseReveal;
    return t.live.phaseFinal;
  };

  // ============================================================================
  // ACTIVE HOST CONSOLE
  // ============================================================================
  if (activePin && hostView) {
    const isLastQ = hostView.question_index + 1 >= hostView.total_questions;
    const canFinishEarly =
      hostView.phase === 'question' || (hostView.phase === 'reveal' && !isLastQ);
    const canPause =
      hostView.phase === 'question' ||
      (hostView.phase === 'reveal' && !isLastQ && (hostView.auto_advance_sec ?? 4) > 0);
    const currentQNum = Math.max(1, hostView.question_index + 1);
    const actionLabel =
      hostView.phase === 'lobby'
        ? t.live.startGame
        : hostView.phase === 'question'
          ? t.live.showAnswer
          : hostView.phase === 'reveal'
            ? isLastQ
              ? t.live.showFinalResults
              : t.live.nextQuestion
            : t.live.createAnotherGame;

    return (
      <div className="space-y-5 pb-12">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={() => {
                setActivePin(null);
                setHostView(null);
                void loadList();
              }}
              className="btn-ghost text-xs px-2"
            >
              {t.app.back} · {t.admin.navLive}
            </button>
            <span className="font-mono-tabular text-xs font-bold px-2.5 py-1 rounded bg-[#E7EEF6] text-[#1D3557]">
              PIN {hostView.pin}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {(hostView.phase === 'lobby' || hostView.phase === 'question') &&
              soundEnabled &&
              hostArenaMusic.autoplayBlocked && (
                <button
                  type="button"
                  onClick={() => {
                    unlockAudio();
                    hostArenaMusic.retryPlay();
                  }}
                  className="buzz-c2 px-3 py-2 rounded-md text-xs font-bold cursor-pointer"
                >
                  {t.live.tapToPlayMusic}
                </button>
              )}
            {(hostView.phase === 'lobby' || hostView.phase === 'question') &&
              soundEnabled &&
              hostArenaMusic.yieldedToProjector && (
                <span className="px-2.5 py-1.5 rounded-md bg-[#E7EEF6] text-[#1D3557] text-xs font-medium">
                  {t.live.musicOnProjector}
                </span>
              )}
            <button
              type="button"
              onClick={() => {
                const next = !soundEnabled;
                setSoundEnabled(next);
                writeLiveSoundEnabled(next);
                if (next) unlockAudio();
              }}
              className={`px-3 py-2 rounded-md text-xs font-medium cursor-pointer transition-colors ${
                soundEnabled
                  ? 'bg-[#E7EEF6] text-[#1D3557]'
                  : 'bg-[#EFEDE6] text-[#767D8A]'
              }`}
            >
              {soundEnabled ? t.live.soundOn : t.live.soundOff}
            </button>
            <button
              type="button"
              onClick={() => handleCopyJoinLink(hostView.pin)}
              className="btn-secondary text-xs sm:text-sm py-2 px-3.5"
            >
              {copiedLink ? t.app.copied : t.live.copyJoinLink}
            </button>
            <a
              href={`/live/display/${hostView.pin}`}
              target="_blank"
              rel="noreferrer"
              className="btn-secondary text-xs sm:text-sm py-2 px-4 no-underline"
            >
              {t.live.openMainScreen}
            </a>
          </div>
        </div>

        {error && (
          <div role="alert" className="rounded-md bg-[#F8E8E8] text-[#9E2A2B] px-4 py-3 text-sm">
            {error}
          </div>
        )}

        <div className="sheet rounded-2xl p-6 sm:p-8 lg:p-10">
          <LiveBoard
            view={hostView}
            serverOffsetMs={serverOffsetMs}
            confettiBurst={confettiBurst}
            isManualReplay={congratulatedCount > 0}
            soundEnabled={soundEnabled}
            onTimerExpire={() => void fetchHostView()}
            onClearPlayerAvatar={(pid) => void handleClearPlayerAvatar(pid)}
            onRemovePlayer={(pid) => void handleRemovePlayer(pid)}
          />
        </div>

        {/* Sticky Bottom Host Stage Controller */}
        <div className="sheet rounded-xl p-4 sm:p-5 flex flex-wrap items-center justify-between gap-4">
          <div className="space-y-0.5">
            <div className="text-sm font-semibold text-[#181A1F]">{hostView.title}</div>
            <div className="text-xs text-[#767D8A] font-mono-tabular">
              {phaseLabel(hostView.phase)} · {hostView.player_count}{' '}
              {hostView.player_count === 1 ? t.live.playerInSingular : t.live.playersIn} ·{' '}
              {Math.max(0, hostView.question_index + 1)}/{hostView.total_questions}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            {hostView.phase === 'final' && (
              <LiveCelebrateControls
                winnerAvatar={hostView.top[0]?.avatar}
                soundEnabled={soundEnabled}
                congratulatedCount={congratulatedCount}
                showCheerUp
                onCongratulate={() => {
                  setConfettiBurst((n) => n + 1);
                  setCongratulatedCount((c) => c + 1);
                  if (!soundEnabled) {
                    setSoundEnabled(true);
                    writeLiveSoundEnabled(true);
                  }
                  playCongratulateFanfare(hostView.top[0]?.avatar);
                }}
                onToggleSound={() => {
                  const next = !soundEnabled;
                  setSoundEnabled(next);
                  writeLiveSoundEnabled(next);
                }}
              />
            )}

            {canPause && (
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleTogglePause()}
                className={`py-3 px-4 rounded-md text-sm font-medium cursor-pointer transition-colors ${
                  hostView.is_paused
                    ? 'bg-[#F7EFE1] text-[#9A6316] hover:bg-[#EFE2C6]'
                    : 'btn-secondary'
                }`}
              >
                {hostView.is_paused ? t.admin.resumeSession : t.admin.pauseSession}
              </button>
            )}

            {canFinishEarly && (
              <button
                type="button"
                disabled={busy}
                onClick={() => setFinishEarlyOpen(true)}
                className="btn-danger py-3 px-4 text-sm"
              >
                {t.live.finishEarlyButton}
              </button>
            )}

            <button
              type="button"
              disabled={busy || (hostView.phase === 'lobby' && hostView.player_count === 0)}
              onClick={() => {
                if (hostView.phase === 'final') {
                  setActivePin(null);
                  setHostView(null);
                  setCongratulatedCount(0);
                  setFinishEarlyOpen(false);
                  setCreateOpen(true);
                } else {
                  void handleHostNext();
                }
              }}
              className="btn-primary py-3 px-7 text-base min-w-[200px]"
            >
              {actionLabel}
            </button>
          </div>
        </div>

        {hostView.phase !== 'final' && (
          <div className="text-xs text-[#767D8A] text-right font-mono-tabular px-1">
            {t.live.keyboardShortcutHint}
          </div>
        )}

        {/* Host-Only Final Results Analytics + Excel/CSV Export + Hardest Questions */}
        {hostView.phase === 'final' && (
          <section className="sheet rounded-2xl p-6 sm:p-8 space-y-6">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div className="space-y-1">
                <h2 className="font-academic text-xl sm:text-2xl font-semibold text-[#181A1F]">
                  {t.live.analyticsHeading}
                </h2>
                {analytics && (
                  <p className="text-xs sm:text-sm text-[#4E5563] font-mono-tabular">
                    {t.live.analyticsSummary
                      .replace('{players}', String(analytics.player_count))
                      .replace('{played}', String(analytics.questions_played))
                      .replace('{total}', String(analytics.total_questions))}
                  </p>
                )}
              </div>

              {analytics && (
                <div className="flex flex-wrap items-center gap-2.5">
                  <button
                    type="button"
                    onClick={() => exportLiveLeaderboardCsv(analytics)}
                    className="btn-primary text-xs sm:text-sm py-2 px-4"
                  >
                    {t.live.exportLeaderboardCsv}
                  </button>
                  <button
                    type="button"
                    onClick={() => exportLiveQuestionsCsv(analytics)}
                    className="btn-secondary text-xs sm:text-sm py-2 px-4"
                  >
                    {t.live.exportQuestionsCsv}
                  </button>
                </div>
              )}
            </div>

            {analyticsLoading && !analytics ? (
              <BrandLoader size="sm" className="py-6" />
            ) : analytics && analytics.questions.length > 0 ? (
              (() => {
                const answeredQs = analytics.questions.filter((item) => item.answered_count > 0);
                const sortedByHardest = [...answeredQs].sort(
                  (a, b) => a.accuracy_pct - b.accuracy_pct || a.index - b.index
                );
                const displayed = showAllAnalyticsQs
                  ? analytics.questions
                  : sortedByHardest.slice(0, 5);
                return (
                  <div className="space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h3 className="text-xs uppercase tracking-wider font-semibold text-[#767D8A]">
                        {showAllAnalyticsQs
                          ? t.live.allQuestionsAnalysis
                          : t.live.hardestQuestionsHeading}
                      </h3>
                      {analytics.questions.length > 5 && (
                        <button
                          type="button"
                          onClick={() => setShowAllAnalyticsQs((v) => !v)}
                          className="btn-ghost text-xs py-1 px-2.5"
                        >
                          {showAllAnalyticsQs
                            ? t.live.showHardestOnly
                            : t.live.showAllPlayedQuestions.replace(
                                '{count}',
                                String(analytics.questions.length)
                              )}
                        </button>
                      )}
                    </div>

                    {displayed.length === 0 ? (
                      <p className="text-sm text-[#767D8A]">{t.live.noAnswersForAnalytics}</p>
                    ) : (
                      <div className="space-y-2.5">
                        {displayed.map((item) => {
                          const accBg =
                            item.accuracy_pct < 50
                              ? 'bg-[#F8E8E8] text-[#9E2A2B]'
                              : item.accuracy_pct < 80
                                ? 'bg-[#F7EFE1] text-[#9A6316]'
                                : 'bg-[#E5F2EC] text-[#1F6B48]';
                          const barColor =
                            item.accuracy_pct < 50
                              ? '#9E2A2B'
                              : item.accuracy_pct < 80
                                ? '#9A6316'
                                : '#1F6B48';
                          const correctOpts = item.options.filter((o) => o.is_correct);
                          return (
                            <div
                              key={`ana-q-${item.index}`}
                              className="relative overflow-hidden rounded-xl bg-[#F6F5F0] p-4 space-y-2.5"
                            >
                              <QuestionWatermark number={item.index + 1} size="sm" />
                              <div className="relative z-10 flex flex-wrap items-center justify-between gap-2 text-xs">
                                <div className="flex flex-wrap items-center gap-2">
                                  <QuestionIndexLabel
                                    label={t.room.questionOf}
                                    number={item.index + 1}
                                    size="sm"
                                  />
                                  {item.bank_number && (
                                    <span className="font-mono-tabular text-[#767D8A]">
                                      {t.admin.bankNumberTag.replace(
                                        '{num}',
                                        String(item.bank_number)
                                      )}
                                    </span>
                                  )}
                                  {item.variant && (
                                    <span className="font-mono-tabular px-2 py-0.5 rounded bg-[#E7EEF6] text-[#1D3557]">
                                      {item.variant}
                                    </span>
                                  )}
                                </div>
                                <div className="flex flex-wrap items-center gap-2 font-mono-tabular">
                                  <span className={`font-bold px-2 py-0.5 rounded ${accBg}`}>
                                    {item.accuracy_pct}% ({item.correct_count}/{item.answered_count})
                                  </span>
                                  {item.avg_time_ms > 0 && (
                                    <span className="text-[#767D8A]">
                                      {formatDurationMs(item.avg_time_ms)}
                                    </span>
                                  )}
                                </div>
                              </div>

                              <p className="relative z-10 text-sm font-medium text-[#181A1F] leading-snug whitespace-pre-line">
                                {item.prompt}
                              </p>

                              <div className="h-1.5 w-full rounded-full bg-[#E5E2D9] overflow-hidden">
                                <div
                                  className="h-full rounded-full"
                                  style={{
                                    width: `${Math.max(2, Math.min(100, item.accuracy_pct))}%`,
                                    backgroundColor: barColor,
                                  }}
                                />
                              </div>

                              {correctOpts.length > 0 && (
                                <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                                  <span className="text-xs font-medium text-[#767D8A]">
                                    {t.practice.correctAnswer}:
                                  </span>
                                  {correctOpts.map((co) => (
                                    <span
                                      key={co.id}
                                      className="text-xs font-semibold px-2.5 py-0.5 rounded bg-[#E5F2EC] text-[#1F6B48]"
                                    >
                                      {co.text}
                                    </span>
                                  ))}
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              })()
            ) : null}
          </section>
        )}

        <Modal
          open={finishEarlyOpen && canFinishEarly}
          onClose={() => {
            if (!busy) setFinishEarlyOpen(false);
          }}
          title={t.live.finishEarlyModalTitle}
          maxWidthClass="max-w-md"
        >
          <div className="space-y-5">
            <p className="text-sm text-[#4E5563] leading-relaxed">
              {t.live.finishEarlyModalDesc
                .replace('{current}', String(currentQNum))
                .replace('{total}', String(hostView.total_questions))}
            </p>
            <div className="flex items-center justify-end gap-2.5 pt-1">
              <button
                type="button"
                disabled={busy}
                onClick={() => setFinishEarlyOpen(false)}
                className="btn-secondary text-sm"
              >
                {t.app.cancel}
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleFinishEarly()}
                className="btn-danger text-sm"
              >
                {busy ? t.app.saving : t.live.finishEarlyConfirm}
              </button>
            </div>
          </div>
        </Modal>

        <LiveReactionOverlay reactions={liveReactions} phase={hostView.phase} />
      </div>
    );
  }

  // ============================================================================
  // HOST GAMES LIST + NEW LIVE GAME LAUNCHER
  // ============================================================================
  const effectiveCount = Math.max(
    1,
    Math.min(rangedPoolMax || 1, questionCount || rangedPoolMax || 1)
  );
  const takeEnd = safeRangeStart + effectiveCount - 1;
  const presets = [10, 15, 20, 30, 40].filter((n) => n < rangedPoolMax);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-academic text-2xl sm:text-3xl font-semibold text-[#181A1F]">
            {t.live.hostTitle}
          </h1>
          <p className="text-sm text-[#4E5563] mt-1 max-w-2xl leading-relaxed">
            {t.live.hostLead}
          </p>
        </div>
        <button
          type="button"
          onClick={() => setCreateOpen(true)}
          disabled={quizzes.length === 0}
          className="btn-primary"
        >
          {t.live.newGameButton}
        </button>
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
      ) : games.length === 0 ? (
        <div className="sheet rounded-lg p-12 text-center space-y-4">
          <p className="text-sm text-[#4E5563]">{t.live.noGamesYet}</p>
          <button
            type="button"
            onClick={() => setCreateOpen(true)}
            disabled={quizzes.length === 0}
            className="btn-primary text-sm"
          >
            {t.live.newGameButton}
          </button>
        </div>
      ) : (
        <div className="space-y-4">
          {/* Compact Filter + Search Toolbar */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-3">
              <h2 className="text-xs uppercase tracking-wider font-medium text-[#767D8A]">
                {t.live.recentGamesHeading}
              </h2>
              <LiquidSegmentedControl
                value={listFilter}
                onChange={setListFilter}
                options={[
                  { value: 'all', label: `${t.live.filterAll} (${games.length})` },
                  { value: 'active', label: `${t.live.filterActive} (${activeGamesCount})` },
                  { value: 'finished', label: `${t.live.filterFinished} (${finishedGamesCount})` },
                ]}
                className="inline-flex gap-1"
                itemClassName="px-3 py-1.5 text-xs font-semibold"
              />
            </div>

            <div className="w-full sm:w-64">
              <input
                type="search"
                value={listQuery}
                onChange={(e) => setListQuery(e.target.value)}
                placeholder={t.live.searchPlaceholder}
                className="field-input text-xs sm:text-sm py-2"
              />
            </div>
          </div>

          {filteredGames.length === 0 ? (
            <div className="sheet rounded-xl p-8 text-center text-sm text-[#767D8A]">
              {t.live.emptyFilterResult}
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 items-start gap-3.5">
              {filteredGames.map((g) => {
                const isExpanded = expandedGameIds.has(g.id);
                const isActiveGame = g.phase !== 'final';
                const doubleLabel =
                  g.double_points_every === 5
                    ? t.live.doubleEvery5
                    : g.double_points_every === 3
                      ? t.live.doubleEvery3
                      : t.live.doubleOff;

                return (
                  <div
                    key={g.id}
                    className="sheet rounded-xl p-4 flex flex-col transition-shadow"
                  >
                    {/* Compact Header Row: PIN + Status + Chevron */}
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                        <span className="font-mono-tabular font-bold text-xs px-2 py-0.5 rounded bg-[#E7EEF6] text-[#1D3557]">
                          PIN {g.pin}
                        </span>
                        <span
                          className={`inline-flex items-center gap-1.5 text-[11px] px-2 py-0.5 rounded font-medium ${
                            isActiveGame
                              ? 'bg-[#E5F2EC] text-[#1F6B48]'
                              : 'bg-[#EFEDE6] text-[#4E5563]'
                          }`}
                        >
                          {isActiveGame && (
                            <span
                              aria-hidden="true"
                              className="w-1.5 h-1.5 rounded-full bg-[#1F6B48]"
                            />
                          )}
                          <span>{phaseLabel(g.phase)}</span>
                        </span>
                      </div>

                      <button
                        type="button"
                        aria-expanded={isExpanded}
                        aria-label={t.live.detailsToggle}
                        title={t.live.detailsToggle}
                        onClick={() => toggleExpandedCard(g.id)}
                        className={`w-7 h-7 rounded-lg inline-flex items-center justify-center shrink-0 cursor-pointer transition-colors ${
                          isExpanded
                            ? 'bg-[#E7EEF6] text-[#1D3557]'
                            : 'bg-[#F2F0EA] text-[#4E5563] hover:bg-[#E5E2D9] hover:text-[#181A1F]'
                        }`}
                      >
                        <svg
                          aria-hidden="true"
                          viewBox="0 0 24 24"
                          className={`w-4 h-4 transition-transform duration-200 ${
                            isExpanded ? 'rotate-180' : ''
                          }`}
                          fill="none"
                          stroke="currentColor"
                          strokeWidth="2.2"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                        >
                          <polyline points="6 9 12 15 18 9" />
                        </svg>
                      </button>
                    </div>

                    {/* Compact Game Title */}
                    <h3
                      title={g.title}
                      className="font-academic text-base sm:text-[17px] font-semibold text-[#181A1F] leading-snug truncate mt-2.5"
                    >
                      {g.title}
                    </h3>

                    {/* Compact Primary Actions */}
                    <div className="flex items-center justify-between gap-2 mt-3">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <button
                          type="button"
                          onClick={() => setActivePin(g.pin)}
                          className="btn-primary text-xs py-1.5 px-3.5"
                        >
                          {t.live.openHostConsole}
                        </button>
                        <a
                          href={`/live/display/${g.pin}`}
                          target="_blank"
                          rel="noreferrer"
                          title={t.live.openMainScreen}
                          className="btn-secondary text-xs py-1.5 px-2.5 no-underline inline-flex items-center gap-1.5"
                        >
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
                            <rect x="2" y="4" width="20" height="13" rx="2" />
                            <path d="M8 21h8" />
                            <path d="M12 17v4" />
                          </svg>
                          <span>{t.live.projectorShort}</span>
                        </a>
                      </div>

                      <button
                        type="button"
                        onClick={() => void handleDeleteGame(g.pin)}
                        title={t.app.delete}
                        aria-label={t.app.delete}
                        className="w-8 h-8 rounded-lg inline-flex items-center justify-center shrink-0 text-[#767D8A] hover:text-[#9E2A2B] hover:bg-[#F8E8E8] cursor-pointer transition-colors"
                      >
                        <svg
                          aria-hidden="true"
                          viewBox="0 0 24 24"
                          className="w-4 h-4"
                          fill="none"
                          stroke="currentColor"
                          strokeWidth="1.9"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                        >
                          <path d="M3 6h18" />
                          <path d="M8 6V4a1 1 0 0 1 1-1h6a1 1 0 0 1 1 1v2" />
                          <path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6" />
                        </svg>
                      </button>
                    </div>

                    {/* Smooth Expandable Details Accordion Drawer */}
                    <div
                      className={`grid transition-[grid-template-rows,opacity,margin] duration-200 ease-out ${
                        isExpanded
                          ? 'grid-rows-[1fr] opacity-100 mt-3.5'
                          : 'grid-rows-[0fr] opacity-0 mt-0 pointer-events-none'
                      }`}
                    >
                      <div className="overflow-hidden">
                        <div className="surface-inset rounded-lg p-3 space-y-2.5 text-xs">
                          <div className="grid grid-cols-3 gap-2">
                            <div className="bg-[#FFFFFF] rounded-md px-2.5 py-1.5">
                              <div className="text-[10px] text-[#767D8A] uppercase tracking-wider">
                                {t.live.detailPlayers}
                              </div>
                              <div className="font-mono-tabular font-semibold text-[#181A1F] mt-0.5">
                                {g.player_count}
                              </div>
                            </div>
                            <div className="bg-[#FFFFFF] rounded-md px-2.5 py-1.5">
                              <div className="text-[10px] text-[#767D8A] uppercase tracking-wider">
                                {t.live.detailQuestions}
                              </div>
                              <div className="font-mono-tabular font-semibold text-[#181A1F] mt-0.5">
                                {g.total_questions}
                              </div>
                            </div>
                            <div className="bg-[#FFFFFF] rounded-md px-2.5 py-1.5">
                              <div className="text-[10px] text-[#767D8A] uppercase tracking-wider">
                                {t.live.detailTime}
                              </div>
                              <div className="font-mono-tabular font-semibold text-[#181A1F] mt-0.5">
                                {g.question_time_sec} {t.app.secondsShort}
                              </div>
                            </div>
                          </div>

                          <div className="space-y-1 text-[11.5px] text-[#4E5563] pt-0.5">
                            <div className="flex items-start justify-between gap-2">
                              <span className="text-[#767D8A] shrink-0">{t.live.detailMode}:</span>
                              <span className="font-medium text-[#181A1F] text-right">
                                {g.show_question_on_player
                                  ? t.live.modeHybridTitle
                                  : t.live.modeProjectorTitle}
                              </span>
                            </div>
                            <div className="flex items-start justify-between gap-2">
                              <span className="text-[#767D8A] shrink-0">{t.live.detailDouble}:</span>
                              <span className="font-medium text-[#181A1F] text-right">
                                {doubleLabel}
                              </span>
                            </div>
                            <div className="flex items-start justify-between gap-2">
                              <span className="text-[#767D8A] shrink-0">{t.live.detailCreated}:</span>
                              <span className="font-mono-tabular text-[#4E5563] text-right">
                                {formatDateTime(g.created_at, locale)}
                              </span>
                            </div>
                          </div>

                          <div className="flex items-center justify-between gap-2 pt-2 border-t border-[#E5E2D9]">
                            <button
                              type="button"
                              onClick={() => handleCopyCardJoinLink(g.pin)}
                              className="btn-ghost text-xs py-1 px-2 text-[#1D3557]"
                            >
                              {copiedCardPin === g.pin ? t.app.copied : t.live.copyJoinLink}
                            </button>
                            <a
                              href={`/live/display/${g.pin}`}
                              target="_blank"
                              rel="noreferrer"
                              className="btn-ghost text-xs py-1 px-2 text-[#4E5563] no-underline"
                            >
                              {t.live.openMainScreen}
                            </a>
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* CREATE LIVE GAME MODAL */}
      <Modal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title={t.live.newGameButton}
        maxWidthClass="max-w-3xl"
      >
        <form onSubmit={handleCreateGame} className="space-y-5">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium uppercase tracking-wider text-[#4E5563] mb-1.5">
                {t.admin.selectQuiz}
              </label>
              <select
                value={quizId}
                onChange={(e) => handleSelectQuiz(e.target.value)}
                className="field-input"
              >
                {quizzes.map((q) => (
                  <option key={q.id} value={q.id}>
                    {q.title} ({q.question_count ?? 0})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium uppercase tracking-wider text-[#4E5563] mb-1.5">
                {t.live.gameTitleLabel}
              </label>
              <input
                type="text"
                required
                value={gameTitle}
                onChange={(e) => setGameTitle(e.target.value)}
                className="field-input"
              />
            </div>
          </div>

          {variantEntries.length > 0 && (
            <div className="space-y-2">
              <div className="text-xs font-medium uppercase tracking-wider text-[#4E5563]">
                {t.admin.variantsHeading}
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setSelectedVariants([]);
                    setRangeStart(1);
                    setRangeEnd(Math.max(1, selectedQuiz?.question_count ?? 1));
                  }}
                  className={`px-3 py-1.5 rounded-md text-xs font-medium cursor-pointer ${
                    selectedVariants.length === 0
                      ? 'bg-[#1D3557] text-[#FFFFFF]'
                      : 'bg-[#EFEDE6] text-[#181A1F]'
                  }`}
                >
                  {t.admin.allVariantsMix} ({selectedQuiz?.question_count ?? 0})
                </button>
                {variantEntries.map(([vName, cnt]) => {
                  const active = selectedVariants.includes(vName);
                  return (
                    <button
                      key={vName}
                      type="button"
                      onClick={() =>
                        setSelectedVariants((prev) => {
                          const next = prev.includes(vName)
                            ? prev.filter((x) => x !== vName)
                            : [...prev, vName];
                          const nextTotal =
                            next.length === 0
                              ? selectedQuiz?.question_count ?? 1
                              : next.reduce(
                                  (sum, v) => sum + (selectedQuiz?.variant_counts?.[v] ?? 0),
                                  0
                                );
                          setRangeStart(1);
                          setRangeEnd(Math.max(1, nextTotal));
                          return next;
                        })
                      }
                      className={`px-3 py-1.5 rounded-md text-xs font-mono-tabular font-medium cursor-pointer ${
                        active ? 'bg-[#1D3557] text-[#FFFFFF]' : 'bg-[#EFEDE6] text-[#181A1F]'
                      }`}
                    >
                      {t.admin.variantLabel} {vName} ({cnt})
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Studied Question Range (e.g. 1..90) */}
          <QuestionRangePicker
            poolMax={poolMax}
            rangeStart={safeRangeStart}
            rangeEnd={safeRangeEnd}
            onChangeRange={(s, e) => {
              setRangeStart(s);
              setRangeEnd(e);
            }}
            surfaceClass="bg-[#EFEDE6]"
          />

          {/* Question Count + Seconds per Question */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-2">
              <label className="block text-xs font-medium uppercase tracking-wider text-[#4E5563]">
                {t.admin.questionCountLabel}
              </label>
              <div className="flex flex-wrap items-center gap-2">
                <input
                  type="number"
                  min={1}
                  max={Math.max(1, rangedPoolMax)}
                  value={questionCount}
                  onChange={(e) =>
                    setQuestionCount(
                      Math.max(1, Math.min(rangedPoolMax || 1, Number(e.target.value) || 1))
                    )
                  }
                  className="field-input font-mono-tabular w-24"
                />
                {presets.map((n) => (
                  <button
                    key={n}
                    type="button"
                    onClick={() => setQuestionCount(n)}
                    className={`px-2.5 py-1.5 rounded text-xs font-mono-tabular cursor-pointer ${
                      effectiveCount === n
                        ? 'bg-[#1D3557] text-[#FFFFFF]'
                        : 'bg-[#EFEDE6] text-[#181A1F]'
                    }`}
                  >
                    {n}
                  </button>
                ))}
                {rangedPoolMax > 0 && (
                  <button
                    type="button"
                    onClick={() => setQuestionCount(rangedPoolMax)}
                    className={`px-2.5 py-1.5 rounded text-xs cursor-pointer ${
                      effectiveCount === rangedPoolMax
                        ? 'bg-[#1D3557] text-[#FFFFFF]'
                        : 'bg-[#EFEDE6] text-[#181A1F]'
                    }`}
                  >
                    {t.admin.allQuestionsPreset} ({rangedPoolMax})
                  </button>
                )}
              </div>
            </div>

            <div className="space-y-2">
              <label className="block text-xs font-medium uppercase tracking-wider text-[#4E5563]">
                {t.live.timePerQuestionLabel}
              </label>
              <div className="flex flex-wrap gap-2">
                {[10, 15, 20, 30, 45, 60].map((sec) => (
                  <button
                    key={sec}
                    type="button"
                    onClick={() => setTimePerQ(sec)}
                    className={`px-3 py-1.5 rounded text-xs font-mono-tabular font-medium cursor-pointer ${
                      timePerQ === sec
                        ? 'bg-[#1D3557] text-[#FFFFFF]'
                        : 'bg-[#EFEDE6] text-[#181A1F]'
                    }`}
                  >
                    {sec}s
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* 3 Question Selection Modes */}
          <div className="space-y-2">
            <div className="text-xs font-medium uppercase tracking-wider text-[#4E5563]">
              {t.admin.selectionModeLabel}
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              {(
                [
                  {
                    id: 'random_all',
                    label: t.admin.selRandomAll
                      .replace('{start}', String(safeRangeStart))
                      .replace('{end}', String(safeRangeEnd)),
                  },
                  {
                    id: 'range_ordered',
                    label: t.admin.selRangeOrdered
                      .replace('{start}', String(safeRangeStart))
                      .replace('{takeEnd}', String(takeEnd)),
                  },
                  {
                    id: 'range_shuffled',
                    label: t.admin.selRangeShuffled
                      .replace('{start}', String(safeRangeStart))
                      .replace('{takeEnd}', String(takeEnd)),
                  },
                ] as Array<{ id: QuestionSelectionMode; label: string }>
              ).map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setSelectionMode(m.id)}
                  className={`p-3 rounded-md text-xs sm:text-sm font-medium text-left cursor-pointer transition-colors ${
                    selectionMode === m.id
                      ? 'bg-[#E7EEF6] text-[#1D3557]'
                      : 'bg-[#F2F0EA] text-[#4E5563] hover:bg-[#E5E2D9]'
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>
          </div>

          {/* Auto-Advance Countdown After Reveal */}
          <div className="space-y-2">
            <div className="text-xs font-medium uppercase tracking-wider text-[#4E5563]">
              {t.live.autoAdvanceLabel}
            </div>
            <div className="flex flex-wrap gap-2">
              {[4, 3, 6, 8, 0].map((sec) => (
                <button
                  key={sec}
                  type="button"
                  onClick={() => setAutoAdvanceSec(sec)}
                  className={`px-3 py-1.5 rounded-md text-xs font-medium cursor-pointer transition-colors ${
                    autoAdvanceSec === sec
                      ? 'bg-[#1D3557] text-[#FFFFFF]'
                      : 'bg-[#EFEDE6] text-[#181A1F] hover:bg-[#E5E2D9]'
                  }`}
                >
                  {sec === 0
                    ? t.live.autoAdvanceManual
                    : t.live.autoAdvanceSec.replace('{sec}', String(sec))}
                </button>
              ))}
            </div>
          </div>

          {/* Double Points Rule */}
          <div className="space-y-2">
            <div className="text-xs font-medium uppercase tracking-wider text-[#4E5563]">
              {t.live.doublePointsLabel}
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              {[
                { val: 0, label: t.live.doubleOff },
                { val: 5, label: t.live.doubleEvery5 },
                { val: 3, label: t.live.doubleEvery3 },
              ].map((opt) => (
                <button
                  key={opt.val}
                  type="button"
                  onClick={() => setDoubleEvery(opt.val)}
                  className={`p-3 rounded-md text-xs font-medium text-left cursor-pointer transition-colors ${
                    doubleEvery === opt.val
                      ? 'bg-[#E7EEF6] text-[#1D3557]'
                      : 'bg-[#F2F0EA] text-[#4E5563] hover:bg-[#E5E2D9]'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          {/* Student Phone Screen Mode */}
          <div className="space-y-2">
            <div className="text-xs font-medium uppercase tracking-wider text-[#4E5563]">
              {t.live.displayModeLabel}
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => setShowOnPlayer(false)}
                className={`p-3.5 rounded-md text-left cursor-pointer transition-colors ${
                  !showOnPlayer ? 'bg-[#E7EEF6]' : 'bg-[#F2F0EA] hover:bg-[#E5E2D9]'
                }`}
              >
                <div className="text-sm font-semibold text-[#181A1F]">
                  {t.live.modeProjectorTitle}
                </div>
                <div className="text-xs text-[#4E5563] mt-1 leading-relaxed">
                  {t.live.modeProjectorDesc}
                </div>
              </button>
              <button
                type="button"
                onClick={() => setShowOnPlayer(true)}
                className={`p-3.5 rounded-md text-left cursor-pointer transition-colors ${
                  showOnPlayer ? 'bg-[#E7EEF6]' : 'bg-[#F2F0EA] hover:bg-[#E5E2D9]'
                }`}
              >
                <div className="text-sm font-semibold text-[#181A1F]">
                  {t.live.modeHybridTitle}
                </div>
                <div className="text-xs text-[#4E5563] mt-1 leading-relaxed">
                  {t.live.modeHybridDesc}
                </div>
              </button>
            </div>
          </div>

          {/* Custom Avatar & Late Join Toggles */}
          <div className="rounded-lg bg-[#F2F0EA] p-1 space-y-1">
            <ToggleSwitch
              checked={allowCustomAvatar}
              onChange={setAllowCustomAvatar}
              label={t.live.allowCustomAvatarLabel}
              description={t.live.allowCustomAvatarDesc}
            />
            <ToggleSwitch
              checked={allowLateJoin}
              onChange={setAllowLateJoin}
              label={t.live.allowLateJoinLabel}
              description={t.live.allowLateJoinDesc}
            />
          </div>

          <div className="flex items-center justify-end gap-3 pt-2">
            <button type="button" onClick={() => setCreateOpen(false)} className="btn-secondary">
              {t.app.cancel}
            </button>
            <button
              type="submit"
              disabled={creating || poolMax === 0}
              className="btn-primary"
            >
              {creating ? t.app.saving : t.live.createGameSubmit}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
