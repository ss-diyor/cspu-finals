import React, { useEffect, useState } from 'react';
import { useI18n } from '../../i18n';
import type { AdminUser, Group } from '../../types/quiz';
import { quizService } from '../../services/quizService';
import { GroupsTab } from './GroupsTab';
import { GroupDetailView } from './GroupDetailView';
import { QuizzesTab } from './QuizzesTab';
import { QuizEditorView } from './QuizEditorView';
import { SessionsTab } from './SessionsTab';
import { SessionMonitorView } from './SessionMonitorView';
import { LiveArenaTab } from './LiveArenaTab';
import { AdminSecurityTab } from './AdminSecurityTab';
import { MessagesTab } from './MessagesTab';

type AdminView =
  | { tab: 'groups' }
  | { tab: 'group_detail'; group: Group }
  | { tab: 'quizzes' }
  | { tab: 'quiz_editor'; quizId: string }
  | { tab: 'sessions' }
  | { tab: 'session_monitor'; sessionId: string; returnGroup?: Group }
  | { tab: 'live' }
  | { tab: 'messages' }
  | { tab: 'security' };

interface AdminLayoutProps {
  adminUser: AdminUser;
  onSignedOut: () => void;
}

export const AdminLayout: React.FC<AdminLayoutProps> = ({ adminUser, onSignedOut }) => {
  const { t } = useI18n();
  const [view, setView] = useState<AdminView>({ tab: 'groups' });
  const [unreadMessages, setUnreadMessages] = useState(0);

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

  const activeNav: 'groups' | 'quizzes' | 'sessions' | 'live' | 'messages' | 'security' =
    view.tab === 'groups' || view.tab === 'group_detail'
      ? 'groups'
      : view.tab === 'quizzes' || view.tab === 'quiz_editor'
        ? 'quizzes'
        : view.tab === 'live'
          ? 'live'
          : view.tab === 'messages'
            ? 'messages'
            : view.tab === 'security'
              ? 'security'
              : 'sessions';

  return (
    <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pb-16 space-y-6">
      <nav className="inline-flex flex-wrap bg-[#EFEDE6] p-1 rounded-md gap-1">
        <button
          type="button"
          onClick={() => setView({ tab: 'groups' })}
          className={`px-4 py-2 rounded text-sm font-medium cursor-pointer transition-colors ${
            activeNav === 'groups'
              ? 'bg-[#FFFFFF] text-[#181A1F]'
              : 'bg-transparent text-[#4E5563] hover:text-[#181A1F]'
          }`}
        >
          {t.admin.navGroups}
        </button>
        <button
          type="button"
          onClick={() => setView({ tab: 'quizzes' })}
          className={`px-4 py-2 rounded text-sm font-medium cursor-pointer transition-colors ${
            activeNav === 'quizzes'
              ? 'bg-[#FFFFFF] text-[#181A1F]'
              : 'bg-transparent text-[#4E5563] hover:text-[#181A1F]'
          }`}
        >
          {t.admin.navQuizzes}
        </button>
        <button
          type="button"
          onClick={() => setView({ tab: 'sessions' })}
          className={`px-4 py-2 rounded text-sm font-medium cursor-pointer transition-colors ${
            activeNav === 'sessions'
              ? 'bg-[#FFFFFF] text-[#181A1F]'
              : 'bg-transparent text-[#4E5563] hover:text-[#181A1F]'
          }`}
        >
          {t.admin.navSessions}
        </button>
        <button
          type="button"
          onClick={() => setView({ tab: 'live' })}
          className={`px-4 py-2 rounded text-sm font-medium cursor-pointer transition-colors ${
            activeNav === 'live'
              ? 'bg-[#FFFFFF] text-[#181A1F]'
              : 'bg-transparent text-[#4E5563] hover:text-[#181A1F]'
          }`}
        >
          {t.admin.navLive}
        </button>
        <button
          type="button"
          onClick={() => setView({ tab: 'messages' })}
          className={`inline-flex items-center gap-1.5 px-4 py-2 rounded text-sm font-medium cursor-pointer transition-colors ${
            activeNav === 'messages'
              ? 'bg-[#FFFFFF] text-[#181A1F]'
              : 'bg-transparent text-[#4E5563] hover:text-[#181A1F]'
          }`}
        >
          <span>{t.admin.navMessages}</span>
          {unreadMessages > 0 && (
            <span className="font-mono-tabular text-[11px] font-bold px-1.5 py-0.5 rounded-full bg-[#1D3557] text-[#FFFFFF] leading-none">
              {unreadMessages}
            </span>
          )}
        </button>
        <button
          type="button"
          onClick={() => setView({ tab: 'security' })}
          className={`px-4 py-2 rounded text-sm font-medium cursor-pointer transition-colors ${
            activeNav === 'security'
              ? 'bg-[#FFFFFF] text-[#181A1F]'
              : 'bg-transparent text-[#4E5563] hover:text-[#181A1F]'
          }`}
        >
          {t.admin.navSecurity}
        </button>
      </nav>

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

      {view.tab === 'live' && <LiveArenaTab />}

      {view.tab === 'messages' && <MessagesTab onUnreadCountChange={setUnreadMessages} />}

      {view.tab === 'security' && (
        <AdminSecurityTab adminUser={adminUser} onSignedOut={onSignedOut} />
      )}
    </main>
  );
};
