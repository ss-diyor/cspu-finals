import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useI18n } from '../i18n';
import type { Group, LiveGameSummary, Quiz, QuizSession } from '../types/quiz';
import { quizService } from '../services/quizService';
import type { AdminNavSection } from '../pages/admin/AdminOverviewTab';

interface AdminCommandPaletteProps {
  open: boolean;
  onClose: () => void;
  onNavigateTab: (tab: AdminNavSection) => void;
  onSelectGroup: (group: Group) => void;
  onEditQuiz: (quizId: string) => void;
  onOpenMonitor: (sessionId: string) => void;
}

interface PaletteItem {
  id: string;
  groupLabel: string;
  title: string;
  subtitle?: string;
  badge?: string;
  searchText: string;
  onSelect: () => void;
}

export const AdminCommandPalette: React.FC<AdminCommandPaletteProps> = ({
  open,
  onClose,
  onNavigateTab,
  onSelectGroup,
  onEditQuiz,
  onOpenMonitor,
}) => {
  const { t } = useI18n();
  const [query, setQuery] = useState('');
  const [selectedIdx, setSelectedIdx] = useState(0);
  const [loading, setLoading] = useState(false);
  const [groups, setGroups] = useState<Group[]>([]);
  const [quizzes, setQuizzes] = useState<Quiz[]>([]);
  const [sessions, setSessions] = useState<QuizSession[]>([]);
  const [liveGames, setLiveGames] = useState<LiveGameSummary[]>([]);
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!open) return;
    setQuery('');
    setSelectedIdx(0);
    window.setTimeout(() => inputRef.current?.focus(), 20);

    let active = true;
    setLoading(true);
    void Promise.allSettled([
      quizService.listGroups(),
      quizService.listQuizzes(),
      quizService.listSessions(),
      quizService.listLiveGames(),
    ])
      .then(([gRes, qRes, sRes, lRes]) => {
        if (!active) return;
        if (gRes.status === 'fulfilled') setGroups(gRes.value);
        if (qRes.status === 'fulfilled') setQuizzes(qRes.value);
        if (sRes.status === 'fulfilled') setSessions(sRes.value);
        if (lRes.status === 'fulfilled') setLiveGames(lRes.value);
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [open]);

  const allItems = useMemo<PaletteItem[]>(() => {
    const list: PaletteItem[] = [];

    const tabs: Array<{ id: AdminNavSection; label: string }> = [
      { id: 'overview', label: t.admin.navOverview },
      { id: 'groups', label: t.admin.navGroups },
      { id: 'students', label: t.admin.navStudents },
      { id: 'quizzes', label: t.admin.navQuizzes },
      { id: 'sessions', label: t.admin.navSessions },
      { id: 'practice_stats', label: t.admin.navPracticeStats },
      { id: 'item_lab', label: t.admin.navItemLab },
      { id: 'certificates', label: t.admin.navCertificates },
      { id: 'calendar', label: t.admin.navCalendar },
      { id: 'live', label: t.admin.navLive },
      { id: 'classroom', label: t.admin.navClassroom },
      { id: 'appearance', label: t.admin.navAppearance },
      { id: 'messages', label: t.admin.navMessages },
      { id: 'security', label: t.admin.navSecurity },
    ];
    for (const tab of tabs) {
      list.push({
        id: `tab:${tab.id}`,
        groupLabel: t.adminPro.cmdGroupTabs,
        title: tab.label,
        badge: 'TAB',
        searchText: `${tab.label} ${tab.id}`.toLowerCase(),
        onSelect: () => {
          onNavigateTab(tab.id);
          onClose();
        },
      });
    }

    for (const g of groups) {
      list.push({
        id: `group:${g.id}`,
        groupLabel: t.adminPro.cmdGroupGroups,
        title: g.name,
        subtitle: g.subject || undefined,
        badge: g.code,
        searchText: `${g.name} ${g.code} ${g.subject}`.toLowerCase(),
        onSelect: () => {
          onSelectGroup(g);
          onClose();
        },
      });
    }

    for (const q of quizzes) {
      list.push({
        id: `quiz:${q.id}`,
        groupLabel: t.adminPro.cmdGroupQuizzes,
        title: q.title,
        subtitle: q.subject || undefined,
        badge: `${q.question_count ?? 0} ${t.adminPro.questionsUnit}`,
        searchText: `${q.title} ${q.subject} ${q.description}`.toLowerCase(),
        onSelect: () => {
          onEditQuiz(q.id);
          onClose();
        },
      });
    }

    for (const s of sessions) {
      list.push({
        id: `session:${s.id}`,
        groupLabel: t.adminPro.cmdGroupSessions,
        title: s.title,
        subtitle: `${s.group_name ?? ''} · ${t.status[s.status]}`.trim(),
        badge: t.modes[s.mode],
        searchText: `${s.title} ${s.group_name ?? ''} ${s.status}`.toLowerCase(),
        onSelect: () => {
          onOpenMonitor(s.id);
          onClose();
        },
      });
    }

    for (const l of liveGames) {
      list.push({
        id: `live:${l.id}`,
        groupLabel: t.adminPro.cmdGroupLive,
        title: l.title,
        subtitle: `${l.player_count} ${t.adminPro.playersUnit}`,
        badge: `PIN ${l.pin}`,
        searchText: `${l.title} ${l.pin} live arena`.toLowerCase(),
        onSelect: () => {
          onNavigateTab('live');
          onClose();
        },
      });
    }

    return list;
  }, [
    groups,
    quizzes,
    sessions,
    liveGames,
    t,
    onNavigateTab,
    onSelectGroup,
    onEditQuiz,
    onOpenMonitor,
    onClose,
  ]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return allItems.slice(0, 14);
    return allItems.filter((item) => item.searchText.includes(q)).slice(0, 20);
  }, [allItems, query]);

  useEffect(() => {
    setSelectedIdx(0);
  }, [query]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        setSelectedIdx((i) => (filtered.length > 0 ? (i + 1) % filtered.length : 0));
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        setSelectedIdx((i) =>
          filtered.length > 0 ? (i - 1 + filtered.length) % filtered.length : 0
        );
      } else if (e.key === 'Enter' && filtered[selectedIdx]) {
        e.preventDefault();
        filtered[selectedIdx].onSelect();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, filtered, selectedIdx, onClose]);

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={t.adminPro.cmdTriggerLabel}
      onClick={onClose}
      className="no-print fixed inset-0 z-50 bg-[#181A1F]/45 flex items-start justify-center px-3.5 pt-14 sm:pt-24 pb-8"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="sheet-elevated w-full max-w-xl rounded-2xl overflow-hidden flex flex-col max-h-[75vh]"
      >
        <div className="p-3.5 sm:p-4 bg-[#F6F5F0] flex items-center gap-2.5">
          <svg
            viewBox="0 0 24 24"
            className="w-4 h-4 text-[#767D8A] shrink-0"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            aria-hidden="true"
          >
            <circle cx="11" cy="11" r="7" />
            <path d="m20 20-3.5-3.5" />
          </svg>
          <input
            ref={inputRef}
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={t.adminPro.cmdPlaceholder}
            className="w-full bg-transparent text-sm sm:text-base text-[#181A1F] placeholder:text-[#767D8A]"
          />
          <button
            type="button"
            onClick={onClose}
            className="btn-ghost text-xs py-1 px-2 shrink-0"
          >
            Esc
          </button>
        </div>

        <div className="overflow-y-auto p-2.5 space-y-1 flex-1">
          {loading && allItems.length <= 7 ? (
            <div className="py-6 text-center text-xs text-[#767D8A]">{t.app.loading}</div>
          ) : filtered.length === 0 ? (
            <div className="py-8 text-center text-sm text-[#767D8A]">{t.adminPro.cmdEmpty}</div>
          ) : (
            filtered.map((item, idx) => (
              <button
                key={item.id}
                type="button"
                onMouseEnter={() => setSelectedIdx(idx)}
                onClick={item.onSelect}
                className={`w-full text-left rounded-xl px-3.5 py-2.5 min-h-[46px] flex items-center justify-between gap-3 cursor-pointer transition-colors ${
                  idx === selectedIdx
                    ? 'bg-[#E7EEF6] text-[#1D3557]'
                    : 'bg-transparent text-[#181A1F] hover:bg-[#F2F0EA]'
                }`}
              >
                <div className="min-w-0">
                  <div className="text-sm font-semibold truncate">{item.title}</div>
                  <div className="text-[11.5px] text-[#767D8A] truncate">
                    {item.groupLabel}
                    {item.subtitle ? ` · ${item.subtitle}` : ''}
                  </div>
                </div>
                {item.badge && (
                  <span className="font-mono-tabular text-[11px] font-semibold px-2 py-0.5 rounded bg-[#FFFFFF] text-[#1D3557] shrink-0">
                    {item.badge}
                  </span>
                )}
              </button>
            ))
          )}
        </div>

        <div className="px-4 py-2.5 bg-[#F6F5F0] flex items-center justify-between text-[11px] font-mono-tabular text-[#767D8A]">
          <span>{t.adminPro.cmdHintNav}</span>
          <span>CSPU Finals Admin</span>
        </div>
      </div>
    </div>
  );
};
