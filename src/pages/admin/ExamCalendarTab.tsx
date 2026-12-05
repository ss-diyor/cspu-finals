import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useI18n } from '../../i18n';
import type { Group, LiveGameSummary, QuizSession } from '../../types/quiz';
import { quizService } from '../../services/quizService';
import { formatDateTime } from '../../lib/format';
import { BrandLoader } from '../../components/BrandLoader';

interface ExamCalendarTabProps {
  onOpenMonitor: (sessionId: string) => void;
  onOpenLive: () => void;
}

interface CalendarEvent {
  id: string;
  kind: 'session' | 'live';
  title: string;
  subtitle: string;
  dateKey: string; // YYYY-MM-DD local
  timestamp: string;
  closesAt?: string | null;
  isActive: boolean;
  statusLabel: string;
  groupId?: string;
  sessionId?: string;
}

function toLocalDateKey(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export const ExamCalendarTab: React.FC<ExamCalendarTabProps> = ({
  onOpenMonitor,
  onOpenLive,
}) => {
  const { t, locale } = useI18n();
  const [sessions, setSessions] = useState<QuizSession[]>([]);
  const [liveGames, setLiveGames] = useState<LiveGameSummary[]>([]);
  const [groups, setGroups] = useState<Group[]>([]);
  const [loading, setLoading] = useState(true);

  const now = new Date();
  const [viewMode, setViewMode] = useState<'month' | 'agenda'>('month');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'finished'>('all');
  const [groupFilter, setGroupFilter] = useState<string>('all');
  const [year, setYear] = useState(now.getFullYear());
  const [month, setMonth] = useState(now.getMonth()); // 0..11
  const [selectedDay, setSelectedDay] = useState<string>(toLocalDateKey(now.toISOString()));

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [sRes, lRes, gRes] = await Promise.allSettled([
        quizService.listSessions(),
        quizService.listLiveGames(),
        quizService.listGroups(),
      ]);
      if (sRes.status === 'fulfilled') setSessions(sRes.value);
      if (lRes.status === 'fulfilled') setLiveGames(lRes.value);
      if (gRes.status === 'fulfilled') setGroups(gRes.value);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const weekdays = useMemo(() => t.calendar.weekdaysCsv.split(','), [t.calendar.weekdaysCsv]);
  const monthNames = useMemo(() => t.calendar.monthsCsv.split(','), [t.calendar.monthsCsv]);

  const allEvents = useMemo<CalendarEvent[]>(() => {
    const list: CalendarEvent[] = [];
    for (const s of sessions) {
      const anchor = s.started_at || s.closes_at || s.created_at;
      const dateKey = toLocalDateKey(anchor);
      if (!dateKey) continue;
      list.push({
        id: `session-${s.id}`,
        kind: 'session',
        title: s.title,
        subtitle: `${s.group_name ?? t.room.groupLabel} · ${t.modes[s.mode]}`,
        dateKey,
        timestamp: anchor,
        closesAt: s.closes_at,
        isActive: s.status !== 'finished',
        statusLabel: t.status[s.status],
        groupId: s.group_id,
        sessionId: s.id,
      });
    }
    for (const l of liveGames) {
      const dateKey = toLocalDateKey(l.created_at);
      if (!dateKey) continue;
      list.push({
        id: `live-${l.id}`,
        kind: 'live',
        title: l.title,
        subtitle: `PIN ${l.pin} · ${l.player_count} ${t.adminPro.playersUnit}`,
        dateKey,
        timestamp: l.created_at,
        isActive: l.phase !== 'final',
        statusLabel:
          l.phase === 'final'
            ? t.live.phaseFinal
            : l.phase === 'lobby'
              ? t.live.phaseLobby
              : t.live.phaseQuestion,
      });
    }
    return list.sort((a, b) => Date.parse(b.timestamp) - Date.parse(a.timestamp));
  }, [sessions, liveGames, t]);

  const filteredEvents = useMemo(() => {
    return allEvents.filter((ev) => {
      if (statusFilter === 'active' && !ev.isActive) return false;
      if (statusFilter === 'finished' && ev.isActive) return false;
      if (groupFilter !== 'all' && ev.groupId !== groupFilter) return false;
      return true;
    });
  }, [allEvents, statusFilter, groupFilter]);

  const eventsByDate = useMemo(() => {
    const map = new Map<string, CalendarEvent[]>();
    for (const ev of filteredEvents) {
      const arr = map.get(ev.dateKey) ?? [];
      arr.push(ev);
      map.set(ev.dateKey, arr);
    }
    return map;
  }, [filteredEvents]);

  const upcomingDeadlines = useMemo(() => {
    const nowMs = Date.now();
    return sessions
      .filter((s) => s.status !== 'finished' && s.closes_at && Date.parse(s.closes_at) > nowMs)
      .sort((a, b) => Date.parse(a.closes_at!) - Date.parse(b.closes_at!))
      .slice(0, 5);
  }, [sessions]);

  const monthCells = useMemo(() => {
    const first = new Date(year, month, 1);
    const startOffset = (first.getDay() + 6) % 7; // Monday = 0
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const cells: Array<{ dateKey: string | null; dayNum: number | null }> = [];
    for (let i = 0; i < startOffset; i++) {
      cells.push({ dateKey: null, dayNum: null });
    }
    for (let d = 1; d <= daysInMonth; d++) {
      const key = `${year}-${String(month + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
      cells.push({ dateKey: key, dayNum: d });
    }
    return cells;
  }, [year, month]);

  const todayKey = toLocalDateKey(new Date().toISOString());
  const selectedDayEvents = eventsByDate.get(selectedDay) ?? [];

  const goPrevMonth = () => {
    if (month === 0) {
      setMonth(11);
      setYear((y) => y - 1);
    } else {
      setMonth((m) => m - 1);
    }
  };

  const goNextMonth = () => {
    if (month === 11) {
      setMonth(0);
      setYear((y) => y + 1);
    } else {
      setMonth((m) => m + 1);
    }
  };

  const goToday = () => {
    const d = new Date();
    setYear(d.getFullYear());
    setMonth(d.getMonth());
    setSelectedDay(toLocalDateKey(d.toISOString()));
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
      {/* Header + View Switcher + Filters */}
      <section className="sheet rounded-2xl p-5 sm:p-7 space-y-4">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="space-y-1">
            <h1 className="font-academic text-2xl sm:text-3xl font-semibold text-[#181A1F]">
              {t.calendar.title}
            </h1>
            <p className="text-xs sm:text-sm text-[#4E5563] max-w-2xl leading-relaxed">
              {t.calendar.lead}
            </p>
          </div>

          <div className="grid grid-cols-2 sm:inline-flex bg-[#EFEDE6] p-1 rounded-xl gap-1">
            <button
              type="button"
              onClick={() => setViewMode('month')}
              className={`min-h-[40px] px-4 py-1.5 rounded-lg text-xs sm:text-sm font-semibold cursor-pointer transition-colors ${
                viewMode === 'month'
                  ? 'bg-[#FFFFFF] text-[#181A1F]'
                  : 'bg-transparent text-[#4E5563]'
              }`}
            >
              {t.calendar.viewMonth}
            </button>
            <button
              type="button"
              onClick={() => setViewMode('agenda')}
              className={`min-h-[40px] px-4 py-1.5 rounded-lg text-xs sm:text-sm font-semibold cursor-pointer transition-colors ${
                viewMode === 'agenda'
                  ? 'bg-[#FFFFFF] text-[#181A1F]'
                  : 'bg-transparent text-[#4E5563]'
              }`}
            >
              {t.calendar.viewAgenda}
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                { id: 'all', label: t.calendar.filterAll },
                { id: 'active', label: t.calendar.filterActive },
                { id: 'finished', label: t.calendar.filterFinished },
              ] as const
            ).map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setStatusFilter(f.id)}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer transition-colors ${
                  statusFilter === f.id
                    ? 'bg-[#1D3557] text-[#FFFFFF]'
                    : 'bg-[#EFEDE6] text-[#4E5563] hover:text-[#181A1F]'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-2 w-full sm:w-auto">
            <select
              value={groupFilter}
              onChange={(e) => setGroupFilter(e.target.value)}
              className="field-input py-2 px-3 text-xs sm:text-sm cursor-pointer sm:w-56"
            >
              <option value="all">{t.app.all}</option>
              {groups.map((g) => (
                <option key={g.id} value={g.id}>
                  {g.name} ({g.code})
                </option>
              ))}
            </select>
          </div>
        </div>
      </section>

      {/* MONTH CALENDAR VIEW */}
      {viewMode === 'month' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          <section className="lg:col-span-8 sheet rounded-2xl p-4 sm:p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="font-academic text-xl sm:text-2xl font-bold text-[#181A1F]">
                {monthNames[month] ?? ''} {year}
              </h2>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={goPrevMonth}
                  className="btn-secondary text-xs py-2 px-3"
                >
                  {t.calendar.prevMonth}
                </button>
                <button
                  type="button"
                  onClick={goToday}
                  className="btn-secondary text-xs py-2 px-3"
                >
                  {t.calendar.todayBtn}
                </button>
                <button
                  type="button"
                  onClick={goNextMonth}
                  className="btn-secondary text-xs py-2 px-3"
                >
                  {t.calendar.nextMonth}
                </button>
              </div>
            </div>

            <div className="grid grid-cols-7 gap-1.5 text-center">
              {weekdays.map((wd) => (
                <div
                  key={wd}
                  className="py-1.5 font-mono-tabular text-[11px] font-bold uppercase text-[#767D8A]"
                >
                  {wd}
                </div>
              ))}

              {monthCells.map((cell, idx) => {
                if (!cell.dateKey) {
                  return <div key={`empty-${idx}`} className="min-h-[54px] sm:min-h-[76px]" />;
                }
                const dayEvents = eventsByDate.get(cell.dateKey) ?? [];
                const isSelected = selectedDay === cell.dateKey;
                const isToday = todayKey === cell.dateKey;
                const activeCount = dayEvents.filter((e) => e.isActive).length;

                return (
                  <button
                    key={cell.dateKey}
                    type="button"
                    onClick={() => setSelectedDay(cell.dateKey!)}
                    className={`min-h-[54px] sm:min-h-[76px] rounded-xl p-1.5 sm:p-2 flex flex-col justify-between text-left cursor-pointer transition-colors ${
                      isSelected
                        ? 'bg-[#1D3557] text-[#FFFFFF]'
                        : isToday
                          ? 'bg-[#E7EEF6] text-[#1D3557]'
                          : 'bg-[#F2F0EA] text-[#181A1F] hover:bg-[#E5E2D9]'
                    }`}
                  >
                    <span className="font-mono-tabular text-xs font-bold">{cell.dayNum}</span>
                    {dayEvents.length > 0 && (
                      <div className="flex flex-wrap items-center gap-1">
                        <span
                          className={`font-mono-tabular text-[10px] font-bold px-1.5 py-0.5 rounded ${
                            isSelected
                              ? 'bg-white/20 text-white'
                              : activeCount > 0
                                ? 'bg-[#E5F2EC] text-[#1F6B48]'
                                : 'bg-[#FFFFFF] text-[#4E5563]'
                          }`}
                        >
                          {dayEvents.length}
                        </span>
                      </div>
                    )}
                  </button>
                );
              })}
            </div>
          </section>

          {/* Right Sidebar: Selected Day Events + Upcoming Deadlines */}
          <aside className="lg:col-span-4 space-y-5">
            <section className="sheet rounded-2xl p-5 space-y-3.5">
              <div className="flex items-center justify-between gap-2">
                <h3 className="font-academic text-lg font-semibold text-[#181A1F]">
                  {t.calendar.selectedDayHeading}
                </h3>
                <span className="font-mono-tabular text-xs font-semibold px-2.5 py-1 rounded-md bg-[#E7EEF6] text-[#1D3557]">
                  {selectedDay}
                </span>
              </div>

              {selectedDayEvents.length === 0 ? (
                <p className="text-xs sm:text-sm text-[#767D8A]">{t.calendar.selectedDayEmpty}</p>
              ) : (
                <div className="space-y-2.5">
                  {selectedDayEvents.map((ev) => (
                    <div key={ev.id} className="rounded-xl bg-[#F2F0EA] p-3.5 space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <span
                          className={`font-mono-tabular text-[10.5px] font-bold px-2 py-0.5 rounded ${
                            ev.kind === 'live'
                              ? 'bg-[#1D3557] text-[#FFFFFF]'
                              : 'bg-[#E7EEF6] text-[#1D3557]'
                          }`}
                        >
                          {ev.kind === 'live' ? t.calendar.typeLive : t.calendar.typeSession}
                        </span>
                        <span
                          className={`text-[11px] font-semibold px-2 py-0.5 rounded ${
                            ev.isActive
                              ? 'bg-[#E5F2EC] text-[#1F6B48]'
                              : 'bg-[#FFFFFF] text-[#767D8A]'
                          }`}
                        >
                          {ev.statusLabel}
                        </span>
                      </div>
                      <div className="text-sm font-semibold text-[#181A1F] leading-snug">
                        {ev.title}
                      </div>
                      <div className="text-xs text-[#4E5563]">{ev.subtitle}</div>
                      <div className="text-[11px] font-mono-tabular text-[#767D8A]">
                        {formatDateTime(ev.timestamp, locale)}
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          ev.kind === 'session' && ev.sessionId
                            ? onOpenMonitor(ev.sessionId)
                            : onOpenLive()
                        }
                        className="btn-secondary w-full text-xs py-2"
                      >
                        {t.app.open}
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </section>

            <section className="sheet rounded-2xl p-5 space-y-3">
              <h3 className="font-academic text-lg font-semibold text-[#181A1F]">
                {t.calendar.upcomingDeadlines}
              </h3>
              {upcomingDeadlines.length === 0 ? (
                <p className="text-xs sm:text-sm text-[#767D8A]">{t.calendar.noDeadlines}</p>
              ) : (
                <div className="space-y-2">
                  {upcomingDeadlines.map((s) => (
                    <button
                      key={s.id}
                      type="button"
                      onClick={() => onOpenMonitor(s.id)}
                      className="w-full text-left rounded-xl bg-[#F7EFE1] hover:bg-[#EFEDE6] p-3 space-y-1 cursor-pointer transition-colors"
                    >
                      <div className="text-sm font-semibold text-[#181A1F] truncate">{s.title}</div>
                      <div className="font-mono-tabular text-[11px] font-semibold text-[#9A6316]">
                        {t.calendar.closesLabel} {formatDateTime(s.closes_at!, locale)}
                      </div>
                    </button>
                  ))}
                </div>
              )}
            </section>
          </aside>
        </div>
      )}

      {/* AGENDA / SCHEDULE LIST VIEW */}
      {viewMode === 'agenda' && (
        <section className="sheet rounded-2xl p-5 sm:p-6 space-y-3">
          {filteredEvents.length === 0 ? (
            <div className="py-10 text-center text-sm text-[#767D8A]">{t.calendar.noEvents}</div>
          ) : (
            filteredEvents.map((ev) => (
              <div
                key={ev.id}
                className="rounded-xl bg-[#F2F0EA] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div className="space-y-1 min-w-0">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="font-mono-tabular text-xs font-bold px-2 py-0.5 rounded bg-[#FFFFFF] text-[#181A1F]">
                      {ev.dateKey}
                    </span>
                    <span
                      className={`font-mono-tabular text-[10.5px] font-bold px-2 py-0.5 rounded ${
                        ev.kind === 'live'
                          ? 'bg-[#1D3557] text-[#FFFFFF]'
                          : 'bg-[#E7EEF6] text-[#1D3557]'
                      }`}
                    >
                      {ev.kind === 'live' ? t.calendar.typeLive : t.calendar.typeSession}
                    </span>
                    <span
                      className={`text-[11px] font-semibold px-2 py-0.5 rounded ${
                        ev.isActive
                          ? 'bg-[#E5F2EC] text-[#1F6B48]'
                          : 'bg-[#FFFFFF] text-[#767D8A]'
                      }`}
                    >
                      {ev.statusLabel}
                    </span>
                  </div>
                  <div className="text-sm sm:text-base font-semibold text-[#181A1F] truncate">
                    {ev.title}
                  </div>
                  <div className="text-xs text-[#4E5563]">
                    {ev.subtitle} · {formatDateTime(ev.timestamp, locale)}
                    {ev.closesAt
                      ? ` · ${t.calendar.closesLabel} ${formatDateTime(ev.closesAt, locale)}`
                      : ''}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    ev.kind === 'session' && ev.sessionId
                      ? onOpenMonitor(ev.sessionId)
                      : onOpenLive()
                  }
                  className="btn-secondary text-xs py-2 px-4 shrink-0"
                >
                  {t.app.open}
                </button>
              </div>
            ))
          )}
        </section>
      )}
    </div>
  );
};
