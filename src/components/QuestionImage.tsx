import React, { useEffect, useState } from 'react';
import { useI18n } from '../i18n';
import { normalizeImageUrl } from '../lib/imageUrl';

interface QuestionImageProps {
  url: string | null | undefined;
  maxHeightClass?: string;
  containerClassName?: string;
  zoomable?: boolean;
  showErrorState?: boolean;
  onRemove?: () => void;
}

export const QuestionImage: React.FC<QuestionImageProps> = ({
  url,
  maxHeightClass = 'max-h-80',
  containerClassName = 'rounded-md bg-[#F6F5F0] p-3',
  zoomable = false,
  showErrorState = false,
  onRemove,
}) => {
  const { t } = useI18n();
  const resolvedUrl = normalizeImageUrl(url);
  const [status, setStatus] = useState<'loading' | 'loaded' | 'error'>('loading');
  const [retryTick, setRetryTick] = useState(0);
  const [zoomOpen, setZoomOpen] = useState(false);

  useEffect(() => {
    setStatus('loading');
  }, [resolvedUrl, retryTick]);

  useEffect(() => {
    if (!zoomOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setZoomOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [zoomOpen]);

  if (!resolvedUrl) return null;

  if (status === 'error') {
    if (!showErrorState) return null;
    return (
      <div className="rounded-md bg-[#F8E8E8] text-[#9E2A2B] px-3.5 py-2.5 text-xs flex flex-wrap items-center justify-between gap-2">
        <span>{t.admin.imgLoadFailed}</span>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setRetryTick((n) => n + 1)}
            className="btn-ghost text-xs py-1 px-2 text-[#9E2A2B]"
          >
            {t.adminPro.refreshBtn}
          </button>
          {onRemove && (
            <button
              type="button"
              onClick={onRemove}
              className="btn-ghost text-xs py-1 px-2 text-[#9E2A2B]"
            >
              {t.admin.imgRemoveBtn}
            </button>
          )}
        </div>
      </div>
    );
  }

  return (
    <>
      <div className={`relative ${containerClassName}`}>
        {status === 'loading' && (
          <div className="h-32 w-full rounded bg-[#EFEDE6] animate-pulse" aria-hidden="true" />
        )}
        <img
          key={`${resolvedUrl}-${retryTick}`}
          src={resolvedUrl}
          alt=""
          referrerPolicy="no-referrer"
          loading="lazy"
          onLoad={() => setStatus('loaded')}
          onError={() => setStatus('error')}
          onClick={zoomable && status === 'loaded' ? () => setZoomOpen(true) : undefined}
          className={`${maxHeightClass} w-auto max-w-full mx-auto rounded object-contain transition-opacity duration-200 ${
            status === 'loaded' ? 'opacity-100' : 'opacity-0 h-0'
          } ${zoomable && status === 'loaded' ? 'cursor-zoom-in' : ''}`}
        />

        {onRemove && status === 'loaded' && (
          <button
            type="button"
            onClick={onRemove}
            title={t.admin.imgRemoveBtn}
            aria-label={t.admin.imgRemoveBtn}
            className="no-print absolute top-2 right-2 w-7 h-7 rounded-lg bg-[#FFFFFF]/90 hover:bg-[#F8E8E8] text-[#4E5563] hover:text-[#9E2A2B] inline-flex items-center justify-center shadow-sm cursor-pointer transition-colors"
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

      {zoomOpen && (
        <div
          role="dialog"
          aria-modal="true"
          onClick={() => setZoomOpen(false)}
          className="no-print fixed inset-0 z-50 bg-[#181A1F]/80 backdrop-blur-sm p-4 sm:p-8 flex items-center justify-center cursor-zoom-out"
        >
          <img
            src={resolvedUrl}
            alt=""
            referrerPolicy="no-referrer"
            onClick={(e) => e.stopPropagation()}
            className="max-h-[90vh] max-w-[94vw] w-auto rounded-lg object-contain bg-[#FFFFFF] p-2 shadow-2xl cursor-default"
          />
        </div>
      )}
    </>
  );
};
