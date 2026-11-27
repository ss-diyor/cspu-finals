import React, { useEffect } from 'react';
import { useI18n } from '../i18n';

interface ModalProps {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  maxWidthClass?: string;
  children: React.ReactNode;
}

export const Modal: React.FC<ModalProps> = ({
  open,
  onClose,
  title,
  subtitle,
  maxWidthClass = 'max-w-2xl',
  children,
}) => {
  const { t } = useI18n();

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#181A1F]/45 p-4 overflow-y-auto"
      onClick={onClose}
    >
      <div
        className={`sheet w-full ${maxWidthClass} rounded-lg p-6 sm:p-8 my-auto max-h-[90vh] overflow-y-auto`}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-4 mb-6">
          <div>
            <h2 className="font-academic text-xl sm:text-2xl font-semibold text-[#181A1F] leading-snug">
              {title}
            </h2>
            {subtitle && <p className="text-sm text-[#4E5563] mt-1">{subtitle}</p>}
          </div>
          <button type="button" onClick={onClose} className="btn-secondary text-xs py-1.5 px-3 shrink-0">
            {t.app.close}
          </button>
        </div>
        {children}
      </div>
    </div>
  );
};
