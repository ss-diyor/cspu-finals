import React from 'react';

type WatermarkSize = 'sm' | 'md' | 'lg';

interface QuestionWatermarkProps {
  number: number | string;
  size?: WatermarkSize;
  className?: string;
}

const SIZE_CLASSES: Record<WatermarkSize, string> = {
  sm: '-top-1.5 left-2.5 text-4xl',
  md: '-top-2 left-3 sm:left-4 text-5xl sm:text-[58px]',
  lg: '-top-2.5 left-3.5 sm:left-5 text-6xl sm:text-7xl',
};

/**
 * Editorial ghost numeral watermark (#3, #26, #152) anchored to the top-left
 * corner of a `relative overflow-hidden` question card.
 */
export const QuestionWatermark: React.FC<QuestionWatermarkProps> = ({
  number,
  size = 'md',
  className = '',
}) => (
  <span
    aria-hidden="true"
    className={`pointer-events-none select-none absolute z-0 font-black italic tracking-tighter leading-none tabular-nums no-print ${SIZE_CLASSES[size]} ${className}`}
    style={{ color: 'var(--ink-muted)', opacity: 0.15 }}
  >
    #{number}
  </span>
);

interface QuestionIndexLabelProps {
  label: string;
  number: number | string;
  total?: number | null;
  size?: 'sm' | 'md';
}

/**
 * Clean foreground eyebrow paired with QuestionWatermark (replaces tinted pills).
 */
export const QuestionIndexLabel: React.FC<QuestionIndexLabelProps> = ({
  label,
  number,
  total,
  size = 'md',
}) => (
  <span
    className={`inline-flex items-baseline gap-1.5 font-semibold uppercase tracking-wider text-[#767D8A] ${
      size === 'sm' ? 'text-[11px]' : 'text-xs'
    }`}
  >
    <span>{label}</span>
    <span
      className={`font-mono-tabular font-bold text-[#181A1F] ${
        size === 'sm' ? 'text-xs' : 'text-sm'
      }`}
    >
      {number}
    </span>
    {total != null && (
      <span className="font-mono-tabular text-xs font-medium text-[#767D8A]">/ {total}</span>
    )}
  </span>
);
