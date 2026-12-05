import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useI18n } from '../../i18n';
import type {
  ContactMessage,
  Group,
  LiveGameSummary,
  Quiz,
  QuizSession,
  SessionStatus,
} from '../../types/quiz';
import { quizService } from '../../services/quizService';
import { BrandLoader } from '../../components/BrandLoader';

export type AdminNavSection =
  | 'overview'
  | 'groups'
  | 'quizzes'
  | 'sessions'
  | 'calendar'
  | 'live'
  | 'classroom'
  | 'messages'
  | 'security';

interface AdminOverviewTabProps {
  onNavigateTab: (tab: AdminNavSection) => void;
  onSelectGroup: (group: Group) => void;
  onEditQuiz: (quizId: string) => void;
  onOpenMonitor: (sessionId: string) => void;
  onOpenCommandPalette: () => void;
}

const STATUS_BAR_COLORS: Record<SessionStatus, string> = {
  active: '#1F6B48',
  lobby: '#1D3557',
  revealing: '#2E5BFF',
  paused: '#9A6316',
  finished: '#767D8A',
};

export const AdminOverviewTab: React.FC<AdminOverviewTabProps> = ({
  onNavigateTab,
  onSelectGroup,
  onEditQuiz,
  onOpenMonitor,
  onOpenCommandPalette,
}) => {
  const { t } = useI18n();
  const [groups, setGroups] = useState<Group[]>([]);
  const [quizzes, setQuizzes] = useState<Quiz[]>([]);
  const [sessions, setSessions] = useState<QuizSession[]>([]);
  const [liveGames, setLiveGames] = useState<LiveGameSummary[]>([]);
  const [messages, setMessages] = useState<ContactMessage[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [backupNotice, setBackupNotice] = useState(false);

  const loadAll = useCallback(async (isRefresh = false) => {
    if (isRefresh) setRefreshing(true);
    else setLoading(true);
    try {
      const [gRes, qRes, sRes, lRes, mRes] = await Promise.allSettled([
        quizService.listGroups(),
        quizService.listQuizzes(),
        quizService.listSessions(),
        quizService.listLiveGames(),
        quizService.listContactMessages(),
      ]);
      if (gRes.status === 'fulfilled') setGroups(gRes.value);
      if (qRes.status === 'fulfilled') setQuizzes(qRes.value);
      if (sRes.status === 'fulfilled') setSessions(sRes.value);
      if (lRes.status === 'fulfilled') setLiveGames(lRes.value);
      if (mRes.status === 'fulfilled') setMessages(mRes.value);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    void loadAll(false);
  }, [loadAll]);

  const stats = useMemo(() => {
    const activeGroups = groups.filter((g) => !g.is_archived);
    const archivedGroups = groups.length - activeGroups.length;
    const publicQuizzes = quizzes.filter((q) => q.is_public).length;
    const totalQuestions = quizzes.reduce((acc, q) => acc + (q.question_count ?? 0), 0);
    const activeSessions = sessions.filter((s) => s.status !== 'finished');
    const activeLiveGames = liveGames.filter((l) => l.phase !== 'final');
    const totalLivePlayers = liveGames.reduce((acc, l) => acc + (l.player_count ?? 0), 0);
    const unreadMessages = messages.filter((m) => m.status === 'new').length;

    const statusCounts: Record<SessionStatus, number> = {
      active: 0,
      lobby: 0,
      revealing: 0,
      paused: 0,
      finished: 0,
    };
    for (const s of sessions) {
      statusCounts[s.status] = (statusCounts[s.status] ?? 0) + 1;
    }

    const topQuizzes = [...quizzes]
      .sort((a, b) => (b.question_count ?? 0) - (a.question_count ?? 0))
      .slice(0, 5);
    const maxQuizQ = Math.max(1, topQuizzes[0]?.question_count ?? 1);

    const recentSessions = [...sessions]
      .sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at))
      .slice(0, 6);

    return {
      activeGroups,
      archivedGroups,
      publicQuizzes,
      totalQuestions,
      activeSessions,
      activeLiveGames,
      totalLivePlayers,
      unreadMessages,
      statusCounts,
      topQuizzes,
      maxQuizQ,
      recentSessions,
    };
  }, [groups, quizzes, sessions, liveGames, messages]);

  const handleDownloadBackup = () => {
    const payload = {
      platform: 'CSPU Finals',
      exported_at: new Date().toISOString(),
      summary: {
        groups: groups.length,
        quizzes: quizzes.length,
        sessions: sessions.length,
        live_games: liveGames.length,
        messages: messages.length,
      },
      groups,
      quizzes,
      sessions,
      live_games: liveGames,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], {
      type: 'application/json;charset=utf-8',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `cspu-finals-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    setBackupNotice(true);
    window.setTimeout(() => setBackupNotice(false), 2400);
    void quizService.logAdminAction({
      category: 'system',
      action: 'backup_exported',
      targetType: 'backup',
      targetLabel: `${groups.length} groups / ${quizzes.length} quizzes`,
    });
  };

  if (loading) {
    return (
      <div className="sheet rounded-2xl p-12">
        <BrandLoader size="md" />
      </div>
    );
  }

  const statusOrder: SessionStatus[] = ['active', 'lobby', 'revealing', 'paused', 'finished'];
  const totalSessionsSafe = Math.max(1, sessions.length);

  return (
    <div className="space-y-6">
      {/* Header & Global Controls */}
      <section className="sheet rounded-2xl p-5 sm:p-7 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="space-y-1">
          <h1 className="font-academic text-2xl sm:text-3xl font-semibold text-[#181A1F]">
            {t.adminPro.overviewTitle}
          </h1>
          <p className="text-xs sm:text-sm text-[#4E5563] leading-relaxed max-w-2xl">
            {t.adminPro.overviewLead}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={onOpenCommandPalette}
            className="btn-secondary min-h-[42px] text-xs sm:text-sm px-3.5"
          >
            <span>{t.adminPro.cmdTriggerLabel}</span>
            <span className="hidden sm:inline font-mono-tabular text-[11px] px-1.5 py-0.5 rounded bg-[#FFFFFF] text-[#767D8A]">
              Ctrl+K
            </span>
          </button>

          <button
            type="button"
            onClick={handleDownloadBackup}
            className="btn-secondary min-h-[42px] text-xs sm:text-sm px-3.5"
          >
            {backupNotice ? t.adminPro.quickBackupDone : t.adminPro.quickBackupBtn}
          </button>

          <button
            type="button"
            disabled={refreshing}
            onClick={() => void loadAll(true)}
            className="btn-primary min-h-[42px] text-xs sm:text-sm px-4"
          >
            {refreshing ? t.app.loading : t.adminPro.refreshBtn}
          </button>
        </div>
      </section>

      {/* 6 Real-Time KPI Cards */}
      <section className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 sm:gap-4">
        <button
          type="button"
          onClick={() => onNavigateTab('groups')}
          className="sheet rounded-2xl p-4 sm:p-5 text-left space-y-1.5 cursor-pointer hover:bg-[#F8F7F3] transition-colors"
        >
          <div className="text-[11px] font-semibold uppercase tracking-wider text-[#767D8A]">
            {t.adminPro.kpiGroups}
          </div>
          <div className="font-mono-tabular text-2xl sm:text-3xl font-bold text-[#1D3557]">
            {stats.activeGroups.length}
          </div>
          <div className="text-[11.5px] text-[#4E5563]">
            {t.adminPro.kpiArchivedSub.replace('{count}', String(stats.archivedGroups))}
          </div>
        </button>

        <button
          type="button"
          onClick={() => onNavigateTab('quizzes')}
          className="sheet rounded-2xl p-4 sm:p-5 text-left space-y-1.5 cursor-pointer hover:bg-[#F8F7F3] transition-colors"
        >
          <div className="text-[11px] font-semibold uppercase tracking-wider text-[#767D8A]">
            {t.adminPro.kpiQuizzes}
          </div>
          <div className="font-mono-tabular text-2xl sm:text-3xl font-bold text-[#181A1F]">
            {quizzes.length}
          </div>
          <div className="text-[11.5px] text-[#1F6B48] font-medium">
            {t.adminPro.kpiPublicSub.replace('{count}', String(stats.publicQuizzes))}
          </div>
        </button>

        <button
          type="button"
          onClick={() => onNavigateTab('quizzes')}
          className="sheet rounded-2xl p-4 sm:p-5 text-left space-y-1.5 cursor-pointer hover:bg-[#F8F7F3] transition-colors"
        >
          <div className="text-[11px] font-semibold uppercase tracking-wider text-[#767D8A]">
            {t.adminPro.kpiQuestions}
          </div>
          <div className="font-mono-tabular text-2xl sm:text-3xl font-bold text-[#1D3557]">
            {stats.totalQuestions}
          </div>
          <div className="text-[11.5px] text-[#4E5563]">{t.adminPro.questionsUnit}</div>
        </button>

        <button
          type="button"
          onClick={() => onNavigateTab('sessions')}
          className="sheet rounded-2xl p-4 sm:p-5 text-left space-y-1.5 cursor-pointer hover:bg-[#F8F7F3] transition-colors"
        >
          <div className="text-[11px] font-semibold uppercase tracking-wider text-[#767D8A]">
            {t.adminPro.kpiSessions}
          </div>
          <div className="font-mono-tabular text-2xl sm:text-3xl font-bold text-[#181A1F]">
            {sessions.length}
          </div>
          <div className="text-[11.5px] text-[#1F6B48] font-medium">
            {t.adminPro.kpiActiveSub.replace('{count}', String(stats.activeSessions.length))}
          </div>
        </button>

        <button
          type="button"
          onClick={() => onNavigateTab('live')}
          className="sheet rounded-2xl p-4 sm:p-5 text-left space-y-1.5 cursor-pointer hover:bg-[#F8F7F3] transition-colors"
        >
          <div className="text-[11px] font-semibold uppercase tracking-wider text-[#767D8A]">
            {t.adminPro.kpiLive}
          </div>
          <div className="font-mono-tabular text-2xl sm:text-3xl font-bold text-[#1D3557]">
            {liveGames.length}
          </div>
          <div className="text-[11.5px] text-[#4E5563]">
            {t.adminPro.kpiPlayersSub.replace('{count}', String(stats.totalLivePlayers))}
          </div>
        </button>

        <button
          type="button"
          onClick={() => onNavigateTab('messages')}
          className={`rounded-2xl p-4 sm:p-5 text-left space-y-1.5 cursor-pointer transition-colors ${
            stats.unreadMessages > 0
              ? 'bg-[#E7EEF6] hover:bg-[#D5E2F0]'
              : 'sheet hover:bg-[#F8F7F3]'
          }`}
        >
          <div className="text-[11px] font-semibold uppercase tracking-wider text-[#767D8A]">
            {t.adminPro.kpiMessages}
          </div>
          <div className="font-mono-tabular text-2xl sm:text-3xl font-bold text-[#1D3557]">
            {stats.unreadMessages}
          </div>
          <div className="text-[11.5px] text-[#4E5563]">{messages.length} total</div>
        </button>
      </section>

      {/* Live Activity Pulse (Active OTP Sessions + Active Live Arena Games) */}
      <section className="sheet rounded-2xl p-5 sm:p-6 space-y-4">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <span className="w-2.5 h-2.5 rounded-full bg-[#17A673] contact-status-dot shrink-0" />
            <h2 className="font-academic text-lg sm:text-xl font-semibold text-[#181A1F]">
              {t.adminPro.livePulseTitle}
            </h2>
          </div>
          <span className="font-mono-tabular text-xs font-semibold px-2.5 py-1 rounded-md bg-[#E5F2EC] text-[#1F6B48]">
            {stats.activeSessions.length + stats.activeLiveGames.length}
          </span>
        </div>

        {stats.activeSessions.length === 0 && stats.activeLiveGames.length === 0 ? (
          <div className="rounded-xl bg-[#F2F0EA] px-4 py-4 text-sm text-[#4E5563]">
            {t.adminPro.livePulseEmpty}
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {stats.activeSessions.map((session) => (
              <div
                key={session.id}
                className="rounded-xl bg-[#F2F0EA] p-4 flex items-center justify-between gap-3"
              >
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="font-mono-tabular text-[10.5px] font-bold px-2 py-0.5 rounded bg-[#E7EEF6] text-[#1D3557]">
                      {t.adminPro.activeSessionTag}
                    </span>
                    <span className="text-[11px] font-semibold px-2 py-0.5 rounded bg-[#E5F2EC] text-[#1F6B48]">
                      {t.status[session.status]}
                    </span>
                  </div>
                  <div className="text-sm font-semibold text-[#181A1F] truncate">
                    {session.title}
                  </div>
                  <div className="text-xs text-[#767D8A] truncate">
                    {session.group_name ?? t.room.groupLabel} · {t.modes[session.mode]}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => onOpenMonitor(session.id)}
                  className="btn-primary text-xs py-2 px-3.5 shrink-0"
                >
                  {t.adminPro.openMonitorBtn}
                </button>
              </div>
            ))}

            {stats.activeLiveGames.map((game) => (
              <div
                key={game.id}
                className="rounded-xl bg-[#E7EEF6] p-4 flex items-center justify-between gap-3"
              >
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="font-mono-tabular text-[10.5px] font-bold px-2 py-0.5 rounded bg-[#1D3557] text-[#FFFFFF]">
                      {t.adminPro.activeLiveTag} {game.pin}
                    </span>
                    <span className="font-mono-tabular text-[11px] font-semibold text-[#1D3557]">
                      {game.player_count} {t.adminPro.playersUnit}
                    </span>
                  </div>
                  <div className="text-sm font-semibold text-[#181A1F] truncate">{game.title}</div>
                  <div className="text-xs text-[#4E5563]">
                    {game.question_index + 1} / {game.total_questions} {t.adminPro.questionsUnit}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => onNavigateTab('live')}
                  className="btn-primary text-xs py-2 px-3.5 shrink-0"
                >
                  {t.adminPro.openLiveBtn}
                </button>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Analytics Deck: Left (Session Distribution + Top Quizzes), Right (Recent Sessions + Groups) */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        <div className="lg:col-span-6 space-y-5">
          {/* Session Status Distribution */}
          <article className="sheet rounded-2xl p-5 sm:p-6 space-y-4">
            <h2 className="font-academic text-lg font-semibold text-[#181A1F]">
              {t.adminPro.sessionDistTitle}
            </h2>
            <div className="space-y-3">
              {statusOrder.map((st) => {
                const count = stats.statusCounts[st];
                const pct = Math.round((count / totalSessionsSafe) * 100);
                return (
                  <div key={st} className="space-y-1">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-medium text-[#4E5563]">{t.status[st]}</span>
                      <span className="font-mono-tabular font-semibold text-[#181A1F]">
                        {count} ({pct}%)
                      </span>
                    </div>
                    <div className="h-2.5 rounded-full bg-[#EFEDE6] overflow-hidden">
                      <div
                        className="h-full rounded-full transition-all"
                        style={{
                          width: `${count > 0 ? Math.max(4, pct) : 0}%`,
                          backgroundColor: STATUS_BAR_COLORS[st],
                        }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </article>

          {/* Largest Question Banks */}
          <article className="sheet rounded-2xl p-5 sm:p-6 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-academic text-lg font-semibold text-[#181A1F]">
                {t.adminPro.topQuizzesTitle}
              </h2>
              <button
                type="button"
                onClick={() => onNavigateTab('quizzes')}
                className="btn-ghost text-xs py-1 px-2"
              >
                {t.app.all}
              </button>
            </div>

            {stats.topQuizzes.length === 0 ? (
              <div className="text-sm text-[#767D8A]">{t.adminPro.noQuizzesYet}</div>
            ) : (
              <div className="space-y-2.5">
                {stats.topQuizzes.map((q) => {
                  const cnt = q.question_count ?? 0;
                  const pct = Math.round((cnt / stats.maxQuizQ) * 100);
                  return (
                    <button
                      key={q.id}
                      type="button"
                      onClick={() => onEditQuiz(q.id)}
                      className="w-full text-left rounded-xl bg-[#F2F0EA] hover:bg-[#E5E2D9] p-3.5 space-y-2 cursor-pointer transition-colors"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-sm font-semibold text-[#181A1F] truncate">
                          {q.title}
                        </span>
                        <span className="font-mono-tabular text-xs font-bold text-[#1D3557] shrink-0">
                          {cnt} {t.adminPro.questionsUnit}
                        </span>
                      </div>
                      <div className="h-2 rounded-full bg-[#FFFFFF] overflow-hidden">
                        <div
                          className="h-full rounded-full bg-[#1D3557]"
                          style={{ width: `${Math.max(4, pct)}%` }}
                        />
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </article>
        </div>

        {/* Right Column: Recent Sessions + Active Groups Quick Jump */}
        <div className="lg:col-span-6 space-y-5">
          <article className="sheet rounded-2xl p-5 sm:p-6 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-academic text-lg font-semibold text-[#181A1F]">
                {t.adminPro.recentSessionsTitle}
              </h2>
              <button
                type="button"
                onClick={() => onNavigateTab('sessions')}
                className="btn-ghost text-xs py-1 px-2"
              >
                {t.app.all}
              </button>
            </div>

            {stats.recentSessions.length === 0 ? (
              <div className="text-sm text-[#767D8A]">{t.adminPro.noSessionsYet}</div>
            ) : (
              <div className="space-y-2.5">
                {stats.recentSessions.map((s) => (
                  <div
                    key={s.id}
                    className="rounded-xl bg-[#F2F0EA] p-3.5 flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <div className="text-sm font-semibold text-[#181A1F] truncate">{s.title}</div>
                      <div className="text-xs text-[#767D8A] mt-0.5 truncate">
                        {s.group_name ?? t.room.groupLabel} · {t.status[s.status]} ·{' '}
                        {t.modes[s.mode]}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => onOpenMonitor(s.id)}
                      className="btn-secondary text-xs py-1.5 px-3 shrink-0"
                    >
                      {t.app.open}
                    </button>
                  </div>
                ))}
              </div>
            )}
          </article>

          {/* Active Groups Quick Chips */}
          {stats.activeGroups.length > 0 && (
            <article className="sheet rounded-2xl p-5 sm:p-6 space-y-3.5">
              <div className="flex items-center justify-between gap-2">
                <h2 className="font-academic text-lg font-semibold text-[#181A1F]">
                  {t.adminPro.kpiGroups}
                </h2>
                <button
                  type="button"
                  onClick={() => onNavigateTab('groups')}
                  className="btn-ghost text-xs py-1 px-2"
                >
                  {t.app.all} ({stats.activeGroups.length})
                </button>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {stats.activeGroups.slice(0, 6).map((group) => (
                  <button
                    key={group.id}
                    type="button"
                    onClick={() => onSelectGroup(group)}
                    className="rounded-xl bg-[#F2F0EA] hover:bg-[#E5E2D9] px-3.5 py-3 text-left cursor-pointer transition-colors"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-semibold text-[#181A1F] truncate">
                        {group.name}
                      </span>
                      <span className="font-mono-tabular text-[11px] px-2 py-0.5 rounded bg-[#FFFFFF] text-[#1D3557] shrink-0">
                        {group.code}
                      </span>
                    </div>
                    {group.subject && (
                      <div className="text-xs text-[#767D8A] truncate mt-0.5">{group.subject}</div>
                    )}
                  </button>
                ))}
              </div>
            </article>
          )}
        </div>
      </section>
    </div>
  );
};
