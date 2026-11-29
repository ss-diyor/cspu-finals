import React, { useEffect, useRef, useState } from 'react';
import { useI18n } from '../../i18n';
import {
  LIVE_REACTION_KINDS,
  type FloatingLiveReaction,
  type LiveReactionKind,
} from '../../lib/liveReactions';
import type { LiveGamePhase } from '../../types/quiz';
import { LiveAvatar } from './LiveAvatars';

export interface LobbyPlayerPalette {
  /** Deeper left square compartment holding the character avatar */
  avatarBg: string;
  /** Vibrant right compartment holding the bold white nickname */
  bodyBg: string;
}

/**
 * 12 high-contrast flat solid two-tone Kahoot-style player frame palettes
 * (zero gradients, zero borderlines, pure crisp white nickname contrast).
 */
export const LOBBY_PLAYER_PALETTES: readonly LobbyPlayerPalette[] = [
  { avatarBg: '#34157A', bodyBg: '#4B21AD' }, // Royal Violet
  { avatarBg: '#14399E', bodyBg: '#2252D6' }, // Cobalt Blue
  { avatarBg: '#9B1A26', bodyBg: '#CE2A39' }, // Crimson Red
  { avatarBg: '#0C6A48', bodyBg: '#149063' }, // Emerald Green
  { avatarBg: '#085E69', bodyBg: '#0D8291' }, // Deep Teal
  { avatarBg: '#A65B04', bodyBg: '#D4780A' }, // Warm Amber
  { avatarBg: '#8E1559', bodyBg: '#BE2179' }, // Magenta Berry
  { avatarBg: '#222F75', bodyBg: '#3345A3' }, // Indigo Slate
  { avatarBg: '#AB3310', bodyBg: '#D9481E' }, // Sunset Coral
  { avatarBg: '#326314', bodyBg: '#468620' }, // Forest Green
  { avatarBg: '#641A78', bodyBg: '#8828A3' }, // Plum Orchid
  { avatarBg: '#0B5385', bodyBg: '#1373B5' }, // Ocean Cerulean
];

/**
 * Assigns a guaranteed-distinct color pair per join slot (first 12 players are
 * 100% unique colors, with a deterministic PIN offset so each game starts fresh).
 */
export function getLobbyPlayerPalette(pin: string, index: number): LobbyPlayerPalette {
  let seed = 0;
  for (let i = 0; i < pin.length; i++) {
    seed = (seed * 31 + pin.charCodeAt(i)) >>> 0;
  }
  const len = LOBBY_PLAYER_PALETTES.length;
  return LOBBY_PLAYER_PALETTES[(seed + index) % len];
}

/**
 * Five crisp, flat handcrafted SVG reaction illustrations matching the
 * Kahoot reaction set (Thumbs Up, Clapping Hands, Red Heart, Laughing Tears, Thinking).
 * Zero gradients, zero raw Unicode emojis — renders identically across all phones & projectors.
 */
export const LiveReactionIcon: React.FC<{ kind: LiveReactionKind; className?: string }> = ({
  kind,
  className = 'w-9 h-9',
}) => {
  switch (kind) {
    case 'like':
      return (
        <svg viewBox="0 0 64 64" fill="none" aria-hidden="true" className={className}>
          {/* Wrist & thumb silhouette */}
          <rect x="10" y="29" width="12" height="24" rx="4" fill="#E39D12" />
          <path
            d="M22 30L29 14C30.4 10.7 35 10.5 36.8 13.5C37.9 15.4 37.8 18 36.7 21.5L35 26H47.5C51.6 26 54.5 29.4 53.7 33.4L50.8 47.4C50 51.2 46.7 54 42.8 54H24C21.8 54 20 52.2 20 50V32C20 31.3 20.6 30.3 22 30Z"
            fill="#FFD133"
          />
          {/* Finger creases & highlight */}
          <path d="M35 26H47.5C51 26 53.6 28.5 53.8 31.8H35V26Z" fill="#FFE678" />
          <rect x="40" y="33" width="12.5" height="3.2" rx="1.6" fill="#E39D12" />
          <rect x="39" y="40.5" width="12" height="3.2" rx="1.6" fill="#E39D12" />
          <rect x="38" y="47.5" width="10.5" height="3" rx="1.5" fill="#E39D12" />
          <rect x="13" y="33" width="4" height="16" rx="2" fill="#F2B41A" />
        </svg>
      );

    case 'clap':
      return (
        <svg viewBox="0 0 64 64" fill="none" aria-hidden="true" className={className}>
          {/* Crisp white burst accents (top-left) */}
          <polygon points="10,23 19,21 18,26" fill="#FFFFFF" />
          <polygon points="16,12 24,18 20,21" fill="#FFFFFF" />
          <polygon points="27,7 29,16 24,16" fill="#FFFFFF" />
          {/* Back clapping hand */}
          <path
            d="M27 24L35 16C37 14 40.3 14.2 42 16.4L53.5 31.5C56.7 35.8 55.7 42 51.3 45.2L44 50.5L26.5 30.5C25.3 28.6 25.5 25.6 27 24Z"
            fill="#E39D12"
          />
          {/* Front clapping hand */}
          <path
            d="M19.5 31.5L27.5 23.5C29.5 21.5 32.8 21.8 34.5 24L45.5 38.5C49 43.2 47.9 49.8 43.2 53.2L41 54.8C36.4 58.1 30 57 26.8 52.3L18.4 39.8C16.7 37.3 17.2 33.8 19.5 31.5Z"
            fill="#FFD133"
          />
          {/* Finger lines */}
          <path d="M26 26.5L36.5 39.5" stroke="#E39D12" strokeWidth="2.8" strokeLinecap="round" />
          <path d="M22.5 31.5L32.5 44" stroke="#E39D12" strokeWidth="2.8" strokeLinecap="round" />
          <path d="M35.5 20L45 32.5" stroke="#C7830A" strokeWidth="2.6" strokeLinecap="round" />
        </svg>
      );

    case 'heart':
      return (
        <svg viewBox="0 0 64 64" fill="none" aria-hidden="true" className={className}>
          <path
            d="M32 55.5C31.1 55.5 30.2 55.2 29.5 54.6C15.8 43.7 8 34.4 8 23.6C8 15.1 14.5 9 22.3 9C26.7 9 30.3 11.1 32 14.2C33.7 11.1 37.3 9 41.7 9C49.5 9 56 15.1 56 23.6C56 34.4 48.2 43.7 34.5 54.6C33.8 55.2 32.9 55.5 32 55.5Z"
            fill="#FF2B4A"
          />
          {/* Right-side flat depth shade */}
          <path
            d="M41.7 9C37.3 9 33.7 11.1 32 14.2V55.5C32.9 55.5 33.8 55.2 34.5 54.6C48.2 43.7 56 34.4 56 23.6C56 15.1 49.5 9 41.7 9Z"
            fill="#E01D3D"
          />
          {/* Glossy highlight on upper-left lobe */}
          <path
            d="M15.5 22.5C15.5 17.8 18.8 14.5 23 14.5"
            stroke="#FF9EB0"
            strokeWidth="4.2"
            strokeLinecap="round"
          />
        </svg>
      );

    case 'laugh':
      return (
        <svg viewBox="0 0 64 64" fill="none" aria-hidden="true" className={className}>
          {/* Sunny face */}
          <circle cx="32" cy="32" r="24" fill="#FFD43B" />
          <path d="M55.6 28C56.9 40.9 46.7 55.5 32 56C22.4 56.3 14.1 50.8 10.3 42.6C15.5 47.6 22.9 50.5 31.2 50.5C44.5 50.5 54.6 40.8 55.6 28Z" fill="#F2B816" />
          {/* Happy squinting eyes */}
          <path d="M18 26C20 22.2 25 22.2 27 26" stroke="#5C3408" strokeWidth="3.6" strokeLinecap="round" />
          <path d="M37 26C39 22.2 44 22.2 46 26" stroke="#5C3408" strokeWidth="3.6" strokeLinecap="round" />
          {/* Wide laughing mouth + teeth + tongue */}
          <path d="M19 34H45C44.3 43.5 38.8 48.5 32 48.5C25.2 48.5 19.7 43.5 19 34Z" fill="#613408" />
          <path d="M21 34H43L42.2 38H21.8L21 34Z" fill="#FFFFFF" />
          <path d="M25.5 44.5C27.5 42.3 30 41.5 32 41.5C34 41.5 36.5 42.3 38.5 44.5C36.7 47 34.5 48.5 32 48.5C29.5 48.5 27.3 47 25.5 44.5Z" fill="#F2546B" />
          {/* Blue laughing tears */}
          <path d="M14.5 28.5C11 32 7.2 35.8 7.2 39.2C7.2 42 9.5 44 12.2 44C15 44 17 41.8 17 39C17 35.8 15.8 32 14.5 28.5Z" fill="#38BDF8" />
          <path d="M49.5 28.5C53 32 56.8 35.8 56.8 39.2C56.8 42 54.5 44 51.8 44C49 44 47 41.8 47 39C47 35.8 48.2 32 49.5 28.5Z" fill="#38BDF8" />
        </svg>
      );

    case 'think':
    default:
      return (
        <svg viewBox="0 0 64 64" fill="none" aria-hidden="true" className={className}>
          {/* Round golden face */}
          <circle cx="33" cy="30" r="23" fill="#FFD43B" />
          <path d="M55.5 26.5C56.8 38.8 47.2 52.5 33 53C23.8 53.3 15.9 48.1 12.3 40.3C17.3 45 24.3 47.8 32.2 47.8C44.9 47.8 54.5 38.6 55.5 26.5Z" fill="#F2B816" />
          {/* Asymmetric thinking eyebrows */}
          <path d="M19 21.5C21.5 18.8 25.2 18.4 28 20" stroke="#5C3408" strokeWidth="3" strokeLinecap="round" />
          <path d="M38 22.5L47 21" stroke="#5C3408" strokeWidth="3" strokeLinecap="round" />
          {/* Eyes */}
          <circle cx="24" cy="27" r="3.1" fill="#5C3408" />
          <circle cx="42" cy="27" r="3.1" fill="#5C3408" />
          {/* Curious slanted mouth */}
          <path d="M27.5 38.5C30.5 36.8 35.5 36.5 38.8 38" stroke="#5C3408" strokeWidth="3.2" strokeLinecap="round" />
          {/* Hand resting on chin */}
          <path
            d="M11 50.5L17.5 41.5C19 39.4 22 39.4 23.4 41.4L24.5 43L31.5 42.2C33.6 42 35.2 43.6 35 45.7C34.8 47.3 33.5 48.4 31.8 48.6L26 49.4L27.5 52C28.3 53.5 27.6 55.4 26 56L19.5 58.2C16.2 59.3 12.5 57.6 11.2 54.4L10.7 53.1C10.3 52.2 10.4 51.2 11 50.5Z"
            fill="#E89D14"
          />
          <path
            d="M13.5 50.8L18.8 43.5C19.6 42.4 21.2 42.4 22 43.5L23.2 45.2L31 44.4C32 44.3 32.8 45 32.7 46C32.6 46.8 31.9 47.3 31 47.4L22.5 48.6L24.5 52.5C25 53.4 24.5 54.4 23.6 54.7L19.2 56.2C17 56.9 14.5 55.7 13.7 53.5L13.4 52.7C13.1 52 13.1 51.4 13.5 50.8Z"
            fill="#FFBA26"
          />
        </svg>
      );
  }
};

interface LiveReactionDockProps {
  nickname: string;
  avatar: number;
  avatarUrl?: string | null;
  score: number;
  onReact: (kind: LiveReactionKind) => boolean;
}

/**
 * Kahoot-style pinned bottom player dock with expandable 5-reaction tray
 * (Avatar + Nickname + Score on left, React button on right).
 */
export const LiveReactionDock: React.FC<LiveReactionDockProps> = ({
  nickname,
  avatar,
  avatarUrl,
  score,
  onReact,
}) => {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const [lastKind, setLastKind] = useState<LiveReactionKind>('like');
  const [localPops, setLocalPops] = useState<Array<{ id: string; kind: LiveReactionKind; idx: number }>>([]);
  const popTimersRef = useRef<number[]>([]);

  useEffect(() => {
    const timers = popTimersRef.current;
    return () => {
      timers.forEach((id) => window.clearTimeout(id));
    };
  }, []);

  const handleTap = (kind: LiveReactionKind, idx: number) => {
    const sent = onReact(kind);
    if (!sent) return;
    setLastKind(kind);

    const popId = `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    setLocalPops((prev) => [...prev.slice(-6), { id: popId, kind, idx }]);
    const tid = window.setTimeout(() => {
      setLocalPops((prev) => prev.filter((p) => p.id !== popId));
    }, 950);
    popTimersRef.current.push(tid);
  };

  return (
    <div className="fixed inset-x-0 bottom-0 z-30 pointer-events-none">
      <div className="max-w-xl mx-auto px-3 pb-2.5 pointer-events-auto">
        {open && (
          <div
            role="toolbar"
            aria-label={t.live.reactButton}
            className="buzz-anim-pop relative mb-2.5 grid grid-cols-5 gap-2 sm:gap-2.5 p-2 rounded-2xl bg-[#1F0B4E]/95"
            style={{ boxShadow: '0 14px 32px rgba(10, 6, 28, 0.45)' }}
          >
            {LIVE_REACTION_KINDS.map((kind, idx) => (
              <div key={kind} className="relative flex items-center justify-center">
                {localPops
                  .filter((p) => p.idx === idx)
                  .map((p) => (
                    <span
                      key={p.id}
                      className="buzz-anim-react-pop pointer-events-none absolute -top-9 left-1/2 -translate-x-1/2"
                    >
                      <LiveReactionIcon kind={p.kind} className="w-8 h-8" />
                    </span>
                  ))}
                <button
                  type="button"
                  onClick={() => handleTap(kind, idx)}
                  aria-label={kind}
                  className="w-full aspect-square max-h-[60px] rounded-xl bg-[#34157A] hover:bg-[#4920A6] active:scale-90 transition-transform flex items-center justify-center cursor-pointer"
                >
                  <LiveReactionIcon kind={kind} className="w-9 h-9 sm:w-10 sm:h-10" />
                </button>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Bottom Kahoot Player Status Bar */}
      <div
        className="w-full bg-[#3A168A] text-white pointer-events-auto"
        style={{ boxShadow: '0 -6px 24px rgba(14, 8, 36, 0.34)' }}
      >
        <div className="max-w-4xl mx-auto px-3.5 sm:px-5 py-2 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
            <div className="p-0.5 rounded-full bg-white/95 shrink-0">
              <LiveAvatar avatar={avatar} avatarUrl={avatarUrl} className="w-9 h-9 sm:w-10 sm:h-10" />
            </div>
            <div className="min-w-0">
              <div className="font-bold text-sm sm:text-base leading-tight text-white truncate max-w-[165px] sm:max-w-[260px]">
                {nickname}
              </div>
              <div className="mt-0.5 inline-block px-2 py-0.5 rounded bg-white/15 font-mono-tabular text-xs font-bold leading-none text-white">
                {score}
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setOpen((v) => !v)}
            aria-expanded={open}
            className={`shrink-0 px-3.5 py-1.5 rounded-xl flex items-center gap-2 cursor-pointer transition-all active:scale-95 ${
              open ? 'bg-[#5B2BD1]' : 'bg-[#290E66] hover:bg-[#31127A]'
            }`}
          >
            <LiveReactionIcon kind={lastKind} className="w-6 h-6 shrink-0" />
            <span className="text-xs sm:text-sm font-bold text-white leading-none">
              {t.live.reactButton}
            </span>
          </button>
        </div>
      </div>
    </div>
  );
};

interface LiveReactionOverlayProps {
  reactions: FloatingLiveReaction[];
  phase?: LiveGamePhase | null;
}

/**
 * Floating real-time reaction stream rendered on both Host Console and Projector Screen.
 * Floats cleanly along the side margins so PIN digits, questions, and 3D podium stay unobstructed.
 */
export const LiveReactionOverlay: React.FC<LiveReactionOverlayProps> = ({
  reactions,
  phase,
}) => {
  if (reactions.length === 0) return null;

  const useBothSides = phase === 'lobby';

  return (
    <div
      aria-hidden="true"
      className="fixed inset-0 pointer-events-none z-40 overflow-hidden"
    >
      {reactions.map((item) => {
        const onLeft = useBothSides && item.side === 'left';
        const edgeInset = 2 + Math.round((item.laneOffsetPct / 100) * 14);
        const posStyle: React.CSSProperties = {
          bottom: '28px',
          ...(onLeft ? { left: `${edgeInset}%` } : { right: `${edgeInset}%` }),
          animationDuration: `${item.durationMs}ms`,
          ['--react-sway' as string]: `${item.swayPx}px`,
          ['--react-tilt' as string]: `${item.tiltDeg}deg`,
        };

        return (
          <div
            key={item.id}
            className="buzz-anim-react-float absolute flex flex-col items-center gap-1"
            style={posStyle}
          >
            <div
              className="w-14 h-14 sm:w-16 sm:h-16 rounded-2xl bg-[#2B1169]/92 flex items-center justify-center"
              style={{ boxShadow: '0 10px 24px rgba(15, 10, 40, 0.34)' }}
            >
              <LiveReactionIcon kind={item.kind} className="w-10 h-10 sm:w-11 sm:h-11" />
            </div>
            {item.nickname && (
              <span
                className="px-2.5 py-0.5 rounded-full bg-[#181A1F]/85 text-white text-[11px] font-semibold max-w-[120px] truncate"
                style={{ boxShadow: '0 4px 12px rgba(0, 0, 0, 0.25)' }}
              >
                {item.nickname}
              </span>
            )}
          </div>
        );
      })}
    </div>
  );
};
