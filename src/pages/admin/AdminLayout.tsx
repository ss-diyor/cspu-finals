import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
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
import { SnowCapIcon, SnowCapWrap } from '../../components/SnowCap';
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

const ADMIN_NAV_LAYOUT_KEY = 'cspu_admin_nav_layout_v1';
const ADMIN_SIDEBAR_COLLAPSED_KEY = 'cspu_admin_sidebar_collapsed_v1';

function readStoredLayout(): AdminNavLayoutMode {
  try {
    const val = window.localStorage.getItem(ADMIN_NAV_LAYOUT_KEY);
    return val === 'sidebar' ? 'sidebar' : 'top';
  } catch {
    return 'top';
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

interface AdminLayoutProps {
  adminUser: AdminUser;
  onSignedOut: () => void;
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

  // Liquid Glass gliding lens state for horizontally scrollable admin tabs
  const navTrackRef = useRef<HTMLElement | null>(null);
  const tabBtnRefs = useRef<Record<string, HTMLButtonElement | null>>({});
  const [lensRect, setLensRect] = useState({ left: 0, width: 0, visible: false });
  const [navSheenX, setNavSheenX] = useState<number | null>(null);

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
  const navLabelsKey = `${navItems.map((i) => i.label).join('|')}:${unreadMessages}`;

  const measureNavLens = useCallback(() => {
    if (navLayout !== 'top') return;
    const btn = tabBtnRefs.current[activeNav];
    if (!btn || btn.offsetWidth <= 0) return;
    const left = btn.offsetLeft;
    const width = btn.offsetWidth;
    setLensRect((prev) =>
      prev.left === left && prev.width === width && prev.visible
        ? prev
        : { left, width, visible: true }
    );
  }, [activeNav, navLayout]);

  useLayoutEffect(() => {
    if (navLayout !== 'top') return;
    measureNavLens();
    const activeBtn = tabBtnRefs.current[activeNav];
    activeBtn?.scrollIntoView({ behavior: 'smooth', inline: 'nearest', block: 'nearest' });

    const track = navTrackRef.current;
    if (!track || typeof ResizeObserver === 'undefined') {
      window.addEventListener('resize', measureNavLens);
      return () => window.removeEventListener('resize', measureNavLens);
    }
    const ro = new ResizeObserver(() => measureNavLens());
    ro.observe(track);
    window.addEventListener('resize', measureNavLens);
    return () => {
      ro.disconnect();
      window.removeEventListener('resize', measureNavLens);
    };
  }, [activeNav, measureNavLens, navLabelsKey, navLayout]);

  const handleNavigateTab = (tab: AdminNavSection) => {
    setView({ tab });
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
          onOpenLive={() => setView({ tab: 'live' })}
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
          {/* Mobile-First Swipeable Liquid Glass Admin Navigation + Quick Command + Sidebar Switch */}
          <div className="no-print flex flex-col lg:flex-row lg:items-center justify-between gap-2.5">
            <SnowCapWrap
              variant="wide"
              className="relative w-full lg:w-auto min-w-0"
              capClassName="-top-[6px] left-[14px] right-[14px]"
            >
              <div
                onPointerMove={(e) => {
                  const rect = e.currentTarget.getBoundingClientRect();
                  setNavSheenX(e.clientX - rect.left);
                }}
                onPointerLeave={() => setNavSheenX(null)}
                className="lg-dock p-1 w-full lg:w-auto min-w-0"
              >
                <span
                  aria-hidden="true"
                  className="lg-sheen"
                  style={{
                    left: navSheenX === null ? '50%' : `${navSheenX}px`,
                    opacity: navSheenX === null ? 0 : 1,
                  }}
                />
                <nav
                  ref={navTrackRef}
                  aria-label="Admin sections"
                  className="relative z-[2] flex items-center overflow-x-auto no-scrollbar gap-1"
                >
                  <span
                    aria-hidden="true"
                    className="lg-lens lg-lens-flush"
                    style={{
                      transform: `translate3d(${lensRect.left}px, 0, 0)`,
                      width: `${lensRect.width}px`,
                      opacity: lensRect.visible ? 1 : 0,
                    }}
                  />
                  {navItems.map((item) => {
                    const isActive = activeNav === item.id;
                    return (
                      <button
                        key={item.id}
                        ref={(node) => {
                          tabBtnRefs.current[item.id] = node;
                        }}
                        type="button"
                        aria-pressed={isActive}
                        onClick={() => handleNavigateTab(item.id)}
                        className={`lg-item shrink-0 min-h-[40px] sm:min-h-0 inline-flex items-center gap-1.5 px-3.5 py-2 text-xs sm:text-sm font-semibold cursor-pointer bg-transparent ${
                          isActive
                            ? 'text-[#181A1F]'
                            : 'text-[#4E5563] hover:text-[#181A1F]'
                        }`}
                      >
                        <span>{item.label}</span>
                        {item.badge !== undefined && item.badge > 0 && (
                          <span className="font-mono-tabular text-[11px] font-bold px-1.5 py-0.5 rounded-full bg-[#1D3557] text-[#FFFFFF] leading-none">
                            {item.badge}
                          </span>
                        )}
                      </button>
                    );
                  })}
                </nav>
              </div>
            </SnowCapWrap>

            <div className="flex items-center gap-2 shrink-0">
              {pinEnabled && (
                <button
                  type="button"
                  onClick={() => setScreenLocked(true)}
                  title={`${t.securityGates.s2LockNowBtn} (Ctrl+L)`}
                  aria-label={t.securityGates.s2LockNowBtn}
                  className="lg-pill-btn inline-flex items-center justify-center min-h-[42px] w-[42px] cursor-pointer shrink-0"
                >
                  <svg
                    aria-hidden="true"
                    viewBox="0 0 24 24"
                    className="w-[17px] h-[17px] shrink-0"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  >
                    <rect x="4" y="11" width="16" height="10" rx="2.5" />
                    <path d="M8 11V7a4 4 0 0 1 8 0v4" />
                  </svg>
                </button>
              )}

              <button
                type="button"
                onClick={() => setPaletteOpen(true)}
                className="lg-pill-btn flex-1 lg:flex-initial inline-flex items-center justify-between lg:justify-center gap-2.5 min-h-[42px] px-4 py-2 text-xs font-semibold cursor-pointer shrink-0"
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
                <span className="font-mono-tabular text-[10.5px] px-2 py-0.5 rounded-full bg-[#FFFFFF]/80 text-[#767D8A]">
                  Ctrl+K
                </span>
              </button>

              <button
                type="button"
                role="switch"
                aria-checked={snowfallEnabled}
                disabled={snowfallBusy}
                onClick={() => onToggleSnowfall(!snowfallEnabled)}
                title={`${t.adminPro.snowLabel}: ${snowfallEnabled ? t.adminPro.snowOn : t.adminPro.snowOff}`}
                aria-label={t.adminPro.snowToggleTitle}
                className={`inline-flex items-center justify-center min-h-[42px] w-[42px] cursor-pointer shrink-0 ${
                  snowfallEnabled ? 'lg-chip-active' : 'lg-pill-btn'
                } ${snowfallBusy ? 'opacity-60' : ''}`}
              >
                <SnowflakeIcon className="w-[17px] h-[17px] shrink-0" />
              </button>

              <button
                type="button"
                role="switch"
                aria-checked={snowCapsEnabled}
                disabled={snowCapsBusy}
                onClick={() => onToggleSnowCaps(!snowCapsEnabled)}
                title={`${t.adminPro.snowCapsLabel}: ${snowCapsEnabled ? t.adminPro.snowOn : t.adminPro.snowOff}`}
                aria-label={t.adminPro.snowCapsToggleTitle}
                className={`inline-flex items-center justify-center min-h-[42px] w-[42px] cursor-pointer shrink-0 ${
                  snowCapsEnabled ? 'lg-chip-active' : 'lg-pill-btn'
                } ${snowCapsBusy ? 'opacity-60' : ''}`}
              >
                <SnowCapIcon className="w-[18px] h-[18px] shrink-0" />
              </button>

              <button
                type="button"
                onClick={() => setNavLayout('sidebar')}
                title={t.adminPro.layoutSwitchToSidebar}
                aria-label={t.adminPro.layoutSwitchToSidebar}
                className="lg-pill-btn inline-flex items-center justify-center gap-2 min-h-[42px] px-3.5 lg:w-[42px] lg:px-0 py-2 text-xs font-semibold cursor-pointer shrink-0"
              >
                <LayoutSidebarIcon className="w-[17px] h-[17px] shrink-0" />
                <span className="lg:hidden">{t.adminPro.layoutSwitchToSidebar}</span>
              </button>
            </div>
          </div>

          {renderActiveContent()}
        </>
      ) : (
        <div className="flex flex-col lg:flex-row lg:items-start gap-4 lg:gap-6">
          {/* Mobile / Tablet compact Sidebar Header Bar */}
          <div className="no-print lg:hidden flex items-center justify-between gap-2">
            <SnowCapWrap
              variant="compact"
              className="relative flex-1 min-w-0"
              capClassName="-top-[5px] left-[10px] right-[10px]"
            >
              <button
                type="button"
                onClick={() => setMobileDrawerOpen(true)}
                aria-label={t.adminPro.sidebarMenuOpen}
                className="lg-pill-btn w-full inline-flex items-center justify-between gap-2 min-h-[42px] px-3.5 py-2 text-xs font-semibold cursor-pointer"
              >
                <span className="inline-flex items-center gap-2 min-w-0">
                  <LayoutSidebarIcon className="w-4 h-4 shrink-0 text-[#1D3557]" />
                  <AdminSectionIcon id={activeNav} className="w-4 h-4 shrink-0 text-[#4E5563]" />
                  <span className="truncate text-[#181A1F]">{activeItemLabel}</span>
                </span>
                {unreadMessages > 0 && (
                  <span className="font-mono-tabular text-[10.5px] font-bold px-1.5 py-0.5 rounded-full bg-[#1D3557] text-[#FFFFFF] leading-none shrink-0">
                    {unreadMessages}
                  </span>
                )}
              </button>
            </SnowCapWrap>

            <button
              type="button"
              onClick={() => setPaletteOpen(true)}
              aria-label={t.adminPro.cmdTriggerLabel}
              title={t.adminPro.cmdTriggerLabel}
              className="lg-pill-btn inline-flex items-center justify-center w-[42px] h-[42px] cursor-pointer shrink-0"
            >
              <svg
                viewBox="0 0 24 24"
                className="w-4 h-4"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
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
                className="lg-pill-btn inline-flex items-center justify-center w-[42px] h-[42px] cursor-pointer shrink-0"
              >
                <svg
                  aria-hidden="true"
                  viewBox="0 0 24 24"
                  className="w-[17px] h-[17px]"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <rect x="4" y="11" width="16" height="10" rx="2.5" />
                  <path d="M8 11V7a4 4 0 0 1 8 0v4" />
                </svg>
              </button>
            )}

            <button
              type="button"
              role="switch"
              aria-checked={snowfallEnabled}
              disabled={snowfallBusy}
              onClick={() => onToggleSnowfall(!snowfallEnabled)}
              title={`${t.adminPro.snowLabel}: ${snowfallEnabled ? t.adminPro.snowOn : t.adminPro.snowOff}`}
              aria-label={t.adminPro.snowToggleTitle}
              className={`inline-flex items-center justify-center w-[42px] h-[42px] cursor-pointer shrink-0 ${
                snowfallEnabled ? 'lg-chip-active' : 'lg-pill-btn'
              } ${snowfallBusy ? 'opacity-60' : ''}`}
            >
              <SnowflakeIcon className="w-4 h-4" />
            </button>

            <button
              type="button"
              role="switch"
              aria-checked={snowCapsEnabled}
              disabled={snowCapsBusy}
              onClick={() => onToggleSnowCaps(!snowCapsEnabled)}
              title={`${t.adminPro.snowCapsLabel}: ${snowCapsEnabled ? t.adminPro.snowOn : t.adminPro.snowOff}`}
              aria-label={t.adminPro.snowCapsToggleTitle}
              className={`inline-flex items-center justify-center w-[42px] h-[42px] cursor-pointer shrink-0 ${
                snowCapsEnabled ? 'lg-chip-active' : 'lg-pill-btn'
              } ${snowCapsBusy ? 'opacity-60' : ''}`}
            >
              <SnowCapIcon className="w-[17px] h-[17px]" />
            </button>

            <button
              type="button"
              onClick={() => setNavLayout('top')}
              title={t.adminPro.layoutSwitchToTop}
              aria-label={t.adminPro.layoutSwitchToTop}
              className="lg-pill-btn inline-flex items-center justify-center w-[42px] h-[42px] cursor-pointer shrink-0"
            >
              <LayoutTopbarIcon className="w-4 h-4" />
            </button>
          </div>

          <AdminNavSidebar
            items={navItems}
            activeNav={activeNav}
            collapsed={sidebarCollapsed}
            mobileOpen={mobileDrawerOpen}
            onSelect={handleNavigateTab}
            onToggleCollapse={() => setSidebarCollapsed((prev) => !prev)}
            onSwitchToTop={() => setNavLayout('top')}
            onOpenPalette={() => setPaletteOpen(true)}
            onCloseMobile={() => setMobileDrawerOpen(false)}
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

          <div className="flex-1 min-w-0 space-y-5 sm:space-y-6">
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
