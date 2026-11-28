import React from 'react';
import { useI18n } from '../i18n';
import { useTheme } from '../lib/theme';
import type { AdminUser, Locale } from '../types/quiz';
import { quizService } from '../services/quizService';

export type AppRoute = 'student' | 'practice' | 'live' | 'admin';

interface AppHeaderProps {
  route: AppRoute;
  onNavigate: (target: AppRoute) => void;
  adminUser: AdminUser | null;
  onAdminSignOut: () => void;
}

const LOCALES: Array<{ code: Locale; label: string }> = [
  { code: 'uz', label: 'UZ' },
  { code: 'en', label: 'EN' },
  { code: 'ru', label: 'RU' },
];

export const AppHeader: React.FC<AppHeaderProps> = ({
  route,
  onNavigate,
  adminUser,
  onAdminSignOut,
}) => {
  const { locale, setLocale, t } = useI18n();
  const { theme, toggleTheme } = useTheme();

  return (
    <header className="w-full">
      {quizService.isDemo && (
        <div className="bg-[#F7EFE1] text-[#9A6316] px-4 py-2 text-center text-xs sm:text-sm font-medium">
          {t.app.demoBanner}
        </div>
      )}
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-4 sm:py-5 flex flex-wrap items-center justify-between gap-3 sm:gap-4">
        <button
          type="button"
          onClick={() => onNavigate('student')}
          className="flex items-center gap-3 text-left cursor-pointer bg-transparent p-0"
        >
          <span
            aria-hidden="true"
            className="w-9 h-9 rounded-md bg-[#1D3557] flex flex-col justify-center gap-1 px-2 shrink-0"
          >
            <span className="block h-1 w-full bg-white/95 rounded-xs" />
            <span className="block h-1 w-3.5 bg-white/90 rounded-xs" />
            <span className="block h-1 w-2.5 bg-white/60 rounded-xs" />
          </span>
          <span>
            <span className="block font-academic text-lg font-semibold text-[#181A1F] leading-tight">
              {t.app.title}
            </span>
            <span className="block text-xs text-[#767D8A] leading-tight mt-0.5">
              {t.app.subtitle}
            </span>
          </span>
        </button>

        <div className="flex flex-wrap items-center gap-2 sm:gap-3">
          <nav className="flex items-center bg-[#EFEDE6] p-1 rounded-md gap-1">
            <button
              type="button"
              onClick={() => onNavigate('student')}
              className={`px-2.5 sm:px-3 py-1.5 rounded text-xs sm:text-sm font-medium cursor-pointer transition-colors ${
                route === 'student'
                  ? 'bg-[#FFFFFF] text-[#181A1F]'
                  : 'bg-transparent text-[#4E5563] hover:text-[#181A1F]'
              }`}
            >
              {t.app.studentPortal}
            </button>
            <button
              type="button"
              onClick={() => onNavigate('practice')}
              className={`px-2.5 sm:px-3 py-1.5 rounded text-xs sm:text-sm font-medium cursor-pointer transition-colors ${
                route === 'practice'
                  ? 'bg-[#FFFFFF] text-[#181A1F]'
                  : 'bg-transparent text-[#4E5563] hover:text-[#181A1F]'
              }`}
            >
              {t.app.openPractice}
            </button>
            <button
              type="button"
              onClick={() => onNavigate('live')}
              className={`px-2.5 sm:px-3 py-1.5 rounded text-xs sm:text-sm font-medium cursor-pointer transition-colors ${
                route === 'live'
                  ? 'bg-[#FFFFFF] text-[#181A1F]'
                  : 'bg-transparent text-[#4E5563] hover:text-[#181A1F]'
              }`}
            >
              {t.app.liveArena}
            </button>
            <button
              type="button"
              onClick={() => onNavigate('admin')}
              className={`px-2.5 sm:px-3 py-1.5 rounded text-xs sm:text-sm font-medium cursor-pointer transition-colors ${
                route === 'admin'
                  ? 'bg-[#FFFFFF] text-[#181A1F]'
                  : 'bg-transparent text-[#4E5563] hover:text-[#181A1F]'
              }`}
            >
              {t.app.adminPanel}
            </button>
          </nav>

          <div
            role="group"
            aria-label="Language"
            className="flex items-center bg-[#EFEDE6] p-1 rounded-md gap-0.5"
          >
            {LOCALES.map((item) => (
              <button
                key={item.code}
                type="button"
                onClick={() => setLocale(item.code)}
                className={`px-2 sm:px-2.5 py-1 rounded text-xs font-mono-tabular font-medium cursor-pointer transition-colors ${
                  locale === item.code
                    ? 'bg-[#1D3557] text-[#FFFFFF]'
                    : 'bg-transparent text-[#4E5563] hover:text-[#181A1F]'
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={toggleTheme}
            aria-label={t.app.toggleTheme}
            title={t.app.toggleTheme}
            className="inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-md bg-[#EFEDE6] text-[#181A1F] hover:bg-[#E5E2D9] text-xs font-medium cursor-pointer transition-colors"
          >
            {theme === 'dark' ? (
              <svg
                aria-hidden="true"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
                className="w-3.5 h-3.5 shrink-0"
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
                className="w-3.5 h-3.5 shrink-0"
              >
                <path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z" />
              </svg>
            )}
            <span className="hidden sm:inline">
              {theme === 'dark' ? t.app.themeLight : t.app.themeDark}
            </span>
          </button>

          {route === 'admin' && adminUser && (
            <button type="button" onClick={onAdminSignOut} className="btn-secondary text-xs sm:text-sm py-1.5 px-3">
              {t.app.signOut}
            </button>
          )}
        </div>
      </div>
    </header>
  );
};
