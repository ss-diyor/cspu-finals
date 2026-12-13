import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useI18n } from '../i18n';
import { useTheme } from '../lib/theme';
import type { AdminUser, Locale, StudentProfile } from '../types/quiz';
import { readCachedStudentProfile, subscribeStudentAuth } from '../lib/studentAuth';
import { quizService } from '../services/quizService';
import { BrandLogo } from './BrandLogo';
import { SnowCapWrap } from './SnowCap';

export type AppRoute =
  | 'student'
  | 'practice'
  | 'live'
  | 'profile'
  | 'contact'
  | 'verify'
  | 'privacy'
  | 'terms'
  | 'approve_login'
  | 'admin';

interface AppHeaderProps {
  route: AppRoute;
  onNavigate: (target: AppRoute) => void;
  adminUser: AdminUser | null;
  onAdminSignOut: () => void;
  subtitleOverride?: string;
  hideOpenTests?: boolean;
  hideLiveArena?: boolean;
}

const LOCALES: Array<{ code: Locale; label: string; nativeName: string }> = [
  { code: 'uz', label: 'UZ', nativeName: 'Oʻzbekcha' },
  { code: 'en', label: 'EN', nativeName: 'English' },
  { code: 'ru', label: 'RU', nativeName: 'Русский' },
];

const LanguageDropdown: React.FC<{
  locale: Locale;
  onSelect: (next: Locale) => void;
  compact?: boolean;
  className?: string;
}> = ({ locale, onSelect, compact = false, className = '' }) => {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement | null>(null);
  const active = LOCALES.find((item) => item.code === locale) ?? LOCALES[0];

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: PointerEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    window.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  return (
    <div ref={rootRef} className={`relative ${className}`}>
      <button
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={`Language: ${active.nativeName}`}
        title={active.nativeName}
        onClick={() => setOpen((prev) => !prev)}
        className={`inline-flex items-center justify-center gap-1.5 cursor-pointer font-mono-tabular font-semibold ${
          open ? 'lg-chip-active' : 'lg-pill-btn'
        } ${compact ? 'h-9 px-2.5 text-[11px]' : 'px-3 py-2 text-xs'}`}
      >
        <svg
          aria-hidden="true"
          viewBox="0 0 24 24"
          className="w-3.5 h-3.5 shrink-0"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <circle cx="12" cy="12" r="9" />
          <path d="M3.6 9h16.8" />
          <path d="M3.6 15h16.8" />
          <path d="M12 3a14.5 14.5 0 0 1 0 18" />
          <path d="M12 3a14.5 14.5 0 0 0 0 18" />
        </svg>
        <span>{active.label}</span>
        <svg
          aria-hidden="true"
          viewBox="0 0 24 24"
          className={`w-3 h-3 shrink-0 opacity-75 transition-transform duration-150 ${
            open ? 'rotate-180' : ''
          }`}
          fill="none"
          stroke="currentColor"
          strokeWidth="2.4"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <path d="m6 9 6 6 6-6" />
        </svg>
      </button>

      {open && (
        <div
          role="listbox"
          aria-label="Language"
          className="lg-popover-menu absolute right-0 mt-2 w-44 rounded-2xl p-1.5 z-50 space-y-0.5"
        >
          {LOCALES.map((item) => {
            const isActive = item.code === locale;
            return (
              <button
                key={item.code}
                type="button"
                role="option"
                aria-selected={isActive}
                onClick={() => {
                  onSelect(item.code);
                  setOpen(false);
                }}
                className={`w-full flex items-center justify-between gap-2 px-3 py-2 rounded-xl text-xs font-medium cursor-pointer transition-colors ${
                  isActive
                    ? 'bg-[#E7EEF6] text-[#1D3557] font-semibold'
                    : 'text-[#181A1F] hover:bg-[#EFEDE6]'
                }`}
              >
                <span className="flex items-center gap-2 min-w-0">
                  <span
                    className={`font-mono-tabular text-[10.5px] font-bold px-1.5 py-0.5 rounded-md ${
                      isActive
                        ? 'bg-[#1D3557] text-[#FFFFFF]'
                        : 'bg-[#EFEDE6] text-[#4E5563]'
                    }`}
                  >
                    {item.label}
                  </span>
                  <span className="truncate">{item.nativeName}</span>
                </span>
                {isActive && (
                  <svg
                    aria-hidden="true"
                    viewBox="0 0 24 24"
                    className="w-3.5 h-3.5 shrink-0"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2.6"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  >
                    <polyline points="20 6 9 17 4 12" />
                  </svg>
                )}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
};

interface IndicatorRect {
  left: number;
  width: number;
  visible: boolean;
}

interface LiquidSegmentOption<T extends string> {
  value: T;
  label: string;
}

function LiquidSegmentedDock<T extends string>({
  options,
  activeValue,
  onSelect,
  variant = 'surface',
  compact = false,
  className = '',
  itemClassName = '',
  role,
  ariaLabel,
  asNav = false,
}: {
  options: Array<LiquidSegmentOption<T>>;
  activeValue: T | null;
  onSelect: (value: T) => void;
  variant?: 'surface' | 'accent';
  compact?: boolean;
  className?: string;
  itemClassName?: string;
  role?: string;
  ariaLabel?: string;
  asNav?: boolean;
}) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const btnRefs = useRef<Record<string, HTMLButtonElement | null>>({});
  const [indicator, setIndicator] = useState<IndicatorRect>({ left: 0, width: 0, visible: false });
  const [sheenX, setSheenX] = useState<number | null>(null);

  const measure = useCallback(() => {
    if (!activeValue) {
      setIndicator((prev) => (prev.visible ? { ...prev, visible: false } : prev));
      return;
    }
    const btn = btnRefs.current[activeValue];
    if (!btn) {
      setIndicator((prev) => (prev.visible ? { ...prev, visible: false } : prev));
      return;
    }
    const left = btn.offsetLeft;
    const width = btn.offsetWidth;
    if (width <= 0) return;
    setIndicator((prev) =>
      prev.left === left && prev.width === width && prev.visible
        ? prev
        : { left, width, visible: true }
    );
  }, [activeValue]);

  const labelsSignature = options.map((o) => o.label).join('|');

  useLayoutEffect(() => {
    measure();
    const el = containerRef.current;
    if (!el || typeof ResizeObserver === 'undefined') {
      window.addEventListener('resize', measure);
      return () => window.removeEventListener('resize', measure);
    }
    const ro = new ResizeObserver(() => measure());
    ro.observe(el);
    window.addEventListener('resize', measure);
    return () => {
      ro.disconnect();
      window.removeEventListener('resize', measure);
    };
  }, [measure, labelsSignature]);

  const handlePointerMove = (e: React.PointerEvent<HTMLElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    setSheenX(e.clientX - rect.left);
  };

  const handlePointerLeave = () => {
    setSheenX(null);
  };

  const lensClass =
    variant === 'accent'
      ? `lg-lens-accent${compact ? ' lg-lens-accent-compact' : ''}`
      : 'lg-lens';

  const content = (
    <>
      <span
        aria-hidden="true"
        className="lg-sheen"
        style={{
          left: sheenX === null ? '50%' : `${sheenX}px`,
          opacity: sheenX === null ? 0 : 1,
        }}
      />
      <span
        aria-hidden="true"
        className={lensClass}
        style={{
          transform: `translate3d(${indicator.left}px, 0, 0)`,
          width: `${indicator.width}px`,
          opacity: indicator.visible ? 1 : 0,
        }}
      />
      {options.map((opt) => {
        const isActive = opt.value === activeValue;
        const activeTextClass =
          variant === 'accent'
            ? isActive
              ? 'text-[#FFFFFF]'
              : 'text-[#4E5563] hover:text-[#181A1F]'
            : isActive
              ? 'text-[#181A1F]'
              : 'text-[#4E5563] hover:text-[#181A1F]';

        return (
          <button
            key={opt.value}
            ref={(node) => {
              btnRefs.current[opt.value] = node;
            }}
            type="button"
            aria-pressed={isActive}
            onClick={() => onSelect(opt.value)}
            className={`lg-item bg-transparent cursor-pointer ${itemClassName} ${activeTextClass}`}
          >
            {opt.label}
          </button>
        );
      })}
    </>
  );

  if (asNav) {
    return (
      <nav
        ref={containerRef as React.RefObject<HTMLElement>}
        aria-label={ariaLabel}
        onPointerMove={handlePointerMove}
        onPointerLeave={handlePointerLeave}
        className={`lg-dock ${className}`}
      >
        {content}
      </nav>
    );
  }

  return (
    <div
      ref={containerRef}
      role={role}
      aria-label={ariaLabel}
      onPointerMove={handlePointerMove}
      onPointerLeave={handlePointerLeave}
      className={`lg-dock ${className}`}
    >
      {content}
    </div>
  );
}

const ThemeIcon: React.FC<{ isDark: boolean; className: string }> = ({ isDark, className }) =>
  isDark ? (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
    >
      <circle cx="12" cy="12" r="4" />
      <path d="M12 2v2" />
      <path d="M12 20v2" />
      <path d="m4.93 4.93 1.41 1.41" />
      <path d="m17.66 17.66 1.41 1.41" />
      <path d="M2 12h2" />
      <path d="M20 12h2" />
      <path d="m6.34 17.66-1.41 1.41" />
      <path d="m19.07 4.93-1.41 1.41" />
    </svg>
  ) : (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
    >
      <path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z" />
    </svg>
  );

export const AppHeader: React.FC<AppHeaderProps> = ({
  route,
  onNavigate,
  adminUser,
  onAdminSignOut,
  subtitleOverride,
  hideOpenTests = false,
  hideLiveArena = false,
}) => {
  const { locale, setLocale, t } = useI18n();
  const { theme, toggleTheme } = useTheme();
  const [logoReplayKey, setLogoReplayKey] = useState(0);
  const [studentProfile, setStudentProfile] = useState<StudentProfile | null>(
    readCachedStudentProfile
  );

  useEffect(() => {
    return subscribeStudentAuth((prof) => setStudentProfile(prof));
  }, []);

  const studentShortLabel = studentProfile
    ? studentProfile.full_name.trim().split(/\s+/)[0] || studentProfile.student_code
    : t.studentProfile.navLabel;

  const navOptions: Array<LiquidSegmentOption<'student' | 'practice' | 'live'>> = [
    { value: 'student', label: t.app.studentPortal },
    ...(!hideOpenTests ? [{ value: 'practice' as const, label: t.app.openPractice }] : []),
    ...(!hideLiveArena ? [{ value: 'live' as const, label: t.app.liveArena }] : []),
  ];

  const navGridCols =
    navOptions.length === 1
      ? 'grid-cols-1'
      : navOptions.length === 2
        ? 'grid-cols-2'
        : 'grid-cols-3';

  const activeNavRoute =
    route === 'student' || route === 'practice' || route === 'live' ? route : null;

  return (
    <header className="no-print lg-header-bar w-full">
      {quizService.isDemo && (
        <div className="bg-[#F7EFE1] text-[#9A6316] px-4 py-2 text-center text-xs sm:text-sm font-medium">
          {t.app.demoBanner}
        </div>
      )}
      <div className="w-full max-w-[1920px] mx-auto px-3.5 sm:px-6 lg:px-8 xl:px-10 py-3 sm:py-4 flex flex-col sm:flex-row sm:flex-wrap sm:items-center sm:justify-between gap-2.5 sm:gap-4">
        <div className="flex items-center justify-between gap-2.5">
          <button
            type="button"
            onClick={() => {
              setLogoReplayKey((n) => n + 1);
              onNavigate('student');
            }}
            className="flex items-center gap-2.5 sm:gap-3 text-left cursor-pointer bg-transparent p-0 min-w-0"
          >
            <BrandLogo mode="once" replayKey={logoReplayKey} className="w-8 h-8 sm:w-9 sm:h-9 shrink-0" />
            <span className="min-w-0">
              <span className="block font-academic text-base sm:text-lg font-semibold text-[#181A1F] leading-tight truncate">
                {t.app.title}
              </span>
              <span className="block text-[11px] sm:text-xs text-[#767D8A] leading-tight mt-0.5 truncate">
                {subtitleOverride?.trim() || t.app.subtitle}
              </span>
            </span>
          </button>

          {/* Compact mobile-only Liquid Glass utility cluster (Profile + Language + Theme) */}
          <div className="flex sm:hidden items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => onNavigate('profile')}
              aria-label={studentShortLabel}
              title={studentShortLabel}
              className={`inline-flex items-center justify-center w-9 h-9 cursor-pointer ${
                route === 'profile' ? 'lg-chip-active' : 'lg-pill-btn'
              }`}
            >
              <svg
                aria-hidden="true"
                viewBox="0 0 24 24"
                className="w-4 h-4 shrink-0"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <circle cx="12" cy="8" r="4" />
                <path d="M4 20c0-3.5 3.6-6 8-6s8 2.5 8 6" />
              </svg>
            </button>

            <LanguageDropdown locale={locale} onSelect={setLocale} compact />

            <button
              type="button"
              onClick={toggleTheme}
              aria-label={t.app.toggleTheme}
              title={t.app.toggleTheme}
              className="lg-pill-btn inline-flex items-center justify-center w-9 h-9 cursor-pointer"
            >
              <ThemeIcon isDark={theme === 'dark'} className="w-4 h-4 shrink-0" />
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 sm:gap-3">
          {/* Main Navigation Liquid Glass Pill Dock */}
          <SnowCapWrap
            variant="button"
            className="relative w-full sm:w-auto"
            capClassName="-top-[6px] left-[10px] right-[10px]"
          >
            <LiquidSegmentedDock
              asNav
              ariaLabel="Primary navigation"
              options={navOptions}
              activeValue={activeNavRoute}
              onSelect={onNavigate}
              variant="surface"
              className={`grid ${navGridCols} sm:flex items-center w-full sm:w-auto p-1 gap-1`}
              itemClassName="min-h-[40px] sm:min-h-0 px-2.5 sm:px-3.5 py-1.5 text-xs sm:text-sm font-semibold text-center"
            />
          </SnowCapWrap>

          {/* Desktop Compact Liquid Glass Language Dropdown */}
          <LanguageDropdown locale={locale} onSelect={setLocale} className="hidden sm:block" />

          {/* Desktop Student Passport Pill */}
          <button
            type="button"
            onClick={() => onNavigate('profile')}
            className={`hidden sm:inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold cursor-pointer max-w-[150px] ${
              route === 'profile' ? 'lg-chip-active' : 'lg-pill-btn'
            }`}
          >
            <svg
              aria-hidden="true"
              viewBox="0 0 24 24"
              className="w-3.5 h-3.5 shrink-0"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <circle cx="12" cy="8" r="4" />
              <path d="M4 20c0-3.5 3.6-6 8-6s8 2.5 8 6" />
            </svg>
            <span className="truncate">{studentShortLabel}</span>
          </button>

          {/* Desktop Theme Liquid Glass Droplet Pill */}
          <button
            type="button"
            onClick={toggleTheme}
            aria-label={t.app.toggleTheme}
            title={t.app.toggleTheme}
            className="lg-pill-btn hidden sm:inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold cursor-pointer"
          >
            <ThemeIcon isDark={theme === 'dark'} className="w-3.5 h-3.5 shrink-0" />
            <span>{theme === 'dark' ? t.app.themeLight : t.app.themeDark}</span>
          </button>

          {route === 'admin' && adminUser && (
            <button
              type="button"
              onClick={onAdminSignOut}
              className="lg-pill-btn w-full sm:w-auto text-xs sm:text-sm font-semibold py-2 px-4 cursor-pointer"
            >
              {t.app.signOut}
            </button>
          )}
        </div>
      </div>
    </header>
  );
};
