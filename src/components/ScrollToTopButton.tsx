import React, { useEffect, useState } from 'react';
import { useI18n } from '../i18n';

export const ScrollToTopButton: React.FC = () => {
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
      onClick={() => window.scrollTo(0, 0)}
      aria-label={t.app.backToTop}
      className="fixed bottom-6 right-6 z-40 px-4 py-2.5 rounded-md bg-[#1D3557] text-[#FFFFFF] text-xs font-medium tracking-wide uppercase cursor-pointer hover:bg-[#142742] transition-colors"
      style={{
        boxShadow: '0 4px 16px rgba(24, 26, 31, 0.16)',
      }}
    >
      {t.app.backToTop}
    </button>
  );
};
