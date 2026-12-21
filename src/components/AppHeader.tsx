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
  | 'backup'
  | 'approve_login'
  | 'admin';

type CenterNavKey = 'home' | 'otp' | 'practice' | 'live';

interface AppHeaderProps {
  route: AppRoute;
  onNavigate: (target: AppRoute) => void;
  onOpenOtpJoin: () => void;
  otpActive?: boolean;
  adminUser: AdminUser | null;
  onAdminSignOut: () => void;
  subtitleOverride?: string;
  hideOpenTests?: boolean;
  hideLiveArena?: boolean;
  compactDesktop?: boolean;
}

const LOCALES: Array<{ code: Locale; label: string; nativeName: string }> = [
  { code: 'uz', label: 'UZ', nativeName: 'Oʻzbekcha' },
  { code: 'en', label: 'EN', nativeName: 'English' },
  { code: 'ru', label: 'RU', nativeName: 'Русский' },
];

const LanguageDropdown: React.FC<{
  locale: Locale;
  onSelect: (next: Locale) => void;
}> = ({ locale, onSelect }) => {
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
    <div ref={rootRef} className="relative">
      <button
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={`Language: ${active.nativeName}`}
        title={active.nativeName}
        onClick={() => setOpen((prev) => !prev)}
        className={`ag-util-btn inline-flex items-center justify-center gap-1.5 px-3 font-mono-tabular text-[11px] font-bold cursor-pointer ${
          open ? 'is-open' : ''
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
          <circle cx="12" cy="12" r="9" />
          <path d="M3.6 9h16.8" />
          <path d="M3.6 15h16.8" />
          <path d="M12 3a14.5 14.5 0 0 1 0 18" />
          <path d="M12 3a14.5 14.5 0 0 0 0 18" />
        </svg>
        <span>{active.label}</span>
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

const CenterNavTrack: React.FC<{
  options: Array<{ value: CenterNavKey; label: string }>;
  activeValue: CenterNavKey | null;
  onSelect: (value: CenterNavKey) => void;
  compactDesktop?: boolean;
}> = ({ options, activeValue, onSelect, compactDesktop = false }) => {
  const trackRef = useRef<HTMLElement | null>(null);
  const btnRefs = useRef<Record<string, HTMLButtonElement | null>>({});
  const [indicator, setIndicator] = useState<IndicatorRect>({ left: 0, width: 0, visible: false });

  const measure = useCallback(() => {
    if (!activeValue) {
      setIndicator((prev) => (prev.visible ? { ...prev, visible: false } : prev));
      return;
    }
    const btn = btnRefs.current[activeValue];
    if (!btn || btn.offsetWidth <= 0) {
      setIndicator((prev) => (prev.visible ? { ...prev, visible: false } : prev));
      return;
    }
    const left = btn.offsetLeft;
    const width = btn.offsetWidth;
    setIndicator((prev) =>
      prev.left === left && prev.width === width && prev.visible
        ? prev
        : { left, width, visible: true }
    );
  }, [activeValue]);

  const sig = options.map((o) => o.label).join('|');

  useLayoutEffect(() => {
    measure();
    const el = trackRef.current;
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
  }, [measure, sig]);

  return (
    <nav
      ref={trackRef}
      aria-label="Primary navigation"
      className={`ag-nav-track flex items-center gap-0.5 sm:gap-1 w-full ${
        compactDesktop ? 'xl:w-auto' : 'lg:w-auto'
      } overflow-x-auto no-scrollbar`}
    >
      <span
        aria-hidden="true"
        className="ag-nav-lens"
        style={{
          transform: `translate3d(${indicator.left}px, 0, 0)`,
          width: `${indicator.width}px`,
          opacity: indicator.visible ? 1 : 0,
        }}
      />
      {options.map((opt) => {
        const isActive = opt.value === activeValue;
        return (
          <button
            key={opt.value}
            ref={(node) => {
              btnRefs.current[opt.value] = node;
            }}
            type="button"
            aria-current={isActive ? 'page' : undefined}
            onClick={() => onSelect(opt.value)}
            className={`ag-nav-item flex-1 ${
              compactDesktop ? 'xl:flex-none' : 'lg:flex-none'
            } bg-transparent cursor-pointer px-3 sm:px-3.5 lg:px-4 py-2 text-xs sm:text-[13px] text-center ${
              isActive ? 'is-active font-bold' : 'font-semibold'
            }`}
          >
            {opt.label}
          </button>
        );
      })}
    </nav>
  );
};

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
  onOpenOtpJoin,
  otpActive = false,
  adminUser,
  onAdminSignOut,
  subtitleOverride,
  hideOpenTests = false,
  hideLiveArena = false,
  compactDesktop = false,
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

  const navOptions: Array<{ value: CenterNavKey; label: string }> = [
    { value: 'home', label: t.app.navHome },
    { value: 'otp', label: t.app.studentPortal },
    ...(!hideOpenTests ? [{ value: 'practice' as const, label: t.app.openPractice }] : []),
    ...(!hideLiveArena ? [{ value: 'live' as const, label: t.app.liveArena }] : []),
  ];

  const activeNavKey: CenterNavKey | null =
    route === 'practice'
      ? 'practice'
      : route === 'live'
        ? 'live'
        : route === 'student'
          ? otpActive
            ? 'otp'
            : 'home'
          : null;

  const handleSelectNav = (key: CenterNavKey) => {
    if (key === 'home') {
      onNavigate('student');
    } else if (key === 'otp') {
      onOpenOtpJoin();
    } else if (key === 'practice') {
      onNavigate('practice');
    } else if (key === 'live') {
      onNavigate('live');
    }
  };

  return (
    <header className="no-print ag-header-wrap w-full">
      {quizService.isDemo && (
        <div className="pointer-events-auto bg-[#F7EFE1] text-[#9A6316] px-4 py-1.5 text-center text-xs sm:text-sm font-medium">
          {t.app.demoBanner}
        </div>
      )}

      <div className="w-full max-w-[1920px] mx-auto px-3.5 sm:px-6 lg:px-8 xl:px-10 pt-3 pb-1.5">
        <div
          className={`ag-floating-nav ${
            compactDesktop
              ? 'ag-floating-nav-xl px-3 sm:px-4 py-2.5 flex flex-col xl:grid xl:grid-cols-[1fr_auto_1fr] xl:items-center gap-2.5 xl:gap-4'
              : 'px-3 sm:px-4 py-2.5 flex flex-col lg:grid lg:grid-cols-[1fr_auto_1fr] lg:items-center gap-2.5 lg:gap-4'
          }`}
        >
          {/* Top Row (Mobile/Tablet) + Left Brand Column (Desktop) */}
          <div className="flex items-center justify-between gap-2.5 min-w-0">
            <button
              type="button"
              onClick={() => {
                setLogoReplayKey((n) => n + 1);
                onNavigate('student');
              }}
              className="flex items-center gap-2.5 sm:gap-3 text-left cursor-pointer bg-transparent p-0 min-w-0"
            >
              <BrandLogo
                mode="once"
                replayKey={logoReplayKey}
                className="w-9 h-9 shrink-0 rounded-xl shadow-sm"
              />
              <span className="min-w-0">
                <span className="block font-academic text-[15px] sm:text-base font-bold text-[#181A1F] leading-tight truncate">
                  {t.app.title}
                </span>
                <span className="block font-mono-tabular text-[9.5px] sm:text-[10px] font-semibold uppercase tracking-[0.06em] text-[#767D8A] leading-tight mt-0.5 truncate">
                  {subtitleOverride?.trim() || t.app.subtitle}
                </span>
              </span>
            </button>

            {/* Mobile/Tablet Utility Cluster (Language + Theme + Profil CTA) */}
            <div className={`flex ${compactDesktop ? 'xl:hidden' : 'lg:hidden'} items-center gap-1.5 shrink-0`}>
              <LanguageDropdown locale={locale} onSelect={setLocale} />

              <button
                type="button"
                onClick={toggleTheme}
                aria-label={t.app.toggleTheme}
                title={t.app.toggleTheme}
                className="ag-util-btn inline-flex items-center justify-center w-[38px] h-[38px] cursor-pointer"
              >
                <ThemeIcon isDark={theme === 'dark'} className="w-4 h-4 shrink-0" />
              </button>

              <button
                type="button"
                onClick={() => onNavigate('profile')}
                className={`ag-profile-cta inline-flex items-center justify-center gap-1.5 px-3 sm:px-4 text-xs font-bold cursor-pointer max-w-[126px] ${
                  route === 'profile' ? 'is-active' : ''
                }`}
              >
                <svg
                  aria-hidden="true"
                  viewBox="0 0 24 24"
                  className="w-3.5 h-3.5 shrink-0"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <circle cx="12" cy="8" r="4" />
                  <path d="M4 20c0-3.5 3.6-6 8-6s8 2.5 8 6" />
                </svg>
                <span className="truncate">{studentShortLabel}</span>
              </button>

              {route === 'admin' && adminUser && (
                <button
                  type="button"
                  onClick={onAdminSignOut}
                  className="ag-util-btn inline-flex items-center justify-center px-3 text-xs font-semibold cursor-pointer"
                >
                  {t.app.signOut}
                </button>
              )}
            </div>
          </div>

          {/* Center Navigation Pill Track */}
          <div className={`w-full ${compactDesktop ? 'xl:w-auto xl:justify-self-center' : 'lg:w-auto lg:justify-self-center'}`}>
            <SnowCapWrap
              variant="button"
              className={`relative block w-full ${compactDesktop ? 'xl:w-auto' : 'lg:w-auto'}`}
              capClassName="-top-[6px] left-[12px] right-[12px]"
            >
              <CenterNavTrack
                options={navOptions}
                activeValue={activeNavKey}
                onSelect={handleSelectNav}
                compactDesktop={compactDesktop}
              />
            </SnowCapWrap>
          </div>

          {/* Desktop Right Utility Cluster (Language + Theme + Solid Accent Profil CTA) */}
          <div className={`hidden ${compactDesktop ? 'xl:flex' : 'lg:flex'} items-center justify-end gap-2 shrink-0`}>
            <LanguageDropdown locale={locale} onSelect={setLocale} />

            <button
              type="button"
              onClick={toggleTheme}
              aria-label={t.app.toggleTheme}
              title={t.app.toggleTheme}
              className="ag-util-btn inline-flex items-center justify-center w-[38px] h-[38px] cursor-pointer"
            >
              <ThemeIcon isDark={theme === 'dark'} className="w-4 h-4 shrink-0" />
            </button>

            <button
              type="button"
              onClick={() => onNavigate('profile')}
              className={`ag-profile-cta inline-flex items-center justify-center gap-1.5 px-4 text-[13px] font-bold cursor-pointer max-w-[160px] ${
                route === 'profile' ? 'is-active' : ''
              }`}
            >
              <svg
                aria-hidden="true"
                viewBox="0 0 24 24"
                className="w-3.5 h-3.5 shrink-0"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.2"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <circle cx="12" cy="8" r="4" />
                <path d="M4 20c0-3.5 3.6-6 8-6s8 2.5 8 6" />
              </svg>
              <span className="truncate">{studentShortLabel}</span>
            </button>

            {route === 'admin' && adminUser && (
              <button
                type="button"
                onClick={onAdminSignOut}
                className="ag-util-btn inline-flex items-center justify-center px-3.5 text-xs font-semibold cursor-pointer"
              >
                {t.app.signOut}
              </button>
            )}
          </div>
        </div>
      </div>
    </header>
  );
};
