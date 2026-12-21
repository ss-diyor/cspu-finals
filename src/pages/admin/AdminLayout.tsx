import React, { useEffect, useLayoutEffect, useState } from 'react';
import { useI18n } from '../../i18n';
import type {
  AdminUser,
  AnnouncementBannerConfig,
  Group,
  SiteAppearanceConfig,
} from '../../types/quiz';
import { quizService } from '../../services/quizService';
import { AdminOverviewTab, type AdminNavSection } from './AdminOverviewTab';
import { GroupsTab } from './GroupsTab';
import { GroupDetailView } from './GroupDetailView';
import { StudentsTab } from './StudentsTab';
import { QuizzesTab } from './QuizzesTab';
import { QuizEditorView } from './QuizEditorView';
import { SessionsTab } from './SessionsTab';
import { SessionMonitorView } from './SessionMonitorView';
import { OpenPracticeAnalyticsTab } from './OpenPracticeAnalyticsTab';
import { ItemAnalyticsTab } from './ItemAnalyticsTab';
import { CertificatesTab } from './CertificatesTab';
import { ExamCalendarTab } from './ExamCalendarTab';
import { LiveArenaTab } from './LiveArenaTab';
import { ClassroomToolsTab } from './ClassroomToolsTab';
import { AdminAppearanceTab } from './AdminAppearanceTab';
import { AdminSecurityTab } from './AdminSecurityTab';
import { MessagesTab } from './MessagesTab';
import { AdminCommandPalette } from '../../components/AdminCommandPalette';
import { AdminLockOverlay } from '../../components/AdminLockOverlay';
import { SnowflakeIcon } from '../../components/SnowfallOverlay';
import { SnowCapIcon } from '../../components/SnowCap';
import {
  AdminNavSidebar,
  AdminSectionIcon,
  LayoutSidebarIcon,
  LayoutTopbarIcon,
  type AdminNavItemDef,
} from '../../components/AdminNavSidebar';

type AdminView =
  | { tab: 'overview' }
  | { tab: 'groups' }
  | { tab: 'group_detail'; group: Group }
  | { tab: 'students' }
  | { tab: 'quizzes' }
  | { tab: 'quiz_editor'; quizId: string }
  | { tab: 'sessions' }
  | { tab: 'session_monitor'; sessionId: string; returnGroup?: Group }
  | { tab: 'practice_stats' }
  | { tab: 'item_lab'; quizId?: string }
  | { tab: 'certificates' }
  | { tab: 'calendar' }
  | { tab: 'live' }
  | { tab: 'classroom' }
  | { tab: 'appearance' }
  | { tab: 'messages' }
  | { tab: 'security' };

type AdminNavLayoutMode = 'top' | 'sidebar';

const ADMIN_NAV_LAYOUT_KEY = 'cspu_admin_nav_layout_v2';
const ADMIN_SIDEBAR_COLLAPSED_KEY = 'cspu_admin_sidebar_collapsed_v1';

function readStoredLayout(): AdminNavLayoutMode {
  try {
    const val = window.localStorage.getItem(ADMIN_NAV_LAYOUT_KEY);
    return val === 'top' ? 'top' : 'sidebar';
  } catch {
    return 'sidebar';
  }
}

function readStoredCollapsed(): boolean {
  try {
    return window.localStorage.getItem(ADMIN_SIDEBAR_COLLAPSED_KEY) === '1';
  } catch {
    return false;
  }
}

function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target.isContentEditable;
}

const ADMIN_SIDEBAR_EXPANDED_PX = 256;
const ADMIN_SIDEBAR_COLLAPSED_PX = 60;

interface AdminLayoutProps {
  adminUser: AdminUser;
  onSignedOut: () => void;
  onSidebarOffsetChange?: (px: number) => void;
  snowfallEnabled: boolean;
  snowfallBusy: boolean;
  onToggleSnowfall: (next: boolean) => void;
  snowCapsEnabled: boolean;
  snowCapsDbReady: boolean;
  snowCapsBusy: boolean;
  onToggleSnowCaps: (next: boolean) => void;
  announcement: AnnouncementBannerConfig;
  announcementDbReady: boolean;
  announcementBusy: boolean;
  onSaveAnnouncement: (next: Omit<AnnouncementBannerConfig, 'updated_at'>) => Promise<void>;
  appearance: SiteAppearanceConfig;
  appearanceDbReady: boolean;
  appearanceBusy: boolean;
  onSaveAppearance: (next: Omit<SiteAppearanceConfig, 'updated_at'>) => Promise<void>;
}

export const AdminLayout: React.FC<AdminLayoutProps> = ({
  adminUser,
  onSignedOut,
  onSidebarOffsetChange,
  snowfallEnabled,
  snowfallBusy,
  onToggleSnowfall,
  snowCapsEnabled,
  snowCapsDbReady,
  snowCapsBusy,
  onToggleSnowCaps,
  announcement,
  announcementDbReady,
  announcementBusy,
  onSaveAnnouncement,
  appearance,
  appearanceDbReady,
  appearanceBusy,
  onSaveAppearance,
}) => {
  const { t } = useI18n();
  const [view, setView] = useState<AdminView>({ tab: 'overview' });
  const [unreadMessages, setUnreadMessages] = useState(0);
  const [paletteOpen, setPaletteOpen] = useState(false);

  const [navLayout, setNavLayout] = useState<AdminNavLayoutMode>(readStoredLayout);
  const [sidebarCollapsed, setSidebarCollapsed] = useState<boolean>(readStoredCollapsed);
  const [mobileDrawerOpen, setMobileDrawerOpen] = useState(false);

  // S2 Quick Lock Screen state
  const [pinEnabled, setPinEnabled] = useState<boolean>(Boolean(adminUser.pinEnabled));
  const [idleLockMinutes, setIdleLockMinutes] = useState<number>(adminUser.idleLockMinutes ?? 10);
  const [screenLocked, setScreenLocked] = useState<boolean>(false);

  useEffect(() => {
    let active = true;
    void quizService
      .getAdminSecurityGates()
      .then((res) => {
        if (!active) return;
        setPinEnabled(res.pin_enabled);
        setIdleLockMinutes(res.idle_lock_minutes);
      })
      .catch(() => {
        // non-blocking
      });
    return () => {
      active = false;
    };
  }, [adminUser.id]);

  // Auto-lock to PIN after idleLockMinutes of inactivity (when S2 Quick PIN is enabled)
  useEffect(() => {
    if (!pinEnabled || idleLockMinutes <= 0 || screenLocked) return;
    let tid = 0;
    let lastReset = 0;
    const lockMs = idleLockMinutes * 60 * 1000;

    const reset = () => {
      const now = Date.now();
      if (now - lastReset < 1000 && tid !== 0) return;
      lastReset = now;
      window.clearTimeout(tid);
      tid = window.setTimeout(() => setScreenLocked(true), lockMs);
    };

    reset();
    const events: Array<keyof WindowEventMap> = ['pointerdown', 'keydown', 'scroll', 'touchstart'];
    events.forEach((ev) => window.addEventListener(ev, reset, { passive: true }));
    return () => {
      window.clearTimeout(tid);
      events.forEach((ev) => window.removeEventListener(ev, reset));
    };
  }, [pinEnabled, idleLockMinutes, screenLocked]);

  // Back / Forward tab history stack (Antigravity sidebar arrows)
  const [navHistory, setNavHistory] = useState<{ entries: AdminNavSection[]; index: number }>({
    entries: ['overview'],
    index: 0,
  });

  // Notify root AppShell of the fixed desktop sidebar width so header, banners, and content shift cleanly
  useLayoutEffect(() => {
    if (!onSidebarOffsetChange) return;
    const width =
      navLayout === 'sidebar'
        ? sidebarCollapsed
          ? ADMIN_SIDEBAR_COLLAPSED_PX
          : ADMIN_SIDEBAR_EXPANDED_PX
        : 0;
    onSidebarOffsetChange(width);
    return () => {
      onSidebarOffsetChange(0);
    };
  }, [navLayout, sidebarCollapsed, onSidebarOffsetChange]);

  useEffect(() => {
    try {
      window.localStorage.setItem(ADMIN_NAV_LAYOUT_KEY, navLayout);
    } catch {
      // Ignore storage errors in restricted contexts
    }
  }, [navLayout]);

  useEffect(() => {
    try {
      window.localStorage.setItem(ADMIN_SIDEBAR_COLLAPSED_KEY, sidebarCollapsed ? '1' : '0');
    } catch {
      // Ignore storage errors in restricted contexts
    }
  }, [sidebarCollapsed]);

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

  // Global Ctrl+K (Command Palette), Ctrl+B (Sidebar toggle), & Ctrl+L (Quick Lock PIN) shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'l' && pinEnabled && !screenLocked) {
        e.preventDefault();
        setScreenLocked(true);
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k' && !screenLocked) {
        e.preventDefault();
        setPaletteOpen((prev) => !prev);
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'b' && !isEditableTarget(e.target) && !screenLocked) {
        e.preventDefault();
        if (navLayout === 'sidebar') {
          setSidebarCollapsed((prev) => !prev);
        } else {
          setNavLayout('sidebar');
        }
      }
      if (e.key === 'Escape' && mobileDrawerOpen) {
        setMobileDrawerOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [navLayout, mobileDrawerOpen, pinEnabled, screenLocked]);

  const activeNav: AdminNavSection =
    view.tab === 'overview'
      ? 'overview'
      : view.tab === 'groups' || view.tab === 'group_detail'
        ? 'groups'
        : view.tab === 'students'
          ? 'students'
          : view.tab === 'quizzes' || view.tab === 'quiz_editor'
          ? 'quizzes'
          : view.tab === 'practice_stats'
            ? 'practice_stats'
            : view.tab === 'item_lab'
              ? 'item_lab'
              : view.tab === 'certificates'
                ? 'certificates'
                : view.tab === 'calendar'
              ? 'calendar'
              : view.tab === 'live'
                ? 'live'
                : view.tab === 'classroom'
                  ? 'classroom'
                  : view.tab === 'appearance'
                    ? 'appearance'
                    : view.tab === 'messages'
                      ? 'messages'
                      : view.tab === 'security'
                        ? 'security'
                        : 'sessions';

  const navItems: AdminNavItemDef[] = [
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
    { id: 'messages', label: t.admin.navMessages, badge: unreadMessages },
    { id: 'security', label: t.admin.navSecurity },
  ];

  const activeItemLabel = navItems.find((item) => item.id === activeNav)?.label ?? '';

  const handleNavigateTab = (tab: AdminNavSection) => {
    setView({ tab });
    setNavHistory((prev) => {
      const sliced = prev.entries.slice(0, prev.index + 1);
      if (sliced[sliced.length - 1] === tab) return prev;
      const nextEntries = [...sliced, tab].slice(-30);
      return { entries: nextEntries, index: nextEntries.length - 1 };
    });
  };

  const canGoBack = navHistory.index > 0;
  const canGoForward = navHistory.index < navHistory.entries.length - 1;

  const handleHistoryBack = () => {
    if (!canGoBack) return;
    const nextIdx = navHistory.index - 1;
    const targetTab = navHistory.entries[nextIdx];
    setNavHistory((prev) => ({ ...prev, index: Math.max(0, prev.index - 1) }));
    if (targetTab) setView({ tab: targetTab });
  };

  const handleHistoryForward = () => {
    if (!canGoForward) return;
    const nextIdx = navHistory.index + 1;
    const targetTab = navHistory.entries[nextIdx];
    setNavHistory((prev) => ({
      ...prev,
      index: Math.min(prev.entries.length - 1, prev.index + 1),
    }));
    if (targetTab) setView({ tab: targetTab });
  };

  const renderActiveContent = () => (
    <>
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

      {view.tab === 'students' && <StudentsTab />}

      {view.tab === 'group_detail' && (
        <GroupDetailView
          group={view.group}
          onBack={() => setView({ tab: 'groups' })}
          onOpenMonitor={(sessionId) =>
            setView({ tab: 'session_monitor', sessionId, returnGroup: view.group })
          }
          onGroupUpdated={(updated) => setView({ tab: 'group_detail', group: updated })}
        />
      )}

      {view.tab === 'quizzes' && (
        <QuizzesTab
          onEditQuiz={(quizId) => setView({ tab: 'quiz_editor', quizId })}
          onOpenItemLab={(quizId) => setView({ tab: 'item_lab', quizId })}
        />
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

      {view.tab === 'practice_stats' && <OpenPracticeAnalyticsTab />}

      {view.tab === 'item_lab' && (
        <ItemAnalyticsTab
          initialQuizId={view.quizId}
          onEditQuiz={(quizId) => setView({ tab: 'quiz_editor', quizId })}
        />
      )}

      {view.tab === 'certificates' && <CertificatesTab />}

      {view.tab === 'calendar' && (
        <ExamCalendarTab
          onOpenMonitor={(sessionId) => setView({ tab: 'session_monitor', sessionId })}
          onOpenLive={() => handleNavigateTab('live')}
        />
      )}

      {view.tab === 'live' && <LiveArenaTab />}

      {view.tab === 'classroom' && <ClassroomToolsTab />}

      {view.tab === 'appearance' && (
        <AdminAppearanceTab
          appearance={appearance}
          appearanceDbReady={appearanceDbReady}
          appearanceBusy={appearanceBusy}
          onSaveAppearance={onSaveAppearance}
          snowCapsEnabled={snowCapsEnabled}
          snowCapsDbReady={snowCapsDbReady}
          snowCapsBusy={snowCapsBusy}
          onToggleSnowCaps={onToggleSnowCaps}
          announcement={announcement}
          announcementDbReady={announcementDbReady}
          announcementBusy={announcementBusy}
          onSaveAnnouncement={onSaveAnnouncement}
        />
      )}

      {view.tab === 'messages' && <MessagesTab onUnreadCountChange={setUnreadMessages} />}

      {view.tab === 'security' && (
        <AdminSecurityTab
          adminUser={adminUser}
          onSignedOut={onSignedOut}
          onQuickLockNow={pinEnabled ? () => setScreenLocked(true) : undefined}
          onPinConfigChanged={(enabled, idleMin) => {
            setPinEnabled(enabled);
            setIdleLockMinutes(idleMin);
          }}
        />
      )}
    </>
  );

  return (
    <main className="w-full max-w-[1920px] mx-auto px-3.5 sm:px-6 lg:px-8 xl:px-10 pb-16 space-y-5 sm:space-y-6">
      {navLayout === 'top' ? (
        <>
          {/* Restrained Antigravity-Style Horizontal Admin Bar + Controls */}
          <div className="no-print flex flex-col lg:flex-row lg:items-center justify-between gap-2.5">
            <nav
              aria-label="Admin sections"
              className="ag-agy-bar w-full lg:w-auto min-w-0 flex items-center overflow-x-auto no-scrollbar gap-0.5"
            >
              {navItems.map((item) => {
                const isActive = activeNav === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    aria-current={isActive ? 'page' : undefined}
                    onClick={() => handleNavigateTab(item.id)}
                    className={`ag-agy-bar-btn shrink-0 inline-flex items-center gap-1.5 px-2.5 text-xs sm:text-[13px] cursor-pointer ${
                      isActive ? 'is-active' : 'font-medium'
                    }`}
                  >
                    <AdminSectionIcon id={item.id} className="w-[15px] h-[15px] shrink-0 opacity-80" />
                    <span>{item.label}</span>
                    {item.badge !== undefined && item.badge > 0 && (
                      <span className="font-mono-tabular text-[10.5px] font-semibold opacity-75">
                        {item.badge}
                      </span>
                    )}
                  </button>
                );
              })}
            </nav>

            <div className="flex items-center gap-1.5 shrink-0">
              {pinEnabled && (
                <button
                  type="button"
                  onClick={() => setScreenLocked(true)}
                  title={`${t.securityGates.s2LockNowBtn} (Ctrl+L)`}
                  aria-label={t.securityGates.s2LockNowBtn}
                  className="ag-agy-ctrl-btn inline-flex items-center justify-center w-9 cursor-pointer shrink-0"
                >
                  <svg
                    aria-hidden="true"
                    viewBox="0 0 24 24"
                    className="w-4 h-4 shrink-0"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.7"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  >
                    <rect x="4" y="11" width="16" height="10" rx="2" />
                    <path d="M8 11V7a4 4 0 0 1 8 0v4" />
                  </svg>
                </button>
              )}

              <button
                type="button"
                onClick={() => setPaletteOpen(true)}
                className="ag-agy-ctrl-btn flex-1 lg:flex-initial inline-flex items-center justify-between lg:justify-center gap-2 px-3 text-xs font-medium cursor-pointer shrink-0"
              >
                <span className="inline-flex items-center gap-1.5">
                  <svg
                    viewBox="0 0 24 24"
                    className="w-3.5 h-3.5 shrink-0 opacity-80"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.8"
                    strokeLinecap="round"
                    aria-hidden="true"
                  >
                    <circle cx="11" cy="11" r="7" />
                    <path d="m20 20-3.5-3.5" />
                  </svg>
                  <span>{t.adminPro.cmdTriggerLabel}</span>
                </span>
                <span className="font-mono-tabular text-[10px] opacity-60">Ctrl+K</span>
              </button>

              <button
                type="button"
                role="switch"
                aria-checked={snowfallEnabled}
                disabled={snowfallBusy}
                onClick={() => onToggleSnowfall(!snowfallEnabled)}
                title={`${t.adminPro.snowLabel}: ${snowfallEnabled ? t.adminPro.snowOn : t.adminPro.snowOff}`}
                aria-label={t.adminPro.snowToggleTitle}
                className={`ag-agy-ctrl-btn inline-flex items-center justify-center w-9 cursor-pointer shrink-0 ${
                  snowfallEnabled ? 'is-active' : ''
                } ${snowfallBusy ? 'opacity-60' : ''}`}
              >
                <SnowflakeIcon className="w-4 h-4 shrink-0" />
              </button>

              <button
                type="button"
                role="switch"
                aria-checked={snowCapsEnabled}
                disabled={snowCapsBusy}
                onClick={() => onToggleSnowCaps(!snowCapsEnabled)}
                title={`${t.adminPro.snowCapsLabel}: ${snowCapsEnabled ? t.adminPro.snowOn : t.adminPro.snowOff}`}
                aria-label={t.adminPro.snowCapsToggleTitle}
                className={`ag-agy-ctrl-btn inline-flex items-center justify-center w-9 cursor-pointer shrink-0 ${
                  snowCapsEnabled ? 'is-active' : ''
                } ${snowCapsBusy ? 'opacity-60' : ''}`}
              >
                <SnowCapIcon className="w-4 h-4 shrink-0" />
              </button>

              <button
                type="button"
                onClick={() => setNavLayout('sidebar')}
                title={t.adminPro.layoutSwitchToSidebar}
                aria-label={t.adminPro.layoutSwitchToSidebar}
                className="ag-agy-ctrl-btn inline-flex items-center justify-center gap-1.5 px-3 lg:w-9 lg:px-0 text-xs font-medium cursor-pointer shrink-0"
              >
                <LayoutSidebarIcon className="w-4 h-4 shrink-0" />
                <span className="lg:hidden">{t.adminPro.layoutSwitchToSidebar}</span>
              </button>
            </div>
          </div>

          {renderActiveContent()}
        </>
      ) : (
        <div className="space-y-4 lg:space-y-5">
          {/* Mobile / Tablet compact Antigravity Sidebar Bar */}
          <div className="no-print lg:hidden flex items-center justify-between gap-1.5">
            <button
              type="button"
              onClick={() => setMobileDrawerOpen(true)}
              aria-label={t.adminPro.sidebarMenuOpen}
              className="ag-agy-ctrl-btn flex-1 min-w-0 inline-flex items-center justify-between gap-2 px-3 text-xs font-semibold cursor-pointer"
            >
              <span className="inline-flex items-center gap-2 min-w-0">
                <LayoutSidebarIcon className="w-4 h-4 shrink-0 opacity-75" />
                <AdminSectionIcon id={activeNav} className="w-4 h-4 shrink-0 opacity-85" />
                <span className="truncate">{activeItemLabel}</span>
              </span>
              {unreadMessages > 0 && (
                <span className="font-mono-tabular text-[11px] font-semibold opacity-75 shrink-0">
                  {unreadMessages}
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={() => setPaletteOpen(true)}
              aria-label={t.adminPro.cmdTriggerLabel}
              title={t.adminPro.cmdTriggerLabel}
              className="ag-agy-ctrl-btn inline-flex items-center justify-center w-9 cursor-pointer shrink-0"
            >
              <svg
                viewBox="0 0 24 24"
                className="w-4 h-4"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.7"
                strokeLinecap="round"
                aria-hidden="true"
              >
                <circle cx="11" cy="11" r="7" />
                <path d="m20 20-3.5-3.5" />
              </svg>
            </button>

            {pinEnabled && (
              <button
                type="button"
                onClick={() => setScreenLocked(true)}
                title={`${t.securityGates.s2LockNowBtn} (Ctrl+L)`}
                aria-label={t.securityGates.s2LockNowBtn}
                className="ag-agy-ctrl-btn inline-flex items-center justify-center w-9 cursor-pointer shrink-0"
              >
                <svg
                  aria-hidden="true"
                  viewBox="0 0 24 24"
                  className="w-4 h-4"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.7"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <rect x="4" y="11" width="16" height="10" rx="2" />
                  <path d="M8 11V7a4 4 0 0 1 8 0v4" />
                </svg>
              </button>
            )}

            <button
              type="button"
              onClick={() => setNavLayout('top')}
              title={t.adminPro.layoutSwitchToTop}
              aria-label={t.adminPro.layoutSwitchToTop}
              className="ag-agy-ctrl-btn inline-flex items-center justify-center w-9 cursor-pointer shrink-0"
            >
              <LayoutTopbarIcon className="w-4 h-4" />
            </button>
          </div>

          <AdminNavSidebar
            items={navItems}
            activeNav={activeNav}
            collapsed={sidebarCollapsed}
            mobileOpen={mobileDrawerOpen}
            canGoBack={canGoBack}
            canGoForward={canGoForward}
            onGoBack={handleHistoryBack}
            onGoForward={handleHistoryForward}
            onSelect={handleNavigateTab}
            onToggleCollapse={() => setSidebarCollapsed((prev) => !prev)}
            onSwitchToTop={() => setNavLayout('top')}
            onOpenPalette={() => setPaletteOpen(true)}
            onCloseMobile={() => setMobileDrawerOpen(false)}
            onQuickLockNow={pinEnabled ? () => setScreenLocked(true) : undefined}
            quickLockTitle={`${t.securityGates.s2LockNowBtn} (Ctrl+L)`}
            snowfallEnabled={snowfallEnabled}
            snowfallBusy={snowfallBusy}
            onToggleSnowfall={onToggleSnowfall}
            snowCapsEnabled={snowCapsEnabled}
            snowCapsBusy={snowCapsBusy}
            onToggleSnowCaps={onToggleSnowCaps}
            labels={{
              searchLabel: t.adminPro.cmdTriggerLabel,
              switchToTop: t.adminPro.layoutSwitchToTop,
              collapseLabel: t.adminPro.sidebarCollapse,
              expandLabel: t.adminPro.sidebarExpand,
              closeLabel: t.app.close,
              groupCore: t.adminPro.sidebarGroupCore,
              groupTeaching: t.adminPro.sidebarGroupTeaching,
              groupSystem: t.adminPro.sidebarGroupSystem,
              snowLabel: t.adminPro.snowLabel,
              snowOn: t.adminPro.snowOn,
              snowOff: t.adminPro.snowOff,
              snowToggleTitle: t.adminPro.snowToggleTitle,
              snowCapsLabel: t.adminPro.snowCapsLabel,
              snowCapsToggleTitle: t.adminPro.snowCapsToggleTitle,
            }}
          />

          <div className="min-w-0 space-y-5 sm:space-y-6">
            {renderActiveContent()}
          </div>
        </div>
      )}

      <AdminCommandPalette
        open={paletteOpen}
        onClose={() => setPaletteOpen(false)}
        onNavigateTab={handleNavigateTab}
        onSelectGroup={(group) => setView({ tab: 'group_detail', group })}
        onEditQuiz={(quizId) => setView({ tab: 'quiz_editor', quizId })}
        onOpenMonitor={(sessionId) => setView({ tab: 'session_monitor', sessionId })}
      />

      {screenLocked && (
        <AdminLockOverlay
          adminEmail={adminUser.email}
          onUnlocked={() => setScreenLocked(false)}
          onForceSignOut={() => {
            setScreenLocked(false);
            void quizService.signOutAdmin('local').finally(() => onSignedOut());
          }}
        />
      )}
    </main>
  );
};
