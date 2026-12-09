import React, { useEffect, useState } from 'react';
import { useI18n } from '../i18n';

interface ScrollToTopButtonProps {
  hasBottomDock?: boolean;
}

export const ScrollToTopButton: React.FC<ScrollToTopButtonProps> = ({ hasBottomDock = false }) => {
  const { t } = useI18n();
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const onScroll = () => {
      setVisible(window.scrollY > 320);
    };
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  if (!visible) return null;

  return (
    <button
      type="button"
      onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
      aria-label={t.app.backToTop}
      className={`no-print lg-fab-primary right-4 sm:right-6 z-40 px-4 py-2.5 text-xs font-semibold tracking-wider uppercase cursor-pointer ${
        hasBottomDock ? 'bottom-28 sm:bottom-28 lg:bottom-24' : 'bottom-6'
      }`}
    >
      {t.app.backToTop}
    </button>
  );
};
