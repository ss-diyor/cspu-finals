import React, { useEffect, useState } from 'react';
import type { AnnouncementBannerConfig, AnnouncementTone } from '../types/quiz';
import { isAnnouncementActive } from '../lib/backupAndRoster';

const DISMISSED_STORAGE_KEY = 'cspu_finals_dismissed_announcement_v1';

interface AnnouncementBannerProps {
  config: AnnouncementBannerConfig | null;
  suppressed?: boolean;
  preview?: boolean;
  onInternalNavigate?: (path: string) => void;
  dismissLabel?: string;
}

const TONE_STYLES: Record<
  AnnouncementTone,
  { bar: string; badge: string; link: string; accent: string }
> = {
  info: {
    bar: 'bg-[#E7EEF6] text-[#181A1F]',
    badge: 'bg-[#1D3557] text-[#FFFFFF]',
    link: 'text-[#1D3557] hover:underline',
    accent: '#1D3557',
  },
  success: {
    bar: 'bg-[#E5F2EC] text-[#181A1F]',
    badge: 'bg-[#1F6B48] text-[#FFFFFF]',
    link: 'text-[#1F6B48] hover:underline',
    accent: '#1F6B48',
  },
  warning: {
    bar: 'bg-[#F7EFE1] text-[#181A1F]',
    badge: 'bg-[#9A6316] text-[#FFFFFF]',
    link: 'text-[#9A6316] hover:underline',
    accent: '#9A6316',
  },
  urgent: {
    bar: 'bg-[#F8E8E8] text-[#181A1F]',
    badge: 'bg-[#9E2A2B] text-[#FFFFFF]',
    link: 'text-[#9E2A2B] hover:underline',
    accent: '#9E2A2B',
  },
};

function readDismissedVersion(): string {
  try {
    return localStorage.getItem(DISMISSED_STORAGE_KEY) ?? '';
  } catch {
    return '';
  }
}

function isSafeLinkUrl(raw: string): boolean {
  const trimmed = raw.trim();
  if (!trimmed) return false;
  if (trimmed.startsWith('/')) return true;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export const AnnouncementBanner: React.FC<AnnouncementBannerProps> = ({
  config,
  suppressed = false,
  preview = false,
  onInternalNavigate,
  dismissLabel = 'Close',
}) => {
  const [dismissedAt, setDismissedAt] = useState<string>(() => readDismissedVersion());

  useEffect(() => {
    setDismissedAt(readDismissedVersion());
  }, [config?.updated_at]);

  if (suppressed || !config) return null;
  if (!preview && !isAnnouncementActive(config)) return null;
  if (!preview && config.dismissible && dismissedAt && dismissedAt === config.updated_at) {
    return null;
  }

  const style = TONE_STYLES[config.tone] ?? TONE_STYLES.info;
  const hasLink = Boolean(config.link_label.trim() && isSafeLinkUrl(config.link_url));
  const linkUrl = config.link_url.trim();
  const isInternal = linkUrl.startsWith('/');

  const handleDismiss = () => {
    if (preview) return;
    setDismissedAt(config.updated_at);
    try {
      localStorage.setItem(DISMISSED_STORAGE_KEY, config.updated_at);
    } catch {
      // ignore storage errors
    }
  };

  return (
    <div
      role="status"
      aria-live="polite"
      className={`${preview ? 'rounded-xl' : 'no-print'} ${style.bar} relative overflow-hidden`}
    >
      <span
        aria-hidden="true"
        className="absolute left-0 top-0 bottom-0 w-1"
        style={{ backgroundColor: style.accent }}
      />
      <div
        className={`${
          preview
            ? 'px-4 py-3'
            : 'w-full max-w-[1920px] mx-auto px-3.5 sm:px-6 lg:px-8 xl:px-10 py-2.5'
        } flex items-center justify-between gap-3`}
      >
        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 min-w-0 text-xs sm:text-sm leading-snug">
          <span
            aria-hidden="true"
            className="w-6 h-6 rounded-md inline-flex items-center justify-center shrink-0"
            style={{ backgroundColor: style.accent, color: '#FFFFFF' }}
          >
            <svg
              viewBox="0 0 24 24"
              className="w-3.5 h-3.5"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d="M3 11v2a1 1 0 0 0 1 1h2l5 4V6L6 10H4a1 1 0 0 0-1 1Z" />
              <path d="M15.5 8.5a5 5 0 0 1 0 7" />
              <path d="M18.5 6a8.5 8.5 0 0 1 0 12" />
            </svg>
          </span>

          {config.title.trim() && (
            <span className={`px-2 py-0.5 rounded text-[11px] font-semibold shrink-0 ${style.badge}`}>
              {config.title.trim()}
            </span>
          )}

          {config.message.trim() && (
            <span className="font-medium text-[#181A1F] break-words">{config.message.trim()}</span>
          )}

          {hasLink &&
            (isInternal && onInternalNavigate ? (
              <button
                type="button"
                onClick={() => onInternalNavigate(linkUrl)}
                className={`font-semibold cursor-pointer bg-transparent p-0 shrink-0 ${style.link}`}
              >
                {config.link_label.trim()}
              </button>
            ) : (
              <a
                href={linkUrl}
                target={isInternal ? undefined : '_blank'}
                rel={isInternal ? undefined : 'noopener noreferrer'}
                className={`font-semibold shrink-0 ${style.link}`}
              >
                {config.link_label.trim()}
              </a>
            ))}
        </div>

        {config.dismissible && (
          <button
            type="button"
            onClick={handleDismiss}
            aria-label={dismissLabel}
            title={dismissLabel}
            className="w-7 h-7 rounded-lg inline-flex items-center justify-center shrink-0 text-[#4E5563] hover:text-[#181A1F] hover:bg-[#FFFFFF]/60 cursor-pointer transition-colors"
          >
            <svg
              aria-hidden="true"
              viewBox="0 0 24 24"
              className="w-3.5 h-3.5"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.2"
              strokeLinecap="round"
            >
              <path d="M18 6 6 18" />
              <path d="m6 6 12 12" />
            </svg>
          </button>
        )}
      </div>
    </div>
  );
};
