import React, { useEffect, useRef, useState } from 'react';
import { useI18n } from '../../i18n';
import type { LiveGameView } from '../../types/quiz';
import { TimerBar } from '../TimerBar';
import { BrandLogo } from '../BrandLogo';
import { LiveAvatar, LiveOptionShape } from './LiveAvatars';
import {
  playAvatarSound,
  playPodiumCelebration,
} from '../../lib/avatarSounds';

const SAVED_LIVE_SOUND_KEY = 'cspu_finals_live_sound';

export function readLiveSoundEnabled(): boolean {
  try {
    return localStorage.getItem(SAVED_LIVE_SOUND_KEY) !== 'off';
  } catch {
    return true;
  }
}

export function writeLiveSoundEnabled(enabled: boolean): void {
  try {
    localStorage.setItem(SAVED_LIVE_SOUND_KEY, enabled ? 'on' : 'off');
  } catch {
    // ignore
  }
}

interface LiveCelebrateControlsProps {
  winnerAvatar?: number;
  soundEnabled: boolean;
  congratulatedCount: number;
  onCongratulate: () => void;
  onToggleSound: () => void;
}

export const LiveCelebrateControls: React.FC<LiveCelebrateControlsProps> = ({
  soundEnabled,
  congratulatedCount,
  onCongratulate,
  onToggleSound,
}) => {
  const { t } = useI18n();
  return (
    <div className="flex flex-wrap items-center justify-center gap-2.5">
      <button
        type="button"
        onClick={onCongratulate}
        className="buzz-tile buzz-c2 px-5 py-2.5 rounded-lg text-sm font-bold cursor-pointer"
      >
        {congratulatedCount > 0 ? t.live.celebrateAgain : t.live.congratulate}
      </button>
      <button
        type="button"
        onClick={onToggleSound}
        className={`px-3.5 py-2.5 rounded-lg text-xs font-medium cursor-pointer transition-colors ${
          soundEnabled
            ? 'bg-[#E7EEF6] text-[#1D3557]'
            : 'bg-[#EFEDE6] text-[#767D8A]'
        }`}
      >
        {soundEnabled ? t.live.soundOn : t.live.soundOff}
      </button>
    </div>
  );
};

interface LiveBoardProps {
  view: LiveGameView;
  serverOffsetMs: number;
  isProjector?: boolean;
  onTimerExpire?: () => void;
  confettiBurst?: number;
  isManualReplay?: boolean;
  soundEnabled?: boolean;
}

const OPTION_LETTERS = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'];

export const LiveBoard: React.FC<LiveBoardProps> = ({
  view,
  serverOffsetMs,
  isProjector = false,
  onTimerExpire,
  confettiBurst = 1,
  isManualReplay = false,
  soundEnabled = true,
}) => {
  const { t } = useI18n();
  const q = view.question;

  const [autoBurst, setAutoBurst] = useState(0);
  const celebratedPinRef = useRef<string | null>(null);

  // Automatically trigger podium entrance sound when entering the final phase
  useEffect(() => {
    if (view.phase !== 'final') {
      celebratedPinRef.current = null;
      return;
    }
    const key = `${view.pin}:final`;
    if (celebratedPinRef.current === key) return;
    celebratedPinRef.current = key;
    setAutoBurst((n) => n + 1);
    if (soundEnabled) {
      playPodiumCelebration(view.top[0]?.avatar);
    }
  }, [view.phase, view.pin, view.top, soundEnabled]);

  const effectiveBurst = confettiBurst + autoBurst;

  // 1. LOBBY — 6-DIGIT COLORED PIN KEYS + ANIMATED AVATAR CHIPS
  if (view.phase === 'lobby') {
    const digits = view.pin.split('');
    return (
      <div className="space-y-8 text-center py-4 sm:py-6">
        <div className="space-y-4">
          <BrandLogo
            mode={isProjector ? 'loop' : 'once'}
            className={
              isProjector
                ? 'w-16 h-16 sm:w-20 sm:h-20 mx-auto'
                : 'w-12 h-12 sm:w-14 sm:h-14 mx-auto'
            }
          />
          <div className="space-y-3">
            <div className="text-xs sm:text-sm uppercase tracking-wider font-medium text-[#4E5563]">
              {t.live.joinWithPinAt.replace('{host}', window.location.host)}
            </div>
            <div
              aria-label={`PIN ${view.pin}`}
              className="flex items-center justify-center gap-2 sm:gap-3.5 flex-wrap py-2"
            >
              {digits.map((d, i) => (
                <span
                  key={`${view.pin}-d-${i}`}
                  className={`buzz-dg buzz-anim-drop buzz-dg-${i % 4} font-mono-tabular font-bold rounded-xl px-3.5 sm:px-5 py-2.5 sm:py-3.5 leading-none ${
                    isProjector
                      ? 'text-5xl sm:text-7xl lg:text-8xl'
                      : 'text-3xl sm:text-5xl lg:text-6xl'
                  }`}
                  style={{ animationDelay: `${i * 65}ms` }}
                >
                  {d}
                </span>
              ))}
            </div>
            <div className="font-academic text-xl sm:text-2xl font-semibold text-[#181A1F]">
              {view.title}
            </div>
          </div>
        </div>

        <div className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-[#EFEDE6] text-sm sm:text-base font-medium text-[#181A1F]">
          <span className="font-mono-tabular font-bold text-[#1D3557]">{view.player_count}</span>
          <span>
            {view.player_count === 1 ? t.live.playerInSingular : t.live.playersIn}
          </span>
        </div>

        {view.players.length > 0 && (
          <div className="flex flex-wrap items-center justify-center gap-2.5 max-w-4xl mx-auto">
            {view.players.map((p) => (
              <span
                key={p.id}
                className="buzz-anim-pop inline-flex items-center gap-2 rounded-full bg-[#FFFFFF] pl-1.5 pr-4 py-1.5 text-sm sm:text-base font-semibold text-[#181A1F] sheet"
              >
                <LiveAvatar avatar={p.avatar} className="w-7 h-7" />
                <span>{p.nickname}</span>
              </span>
            ))}
          </div>
        )}
      </div>
    );
  }

  // 2. QUESTION PHASE — TIMER + PROMPT + 4 VIBRANT SHAPE TILES
  if (view.phase === 'question' && q) {
    return (
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-mono-tabular text-xs sm:text-sm font-semibold px-3 py-1 rounded bg-[#EFEDE6] text-[#181A1F]">
              {t.room.questionOf} {q.index + 1} {t.room.of} {view.total_questions}
            </span>
            {q.variant && (
              <span className="font-mono-tabular text-xs font-medium px-2.5 py-1 rounded bg-[#E7EEF6] text-[#1D3557]">
                {t.admin.variantLabel} {q.variant}
              </span>
            )}
            {q.is_double_points && (
              <span className="buzz-c2 font-mono-tabular text-xs font-bold px-2.5 py-1 rounded uppercase tracking-wide">
                {t.live.doublePointsBadge}
              </span>
            )}
          </div>

          <span className="font-mono-tabular text-sm sm:text-base font-semibold text-[#4E5563]">
            {t.live.answeredOf
              .replace('{answered}', String(q.answered_count))
              .replace('{total}', String(view.player_count))}
          </span>
        </div>

        <TimerBar
          endsAt={q.ends_at}
          totalSeconds={q.time_sec}
          serverOffsetMs={serverOffsetMs}
          label={t.room.timeRemaining}
          onExpire={onTimerExpire}
        />

        <div className="space-y-4">
          <h2
            className={`font-academic font-semibold text-[#181A1F] leading-snug whitespace-pre-line ${
              isProjector ? 'text-2xl sm:text-4xl lg:text-5xl' : 'text-xl sm:text-3xl'
            }`}
          >
            {q.text || t.live.lookAtMainScreen}
          </h2>

          {q.image_url && (
            <div className="rounded-lg bg-[#F6F5F0] p-3">
              <img
                src={q.image_url}
                alt=""
                className={`${isProjector ? 'max-h-96' : 'max-h-64'} w-auto mx-auto rounded object-contain`}
              />
            </div>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 sm:gap-4 pt-1">
          {q.options.map((opt, idx) => (
            <div
              key={opt.id}
              className={`buzz-tile buzz-anim-pop buzz-c${idx % 6} rounded-xl flex items-center gap-4 px-5 ${
                isProjector ? 'min-h-[116px] py-5 text-xl sm:text-2xl' : 'min-h-[84px] py-4 text-base sm:text-lg'
              } font-semibold`}
              style={{ animationDelay: `${idx * 65}ms` }}
            >
              <LiveOptionShape
                index={idx}
                className={isProjector ? 'w-12 h-12 shrink-0' : 'w-9 h-9 shrink-0'}
              />
              <span className="font-mono-tabular font-bold text-xl sm:text-2xl shrink-0">
                {OPTION_LETTERS[idx] ?? idx + 1}
              </span>
              <span className="leading-snug">{opt.text}</span>
            </div>
          ))}
        </div>
      </div>
    );
  }

  // 3. REVEAL PHASE — ANIMATED DISTRIBUTION BARS + CORRECT TILES + EXPLANATION + TOP 5
  if (view.phase === 'reveal' && q) {
    const distCounts = q.options.map((o) => q.dist?.find((d) => d.option_id === o.id)?.count ?? 0);
    const maxVotes = Math.max(1, ...distCounts);
    const correctIds = q.correct_option_ids ?? [];
    const isLastQ = q.index + 1 >= view.total_questions;
    const autoSec = view.auto_advance_sec ?? 4;

    return (
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-mono-tabular text-xs sm:text-sm font-semibold px-3 py-1 rounded bg-[#EFEDE6] text-[#181A1F]">
              {t.room.questionOf} {q.index + 1} {t.room.of} {view.total_questions}
            </span>
            {q.is_double_points && (
              <span className="buzz-c2 font-mono-tabular text-xs font-bold px-2.5 py-1 rounded uppercase">
                {t.live.doublePointsBadge}
              </span>
            )}
          </div>
          <span className="font-mono-tabular text-xs sm:text-sm text-[#4E5563]">
            {t.live.answeredOf
              .replace('{answered}', String(q.answered_count))
              .replace('{total}', String(view.player_count))}
          </span>
        </div>

        {view.reveal_ends_at && autoSec > 0 && (
          <TimerBar
            endsAt={view.reveal_ends_at}
            totalSeconds={autoSec}
            serverOffsetMs={serverOffsetMs}
            label={isLastQ ? t.live.podiumIn : t.room.nextIn}
            onExpire={onTimerExpire}
          />
        )}

        {q.text && (
          <h2 className="font-academic text-lg sm:text-2xl font-semibold text-[#181A1F] leading-snug">
            {q.text}
          </h2>
        )}

        {/* Animated Vertical Distribution Chart */}
        <div className="flex items-end gap-3 sm:gap-4 h-44 sm:h-52 pt-9 px-2">
          {q.options.map((opt, idx) => {
            const count = distCounts[idx];
            const isCorrect = correctIds.includes(opt.id);
            const pct = Math.max(6, Math.round((count / maxVotes) * 100));
            return (
              <div
                key={`bar-${opt.id}`}
                className="flex-1 h-full flex flex-col justify-end items-center"
              >
                <span className="font-mono-tabular text-sm sm:text-lg font-bold text-[#181A1F] mb-1.5">
                  {count}
                </span>
                <div
                  className={`buzz-anim-grow buzz-c${idx % 6} w-full rounded-t-xl flex items-center justify-center py-1 ${
                    isCorrect ? '' : 'buzz-tile-dim'
                  }`}
                  style={{ height: `${pct}%` }}
                >
                  <span className="font-mono-tabular text-xs sm:text-sm font-bold">
                    {OPTION_LETTERS[idx] ?? idx + 1}
                  </span>
                </div>
              </div>
            );
          })}
        </div>

        {/* Highlighted Correct Answer Tiles */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {q.options.map((opt, idx) => {
            const isCorrect = correctIds.includes(opt.id);
            return (
              <div
                key={opt.id}
                className={`buzz-tile buzz-c${idx % 6} rounded-xl flex items-center justify-between gap-3 px-4 py-3.5 font-semibold ${
                  isCorrect ? '' : 'buzz-tile-dim'
                }`}
              >
                <div className="flex items-center gap-3 min-w-0">
                  <LiveOptionShape index={idx} className="w-7 h-7 shrink-0" />
                  <span className="font-mono-tabular font-bold text-lg shrink-0">
                    {OPTION_LETTERS[idx] ?? idx + 1}
                  </span>
                  <span className="text-sm sm:text-base leading-snug">{opt.text}</span>
                </div>
                {isCorrect && (
                  <span className="text-xs font-bold uppercase tracking-wider px-2 py-0.5 rounded bg-black/20 shrink-0">
                    {t.stats.correctOptionBadge}
                  </span>
                )}
              </div>
            );
          })}
        </div>

        {q.explanation && (
          <div className="relative rounded-md bg-[#F2F0EA] p-4 pl-5 overflow-hidden">
            <span
              className="absolute left-0 top-0 bottom-0 w-1"
              style={{ backgroundColor: 'var(--accent)' }}
            />
            <div className="text-xs uppercase tracking-wider font-semibold text-[#1D3557] mb-1">
              {t.room.explanationHeading}
            </div>
            <p className="text-sm text-[#181A1F] leading-relaxed whitespace-pre-line">
              {q.explanation}
            </p>
          </div>
        )}

        {/* Top 5 Live Leaderboard */}
        {view.top.length > 0 && (
          <div className="space-y-2.5 pt-2">
            <h3 className="font-academic text-lg sm:text-xl font-semibold text-[#181A1F]">
              {t.live.leaderboardHeading}
            </h3>
            <div className="space-y-2">
              {view.top.map((r) => (
                <div
                  key={r.id}
                  className="rounded-lg bg-[#F6F5F0] px-4 py-2.5 flex items-center justify-between gap-3"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span className="font-mono-tabular text-sm font-bold text-[#767D8A] w-6">
                      #{r.rank}
                    </span>
                    <LiveAvatar avatar={r.avatar} className="w-9 h-9" />
                    <span className="font-semibold text-sm sm:text-base text-[#181A1F] truncate">
                      {r.nickname}
                    </span>
                    {r.streak > 1 && (
                      <span className="font-mono-tabular text-xs font-semibold px-2 py-0.5 rounded bg-[#F7EFE1] text-[#9A6316]">
                        x{r.streak}
                      </span>
                    )}
                  </div>
                  <span className="font-mono-tabular text-base sm:text-lg font-bold text-[#1D3557]">
                    {r.score}
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    );
  }

  // 4. FINAL PHASE — ANIMATED 2ND | 1ST | 3RD PODIUM + CONFETTI + REMAINING TOP 10
  if (view.phase === 'final') {
    const top = view.top;
    const podiumOrder = [top[1], top[0], top[2]].filter(Boolean);
    const heights: Record<number, number> = { 1: 210, 2: 155, 3: 115 };
    const delays: Record<number, string> = { 3: '0.15s', 2: '0.75s', 1: '1.35s' };

    return (
      <div className="space-y-6 py-2">
        <div className="text-center space-y-1">
          <div className="text-xs uppercase tracking-wider font-medium text-[#1D3557]">
            {view.title}
          </div>
          <h2 className="font-academic text-2xl sm:text-4xl font-semibold text-[#181A1F]">
            {t.live.finalResultsHeading}
          </h2>
        </div>

        {/* Celebratory Flat Geometric Confetti (re-triggered on Congratulate click) */}
        {top.length > 0 &&
          Array.from({ length: 32 }, (_, i) => (
            <span
              key={`cf-${effectiveBurst}-${i}`}
              aria-hidden="true"
              className={`buzz-cf buzz-c${i % 4}`}
              style={{
                left: `${(i * 37 + effectiveBurst * 11) % 100}%`,
                animationDelay: `${(isManualReplay ? 0.05 : 1.3) + (i % 7) * 0.14}s`,
                animationDuration: `${2.5 + (i % 5) * 0.4}s`,
              }}
            />
          ))}

        {/* Animated Podium (2nd | 1st | 3rd) */}
        {podiumOrder.length > 0 && (
          <div className="flex items-end justify-center gap-3 sm:gap-5 pt-14 pb-2 max-w-2xl mx-auto">
            {podiumOrder.map((r) => (
              <div
                key={r.id}
                className={`buzz-anim-rise buzz-pod-${r.rank} relative flex-1 max-w-[210px] rounded-t-2xl px-3 pt-10 pb-4 text-center flex flex-col items-center justify-between`}
                style={{
                  height: `${heights[r.rank] ?? 120}px`,
                  animationDelay: delays[r.rank] ?? '0s',
                }}
              >
                <button
                  type="button"
                  onClick={() => {
                    if (soundEnabled) playAvatarSound(r.avatar);
                  }}
                  aria-label={r.nickname}
                  className="absolute -top-9 left-1/2 -translate-x-1/2 p-1 rounded-full bg-[#FFFFFF] sheet cursor-pointer transition-transform active:scale-95"
                >
                  <LiveAvatar avatar={r.avatar} className="w-14 h-14 sm:w-16 sm:h-16" />
                </button>
                <div className="font-mono-tabular text-2xl sm:text-3xl font-bold leading-none">
                  #{r.rank}
                </div>
                <div className="w-full space-y-0.5">
                  <div className="font-semibold text-sm sm:text-base truncate">{r.nickname}</div>
                  <div className="font-mono-tabular text-xs sm:text-sm font-bold opacity-90">
                    {r.score} {t.live.pointsUnit}
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}

        {/* Ranks #4..#10 */}
        {top.length > 3 && (
          <div className="space-y-2 max-w-2xl mx-auto">
            {top.slice(3).map((r) => (
              <div
                key={r.id}
                className="rounded-lg bg-[#F6F5F0] px-4 py-2.5 flex items-center justify-between gap-3"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <span className="font-mono-tabular text-sm font-bold text-[#767D8A] w-6">
                    #{r.rank}
                  </span>
                  <LiveAvatar avatar={r.avatar} className="w-8 h-8" />
                  <span className="font-semibold text-sm text-[#181A1F] truncate">
                    {r.nickname}
                  </span>
                </div>
                <span className="font-mono-tabular text-base font-bold text-[#1D3557]">
                  {r.score}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>
    );
  }

  return null;
};
