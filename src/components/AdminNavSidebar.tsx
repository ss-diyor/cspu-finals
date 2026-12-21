import type { AdminNavSection } from '../pages/admin/AdminOverviewTab';
import { BrandLogo } from './BrandLogo';
import { SnowflakeIcon } from './SnowfallOverlay';
import { SnowCapIcon } from './SnowCap';

export interface AdminNavItemDef {
  id: AdminNavSection;
  label: string;
  badge?: number;
}

export function LayoutSidebarIcon({ className = 'w-4 h-4' }: { className?: string }) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.65"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
    >
      <rect x="3" y="4" width="18" height="16" rx="2.5" />
      <path d="M9 4v16" />
    </svg>
  );
}

export function LayoutTopbarIcon({ className = 'w-4 h-4' }: { className?: string }) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.65"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
    >
      <rect x="3" y="4" width="18" height="16" rx="2.5" />
      <path d="M3 10h18" />
    </svg>
  );
}

export function AdminSectionIcon({
  id,
  className = 'w-[17px] h-[17px]',
}: {
  id: AdminNavSection;
  className?: string;
}) {
  const shared = {
    'aria-hidden': true as const,
    viewBox: '0 0 24 24',
    fill: 'none',
    stroke: 'currentColor',
    strokeWidth: 1.6,
    strokeLinecap: 'round' as const,
    strokeLinejoin: 'round' as const,
    className,
  };

  switch (id) {
    case 'overview':
      return (
        <svg {...shared}>
          <rect x="3" y="3" width="7.5" height="7.5" rx="1.8" />
          <rect x="13.5" y="3" width="7.5" height="7.5" rx="1.8" />
          <rect x="3" y="13.5" width="7.5" height="7.5" rx="1.8" />
          <rect x="13.5" y="13.5" width="7.5" height="7.5" rx="1.8" />
        </svg>
      );
    case 'groups':
      return (
        <svg {...shared}>
          <path d="M3 7a2 2 0 0 1 2-2h4.2l2 2H19a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7Z" />
        </svg>
      );
    case 'students':
      return (
        <svg {...shared}>
          <path d="M16 20v-1.5a3.5 3.5 0 0 0-3.5-3.5H6.5A3.5 3.5 0 0 0 3 18.5V20" />
          <circle cx="9.5" cy="8" r="3.2" />
          <path d="M21 20v-1.5a3.5 3.5 0 0 0-2.5-3.35" />
          <path d="M15.8 4.8a3.2 3.2 0 0 1 0 6.4" />
        </svg>
      );
    case 'quizzes':
      return (
        <svg {...shared}>
          <path d="M12 3 3 7.5 12 12l9-4.5L12 3Z" />
          <path d="m3 12 9 4.5 9-4.5" />
          <path d="m3 16.5 9 4.5 9-4.5" />
        </svg>
      );
    case 'sessions':
      return (
        <svg {...shared}>
          <circle cx="12" cy="12" r="9" />
          <path d="M12 7v5l3 2" />
        </svg>
      );
    case 'practice_stats':
      return (
        <svg {...shared}>
          <path d="M4 20h16" />
          <rect x="5.5" y="11" width="3" height="6.5" rx="0.7" />
          <rect x="10.5" y="7" width="3" height="10.5" rx="0.7" />
          <rect x="15.5" y="4" width="3" height="13.5" rx="0.7" />
        </svg>
      );
    case 'item_lab':
      return (
        <svg {...shared}>
          <path d="M9 3h6" />
          <path d="M10 3v5.5L5.2 17a2.5 2.5 0 0 0 2.2 3.7h9.2a2.5 2.5 0 0 0 2.2-3.7L14 8.5V3" />
          <path d="M7.5 14h9" />
        </svg>
      );
    case 'certificates':
      return (
        <svg {...shared}>
          <rect x="3" y="4" width="18" height="13" rx="2" />
          <circle cx="12" cy="10.5" r="2.5" />
          <path d="M10.5 13 9.5 20l2.5-1.5L14.5 20l-1-7" />
        </svg>
      );
    case 'calendar':
      return (
        <svg {...shared}>
          <rect x="3" y="5" width="18" height="16" rx="2" />
          <path d="M8 3v4M16 3v4M3 10h18" />
        </svg>
      );
    case 'live':
      return (
        <svg {...shared}>
          <path d="M13 2 4.5 13h6.5L10 22l9.5-11h-6.5L13 2Z" />
        </svg>
      );
    case 'classroom':
      return (
        <svg {...shared}>
          <rect x="3" y="4" width="18" height="12" rx="2" />
          <path d="M8 20h8M12 16v4" />
        </svg>
      );
    case 'appearance':
      return (
        <svg {...shared}>
          <circle cx="12" cy="12" r="3" />
          <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09a1.65 1.65 0 0 0-1-1.51 1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09a1.65 1.65 0 0 0 1.51-1 1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33h.08a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82v.08a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1Z" />
        </svg>
      );
    case 'messages':
      return (
        <svg {...shared}>
          <rect x="3" y="5" width="18" height="14" rx="2" />
          <path d="m4 7 8 6 8-6" />
        </svg>
      );
    case 'security':
      return (
        <svg {...shared}>
          <path d="M12 3 5 6v5.5c0 4.6 3 8.4 7 9.5 4-1.1 7-4.9 7-9.5V6l-7-3Z" />
          <path d="m9.5 12 1.8 1.8 3.5-3.8" />
        </svg>
      );
  }
}

interface AdminNavSidebarProps {
  items: AdminNavItemDef[];
  activeNav: AdminNavSection;
  collapsed: boolean;
  mobileOpen: boolean;
  canGoBack?: boolean;
  canGoForward?: boolean;
  onGoBack?: () => void;
  onGoForward?: () => void;
  onSelect: (tab: AdminNavSection) => void;
  onToggleCollapse: () => void;
  onSwitchToTop: () => void;
  onOpenPalette: () => void;
  onCloseMobile: () => void;
  onQuickLockNow?: () => void;
  quickLockTitle?: string;
  snowfallEnabled: boolean;
  snowfallBusy?: boolean;
  onToggleSnowfall: (next: boolean) => void;
  snowCapsEnabled: boolean;
  snowCapsBusy?: boolean;
  onToggleSnowCaps: (next: boolean) => void;
  labels: {
    searchLabel: string;
    switchToTop: string;
    collapseLabel: string;
    expandLabel: string;
    closeLabel: string;
    groupCore: string;
    groupTeaching: string;
    groupSystem: string;
    snowLabel: string;
    snowOn: string;
    snowOff: string;
    snowToggleTitle: string;
    snowCapsLabel: string;
    snowCapsToggleTitle: string;
  };
}

// Antigravity-structured grouping:
// Top direct utility rows (like Automations / Plugins / Canva)
const TOP_IDS: AdminNavSection[] = ['overview', 'sessions', 'live', 'messages'];
// Section 1 (like Projects)
const WORKSPACE_IDS: AdminNavSection[] = ['groups', 'students', 'quizzes', 'calendar'];
// Section 2 (like Conversations / Insights)
const INSIGHTS_IDS: AdminNavSection[] = ['practice_stats', 'item_lab', 'certificates', 'classroom'];
// Pinned bottom Settings rows (like Settings)
const FOOTER_IDS: AdminNavSection[] = ['appearance', 'security'];

export function AdminNavSidebar({
  items,
  activeNav,
  collapsed,
  mobileOpen,
  canGoBack = false,
  canGoForward = false,
  onGoBack,
  onGoForward,
  onSelect,
  onToggleCollapse,
  onSwitchToTop,
  onOpenPalette,
  onCloseMobile,
  onQuickLockNow,
  quickLockTitle,
  snowfallEnabled,
  snowfallBusy = false,
  onToggleSnowfall,
  snowCapsEnabled,
  snowCapsBusy = false,
  onToggleSnowCaps,
  labels,
}: AdminNavSidebarProps) {
  const byId = new Map(items.map((item) => [item.id, item]));
  const topItems = TOP_IDS.map((id) => byId.get(id)).filter(Boolean) as AdminNavItemDef[];
  const workspaceItems = WORKSPACE_IDS.map((id) => byId.get(id)).filter(Boolean) as AdminNavItemDef[];
  const insightItems = INSIGHTS_IDS.map((id) => byId.get(id)).filter(Boolean) as AdminNavItemDef[];
  const footerItems = FOOTER_IDS.map((id) => byId.get(id)).filter(Boolean) as AdminNavItemDef[];

  const renderRow = (item: AdminNavItemDef, isCompact: boolean, closeAfter = false) => {
    const isActive = activeNav === item.id;
    const hasBadge = item.badge !== undefined && item.badge > 0;

    return (
      <button
        key={item.id}
        type="button"
        aria-current={isActive ? 'page' : undefined}
        title={isCompact ? item.label : undefined}
        onClick={() => {
          onSelect(item.id);
          if (closeAfter) onCloseMobile();
        }}
        className={`ag-agy-item flex items-center cursor-pointer ${
          isCompact ? 'justify-center px-0' : 'justify-between gap-2 px-2.5'
        } ${isActive ? 'is-active' : 'font-medium'}`}
      >
        <span
          className={`flex items-center min-w-0 ${isCompact ? 'justify-center relative' : 'gap-2.5'}`}
        >
          <AdminSectionIcon id={item.id} className="ag-agy-item-icon w-[16.5px] h-[16.5px] shrink-0" />
          {!isCompact && <span className="text-[13.5px] leading-none truncate">{item.label}</span>}
          {isCompact && hasBadge && (
            <span className="absolute -top-1 -right-1 w-2 h-2 rounded-full bg-[var(--accent)] dark:bg-[#93B4E8]" />
          )}
        </span>

        {!isCompact && hasBadge && (
          <span className="font-mono-tabular text-[11px] font-semibold text-[#7C8799] shrink-0">
            {item.badge}
          </span>
        )}
      </button>
    );
  };

  const renderSidebarInner = (isCompact: boolean, isMobileDrawer: boolean) => (
    <div className="flex flex-col flex-1 min-h-0">
      {/* Row 1: Antigravity Top Icon Toolbar (Brand + Toggle + Back/Forward + Search) */}
      <div
        className={`shrink-0 flex items-center ${
          isCompact ? 'justify-center px-1.5' : 'justify-between px-3'
        } pt-3 pb-2.5 gap-1`}
      >
        {isCompact ? (
          <button
            type="button"
            onClick={onToggleCollapse}
            title={labels.expandLabel}
            aria-label={labels.expandLabel}
            className="ag-agy-icon-btn cursor-pointer"
          >
            <LayoutSidebarIcon className="w-[16px] h-[16px]" />
          </button>
        ) : (
          <>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  onSelect('overview');
                  if (isMobileDrawer) onCloseMobile();
                }}
                title="CSPU Finals"
                className="inline-flex items-center gap-1.5 pr-1 py-0.5 rounded-md cursor-pointer bg-transparent hover:opacity-85"
              >
                <BrandLogo mode="static" className="w-[22px] h-[22px] shrink-0" />
              </button>

              {!isMobileDrawer && (
                <button
                  type="button"
                  onClick={onToggleCollapse}
                  title={labels.collapseLabel}
                  aria-label={labels.collapseLabel}
                  className="ag-agy-icon-btn cursor-pointer"
                >
                  <LayoutSidebarIcon className="w-[15.5px] h-[15.5px]" />
                </button>
              )}

              <button
                type="button"
                disabled={!canGoBack}
                onClick={onGoBack}
                title="Back"
                aria-label="Back"
                className="ag-agy-icon-btn cursor-pointer"
              >
                <svg
                  aria-hidden="true"
                  viewBox="0 0 24 24"
                  className="w-[15px] h-[15px]"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.7"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <path d="M19 12H5" />
                  <path d="m12 19-7-7 7-7" />
                </svg>
              </button>

              <button
                type="button"
                disabled={!canGoForward}
                onClick={onGoForward}
                title="Forward"
                aria-label="Forward"
                className="ag-agy-icon-btn cursor-pointer"
              >
                <svg
                  aria-hidden="true"
                  viewBox="0 0 24 24"
                  className="w-[15px] h-[15px]"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.7"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <path d="M5 12h14" />
                  <path d="m12 5 7 7-7 7" />
                </svg>
              </button>

              <button
                type="button"
                onClick={() => {
                  onOpenPalette();
                  if (isMobileDrawer) onCloseMobile();
                }}
                title={`${labels.searchLabel} (Ctrl+K)`}
                aria-label={labels.searchLabel}
                className="ag-agy-icon-btn cursor-pointer"
              >
                <svg
                  aria-hidden="true"
                  viewBox="0 0 24 24"
                  className="w-[15px] h-[15px]"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.7"
                  strokeLinecap="round"
                >
                  <circle cx="11" cy="11" r="7" />
                  <path d="m20 20-3.5-3.5" />
                </svg>
              </button>
            </div>

            {isMobileDrawer && (
              <button
                type="button"
                onClick={onCloseMobile}
                aria-label={labels.closeLabel}
                className="ag-agy-icon-btn cursor-pointer"
              >
                <svg
                  aria-hidden="true"
                  viewBox="0 0 24 24"
                  className="w-4 h-4"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.8"
                  strokeLinecap="round"
                >
                  <path d="M18 6 6 18M6 6l12 12" />
                </svg>
              </button>
            )}
          </>
        )}
      </div>

      {/* Row 2: Antigravity Outlined Primary Action Button (+ New Conversation style) */}
      <div className={`shrink-0 ${isCompact ? 'px-2' : 'px-3'} pb-2.5`}>
        <button
          type="button"
          onClick={() => {
            onOpenPalette();
            if (isMobileDrawer) onCloseMobile();
          }}
          title={`${labels.searchLabel} (Ctrl+K)`}
          aria-label={labels.searchLabel}
          className={`ag-agy-primary-row flex items-center cursor-pointer ${
            isCompact ? 'justify-center px-0' : 'justify-between gap-2 px-2.5'
          }`}
        >
          <span className="inline-flex items-center gap-2 min-w-0">
            <svg
              aria-hidden="true"
              viewBox="0 0 24 24"
              className="w-[15px] h-[15px] shrink-0 opacity-80"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.9"
              strokeLinecap="round"
            >
              <path d="M12 5v14M5 12h14" />
            </svg>
            {!isCompact && (
              <span className="text-[13px] font-medium truncate">{labels.searchLabel}</span>
            )}
          </span>
          {!isCompact && (
            <span className="font-mono-tabular text-[10px] opacity-60 shrink-0">Ctrl+K</span>
          )}
        </button>
      </div>

      {/* Row 3 & 4: Top Utility Rows + Grouped Sections with Bottom Fade Mask */}
      <nav
        aria-label="Admin sections"
        className={`flex-1 min-h-0 overflow-y-auto no-scrollbar ${
          isCompact ? 'px-2' : 'px-3'
        } pb-6 ag-agy-scroll-fade`}
      >
        <div className="space-y-0.5">
          {topItems.map((item) => renderRow(item, isCompact, isMobileDrawer))}
        </div>

        <div className="mt-4 space-y-0.5">
          {!isCompact && (
            <div className="flex items-center justify-between px-2.5 pb-1">
              <span className="ag-agy-section-label">{labels.groupCore}</span>
            </div>
          )}
          {workspaceItems.map((item) => renderRow(item, isCompact, isMobileDrawer))}
        </div>

        <div className="mt-4 space-y-0.5">
          {!isCompact && (
            <div className="flex items-center justify-between px-2.5 pb-1">
              <span className="ag-agy-section-label">{labels.groupTeaching}</span>
            </div>
          )}
          {insightItems.map((item) => renderRow(item, isCompact, isMobileDrawer))}
        </div>
      </nav>

      {/* Row 5: Pinned Bottom Settings Footer (Exact Antigravity Settings placement) */}
      <div className={`shrink-0 ag-agy-footer ${isCompact ? 'px-2' : 'px-3'} py-2.5 space-y-0.5`}>
        {footerItems.map((item) => renderRow(item, isCompact, isMobileDrawer))}

        <div
          className={`pt-1.5 mt-1 flex items-center ${
            isCompact ? 'flex-col gap-1' : 'justify-between gap-1 px-1'
          }`}
        >
          <div className={`flex items-center ${isCompact ? 'flex-col gap-1' : 'gap-1'}`}>
            {onQuickLockNow && (
              <button
                type="button"
                onClick={() => {
                  onQuickLockNow();
                  if (isMobileDrawer) onCloseMobile();
                }}
                title={quickLockTitle || 'Quick Lock (Ctrl+L)'}
                aria-label={quickLockTitle || 'Quick Lock'}
                className="ag-agy-icon-btn cursor-pointer"
              >
                <svg
                  aria-hidden="true"
                  viewBox="0 0 24 24"
                  className="w-[15px] h-[15px]"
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
              role="switch"
              aria-checked={snowfallEnabled}
              disabled={snowfallBusy}
              onClick={() => onToggleSnowfall(!snowfallEnabled)}
              title={`${labels.snowLabel}: ${snowfallEnabled ? labels.snowOn : labels.snowOff}`}
              aria-label={labels.snowToggleTitle}
              className={`ag-agy-icon-btn cursor-pointer ${snowfallEnabled ? 'is-active' : ''}`}
            >
              <SnowflakeIcon className="w-[15px] h-[15px]" />
            </button>

            <button
              type="button"
              role="switch"
              aria-checked={snowCapsEnabled}
              disabled={snowCapsBusy}
              onClick={() => onToggleSnowCaps(!snowCapsEnabled)}
              title={`${labels.snowCapsLabel}: ${snowCapsEnabled ? labels.snowOn : labels.snowOff}`}
              aria-label={labels.snowCapsToggleTitle}
              className={`ag-agy-icon-btn cursor-pointer ${snowCapsEnabled ? 'is-active' : ''}`}
            >
              <SnowCapIcon className="w-[15.5px] h-[15.5px]" />
            </button>
          </div>

          <button
            type="button"
            onClick={() => {
              onSwitchToTop();
              if (isMobileDrawer) onCloseMobile();
            }}
            title={labels.switchToTop}
            aria-label={labels.switchToTop}
            className="ag-agy-icon-btn cursor-pointer"
          >
            <LayoutTopbarIcon className="w-[15.5px] h-[15.5px]" />
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <>
      {/* Desktop Fixed Full-Height Edge-to-Edge Antigravity Sidebar */}
      <aside
        className={`no-print hidden lg:flex flex-col fixed top-0 left-0 bottom-0 h-dvh z-[45] overflow-hidden ag-agy-sidebar ag-agy-sidebar-rail ${
          collapsed ? 'w-[60px]' : 'w-[256px]'
        }`}
      >
        {renderSidebarInner(collapsed, false)}
      </aside>

      {/* Mobile / Tablet Slide-Over Drawer */}
      {mobileOpen && (
        <div
          className="no-print lg:hidden fixed inset-0 z-50 bg-[#0D1117]/55 flex"
          onClick={onCloseMobile}
          role="dialog"
          aria-modal="true"
          aria-label={labels.groupCore}
        >
          <aside
            className="ag-agy-sidebar ag-agy-sidebar-rail h-full w-[264px] max-w-[84vw] flex flex-col overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            {renderSidebarInner(false, true)}
          </aside>
        </div>
      )}
    </>
  );
}
