import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useI18n } from '../i18n';
import type { LiveGameView, LiveJoinResult } from '../types/quiz';
import { quizService } from '../services/quizService';
import { readCachedStudentProfile } from '../lib/studentAuth';
import { TimerBar } from '../components/TimerBar';
import { BrandLoader } from '../components/BrandLoader';
import { QuestionImage } from '../components/QuestionImage';
import { resolveQuestionMedia } from '../lib/imageUrl';
import {
  LIVE_AVATAR_COUNT,
  LiveAvatar,
  LiveOptionShape,
} from '../components/live/LiveAvatars';
import {
  LiveBoard,
  LiveCelebrateControls,
  writeLiveSoundEnabled,
} from '../components/live/LiveBoard';
import { LiveReactionDock } from '../components/live/LiveReactions';
import { compressPlayerAvatarFile, isSafeAvatarUrl } from '../lib/avatarPhoto';
import { useLiveReactionSender } from '../lib/liveReactions';
import { playAvatarSound, playCongratulateFanfare, unlockAudio } from '../lib/avatarSounds';
import {
  getRateLimitCooldownSec,
  parseRateLimitSeconds,
  recordRateLimitFailure,
  resetRateLimitGuard,
  setRateLimitCooldown,
} from '../lib/rateLimit';

const SAVED_LIVE_PLAYER_KEY = 'cspu_finals_live_player';
const SAVED_LIVE_AVATAR_KEY = 'cspu_finals_live_avatar';
const SAVED_LIVE_CUSTOM_AVATAR_KEY = 'cspu_finals_live_custom_avatar';
const SAVED_LIVE_SOUND_KEY = 'cspu_finals_live_sound';
const OPTION_LETTERS = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'];

interface LivePlayPageProps {
  onFullScreenModeChange?: (fullScreen: boolean) => void;
  onGameJoinedChange?: (joined: boolean) => void;
}

function readSavedPlayer(): LiveJoinResult | null {
  try {
    const raw = localStorage.getItem(SAVED_LIVE_PLAYER_KEY);
    return raw ? (JSON.parse(raw) as LiveJoinResult) : null;
  } catch {
    return null;
  }
}

function readSavedAvatar(): number {
  try {
    const raw = localStorage.getItem(SAVED_LIVE_AVATAR_KEY);
    if (raw !== null) {
      const n = Number(raw);
      if (Number.isInteger(n) && n >= 0 && n < LIVE_AVATAR_COUNT) return n;
    }
  } catch {
    // ignore
  }
  return Math.floor(Math.random() * LIVE_AVATAR_COUNT);
}

function readSavedCustomAvatar(): string | null {
  try {
    const raw = localStorage.getItem(SAVED_LIVE_CUSTOM_AVATAR_KEY);
    return isSafeAvatarUrl(raw) ? raw : null;
  } catch {
    return null;
  }
}

function saveCustomAvatar(url: string | null): void {
  try {
    if (url && isSafeAvatarUrl(url)) {
      localStorage.setItem(SAVED_LIVE_CUSTOM_AVATAR_KEY, url);
    } else {
      localStorage.removeItem(SAVED_LIVE_CUSTOM_AVATAR_KEY);
    }
  } catch {
    // ignore storage quota errors
  }
}

const RollingPoints: React.FC<{ value: number }> = ({ value }) => {
  const [shown, setShown] = useState(0);

  useEffect(() => {
    if (value <= 0) {
      setShown(0);
      return;
    }
    const t0 = performance.now();
    let raf = 0;
    const tick = (now: number) => {
      const p = Math.min(1, (now - t0) / 850);
      const eased = 1 - Math.pow(1 - p, 3);
      setShown(Math.round(value * eased));
      if (p < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [value]);

  return (
    <div className="font-mono-tabular text-6xl sm:text-8xl font-bold tracking-tight">
      +{shown}
    </div>
  );
};

export const LivePlayPage: React.FC<LivePlayPageProps> = ({
  onFullScreenModeChange,
  onGameJoinedChange,
}) => {
  const { t, errorText } = useI18n();

  const initialPinFromUrl = new URLSearchParams(window.location.search).get('pin') ?? '';
  const [pinInput, setPinInput] = useState(initialPinFromUrl.replace(/[^0-9]/g, '').slice(0, 6));
  const [nickname, setNickname] = useState(() => readCachedStudentProfile()?.full_name ?? '');
  const [avatar, setAvatar] = useState<number>(readSavedAvatar);
  const [customAvatarUrl, setCustomAvatarUrl] = useState<string | null>(readSavedCustomAvatar);
  const [avatarUploadBusy, setAvatarUploadBusy] = useState(false);
  const [allowCustomAvatarForPin, setAllowCustomAvatarForPin] = useState<boolean>(true);
  const photoInputRef = useRef<HTMLInputElement | null>(null);
  const [soundEnabled, setSoundEnabled] = useState<boolean>(() => {
    try {
      return localStorage.getItem(SAVED_LIVE_SOUND_KEY) !== 'off';
    } catch {
      return true;
    }
  });
  const [joining, setJoining] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [joinCooldownSec, setJoinCooldownSec] = useState(() => getRateLimitCooldownSec('live_pin'));

  const [player, setPlayer] = useState<LiveJoinResult | null>(readSavedPlayer);
  const [view, setView] = useState<LiveGameView | null>(null);
  const [serverOffsetMs, setServerOffsetMs] = useState(0);
  const [confettiBurst, setConfettiBurst] = useState(1);
  const [congratulatedCount, setCongratulatedCount] = useState(0);
  const [ceremonyStage, setCeremonyStage] = useState(0);
  const { sendReaction } = useLiveReactionSender(player?.pin);

  const isFocusedActive = Boolean(
    player && view && (view.phase === 'lobby' || view.phase === 'question' || view.phase === 'reveal')
  );

  useEffect(() => {
    onFullScreenModeChange?.(isFocusedActive);
    return () => onFullScreenModeChange?.(false);
  }, [isFocusedActive, onFullScreenModeChange]);

  const hasJoinedLive = Boolean(player);
  useEffect(() => {
    onGameJoinedChange?.(hasJoinedLive);
    return () => onGameJoinedChange?.(false);
  }, [hasJoinedLive, onGameJoinedChange]);

  const resetLocalPlayer = useCallback(() => {
    localStorage.removeItem(SAVED_LIVE_PLAYER_KEY);
    setPlayer(null);
    setView(null);
    setCeremonyStage(0);
    setError(null);
  }, []);

  const leaveGame = useCallback(() => {
    const token = player?.player_token;
    const shouldNotifyServer = Boolean(token) && (!view || view.phase === 'lobby');
    resetLocalPlayer();
    if (shouldNotifyServer && token) {
      void quizService.liveLeavePlayer(token).catch(() => {
        // ignore network errors on voluntary exit
      });
    }
  }, [player, view, resetLocalPlayer]);

  const fetchInFlightRef = useRef(false);
  const fetchQueuedRef = useRef(false);
  const pulseJitterRef = useRef<number | null>(null);
  const expireJitterRef = useRef<number | null>(null);

  const fetchView = useCallback(async () => {
    if (!player) return;
    if (fetchInFlightRef.current) {
      fetchQueuedRef.current = true;
      return;
    }
    fetchInFlightRef.current = true;
    try {
      const next = await quizService.liveGetView(player.pin, 'player', player.player_token);
      setServerOffsetMs(Date.parse(next.server_now) - Date.now());
      if (!next.me) {
        resetLocalPlayer();
        return;
      }
      setView(next);
      setError(null);
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      if (msg.includes('LIVE_GAME_NOT_FOUND')) {
        resetLocalPlayer();
        setError(t.live.gameNotFound);
      } else {
        setError(errorText(err));
      }
    } finally {
      fetchInFlightRef.current = false;
      if (fetchQueuedRef.current) {
        fetchQueuedRef.current = false;
        void fetchView();
      }
    }
  }, [player, resetLocalPlayer, t.live.gameNotFound, errorText]);

  const scheduleTimerExpireFetch = useCallback(() => {
    if (expireJitterRef.current !== null) return;
    // Slight random jitter so Host/Projector trigger the transition at 0ms without a 60-phone lock stampede
    const delayMs = 250 + Math.floor(Math.random() * 650);
    expireJitterRef.current = window.setTimeout(() => {
      expireJitterRef.current = null;
      void fetchView();
    }, delayMs);
  }, [fetchView]);

  useEffect(() => {
    if (!player) return;
    void fetchView();
    const unsub = quizService.subscribeLiveGamePulse(player.pin, (event) => {
      // Student phones do not render live answer counts or lobby player lists;
      // ignoring counter bursts eliminates ~95% of database load at 60+ students.
      if (event === 'answer' || event === 'player_joined' || event === 'player_left') return;

      if (expireJitterRef.current !== null) {
        window.clearTimeout(expireJitterRef.current);
        expireJitterRef.current = null;
      }
      if (pulseJitterRef.current !== null) {
        window.clearTimeout(pulseJitterRef.current);
      }
      // Spread phase-change fetches across 0..180ms to avoid a synchronized spike
      const jitterMs = Math.floor(Math.random() * 180);
      pulseJitterRef.current = window.setTimeout(() => {
        pulseJitterRef.current = null;
        void fetchView();
      }, jitterMs);
    });

    // Safety-net fallback poll with desynchronized interval (8.5s..11.5s)
    const pollMs = 8500 + Math.floor(Math.random() * 3000);
    const poll = window.setInterval(() => {
      if (typeof document !== 'undefined' && document.hidden) return;
      void fetchView();
    }, pollMs);

    return () => {
      unsub();
      window.clearInterval(poll);
      if (pulseJitterRef.current !== null) {
        window.clearTimeout(pulseJitterRef.current);
        pulseJitterRef.current = null;
      }
      if (expireJitterRef.current !== null) {
        window.clearTimeout(expireJitterRef.current);
        expireJitterRef.current = null;
      }
    };
  }, [player, fetchView]);

  useEffect(() => {
    if (joinCooldownSec <= 0) return;
    const tid = window.setInterval(() => {
      setJoinCooldownSec(getRateLimitCooldownSec('live_pin'));
    }, 500);
    return () => window.clearInterval(tid);
  }, [joinCooldownSec]);

  // Check game settings as soon as 6 digits of PIN are entered (to respect host custom-photo toggle)
  useEffect(() => {
    if (player || joinCooldownSec > 0) return;
    const cleanPin = pinInput.replace(/[^0-9]/g, '');
    if (cleanPin.length !== 6) {
      setAllowCustomAvatarForPin(true);
      return;
    }
    let cancelled = false;
    const tid = window.setTimeout(() => {
      void quizService
        .liveCheckGameSettings(cleanPin)
        .then((res) => {
          if (!cancelled && res.exists) {
            setAllowCustomAvatarForPin(res.allow_custom_avatar);
          }
        })
        .catch(() => {
          // ignore pre-join probe failure
        });
    }, 180);
    return () => {
      cancelled = true;
      window.clearTimeout(tid);
    };
  }, [pinInput, player, joinCooldownSec]);

  const handlePhotoFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setAvatarUploadBusy(true);
    setError(null);
    try {
      const compressed = await compressPlayerAvatarFile(file);
      setCustomAvatarUrl(compressed);
      saveCustomAvatar(compressed);
    } catch (err) {
      setError(errorText(err));
    } finally {
      setAvatarUploadBusy(false);
    }
  };

  const handleJoin = async (e: React.FormEvent) => {
    e.preventDefault();
    unlockAudio();
    const rem = getRateLimitCooldownSec('live_pin');
    if (rem > 0) {
      setJoinCooldownSec(rem);
      setError(t.errors.RATE_LIMITED_SEC.replace('{sec}', String(rem)));
      return;
    }
    const cleanPin = pinInput.replace(/[^0-9]/g, '').slice(0, 6);
    if (cleanPin.length !== 6) {
      setError(t.errors.LIVE_GAME_NOT_FOUND);
      return;
    }
    setJoining(true);
    setError(null);
    try {
      localStorage.setItem(SAVED_LIVE_AVATAR_KEY, String(avatar));
      const photoToSend = allowCustomAvatarForPin && isSafeAvatarUrl(customAvatarUrl) ? customAvatarUrl : null;
      const res = await quizService.liveJoinPlayer(cleanPin, nickname, avatar, null, photoToSend);
      void quizService.attachStudentActivity('live', res.player_id, res.player_token);
      resetRateLimitGuard('live_pin');
      setJoinCooldownSec(0);
      localStorage.setItem(SAVED_LIVE_PLAYER_KEY, JSON.stringify(res));
      setPlayer(res);
    } catch (err) {
      const serverRl = parseRateLimitSeconds(err);
      if (serverRl) {
        setRateLimitCooldown('live_pin', serverRl);
        setJoinCooldownSec(serverRl);
      } else {
        const msg = err instanceof Error ? err.message : '';
        if (msg.includes('LIVE_GAME_NOT_FOUND')) {
          const { cooldownSec: nextCd } = recordRateLimitFailure('live_pin');
          if (nextCd > 0) setJoinCooldownSec(nextCd);
        }
      }
      setError(errorText(err));
    } finally {
      setJoining(false);
    }
  };

  const handlePickOption = async (optionId: string) => {
    if (!player || submitting) return;
    unlockAudio();
    setSubmitting(true);
    try {
      const next = await quizService.liveSubmitAnswer(player.player_token, optionId);
      setServerOffsetMs(Date.parse(next.server_now) - Date.now());
      setView(next);
    } catch (err) {
      setError(errorText(err));
    } finally {
      setSubmitting(false);
    }
  };

  const revealKeyRef = useRef<string>('');
  const currentPhaseKey = view ? `${view.phase}:${view.question_index}` : '';
  if (currentPhaseKey !== revealKeyRef.current) {
    revealKeyRef.current = currentPhaseKey;
  }

  // ============================================================================
  // VIEW 1: JOIN SCREEN (6-DIGIT PIN + NICKNAME + 8-CHARACTER AVATAR PICKER)
  // ============================================================================
  if (!player) {
    return (
      <main className="max-w-xl mx-auto px-4 sm:px-6 pt-6 pb-16 space-y-5">
        <div className="sheet rounded-xl p-6 sm:p-8 space-y-6">
          <div>
            <div className="text-xs uppercase tracking-wider font-semibold text-[#1D3557] mb-1">
              {t.live.brandTag}
            </div>
            <h1 className="font-academic text-2xl sm:text-3xl font-semibold text-[#181A1F]">
              {t.live.joinHeading}
            </h1>
            <p className="text-sm text-[#4E5563] mt-1.5 leading-relaxed">{t.live.joinLead}</p>
          </div>

          <form onSubmit={handleJoin} className="space-y-5">
            <div>
              <label
                htmlFor="live-pin"
                className="block text-xs font-medium uppercase tracking-wider text-[#4E5563] mb-2"
              >
                {t.live.pinLabel}
              </label>
              <input
                id="live-pin"
                type="text"
                inputMode="numeric"
                maxLength={6}
                required
                value={pinInput}
                onChange={(e) => setPinInput(e.target.value.replace(/[^0-9]/g, '').slice(0, 6))}
                placeholder={t.live.pinPlaceholder}
                className="field-input font-mono-tabular text-3xl sm:text-4xl font-bold text-center tracking-[0.22em] py-3.5"
              />
            </div>

            <div>
              <label
                htmlFor="live-nick"
                className="block text-xs font-medium uppercase tracking-wider text-[#4E5563] mb-2"
              >
                {t.live.nicknameLabel}
              </label>
              <input
                id="live-nick"
                type="text"
                maxLength={20}
                required
                value={nickname}
                onChange={(e) => setNickname(e.target.value)}
                placeholder={t.live.nicknamePlaceholder}
                className="field-input text-base"
              />
            </div>

            <div className="space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-medium uppercase tracking-wider text-[#4E5563]">
                  {t.live.pickAvatar}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    const next = !soundEnabled;
                    setSoundEnabled(next);
                    try {
                      localStorage.setItem(SAVED_LIVE_SOUND_KEY, next ? 'on' : 'off');
                    } catch {
                      // ignore
                    }
                    if (next) playAvatarSound(avatar);
                  }}
                  className={`px-2.5 py-1 rounded-md text-xs font-medium cursor-pointer transition-colors ${
                    soundEnabled
                      ? 'bg-[#E7EEF6] text-[#1D3557]'
                      : 'bg-[#EFEDE6] text-[#767D8A]'
                  }`}
                >
                  {soundEnabled ? t.live.soundOn : t.live.soundOff}
                </button>
              </div>
              {/* Optional custom photo upload from phone camera or gallery */}
              {allowCustomAvatarForPin ? (
                <div
                  className={`rounded-xl p-3 sm:p-3.5 flex items-center justify-between gap-3 transition-colors ${
                    customAvatarUrl ? 'bg-[#E7EEF6]' : 'bg-[#F2F0EA]'
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div
                      className="p-0.5 rounded-full bg-white shrink-0"
                      style={
                        customAvatarUrl ? { boxShadow: '0 0 0 2.5px var(--accent)' } : undefined
                      }
                    >
                      <LiveAvatar
                        avatar={avatar}
                        avatarUrl={customAvatarUrl}
                        className="w-11 h-11 sm:w-12 sm:h-12"
                      />
                    </div>
                    <div className="min-w-0">
                      <div className="text-xs sm:text-sm font-semibold text-[#181A1F] leading-snug">
                        {t.live.customPhotoTitle}
                      </div>
                      <div className="text-xs text-[#4E5563] leading-snug mt-0.5">
                        {avatarUploadBusy
                          ? t.live.customPhotoProcessing
                          : customAvatarUrl
                            ? t.live.customPhotoReady
                            : t.live.customPhotoHint}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    <input
                      ref={photoInputRef}
                      type="file"
                      accept="image/*"
                      onChange={(e) => void handlePhotoFileChange(e)}
                      className="hidden"
                    />
                    <button
                      type="button"
                      disabled={avatarUploadBusy}
                      onClick={() => photoInputRef.current?.click()}
                      className="btn-secondary text-xs py-2 px-3"
                    >
                      {customAvatarUrl ? t.live.customPhotoChange : t.live.customPhotoUpload}
                    </button>
                    {customAvatarUrl && (
                      <button
                        type="button"
                        onClick={() => {
                          setCustomAvatarUrl(null);
                          saveCustomAvatar(null);
                        }}
                        className="btn-ghost text-xs text-[#9E2A2B] hover:bg-[#F8E8E8] px-2.5 py-2"
                      >
                        {t.live.customPhotoRemove}
                      </button>
                    )}
                  </div>
                </div>
              ) : (
                <div className="rounded-lg bg-[#F2F0EA] px-3.5 py-2.5 text-xs text-[#4E5563]">
                  {t.live.customPhotoDisabledByHost}
                </div>
              )}

              <div className="grid grid-cols-4 sm:grid-cols-5 gap-2.5">
                {Array.from({ length: LIVE_AVATAR_COUNT }, (_, idx) => {
                  const selected = (!allowCustomAvatarForPin || !customAvatarUrl) && avatar === idx;
                  return (
                    <button
                      key={`av-${idx}`}
                      type="button"
                      aria-label={`Character ${idx + 1}`}
                      aria-pressed={selected}
                      onClick={() => {
                        setAvatar(idx);
                        localStorage.setItem(SAVED_LIVE_AVATAR_KEY, String(idx));
                        if (customAvatarUrl) {
                          setCustomAvatarUrl(null);
                          saveCustomAvatar(null);
                        }
                        if (soundEnabled) playAvatarSound(idx);
                      }}
                      className={`p-1.5 rounded-full aspect-square flex items-center justify-center cursor-pointer transition-transform active:scale-95 ${
                        selected
                          ? 'bg-[#E7EEF6] scale-105'
                          : 'bg-[#F2F0EA] hover:bg-[#E5E2D9]'
                      }`}
                      style={
                        selected ? { boxShadow: '0 0 0 3px var(--accent)' } : undefined
                      }
                    >
                      <LiveAvatar avatar={idx} className="w-full h-full" />
                    </button>
                  );
                })}
              </div>
            </div>

            {error && (
              <div role="alert" className="rounded-md bg-[#F8E8E8] text-[#9E2A2B] px-4 py-3 text-sm">
                {error}
              </div>
            )}

            <button
              type="submit"
              disabled={joining || joinCooldownSec > 0}
              className="btn-primary w-full py-3.5 text-base"
            >
              {joining
                ? t.live.joining
                : joinCooldownSec > 0
                  ? `${t.live.joinButton} (${joinCooldownSec} ${t.app.secondsShort})`
                  : t.live.joinButton}
            </button>
          </form>
        </div>

        <p className="text-xs text-center text-[#767D8A]">{t.live.joinFootNote}</p>
      </main>
    );
  }

  // Loading connected game view
  if (!view || !view.me) {
    return (
      <div className="min-h-[60vh] flex flex-col items-center justify-center gap-5 px-4">
        <BrandLoader size="md" />
        <button type="button" onClick={leaveGame} className="btn-secondary text-xs">
          {t.live.leaveGame}
        </button>
      </div>
    );
  }

  const me = view.me;
  const q = view.question;

  const reactionDock = (
    <LiveReactionDock
      nickname={me.nickname}
      avatar={me.avatar}
      avatarUrl={me.avatar_url}
      score={me.score}
      onReact={(kind) => sendReaction(kind, me.nickname, me.avatar)}
    />
  );

  // ============================================================================
  // VIEW 2: FULL-SCREEN LOBBY WAITING SCREEN
  // ============================================================================
  if (view.phase === 'lobby') {
    return (
      <>
        <div className="buzz-full-idle min-h-dvh flex flex-col items-center justify-center text-center px-6 pt-10 pb-28 gap-5">
          <button
            type="button"
            onClick={() => {
              if (soundEnabled) playAvatarSound(me.avatar);
            }}
            aria-label={me.nickname}
            className="p-1.5 rounded-full bg-white/95 cursor-pointer transition-transform active:scale-95"
          >
            <LiveAvatar avatar={me.avatar} avatarUrl={me.avatar_url} className="w-28 h-28 sm:w-32 sm:h-32" />
          </button>
          <h1 className="buzz-anim-rise font-academic text-4xl sm:text-5xl font-bold">
            {t.live.youAreIn}
          </h1>
          <p className="buzz-anim-rise text-base sm:text-lg opacity-90 max-w-md">
            <span className="font-semibold">{me.nickname}</span> — {t.live.watchMainScreen}
          </p>
          <div className="font-mono-tabular text-xs uppercase tracking-widest opacity-70 pt-2">
            PIN {view.pin} · {view.title}
          </div>
          <button
            type="button"
            onClick={leaveGame}
            className="mt-4 px-4 py-2 rounded-md bg-white/15 hover:bg-white/25 text-white text-xs font-medium cursor-pointer transition-colors"
          >
            {t.live.leaveGame}
          </button>
        </div>
        {reactionDock}
      </>
    );
  }

  // ============================================================================
  // VIEW 3: ACTIVE QUESTION — BUZZIN TACTILE COLOR-SHAPE CONTROLLER (OR HYBRID)
  // ============================================================================
  if (view.phase === 'question' && q) {
    // 3a. Answer already locked
    if (me.picked_option_id) {
      const pickedIdx = Math.max(
        0,
        q.options.findIndex((o) => o.id === me.picked_option_id)
      );
      return (
        <>
          <div className="buzz-full-idle min-h-dvh flex flex-col items-center justify-center text-center px-6 pt-10 pb-28 gap-6">
            <div
              className={`buzz-tile buzz-anim-pop buzz-c${pickedIdx % 6} w-32 h-32 sm:w-36 sm:h-36 rounded-2xl flex flex-col items-center justify-center gap-1`}
            >
              <LiveOptionShape index={pickedIdx} className="w-16 h-16" />
              <span className="font-mono-tabular font-bold text-xl">
                {OPTION_LETTERS[pickedIdx] ?? pickedIdx + 1}
              </span>
            </div>
            <h1 className="buzz-anim-rise font-academic text-3xl sm:text-5xl font-bold">
              {t.live.answerLocked}
            </h1>
            <p className="text-base opacity-85">{t.live.waitingOthers}</p>
          </div>
          {reactionDock}
        </>
      );
    }

    // 3b. Active buzzer tiles (Classic giant 2x2 controller OR Hybrid full-text tiles)
    const showText = Boolean(view.show_question_on_player && q.text);

    return (
      <>
        <div className="min-h-dvh flex flex-col bg-[#F6F5F0] text-[#181A1F] p-3.5 sm:p-5 pb-24 sm:pb-24 max-w-4xl mx-auto">
          <div className="flex items-center justify-between gap-3 mb-2.5">
            <div className="flex items-center gap-2">
              <span className="font-mono-tabular text-xs sm:text-sm font-bold px-2.5 py-1 rounded bg-[#EFEDE6] text-[#181A1F]">
                {t.room.questionOf} {q.index + 1} / {view.total_questions}
              </span>
              {q.is_double_points && (
                <span className="buzz-c2 font-mono-tabular text-xs font-bold px-2 py-1 rounded">
                  {t.live.doublePointsBadge}
                </span>
              )}
            </div>
            <div className="flex items-center gap-2 text-xs sm:text-sm font-medium text-[#4E5563]">
              <LiveAvatar avatar={me.avatar} avatarUrl={me.avatar_url} className="w-6 h-6" />
              <span className="truncate max-w-[130px]">{me.nickname}</span>
            </div>
          </div>

          <TimerBar
            endsAt={q.ends_at}
            totalSeconds={q.time_sec}
            serverOffsetMs={serverOffsetMs}
            isPaused={Boolean(view.is_paused)}
            pausedRemainingMs={view.paused_remaining_ms ?? null}
            label={view.is_paused ? t.live.pausedBadge : t.room.timeRemaining}
            onExpire={scheduleTimerExpireFetch}
          />

          {view.is_paused && (
            <div className="mt-3 rounded-lg bg-[#F7EFE1] text-[#9A6316] px-4 py-2.5 text-sm font-semibold text-center">
              {t.live.pausedBanner}
            </div>
          )}

          {showText &&
            (() => {
              const media = resolveQuestionMedia(q.text, q.image_url);
              return (
                <div className="sheet rounded-xl p-4 sm:p-5 mt-3.5 space-y-3">
                  {media.promptText && (
                    <h2 className="font-academic text-lg sm:text-2xl font-semibold text-[#181A1F] leading-snug whitespace-pre-line">
                      {media.promptText}
                    </h2>
                  )}
                  {media.imageUrl && (
                    <QuestionImage
                      url={media.imageUrl}
                      maxHeightClass="max-h-52"
                      containerClassName="rounded-md bg-[#F6F5F0] p-2"
                      zoomable
                    />
                  )}
                </div>
              );
            })()}

          {/* Giant Full-Viewport Tactile Kahoot Tiles */}
          <div
            className={`flex-1 grid gap-3 sm:gap-4 mt-3.5 pb-2 ${
              q.options.length === 2
                ? 'grid-cols-1'
                : showText
                  ? 'grid-cols-1 sm:grid-cols-2'
                  : 'grid-cols-2'
            }`}
          >
            {q.options.map((opt, idx) => {
              const spanFull = !showText && q.options.length === 3 && idx === 2;
              return (
                <button
                  key={opt.id}
                  type="button"
                  disabled={submitting || Boolean(view.is_paused)}
                  aria-label={`Answer ${OPTION_LETTERS[idx] ?? idx + 1}`}
                  onClick={() => void handlePickOption(opt.id)}
                  className={`buzz-tile buzz-anim-pop buzz-c${idx % 6} rounded-2xl flex ${
                    view.is_paused ? 'opacity-50 cursor-not-allowed' : 'cursor-pointer'
                  } ${
                    showText
                      ? 'flex-row items-center justify-start gap-4 px-5 py-4 text-left min-h-[84px]'
                      : 'flex-col items-center justify-center gap-2 min-h-[140px]'
                  } ${spanFull ? 'col-span-2' : ''}`}
                  style={{ animationDelay: `${idx * 55}ms` }}
                >
                  <LiveOptionShape
                    index={idx}
                    className={showText ? 'w-9 h-9 shrink-0' : 'w-14 h-14 sm:w-16 sm:h-16'}
                  />
                  <span
                    className={`font-mono-tabular font-bold ${
                      showText ? 'text-xl shrink-0' : 'text-3xl sm:text-4xl'
                    }`}
                  >
                    {OPTION_LETTERS[idx] ?? idx + 1}
                  </span>
                  {showText && opt.text && (
                    <span className="text-sm sm:text-base font-semibold leading-snug">
                      {opt.text}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>
        {reactionDock}
      </>
    );
  }

  // ============================================================================
  // VIEW 4: FULL-SCREEN INSTANT RESULT & ROLLING POINTS REVEAL
  // ============================================================================
  if (view.phase === 'reveal') {
    const timedOut = !me.picked_option_id;
    const isOk = Boolean(me.last_ok);
    const bgCls = isOk ? 'buzz-full-ok' : timedOut ? 'buzz-full-time' : 'buzz-full-no';
    const heading = isOk
      ? t.live.correctTitle
      : timedOut
        ? t.live.timeUpTitle
        : t.live.incorrectTitle;

    return (
      <>
        <div
          key={`rev-${view.question_index}`}
          className={`${bgCls} min-h-dvh flex flex-col items-center justify-center text-center px-6 pt-10 pb-28 gap-4`}
        >
          <h1 className="buzz-anim-rise font-academic text-4xl sm:text-6xl font-bold">{heading}</h1>
          <RollingPoints value={me.last_pts} />

          {me.streak > 1 && (
            <div className="buzz-anim-pop px-4 py-1.5 rounded-full bg-black/20 text-sm sm:text-base font-semibold">
              {t.live.streakNote.replace('{count}', String(me.streak))}
            </div>
          )}

          <p className="text-base sm:text-xl font-medium opacity-95 mt-1">
            {t.live.rankScoreLine
              .replace('{rank}', String(me.rank))
              .replace('{score}', String(me.score))}
          </p>

          {q?.explanation && (
            <div className="mt-4 max-w-xl rounded-xl bg-black/20 px-5 py-4 text-left text-sm leading-relaxed">
              <div className="text-xs uppercase tracking-wider font-bold opacity-80 mb-1">
                {t.room.explanationHeading}
              </div>
              <p className="whitespace-pre-line">{q.explanation}</p>
            </div>
          )}

          {view.question_index + 1 < view.total_questions &&
            (view.auto_advance_sec ?? 4) > 0 &&
            (view.reveal_ends_at || (view.is_paused && (view.paused_remaining_ms ?? 0) > 0)) && (
              <div className="w-full max-w-sm mt-4 rounded-xl bg-[#FFFFFF] text-[#181A1F] px-4 py-3 text-left">
                <TimerBar
                  endsAt={view.reveal_ends_at ?? null}
                  totalSeconds={view.auto_advance_sec ?? 4}
                  serverOffsetMs={serverOffsetMs}
                  isPaused={Boolean(view.is_paused)}
                  pausedRemainingMs={view.paused_remaining_ms ?? null}
                  label={view.is_paused ? t.live.pausedBadge : t.room.nextIn}
                  onExpire={scheduleTimerExpireFetch}
                />
              </div>
            )}
        </div>
        {reactionDock}
      </>
    );
  }

  // ============================================================================
  // VIEW 5: FINAL PODIUM + SUSPENSE-SYNCED PERSONAL RANK CARD
  // ============================================================================
  const isMyRankRevealed =
    me.rank >= 4 ||
    (me.rank === 3 && ceremonyStage >= 1) ||
    (me.rank === 2 && ceremonyStage >= 2) ||
    (me.rank === 1 && ceremonyStage >= 3);

  return (
    <>
      <main className="max-w-4xl mx-auto px-4 sm:px-6 pt-6 pb-28 space-y-5">
        <div className="sheet rounded-xl p-6 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            <LiveAvatar avatar={me.avatar} avatarUrl={me.avatar_url} className="w-16 h-16" />
            {isMyRankRevealed ? (
              <div key="rank-revealed" className="buzz-anim-pop">
                <div className="font-academic text-2xl font-semibold text-[#181A1F]">
                  {t.live.finalRankLine.replace('{rank}', String(me.rank))}
                </div>
                <div className="text-sm text-[#4E5563] font-mono-tabular mt-0.5">
                  {me.nickname} · {me.score} {t.live.pointsUnit}
                </div>
              </div>
            ) : (
              <div key="rank-waiting">
                <div className="font-academic text-xl sm:text-2xl font-semibold text-[#1D3557]">
                  {t.live.ceremonyWaitingTitle}
                </div>
                <div className="text-sm text-[#4E5563] mt-0.5">{t.live.ceremonyWaitingHint}</div>
              </div>
            )}
          </div>
          <button type="button" onClick={leaveGame} className="btn-secondary text-sm">
            {t.live.joinAnother}
          </button>
        </div>

        <div className="sheet rounded-xl p-6 sm:p-8">
          <LiveBoard
            view={view}
            serverOffsetMs={serverOffsetMs}
            confettiBurst={confettiBurst}
            isManualReplay={congratulatedCount > 0}
            soundEnabled={soundEnabled}
            onRevealStageChange={setCeremonyStage}
          />
        </div>

        <div className="pt-1">
          <LiveCelebrateControls
            winnerAvatar={view.top[0]?.avatar}
            soundEnabled={soundEnabled}
            congratulatedCount={congratulatedCount}
            onCongratulate={() => {
              setConfettiBurst((n) => n + 1);
              setCongratulatedCount((c) => c + 1);
              if (!soundEnabled) {
                setSoundEnabled(true);
                writeLiveSoundEnabled(true);
              }
              playCongratulateFanfare(view.top[0]?.avatar);
            }}
            onToggleSound={() => {
              const next = !soundEnabled;
              setSoundEnabled(next);
              writeLiveSoundEnabled(next);
            }}
          />
        </div>
      </main>
      {reactionDock}
    </>
  );
};
