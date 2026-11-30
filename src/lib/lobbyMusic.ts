import { useCallback, useEffect, useRef, useState } from 'react';
import type { LiveGamePhase } from '../types/quiz';

const LOBBY_MUSIC_URL = '/audio/lobby-music.mp3';
const COUNTDOWN_MUSIC_URL = '/audio/countdown-music.mp3';

const LOBBY_VOLUME = 0.56;
const COUNTDOWN_VOLUME = 0.62;
const DEFAULT_COUNTDOWN_DURATION_SEC = 30;
const CHANNEL_NAME = 'cspu_finals_live_music_sync';

interface UseLiveArenaMusicOptions {
  /** Current Live Arena game phase */
  phase: LiveGamePhase | null | undefined;
  /** Controlled by user's Sound On/Off toggle */
  enabled: boolean;
  /** 6-digit Live Arena PIN */
  pin: string;
  /** Projector takes audio priority over Host tab when both are open in the same browser */
  role: 'display' | 'host';
  /** Current 0-based question index (re-triggers countdown sync on each new question) */
  questionIndex?: number;
  /** Authoritative server timestamp when current question timer expires */
  questionEndsAt?: string | null;
  /** Configured seconds for the current question */
  questionTimeSec?: number;
  /** Server-to-client clock offset in milliseconds */
  serverOffsetMs?: number;
  /** Temporarily pauses countdown music while host has paused the game */
  isPaused?: boolean;
}

export interface UseLiveArenaMusicResult {
  activeTrack: 'lobby' | 'countdown' | null;
  autoplayBlocked: boolean;
  yieldedToProjector: boolean;
  retryPlay: () => void;
}

function computeTailAlignedStart(
  trackDurSec: number,
  remainingSec: number
): { offsetSec: number; shouldLoop: boolean } {
  const safeDur = Number.isFinite(trackDurSec) && trackDurSec > 2 ? trackDurSec : DEFAULT_COUNTDOWN_DURATION_SEC;
  const rem = Math.max(0.5, remainingSec);
  if (rem <= safeDur) {
    return {
      offsetSec: Math.max(0, Math.min(safeDur - 0.5, safeDur - rem)),
      shouldLoop: false,
    };
  }
  // Longer than 30s: align modulo phase so the final loop climax lands right at 0.0s
  const mod = rem % safeDur;
  const offsetSec = mod < 0.25 ? 0 : Math.max(0, safeDur - mod);
  return { offsetSec, shouldLoop: true };
}

/**
 * Unified Live Arena background music controller for Projector and Host screens:
 * - Plays /audio/lobby-music.mp3 in seamless loop during 'lobby'
 * - Plays /audio/countdown-music.mp3 during 'question', tail-aligned so the musical
 *   climax lands exactly when the question timer reaches 0 (works for 10s, 20s, 30s, 60s+)
 * - Smooth fade-in and fade-out on phase changes and mute/unmute
 * - BroadcastChannel coordination prevents double-audio echo if Host & Projector are both open
 */
export function useLiveArenaMusic({
  phase,
  enabled,
  pin,
  role,
  questionIndex = -1,
  questionEndsAt = null,
  questionTimeSec = 20,
  serverOffsetMs = 0,
  isPaused = false,
}: UseLiveArenaMusicOptions): UseLiveArenaMusicResult {
  const lobbyAudioRef = useRef<HTMLAudioElement | null>(null);
  const countdownAudioRef = useRef<HTMLAudioElement | null>(null);
  const lobbyFadeRef = useRef<number | null>(null);
  const countdownFadeRef = useRef<number | null>(null);
  const lastStartedQuestionRef = useRef<string | null>(null);

  const [activeTrack, setActiveTrack] = useState<'lobby' | 'countdown' | null>(null);
  const [autoplayBlocked, setAutoplayBlocked] = useState(false);
  const [yieldedToProjector, setYieldedToProjector] = useState(false);

  // Keep fresh timing refs without re-running playback effect on minor serverOffset ticks
  const timingRef = useRef({ questionEndsAt, questionTimeSec, serverOffsetMs });
  timingRef.current = { questionEndsAt, questionTimeSec, serverOffsetMs };

  const clearFade = useCallback((ref: React.MutableRefObject<number | null>) => {
    if (ref.current !== null) {
      window.clearInterval(ref.current);
      ref.current = null;
    }
  }, []);

  const fadeAudio = useCallback(
    (
      audio: HTMLAudioElement,
      fadeRef: React.MutableRefObject<number | null>,
      targetVol: number,
      durationMs: number,
      stopAfter = false
    ) => {
      clearFade(fadeRef);
      const startVol = audio.volume;
      const t0 = performance.now();
      fadeRef.current = window.setInterval(() => {
        const p = Math.min(1, (performance.now() - t0) / Math.max(1, durationMs));
        audio.volume = Math.max(0, Math.min(1, startVol + (targetVol - startVol) * p));
        if (p >= 1) {
          clearFade(fadeRef);
          if (stopAfter) {
            audio.pause();
            try {
              audio.currentTime = 0;
            } catch {
              // ignore seek error on unloaded audio
            }
          }
        }
      }, 24);
    },
    [clearFade]
  );

  const ensureTracks = useCallback(() => {
    if (!lobbyAudioRef.current) {
      const lobby = new Audio(LOBBY_MUSIC_URL);
      lobby.loop = true;
      lobby.preload = 'auto';
      lobby.volume = 0;
      lobbyAudioRef.current = lobby;
    }
    if (!countdownAudioRef.current) {
      const cd = new Audio(COUNTDOWN_MUSIC_URL);
      cd.loop = false;
      cd.preload = 'auto';
      cd.volume = 0;
      countdownAudioRef.current = cd;
    }
    return { lobby: lobbyAudioRef.current, countdown: countdownAudioRef.current };
  }, []);

  const wantsMusicPhase = phase === 'lobby' || phase === 'question';

  // Preload both MP3 tracks cleanly as soon as Projector/Host enters the room
  useEffect(() => {
    if (!pin) return;
    ensureTracks();
  }, [pin, ensureTracks]);

  // Coordinate Projector vs Host tabs on the same browser so only Projector plays audio
  useEffect(() => {
    if (typeof BroadcastChannel === 'undefined' || !pin) {
      setYieldedToProjector(false);
      return;
    }

    const bc = new BroadcastChannel(CHANNEL_NAME);

    if (role === 'display') {
      const announce = () => {
        if (wantsMusicPhase && enabled) {
          bc.postMessage({ type: 'display_alive', pin });
        } else {
          bc.postMessage({ type: 'display_stopped', pin });
        }
      };
      announce();
      const beat = window.setInterval(announce, 1200);
      bc.onmessage = (ev) => {
        const msg = ev.data as { type?: string; pin?: string } | null;
        if (msg?.type === 'host_ping' && msg.pin === pin && wantsMusicPhase && enabled) {
          bc.postMessage({ type: 'display_alive', pin });
        }
      };
      return () => {
        window.clearInterval(beat);
        bc.postMessage({ type: 'display_stopped', pin });
        bc.close();
      };
    }

    let staleTimer: number | null = null;
    const markYielded = () => {
      setYieldedToProjector(true);
      if (staleTimer !== null) window.clearTimeout(staleTimer);
      staleTimer = window.setTimeout(() => {
        setYieldedToProjector(false);
        staleTimer = null;
      }, 2600);
    };

    bc.onmessage = (ev) => {
      const msg = ev.data as { type?: string; pin?: string } | null;
      if (!msg || msg.pin !== pin) return;
      if (msg.type === 'display_alive') {
        markYielded();
      } else if (msg.type === 'display_stopped') {
        if (staleTimer !== null) {
          window.clearTimeout(staleTimer);
          staleTimer = null;
        }
        setYieldedToProjector(false);
      }
    };

    bc.postMessage({ type: 'host_ping', pin });

    return () => {
      if (staleTimer !== null) window.clearTimeout(staleTimer);
      bc.close();
    };
  }, [wantsMusicPhase, enabled, pin, role]);

  const targetTrack: 'lobby' | 'countdown' | null =
    enabled && !(role === 'host' && yieldedToProjector)
      ? phase === 'lobby'
        ? 'lobby'
        : phase === 'question' && !isPaused
          ? 'countdown'
          : null
      : null;

  const stopLobby = useCallback(
    (fadeMs = 450) => {
      const lobby = lobbyAudioRef.current;
      if (!lobby) return;
      if (!lobby.paused) {
        fadeAudio(lobby, lobbyFadeRef, 0, fadeMs, true);
      } else {
        clearFade(lobbyFadeRef);
      }
    },
    [fadeAudio, clearFade]
  );

  const stopCountdown = useCallback(
    (fadeMs = 260) => {
      const cd = countdownAudioRef.current;
      if (!cd) return;
      if (!cd.paused) {
        fadeAudio(cd, countdownFadeRef, 0, fadeMs, true);
      } else {
        clearFade(countdownFadeRef);
      }
    },
    [fadeAudio, clearFade]
  );

  const startLobby = useCallback(() => {
    const { lobby } = ensureTracks();
    stopCountdown(240);
    lastStartedQuestionRef.current = null;

    if (!lobby.paused) {
      setAutoplayBlocked(false);
      setActiveTrack('lobby');
      if (lobby.volume < LOBBY_VOLUME) {
        fadeAudio(lobby, lobbyFadeRef, LOBBY_VOLUME, 450, false);
      }
      return;
    }

    lobby.volume = 0;
    const p = lobby.play();
    if (p && typeof p.then === 'function') {
      p.then(() => {
        setAutoplayBlocked(false);
        setActiveTrack('lobby');
        fadeAudio(lobby, lobbyFadeRef, LOBBY_VOLUME, 500, false);
      }).catch(() => {
        setAutoplayBlocked(true);
        setActiveTrack(null);
      });
    } else {
      setAutoplayBlocked(false);
      setActiveTrack('lobby');
      fadeAudio(lobby, lobbyFadeRef, LOBBY_VOLUME, 500, false);
    }
  }, [ensureTracks, stopCountdown, fadeAudio]);

  const startCountdown = useCallback(
    (forceResync: boolean) => {
      const { countdown } = ensureTracks();
      stopLobby(320);

      const qKey = `${pin}:${questionIndex}`;
      if (!forceResync && lastStartedQuestionRef.current === qKey && !countdown.paused) {
        setAutoplayBlocked(false);
        setActiveTrack('countdown');
        return;
      }

      const { questionEndsAt: endsAt, questionTimeSec: qSec, serverOffsetMs: offsetMs } =
        timingRef.current;
      const remSec = endsAt
        ? Math.max(0.5, (Date.parse(endsAt) - (Date.now() + offsetMs)) / 1000)
        : Math.max(5, qSec || 20);

      const beginPlay = () => {
        const { offsetSec, shouldLoop } = computeTailAlignedStart(countdown.duration, remSec);
        countdown.loop = shouldLoop;
        try {
          countdown.currentTime = offsetSec;
        } catch {
          // ignore if browser hasn't buffered seek target yet
        }
        countdown.volume = 0;
        const p = countdown.play();
        if (p && typeof p.then === 'function') {
          p.then(() => {
            lastStartedQuestionRef.current = qKey;
            setAutoplayBlocked(false);
            setActiveTrack('countdown');
            fadeAudio(countdown, countdownFadeRef, COUNTDOWN_VOLUME, 200, false);
          }).catch(() => {
            setAutoplayBlocked(true);
            setActiveTrack(null);
          });
        } else {
          lastStartedQuestionRef.current = qKey;
          setAutoplayBlocked(false);
          setActiveTrack('countdown');
          fadeAudio(countdown, countdownFadeRef, COUNTDOWN_VOLUME, 200, false);
        }
      };

      if (countdown.readyState >= 1) {
        beginPlay();
      } else {
        const onMeta = () => {
          countdown.removeEventListener('loadedmetadata', onMeta);
          beginPlay();
        };
        countdown.addEventListener('loadedmetadata', onMeta, { once: true });
        countdown.load();
      }
    },
    [ensureTracks, stopLobby, pin, questionIndex, fadeAudio]
  );

  useEffect(() => {
    if (targetTrack === 'lobby') {
      startLobby();
    } else if (targetTrack === 'countdown') {
      startCountdown(true);
    } else {
      setAutoplayBlocked(false);
      setActiveTrack(null);
      lastStartedQuestionRef.current = null;
      stopLobby(450);
      stopCountdown(260);
    }
  }, [targetTrack, questionIndex, startLobby, startCountdown, stopLobby, stopCountdown]);

  // Recover automatically on first user gesture if browser blocked autoplay
  useEffect(() => {
    if (!targetTrack || !autoplayBlocked) return;
    const unlock = () => {
      if (targetTrack === 'lobby') startLobby();
      else if (targetTrack === 'countdown') startCountdown(true);
    };
    window.addEventListener('pointerdown', unlock, { passive: true, once: true });
    window.addEventListener('keydown', unlock, { passive: true, once: true });
    return () => {
      window.removeEventListener('pointerdown', unlock);
      window.removeEventListener('keydown', unlock);
    };
  }, [targetTrack, autoplayBlocked, startLobby, startCountdown]);

  // Clean up audio elements on unmount
  useEffect(() => {
    return () => {
      clearFade(lobbyFadeRef);
      clearFade(countdownFadeRef);
      [lobbyAudioRef, countdownAudioRef].forEach((ref) => {
        const el = ref.current;
        if (el) {
          el.pause();
          el.src = '';
          ref.current = null;
        }
      });
    };
  }, [clearFade]);

  const retryPlay = useCallback(() => {
    if (targetTrack === 'lobby') startLobby();
    else if (targetTrack === 'countdown') startCountdown(true);
  }, [targetTrack, startLobby, startCountdown]);

  return { activeTrack, autoplayBlocked, yieldedToProjector, retryPlay };
}
