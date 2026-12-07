import React, { useEffect, useMemo, useState } from 'react';
import { useI18n } from '../i18n';
import type { AnnouncementTone, SiteAppearanceConfig } from '../types/quiz';
import {
  getNoticeModalVersionKey,
  isNoticeModalActive,
  isSafeCampusUrl,
} from '../lib/siteAppearance';
import { formatDateTime } from '../lib/format';

const DISMISSED_NOTICE_STORAGE_KEY = 'cspu_finals_dismissed_notice_modal_v1';

interface ImportantNoticeModalProps {
  config: SiteAppearanceConfig;
  suppressed?: boolean;
  preview?: boolean;
  onPreviewClose?: () => void;
  onInternalNavigate?: (path: string) => void;
}

interface ImportantNoticeCardProps {
  config: SiteAppearanceConfig;
  preview?: boolean;
  inlinePreview?: boolean;
  onAcknowledge: () => void;
  onInternalNavigate?: (path: string) => void;
}

const TONE_META: Record<
  AnnouncementTone,
  {
    iconBg: string;
    iconColor: string;
    badgeBg: string;
    dotColor: string;
  }
> = {
  info: {
    iconBg: 'bg-[#E7EEF6]',
    iconColor: 'text-[#1D3557]',
    badgeBg: 'bg-[#E7EEF6] text-[#1D3557]',
    dotColor: 'bg-[#1D3557]',
  },
  warning: {
    iconBg: 'bg-[#F7EFE1]',
    iconColor: 'text-[#9A6316]',
    badgeBg: 'bg-[#F7EFE1] text-[#9A6316]',
    dotColor: 'bg-[#9A6316]',
  },
  urgent: {
    iconBg: 'bg-[#F8E8E8]',
    iconColor: 'text-[#9E2A2B]',
    badgeBg: 'bg-[#F8E8E8] text-[#9E2A2B]',
    dotColor: 'bg-[#9E2A2B]',
  },
  success: {
    iconBg: 'bg-[#E5F2EC]',
    iconColor: 'text-[#1F6B48]',
    badgeBg: 'bg-[#E5F2EC] text-[#1F6B48]',
    dotColor: 'bg-[#1F6B48]',
  },
};

const NoticeToneIcon: React.FC<{ tone: AnnouncementTone; className?: string }> = ({
  tone,
  className = 'w-5 h-5',
}) => {
  const shared = {
    'aria-hidden': true as const,
    viewBox: '0 0 24 24',
    fill: 'none',
    stroke: 'currentColor',
    strokeWidth: 1.9,
    strokeLinecap: 'round' as const,
    strokeLinejoin: 'round' as const,
    className,
  };

  if (tone === 'warning') {
    return (
      <svg {...shared}>
        <path d="M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0Z" />
        <path d="M12 9v4" />
        <path d="M12 17h.01" />
      </svg>
    );
  }
  if (tone === 'urgent') {
    return (
      <svg {...shared}>
        <path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9" />
        <path d="M13.73 21a2 2 0 0 1-3.46 0" />
      </svg>
    );
  }
  if (tone === 'success') {
    return (
      <svg {...shared}>
        <circle cx="12" cy="12" r="9" />
        <path d="m9 12 2 2 4-4" />
      </svg>
    );
  }
  return (
    <svg {...shared}>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 16v-4" />
      <path d="M12 8h.01" />
    </svg>
  );
};

interface BodyBlock {
  kind: 'paragraph' | 'list';
  items: string[];
}

function parseNoticeBody(raw: string): BodyBlock[] {
  const lines = raw.split(/\r?\n/);
  const blocks: BodyBlock[] = [];
  let currentList: string[] = [];

  const flushList = () => {
    if (currentList.length > 0) {
      blocks.push({ kind: 'list', items: currentList });
      currentList = [];
    }
  };

  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed) {
      flushList();
      continue;
    }
    const bulletMatch = trimmed.match(/^(?:[-*•])\s+(.+)$/);
    if (bulletMatch) {
      currentList.push(bulletMatch[1].trim());
    } else {
      flushList();
      blocks.push({ kind: 'paragraph', items: [trimmed] });
    }
  }
  flushList();
  return blocks;
}

function readDismissedNoticeVersion(): string {
  try {
    return localStorage.getItem(DISMISSED_NOTICE_STORAGE_KEY) ?? '';
  } catch {
    return '';
  }
}

function writeDismissedNoticeVersion(versionKey: string): void {
  try {
    localStorage.setItem(DISMISSED_NOTICE_STORAGE_KEY, versionKey);
  } catch {
    // ignore storage errors
  }
}

export const ImportantNoticeCard: React.FC<ImportantNoticeCardProps> = ({
  config,
  preview = false,
  inlinePreview = false,
  onAcknowledge,
  onInternalNavigate,
}) => {
  const { t, locale } = useI18n();
  const tone = config.notice_modal_tone ?? 'info';
  const meta = TONE_META[tone] ?? TONE_META.info;

  const toneBadgeLabel =
    tone === 'warning'
      ? t.appearance.noticeModalBadgeWarning
      : tone === 'urgent'
        ? t.appearance.noticeModalBadgeUrgent
        : tone === 'success'
          ? t.appearance.noticeModalBadgeSuccess
          : t.appearance.noticeModalBadgeInfo;

  const title = config.notice_modal_title.trim() || t.appearance.noticeModalDefaultTitle;
  const blocks = useMemo(
    () => parseNoticeBody(config.notice_modal_body),
    [config.notice_modal_body]
  );
  const ackLabel = config.notice_modal_ack_label.trim() || t.appearance.noticeModalDefaultAck;
  const linkLabel = config.notice_modal_link_label.trim();
  const linkUrl = config.notice_modal_link_url.trim();
  const hasLink = Boolean(linkLabel && isSafeCampusUrl(linkUrl));
  const isInternalLink = linkUrl.startsWith('/');

  const expiresFormatted = useMemo(() => {
    if (!config.notice_modal_expires_at) return null;
    const ms = Date.parse(config.notice_modal_expires_at);
    if (!Number.isFinite(ms)) return null;
    return formatDateTime(config.notice_modal_expires_at, locale);
  }, [config.notice_modal_expires_at, locale]);

  return (
    <div
      className={`sheet rounded-2xl w-full ${
        inlinePreview ? 'max-w-xl' : 'max-w-lg max-h-[86vh]'
      } flex flex-col overflow-hidden`}
    >
      {/* Header */}
      <div className="px-6 pt-6 pb-4">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <span
              className={`w-9 h-9 rounded-xl inline-flex items-center justify-center shrink-0 ${meta.iconBg} ${meta.iconColor}`}
            >
              <NoticeToneIcon tone={tone} className="w-5 h-5" />
            </span>
            <div className="min-w-0">
              <span
                className={`inline-block text-[11px] font-semibold uppercase tracking-wider px-2.5 py-0.5 rounded-full ${meta.badgeBg}`}
              >
                {toneBadgeLabel}
              </span>
            </div>
          </div>

          {!inlinePreview && (
            <button
              type="button"
              onClick={onAcknowledge}
              aria-label={t.app.close}
              title={t.app.close}
              className="w-8 h-8 rounded-lg inline-flex items-center justify-center shrink-0 text-[#767D8A] hover:text-[#181A1F] hover:bg-[var(--bg-hover)] cursor-pointer transition-colors"
            >
              <svg
                aria-hidden="true"
                viewBox="0 0 24 24"
                className="w-4 h-4"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.1"
                strokeLinecap="round"
              >
                <path d="M18 6 6 18" />
                <path d="m6 6 12 12" />
              </svg>
            </button>
          )}
        </div>

        <h2
          id="important-notice-modal-title"
          className="font-academic text-xl sm:text-2xl font-semibold text-[#181A1F] leading-snug mt-4 break-words"
        >
          {title}
        </h2>
      </div>

      {/* Body */}
      <div className="px-6 pb-5 overflow-y-auto space-y-3">
        {blocks.length > 0 ? (
          blocks.map((block, idx) =>
            block.kind === 'list' ? (
              <ul key={idx} className="space-y-2 pl-0.5">
                {block.items.map((item, itemIdx) => (
                  <li
                    key={itemIdx}
                    className="flex items-start gap-2.5 text-sm text-[#4E5563] leading-relaxed"
                  >
                    <span
                      aria-hidden="true"
                      className={`w-1.5 h-1.5 rounded-full shrink-0 mt-2 ${meta.dotColor}`}
                    />
                    <span className="break-words">{item}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <p key={idx} className="text-sm text-[#4E5563] leading-relaxed break-words">
                {block.items[0]}
              </p>
            )
          )
        ) : (
          <p className="text-sm text-[#767D8A] leading-relaxed">
            {t.appearance.noticeModalBodyPlaceholder}
          </p>
        )}

        {expiresFormatted && (
          <div className="pt-1">
            <span className="inline-flex items-center gap-1.5 text-[11px] font-medium px-2.5 py-1 rounded-md surface-subtle text-[#4E5563]">
              <svg
                aria-hidden="true"
                viewBox="0 0 24 24"
                className="w-3.5 h-3.5 text-[#767D8A]"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.9"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <circle cx="12" cy="12" r="9" />
                <path d="M12 7v5l3 2" />
              </svg>
              <span>
                {t.appearance.noticeModalValidUntilLabel}:{' '}
                <span className="font-mono-tabular text-[#181A1F]">{expiresFormatted}</span>
              </span>
            </span>
          </div>
        )}
      </div>

      {/* Footer Actions */}
      <div className="surface-subtle px-6 py-4 flex flex-wrap items-center justify-between gap-3">
        {hasLink ? (
          isInternalLink && onInternalNavigate && !inlinePreview ? (
            <button
              type="button"
              onClick={() => {
                onAcknowledge();
                onInternalNavigate(linkUrl);
              }}
              className="btn-secondary text-xs sm:text-sm py-2 px-3.5"
            >
              {linkLabel}
            </button>
          ) : (
            <a
              href={inlinePreview ? undefined : linkUrl}
              onClick={(e) => {
                if (inlinePreview) {
                  e.preventDefault();
                } else {
                  onAcknowledge();
                }
              }}
              target={isInternalLink ? undefined : '_blank'}
              rel={isInternalLink ? undefined : 'noopener noreferrer'}
              className="btn-secondary text-xs sm:text-sm py-2 px-3.5 no-underline"
            >
              {linkLabel}
            </a>
          )
        ) : (
          <span className="text-[11px] font-medium text-[#767D8A]">
            {preview ? t.appearance.noticeModalPreviewHint : t.appearance.noticeModalOnceNote}
          </span>
        )}

        <button
          type="button"
          onClick={inlinePreview ? undefined : onAcknowledge}
          disabled={inlinePreview}
          className={`${
            tone === 'urgent' ? 'btn-danger' : 'btn-primary'
          } text-xs sm:text-sm py-2.5 px-5 ml-auto disabled:opacity-100 disabled:cursor-default`}
        >
          {ackLabel}
        </button>
      </div>
    </div>
  );
};

export const ImportantNoticeModal: React.FC<ImportantNoticeModalProps> = ({
  config,
  suppressed = false,
  preview = false,
  onPreviewClose,
  onInternalNavigate,
}) => {
  const versionKey = getNoticeModalVersionKey(config);
  const [dismissedVersion, setDismissedVersion] = useState<string>(() =>
    readDismissedNoticeVersion()
  );

  useEffect(() => {
    setDismissedVersion(readDismissedNoticeVersion());
  }, [versionKey]);

  const shouldRender = useMemo(() => {
    if (preview) return true;
    if (suppressed) return false;
    if (!isNoticeModalActive(config)) return false;
    if (dismissedVersion && dismissedVersion === versionKey) return false;
    return true;
  }, [preview, suppressed, config, dismissedVersion, versionKey]);

  const handleAcknowledge = () => {
    if (preview) {
      onPreviewClose?.();
      return;
    }
    setDismissedVersion(versionKey);
    writeDismissedNoticeVersion(versionKey);
  };

  useEffect(() => {
    if (!shouldRender) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        handleAcknowledge();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [shouldRender, preview, versionKey]);

  if (!shouldRender) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="important-notice-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          handleAcknowledge();
        }
      }}
      className="fixed inset-0 z-[75] flex items-center justify-center p-4 sm:p-6 bg-[#181A1F]/45 backdrop-blur-[3px] no-print"
    >
      <ImportantNoticeCard
        config={config}
        preview={preview}
        onAcknowledge={handleAcknowledge}
        onInternalNavigate={onInternalNavigate}
      />
    </div>
  );
};
