import React from 'react';
import { useI18n } from '../i18n';
import type { SiteAppearanceConfig } from '../types/quiz';
import { BrandLogo } from './BrandLogo';

interface MaintenanceScreenProps {
  config: SiteAppearanceConfig;
}

export const MaintenanceScreen: React.FC<MaintenanceScreenProps> = ({ config }) => {
  const { t } = useI18n();

  const title = config.maintenance_title.trim() || t.appearance.maintDefaultTitle;
  const message = config.maintenance_message.trim() || t.appearance.maintDefaultMessage;
  const eta = config.maintenance_eta.trim();

  return (
    <main className="w-full max-w-2xl mx-auto px-4 sm:px-6 py-12 sm:py-20">
      <section className="sheet rounded-2xl p-7 sm:p-10 text-center space-y-6">
        <div className="flex flex-col items-center gap-3">
          <BrandLogo mode="once" className="w-12 h-12" />
          <span className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-[#F7EFE1] text-[#9A6316] font-mono-tabular text-[11px] font-semibold uppercase tracking-wider">
            <span
              aria-hidden="true"
              className="w-2 h-2 rounded-full animate-pulse"
              style={{ backgroundColor: 'var(--warning)' }}
            />
            <span>{t.appearance.maintStatusBadge}</span>
          </span>
        </div>

        <div className="space-y-3">
          <h1 className="font-academic text-2xl sm:text-3xl font-bold text-[#181A1F] leading-tight">
            {title}
          </h1>
          <p className="text-sm sm:text-base text-[#4E5563] leading-relaxed max-w-xl mx-auto">
            {message}
          </p>
        </div>

        {eta && (
          <div className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#EFEDE6] text-xs sm:text-sm text-[#181A1F]">
            <svg
              aria-hidden="true"
              viewBox="0 0 24 24"
              className="w-4 h-4 text-[#1D3557] shrink-0"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <circle cx="12" cy="12" r="9" />
              <path d="M12 7v5l3 2" />
            </svg>
            <span className="text-[#767D8A]">{t.appearance.maintEtaDisplay}:</span>
            <span className="font-mono-tabular font-semibold">{eta}</span>
          </div>
        )}

        <div className="pt-2">
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="btn-primary text-sm px-6 py-2.5"
          >
            {t.adminPro.refreshBtn}
          </button>
        </div>
      </section>
    </main>
  );
};
