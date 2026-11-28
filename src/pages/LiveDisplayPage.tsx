import React, { useCallback, useEffect, useState } from 'react';
import { useI18n } from '../i18n';
import { useTheme } from '../lib/theme';
import type { LiveGameView } from '../types/quiz';
import { quizService } from '../services/quizService';
import { LiveBoard } from '../components/live/LiveBoard';

interface LiveDisplayPageProps {
  pin: string;
  onExit: () => void;
}

export const LiveDisplayPage: React.FC<LiveDisplayPageProps> = ({ pin, onExit }) => {
  const { t, errorText } = useI18n();
  const { theme, toggleTheme } = useTheme();
  const [view, setView] = useState<LiveGameView | null>(null);
  const [serverOffsetMs, setServerOffsetMs] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchDisplay = useCallback(async () => {
    try {
      const next = await quizService.liveGetView(pin, 'display');
      setServerOffsetMs(Date.parse(next.server_now) - Date.now());
      setView(next);
      setError(null);
    } catch (err) {
      setError(errorText(err));
    } finally {
      setLoading(false);
    }
  }, [pin, errorText]);

  useEffect(() => {
    void fetchDisplay();
    const unsub = quizService.subscribeLiveGamePulse(pin, () => {
      void fetchDisplay();
    });
    const poll = window.setInterval(() => {
      void fetchDisplay();
    }, 4000);
    return () => {
      unsub();
      window.clearInterval(poll);
    };
  }, [pin, fetchDisplay]);

  return (
    <div className="min-h-dvh bg-[#F6F5F0] text-[#181A1F] flex flex-col">
      {/* Minimal Projector Top Strip */}
      <div className="max-w-7xl w-full mx-auto px-4 sm:px-8 pt-4 pb-2 flex items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <span className="font-academic text-lg font-semibold text-[#181A1F]">{t.app.title}</span>
          <span className="px-2.5 py-0.5 rounded bg-[#E7EEF6] text-[#1D3557] font-mono-tabular text-xs font-semibold">
            PIN {pin}
          </span>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={toggleTheme}
            className="px-3 py-1.5 rounded-md bg-[#EFEDE6] text-[#181A1F] hover:bg-[#E5E2D9] text-xs font-medium cursor-pointer"
          >
            {theme === 'dark' ? t.app.themeLight : t.app.themeDark}
          </button>
          <button type="button" onClick={onExit} className="btn-ghost text-xs">
            {t.live.exitDisplay}
          </button>
        </div>
      </div>

      {/* Main Projector Board */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-8 py-4 sm:py-6 flex flex-col justify-center">
        {loading && !view ? (
          <div className="text-center text-base text-[#767D8A]">{t.app.loading}</div>
        ) : error && !view ? (
          <div className="sheet rounded-xl p-10 max-w-lg mx-auto text-center space-y-4">
            <div className="font-academic text-2xl font-semibold text-[#181A1F]">
              {t.live.gameNotFound}
            </div>
            <p className="text-sm text-[#9E2A2B]">{error}</p>
            <button type="button" onClick={onExit} className="btn-secondary">
              {t.app.back}
            </button>
          </div>
        ) : view ? (
          <div className="sheet rounded-2xl p-6 sm:p-10 lg:p-12">
            <LiveBoard
              view={view}
              serverOffsetMs={serverOffsetMs}
              isProjector
              onTimerExpire={() => void fetchDisplay()}
            />
          </div>
        ) : null}
      </main>
    </div>
  );
};
