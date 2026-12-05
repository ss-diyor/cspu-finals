import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useI18n } from '../../i18n';
import type {
  CalendarReminder,
  Group,
  LiveGameSummary,
  QuizSession,
  ReminderColor,
} from '../../types/quiz';
import { quizService } from '../../services/quizService';
import { formatDateTime } from '../../lib/format';
import { BrandLoader } from '../../components/BrandLoader';
import { LiquidSegmentedControl } from '../../components/LiquidSegmentedControl';
import {
  PinnedStickyNote,
  REMINDER_COLORS,
  STICKY_PALETTES,
} from '../../components/PinnedStickyNote';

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

type AgendaRow =
  | { kind: 'event'; sortKey: string; event: CalendarEvent }
  | { kind: 'reminder'; sortKey: string; reminder: CalendarReminder };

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
  const [reminders, setReminders] = useState<CalendarReminder[]>([]);
  const [loading, setLoading] = useState(true);

  const now = new Date();
  const [viewMode, setViewMode] = useState<'month' | 'agenda'>('month');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'finished'>('all');
  const [groupFilter, setGroupFilter] = useState<string>('all');
  const [year, setYear] = useState(now.getFullYear());
  const [month, setMonth] = useState(now.getMonth()); // 0..11
  const [selectedDay, setSelectedDay] = useState<string>(toLocalDateKey(now.toISOString()));
  const [boardFilter, setBoardFilter] = useState<'active' | 'all'>('all');

  // Add Reminder Modal state
  const [composerOpen, setComposerOpen] = useState(false);
  const [formDate, setFormDate] = useState<string>(toLocalDateKey(now.toISOString()));
  const [formTime, setFormTime] = useState<string>('');
  const [formTitle, setFormTitle] = useState<string>('');
  const [formNote, setFormNote] = useState<string>('');
  const [formColor, setFormColor] = useState<ReminderColor>('yellow');
  const [savingReminder, setSavingReminder] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [sRes, lRes, gRes, rRes] = await Promise.allSettled([
        quizService.listSessions(),
        quizService.listLiveGames(),
        quizService.listGroups(),
        quizService.listCalendarReminders(),
      ]);
      if (sRes.status === 'fulfilled') setSessions(sRes.value);
      if (lRes.status === 'fulfilled') setLiveGames(lRes.value);
      if (gRes.status === 'fulfilled') setGroups(gRes.value);
      if (rRes.status === 'fulfilled') setReminders(rRes.value);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    if (!composerOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setComposerOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [composerOpen]);

  const weekdays = useMemo(() => t.calendar.weekdaysCsv.split(','), [t.calendar.weekdaysCsv]);
  const monthNames = useMemo(() => t.calendar.monthsCsv.split(','), [t.calendar.monthsCsv]);

  const reminderColorNames = useMemo<Record<ReminderColor, string>>(
    () => ({
      yellow: t.calendar.remColorYellow,
      mint: t.calendar.remColorMint,
      sky: t.calendar.remColorSky,
      rose: t.calendar.remColorRose,
    }),
    [t.calendar],
  );

  const stickyLabels = useMemo(
    () => ({
      doneLabel: t.calendar.remDoneLabel,
      markDone: t.calendar.remMarkDone,
      reopen: t.calendar.remReopen,
      deleteLabel: t.app.delete,
      colorNames: reminderColorNames,
    }),
    [t.calendar, t.app.delete, reminderColorNames],
  );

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

  const filteredReminders = useMemo(() => {
    return reminders.filter((rem) => {
      if (statusFilter === 'active' && rem.is_done) return false;
      if (statusFilter === 'finished' && !rem.is_done) return false;
      return true;
    });
  }, [reminders, statusFilter]);

  const eventsByDate = useMemo(() => {
    const map = new Map<string, CalendarEvent[]>();
    for (const ev of filteredEvents) {
      const arr = map.get(ev.dateKey) ?? [];
      arr.push(ev);
      map.set(ev.dateKey, arr);
    }
    return map;
  }, [filteredEvents]);

  const remindersByDate = useMemo(() => {
    const map = new Map<string, CalendarReminder[]>();
    for (const rem of filteredReminders) {
      const arr = map.get(rem.date_key) ?? [];
      arr.push(rem);
      map.set(rem.date_key, arr);
    }
    return map;
  }, [filteredReminders]);

  const boardReminders = useMemo(() => {
    const list = boardFilter === 'active' ? reminders.filter((r) => !r.is_done) : reminders;
    return [...list].sort((a, b) => {
      if (a.is_done !== b.is_done) return a.is_done ? 1 : -1;
      const dateCmp = a.date_key.localeCompare(b.date_key);
      if (dateCmp !== 0) return dateCmp;
      return (a.time_label ?? '').localeCompare(b.time_label ?? '');
    });
  }, [reminders, boardFilter]);

  const agendaRows = useMemo<AgendaRow[]>(() => {
    const rows: AgendaRow[] = filteredEvents.map((ev) => ({
      kind: 'event',
      sortKey: `${ev.dateKey}T${ev.timestamp.slice(11, 19) || '00:00:00'}`,
      event: ev,
    }));
    if (groupFilter === 'all') {
      for (const rem of filteredReminders) {
        rows.push({
          kind: 'reminder',
          sortKey: `${rem.date_key}T${rem.time_label ? `${rem.time_label}:00` : '23:59:59'}`,
          reminder: rem,
        });
      }
    }
    return rows.sort((a, b) => b.sortKey.localeCompare(a.sortKey));
  }, [filteredEvents, filteredReminders, groupFilter]);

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
  const selectedDayReminders = remindersByDate.get(selectedDay) ?? [];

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

  const jumpToDate = (dateKey: string) => {
    const parts = dateKey.split('-').map(Number);
    if (parts.length === 3 && !Number.isNaN(parts[0]) && !Number.isNaN(parts[1])) {
      setYear(parts[0]);
      setMonth(parts[1] - 1);
      setSelectedDay(dateKey);
      setViewMode('month');
    }
  };

  const openComposer = (dateKey?: string) => {
    setFormDate(dateKey || selectedDay || todayKey);
    setFormTime('');
    setFormTitle('');
    setFormNote('');
    setComposerOpen(true);
  };

  const handleCreateReminder = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanTitle = formTitle.trim();
    if (!cleanTitle || !formDate) return;
    setSavingReminder(true);
    try {
      const created = await quizService.createCalendarReminder({
        date_key: formDate,
        time_label: formTime.trim() || null,
        title: cleanTitle,
        note: formNote.trim() || null,
        color: formColor,
      });
      setReminders((prev) => [...prev, created]);
      setComposerOpen(false);
      jumpToDate(created.date_key);
    } finally {
      setSavingReminder(false);
    }
  };

  const handleToggleDone = async (rem: CalendarReminder) => {
    const nextDone = !rem.is_done;
    setReminders((prev) =>
      prev.map((item) => (item.id === rem.id ? { ...item, is_done: nextDone } : item)),
    );
    try {
      await quizService.updateCalendarReminder(rem.id, { is_done: nextDone });
    } catch {
      setReminders((prev) =>
        prev.map((item) => (item.id === rem.id ? { ...item, is_done: rem.is_done } : item)),
      );
    }
  };

  const handleChangeColor = async (rem: CalendarReminder, color: ReminderColor) => {
    setReminders((prev) =>
      prev.map((item) => (item.id === rem.id ? { ...item, color } : item)),
    );
    try {
      await quizService.updateCalendarReminder(rem.id, { color });
    } catch {
      setReminders((prev) =>
        prev.map((item) => (item.id === rem.id ? { ...item, color: rem.color } : item)),
      );
    }
  };

  const handleDeleteReminder = async (rem: CalendarReminder) => {
    setReminders((prev) => prev.filter((item) => item.id !== rem.id));
    try {
      await quizService.deleteCalendarReminder(rem.id);
    } catch {
      setReminders((prev) => [...prev, rem]);
    }
  };

  const previewReminder = useMemo<CalendarReminder>(
    () => ({
      id: 'preview-sticky',
      date_key: formDate || todayKey,
      time_label: formTime.trim() || null,
      title: formTitle.trim() || t.calendar.remPreviewTitleFallback,
      note: formNote.trim() || null,
      color: formColor,
      is_done: false,
      created_at: new Date().toISOString(),
    }),
    [formDate, formTime, formTitle, formNote, formColor, todayKey, t.calendar.remPreviewTitleFallback],
  );

  if (loading) {
    return (
      <div className="sheet rounded-2xl p-12">
        <BrandLoader size="md" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header + View Switcher + Add Reminder CTA + Filters */}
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

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={() => openComposer(selectedDay)}
              className="btn-primary text-xs sm:text-sm py-2.5 px-4"
            >
              <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.3" strokeLinecap="round" strokeLinejoin="round">
                <path d="M12 17v5" />
                <path d="M9 10.76a2 2 0 0 1-1.11 1.79l-1.78.9A2 2 0 0 0 5 15.24V16a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-.76a2 2 0 0 0-1.11-1.79l-1.78-.9A2 2 0 0 1 15 10.76V7a1 1 0 0 1 1-1 2 2 0 0 0 0-4H8a2 2 0 0 0 0 4 1 1 0 0 1 1 1z" />
              </svg>
              <span>{t.calendar.addReminderBtn}</span>
            </button>

            <LiquidSegmentedControl
              value={viewMode}
              onChange={setViewMode}
              options={[
                { value: 'month', label: t.calendar.viewMonth },
                { value: 'agenda', label: t.calendar.viewAgenda },
              ]}
              className="grid grid-cols-2 sm:inline-flex gap-1"
              itemClassName="min-h-[40px] px-4 py-1.5 text-xs sm:text-sm font-semibold"
            />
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
                className={`px-3.5 py-1.5 text-xs font-semibold cursor-pointer ${
                  statusFilter === f.id ? 'lg-chip-active' : 'lg-chip'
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
        <>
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
                    return <div key={`empty-${idx}`} className="min-h-[60px] sm:min-h-[86px]" />;
                  }
                  const dayEvents = eventsByDate.get(cell.dateKey) ?? [];
                  const dayReminders = remindersByDate.get(cell.dateKey) ?? [];
                  const isSelected = selectedDay === cell.dateKey;
                  const isToday = todayKey === cell.dateKey;
                  const activeCount = dayEvents.filter((e) => e.isActive).length;

                  return (
                    <button
                      key={cell.dateKey}
                      type="button"
                      onClick={() => setSelectedDay(cell.dateKey!)}
                      className={`min-h-[60px] sm:min-h-[86px] rounded-xl p-1.5 sm:p-2 flex flex-col justify-between text-left cursor-pointer transition-colors ${
                        isSelected
                          ? 'bg-[#1D3557] text-[#FFFFFF]'
                          : isToday
                            ? 'bg-[#E7EEF6] text-[#1D3557]'
                            : 'bg-[#F2F0EA] text-[#181A1F] hover:bg-[#E5E2D9]'
                      }`}
                    >
                      <div className="w-full flex items-start justify-between gap-1">
                        <span className="font-mono-tabular text-xs font-bold">{cell.dayNum}</span>

                        {/* Miniature colored pinned sticky-note icons for reminders on this date */}
                        {dayReminders.length > 0 && (
                          <div className="flex items-center gap-0.5 flex-wrap justify-end">
                            {dayReminders.slice(0, 3).map((rem) => {
                              const pal = STICKY_PALETTES[rem.color] ?? STICKY_PALETTES.yellow;
                              return (
                                <span
                                  key={rem.id}
                                  title={rem.title}
                                  className={`sticky-mini-note relative w-3.5 h-3.5 sm:w-4 sm:h-4 inline-flex items-start justify-center ${
                                    rem.is_done ? 'opacity-55' : ''
                                  }`}
                                  style={{ backgroundColor: pal.paper }}
                                >
                                  <span
                                    className="w-1.5 h-1.5 rounded-full -mt-0.5"
                                    style={{ backgroundColor: pal.pinMain }}
                                  />
                                </span>
                              );
                            })}
                            {dayReminders.length > 3 && (
                              <span
                                className={`font-mono-tabular text-[9px] font-bold leading-none ${
                                  isSelected ? 'text-white/85' : 'text-[#4E5563]'
                                }`}
                              >
                                +{dayReminders.length - 3}
                              </span>
                            )}
                          </div>
                        )}
                      </div>

                      <div className="w-full space-y-1">
                        {/* Compact desktop sticky snippet for first reminder */}
                        {dayReminders.length > 0 && (
                          <div
                            className="hidden sm:block text-[10px] font-semibold px-1.5 py-0.5 rounded truncate"
                            style={{
                              backgroundColor: STICKY_PALETTES[dayReminders[0].color].paper,
                              color: STICKY_PALETTES[dayReminders[0].color].ink,
                            }}
                          >
                            {dayReminders[0].title}
                          </div>
                        )}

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
                      </div>
                    </button>
                  );
                })}
              </div>
            </section>

            {/* Right Sidebar: Selected Day Pinned Stickers + Events + Upcoming Deadlines */}
            <aside className="lg:col-span-4 space-y-5">
              <section className="sheet rounded-2xl p-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="space-y-0.5">
                    <h3 className="font-academic text-lg font-semibold text-[#181A1F]">
                      {t.calendar.selectedDayHeading}
                    </h3>
                    <span className="inline-block font-mono-tabular text-xs font-semibold px-2 py-0.5 rounded-md bg-[#E7EEF6] text-[#1D3557]">
                      {selectedDay}
                    </span>
                  </div>

                  <button
                    type="button"
                    onClick={() => openComposer(selectedDay)}
                    className="btn-secondary text-xs py-1.5 px-3"
                  >
                    + {t.calendar.remTypeTag}
                  </button>
                </div>

                {/* Pinned Sticky Notes for Selected Day */}
                {selectedDayReminders.length > 0 && (
                  <div className="space-y-6 pt-3">
                    <div className="text-[11px] font-mono-tabular font-bold uppercase tracking-wider text-[#767D8A]">
                      {t.calendar.remindersHeading} ({selectedDayReminders.length})
                    </div>
                    <div className="space-y-7 pt-1">
                      {selectedDayReminders.map((rem) => (
                        <PinnedStickyNote
                          key={rem.id}
                          reminder={rem}
                          compact
                          labels={stickyLabels}
                          onToggleDone={handleToggleDone}
                          onChangeColor={handleChangeColor}
                          onDelete={handleDeleteReminder}
                        />
                      ))}
                    </div>
                  </div>
                )}

                {/* Scheduled Exams & Live Games for Selected Day */}
                {selectedDayEvents.length > 0 ? (
                  <div className="space-y-2.5 pt-1">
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
                ) : selectedDayReminders.length === 0 ? (
                  <p className="text-xs sm:text-sm text-[#767D8A]">{t.calendar.selectedDayEmpty}</p>
                ) : null}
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
                        <div className="text-sm font-semibold text-[#181A1F] truncate">
                          {s.title}
                        </div>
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

          {/* PINNED STICKY-NOTE WALL / BOARD */}
          <section className="sheet rounded-2xl p-5 sm:p-7 space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2.5">
                  <h2 className="font-academic text-xl sm:text-2xl font-bold text-[#181A1F]">
                    {t.calendar.remindersBoardTitle}
                  </h2>
                  <span className="font-mono-tabular text-xs font-bold px-2.5 py-0.5 rounded-full bg-[#EFEDE6] text-[#4E5563]">
                    {t.calendar.remCountBadge.replace('{count}', String(reminders.length))}
                  </span>
                </div>
                <p className="text-xs sm:text-sm text-[#4E5563] max-w-2xl">
                  {t.calendar.remindersBoardLead}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => setBoardFilter('all')}
                  className={`px-3 py-1.5 text-xs font-semibold cursor-pointer ${
                    boardFilter === 'all' ? 'lg-chip-active' : 'lg-chip'
                  }`}
                >
                  {t.calendar.remFilterAll}
                </button>
                <button
                  type="button"
                  onClick={() => setBoardFilter('active')}
                  className={`px-3 py-1.5 text-xs font-semibold cursor-pointer ${
                    boardFilter === 'active' ? 'lg-chip-active' : 'lg-chip'
                  }`}
                >
                  {t.calendar.remFilterActive}
                </button>
                <button
                  type="button"
                  onClick={() => openComposer(selectedDay)}
                  className="btn-secondary text-xs py-1.5 px-3.5"
                >
                  + {t.calendar.addReminderBtn}
                </button>
              </div>
            </div>

            {boardReminders.length === 0 ? (
              <div className="rounded-2xl bg-[#F2F0EA] py-10 px-6 text-center space-y-3">
                <p className="text-xs sm:text-sm text-[#767D8A] max-w-md mx-auto">
                  {t.calendar.remindersBoardEmpty}
                </p>
                <button
                  type="button"
                  onClick={() => openComposer(selectedDay)}
                  className="btn-primary text-xs py-2 px-4"
                >
                  {t.calendar.addReminderBtn}
                </button>
              </div>
            ) : (
              <div className="rounded-2xl bg-[#F2F0EA] p-5 sm:p-7 pt-9 sm:pt-10">
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-x-6 gap-y-10">
                  {boardReminders.map((rem) => (
                    <PinnedStickyNote
                      key={rem.id}
                      reminder={rem}
                      labels={stickyLabels}
                      onToggleDone={handleToggleDone}
                      onChangeColor={handleChangeColor}
                      onDelete={handleDeleteReminder}
                      onSelectDate={jumpToDate}
                    />
                  ))}
                </div>
              </div>
            )}
          </section>
        </>
      )}

      {/* AGENDA / SCHEDULE LIST VIEW */}
      {viewMode === 'agenda' && (
        <section className="sheet rounded-2xl p-5 sm:p-6 space-y-3">
          {agendaRows.length === 0 ? (
            <div className="py-10 text-center text-sm text-[#767D8A]">{t.calendar.noEvents}</div>
          ) : (
            agendaRows.map((row) => {
              if (row.kind === 'reminder') {
                const rem = row.reminder;
                const pal = STICKY_PALETTES[rem.color] ?? STICKY_PALETTES.yellow;
                return (
                  <div
                    key={`rem-${rem.id}`}
                    className={`rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                      rem.is_done ? 'opacity-70' : ''
                    }`}
                    style={{ backgroundColor: pal.paper, color: pal.ink }}
                  >
                    <div className="space-y-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span
                          className="w-2.5 h-2.5 rounded-full shrink-0"
                          style={{ backgroundColor: pal.pinMain }}
                        />
                        <button
                          type="button"
                          onClick={() => jumpToDate(rem.date_key)}
                          className="font-mono-tabular text-xs font-bold px-2 py-0.5 rounded cursor-pointer"
                          style={{ backgroundColor: pal.pillBg, color: pal.ink }}
                        >
                          {rem.date_key}
                        </button>
                        {rem.time_label && (
                          <span
                            className="font-mono-tabular text-xs font-semibold px-2 py-0.5 rounded"
                            style={{ backgroundColor: pal.pillBg, color: pal.muted }}
                          >
                            {rem.time_label}
                          </span>
                        )}
                        <span
                          className="font-mono-tabular text-[10.5px] font-bold px-2 py-0.5 rounded"
                          style={{ backgroundColor: pal.pillBg, color: pal.ink }}
                        >
                          {t.calendar.remTypeTag}
                        </span>
                      </div>
                      <div
                        className={`text-sm sm:text-base font-bold leading-snug ${
                          rem.is_done ? 'line-through' : ''
                        }`}
                      >
                        {rem.title}
                      </div>
                      {rem.note && (
                        <div className="text-xs leading-relaxed" style={{ color: pal.muted }}>
                          {rem.note}
                        </div>
                      )}
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => void handleToggleDone(rem)}
                        className="text-xs font-bold py-2 px-3 rounded-lg cursor-pointer transition-opacity hover:opacity-80"
                        style={{ backgroundColor: pal.pillBg, color: pal.ink }}
                      >
                        {rem.is_done ? t.calendar.remReopen : t.calendar.remMarkDone}
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleDeleteReminder(rem)}
                        className="text-xs font-bold py-2 px-3 rounded-lg cursor-pointer transition-opacity hover:opacity-80"
                        style={{ backgroundColor: pal.pillBg, color: pal.ink }}
                      >
                        {t.app.delete}
                      </button>
                    </div>
                  </div>
                );
              }

              const ev = row.event;
              return (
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
              );
            })
          )}
        </section>
      )}

      {/* ADD PINNED STICKY-NOTE REMINDER MODAL */}
      {composerOpen && (
        <div
          className="fixed inset-0 z-50 bg-[#181A1F]/45 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto"
          onClick={() => setComposerOpen(false)}
          role="dialog"
          aria-modal="true"
          aria-label={t.calendar.remModalTitle}
        >
          <div
            className="sheet rounded-2xl w-full max-w-2xl p-5 sm:p-7 space-y-5 my-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-3">
              <h2 className="font-academic text-xl sm:text-2xl font-bold text-[#181A1F]">
                {t.calendar.remModalTitle}
              </h2>
              <button
                type="button"
                onClick={() => setComposerOpen(false)}
                className="btn-ghost text-xs py-1.5 px-2.5"
                aria-label={t.app.close}
              >
                {t.app.close}
              </button>
            </div>

            <form onSubmit={handleCreateReminder} className="grid grid-cols-1 md:grid-cols-12 gap-6 items-start">
              <div className="md:col-span-7 space-y-4">
                <div className="space-y-1.5">
                  <label className="block text-xs font-semibold text-[#4E5563]">
                    {t.calendar.remTitleLabel}
                  </label>
                  <input
                    type="text"
                    required
                    autoFocus
                    maxLength={140}
                    value={formTitle}
                    onChange={(e) => setFormTitle(e.target.value)}
                    placeholder={t.calendar.remTitlePlaceholder}
                    className="field-input w-full text-sm"
                  />
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1.5">
                    <label className="block text-xs font-semibold text-[#4E5563]">
                      {t.calendar.remDateLabel}
                    </label>
                    <input
                      type="date"
                      required
                      value={formDate}
                      onChange={(e) => setFormDate(e.target.value)}
                      className="field-input w-full text-sm font-mono-tabular"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label className="block text-xs font-semibold text-[#4E5563]">
                      {t.calendar.remTimeLabel}
                    </label>
                    <input
                      type="time"
                      value={formTime}
                      onChange={(e) => setFormTime(e.target.value)}
                      placeholder={t.calendar.remTimePlaceholder}
                      className="field-input w-full text-sm font-mono-tabular"
                    />
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label className="block text-xs font-semibold text-[#4E5563]">
                    {t.calendar.remNoteLabel}
                  </label>
                  <textarea
                    rows={3}
                    maxLength={400}
                    value={formNote}
                    onChange={(e) => setFormNote(e.target.value)}
                    placeholder={t.calendar.remNotePlaceholder}
                    className="field-input w-full text-sm resize-none"
                  />
                </div>

                {/* 4-Color Sticker Selector */}
                <div className="space-y-2">
                  <div className="text-xs font-semibold text-[#4E5563]">
                    {t.calendar.remColorLabel}
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                    {REMINDER_COLORS.map((colorKey) => {
                      const pal = STICKY_PALETTES[colorKey];
                      const active = formColor === colorKey;
                      return (
                        <button
                          key={colorKey}
                          type="button"
                          onClick={() => setFormColor(colorKey)}
                          className="rounded-xl p-2.5 flex items-center gap-2 cursor-pointer transition-transform active:scale-95"
                          style={{
                            backgroundColor: pal.paper,
                            color: pal.ink,
                            boxShadow: active
                              ? '0 0 0 2.5px var(--bg-sheet), 0 0 0 4.5px var(--accent), 0 6px 14px rgba(24,26,31,0.16)'
                              : 'inset 0 1px 0 rgba(255,255,255,0.45), 0 2px 6px rgba(24,26,31,0.1)',
                          }}
                        >
                          <span
                            className="w-3 h-3 rounded-full shrink-0"
                            style={{ backgroundColor: pal.pinMain }}
                          />
                          <span className="text-xs font-bold truncate">
                            {reminderColorNames[colorKey]}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="flex items-center justify-end gap-2.5 pt-2">
                  <button
                    type="button"
                    onClick={() => setComposerOpen(false)}
                    className="btn-secondary text-xs sm:text-sm py-2.5 px-4"
                  >
                    {t.app.cancel}
                  </button>
                  <button
                    type="submit"
                    disabled={savingReminder || !formTitle.trim()}
                    className="btn-primary text-xs sm:text-sm py-2.5 px-5"
                  >
                    {savingReminder ? t.calendar.remSavingBtn : t.calendar.remSaveBtn}
                  </button>
                </div>
              </div>

              {/* Live 2.5D Pinned Sticker Preview */}
              <div className="md:col-span-5 space-y-2.5">
                <div className="text-[11px] font-mono-tabular font-bold uppercase tracking-wider text-[#767D8A]">
                  {t.calendar.remPreviewLabel}
                </div>
                <div className="rounded-2xl bg-[#F2F0EA] px-5 pt-10 pb-7">
                  <PinnedStickyNote
                    reminder={previewReminder}
                    previewOnly
                    labels={stickyLabels}
                  />
                </div>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
