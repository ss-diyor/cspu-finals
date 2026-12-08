import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useI18n } from '../i18n';
import type { JoinSessionResult, SessionStatistics, StudentSessionState } from '../types/quiz';
import { quizService } from '../services/quizService';
import { deterministicShuffle } from '../lib/shuffle';
import { formatDurationMs, optionLetter } from '../lib/format';
import { TimerBar } from '../components/TimerBar';
import { StatisticsView } from '../components/StatisticsView';
import { BrandLoader } from '../components/BrandLoader';
import { QuestionImage } from '../components/QuestionImage';
import { QuestionIndexLabel, QuestionWatermark } from '../components/QuestionWatermark';
import { resolveQuestionMedia } from '../lib/imageUrl';

interface SessionRoomPageProps {
  sessionInfo: JoinSessionResult;
  onLeave: () => void;
  onActiveDockChange?: (active: boolean) => void;
}

export const SessionRoomPage: React.FC<SessionRoomPageProps> = ({
  sessionInfo,
  onLeave,
  onActiveDockChange,
}) => {
  const { t, errorText } = useI18n();
  const [state, setState] = useState<StudentSessionState | null>(null);
  const [stats, setStats] = useState<SessionStatistics | null>(null);
  const [serverOffsetMs, setServerOffsetMs] = useState(0);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const lastQuestionIdRef = useRef<string | null>(null);

  const fetchState = useCallback(async () => {
    try {
      const next = await quizService.getStudentSessionState(sessionInfo.access_token);
      setServerOffsetMs(Date.parse(next.server_now) - Date.now());
      setState(next);
      setError(null);

      const q = next.current_question;
      if (q && q.id !== lastQuestionIdRef.current) {
        const hadPrev = lastQuestionIdRef.current !== null;
        lastQuestionIdRef.current = q.id;
        setSelectedIds(q.my_answer?.selected_option_ids ?? []);
        if (hadPrev) {
          window.scrollTo(0, 0);
        }
      } else if (q && q.my_answer && !next.session.settings.allow_revoting) {
        setSelectedIds(q.my_answer.selected_option_ids);
      }

      const shouldShowStats =
        next.session.status === 'finished' ||
        (next.session.mode === 'self_paced' && next.participant.self_paced_done);

      if (shouldShowStats) {
        const s = await quizService.getSessionStatistics(next.session.id, sessionInfo.access_token);
        setStats(s);
      }
    } catch (err) {
      setError(errorText(err));
    } finally {
      setLoading(false);
    }
  }, [sessionInfo.access_token, errorText]);

  useEffect(() => {
    void fetchState();
    const unsub = quizService.subscribeSessionPulse(sessionInfo.session_id, () => {
      void fetchState();
    });
    const safetyInterval = window.setInterval(() => {
      void fetchState();
    }, 8000);
    return () => {
      unsub();
      window.clearInterval(safetyInterval);
    };
  }, [fetchState, sessionInfo.session_id]);

  const currentQuestion = state?.current_question ?? null;
  const isDone = Boolean(
    state &&
      (state.session.status === 'finished' ||
        (state.session.mode === 'self_paced' && state.participant.self_paced_done))
  );
  const showActiveQuestion = Boolean(state && !isDone && currentQuestion);

  useEffect(() => {
    onActiveDockChange?.(showActiveQuestion);
    return () => onActiveDockChange?.(false);
  }, [showActiveQuestion, onActiveDockChange]);

  const displayedOptions = useMemo(() => {
    if (!currentQuestion || !state) return [];
    if (!state.session.settings.shuffle_options) return currentQuestion.options;
    return deterministicShuffle(
      currentQuestion.options,
      `${state.participant.id}:${currentQuestion.id}`
    );
  }, [currentQuestion, state]);

  const handleToggleOption = useCallback(
    (optId: string) => {
      if (!currentQuestion || !state) return;
      if (state.session.status === 'paused') return;
      if (currentQuestion.is_revealed) return;
      if (currentQuestion.my_answer && !state.session.settings.allow_revoting) return;

      if (currentQuestion.allow_multiple) {
        setSelectedIds((prev) =>
          prev.includes(optId) ? prev.filter((id) => id !== optId) : [...prev, optId]
        );
      } else {
        setSelectedIds([optId]);
      }
    },
    [currentQuestion, state]
  );

  const handleSubmitAnswer = useCallback(async () => {
    if (!currentQuestion || selectedIds.length === 0) return;
    setBusy(true);
    setError(null);
    try {
      await quizService.submitAnswer(sessionInfo.access_token, currentQuestion.id, selectedIds);
      await fetchState();
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  }, [currentQuestion, selectedIds, sessionInfo.access_token, fetchState, errorText]);

  const handleToggleReady = async () => {
    if (!state) return;
    setBusy(true);
    setError(null);
    try {
      await quizService.setParticipantReady(sessionInfo.access_token, !state.participant.is_ready);
      await fetchState();
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  };

  const handleSelfPacedAction = useCallback(
    async (action: 'reveal' | 'next') => {
      setBusy(true);
      setError(null);
      try {
        await quizService.advanceSelfPaced(sessionInfo.access_token, action);
        if (action === 'next') {
          lastQuestionIdRef.current = null;
          setSelectedIds([]);
          window.scrollTo(0, 0);
        }
        await fetchState();
      } catch (err) {
        setError(errorText(err));
      } finally {
        setBusy(false);
      }
    },
    [sessionInfo.access_token, fetchState, errorText]
  );

  // Desktop keyboard convenience: Enter submits or advances in self-paced mode
  useEffect(() => {
    if (!showActiveQuestion || !state || !currentQuestion) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName)) return;
      if (busy || state.session.status === 'paused') return;

      if (e.key === 'Enter') {
        const canSubmit =
          !currentQuestion.is_revealed &&
          (!currentQuestion.my_answer || state.session.settings.allow_revoting) &&
          selectedIds.length > 0;
        const canAdvance = state.session.mode === 'self_paced' && currentQuestion.is_revealed;
        if (canSubmit) {
          e.preventDefault();
          void handleSubmitAnswer();
        } else if (canAdvance) {
          e.preventDefault();
          void handleSelfPacedAction('next');
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    showActiveQuestion,
    state,
    currentQuestion,
    busy,
    selectedIds.length,
    handleSubmitAnswer,
    handleSelfPacedAction,
  ]);

  if (loading && !state) {
    return (
      <main className="max-w-3xl mx-auto px-4 py-16">
        <BrandLoader size="md" />
      </main>
    );
  }

  if (!state) {
    return (
      <main className="max-w-lg mx-auto px-4 py-12">
        <div className="sheet rounded-lg p-8 space-y-4">
          <div className="rounded-md bg-[#F8E8E8] text-[#9E2A2B] p-4 text-sm">
            {error ?? t.errors.GENERIC}
          </div>
          <button type="button" onClick={onLeave} className="btn-secondary">
            {t.room.leaveRoom}
          </button>
        </div>
      </main>
    );
  }

  const readyCount = state.participants.filter((p) => p.is_ready).length;

  const canSubmit = Boolean(
    currentQuestion &&
      !currentQuestion.is_revealed &&
      (!currentQuestion.my_answer || state.session.settings.allow_revoting)
  );
  const canConfirmReveal = Boolean(
    currentQuestion &&
      state.session.mode === 'self_paced' &&
      !currentQuestion.is_revealed &&
      currentQuestion.my_answer &&
      state.session.settings.allow_revoting
  );
  const canNextSelfPaced = Boolean(
    currentQuestion && state.session.mode === 'self_paced' && currentQuestion.is_revealed
  );

  const renderTimer = () => {
    if (!currentQuestion) return null;
    if (state.session.mode === 'sync' && state.session.status === 'revealing') {
      return (
        <TimerBar
          endsAt={state.session.reveal_ends_at}
          totalSeconds={state.session.settings.reveal_delay_sec}
          serverOffsetMs={serverOffsetMs}
          label={t.room.nextIn}
          onExpire={() => void fetchState()}
        />
      );
    }
    if (!currentQuestion.is_revealed || state.session.settings.allow_revoting) {
      return (
        <TimerBar
          endsAt={currentQuestion.ends_at}
          totalSeconds={currentQuestion.time_limit_sec}
          serverOffsetMs={serverOffsetMs}
          isPaused={state.session.status === 'paused'}
          pausedRemainingMs={state.session.paused_remaining_ms}
          label={t.room.timeRemaining}
          onExpire={() => void fetchState()}
        />
      );
    }
    return null;
  };

  return (
    <>
      <main
        className={`w-full max-w-[1920px] mx-auto px-3.5 sm:px-6 lg:px-8 xl:px-10 space-y-5 ${
          showActiveQuestion ? 'pb-28' : 'pb-16'
        }`}
      >
        {/* Top Session Metadata Bar */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2 text-xs sm:text-sm text-[#4E5563]">
            <span className="px-2.5 py-1 rounded bg-[#E7EEF6] text-[#1D3557] font-mono-tabular font-medium">
              {state.session.group_code}
            </span>
            <span className="font-medium text-[#181A1F]">{state.session.group_name}</span>
            <span className="text-[#767D8A]">·</span>
            <span>{state.participant.display_name}</span>
            {state.participant.assigned_variant && (
              <span className="px-2 py-0.5 rounded bg-[#EFEDE6] text-[#181A1F] font-mono-tabular text-xs font-medium">
                {t.admin.variantLabel} {state.participant.assigned_variant}
              </span>
            )}
          </div>
          <button type="button" onClick={onLeave} className="btn-ghost text-xs sm:text-sm">
            {t.room.leaveRoom}
          </button>
        </div>

        {error && (
          <div role="alert" className="rounded-md bg-[#F8E8E8] text-[#9E2A2B] px-4 py-3 text-sm">
            {error}
          </div>
        )}

        {/* VIEW 1: FINISHED — FULL GROUP STATISTICS */}
        {isDone && stats && (
          <div className="space-y-4">
            {state.session.mode === 'self_paced' && state.session.status !== 'finished' && (
              <div className="rounded-md bg-[#E7EEF6] text-[#1D3557] px-5 py-3.5 text-sm">
                {t.room.selfPacedFinishedNote}
              </div>
            )}
            <StatisticsView stats={stats} onRefresh={() => void fetchState()} showExport={false} />
          </div>
        )}

        {/* VIEW 2: WAITING LOBBY (SYNC MODE) */}
        {!isDone && state.session.status === 'lobby' && (
          <div className="sheet rounded-lg p-6 sm:p-9 space-y-7">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div>
                <div className="text-xs uppercase tracking-wider font-medium text-[#1D3557] mb-1.5">
                  {t.modes[state.session.mode]} · {t.status.lobby}
                </div>
                <h1 className="font-academic text-2xl sm:text-3xl font-semibold text-[#181A1F]">
                  {state.session.title}
                </h1>
                <p className="text-sm text-[#4E5563] mt-1.5">{state.session.quiz_title}</p>
              </div>
              <div className="surface-inset rounded-md px-4 py-3 text-right">
                <div className="text-xs text-[#767D8A]">{t.room.readyCount}</div>
                <div className="font-mono-tabular text-xl font-semibold text-[#181A1F]">
                  {readyCount} / {state.participant_count}
                </div>
              </div>
            </div>

            <div className="surface-inset rounded-md p-4 text-sm text-[#4E5563]">
              {state.session.allow_student_start
                ? t.room.lobbyAutoStartNote.replace('{count}', String(state.session.min_ready_to_start))
                : t.room.lobbyAdminStartNote}
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
              <div className="bg-[#F6F5F0] rounded-md p-3">
                <div className="text-[#767D8A]">{t.admin.questionsHeading}</div>
                <div className="font-mono-tabular text-base font-semibold text-[#181A1F] mt-0.5">
                  {state.session.total_questions}
                </div>
              </div>
              <div className="bg-[#F6F5F0] rounded-md p-3">
                <div className="text-[#767D8A]">{t.room.timeRemaining}</div>
                <div className="font-mono-tabular text-base font-semibold text-[#181A1F] mt-0.5">
                  {state.session.settings.default_time_limit_sec} {t.app.secondsShort}
                </div>
              </div>
              <div className="bg-[#F6F5F0] rounded-md p-3">
                <div className="text-[#767D8A]">{t.admin.settingRevoting}</div>
                <div className="text-sm font-medium text-[#181A1F] mt-1">
                  {state.session.settings.allow_revoting ? t.admin.yes : t.admin.no}
                </div>
              </div>
              <div className="bg-[#F6F5F0] rounded-md p-3">
                <div className="text-[#767D8A]">{t.admin.settingShowWhoVoted}</div>
                <div className="text-sm font-medium text-[#181A1F] mt-1">
                  {state.session.settings.show_who_voted ? t.admin.yes : t.admin.no}
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-4">
              <button
                type="button"
                disabled={busy}
                onClick={handleToggleReady}
                className={state.participant.is_ready ? 'btn-secondary py-3 px-6' : 'btn-primary py-3 px-6'}
              >
                {state.participant.is_ready ? t.room.readyConfirmed : t.room.markReady}
              </button>
            </div>

            <div>
              <div className="text-xs uppercase tracking-wider font-medium text-[#767D8A] mb-3">
                {t.room.participantsHeading} ({state.participant_count})
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
                {state.participants.map((p) => (
                  <div
                    key={p.id}
                    className={`rounded-md px-3.5 py-2.5 flex items-center justify-between gap-2 ${
                      p.is_me ? 'bg-[#E7EEF6]' : 'bg-[#F6F5F0]'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="text-sm font-medium text-[#181A1F] truncate">
                        {p.display_name}
                      </div>
                      {p.student_identifier && (
                        <div className="text-xs text-[#767D8A] font-mono-tabular">
                          {p.student_identifier}
                        </div>
                      )}
                    </div>
                    <span
                      className={`text-xs font-medium px-2 py-0.5 rounded shrink-0 ${
                        p.is_ready
                          ? 'bg-[#E5F2EC] text-[#1F6B48]'
                          : 'bg-[#E5E2D9] text-[#4E5563]'
                      }`}
                    >
                      {p.is_ready ? t.room.readyCount : '...'}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* VIEW 3: ACTIVE / REVEALING / PAUSED QUESTION */}
        {showActiveQuestion && currentQuestion && (
          <div className="space-y-5">
            {state.session.status === 'paused' && (
              <div className="rounded-md bg-[#F7EFE1] text-[#9A6316] px-5 py-3.5 text-sm font-medium">
                {t.room.pausedNotice}
              </div>
            )}

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
              {/* Main Question Sheet */}
              <div className="relative overflow-hidden lg:col-span-8 sheet rounded-xl p-5 sm:p-8 lg:p-9 space-y-6">
                <QuestionWatermark number={currentQuestion.index + 1} size="lg" />
                {/* Mobile Progress & Timer Strip (hidden on lg+) */}
                <div className="relative z-10 lg:hidden space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex flex-wrap items-center gap-2">
                      <QuestionIndexLabel
                        label={t.room.questionOf}
                        number={currentQuestion.index + 1}
                        total={currentQuestion.total}
                      />
                      {currentQuestion.variant && (
                        <span className="font-mono-tabular text-xs font-medium px-2.5 py-0.5 rounded bg-[#E7EEF6] text-[#1D3557]">
                          {t.admin.variantLabel} {currentQuestion.variant}
                        </span>
                      )}
                      {currentQuestion.bank_number && (
                        <span className="font-mono-tabular text-xs px-2 py-0.5 rounded bg-[#F6F5F0] text-[#767D8A]">
                          {t.admin.bankNumberTag.replace('{num}', String(currentQuestion.bank_number))}
                        </span>
                      )}
                    </div>
                    {state.session.mode === 'sync' && (
                      <span className="font-mono-tabular text-xs text-[#4E5563]">
                        {t.room.answeredCount}: {currentQuestion.answered_count}/{state.participant_count}
                      </span>
                    )}
                  </div>
                  {renderTimer()}
                </div>

                {/* Desktop Question Metadata Row */}
                <div className="relative z-10 hidden lg:flex flex-wrap items-center justify-between gap-4">
                  <div className="flex flex-wrap items-center gap-2.5">
                    <QuestionIndexLabel
                      label={t.room.questionOf}
                      number={currentQuestion.index + 1}
                      total={currentQuestion.total}
                    />
                    {currentQuestion.variant && (
                      <span className="font-mono-tabular text-xs font-medium px-2.5 py-0.5 rounded bg-[#E7EEF6] text-[#1D3557]">
                        {t.admin.variantLabel} {currentQuestion.variant}
                      </span>
                    )}
                    {currentQuestion.bank_number && (
                      <span className="font-mono-tabular text-xs px-2.5 py-0.5 rounded bg-[#F6F5F0] text-[#767D8A]">
                        {t.admin.bankNumberTag.replace('{num}', String(currentQuestion.bank_number))}
                      </span>
                    )}
                  </div>
                  {currentQuestion.my_answer && (
                    <span className="font-mono-tabular text-xs text-[#4E5563]">
                      {t.room.yourResponseTime}: {formatDurationMs(currentQuestion.my_answer.response_time_ms)}
                    </span>
                  )}
                </div>

                {/* Question Prompt */}
                {(() => {
                  const media = resolveQuestionMedia(
                    currentQuestion.prompt,
                    currentQuestion.image_url
                  );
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

                      {!currentQuestion.is_revealed && (
                        <p className="text-xs text-[#767D8A]">
                          {currentQuestion.allow_multiple
                            ? t.room.selectMultipleHint
                            : t.room.selectOneHint}
                          {state.session.settings.allow_revoting
                            ? ` ${t.room.revotingAllowedHint}`
                            : ''}
                        </p>
                      )}
                    </div>
                  );
                })()}

                {/* Options List */}
                <div className="space-y-3">
                  {displayedOptions.map((opt, idx) => {
                    const isSelected = selectedIds.includes(opt.id);
                    const isRevealed = currentQuestion.is_revealed;
                    const isCorrectOpt = currentQuestion.correct_option_ids?.includes(opt.id) ?? false;
                    const wasChosen = currentQuestion.my_answer?.selected_option_ids.includes(opt.id) ?? false;
                    const voteEntry = currentQuestion.vote_summary?.find((v) => v.option_id === opt.id);
                    const totalVotes = Math.max(1, currentQuestion.answered_count);
                    const votePct =
                      voteEntry && currentQuestion.answered_count > 0
                        ? Math.round((voteEntry.count / totalVotes) * 100)
                        : 0;

                    let tileBg = 'bg-[#F2F0EA] hover:bg-[#E7E4DC]';
                    let accentBarColor = 'transparent';
                    let badgeBg = 'bg-[#E3E0D6] text-[#4E5563]';

                    if (isRevealed) {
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

                    const disabled =
                      state.session.status === 'paused' ||
                      isRevealed ||
                      (Boolean(currentQuestion.my_answer) && !state.session.settings.allow_revoting);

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

                        <div className="flex items-start justify-between gap-3">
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

                          {isRevealed && voteEntry && (
                            <span className="font-mono-tabular text-xs font-semibold text-[#4E5563] shrink-0 mt-1">
                              {voteEntry.count} ({votePct}%)
                            </span>
                          )}
                        </div>

                        {isRevealed && voteEntry && (
                          <div className="mt-3 pl-10 space-y-2">
                            <div className="h-1.5 w-full rounded-full bg-[#FFFFFF]/80 overflow-hidden">
                              <div
                                className="h-full rounded-full transition-all duration-300"
                                style={{
                                  width: `${votePct}%`,
                                  backgroundColor: isCorrectOpt
                                    ? 'var(--correct)'
                                    : wasChosen
                                      ? 'var(--incorrect)'
                                      : 'var(--ink-muted)',
                                }}
                              />
                            </div>
                            {state.session.settings.show_who_voted && voteEntry.voters.length > 0 && (
                              <div className="flex flex-wrap items-center gap-1.5">
                                {voteEntry.voters.map((name, vIdx) => (
                                  <span
                                    key={`${opt.id}-v-${vIdx}`}
                                    className="text-xs px-2 py-0.5 rounded bg-[#FFFFFF]/90 text-[#4E5563]"
                                  >
                                    {name}
                                  </span>
                                ))}
                              </div>
                            )}
                          </div>
                        )}
                      </button>
                    );
                  })}
                </div>

                {/* Result Banner when Revealed */}
                {currentQuestion.is_revealed && (
                  <div
                    className={`rounded-md px-4 py-3 text-sm font-medium ${
                      !currentQuestion.my_answer
                        ? 'bg-[#F7EFE1] text-[#9A6316]'
                        : currentQuestion.my_answer.is_correct
                          ? 'bg-[#E5F2EC] text-[#1F6B48]'
                          : 'bg-[#F8E8E8] text-[#9E2A2B]'
                    }`}
                  >
                    {!currentQuestion.my_answer
                      ? t.room.timeUpLabel
                      : currentQuestion.my_answer.is_correct
                        ? t.room.correctLabel
                        : t.room.incorrectLabel}
                    {state.session.mode === 'sync' && state.session.status === 'active' && (
                      <span className="font-normal ml-2 opacity-85">· {t.room.waitingOthers}</span>
                    )}
                  </div>
                )}

                {/* Recorded notice while revoting is allowed */}
                {!currentQuestion.is_revealed && currentQuestion.my_answer && (
                  <div className="rounded-md bg-[#E7EEF6] text-[#1D3557] px-4 py-3 text-sm">
                    {t.room.answerRecorded}. {t.room.revotingAllowedHint}
                  </div>
                )}

                {/* Educational Explanation */}
                {(currentQuestion.explanation || currentQuestion.explanation_attachment_url) && (
                  <div className="relative rounded-md bg-[#F2F0EA] p-5 pl-6 overflow-hidden space-y-3">
                    <span
                      className="absolute left-0 top-0 bottom-0 w-1"
                      style={{ backgroundColor: 'var(--accent)' }}
                    />
                    <div className="text-xs uppercase tracking-wider font-semibold text-[#1D3557]">
                      {t.room.explanationHeading}
                    </div>
                    {currentQuestion.explanation && (
                      <p className="text-sm text-[#181A1F] leading-relaxed whitespace-pre-line">
                        {currentQuestion.explanation}
                      </p>
                    )}
                    {currentQuestion.explanation_attachment_url && (
                      <div>
                        {/\.(png|jpe?g|gif|webp|svg)(\?|$)/i.test(currentQuestion.explanation_attachment_url) ||
                        currentQuestion.explanation_attachment_url.startsWith('data:image/') ? (
                          <img
                            src={currentQuestion.explanation_attachment_url}
                            alt={currentQuestion.explanation_attachment_name ?? t.room.attachmentLabel}
                            className="max-h-64 rounded object-contain bg-[#FFFFFF] p-2"
                          />
                        ) : (
                          <a
                            href={currentQuestion.explanation_attachment_url}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-block text-sm font-medium text-[#1D3557] underline"
                          >
                            {currentQuestion.explanation_attachment_name || t.room.attachmentLabel}
                          </a>
                        )}
                      </div>
                    )}
                  </div>
                )}
              </div>

              {/* Desktop Sticky Session Sidebar (lg+) */}
              <aside className="hidden lg:block lg:col-span-4 lg:sticky lg:top-6 space-y-4">
                <div className="sheet rounded-lg p-6 space-y-5">
                  <div>
                    <div className="text-xs uppercase tracking-wider font-medium text-[#1D3557] mb-1">
                      {t.modes[state.session.mode]}
                    </div>
                    <div className="font-academic text-lg font-semibold text-[#181A1F] leading-snug">
                      {state.session.title}
                    </div>
                    <div className="text-xs text-[#767D8A] mt-0.5">{state.session.quiz_title}</div>
                  </div>

                  {renderTimer()}

                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between text-xs text-[#767D8A]">
                      <span>{t.room.questionOf}</span>
                      <span className="font-mono-tabular font-semibold text-[#181A1F]">
                        {currentQuestion.index + 1} / {currentQuestion.total}
                      </span>
                    </div>
                    <div className="h-2 w-full rounded-full bg-[#EFEDE6] overflow-hidden">
                      <div
                        className="h-full rounded-full transition-all duration-300"
                        style={{
                          width: `${Math.round(((currentQuestion.index + 1) / Math.max(1, currentQuestion.total)) * 100)}%`,
                          backgroundColor: 'var(--accent)',
                        }}
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-2.5 text-xs">
                    <div className="rounded-md bg-[#F6F5F0] p-3">
                      <div className="text-[#767D8A]">{t.room.participantsHeading}</div>
                      <div className="font-mono-tabular text-base font-semibold text-[#181A1F] mt-0.5">
                        {state.participant_count}
                      </div>
                    </div>
                    <div className="rounded-md bg-[#F6F5F0] p-3">
                      <div className="text-[#767D8A]">{t.room.answeredCount}</div>
                      <div className="font-mono-tabular text-base font-semibold text-[#181A1F] mt-0.5">
                        {currentQuestion.answered_count} / {state.participant_count}
                      </div>
                    </div>
                  </div>
                </div>
              </aside>
            </div>
          </div>
        )}
      </main>

      {/* FIXED BOTTOM ACTION DOCK — Stable Button Position on Mobile & Desktop */}
      {showActiveQuestion && currentQuestion && (
        <div className="fixed bottom-0 inset-x-0 z-30 quiz-action-dock">
          <div className="w-full max-w-[1920px] mx-auto px-3.5 sm:px-6 lg:px-8 xl:px-10 py-3.5 flex items-center justify-between gap-3 sm:gap-4">
            <div className="min-w-0 flex items-center gap-2.5 text-xs sm:text-sm">
              <span className="font-mono-tabular font-semibold text-[#181A1F] shrink-0">
                {currentQuestion.index + 1} / {currentQuestion.total}
              </span>
              {currentQuestion.is_revealed ? (
                <span
                  className={`px-2.5 py-1 rounded text-xs font-medium truncate ${
                    !currentQuestion.my_answer
                      ? 'bg-[#F7EFE1] text-[#9A6316]'
                      : currentQuestion.my_answer.is_correct
                        ? 'bg-[#E5F2EC] text-[#1F6B48]'
                        : 'bg-[#F8E8E8] text-[#9E2A2B]'
                  }`}
                >
                  {!currentQuestion.my_answer
                    ? t.room.timeUpLabel
                    : currentQuestion.my_answer.is_correct
                      ? t.room.correctLabel
                      : t.room.incorrectLabel}
                </span>
              ) : currentQuestion.my_answer ? (
                <span className="px-2.5 py-1 rounded text-xs font-medium bg-[#E7EEF6] text-[#1D3557] truncate">
                  {t.room.answerRecorded}
                </span>
              ) : (
                <span className="hidden md:inline text-xs text-[#767D8A] truncate">
                  {state.session.mode === 'self_paced' ? t.practice.keyboardHint : t.room.selectOneHint}
                </span>
              )}
            </div>

            <div className="flex items-center gap-2.5 shrink-0">
              {canConfirmReveal && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleSelfPacedAction('reveal')}
                  className="btn-secondary py-2.5 sm:py-3 px-4 text-xs sm:text-sm"
                >
                  {t.room.confirmReveal}
                </button>
              )}

              {canSubmit && (
                <button
                  type="button"
                  disabled={busy || selectedIds.length === 0 || state.session.status === 'paused'}
                  onClick={() => void handleSubmitAnswer()}
                  className="btn-primary py-3 px-5 sm:px-6 min-w-[165px] sm:min-w-[210px]"
                >
                  {currentQuestion.my_answer ? t.room.updateAnswer : t.room.submitAnswer}
                </button>
              )}

              {canNextSelfPaced && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleSelfPacedAction('next')}
                  className="btn-primary py-3 px-5 sm:px-6 min-w-[165px] sm:min-w-[210px]"
                >
                  {currentQuestion.index + 1 >= currentQuestion.total
                    ? t.room.finishAttempt
                    : t.room.nextQuestion}
                </button>
              )}

              {!canSubmit && !canNextSelfPaced && state.session.mode === 'sync' && (
                <span className="text-xs font-medium text-[#767D8A] px-2">
                  {t.room.waitingOthers}
                </span>
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
};
