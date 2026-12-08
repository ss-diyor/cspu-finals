import React, { useEffect, useRef, useState } from 'react';
import { useI18n } from '../../i18n';
import type { LiveGameView } from '../../types/quiz';
import { TimerBar } from '../TimerBar';
import { Modal } from '../Modal';
import { BrandLogo } from '../BrandLogo';
import { LiveAvatar, LiveOptionShape } from './LiveAvatars';
import { LiveQrCode } from './LiveQrCode';
import { QuestionImage } from '../QuestionImage';
import { QuestionIndexLabel, QuestionWatermark } from '../QuestionWatermark';
import { resolveQuestionMedia } from '../../lib/imageUrl';
import { getLobbyPlayerPalette } from './LiveReactions';
import { PodiumFireworks } from './PodiumFireworks';
import {
  isPodiumCheerUpPlaying,
  playPodiumChampionReveal,
  playPodiumListCue,
  playPodiumPlaceReveal,
  playPodiumRankClickSound,
  playPodiumSuspenseDrumroll,
  preloadPodiumRankSounds,
  stopPodiumCheerUpSound,
  stopPodiumRankClickSound,
  subscribePodiumCheerUp,
  togglePodiumCheerUpSound,
  unlockAudio,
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
  showCheerUp?: boolean;
  onCongratulate: () => void;
  onToggleSound: () => void;
}

export const LiveCelebrateControls: React.FC<LiveCelebrateControlsProps> = ({
  soundEnabled,
  congratulatedCount,
  showCheerUp = false,
  onCongratulate,
  onToggleSound,
}) => {
  const { t } = useI18n();
  const [cheerUpPlaying, setCheerUpPlaying] = useState<boolean>(isPodiumCheerUpPlaying);

  useEffect(() => {
    if (!showCheerUp) return;
    const unsub = subscribePodiumCheerUp(setCheerUpPlaying);
    return () => {
      unsub();
      stopPodiumCheerUpSound();
    };
  }, [showCheerUp]);

  useEffect(() => {
    if (showCheerUp && !soundEnabled) {
      stopPodiumCheerUpSound();
    }
  }, [showCheerUp, soundEnabled]);

  const handleCheerUp = () => {
    unlockAudio();
    if (!cheerUpPlaying && !soundEnabled) {
      onToggleSound();
    }
    togglePodiumCheerUpSound();
  };

  return (
    <div className="flex flex-wrap items-center justify-center gap-2.5">
      <button
        type="button"
        onClick={onCongratulate}
        className="buzz-tile buzz-c2 px-5 py-2.5 rounded-lg text-sm font-bold cursor-pointer"
      >
        {congratulatedCount > 0 ? t.live.celebrateAgain : t.live.congratulate}
      </button>
      {showCheerUp && (
        <button
          type="button"
          onClick={handleCheerUp}
          aria-pressed={cheerUpPlaying}
          className={`buzz-tile px-5 py-2.5 rounded-lg text-sm font-bold cursor-pointer ${
            cheerUpPlaying ? 'buzz-c0' : 'buzz-c4'
          }`}
        >
          {cheerUpPlaying ? t.live.stopCheerUp : t.live.cheerUpLowerRanks}
        </button>
      )}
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
  onRevealStageChange?: (stage: number) => void;
  onClearPlayerAvatar?: (playerId: string) => void;
  onRemovePlayer?: (playerId: string) => void;
}

const OPTION_LETTERS = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'];

const STAGE_STARS: Array<{ left: number; top: number; size: number; opacity: number }> = [
  { left: 6, top: 14, size: 3, opacity: 0.45 },
  { left: 13, top: 34, size: 2, opacity: 0.35 },
  { left: 18, top: 10, size: 4, opacity: 0.3 },
  { left: 24, top: 48, size: 2.5, opacity: 0.38 },
  { left: 9, top: 62, size: 3.5, opacity: 0.28 },
  { left: 29, top: 22, size: 2, opacity: 0.42 },
  { left: 72, top: 18, size: 3, opacity: 0.4 },
  { left: 78, top: 36, size: 2, opacity: 0.35 },
  { left: 84, top: 12, size: 4, opacity: 0.32 },
  { left: 91, top: 26, size: 3, opacity: 0.46 },
  { left: 88, top: 54, size: 2.5, opacity: 0.34 },
  { left: 95, top: 42, size: 2, opacity: 0.38 },
  { left: 15, top: 76, size: 2.5, opacity: 0.28 },
  { left: 82, top: 70, size: 3, opacity: 0.28 },
  { left: 42, top: 8, size: 2, opacity: 0.35 },
  { left: 58, top: 11, size: 2.5, opacity: 0.35 },
  { left: 36, top: 30, size: 2, opacity: 0.25 },
  { left: 64, top: 28, size: 2, opacity: 0.25 },
];

/**
 * Pure flat geometric pentagon medal badge (Gold #1, Silver #2, Bronze #3, or Mystery '?').
 */
const PodiumMedalBadge: React.FC<{ rank: number; mystery?: boolean }> = ({
  rank,
  mystery = false,
}) => {
  const palette = mystery
    ? { outer: '#324869', inner: '#3D567B', shade: '#283B58', text: '#C5D5EA', label: '?' }
    : rank === 1
      ? { outer: '#F5B21B', inner: '#FFD44D', shade: '#DF9808', text: '#FFFFFF', label: '1' }
      : rank === 2
        ? { outer: '#98A2B0', inner: '#BAC2CE', shade: '#7E8896', text: '#FFFFFF', label: '2' }
        : { outer: '#E85D2A', inner: '#F57E4F', shade: '#CB4818', text: '#FFFFFF', label: '3' };

  return (
    <svg
      viewBox="0 0 64 64"
      aria-hidden="true"
      className="w-12 h-12 sm:w-14 sm:h-14 shrink-0"
    >
      <polygon
        points="32,3 60,23 49,57 15,57 4,23"
        fill={palette.outer}
        stroke={palette.outer}
        strokeWidth="3"
        strokeLinejoin="round"
      />
      <polygon points="32,3 60,23 49,57 32,57" fill={palette.shade} opacity="0.32" />
      <polygon points="32,10 52,25 44,50 20,50 12,25" fill={palette.inner} />
      <text
        x="32"
        y="40"
        textAnchor="middle"
        fill={palette.text}
        fontSize="26"
        fontWeight="800"
        fontFamily="IBM Plex Mono, ui-monospace, monospace"
      >
        {palette.label}
      </text>
    </svg>
  );
};

export const LiveBoard: React.FC<LiveBoardProps> = ({
  view,
  serverOffsetMs,
  isProjector = false,
  onTimerExpire,
  confettiBurst = 1,
  isManualReplay = false,
  soundEnabled = true,
  onRevealStageChange,
  onClearPlayerAvatar,
  onRemovePlayer,
}) => {
  const { t } = useI18n();
  const q = view.question;

  const [autoBurst, setAutoBurst] = useState(0);
  const [qrZoomOpen, setQrZoomOpen] = useState(false);
  // Podium ceremony stage: 0 = ranks #4+ shown & Top 3 hidden, 1 = #3 revealed, 2 = #2 revealed, 3 = #1 Champion revealed
  const [revealStage, setRevealStage] = useState(0);
  const ceremonyKeyRef = useRef<string | null>(null);
  const soundEnabledRef = useRef(soundEnabled);
  soundEnabledRef.current = soundEnabled;
  const topRef = useRef(view.top);
  topRef.current = view.top;
  const onStageRef = useRef(onRevealStageChange);
  onStageRef.current = onRevealStageChange;

  useEffect(() => {
    if (!soundEnabled) {
      stopPodiumRankClickSound();
    }
  }, [soundEnabled]);

  useEffect(() => {
    onStageRef.current?.(revealStage);
  }, [revealStage]);

  // Suspenseful reverse-order podium ceremony: #4..#10 first, then #3, #2, drumroll, #1 Champion!
  useEffect(() => {
    if (view.phase !== 'final') {
      ceremonyKeyRef.current = null;
      setRevealStage(0);
      return;
    }

    const key = `${view.pin}:final`;
    if (ceremonyKeyRef.current === key) return;
    ceremonyKeyRef.current = key;
    preloadPodiumRankSounds(!view.me);

    const topSnapshot = topRef.current;
    const count = topSnapshot.length;
    const winnerAvatar = topSnapshot[0]?.avatar;
    const secondAvatar = topSnapshot[1]?.avatar;
    const thirdAvatar = topSnapshot[2]?.avatar;

    if (count === 0) {
      setRevealStage(3);
      return;
    }

    const timers: number[] = [];
    setRevealStage(0);

    const hasLower = count > 3;
    if (hasLower && soundEnabledRef.current) {
      playPodiumListCue();
    }

    let cursorMs = hasLower
      ? Math.min(4400, 2700 + Math.min(count - 3, 7) * 200)
      : count > 1
        ? 1000
        : 800;

    // Stage 1: Reveal 3rd place + auto-play 3rd place MP3 clip (~3.5s) cleanly
    if (count >= 3) {
      const t3 = cursorMs;
      timers.push(
        window.setTimeout(() => {
          setRevealStage(1);
          if (soundEnabledRef.current) {
            playPodiumPlaceReveal(3);
          }
        }, t3)
      );
      timers.push(
        window.setTimeout(() => {
          if (soundEnabledRef.current) {
            playPodiumRankClickSound(3, thirdAvatar);
          }
        }, t3 + 320)
      );
      // Allow 3rd-place clip (~3.56s) + brief beat to finish before 2nd place reveals
      cursorMs += 4350;
    }

    // Stage 2: Reveal 2nd place + auto-play 2nd place MP3 clip (~5.2s), then suspense drumroll
    if (count >= 2) {
      const t2 = cursorMs;
      timers.push(
        window.setTimeout(() => {
          setRevealStage(2);
          if (soundEnabledRef.current) {
            playPodiumPlaceReveal(2);
          }
        }, t2)
      );
      timers.push(
        window.setTimeout(() => {
          if (soundEnabledRef.current) {
            playPodiumRankClickSound(2, secondAvatar);
          }
        }, t2 + 320)
      );
      // Start accelerating timpani drumroll right after 2nd-place clip finishes (~5.65s)
      timers.push(
        window.setTimeout(() => {
          if (soundEnabledRef.current) {
            playPodiumSuspenseDrumroll(1.75);
          }
        }, t2 + 5650)
      );
      cursorMs += 7500;
    }

    // Stage 3: Reveal 1st place Champion + Fireworks Salvo + Confetti + Grand Fanfare,
    // followed by 1st place MP3 clip cleanly after fanfare and applause settle (+3.1s)
    const t1 = cursorMs;
    timers.push(
      window.setTimeout(() => {
        setRevealStage(3);
        setAutoBurst((n) => n + 1);
        if (soundEnabledRef.current) {
          playPodiumChampionReveal();
        }
      }, t1)
    );
    timers.push(
      window.setTimeout(() => {
        if (soundEnabledRef.current) {
          playPodiumRankClickSound(1, winnerAvatar);
        }
      }, t1 + 3100)
    );

    return () => {
      timers.forEach((id) => window.clearTimeout(id));
      ceremonyKeyRef.current = null;
      stopPodiumRankClickSound();
      stopPodiumCheerUpSound();
    };
  }, [view.phase, view.pin]);

  const effectiveBurst = confettiBurst + autoBurst;

  // 1. LOBBY — 6-DIGIT COLORED PIN KEYS + SCANNABLE QR CODE + MULTI-COLOR PLAYER FRAMES
  if (view.phase === 'lobby') {
    const digits = view.pin.split('');
    const joinUrl = `${window.location.origin}/live?pin=${view.pin}`;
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
          <div className="flex flex-col md:flex-row items-center justify-center gap-6 sm:gap-8">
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

            <button
              type="button"
              onClick={() => setQrZoomOpen(true)}
              title={t.live.enlargeQrHint}
              className="shrink-0 rounded-2xl p-3 flex flex-col items-center gap-1.5 cursor-pointer transition-transform hover:scale-[1.03] active:scale-[0.98]"
              style={{
                backgroundColor: '#FFFFFF',
                boxShadow: '0 6px 20px rgba(24, 26, 31, 0.12)',
              }}
            >
              <LiveQrCode value={joinUrl} size={isProjector ? 156 : 112} />
              <span
                className="text-[11px] font-semibold tracking-wide uppercase"
                style={{ color: '#4E5563' }}
              >
                {t.live.scanToJoin}
              </span>
            </button>
          </div>
        </div>

        <Modal
          open={qrZoomOpen}
          onClose={() => setQrZoomOpen(false)}
          title={t.live.scanToJoin}
          maxWidthClass="max-w-sm"
        >
          <div className="flex flex-col items-center gap-4 text-center py-2">
            <div className="rounded-2xl p-4" style={{ backgroundColor: '#FFFFFF' }}>
              <LiveQrCode value={joinUrl} size={260} />
            </div>
            <div className="font-mono-tabular text-3xl font-bold tracking-[0.18em] text-[#1D3557]">
              {view.pin}
            </div>
            <div className="text-xs text-[#4E5563] break-all">{joinUrl}</div>
          </div>
        </Modal>

        <div className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-[#EFEDE6] text-sm sm:text-base font-medium text-[#181A1F]">
          <span className="font-mono-tabular font-bold text-[#1D3557]">{view.player_count}</span>
          <span>
            {view.player_count === 1 ? t.live.playerInSingular : t.live.playersIn}
          </span>
        </div>

        {view.players.length > 0 && (
          <div className="flex flex-wrap items-center justify-center gap-3 sm:gap-3.5 max-w-5xl mx-auto">
            {view.players.map((p, idx) => {
              const palette = getLobbyPlayerPalette(view.pin, idx);
              return (
                <div
                  key={p.id}
                  className="buzz-anim-pop inline-flex items-stretch rounded-xl overflow-hidden select-none"
                  style={{
                    backgroundColor: palette.bodyBg,
                    boxShadow:
                      '0 4px 0 rgba(16, 20, 32, 0.22), 0 8px 18px rgba(16, 20, 32, 0.14)',
                  }}
                >
                  {!isProjector && onClearPlayerAvatar && p.avatar_url ? (
                    <button
                      type="button"
                      onClick={() => onClearPlayerAvatar(p.id)}
                      title={t.live.resetPlayerPhoto}
                      aria-label={t.live.resetPlayerPhoto}
                      className="flex items-center justify-center shrink-0 px-2.5 py-2 cursor-pointer transition-opacity hover:opacity-80"
                      style={{ backgroundColor: palette.avatarBg }}
                    >
                      <LiveAvatar
                        avatar={p.avatar}
                        avatarUrl={p.avatar_url}
                        className="w-8 h-8 sm:w-9 sm:h-9"
                      />
                    </button>
                  ) : (
                    <div
                      className={`flex items-center justify-center shrink-0 ${
                        isProjector ? 'px-3 py-2.5' : 'px-2.5 py-2'
                      }`}
                      style={{ backgroundColor: palette.avatarBg }}
                    >
                      <LiveAvatar
                        avatar={p.avatar}
                        avatarUrl={p.avatar_url}
                        className={isProjector ? 'w-11 h-11 sm:w-12 sm:h-12' : 'w-8 h-8 sm:w-9 sm:h-9'}
                      />
                    </div>
                  )}
                  <div
                    className={`flex items-center gap-2 min-w-0 ${
                      isProjector ? 'px-4 sm:px-5 py-2.5' : 'px-3.5 sm:px-4 py-2'
                    }`}
                  >
                    <span
                      className={`font-bold tracking-tight text-white truncate max-w-[165px] sm:max-w-[220px] ${
                        isProjector ? 'text-lg sm:text-xl' : 'text-sm sm:text-base'
                      }`}
                    >
                      {p.nickname}
                    </span>
                    {!isProjector && onRemovePlayer && (
                      <button
                        type="button"
                        onClick={() => onRemovePlayer(p.id)}
                        title={t.live.removePlayerFromLobby}
                        aria-label={t.live.removePlayerFromLobby}
                        className="shrink-0 w-5 h-5 rounded-full bg-black/25 hover:bg-black/45 text-white text-xs font-bold leading-none flex items-center justify-center cursor-pointer transition-colors"
                      >
                        ×
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    );
  }

  // 2. QUESTION PHASE — TIMER + PROMPT + 4 VIBRANT SHAPE TILES
  if (view.phase === 'question' && q) {
    return (
      <div className="relative overflow-hidden space-y-6 pt-1">
        <QuestionWatermark number={q.index + 1} size="lg" className="!-top-2.5 !left-0" />
        <div className="relative z-10 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2.5">
            <QuestionIndexLabel
              label={t.room.questionOf}
              number={q.index + 1}
              total={view.total_questions}
            />
            {q.variant && (
              <span className="font-mono-tabular text-xs font-medium px-2.5 py-0.5 rounded bg-[#E7EEF6] text-[#1D3557]">
                {t.admin.variantLabel} {q.variant}
              </span>
            )}
            {q.is_double_points && (
              <span className="buzz-c2 font-mono-tabular text-xs font-bold px-2.5 py-1 rounded uppercase tracking-wide">
                {t.live.doublePointsBadge}
              </span>
            )}
            {view.is_paused && (
              <span className="text-xs font-bold uppercase tracking-wider px-2.5 py-1 rounded bg-[#F7EFE1] text-[#9A6316]">
                {t.live.pausedBadge}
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
          isPaused={Boolean(view.is_paused)}
          pausedRemainingMs={view.paused_remaining_ms ?? null}
          label={view.is_paused ? t.live.pausedBadge : t.room.timeRemaining}
          onExpire={onTimerExpire}
        />

        {(() => {
          const media = resolveQuestionMedia(q.text, q.image_url);
          return (
            <div className="space-y-4">
              <h2
                className={`font-academic font-semibold text-[#181A1F] leading-snug whitespace-pre-line ${
                  isProjector ? 'text-2xl sm:text-4xl lg:text-5xl' : 'text-xl sm:text-3xl'
                }`}
              >
                {media.promptText || (media.imageUrl ? '' : t.live.lookAtMainScreen)}
              </h2>

              {media.imageUrl && (
                <QuestionImage
                  url={media.imageUrl}
                  maxHeightClass={isProjector ? 'max-h-96' : 'max-h-64'}
                  containerClassName="rounded-lg bg-[#F6F5F0] p-3"
                />
              )}
            </div>
          );
        })()}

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
      <div className="relative overflow-hidden space-y-6 pt-1">
        <QuestionWatermark number={q.index + 1} size="lg" className="!-top-2.5 !left-0" />
        <div className="relative z-10 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2.5">
            <QuestionIndexLabel
              label={t.room.questionOf}
              number={q.index + 1}
              total={view.total_questions}
            />
            {q.is_double_points && (
              <span className="buzz-c2 font-mono-tabular text-xs font-bold px-2.5 py-1 rounded uppercase">
                {t.live.doublePointsBadge}
              </span>
            )}
            {view.is_paused && (
              <span className="text-xs font-bold uppercase tracking-wider px-2.5 py-1 rounded bg-[#F7EFE1] text-[#9A6316]">
                {t.live.pausedBadge}
              </span>
            )}
          </div>
          <span className="font-mono-tabular text-xs sm:text-sm text-[#4E5563]">
            {t.live.answeredOf
              .replace('{answered}', String(q.answered_count))
              .replace('{total}', String(view.player_count))}
          </span>
        </div>

        {!isLastQ && autoSec > 0 && (view.reveal_ends_at || (view.is_paused && (view.paused_remaining_ms ?? 0) > 0)) && (
          <TimerBar
            endsAt={view.reveal_ends_at ?? null}
            totalSeconds={autoSec}
            serverOffsetMs={serverOffsetMs}
            isPaused={Boolean(view.is_paused)}
            pausedRemainingMs={view.paused_remaining_ms ?? null}
            label={view.is_paused ? t.live.pausedBadge : t.room.nextIn}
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
                    <LiveAvatar avatar={r.avatar} avatarUrl={r.avatar_url} className="w-9 h-9" />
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

  // 4. FINAL PHASE — 3D ARCHITECTURAL ISOMETRIC PODIUM: #4..#10 FIRST, THEN #3, #2, #1 CHAMPION + CONFETTI
  if (view.phase === 'final') {
    const top = view.top;
    const podiumOrder = [top[1], top[0], top[2]].filter(Boolean);
    const pillarHeights: Record<number, number> = {
      1: isProjector ? 260 : 228,
      2: isProjector ? 200 : 178,
      3: isProjector ? 154 : 138,
    };

    const isPedestalRevealed = (rank: number): boolean => {
      if (rank === 3) return revealStage >= 1;
      if (rank === 2) return revealStage >= 2;
      if (rank === 1) return revealStage >= 3;
      return true;
    };

    const ceremonyLabel =
      revealStage >= 3 && top[0]
        ? t.live.ceremonyWinner.replace('{name}', top[0].nickname)
        : revealStage === 2
          ? t.live.ceremonySilver
          : revealStage === 1
            ? t.live.ceremonyBronze
            : top.length > 3
              ? t.live.ceremonyLowerRanks
              : t.live.ceremonyWaitingTitle;

    return (
      <div className="space-y-6">
        {/* Celebratory Multi-Shape Geometric Confetti (bursts right on #1 Champion reveal or Congratulate click) */}
        {top.length > 0 &&
          (revealStage >= 3 || isManualReplay) &&
          Array.from({ length: 44 }, (_, i) => {
            const shapeCls =
              i % 3 === 0 ? 'buzz-cf-circle' : i % 3 === 1 ? 'buzz-cf-rect' : '';
            return (
              <span
                key={`cf-${effectiveBurst}-${i}`}
                aria-hidden="true"
                className={`buzz-cf ${shapeCls} buzz-c${i % 6}`}
                style={{
                  left: `${(i * 31 + effectiveBurst * 13) % 100}%`,
                  animationDelay: `${0.04 + (i % 8) * 0.11}s`,
                  animationDuration: `${2.4 + (i % 5) * 0.42}s`,
                }}
              />
            );
          })}

        {/* Deep Midnight CSPU Navy 3D Podium Stage */}
        <div className="podium-stage pt-6 sm:pt-8 px-3 sm:px-8">
          {/* Continuous Multi-Color Fireworks Behind the 3D Pillars */}
          <PodiumFireworks
            intensity={revealStage >= 3 ? 'festive' : 'calm'}
            salvoTrigger={revealStage >= 3 || isManualReplay ? effectiveBurst : 0}
          />

          {/* Subtle Geometric Night-Sky Star Dots */}
          <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden z-[1]">
            {STAGE_STARS.map((st, idx) => (
              <span
                key={`star-${idx}`}
                className="absolute rounded-full bg-white"
                style={{
                  left: `${st.left}%`,
                  top: `${st.top}%`,
                  width: `${st.size}px`,
                  height: `${st.size}px`,
                  opacity: st.opacity,
                }}
              />
            ))}
          </div>

          {/* Floating Stage Header Pill + Live Ceremony Stage Badge */}
          <div className="relative z-10 text-center space-y-2.5 pb-6 sm:pb-8">
            <div className="podium-title-pill inline-block px-5 py-1.5 rounded-lg font-academic text-base sm:text-xl font-bold">
              {view.title}
            </div>
            <div className="flex flex-wrap items-center justify-center gap-2">
              <span className="text-xs uppercase tracking-widest font-semibold text-white/75">
                {t.live.finalResultsHeading}
              </span>
              {top.length > 0 && (
                <span
                  key={`stage-pill-${revealStage}`}
                  className={`buzz-anim-pop inline-block px-3.5 py-1 rounded-full text-xs sm:text-sm font-bold ${
                    revealStage >= 3 ? 'buzz-c2' : 'bg-white/15 text-white'
                  }`}
                >
                  {ceremonyLabel}
                </span>
              )}
            </div>
          </div>

          {/* 3D Isometric Architectural Pillars (2nd | 1st foreground | 3rd) */}
          {podiumOrder.length > 0 && (
            <div className="relative z-10 flex items-end justify-center max-w-2xl mx-auto pt-12 sm:pt-16">
              {podiumOrder.map((r) => {
                const revealed = isPedestalRevealed(r.rank);
                const zClass = r.rank === 1 ? 'z-30' : r.rank === 2 ? 'z-20' : 'z-10';
                const frontHeight = pillarHeights[r.rank] ?? 150;

                if (!revealed) {
                  return (
                    <div
                      key={`${r.id}-mystery`}
                      className={`relative flex-1 max-w-[220px] flex flex-col items-center ${zClass}`}
                    >
                      {/* Mystery Character Silhouette Standing on 3D Roof */}
                      <div className="relative z-10 -mb-3 flex flex-col items-center">
                        <div className="w-16 h-16 sm:w-20 sm:h-20 rounded-full bg-white/12 flex items-center justify-center font-mono-tabular text-2xl sm:text-3xl font-bold text-white/80">
                          ?
                        </div>
                        <span className="podium-3d-ground-shadow w-12 sm:w-14 h-2.5 mt-1" />
                      </div>

                      {/* 3D Perspective Roof */}
                      <div className={`w-full podium-3d-mystery-roof-${r.rank}`} />

                      {/* 3D Pillar Front Face */}
                      <div
                        className={`w-full px-2.5 sm:px-4 pt-5 pb-4 flex flex-col items-center justify-start gap-3 text-center ${
                          r.rank === 1 ? 'podium-3d-mystery-front-1' : 'podium-3d-mystery-front'
                        }`}
                        style={{ height: `${frontHeight}px` }}
                      >
                        <PodiumMedalBadge rank={r.rank} mystery />
                        <div className="w-full space-y-2 pt-1">
                          <div className="h-3.5 w-2/3 mx-auto rounded bg-white/12" />
                          <div className="h-2.5 w-2/5 mx-auto rounded bg-white/10" />
                        </div>
                      </div>
                    </div>
                  );
                }

                return (
                  <div
                    key={`${r.id}-revealed`}
                    className={`buzz-anim-pillar relative flex-1 max-w-[220px] flex flex-col items-center ${zClass}`}
                  >
                    {/* Character Avatar Standing Physically ON TOP of the 3D Roof */}
                    <div className="relative z-10 -mb-3 flex flex-col items-center">
                      <button
                        type="button"
                        onClick={() => {
                          if (soundEnabled) playPodiumRankClickSound(r.rank, r.avatar);
                        }}
                        aria-label={r.nickname}
                        className={`cursor-pointer p-1 rounded-full bg-white/95 transition-transform active:scale-95 ${
                          r.rank === 1 ? 'buzz-anim-cheer-champ' : 'buzz-anim-cheer'
                        }`}
                      >
                        <LiveAvatar
                          avatar={r.avatar}
                          avatarUrl={r.avatar_url}
                          className={
                            r.rank === 1
                              ? 'w-16 h-16 sm:w-[84px] sm:h-[84px]'
                              : 'w-14 h-14 sm:w-[72px] sm:h-[72px]'
                          }
                        />
                      </button>
                      <span className="podium-3d-ground-shadow w-12 sm:w-16 h-2.5 mt-1" />
                    </div>

                    {/* 3D Perspective Trapezoid Roof */}
                    <div className={`w-full podium-3d-roof-${r.rank}`} />

                    {/* Crisp Architectural White 3D Pillar Front Face */}
                    <div
                      className={`w-full podium-3d-front-${r.rank} px-2 sm:px-4 pt-5 pb-4 flex flex-col items-center justify-start gap-2.5 text-center`}
                      style={{ height: `${frontHeight}px` }}
                    >
                      <PodiumMedalBadge rank={r.rank} />
                      <div className="w-full space-y-0.5 pt-0.5">
                        <div className="font-bold text-sm sm:text-lg leading-tight truncate">
                          {r.nickname}
                        </div>
                        <div className="podium-3d-score font-mono-tabular text-xs sm:text-sm font-bold">
                          {r.score}
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Ranks #4..#N — Announced FIRST to build suspense before Top 3; displays ALL participants */}
        {top.length > 3 && (
          <div className={`${top.length > 10 ? 'max-w-4xl' : 'max-w-2xl'} mx-auto space-y-2.5`}>
            <div className="text-xs uppercase tracking-wider font-semibold text-[#767D8A] text-center font-mono-tabular">
              {t.live.finalOtherRanks
                .replace('{end}', String(top.length))
                .replace('{total}', String(top.length))}
            </div>
            <div
              className={
                top.length > 10
                  ? 'grid grid-cols-1 md:grid-cols-2 gap-2'
                  : 'space-y-2'
              }
            >
              {top.slice(3).map((r, idx) => {
                const isMe = Boolean(view.me && view.me.id === r.id);
                return (
                  <div
                    key={r.id}
                    className={`buzz-anim-rise rounded-lg px-4 py-2.5 flex items-center justify-between gap-3 ${
                      isMe ? 'bg-[#E7EEF6]' : 'bg-[#F6F5F0]'
                    }`}
                    style={{ animationDelay: `${Math.min(1.5, 0.06 + idx * 0.06)}s` }}
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <span className="font-mono-tabular text-sm font-bold text-[#767D8A] w-9 shrink-0">
                        #{r.rank}
                      </span>
                      <LiveAvatar avatar={r.avatar} avatarUrl={r.avatar_url} className="w-8 h-8" />
                      <span className="font-semibold text-sm text-[#181A1F] truncate">
                        {r.nickname}
                      </span>
                    </div>
                    <span className="font-mono-tabular text-base font-bold text-[#1D3557] shrink-0">
                      {r.score}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>
    );
  }

  return null;
};
