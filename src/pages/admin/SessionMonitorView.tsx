import React, { useCallback, useEffect, useState } from 'react';
import { useI18n } from '../../i18n';
import type {
  AdminSessionMonitorData,
  GroupRosterStudent,
  SessionStatistics,
} from '../../types/quiz';
import { quizService } from '../../services/quizService';
import { optionLetter } from '../../lib/format';
import { TimerBar } from '../../components/TimerBar';
import { StatisticsView } from '../../components/StatisticsView';
import { BrandLoader } from '../../components/BrandLoader';
import { QuestionIndexLabel, QuestionWatermark } from '../../components/QuestionWatermark';

interface SessionMonitorViewProps {
  sessionId: string;
  onBack: () => void;
}

export const SessionMonitorView: React.FC<SessionMonitorViewProps> = ({ sessionId, onBack }) => {
  const { t, errorText } = useI18n();
  const [data, setData] = useState<AdminSessionMonitorData | null>(null);
  const [stats, setStats] = useState<SessionStatistics | null>(null);
  const [groupRoster, setGroupRoster] = useState<GroupRosterStudent[]>([]);
  const [serverOffsetMs, setServerOffsetMs] = useState(0);
  const [viewMode, setViewMode] = useState<'live' | 'stats'>('live');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copiedCode, setCopiedCode] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const [mon, st] = await Promise.all([
        quizService.getAdminSessionMonitor(sessionId),
        quizService.getSessionStatistics(sessionId),
      ]);
      setServerOffsetMs(Date.parse(mon.server_now) - Date.now());
      setData(mon);
      setStats(st);
      void quizService
        .listGroupRoster(mon.group.id)
        .then((r) => setGroupRoster(r.students))
        .catch(() => {});
      if (mon.session.status === 'finished') {
        setViewMode('stats');
      }
      setError(null);
    } catch (err) {
      setError(errorText(err));
    } finally {
      setLoading(false);
    }
  }, [sessionId, errorText]);

  useEffect(() => {
    void load();
    const unsub = quizService.subscribeSessionPulse(sessionId, () => {
      void load();
    });
    const timer = window.setInterval(() => {
      void load();
    }, 6000);
    return () => {
      unsub();
      window.clearInterval(timer);
    };
  }, [load, sessionId]);

  const runAction = async (
    action: 'start' | 'reveal' | 'next' | 'pause' | 'resume' | 'finish' | 'restart'
  ) => {
    setBusy(true);
    setError(null);
    try {
      await quizService.controlSession(sessionId, action);
      if (action === 'restart') setViewMode('live');
      await load();
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  };

  const handleCopy = async (code: string) => {
    await navigator.clipboard.writeText(code);
    setCopiedCode(code);
    window.setTimeout(() => setCopiedCode((c) => (c === code ? null : c)), 1500);
  };

  if (loading && !data) {
    return (
      <div className="sheet rounded-lg p-12">
        <BrandLoader size="md" />
      </div>
    );
  }

  if (!data) {
    return (
      <div className="sheet rounded-lg p-8 space-y-4">
        <div className="rounded-md bg-[#F8E8E8] text-[#9E2A2B] p-4 text-sm">
          {error ?? t.errors.GENERIC}
        </div>
        <button type="button" onClick={onBack} className="btn-secondary">
          {t.app.back}
        </button>
      </div>
    );
  }

  const { session, group, quiz, questions, participants, otps } = data;
  const currentQ = questions[session.current_question_index] ?? null;
  const readyCount = participants.filter((p) => p.is_ready).length;

  return (
    <div className="space-y-6 pb-12">
      {/* Header & Controls */}
      <div className="sheet rounded-lg p-6 sm:p-8 space-y-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <button type="button" onClick={onBack} className="btn-ghost text-xs px-0 mb-1.5">
              {t.app.back} · {group.name}
            </button>
            <div className="flex flex-wrap items-center gap-2 text-xs mb-1.5">
              <span className="font-mono-tabular px-2.5 py-0.5 rounded bg-[#E7EEF6] text-[#1D3557] font-semibold">
                {group.code}
              </span>
              <span className="px-2.5 py-0.5 rounded bg-[#EFEDE6] text-[#181A1F] font-medium">
                {t.modes[session.mode]}
              </span>
              <span className="font-mono-tabular px-2.5 py-0.5 rounded bg-[#F6F5F0] text-[#4E5563]">
                {session.question_count ?? questions.length} ·{' '}
                {session.question_selection_mode === 'random_all'
                  ? t.admin.selShortRandomAll
                  : session.question_selection_mode === 'range_shuffled'
                    ? t.admin.selShortRangeShuffled
                    : t.admin.selShortRangeOrdered}
              </span>
              {session.selected_variants && session.selected_variants.length > 0 && (
                <span className="font-mono-tabular px-2.5 py-0.5 rounded bg-[#E7EEF6] text-[#1D3557]">
                  {t.admin.variantLabel}: {session.selected_variants.join(', ')}
                </span>
              )}
              {session.assign_variant_per_participant && (
                <span className="px-2.5 py-0.5 rounded bg-[#E7EEF6] text-[#1D3557] font-medium">
                  {t.admin.ticketModeBadge}
                </span>
              )}
              {session.randomize_per_participant && !session.assign_variant_per_participant && (
                <span className="px-2.5 py-0.5 rounded bg-[#E7EEF6] text-[#1D3557] font-medium">
                  {t.admin.perStudentBadge}
                </span>
              )}
              <span
                className={`px-2.5 py-0.5 rounded font-medium ${
                  session.status === 'active' || session.status === 'revealing'
                    ? 'bg-[#E5F2EC] text-[#1F6B48]'
                    : session.status === 'paused'
                      ? 'bg-[#F7EFE1] text-[#9A6316]'
                      : 'bg-[#EFEDE6] text-[#4E5563]'
                }`}
              >
                {t.status[session.status]}
              </span>
            </div>
            <h1 className="font-academic text-2xl sm:text-3xl font-semibold text-[#181A1F]">
              {session.title}
            </h1>
            <p className="text-sm text-[#4E5563] mt-0.5">{quiz.title}</p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {session.mode === 'sync' && session.status === 'lobby' && (
              <button
                type="button"
                disabled={busy}
                onClick={() => void runAction('start')}
                className="btn-primary"
              >
                {t.admin.startSession}
              </button>
            )}
            {session.mode === 'sync' && session.status === 'active' && (
              <>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void runAction('reveal')}
                  className="btn-primary"
                >
                  {t.admin.revealNow}
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void runAction('pause')}
                  className="btn-secondary"
                >
                  {t.admin.pauseSession}
                </button>
              </>
            )}
            {session.mode === 'sync' && session.status === 'revealing' && (
              <>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void runAction('next')}
                  className="btn-primary"
                >
                  {t.admin.nextQuestion}
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void runAction('pause')}
                  className="btn-secondary"
                >
                  {t.admin.pauseSession}
                </button>
              </>
            )}
            {session.mode === 'sync' && session.status === 'paused' && (
              <button
                type="button"
                disabled={busy}
                onClick={() => void runAction('resume')}
                className="btn-primary"
              >
                {t.admin.resumeSession}
              </button>
            )}
            {session.status !== 'finished' && (
              <button
                type="button"
                disabled={busy}
                onClick={() => void runAction('finish')}
                className="btn-danger"
              >
                {t.admin.finishSession}
              </button>
            )}
            {session.status === 'finished' && (
              <button
                type="button"
                disabled={busy}
                onClick={() => void runAction('restart')}
                className="btn-secondary"
              >
                {t.admin.restartSession}
              </button>
            )}
          </div>
        </div>

        {/* Active OTP Quick Strip */}
        {otps.length > 0 && session.status !== 'finished' && (
          <div className="surface-inset rounded-md p-4 flex flex-wrap items-center justify-between gap-3">
            <div className="text-xs font-medium uppercase tracking-wider text-[#4E5563]">
              {t.admin.quickOtp}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {otps.slice(0, 6).map((o) => (
                <button
                  key={o.id}
                  type="button"
                  onClick={() => void handleCopy(o.code)}
                  className="font-mono-tabular text-sm font-semibold px-3 py-1.5 rounded bg-[#FFFFFF] text-[#1D3557] hover:bg-[#E7EEF6] cursor-pointer"
                >
                  {o.code}{' '}
                  <span className="text-xs font-normal text-[#767D8A] ml-1">
                    {copiedCode === o.code ? t.app.copied : `(${o.used_count}/${o.max_uses ?? '∞'})`}
                  </span>
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Mode Switch between Live Console and Statistics */}
        <div className="inline-flex bg-[#EFEDE6] p-1 rounded-md gap-1">
          <button
            type="button"
            onClick={() => setViewMode('live')}
            className={`px-4 py-1.5 rounded text-sm font-medium cursor-pointer ${
              viewMode === 'live' ? 'bg-[#FFFFFF] text-[#181A1F]' : 'bg-transparent text-[#4E5563]'
            }`}
          >
            {t.admin.monitorTitle}
          </button>
          <button
            type="button"
            onClick={() => setViewMode('stats')}
            className={`px-4 py-1.5 rounded text-sm font-medium cursor-pointer ${
              viewMode === 'stats' ? 'bg-[#FFFFFF] text-[#181A1F]' : 'bg-transparent text-[#4E5563]'
            }`}
          >
            {t.stats.heading}
          </button>
        </div>
      </div>

      {error && (
        <div role="alert" className="rounded-md bg-[#F8E8E8] text-[#9E2A2B] px-4 py-3 text-sm">
          {error}
        </div>
      )}

      {/* LIVE CONSOLE VIEW */}
      {viewMode === 'live' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Main Panel */}
          <div className="lg:col-span-8 space-y-5">
            {session.mode === 'sync' && currentQ && session.status !== 'lobby' && session.status !== 'finished' ? (
              <div className="relative overflow-hidden sheet rounded-xl p-6 sm:p-8 space-y-6">
                <QuestionWatermark number={session.current_question_index + 1} size="lg" />
                <div className="relative z-10 flex items-center justify-between gap-4">
                  <div className="flex flex-wrap items-center gap-2.5">
                    <QuestionIndexLabel
                      label={t.room.questionOf}
                      number={session.current_question_index + 1}
                      total={questions.length}
                    />
                    {currentQ.variant && (
                      <span className="font-mono-tabular text-xs font-medium px-2.5 py-0.5 rounded bg-[#E7EEF6] text-[#1D3557]">
                        {t.admin.variantLabel} {currentQ.variant}
                      </span>
                    )}
                    <span className="font-mono-tabular text-xs px-2.5 py-0.5 rounded bg-[#F6F5F0] text-[#4E5563]">
                      {t.admin.bankNumberTag.replace('{num}', String(currentQ.position + 1))}
                    </span>
                  </div>
                  <span className="font-mono-tabular text-sm text-[#4E5563]">
                    {t.room.answeredCount}: {data.current_answered_count} / {participants.length}
                  </span>
                </div>

                {session.status === 'revealing' ? (
                  <TimerBar
                    endsAt={session.reveal_ends_at}
                    totalSeconds={quiz.reveal_delay_sec}
                    serverOffsetMs={serverOffsetMs}
                    label={t.room.nextIn}
                    onExpire={() => void load()}
                  />
                ) : (
                  <TimerBar
                    endsAt={session.question_ends_at}
                    totalSeconds={currentQ.time_limit_sec ?? quiz.default_time_limit_sec}
                    serverOffsetMs={serverOffsetMs}
                    isPaused={session.status === 'paused'}
                    pausedRemainingMs={session.paused_remaining_ms}
                    label={t.room.timeRemaining}
                    onExpire={() => void load()}
                  />
                )}

                <h2 className="font-academic text-xl font-semibold text-[#181A1F] leading-snug">
                  {currentQ.prompt}
                </h2>

                <div className="space-y-3">
                  {currentQ.options.map((opt, idx) => {
                    const voteInfo = data.current_question_votes.find((v) => v.option_id === opt.id);
                    const count = voteInfo?.count ?? 0;
                    const pct =
                      data.current_answered_count > 0
                        ? Math.round((count / data.current_answered_count) * 100)
                        : 0;
                    const isCorrect = currentQ.correct_option_ids.includes(opt.id);

                    return (
                      <div
                        key={opt.id}
                        className={`rounded-md p-4 ${isCorrect ? 'bg-[#E5F2EC]' : 'bg-[#F6F5F0]'}`}
                      >
                        <div className="flex items-center justify-between gap-3">
                          <div className="flex items-center gap-3">
                            <span
                              className={`w-6 h-6 rounded text-xs font-mono-tabular font-semibold flex items-center justify-center ${
                                isCorrect
                                  ? 'bg-[#1F6B48] text-[#FFFFFF]'
                                  : 'bg-[#E5E2D9] text-[#4E5563]'
                              }`}
                            >
                              {optionLetter(idx)}
                            </span>
                            <span className="text-sm font-medium text-[#181A1F]">{opt.text}</span>
                          </div>
                          <span className="font-mono-tabular text-xs font-semibold text-[#4E5563]">
                            {count} ({pct}%)
                          </span>
                        </div>
                        <div className="h-1.5 w-full rounded-full bg-[#FFFFFF]/80 mt-2.5 overflow-hidden">
                          <div
                            className="h-full rounded-full"
                            style={{
                              width: `${pct}%`,
                              backgroundColor: isCorrect ? '#1F6B48' : '#1D3557',
                            }}
                          />
                        </div>
                        {voteInfo && voteInfo.voters.length > 0 && (
                          <div className="mt-2 flex flex-wrap gap-1.5">
                            {voteInfo.voters.map((v, i) => (
                              <span
                                key={`${opt.id}-m-${i}`}
                                className="text-xs px-2 py-0.5 rounded bg-[#FFFFFF] text-[#4E5563]"
                              >
                                {v}
                              </span>
                            ))}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            ) : (
              <div className="sheet rounded-lg p-6 sm:p-8 space-y-4">
                <h2 className="font-academic text-xl font-semibold text-[#181A1F]">
                  {session.mode === 'self_paced' ? t.modes.self_paced : t.room.lobbyTitle}
                </h2>
                <p className="text-sm text-[#4E5563]">
                  {session.mode === 'self_paced'
                    ? t.modes.selfPacedDesc
                    : t.room.lobbySubtitle}
                </p>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 pt-2">
                  <div className="surface-inset rounded-md p-4">
                    <div className="text-xs text-[#767D8A]">{t.stats.participants}</div>
                    <div className="font-mono-tabular text-2xl font-semibold text-[#181A1F] mt-1">
                      {participants.length}
                    </div>
                  </div>
                  <div className="surface-inset rounded-md p-4">
                    <div className="text-xs text-[#767D8A]">
                      {session.mode === 'self_paced' ? t.stats.completed : t.room.readyCount}
                    </div>
                    <div className="font-mono-tabular text-2xl font-semibold text-[#1F6B48] mt-1">
                      {session.mode === 'self_paced'
                        ? participants.filter((p) => Boolean(p.self_paced_finished_at)).length
                        : readyCount}
                    </div>
                  </div>
                  <div className="surface-inset rounded-md p-4">
                    <div className="text-xs text-[#767D8A]">{t.admin.questionsHeading}</div>
                    <div className="font-mono-tabular text-2xl font-semibold text-[#181A1F] mt-1">
                      {questions.length}
                    </div>
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Right: Live Participant Roster */}
          <div className="lg:col-span-4 sheet rounded-lg p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-academic text-lg font-semibold text-[#181A1F]">
                {t.room.participantsHeading} ({participants.length})
              </h3>
            </div>

            {participants.length === 0 ? (
              <p className="text-sm text-[#767D8A] py-4">{t.app.noData}</p>
            ) : (
              <div className="space-y-2 max-h-[520px] overflow-y-auto">
                {participants.map((p) => {
                  let badgeText = '...';
                  let badgeClass = 'bg-[#EFEDE6] text-[#4E5563]';

                  if (session.mode === 'self_paced') {
                    if (p.self_paced_finished_at) {
                      badgeText = t.status.finished;
                      badgeClass = 'bg-[#E5F2EC] text-[#1F6B48]';
                    } else {
                      badgeText = `${Math.min(questions.length, p.self_paced_question_index + 1)} / ${questions.length}`;
                      badgeClass = 'bg-[#E7EEF6] text-[#1D3557]';
                    }
                  } else if (session.status === 'lobby') {
                    badgeText = p.is_ready ? t.room.readyCount : '...';
                    badgeClass = p.is_ready
                      ? 'bg-[#E5F2EC] text-[#1F6B48]'
                      : 'bg-[#EFEDE6] text-[#767D8A]';
                  } else if (session.status === 'active' || session.status === 'revealing') {
                    badgeText = p.answered_current ? t.room.answeredCount : '...';
                    badgeClass = p.answered_current
                      ? 'bg-[#E5F2EC] text-[#1F6B48]'
                      : 'bg-[#EFEDE6] text-[#767D8A]';
                  }

                  return (
                    <div
                      key={p.id}
                      className="rounded-md bg-[#F6F5F0] px-3.5 py-2.5 flex items-center justify-between gap-2"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <span className="text-sm font-medium text-[#181A1F] truncate">
                            {p.display_name}
                          </span>
                          {p.assigned_variant && (
                            <span className="text-xs font-mono-tabular px-1.5 py-0.5 rounded bg-[#E7EEF6] text-[#1D3557] shrink-0">
                              {p.assigned_variant}
                            </span>
                          )}
                        </div>
                        {p.student_identifier && (
                          <div className="text-xs font-mono-tabular text-[#767D8A]">
                            {p.student_identifier}
                          </div>
                        )}
                      </div>
                      <span className={`text-xs font-mono-tabular font-medium px-2 py-0.5 rounded shrink-0 ${badgeClass}`}>
                        {badgeText}
                      </span>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* STATISTICS VIEW */}
      {viewMode === 'stats' && stats && (
        <StatisticsView
          stats={stats}
          onRefresh={() => void load()}
          showExport={true}
          groupRoster={groupRoster}
          defaultSubject={data.group.subject || data.quiz.subject || data.quiz.title}
        />
      )}
    </div>
  );
};
