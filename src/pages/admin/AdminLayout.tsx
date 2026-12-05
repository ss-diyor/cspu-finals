import React, { useEffect, useState } from 'react';
import { useI18n } from '../../i18n';
import type { AdminUser, Group } from '../../types/quiz';
import { quizService } from '../../services/quizService';
import { AdminOverviewTab, type AdminNavSection } from './AdminOverviewTab';
import { GroupsTab } from './GroupsTab';
import { GroupDetailView } from './GroupDetailView';
import { QuizzesTab } from './QuizzesTab';
import { QuizEditorView } from './QuizEditorView';
import { SessionsTab } from './SessionsTab';
import { SessionMonitorView } from './SessionMonitorView';
import { ExamCalendarTab } from './ExamCalendarTab';
import { LiveArenaTab } from './LiveArenaTab';
import { ClassroomToolsTab } from './ClassroomToolsTab';
import { AdminSecurityTab } from './AdminSecurityTab';
import { MessagesTab } from './MessagesTab';
import { AdminCommandPalette } from '../../components/AdminCommandPalette';

type AdminView =
  | { tab: 'overview' }
  | { tab: 'groups' }
  | { tab: 'group_detail'; group: Group }
  | { tab: 'quizzes' }
  | { tab: 'quiz_editor'; quizId: string }
  | { tab: 'sessions' }
  | { tab: 'session_monitor'; sessionId: string; returnGroup?: Group }
  | { tab: 'calendar' }
  | { tab: 'live' }
  | { tab: 'classroom' }
  | { tab: 'messages' }
  | { tab: 'security' };

interface AdminLayoutProps {
  adminUser: AdminUser;
  onSignedOut: () => void;
}

export const AdminLayout: React.FC<AdminLayoutProps> = ({ adminUser, onSignedOut }) => {
  const { t } = useI18n();
  const [view, setView] = useState<AdminView>({ tab: 'overview' });
  const [unreadMessages, setUnreadMessages] = useState(0);
  const [paletteOpen, setPaletteOpen] = useState(false);

  useEffect(() => {
    let active = true;
    void quizService
      .listContactMessages()
      .then((list) => {
        if (active) {
          setUnreadMessages(list.filter((m) => m.status === 'new').length);
        }
      })
      .catch(() => {
        // Non-blocking if migration_019 is not yet run
      });
    return () => {
      active = false;
    };
  }, []);

  // Global Ctrl+K / Cmd+K Command Palette shortcut
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setPaletteOpen((prev) => !prev);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const activeNav: AdminNavSection =
    view.tab === 'overview'
      ? 'overview'
      : view.tab === 'groups' || view.tab === 'group_detail'
        ? 'groups'
        : view.tab === 'quizzes' || view.tab === 'quiz_editor'
          ? 'quizzes'
          : view.tab === 'calendar'
            ? 'calendar'
            : view.tab === 'live'
              ? 'live'
              : view.tab === 'classroom'
                ? 'classroom'
                : view.tab === 'messages'
                  ? 'messages'
                  : view.tab === 'security'
                    ? 'security'
                    : 'sessions';

  const navItems: Array<{ id: AdminNavSection; label: string; badge?: number }> = [
    { id: 'overview', label: t.admin.navOverview },
    { id: 'groups', label: t.admin.navGroups },
    { id: 'quizzes', label: t.admin.navQuizzes },
    { id: 'sessions', label: t.admin.navSessions },
    { id: 'calendar', label: t.admin.navCalendar },
    { id: 'live', label: t.admin.navLive },
    { id: 'classroom', label: t.admin.navClassroom },
    { id: 'messages', label: t.admin.navMessages, badge: unreadMessages },
    { id: 'security', label: t.admin.navSecurity },
  ];

  const handleNavigateTab = (tab: AdminNavSection) => {
    setView({ tab });
  };

  return (
    <main className="max-w-7xl mx-auto px-3.5 sm:px-6 lg:px-8 pb-16 space-y-5 sm:space-y-6">
      {/* Mobile-First Swipeable Admin Navigation + Quick Command Trigger */}
      <div className="no-print flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
        <nav className="flex items-center overflow-x-auto no-scrollbar bg-[#EFEDE6] p-1 rounded-xl gap-1 w-full sm:w-auto">
          {navItems.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => handleNavigateTab(item.id)}
              className={`shrink-0 min-h-[40px] sm:min-h-0 inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs sm:text-sm font-medium cursor-pointer transition-colors ${
                activeNav === item.id
                  ? 'bg-[#FFFFFF] text-[#181A1F]'
                  : 'bg-transparent text-[#4E5563] hover:text-[#181A1F]'
              }`}
            >
              <span>{item.label}</span>
              {item.badge !== undefined && item.badge > 0 && (
                <span className="font-mono-tabular text-[11px] font-bold px-1.5 py-0.5 rounded-full bg-[#1D3557] text-[#FFFFFF] leading-none">
                  {item.badge}
                </span>
              )}
            </button>
          ))}
        </nav>

        <button
          type="button"
          onClick={() => setPaletteOpen(true)}
          className="inline-flex items-center justify-between sm:justify-center gap-2.5 min-h-[42px] px-3.5 py-2 rounded-xl bg-[#EFEDE6] hover:bg-[#E5E2D9] text-xs font-semibold text-[#4E5563] hover:text-[#181A1F] cursor-pointer transition-colors shrink-0"
        >
          <span className="inline-flex items-center gap-2">
            <svg
              viewBox="0 0 24 24"
              className="w-3.5 h-3.5 shrink-0"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              aria-hidden="true"
            >
              <circle cx="11" cy="11" r="7" />
              <path d="m20 20-3.5-3.5" />
            </svg>
            <span>{t.adminPro.cmdTriggerLabel}</span>
          </span>
          <span className="font-mono-tabular text-[10.5px] px-1.5 py-0.5 rounded bg-[#FFFFFF] text-[#767D8A]">
            Ctrl+K
          </span>
        </button>
      </div>

      {view.tab === 'overview' && (
        <AdminOverviewTab
          onNavigateTab={handleNavigateTab}
          onSelectGroup={(group) => setView({ tab: 'group_detail', group })}
          onEditQuiz={(quizId) => setView({ tab: 'quiz_editor', quizId })}
          onOpenMonitor={(sessionId) => setView({ tab: 'session_monitor', sessionId })}
          onOpenCommandPalette={() => setPaletteOpen(true)}
        />
      )}

      {view.tab === 'groups' && (
        <GroupsTab onSelectGroup={(group) => setView({ tab: 'group_detail', group })} />
      )}

      {view.tab === 'group_detail' && (
        <GroupDetailView
          group={view.group}
          onBack={() => setView({ tab: 'groups' })}
          onOpenMonitor={(sessionId) =>
            setView({ tab: 'session_monitor', sessionId, returnGroup: view.group })
          }
        />
      )}

      {view.tab === 'quizzes' && (
        <QuizzesTab onEditQuiz={(quizId) => setView({ tab: 'quiz_editor', quizId })} />
      )}

      {view.tab === 'quiz_editor' && (
        <QuizEditorView quizId={view.quizId} onBack={() => setView({ tab: 'quizzes' })} />
      )}

      {view.tab === 'sessions' && (
        <SessionsTab
          onOpenMonitor={(sessionId) => setView({ tab: 'session_monitor', sessionId })}
        />
      )}

      {view.tab === 'session_monitor' && (
        <SessionMonitorView
          sessionId={view.sessionId}
          onBack={() =>
            view.returnGroup
              ? setView({ tab: 'group_detail', group: view.returnGroup })
              : setView({ tab: 'sessions' })
          }
        />
      )}

      {view.tab === 'calendar' && (
        <ExamCalendarTab
          onOpenMonitor={(sessionId) => setView({ tab: 'session_monitor', sessionId })}
          onOpenLive={() => setView({ tab: 'live' })}
        />
      )}

      {view.tab === 'live' && <LiveArenaTab />}

      {view.tab === 'classroom' && <ClassroomToolsTab />}

      {view.tab === 'messages' && <MessagesTab onUnreadCountChange={setUnreadMessages} />}

      {view.tab === 'security' && (
        <AdminSecurityTab adminUser={adminUser} onSignedOut={onSignedOut} />
      )}

      <AdminCommandPalette
        open={paletteOpen}
        onClose={() => setPaletteOpen(false)}
        onNavigateTab={handleNavigateTab}
        onSelectGroup={(group) => setView({ tab: 'group_detail', group })}
        onEditQuiz={(quizId) => setView({ tab: 'quiz_editor', quizId })}
        onOpenMonitor={(sessionId) => setView({ tab: 'session_monitor', sessionId })}
      />
    </main>
  );
};
