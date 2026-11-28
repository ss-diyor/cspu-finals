import React from 'react';
import { useI18n } from '../i18n';
import { BrandLogo } from './BrandLogo';

interface BrandLoaderProps {
  label?: string;
  size?: 'sm' | 'md' | 'lg';
  className?: string;
}

const SIZE_CLASSES: Record<'sm' | 'md' | 'lg', string> = {
  sm: 'w-10 h-10',
  md: 'w-14 h-14',
  lg: 'w-16 h-16 sm:w-20 sm:h-20',
};

export const BrandLoader: React.FC<BrandLoaderProps> = ({
  label,
  size = 'md',
  className = '',
}) => {
  const { t } = useI18n();
  return (
    <div
      role="status"
      aria-live="polite"
      className={`flex flex-col items-center justify-center gap-3.5 text-center ${className}`}
    >
      <BrandLogo mode="loop" className={SIZE_CLASSES[size]} />
      <span className="text-sm text-[#767D8A] font-medium">{label ?? t.app.loading}</span>
    </div>
  );
};
