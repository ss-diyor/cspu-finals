import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useI18n } from '../i18n';
import { useTheme } from '../lib/theme';
import type { LiveGameView } from '../types/quiz';
import { quizService } from '../services/quizService';
import {
  LiveBoard,
  LiveCelebrateControls,
  readLiveSoundEnabled,
  writeLiveSoundEnabled,
} from '../components/live/LiveBoard';
import { BrandLogo } from '../components/BrandLogo';
import { BrandLoader } from '../components/BrandLoader';
import { LiveReactionOverlay } from '../components/live/LiveReactions';
import { playCongratulateFanfare, unlockAudio } from '../lib/avatarSounds';
import { useLiveReactionFeed } from '../lib/liveReactions';
import { useLiveArenaMusic } from '../lib/lobbyMusic';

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
  const [confettiBurst, setConfettiBurst] = useState(1);
  const [congratulatedCount, setCongratulatedCount] = useState(0);
  const [soundEnabled, setSoundEnabled] = useState<boolean>(readLiveSoundEnabled);

  const arenaMusic = useLiveArenaMusic({
    phase: view?.phase,
    enabled: soundEnabled,
    pin,
    role: 'display',
    questionIndex: view?.question?.index ?? view?.question_index ?? -1,
    questionEndsAt: view?.question?.ends_at ?? null,
    questionTimeSec: view?.question?.time_sec ?? view?.question_time_sec ?? 20,
    serverOffsetMs,
    isPaused: Boolean(view?.is_paused),
  });

  const liveReactions = useLiveReactionFeed(pin);

  const inFlightRef = useRef(false);
  const queuedRef = useRef(false);
  const burstTimerRef = useRef<number | null>(null);
  const lastBurstFetchRef = useRef(0);

  const fetchDisplay = useCallback(async () => {
    if (inFlightRef.current) {
      queuedRef.current = true;
      return;
    }
    inFlightRef.current = true;
    try {
      const next = await quizService.liveGetView(pin, 'display');
      setServerOffsetMs(Date.parse(next.server_now) - Date.now());
      setView(next);
      setError(null);
    } catch (err) {
      setError(errorText(err));
    } finally {
      setLoading(false);
      inFlightRef.current = false;
      if (queuedRef.current) {
        queuedRef.current = false;
        void fetchDisplay();
      }
    }
  }, [pin, errorText]);

  useEffect(() => {
    void fetchDisplay();
    const unsub = quizService.subscribeLiveGamePulse(pin, (event) => {
      if (event === 'answer' || event === 'player_joined') {
        const elapsed = Date.now() - lastBurstFetchRef.current;
        if (elapsed >= 400) {
          lastBurstFetchRef.current = Date.now();
          void fetchDisplay();
        } else if (burstTimerRef.current === null) {
          burstTimerRef.current = window.setTimeout(() => {
            burstTimerRef.current = null;
            lastBurstFetchRef.current = Date.now();
            void fetchDisplay();
          }, 400 - elapsed);
        }
        return;
      }

      if (burstTimerRef.current !== null) {
        window.clearTimeout(burstTimerRef.current);
        burstTimerRef.current = null;
      }
      void fetchDisplay();
    });
    const poll = window.setInterval(() => {
      if (typeof document !== 'undefined' && document.hidden) return;
      void fetchDisplay();
    }, 7000);
    return () => {
      unsub();
      window.clearInterval(poll);
      if (burstTimerRef.current !== null) {
        window.clearTimeout(burstTimerRef.current);
        burstTimerRef.current = null;
      }
    };
  }, [pin, fetchDisplay]);

  const handleCongratulate = () => {
    setConfettiBurst((n) => n + 1);
    setCongratulatedCount((c) => c + 1);
    if (!soundEnabled) {
      setSoundEnabled(true);
      writeLiveSoundEnabled(true);
    }
    playCongratulateFanfare(view?.top[0]?.avatar);
  };

  const handleToggleSound = () => {
    const next = !soundEnabled;
    setSoundEnabled(next);
    writeLiveSoundEnabled(next);
    if (next) unlockAudio();
  };

  return (
    <div
      onClick={() => unlockAudio()}
      className="min-h-dvh bg-[#F6F5F0] text-[#181A1F] flex flex-col"
    >
      {/* Minimal Projector Top Strip */}
      <div className="max-w-[1920px] w-full mx-auto px-4 sm:px-8 xl:px-10 pt-4 pb-2 flex items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <BrandLogo mode="once" className="w-8 h-8 shrink-0" />
          <span className="font-academic text-lg font-semibold text-[#181A1F]">{t.app.title}</span>
          <span className="px-2.5 py-0.5 rounded bg-[#E7EEF6] text-[#1D3557] font-mono-tabular text-xs font-semibold">
            PIN {pin}
          </span>
        </div>

        <div className="flex items-center gap-2">
          {(view?.phase === 'lobby' || view?.phase === 'question') &&
            soundEnabled &&
            arenaMusic.autoplayBlocked && (
              <button
                type="button"
                onClick={() => {
                  unlockAudio();
                  arenaMusic.retryPlay();
                }}
                className="buzz-c2 px-3 py-1.5 rounded-md text-xs font-bold cursor-pointer"
              >
                {t.live.tapToPlayMusic}
              </button>
            )}
          <button
            type="button"
            onClick={handleToggleSound}
            className={`px-3 py-1.5 rounded-md text-xs font-medium cursor-pointer transition-colors ${
              soundEnabled
                ? 'bg-[#E7EEF6] text-[#1D3557]'
                : 'bg-[#EFEDE6] text-[#767D8A]'
            }`}
          >
            {soundEnabled ? t.live.soundOn : t.live.soundOff}
          </button>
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
      <main className="flex-1 max-w-[1920px] w-full mx-auto px-4 sm:px-8 xl:px-10 py-4 sm:py-6 flex flex-col justify-center gap-5">
        {loading && !view ? (
          <BrandLoader size="lg" className="py-12" />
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
          <>
            <div className="sheet rounded-2xl p-6 sm:p-10 lg:p-12">
              <LiveBoard
                view={view}
                serverOffsetMs={serverOffsetMs}
                isProjector
                confettiBurst={confettiBurst}
                isManualReplay={congratulatedCount > 0}
                soundEnabled={soundEnabled}
                onTimerExpire={() => void fetchDisplay()}
              />
            </div>

            {view.phase === 'final' && (
              <div className="pt-1 pb-2">
                <LiveCelebrateControls
                  winnerAvatar={view.top[0]?.avatar}
                  soundEnabled={soundEnabled}
                  congratulatedCount={congratulatedCount}
                  showCheerUp
                  onCongratulate={handleCongratulate}
                  onToggleSound={handleToggleSound}
                />
              </div>
            )}
          </>
        ) : null}
      </main>

      <LiveReactionOverlay reactions={liveReactions} phase={view?.phase} />
    </div>
  );
};
