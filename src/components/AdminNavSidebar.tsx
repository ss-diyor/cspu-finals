import type { AdminNavSection } from '../pages/admin/AdminOverviewTab';
import { SnowflakeIcon } from './SnowfallOverlay';
import { SnowCapIcon, SnowCapWrap, useSnowCapsEnabled } from './SnowCap';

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
      strokeWidth="1.9"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
    >
      <rect x="3" y="4" width="18" height="16" rx="3" />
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
      strokeWidth="1.9"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
    >
      <rect x="3" y="4" width="18" height="16" rx="3" />
      <path d="M3 10h18" />
    </svg>
  );
}

export function AdminSectionIcon({
  id,
  className = 'w-[18px] h-[18px]',
}: {
  id: AdminNavSection;
  className?: string;
}) {
  const shared = {
    'aria-hidden': true as const,
    viewBox: '0 0 24 24',
    fill: 'none',
    stroke: 'currentColor',
    strokeWidth: 1.85,
    strokeLinecap: 'round' as const,
    strokeLinejoin: 'round' as const,
    className,
  };

  switch (id) {
    case 'overview':
      return (
        <svg {...shared}>
          <rect x="3" y="3" width="7.5" height="7.5" rx="2" />
          <rect x="13.5" y="3" width="7.5" height="7.5" rx="2" />
          <rect x="3" y="13.5" width="7.5" height="7.5" rx="2" />
          <rect x="13.5" y="13.5" width="7.5" height="7.5" rx="2" />
        </svg>
      );
    case 'groups':
      return (
        <svg {...shared}>
          <path d="M16 20v-1.5a3.5 3.5 0 0 0-3.5-3.5H6.5A3.5 3.5 0 0 0 3 18.5V20" />
          <circle cx="9.5" cy="8" r="3.5" />
          <path d="M21 20v-1.5a3.5 3.5 0 0 0-2.6-3.38" />
          <path d="M15.8 4.65a3.5 3.5 0 0 1 0 6.7" />
        </svg>
      );
    case 'students':
      return (
        <svg {...shared}>
          <rect x="3.5" y="4.5" width="17" height="15" rx="2.5" />
          <circle cx="9.5" cy="10.2" r="2.2" />
          <path d="M6.5 16c.5-1.6 1.7-2.4 3-2.4s2.5.8 3 2.4" />
          <line x1="14.5" y1="9.5" x2="17.8" y2="9.5" />
          <line x1="14.5" y1="13" x2="17.8" y2="13" />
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
          <rect x="3" y="4" width="18" height="16" rx="3" />
          <path d="M7 13h2.2l1.8-4 2.2 6 1.6-3H17" />
        </svg>
      );
    case 'practice_stats':
      return (
        <svg {...shared}>
          <path d="M4 20h16" />
          <rect x="5.5" y="11" width="3" height="6.5" rx="0.8" />
          <rect x="10.5" y="7" width="3" height="10.5" rx="0.8" />
          <rect x="15.5" y="4" width="3" height="13.5" rx="0.8" />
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
          <rect x="3" y="4" width="18" height="13" rx="2.5" />
          <circle cx="12" cy="10.5" r="2.5" />
          <path d="M10.5 13 9.5 20l2.5-1.5L14.5 20l-1-7" />
        </svg>
      );
    case 'calendar':
      return (
        <svg {...shared}>
          <rect x="3" y="5" width="18" height="16" rx="3" />
          <path d="M8 3v4" />
          <path d="M16 3v4" />
          <path d="M3 10h18" />
          <circle cx="8.5" cy="14.5" r="1" fill="currentColor" stroke="none" />
          <circle cx="12" cy="14.5" r="1" fill="currentColor" stroke="none" />
          <circle cx="15.5" cy="14.5" r="1" fill="currentColor" stroke="none" />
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
          <rect x="3" y="4" width="18" height="12" rx="2.5" />
          <path d="M8 20h8" />
          <path d="M12 16v4" />
          <path d="M8 10h8" />
        </svg>
      );
    case 'appearance':
      return (
        <svg {...shared}>
          <circle cx="12" cy="12" r="9" />
          <circle cx="9.5" cy="9.5" r="1" fill="currentColor" stroke="none" />
          <circle cx="14.5" cy="9" r="1" fill="currentColor" stroke="none" />
          <circle cx="8.5" cy="14" r="1" fill="currentColor" stroke="none" />
          <path d="M14.5 14.5c1.5 0 2.5.8 2.5 2s-1 2.2-2.8 2.2" />
        </svg>
      );
    case 'messages':
      return (
        <svg {...shared}>
          <rect x="3" y="5" width="18" height="14" rx="2.5" />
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
  onSelect: (tab: AdminNavSection) => void;
  onToggleCollapse: () => void;
  onSwitchToTop: () => void;
  onOpenPalette: () => void;
  onCloseMobile: () => void;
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

const CORE_IDS: AdminNavSection[] = ['overview', 'groups', 'students', 'quizzes'];
const TEACHING_IDS: AdminNavSection[] = [
  'sessions',
  'practice_stats',
  'item_lab',
  'certificates',
  'calendar',
  'live',
  'classroom',
];
const SYSTEM_IDS: AdminNavSection[] = ['appearance', 'messages', 'security'];

export function AdminNavSidebar({
  items,
  activeNav,
  collapsed,
  mobileOpen,
  onSelect,
  onToggleCollapse,
  onSwitchToTop,
  onOpenPalette,
  onCloseMobile,
  snowfallEnabled,
  snowfallBusy = false,
  onToggleSnowfall,
  snowCapsEnabled,
  snowCapsBusy = false,
  onToggleSnowCaps,
  labels,
}: AdminNavSidebarProps) {
  const snowCapsActive = useSnowCapsEnabled();
  const byId = new Map(items.map((item) => [item.id, item]));
  const coreItems = CORE_IDS.map((id) => byId.get(id)).filter(Boolean) as AdminNavItemDef[];
  const teachingItems = TEACHING_IDS.map((id) => byId.get(id)).filter(Boolean) as AdminNavItemDef[];
  const systemItems = SYSTEM_IDS.map((id) => byId.get(id)).filter(Boolean) as AdminNavItemDef[];

  const renderNavItem = (item: AdminNavItemDef, isCompact: boolean, closeAfter = false) => {
    const isActive = activeNav === item.id;
    const hasBadge = item.badge !== undefined && item.badge > 0;

    return (
      <SnowCapWrap
        key={item.id}
        variant="compact"
        enabled={snowCapsActive && isActive && !isCompact}
        className="relative block w-full"
        capClassName="-top-[4px] left-[8px] right-[8px]"
      >
        <button
          type="button"
          aria-current={isActive ? 'page' : undefined}
          title={isCompact ? item.label : undefined}
          onClick={() => {
            onSelect(item.id);
            if (closeAfter) onCloseMobile();
          }}
          className={`lg-sidebar-item w-full flex items-center cursor-pointer ${
            isCompact ? 'justify-center h-11 px-0' : 'justify-between gap-2.5 px-3 py-2.5'
          } ${isActive ? 'lg-sidebar-item-active font-semibold' : 'font-medium'}`}
        >
          {isActive && (
            <span
              aria-hidden="true"
              className="absolute left-1 top-1/2 -translate-y-1/2 w-[3.5px] h-5 rounded-full bg-[#1D3557]"
            />
          )}

          <span className={`flex items-center min-w-0 ${isCompact ? 'justify-center relative' : 'gap-2.5'}`}>
            <AdminSectionIcon
              id={item.id}
              className={`w-[18px] h-[18px] shrink-0 ${
                isActive ? 'text-[#1D3557]' : 'text-[#767D8A]'
              }`}
            />
            {!isCompact && (
              <span className="text-[13.5px] leading-tight truncate">{item.label}</span>
            )}
            {isCompact && hasBadge && (
              <span className="absolute -top-1 -right-1.5 w-2.5 h-2.5 rounded-full bg-[#1D3557]" />
            )}
          </span>

          {!isCompact && hasBadge && (
            <span className="font-mono-tabular text-[11px] font-bold px-2 py-0.5 rounded-full bg-[#1D3557] text-[#FFFFFF] leading-none shrink-0">
              {item.badge}
            </span>
          )}
        </button>
      </SnowCapWrap>
    );
  };

  const renderSidebarInner = (isCompact: boolean, isMobileDrawer: boolean) => (
    <div className="flex flex-col flex-1 min-h-0 gap-2.5">
      {/* Top Utility Row: Collapse rail toggle + Switch back to Topbar */}
      <div
        className={`shrink-0 flex items-center ${
          isCompact ? 'justify-center' : 'justify-between'
        } gap-1.5 px-1`}
      >
        {isMobileDrawer ? (
          <span className="font-mono-tabular text-[11px] font-bold uppercase tracking-wider text-[#767D8A] px-1">
            {labels.groupCore}
          </span>
        ) : (
          <button
            type="button"
            onClick={onToggleCollapse}
            title={isCompact ? labels.expandLabel : labels.collapseLabel}
            aria-label={isCompact ? labels.expandLabel : labels.collapseLabel}
            className="lg-sidebar-icon-btn w-9 h-9 cursor-pointer"
          >
            <LayoutSidebarIcon className="w-[18px] h-[18px]" />
          </button>
        )}

        {!isCompact && (
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => {
                onSwitchToTop();
                if (isMobileDrawer) onCloseMobile();
              }}
              title={labels.switchToTop}
              aria-label={labels.switchToTop}
              className="lg-sidebar-icon-btn inline-flex items-center gap-1.5 h-9 px-2.5 text-xs font-semibold cursor-pointer whitespace-nowrap"
            >
              <LayoutTopbarIcon className="w-4 h-4 shrink-0" />
              <span className="text-[11px] max-w-[150px] truncate">{labels.switchToTop}</span>
            </button>

            {isMobileDrawer && (
              <button
                type="button"
                onClick={onCloseMobile}
                aria-label={labels.closeLabel}
                className="lg-sidebar-icon-btn w-9 h-9 cursor-pointer"
              >
                <svg
                  aria-hidden="true"
                  viewBox="0 0 24 24"
                  className="w-4 h-4"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                >
                  <path d="M18 6 6 18" />
                  <path d="m6 6 12 12" />
                </svg>
              </button>
            )}
          </div>
        )}
      </div>

      {/* Prominent Quick Search Trigger (Ctrl+K) */}
      <button
        type="button"
        onClick={() => {
          onOpenPalette();
          if (isMobileDrawer) onCloseMobile();
        }}
        title={isCompact ? `${labels.searchLabel} (Ctrl+K)` : undefined}
        aria-label={labels.searchLabel}
        className={`shrink-0 lg-sidebar-search w-full flex items-center cursor-pointer ${
          isCompact ? 'justify-center h-11 px-0' : 'justify-between gap-2 px-3 py-2.5'
        }`}
      >
        <span className="inline-flex items-center gap-2 min-w-0">
          <svg
            aria-hidden="true"
            viewBox="0 0 24 24"
            className="w-4 h-4 shrink-0"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
          >
            <circle cx="11" cy="11" r="7" />
            <path d="m20 20-3.5-3.5" />
          </svg>
          {!isCompact && (
            <span className="text-xs font-semibold truncate">{labels.searchLabel}</span>
          )}
        </span>
        {!isCompact && (
          <span className="font-mono-tabular text-[10px] font-semibold px-1.5 py-0.5 rounded-md bg-[#FFFFFF]/80 text-[#767D8A] shrink-0">
            Ctrl+K
          </span>
        )}
      </button>

      {/* Scrollable Main Navigation Groups */}
      <nav aria-label="Admin sections" className="flex-1 min-h-0 overflow-y-auto no-scrollbar space-y-3.5 pr-0.5">
        <div className="space-y-1">
          {!isCompact && (
            <div className="px-3 pb-1 text-[10.5px] font-mono-tabular font-bold uppercase tracking-wider text-[#767D8A]">
              {labels.groupCore}
            </div>
          )}
          {coreItems.map((item) => renderNavItem(item, isCompact, isMobileDrawer))}
        </div>

        <div className="space-y-1">
          {!isCompact && (
            <div className="px-3 pb-1 text-[10.5px] font-mono-tabular font-bold uppercase tracking-wider text-[#767D8A]">
              {labels.groupTeaching}
            </div>
          )}
          {teachingItems.map((item) => renderNavItem(item, isCompact, isMobileDrawer))}
        </div>
      </nav>

      {/* Pinned System & Inbox Footer Tray */}
      <div className="shrink-0 lg-sidebar-footer-tray p-1.5 space-y-1">
        {!isCompact && (
          <div className="px-2.5 pt-1 pb-0.5 text-[10px] font-mono-tabular font-bold uppercase tracking-wider text-[#767D8A]">
            {labels.groupSystem}
          </div>
        )}
        {systemItems.map((item) => renderNavItem(item, isCompact, isMobileDrawer))}

        <button
          type="button"
          role="switch"
          aria-checked={snowfallEnabled}
          disabled={snowfallBusy}
          onClick={() => onToggleSnowfall(!snowfallEnabled)}
          title={`${labels.snowLabel}: ${snowfallEnabled ? labels.snowOn : labels.snowOff}`}
          aria-label={labels.snowToggleTitle}
          className={`lg-sidebar-item w-full flex items-center cursor-pointer ${
            isCompact ? 'justify-center h-10 px-0' : 'justify-between gap-2.5 px-3 py-2'
          } ${snowfallBusy ? 'opacity-60' : ''}`}
        >
          <span className={`flex items-center min-w-0 ${isCompact ? 'justify-center relative' : 'gap-2.5'}`}>
            <SnowflakeIcon
              className={`w-[17px] h-[17px] shrink-0 ${
                snowfallEnabled ? 'text-[#1D3557]' : 'text-[#767D8A]'
              }`}
            />
            {!isCompact && (
              <span className="text-[13px] font-medium truncate">{labels.snowLabel}</span>
            )}
            {isCompact && snowfallEnabled && (
              <span className="absolute -top-0.5 -right-1 w-2 h-2 rounded-full bg-[#1D3557]" />
            )}
          </span>
          {!isCompact && (
            <span
              className={`font-mono-tabular text-[10px] font-bold px-2 py-0.5 rounded-full leading-none shrink-0 ${
                snowfallEnabled
                  ? 'bg-[#1D3557] text-[#FFFFFF]'
                  : 'bg-[#E5E2D9] text-[#767D8A]'
              }`}
            >
              {snowfallEnabled ? labels.snowOn : labels.snowOff}
            </span>
          )}
        </button>

        <button
          type="button"
          role="switch"
          aria-checked={snowCapsEnabled}
          disabled={snowCapsBusy}
          onClick={() => onToggleSnowCaps(!snowCapsEnabled)}
          title={`${labels.snowCapsLabel}: ${snowCapsEnabled ? labels.snowOn : labels.snowOff}`}
          aria-label={labels.snowCapsToggleTitle}
          className={`lg-sidebar-item w-full flex items-center cursor-pointer ${
            isCompact ? 'justify-center h-10 px-0' : 'justify-between gap-2.5 px-3 py-2'
          } ${snowCapsBusy ? 'opacity-60' : ''}`}
        >
          <span className={`flex items-center min-w-0 ${isCompact ? 'justify-center relative' : 'gap-2.5'}`}>
            <SnowCapIcon
              className={`w-[17px] h-[17px] shrink-0 ${
                snowCapsEnabled ? 'text-[#1D3557]' : 'text-[#767D8A]'
              }`}
            />
            {!isCompact && (
              <span className="text-[13px] font-medium truncate">{labels.snowCapsLabel}</span>
            )}
            {isCompact && snowCapsEnabled && (
              <span className="absolute -top-0.5 -right-1 w-2 h-2 rounded-full bg-[#1D3557]" />
            )}
          </span>
          {!isCompact && (
            <span
              className={`font-mono-tabular text-[10px] font-bold px-2 py-0.5 rounded-full leading-none shrink-0 ${
                snowCapsEnabled
                  ? 'bg-[#1D3557] text-[#FFFFFF]'
                  : 'bg-[#E5E2D9] text-[#767D8A]'
              }`}
            >
              {snowCapsEnabled ? labels.snowOn : labels.snowOff}
            </span>
          )}
        </button>

        {isCompact && !isMobileDrawer && (
          <button
            type="button"
            onClick={onSwitchToTop}
            title={labels.switchToTop}
            aria-label={labels.switchToTop}
            className="lg-sidebar-icon-btn w-full h-10 cursor-pointer"
          >
            <LayoutTopbarIcon className="w-[18px] h-[18px]" />
          </button>
        )}
      </div>
    </div>
  );

  return (
    <>
      {/* Desktop Sticky Sidebar */}
      <aside
        className={`no-print hidden lg:flex flex-col shrink-0 sticky top-4 max-h-[calc(100vh-2rem)] overflow-hidden lg-sidebar-shell p-2.5 ${
          collapsed ? 'w-[72px]' : 'w-[258px]'
        }`}
      >
        {renderSidebarInner(collapsed, false)}
      </aside>

      {/* Mobile / Tablet Slide-Over Drawer */}
      {mobileOpen && (
        <div
          className="no-print lg:hidden fixed inset-0 z-50 bg-[#181A1F]/45 backdrop-blur-sm flex"
          onClick={onCloseMobile}
          role="dialog"
          aria-modal="true"
          aria-label={labels.groupCore}
        >
          <aside
            className="lg-sidebar-shell h-full w-[280px] max-w-[84vw] rounded-l-none rounded-r-2xl p-3 flex flex-col overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            {renderSidebarInner(false, true)}
          </aside>
        </div>
      )}
    </>
  );
}
