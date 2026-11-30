import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useI18n } from '../../i18n';
import type {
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
import {
  LiveBoard,
  LiveCelebrateControls,
  readLiveSoundEnabled,
  writeLiveSoundEnabled,
} from '../../components/live/LiveBoard';
import { LiveReactionOverlay } from '../../components/live/LiveReactions';
import { playCongratulateFanfare, unlockAudio } from '../../lib/avatarSounds';
import { useLiveReactionFeed } from '../../lib/liveReactions';
import { useLiveArenaMusic } from '../../lib/lobbyMusic';

export const LiveArenaTab: React.FC = () => {
  const { t, errorText } = useI18n();

  const [games, setGames] = useState<LiveGameSummary[]>([]);
  const [quizzes, setQuizzes] = useState<Quiz[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Active Host Console state
  const [activePin, setActivePin] = useState<string | null>(null);
  const [hostView, setHostView] = useState<LiveGameView | null>(null);
  const [serverOffsetMs, setServerOffsetMs] = useState(0);
  const [busy, setBusy] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const [confettiBurst, setConfettiBurst] = useState(1);
  const [congratulatedCount, setCongratulatedCount] = useState(0);
  const [finishEarlyOpen, setFinishEarlyOpen] = useState(false);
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
  const [creating, setCreating] = useState(false);

  const loadList = useCallback(async () => {
    setLoading(true);
    try {
      const [gList, qList] = await Promise.all([
        quizService.listLiveGames(),
        quizService.listQuizzes(),
      ]);
      setGames(gList);
      setQuizzes(qList);
      if (!quizId && qList.length > 0) {
        const firstWithQs = qList.find((q) => (q.question_count ?? 0) > 0) ?? qList[0];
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
        <div className="space-y-3">
          <h2 className="text-xs uppercase tracking-wider font-medium text-[#767D8A]">
            {t.live.recentGamesHeading}
          </h2>
          <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
            {games.map((g) => (
              <div
                key={g.id}
                className="sheet rounded-xl p-5 sm:p-6 flex flex-col justify-between gap-4"
              >
                <div className="space-y-2">
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <span className="font-mono-tabular font-bold text-sm px-2.5 py-0.5 rounded bg-[#E7EEF6] text-[#1D3557]">
                      PIN {g.pin}
                    </span>
                    <span
                      className={`px-2.5 py-0.5 rounded font-medium ${
                        g.phase === 'final'
                          ? 'bg-[#EFEDE6] text-[#4E5563]'
                          : 'bg-[#E5F2EC] text-[#1F6B48]'
                      }`}
                    >
                      {phaseLabel(g.phase)}
                    </span>
                    <span className="font-mono-tabular px-2 py-0.5 rounded bg-[#EFEDE6] text-[#181A1F]">
                      {g.player_count}{' '}
                      {g.player_count === 1 ? t.live.playerInSingular : t.live.playersIn}
                    </span>
                    <span className="font-mono-tabular px-2 py-0.5 rounded bg-[#F6F5F0] text-[#4E5563]">
                      {g.total_questions} {t.admin.questionsHeading.toLowerCase()}
                    </span>
                  </div>

                  <h3 className="font-academic text-xl font-semibold text-[#181A1F]">{g.title}</h3>
                  <div className="text-xs text-[#767D8A]">
                    {g.show_question_on_player ? t.live.modeHybridTitle : t.live.modeProjectorTitle} ·{' '}
                    {g.question_time_sec} {t.app.secondsShort}
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setActivePin(g.pin)}
                      className="btn-primary text-sm py-2 px-4"
                    >
                      {t.live.openHostConsole}
                    </button>
                    <a
                      href={`/live/display/${g.pin}`}
                      target="_blank"
                      rel="noreferrer"
                      className="btn-secondary text-xs py-2 px-3 no-underline"
                    >
                      {t.live.openMainScreen}
                    </a>
                  </div>
                  <button
                    type="button"
                    onClick={() => void handleDeleteGame(g.pin)}
                    className="btn-ghost text-xs text-[#9E2A2B] hover:bg-[#F8E8E8]"
                  >
                    {t.app.delete}
                  </button>
                </div>
              </div>
            ))}
          </div>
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

          {/* Allow Custom Player Photo Avatars Toggle */}
          <div className="rounded-lg bg-[#F2F0EA] p-1">
            <ToggleSwitch
              checked={allowCustomAvatar}
              onChange={setAllowCustomAvatar}
              label={t.live.allowCustomAvatarLabel}
              description={t.live.allowCustomAvatarDesc}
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
