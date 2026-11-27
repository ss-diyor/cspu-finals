import React from 'react';
import { useI18n } from '../i18n';
import type { AdminUser, Locale } from '../types/quiz';
import { quizService } from '../services/quizService';

interface AppHeaderProps {
  route: 'student' | 'admin';
  onNavigate: (target: 'student' | 'admin') => void;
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

  return (
    <header className="w-full">
      {quizService.isDemo && (
        <div className="bg-[#F7EFE1] text-[#9A6316] px-4 py-2 text-center text-xs sm:text-sm font-medium">
          {t.app.demoBanner}
        </div>
      )}
      <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-5 flex flex-wrap items-center justify-between gap-4">
        <button
          type="button"
          onClick={() => onNavigate('student')}
          className="flex items-center gap-3 text-left cursor-pointer bg-transparent p-0"
        >
          <span
            aria-hidden="true"
            className="w-9 h-9 rounded-md bg-[#1D3557] flex flex-col justify-center gap-1 px-2 shrink-0"
          >
            <span className="block h-1 w-full bg-[#F6F5F0] rounded-xs" />
            <span className="block h-1 w-3.5 bg-[#F6F5F0] rounded-xs" />
            <span className="block h-1 w-2.5 bg-[#C9D6E8] rounded-xs" />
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

        <div className="flex flex-wrap items-center gap-3">
          <nav className="flex items-center bg-[#EFEDE6] p-1 rounded-md gap-1">
            <button
              type="button"
              onClick={() => onNavigate('student')}
              className={`px-3 py-1.5 rounded text-sm font-medium cursor-pointer transition-colors ${
                route === 'student'
                  ? 'bg-[#FFFFFF] text-[#181A1F]'
                  : 'bg-transparent text-[#4E5563] hover:text-[#181A1F]'
              }`}
            >
              {t.app.studentPortal}
            </button>
            <button
              type="button"
              onClick={() => onNavigate('admin')}
              className={`px-3 py-1.5 rounded text-sm font-medium cursor-pointer transition-colors ${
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
                className={`px-2.5 py-1 rounded text-xs font-mono-tabular font-medium cursor-pointer transition-colors ${
                  locale === item.code
                    ? 'bg-[#1D3557] text-[#FFFFFF]'
                    : 'bg-transparent text-[#4E5563] hover:text-[#181A1F]'
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>

          {route === 'admin' && adminUser && (
            <button type="button" onClick={onAdminSignOut} className="btn-secondary text-sm py-1.5 px-3">
              {t.app.signOut}
            </button>
          )}
        </div>
      </div>
    </header>
  );
};
